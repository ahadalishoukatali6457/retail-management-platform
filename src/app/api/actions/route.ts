import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, hashPassword, verifyPassword } from "@/lib/auth";
import { hasPermission, type Permission } from "@/lib/permissions";
import {
  availableStock,
  calculateTotals,
  canTransitionOrder,
  deliveryFeeFor,
  roundMoney,
} from "@/lib/domain";
import { assertSameOrigin, errorJson, json } from "@/lib/http";

const bodySchema = z.object({
  type: z.string().min(1),
  payload: z.record(z.string(), z.unknown()).default({}),
});

type Payload = Record<string, any>;
type CurrentUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

class ActionError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

function requirePermission(user: CurrentUser | null, permission: Permission): CurrentUser {
  if (!user) throw new ActionError("Please log in first.", 401);
  if (!hasPermission(user, permission)) {
    throw new ActionError("You do not have permission for this action.", 403);
  }
  return user;
}

async function audit(userId: string | null, action: string, entityType: string, entityId?: string, details?: unknown) {
  await prisma.auditLog.create({
    data: { userId, action, entityType, entityId, details: details as never },
  }).catch(() => null);
}

async function notify(type: string, titleEn: string, titleUr: string, bodyEn: string, bodyUr: string) {
  await prisma.notification.create({
    data: { type, titleEn, titleUr, bodyEn, bodyUr },
  }).catch(() => null);
}

function slugify(value: string): string {
  return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || `item-${Date.now()}`;
}

async function nextNumber(prefix: string, table: "order" | "purchase"): Promise<string> {
  const count = table === "order" ? await prisma.order.count() : await prisma.purchase.count();
  return `${prefix}-${1001 + count}`;
}

async function createOrder(user: CurrentUser | null, payload: Payload, channel: "ONLINE" | "POS") {
  if (channel === "POS") requirePermission(user, "pos.sell");
  const itemsInput = z.array(z.object({
    variantId: z.string().min(1),
    quantity: z.number().int().min(1).max(1000),
    discount: z.number().min(0).optional(),
  })).min(1).parse(payload.items);

  const idempotencyKey = typeof payload.idempotencyKey === "string" ? payload.idempotencyKey : null;
  if (idempotencyKey) {
    const existing = await prisma.order.findUnique({
      where: { idempotencyKey },
      include: { items: true },
    });
    if (existing) return existing;
  }

  const settings = await prisma.shopSettings.findUniqueOrThrow({ where: { id: "main" } });
  const deliveryMethod = channel === "POS" ? "NONE" : String(payload.deliveryMethod || "OWN_DELIVERY");
  const paymentMethod = String(payload.paymentMethod || (channel === "POS" ? "CASH" : "COD"));

  const order = await prisma.$transaction(async (tx) => {
    const lines = [];
    for (const item of itemsInput) {
      const variant = await tx.productVariant.findUnique({
        where: { id: item.variantId },
        include: { product: true },
      });
      if (!variant || !variant.isActive || variant.product.status !== "ACTIVE") {
        throw new ActionError("One of the selected products is not available.");
      }
      if (availableStock(variant) < item.quantity) {
        throw new ActionError(`Only ${availableStock(variant)} unit(s) available for ${variant.product.nameEn}.`);
      }
      lines.push({ item, variant });
    }

    const cartLines = lines.map(({ item, variant }) => ({
      variantId: variant.id,
      quantity: item.quantity,
      unitPrice: Number(variant.discountPrice ?? variant.sellingPrice),
      costPrice: Number(variant.costPrice),
      discount: channel === "POS" ? Number(item.discount ?? 0) : 0,
      taxRate: Number(variant.product.taxRate || settings.taxRate),
    }));
    const preTotals = calculateTotals(cartLines, { orderDiscount: channel === "POS" ? Number(payload.discount ?? 0) : 0 });
    const fee = deliveryFeeFor({
      method: deliveryMethod,
      city: String(payload.city || ""),
      subtotal: preTotals.subtotal - preTotals.discount,
      settings: {
        defaultDeliveryFee: Number(settings.defaultDeliveryFee),
        ownDeliveryFee: Number(settings.ownDeliveryFee),
        courierFee: Number(settings.courierFee),
        pickupFee: Number(settings.pickupFee),
        freeDeliveryAbove: Number(settings.freeDeliveryAbove),
        cityDeliveryFees: (settings.cityDeliveryFees ?? {}) as Record<string, number>,
      },
    });
    const totals = calculateTotals(cartLines, {
      orderDiscount: channel === "POS" ? Number(payload.discount ?? 0) : 0,
      deliveryFee: fee,
    });

    let customerId: string | null = payload.customerId || null;
    const customerName = String(payload.customerName || "Walk-in customer").trim();
    const customerPhone = String(payload.customerPhone || "").trim();
    if (channel === "ONLINE" && (!customerName || customerPhone.length < 10)) {
      throw new ActionError("Customer name and a valid phone number are required.");
    }
    if (!customerId && customerPhone) {
      const customer = await tx.customer.upsert({
        where: { phone: customerPhone },
        update: {
          name: customerName,
          email: payload.customerEmail || undefined,
          city: payload.city || undefined,
          address: payload.address || undefined,
          totalOrders: { increment: 1 },
          totalSpent: { increment: totals.total },
          lastOrderAt: new Date(),
        },
        create: {
          name: customerName,
          phone: customerPhone,
          email: payload.customerEmail || null,
          city: payload.city || null,
          address: payload.address || null,
          totalOrders: 1,
          totalSpent: totals.total,
          lastOrderAt: new Date(),
        },
      });
      customerId = customer.id;
    } else if (customerId) {
      await tx.customer.update({
        where: { id: customerId },
        data: { totalOrders: { increment: 1 }, totalSpent: { increment: totals.total }, lastOrderAt: new Date() },
      }).catch(() => null);
    }

    const amountReceived = channel === "POS" ? Number(payload.amountReceived ?? totals.total) : 0;
    const created = await tx.order.create({
      data: {
        orderNumber: await nextNumber(channel === "POS" ? "POS" : "ORD", "order"),
        channel,
        status: channel === "POS" ? "DELIVERED" : "PENDING",
        customerId,
        customerName,
        customerPhone,
        customerEmail: payload.customerEmail || null,
        city: payload.city || null,
        address: payload.address || null,
        deliveryNotes: payload.deliveryNotes || null,
        deliveryMethod: deliveryMethod as never,
        paymentMethod: paymentMethod as never,
        paymentStatus: channel === "POS" ? "PAID" : "PENDING",
        subtotal: totals.subtotal,
        discount: totals.discount,
        tax: totals.tax,
        deliveryFee: totals.deliveryFee,
        total: totals.total,
        costTotal: totals.costTotal,
        amountReceived,
        changeGiven: channel === "POS" ? Math.max(roundMoney(amountReceived - totals.total), 0) : 0,
        idempotencyKey,
        createdById: user?.id ?? null,
        shiftId: payload.shiftId || null,
        stockDeducted: channel === "POS",
        items: {
          create: lines.map(({ item, variant }, index) => ({
            variantId: variant.id,
            productName: variant.product.nameEn,
            variantName: variant.nameEn,
            sku: variant.sku,
            quantity: item.quantity,
            unitPrice: cartLines[index].unitPrice,
            costPrice: cartLines[index].costPrice,
            discount: cartLines[index].discount ?? 0,
            taxRate: cartLines[index].taxRate ?? 0,
            lineTotal: roundMoney(cartLines[index].unitPrice * item.quantity - (cartLines[index].discount ?? 0)),
          })),
        },
        statusHistory: {
          create: [{ toStatus: channel === "POS" ? "DELIVERED" : "PENDING", changedById: user?.id ?? null }],
        },
        payments:
          channel === "POS"
            ? {
                create: (Array.isArray(payload.payments) && payload.payments.length
                  ? payload.payments
                  : [{ method: paymentMethod, amount: totals.total }]
                ).map((payment: Payload) => ({
                  method: String(payment.method || paymentMethod) as never,
                  amount: Number(payment.amount ?? totals.total),
                  reference: payment.reference || null,
                })),
              }
            : undefined,
        delivery:
          channel === "ONLINE" && deliveryMethod !== "COURIER"
            ? { create: { status: "UNASSIGNED", deliveryFee: fee } }
            : undefined,
        courierShipment:
          channel === "ONLINE" && deliveryMethod === "COURIER"
            ? { create: { provider: String(payload.courierProvider || "Manual courier"), status: "ASSIGNED", isManual: true } }
            : undefined,
      },
      include: { items: true },
    });

    for (const { item, variant } of lines) {
      if (channel === "POS") {
        const updated = await tx.productVariant.updateMany({
          where: { id: variant.id, stockQuantity: { gte: item.quantity } },
          data: { stockQuantity: { decrement: item.quantity } },
        });
        if (!updated.count) throw new ActionError(`Stock changed for ${variant.product.nameEn}. Please try again.`, 409);
        await tx.stockMovement.create({
          data: {
            variantId: variant.id, type: "POS_SALE", quantity: -item.quantity,
            previousQuantity: variant.stockQuantity,
            newQuantity: variant.stockQuantity - item.quantity,
            referenceType: "Order", referenceId: created.id, userId: user?.id ?? null,
          },
        });
      } else {
        await tx.productVariant.update({
          where: { id: variant.id },
          data: { reservedStock: { increment: item.quantity } },
        });
        await tx.stockReservation.create({
          data: {
            variantId: variant.id, orderId: created.id, quantity: item.quantity,
            expiresAt: new Date(Date.now() + 24 * 3600000),
          },
        });
        await tx.stockMovement.create({
          data: {
            variantId: variant.id, type: "RESERVATION", quantity: item.quantity,
            previousQuantity: variant.stockQuantity, newQuantity: variant.stockQuantity,
            referenceType: "Order", referenceId: created.id,
            notes: "Reserved for online checkout",
          },
        });
      }
      const remaining = variant.stockQuantity - item.quantity;
      if (remaining <= variant.minimumStock) {
        await tx.notification.create({
          data: {
            type: remaining <= 0 ? "OUT_OF_STOCK" : "LOW_STOCK",
            titleEn: remaining <= 0 ? "Out of stock" : "Low stock",
            titleUr: remaining <= 0 ? "اسٹاک ختم" : "کم اسٹاک",
            bodyEn: `${variant.product.nameEn} (${variant.nameEn}) has ${Math.max(remaining, 0)} unit(s) left.`,
            bodyUr: `${variant.product.nameUr} کے ${Math.max(remaining, 0)} یونٹ باقی ہیں۔`,
          },
        });
      }
    }
    return created;
  });

  await notify(
    "NEW_ORDER", "New order", "نیا آرڈر",
    `${order.orderNumber} received through ${channel}.`,
    `${order.orderNumber} موصول ہوا۔`,
  );
  await audit(user?.id ?? null, "order.create", "Order", order.id, { channel });
  return order;
}

async function updateOrderStatus(user: CurrentUser, payload: Payload) {
  requirePermission(user, "orders.manage");
  const order = await prisma.order.findUnique({
    where: { id: String(payload.orderId) },
    include: { items: true },
  });
  if (!order) throw new ActionError("Order not found.", 404);
  const toStatus = String(payload.status);
  if (!canTransitionOrder(order.status, toStatus)) {
    throw new ActionError(`Order cannot move from ${order.status} to ${toStatus}.`);
  }

  const updated = await prisma.$transaction(async (tx) => {
    if (toStatus === "CONFIRMED" && !order.stockDeducted) {
      for (const item of order.items) {
        const variant = await tx.productVariant.findUniqueOrThrow({ where: { id: item.variantId } });
        await tx.productVariant.update({
          where: { id: variant.id },
          data: {
            stockQuantity: { decrement: item.quantity },
            reservedStock: { decrement: Math.min(variant.reservedStock, item.quantity) },
          },
        });
        await tx.stockMovement.create({
          data: {
            variantId: variant.id, type: "ONLINE_ORDER", quantity: -item.quantity,
            previousQuantity: variant.stockQuantity,
            newQuantity: variant.stockQuantity - item.quantity,
            referenceType: "Order", referenceId: order.id, userId: user.id,
          },
        });
      }
      await tx.stockReservation.updateMany({
        where: { orderId: order.id, releasedAt: null },
        data: { releasedAt: new Date() },
      });
    }

    if (toStatus === "CANCELLED" && !order.stockRestored) {
      for (const item of order.items) {
        const variant = await tx.productVariant.findUniqueOrThrow({ where: { id: item.variantId } });
        if (order.stockDeducted) {
          await tx.productVariant.update({
            where: { id: variant.id },
            data: { stockQuantity: { increment: item.quantity } },
          });
          await tx.stockMovement.create({
            data: {
              variantId: variant.id, type: "CANCELLED_ORDER_RESTORATION", quantity: item.quantity,
              previousQuantity: variant.stockQuantity,
              newQuantity: variant.stockQuantity + item.quantity,
              referenceType: "Order", referenceId: order.id, userId: user.id,
            },
          });
        } else {
          await tx.productVariant.update({
            where: { id: variant.id },
            data: { reservedStock: { decrement: Math.min(variant.reservedStock, item.quantity) } },
          });
        }
      }
      await tx.stockReservation.updateMany({
        where: { orderId: order.id, releasedAt: null },
        data: { releasedAt: new Date() },
      });
    }

    return tx.order.update({
      where: { id: order.id },
      data: {
        status: toStatus as never,
        stockDeducted: order.stockDeducted || toStatus === "CONFIRMED",
        stockRestored: order.stockRestored || toStatus === "CANCELLED",
        paymentStatus:
          toStatus === "DELIVERED" && order.paymentMethod === "COD" ? "PAID" : order.paymentStatus,
        internalNotes: payload.internalNotes ?? order.internalNotes,
        statusHistory: {
          create: [{ fromStatus: order.status, toStatus: toStatus as never, notes: payload.notes || null, changedById: user.id }],
        },
        delivery:
          toStatus === "DELIVERED"
            ? { update: { status: "DELIVERED", deliveredAt: new Date() } }
            : undefined,
      },
      include: { items: true },
    });
  });

  await notify(
    "ORDER_STATUS", "Order status updated", "آرڈر کی حیثیت تبدیل",
    `${order.orderNumber} is now ${toStatus}.`,
    `${order.orderNumber} اب ${toStatus} ہے۔`,
  );
  await audit(user.id, "order.status", "Order", order.id, { from: order.status, to: toStatus });
  return updated;
}

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) return errorJson("Cross-site request blocked.", 403);
  try {
    const parsed = bodySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return errorJson("Invalid request.", 400);
    const { type, payload } = parsed.data as { type: string; payload: Payload };
    const user = await getCurrentUser();
    const DEMO_EMAILS = new Set([
      "admin@ahadali.pk", "owner@ahadali.pk", "manager@ahadali.pk",
      "cashier@ahadali.pk", "inventory@ahadali.pk", "orders@ahadali.pk",
      "delivery@ahadali.pk",
    ]);
    if (user && DEMO_EMAILS.has(user.email.toLowerCase())) {
      return errorJson("This is a demo account. It is view-only, so changes are not allowed.", 403);
    }
    let result: unknown;

    switch (type) {
      case "changePassword": {
        if (!user) throw new ActionError("Please log in first.", 401);
        const currentPassword = String(payload.currentPassword || "");
        const newPassword = String(payload.newPassword || "");
        const dbUser = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
        if (!(await verifyPassword(currentPassword, dbUser.passwordHash))) {
          throw new ActionError("Current password is wrong.", 400);
        }
        if (newPassword.length < 10 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
          throw new ActionError("New password must be at least 10 characters with a letter and a number.", 400);
        }
        await prisma.user.update({
          where: { id: user.id },
          data: { passwordHash: await hashPassword(newPassword) },
        });
        result = { ok: true };
        break;
      }
      case "createOnlineOrder":
        result = await createOrder(user, payload, "ONLINE");
        break;
      case "createPosSale":
        result = await createOrder(user, payload, "POS");
        break;
      case "updateOrderStatus":
        result = await updateOrderStatus(requirePermission(user, "orders.manage"), payload);
        break;

      case "createCategory": {
        requirePermission(user, "categories.manage");
        result = await prisma.category.create({
          data: {
            nameEn: String(payload.nameEn), nameUr: String(payload.nameUr || payload.nameEn),
            slug: slugify(String(payload.slug || payload.nameEn)),
            parentId: payload.parentId || null,
            isFeatured: Boolean(payload.isFeatured),
            imageUrl: payload.imageUrl || null,
          },
        });
        break;
      }
      case "updateCategory": {
        requirePermission(user, "categories.manage");
        result = await prisma.category.update({
          where: { id: String(payload.id) },
          data: {
            nameEn: payload.nameEn, nameUr: payload.nameUr,
            isActive: payload.isActive, isFeatured: payload.isFeatured,
            parentId: payload.parentId || null,
          },
        });
        break;
      }
      case "createProduct": {
        requirePermission(user, "products.create");
        const sku = String(payload.sku || `SKU-${Date.now()}`);
        result = await prisma.product.create({
          data: {
            nameEn: String(payload.nameEn), nameUr: String(payload.nameUr || payload.nameEn),
            slug: slugify(String(payload.slug || payload.nameEn)) + `-${Date.now().toString(36)}`,
            sku, barcode: payload.barcode || null, brand: payload.brand || null,
            descriptionEn: payload.descriptionEn || null,
            descriptionUr: payload.descriptionUr || null,
            images: payload.imageUrl ? [String(payload.imageUrl)] : [],
            categoryId: String(payload.categoryId),
            isFeatured: Boolean(payload.isFeatured),
            status: (payload.status || "ACTIVE") as never,
            variants: {
              create: [{
                nameEn: String(payload.variantNameEn || "Default"),
                nameUr: String(payload.variantNameUr || "معیاری"),
                sku: `${sku}-V1`, barcode: payload.barcode || null,
                costPrice: Number(payload.costPrice || 0),
                sellingPrice: Number(payload.sellingPrice || 0),
                discountPrice: payload.discountPrice ? Number(payload.discountPrice) : null,
                stockQuantity: Number(payload.stockQuantity || 0),
                minimumStock: Number(payload.minimumStock || 5),
                attributes: payload.attributes || {},
              }],
            },
          },
          include: { variants: true },
        });
        break;
      }
      case "updateProduct": {
        requirePermission(user, "products.edit");
        result = await prisma.product.update({
          where: { id: String(payload.id) },
          data: {
            nameEn: payload.nameEn, nameUr: payload.nameUr, brand: payload.brand,
            categoryId: payload.categoryId, isFeatured: payload.isFeatured,
            status: payload.status,
            images: payload.imageUrl ? [String(payload.imageUrl)] : undefined,
          },
        });
        if (payload.variantId) {
          await prisma.productVariant.update({
            where: { id: String(payload.variantId) },
            data: {
              costPrice: payload.costPrice !== undefined ? Number(payload.costPrice) : undefined,
              sellingPrice: payload.sellingPrice !== undefined ? Number(payload.sellingPrice) : undefined,
              discountPrice: payload.discountPrice ? Number(payload.discountPrice) : null,
              minimumStock: payload.minimumStock !== undefined ? Number(payload.minimumStock) : undefined,
              isActive: payload.variantActive,
            },
          });
        }
        break;
      }
      case "deleteProduct": {
        requirePermission(user, "products.delete");
        result = await prisma.product.update({
          where: { id: String(payload.id) },
          data: { status: "ARCHIVED" },
        });
        break;
      }
      case "adjustStock": {
        const actor = requirePermission(user, "inventory.adjust");
        const variant = await prisma.productVariant.findUniqueOrThrow({
          where: { id: String(payload.variantId) },
        });
        const change = Number(payload.quantity);
        const newQuantity = Math.max(variant.stockQuantity + change, 0);
        result = await prisma.$transaction(async (tx) => {
          const updated = await tx.productVariant.update({
            where: { id: variant.id },
            data: { stockQuantity: newQuantity },
          });
          await tx.stockMovement.create({
            data: {
              variantId: variant.id,
              type: (payload.movementType || "MANUAL_ADJUSTMENT") as never,
              quantity: newQuantity - variant.stockQuantity,
              previousQuantity: variant.stockQuantity,
              newQuantity,
              notes: payload.notes || null,
              userId: actor.id,
            },
          });
          return updated;
        });
        break;
      }
      case "createSupplier": {
        requirePermission(user, "suppliers.manage");
        result = await prisma.supplier.create({
          data: {
            name: String(payload.name), contact: payload.contact || null,
            phone: payload.phone || null, email: payload.email || null,
            address: payload.address || null,
          },
        });
        break;
      }
      case "updateSupplier": {
        requirePermission(user, "suppliers.manage");
        result = await prisma.supplier.update({
          where: { id: String(payload.id) },
          data: {
            name: payload.name, contact: payload.contact, phone: payload.phone,
            email: payload.email, address: payload.address, isActive: payload.isActive,
          },
        });
        break;
      }
      case "createPurchase": {
        const actor = requirePermission(user, "purchases.manage");
        const items = z.array(z.object({
          variantId: z.string(), quantity: z.number().int().min(1), costPrice: z.number().min(0),
        })).min(1).parse(payload.items);
        const subtotal = roundMoney(items.reduce((sum, item) => sum + item.quantity * item.costPrice, 0));
        const discount = Number(payload.discount || 0);
        const extraExpenses = Number(payload.extraExpenses || 0);
        result = await prisma.purchase.create({
          data: {
            purchaseNumber: await nextNumber("PUR", "purchase"),
            supplierId: String(payload.supplierId),
            status: "ORDERED",
            subtotal, discount, extraExpenses,
            total: roundMoney(subtotal - discount + extraExpenses),
            paidAmount: Number(payload.paidAmount || 0),
            notes: payload.notes || null,
            createdById: actor.id,
            items: {
              create: await Promise.all(items.map(async (item) => {
                const variant = await prisma.productVariant.findUniqueOrThrow({ where: { id: item.variantId } });
                return {
                  productId: variant.productId, variantId: variant.id,
                  quantity: item.quantity, costPrice: item.costPrice,
                };
              })),
            },
          },
          include: { items: true },
        });
        break;
      }
      case "receivePurchase": {
        const actor = requirePermission(user, "purchases.manage");
        const purchase = await prisma.purchase.findUniqueOrThrow({
          where: { id: String(payload.purchaseId) },
          include: { items: true },
        });
        result = await prisma.$transaction(async (tx) => {
          let fullyReceived = true;
          for (const item of purchase.items) {
            const receiveQty = Math.min(
              Number(payload.quantities?.[item.id] ?? (item.quantity - item.receivedQuantity)),
              item.quantity - item.receivedQuantity,
            );
            if (receiveQty > 0) {
              const variant = await tx.productVariant.findUniqueOrThrow({ where: { id: item.variantId } });
              await tx.productVariant.update({
                where: { id: variant.id },
                data: {
                  stockQuantity: { increment: receiveQty },
                  costPrice: item.costPrice,
                },
              });
              await tx.stockMovement.create({
                data: {
                  variantId: variant.id, type: "PURCHASE_RECEIVED", quantity: receiveQty,
                  previousQuantity: variant.stockQuantity,
                  newQuantity: variant.stockQuantity + receiveQty,
                  referenceType: "Purchase", referenceId: purchase.id, userId: actor.id,
                },
              });
              await tx.purchaseItem.update({
                where: { id: item.id },
                data: { receivedQuantity: { increment: receiveQty } },
              });
              if (item.receivedQuantity + receiveQty < item.quantity) fullyReceived = false;
            } else if (item.receivedQuantity < item.quantity) {
              fullyReceived = false;
            }
          }
          return tx.purchase.update({
            where: { id: purchase.id },
            data: {
              status: fullyReceived ? "RECEIVED" : "PARTIALLY_RECEIVED",
              receivedAt: fullyReceived ? new Date() : purchase.receivedAt,
            },
            include: { items: true },
          });
        });
        break;
      }
      case "assignDelivery": {
        requirePermission(user, "delivery.manage");
        result = await prisma.deliveryAssignment.upsert({
          where: { orderId: String(payload.orderId) },
          update: {
            deliveryPersonId: payload.deliveryPersonId || null,
            status: payload.deliveryPersonId ? "ASSIGNED" : "UNASSIGNED",
            assignedAt: payload.deliveryPersonId ? new Date() : null,
            notes: payload.notes || null,
          },
          create: {
            orderId: String(payload.orderId),
            deliveryPersonId: payload.deliveryPersonId || null,
            status: payload.deliveryPersonId ? "ASSIGNED" : "UNASSIGNED",
            assignedAt: payload.deliveryPersonId ? new Date() : null,
          },
        });
        break;
      }
      case "updateDelivery": {
        const actor = user;
        if (!actor || !(hasPermission(actor, "delivery.manage") || hasPermission(actor, "delivery.own"))) {
          throw new ActionError("You do not have permission for this action.", 403);
        }
        const delivery = await prisma.deliveryAssignment.findUniqueOrThrow({
          where: { orderId: String(payload.orderId) },
        });
        if (actor.role === "DELIVERY_PERSON" && delivery.deliveryPersonId !== actor.id) {
          throw new ActionError("This delivery is not assigned to you.", 403);
        }
        result = await prisma.deliveryAssignment.update({
          where: { orderId: String(payload.orderId) },
          data: {
            status: payload.status,
            cashCollected: payload.cashCollected !== undefined ? Number(payload.cashCollected) : undefined,
            failureReason: payload.failureReason || null,
            notes: payload.notes || delivery.notes,
            deliveredAt: payload.status === "DELIVERED" ? new Date() : delivery.deliveredAt,
          },
        });
        if (payload.status === "DELIVERED") {
          await prisma.order.update({
            where: { id: String(payload.orderId) },
            data: { status: "DELIVERED", paymentStatus: "PAID" },
          }).catch(() => null);
        }
        break;
      }
      case "bookCourier": {
        requirePermission(user, "delivery.manage");
        result = await prisma.courierShipment.upsert({
          where: { orderId: String(payload.orderId) },
          update: {
            provider: String(payload.provider || "Manual courier"),
            trackingNumber: payload.trackingNumber || null,
            trackingUrl: payload.trackingUrl || null,
            status: (payload.status || "ASSIGNED") as never,
            isManual: true,
            notes: payload.notes || null,
          },
          create: {
            orderId: String(payload.orderId),
            provider: String(payload.provider || "Manual courier"),
            trackingNumber: payload.trackingNumber || null,
            trackingUrl: payload.trackingUrl || null,
            status: (payload.status || "ASSIGNED") as never,
            isManual: true,
          },
        });
        break;
      }
      case "createCustomer":
      case "updateCustomer": {
        requirePermission(user, "customers.manage");
        const data = {
          name: String(payload.name), phone: String(payload.phone),
          email: payload.email || null, city: payload.city || null,
          address: payload.address || null, notes: payload.notes || null,
          isActive: payload.isActive ?? true,
        };
        result = payload.id
          ? await prisma.customer.update({ where: { id: String(payload.id) }, data })
          : await prisma.customer.create({ data });
        break;
      }
      case "createExpenseCategory": {
        requirePermission(user, "expenses.manage");
        result = await prisma.expenseCategory.create({
          data: { nameEn: String(payload.nameEn), nameUr: String(payload.nameUr || payload.nameEn) },
        });
        break;
      }
      case "createExpense": {
        const actor = requirePermission(user, "expenses.manage");
        result = await prisma.expense.create({
          data: {
            categoryId: String(payload.categoryId),
            title: String(payload.title),
            amount: Number(payload.amount),
            expenseDate: payload.expenseDate ? new Date(String(payload.expenseDate)) : new Date(),
            notes: payload.notes || null,
            createdById: actor.id,
          },
        });
        break;
      }
      case "createEmployee": {
        requirePermission(user, "employees.manage");
        const password = String(payload.password || "");
        if (password.length < 10) throw new ActionError("Employee password must be at least 10 characters.");
        result = await prisma.user.create({
          data: {
            name: String(payload.name),
            email: String(payload.email).trim().toLowerCase(),
            phone: payload.phone || null,
            role: payload.role as never,
            permissions: Array.isArray(payload.permissions) ? payload.permissions : [],
            passwordHash: await hashPassword(password),
          },
          select: { id: true, name: true, email: true, role: true, isActive: true },
        });
        break;
      }
      case "updateEmployee": {
        requirePermission(user, "employees.manage");
        result = await prisma.user.update({
          where: { id: String(payload.id) },
          data: {
            name: payload.name, phone: payload.phone, role: payload.role,
            permissions: Array.isArray(payload.permissions) ? payload.permissions : undefined,
            isActive: payload.isActive,
            passwordHash: payload.password ? await hashPassword(String(payload.password)) : undefined,
          },
          select: { id: true, name: true, email: true, role: true, isActive: true },
        });
        break;
      }
      case "openShift": {
        const actor = requirePermission(user, "pos.sell");
        const open = await prisma.shift.findFirst({
          where: { cashierId: actor.id, closedAt: null },
        });
        if (open) throw new ActionError("You already have an open shift.");
        result = await prisma.shift.create({
          data: { cashierId: actor.id, openingCash: Number(payload.openingCash || 0) },
        });
        break;
      }
      case "closeShift": {
        const actor = requirePermission(user, "pos.sell");
        const shift = await prisma.shift.findUniqueOrThrow({ where: { id: String(payload.shiftId) } });
        if (shift.cashierId !== actor.id && !hasPermission(actor, "reports.financial")) {
          throw new ActionError("Only the cashier or a manager can close this shift.", 403);
        }
        const orders = await prisma.order.findMany({ where: { shiftId: shift.id } });
        const cashSales = roundMoney(
          orders.filter((o) => o.paymentMethod === "CASH").reduce((sum, o) => sum + Number(o.total), 0),
        );
        const expectedCash = roundMoney(
          Number(shift.openingCash) + cashSales - Number(shift.cashRefunds) - Number(shift.cashExpenses),
        );
        const actualCash = Number(payload.actualCash || 0);
        result = await prisma.shift.update({
          where: { id: shift.id },
          data: {
            cashSales, expectedCash, actualCash,
            cashDifference: roundMoney(actualCash - expectedCash),
            closedAt: new Date(),
          },
        });
        break;
      }
      case "returnOrderItem": {
        const actor = requirePermission(user, "pos.refund");
        const item = await prisma.orderItem.findUniqueOrThrow({
          where: { id: String(payload.orderItemId) },
          include: { order: true },
        });
        const quantity = Math.min(Number(payload.quantity || 1), item.quantity - item.returnedQty);
        if (quantity <= 0) throw new ActionError("Nothing left to return for this item.");
        const refundAmount = roundMoney((Number(item.lineTotal) / item.quantity) * quantity);
        result = await prisma.$transaction(async (tx) => {
          await tx.orderItem.update({
            where: { id: item.id },
            data: { returnedQty: { increment: quantity } },
          });
          if (payload.condition !== "DAMAGED") {
            const variant = await tx.productVariant.findUniqueOrThrow({ where: { id: item.variantId } });
            await tx.productVariant.update({
              where: { id: variant.id },
              data: { stockQuantity: { increment: quantity } },
            });
            await tx.stockMovement.create({
              data: {
                variantId: variant.id, type: "CUSTOMER_RETURN", quantity,
                previousQuantity: variant.stockQuantity,
                newQuantity: variant.stockQuantity + quantity,
                referenceType: "Order", referenceId: item.orderId, userId: actor.id,
                notes: payload.notes || null,
              },
            });
          }
          await tx.payment.create({
            data: {
              orderId: item.orderId, method: item.order.paymentMethod,
              status: "REFUNDED", amount: -refundAmount,
              notes: payload.notes || "Customer return",
            },
          });
          const allItems = await tx.orderItem.findMany({ where: { orderId: item.orderId } });
          const fullyReturned = allItems.every((row) =>
            row.id === item.id
              ? row.returnedQty + quantity >= row.quantity
              : row.returnedQty >= row.quantity,
          );
          return tx.order.update({
            where: { id: item.orderId },
            data: {
              status: fullyReturned ? "RETURNED" : "PARTIALLY_RETURNED",
              paymentStatus: fullyReturned ? "REFUNDED" : "PARTIALLY_PAID",
            },
            include: { items: true },
          });
        });
        await audit(actor.id, "order.return", "Order", item.orderId, { quantity, refundAmount });
        break;
      }
      case "updateSettings": {
        requirePermission(user, "settings.manage");
        result = await prisma.shopSettings.update({
          where: { id: "main" },
          data: {
            shopNameEn: payload.shopNameEn, shopNameUr: payload.shopNameUr,
            phone: payload.phone, whatsappNumber: payload.whatsappNumber,
            email: payload.email || null, addressEn: payload.addressEn || null,
            addressUr: payload.addressUr || null,
            taxRate: payload.taxRate !== undefined ? Number(payload.taxRate) : undefined,
            defaultDeliveryFee: payload.defaultDeliveryFee !== undefined ? Number(payload.defaultDeliveryFee) : undefined,
            ownDeliveryFee: payload.ownDeliveryFee !== undefined ? Number(payload.ownDeliveryFee) : undefined,
            courierFee: payload.courierFee !== undefined ? Number(payload.courierFee) : undefined,
            pickupFee: payload.pickupFee !== undefined ? Number(payload.pickupFee) : undefined,
            freeDeliveryAbove: payload.freeDeliveryAbove !== undefined ? Number(payload.freeDeliveryAbove) : undefined,
            returnPolicyEn: payload.returnPolicyEn || null,
            returnPolicyUr: payload.returnPolicyUr || null,
          },
        });
        break;
      }
      case "createBanner": {
        requirePermission(user, "settings.manage");
        result = await prisma.banner.create({
          data: {
            titleEn: String(payload.titleEn), titleUr: String(payload.titleUr || payload.titleEn),
            subtitleEn: payload.subtitleEn || null, subtitleUr: payload.subtitleUr || null,
            imageUrl: payload.imageUrl || null, linkUrl: payload.linkUrl || null,
            isActive: payload.isActive ?? true,
          },
        });
        break;
      }
      case "markNotificationsRead": {
        if (!user) throw new ActionError("Please log in first.", 401);
        result = await prisma.notification.updateMany({
          where: { OR: [{ userId: user.id }, { userId: null }], isRead: false },
          data: { isRead: true },
        });
        break;
      }
      default:
        throw new ActionError(`Unknown action: ${type}`, 400);
    }

    return json({ ok: true, result });
  } catch (error) {
    if (error instanceof ActionError) return errorJson(error.message, error.status);
    if (error instanceof z.ZodError) return errorJson("Please check the form fields and try again.", 400);
    console.error(error);
    return errorJson("Something went wrong. Please try again.", 500);
  }
}
