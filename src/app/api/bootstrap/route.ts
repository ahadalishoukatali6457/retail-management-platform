import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission, isStaff } from "@/lib/permissions";
import { profitSummary, roundMoney } from "@/lib/domain";
import { json } from "@/lib/http";

export async function GET() {
  const user = await getCurrentUser();
  const staff = isStaff(user);

  const [settings, banners, categories, products] = await Promise.all([
    prisma.shopSettings.findUnique({ where: { id: "main" } }),
    prisma.banner.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" } }),
    prisma.category.findMany({
      where: staff ? {} : { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { nameEn: "asc" }],
    }),
    prisma.product.findMany({
      where: staff ? {} : { status: "ACTIVE" },
      include: {
        category: true,
        variants: { where: staff ? {} : { isActive: true }, orderBy: { createdAt: "asc" } },
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  if (!staff) {
    return json({ user, settings, banners, categories, products, staff: null });
  }

  const can = (permission: Parameters<typeof hasPermission>[1]) => hasPermission(user, permission);
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const sevenDaysAgo = new Date(Date.now() - 6 * 86400000);
  sevenDaysAgo.setHours(0, 0, 0, 0);

  const [
    orders, customers, suppliers, purchases, expenses, expenseCategories,
    employees, shifts, notifications, movements, auditLogs,
  ] = await Promise.all([
    can("orders.view") || can("pos.history") || can("delivery.view") || can("delivery.own")
      ? prisma.order.findMany({
          where:
            user?.role === "DELIVERY_PERSON"
              ? { delivery: { deliveryPersonId: user.id } }
              : {},
          include: {
            items: true,
            payments: true,
            statusHistory: { orderBy: { createdAt: "asc" } },
            delivery: { include: { deliveryPerson: { select: { id: true, name: true, phone: true } } } },
            courierShipment: true,
            customer: true,
          },
          orderBy: { createdAt: "desc" },
          take: 300,
        })
      : [],
    can("customers.view") ? prisma.customer.findMany({ orderBy: { createdAt: "desc" }, take: 300 }) : [],
    can("suppliers.manage") || can("purchases.manage")
      ? prisma.supplier.findMany({ orderBy: { name: "asc" } })
      : [],
    can("purchases.manage")
      ? prisma.purchase.findMany({
          include: { supplier: true, items: { include: { variant: { include: { product: true } } } } },
          orderBy: { createdAt: "desc" },
          take: 200,
        })
      : [],
    can("expenses.view")
      ? prisma.expense.findMany({ include: { category: true }, orderBy: { expenseDate: "desc" }, take: 300 })
      : [],
    prisma.expenseCategory.findMany({ orderBy: { nameEn: "asc" } }),
    can("employees.manage") || can("delivery.manage")
      ? prisma.user.findMany({
          where: { role: { not: "CUSTOMER" } },
          select: {
            id: true, name: true, email: true, phone: true, role: true,
            permissions: true, isActive: true, lastLoginAt: true, createdAt: true,
          },
          orderBy: { createdAt: "asc" },
        })
      : [],
    prisma.shift.findMany({
      where: user?.role === "CASHIER" ? { cashierId: user.id } : {},
      include: { cashier: { select: { id: true, name: true } } },
      orderBy: { openedAt: "desc" },
      take: 100,
    }),
    prisma.notification.findMany({
      where: { OR: [{ userId: user?.id }, { userId: null }] },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    can("inventory.view")
      ? prisma.stockMovement.findMany({
          include: {
            variant: { include: { product: true } },
            user: { select: { id: true, name: true } },
          },
          orderBy: { createdAt: "desc" },
          take: 300,
        })
      : [],
    can("reports.view")
      ? prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 100 })
      : [],
  ]);

  const completedOrders = orders.filter((o) => !["CANCELLED", "RETURNED"].includes(o.status));
  const sum = (rows: typeof completedOrders, pick: (o: (typeof completedOrders)[number]) => number) =>
    roundMoney(rows.reduce((total, row) => total + pick(row), 0));
  const todayOrders = completedOrders.filter((o) => o.createdAt >= startOfToday);
  const onlineOrders = completedOrders.filter((o) => o.channel === "ONLINE");
  const posOrders = completedOrders.filter((o) => o.channel === "POS");
  const refunds = roundMoney(
    orders.flatMap((o) => o.payments).filter((p) => p.status === "REFUNDED")
      .reduce((total, p) => total + Math.abs(Number(p.amount)), 0),
  );
  const expenseTotal = roundMoney(expenses.reduce((total, e) => total + Number(e.amount), 0));
  const profit = profitSummary({
    grossSales: sum(completedOrders, (o) => Number(o.subtotal) + Number(o.tax)),
    discounts: sum(completedOrders, (o) => Number(o.discount)),
    refunds,
    costOfGoodsSold: sum(completedOrders, (o) => Number(o.costTotal)),
    operatingExpenses: expenseTotal,
  });

  const salesByDay = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(sevenDaysAgo.getTime() + index * 86400000);
    const next = new Date(day.getTime() + 86400000);
    const rows = completedOrders.filter((o) => o.createdAt >= day && o.createdAt < next);
    return {
      date: day.toISOString().slice(0, 10),
      online: sum(rows.filter((o) => o.channel === "ONLINE"), (o) => Number(o.total)),
      pos: sum(rows.filter((o) => o.channel === "POS"), (o) => Number(o.total)),
      orders: rows.length,
    };
  });

  const productSales = new Map<string, { name: string; quantity: number; revenue: number }>();
  const categorySales = new Map<string, number>();
  const paymentBreakdown = new Map<string, number>();
  const employeeSales = new Map<string, number>();
  for (const order of completedOrders) {
    paymentBreakdown.set(order.paymentMethod, (paymentBreakdown.get(order.paymentMethod) ?? 0) + Number(order.total));
    if (order.createdById) {
      employeeSales.set(order.createdById, (employeeSales.get(order.createdById) ?? 0) + Number(order.total));
    }
    for (const item of order.items) {
      const current = productSales.get(item.sku) ?? { name: item.productName, quantity: 0, revenue: 0 };
      current.quantity += item.quantity - item.returnedQty;
      current.revenue += Number(item.lineTotal);
      productSales.set(item.sku, current);
      const product = products.find((p) => p.variants.some((v) => v.id === item.variantId));
      const categoryName = product?.category.nameEn ?? "Other";
      categorySales.set(categoryName, (categorySales.get(categoryName) ?? 0) + Number(item.lineTotal));
    }
  }

  const allVariants = products.flatMap((p) => p.variants);
  const dashboard = {
    totalRevenue: sum(completedOrders, (o) => Number(o.total)),
    todaySales: sum(todayOrders, (o) => Number(o.total)),
    onlineSales: sum(onlineOrders, (o) => Number(o.total)),
    posSales: sum(posOrders, (o) => Number(o.total)),
    totalOrders: orders.length,
    pendingOrders: orders.filter((o) => o.status === "PENDING").length,
    deliveredOrders: orders.filter((o) => o.status === "DELIVERED").length,
    totalCustomers: customers.length,
    totalProducts: products.length,
    lowStock: allVariants.filter((v) => v.stockQuantity > 0 && v.stockQuantity <= v.minimumStock).length,
    outOfStock: allVariants.filter((v) => v.stockQuantity <= 0).length,
    totalExpenses: expenseTotal,
    refunds,
    ...profit,
    stockValue: roundMoney(allVariants.reduce((t, v) => t + Number(v.costPrice) * v.stockQuantity, 0)),
    salesByDay,
    topProducts: [...productSales.values()].sort((a, b) => b.quantity - a.quantity).slice(0, 8),
    categorySales: [...categorySales.entries()].map(([name, total]) => ({ name, total: roundMoney(total) })),
    paymentBreakdown: [...paymentBreakdown.entries()].map(([name, total]) => ({ name, total: roundMoney(total) })),
    employeeSales: [...employeeSales.entries()].map(([userId, total]) => ({
      name: employees.find((e) => e.id === userId)?.name ?? userId,
      total: roundMoney(total),
    })),
  };

  return json({
    user,
    settings,
    banners,
    categories,
    products,
    staff: {
      dashboard,
      orders,
      customers,
      suppliers,
      purchases,
      expenses,
      expenseCategories,
      employees,
      shifts,
      notifications,
      movements,
      auditLogs,
    },
  });
}
