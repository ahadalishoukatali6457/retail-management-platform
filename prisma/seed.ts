import { PrismaClient, Role } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

async function main() {
  const passwordHash = await bcrypt.hash("admin12345", 12);
  const staffPassword = await bcrypt.hash("staff12345", 12);

  const users = [
    { name: "Ahad Ali", email: "admin@ahadali.pk", phone: "0300-1234567", role: Role.SUPER_ADMIN, passwordHash },
    { name: "Shop Owner", email: "owner@ahadali.pk", phone: "0300-2222222", role: Role.SHOP_OWNER, passwordHash: staffPassword },
    { name: "Maryam Manager", email: "manager@ahadali.pk", phone: "0300-3333333", role: Role.SHOP_MANAGER, passwordHash: staffPassword },
    { name: "Bilal Cashier", email: "cashier@ahadali.pk", phone: "0300-4444444", role: Role.CASHIER, passwordHash: staffPassword },
    { name: "Usman Inventory", email: "inventory@ahadali.pk", phone: "0300-5555555", role: Role.INVENTORY_MANAGER, passwordHash: staffPassword },
    { name: "Fatima Orders", email: "orders@ahadali.pk", phone: "0300-6666666", role: Role.ORDER_MANAGER, passwordHash: staffPassword },
    { name: "Ali Delivery", email: "delivery@ahadali.pk", phone: "0300-7777777", role: Role.DELIVERY_PERSON, passwordHash: staffPassword },
  ];
  for (const user of users) {
    await prisma.user.upsert({
      where: { email: user.email },
      update: { name: user.name, role: user.role, isActive: true },
      create: user,
    });
  }

  const realAdminEmail = process.env.REAL_ADMIN_EMAIL?.trim().toLowerCase();
  const realAdminPassword = process.env.REAL_ADMIN_PASSWORD;
  if (realAdminEmail && realAdminPassword) {
    const realHash = await bcrypt.hash(realAdminPassword, 12);
    await prisma.user.upsert({
      where: { email: realAdminEmail },
      update: { name: "Ahad Ali", role: Role.SUPER_ADMIN, isActive: true, passwordHash: realHash },
      create: { name: "Ahad Ali", email: realAdminEmail, role: Role.SUPER_ADMIN, passwordHash: realHash },
    });
  }

  await prisma.shopSettings.upsert({
    where: { id: "main" },
    update: { phone: "", email: null, whatsappNumber: "923443287538" },
    create: {
      id: "main",
      shopNameEn: "Ahad Ali Retail",
      shopNameUr: "احد علی ریٹیل",
      phone: "",
      whatsappNumber: "923443287538",
      email: null,
      addressEn: "Main Bazaar Road, Lahore, Pakistan",
      addressUr: "مین بازار روڈ، لاہور، پاکستان",
      cityDeliveryFees: { Lahore: 200, Karachi: 350, Islamabad: 300 },
      returnPolicyEn: "Unused items can be returned within 7 days with the receipt.",
      returnPolicyUr: "غیر استعمال شدہ اشیاء رسید کے ساتھ 7 دن میں واپس ہو سکتی ہیں۔",
    },
  });

  const categoryData = [
    ["Grocery", "کریانہ", "grocery", true],
    ["Electronics", "الیکٹرانکس", "electronics", true],
    ["Clothing", "کپڑے", "clothing", true],
    ["Mobile Accessories", "موبائل لوازمات", "mobile-accessories", true],
    ["Cosmetics", "کاسمیٹکس", "cosmetics", false],
    ["Home & Kitchen", "گھر اور باورچی خانہ", "home-kitchen", true],
    ["Stationery", "اسٹیشنری", "stationery", false],
    ["Household Items", "گھریلو اشیاء", "household", false],
  ] as const;
  const categories: Record<string, string> = {};
  for (const [nameEn, nameUr, slug, isFeatured] of categoryData) {
    const category = await prisma.category.upsert({
      where: { slug },
      update: { nameEn, nameUr, isFeatured },
      create: { nameEn, nameUr, slug, isFeatured },
    });
    categories[slug] = category.id;
  }
  const riceSub = await prisma.category.upsert({
    where: { slug: "rice-flour" },
    update: {},
    create: {
      nameEn: "Rice & Flour",
      nameUr: "چاول اور آٹا",
      slug: "rice-flour",
      parentId: categories.grocery,
    },
  });
  categories["rice-flour"] = riceSub.id;

  const productData = [
    // nameEn, nameUr, slug, sku, barcode, brand, category, featured, variantName, cost, price, discount, stock, min
    ["Basmati Rice", "باسمتی چاول", "basmati-rice", "GRC-RICE-001", "8964001000011", "Ahad Foods", "rice-flour", true, "5 kg", 1450, 1750, 1650, 60, 10],
    ["Whole Wheat Flour", "گندم کا آٹا", "whole-wheat-flour", "GRC-FLR-002", "8964001000028", "Ahad Foods", "rice-flour", true, "10 kg", 1180, 1390, null, 45, 10],
    ["Cooking Oil", "کھانا پکانے کا تیل", "cooking-oil", "GRC-OIL-003", "8964001000035", "Safa", "grocery", true, "1 litre", 520, 640, 599, 80, 15],
    ["Wireless Earbuds", "وائرلیس ایئر بڈز", "wireless-earbuds", "ELC-EAR-101", "8964002001015", "SoundPro", "electronics", true, "Black", 2800, 4200, 3799, 35, 5],
    ["LED Bulb 12W", "ایل ای ڈی بلب 12 واٹ", "led-bulb-12w", "ELC-LED-102", "8964002001022", "BrightLite", "electronics", false, "Warm white", 280, 450, null, 120, 20],
    ["Men Cotton T-Shirt", "مردانہ کاٹن ٹی شرٹ", "men-cotton-tshirt", "CLT-TSH-201", "8964003002018", "UrbanWear", "clothing", true, "Medium / Blue", 750, 1299, 1099, 50, 8],
    ["Women Lawn Suit", "خواتین لان سوٹ", "women-lawn-suit", "CLT-LWN-202", "8964003002025", "GulStyle", "clothing", true, "Unstitched", 2100, 3499, 2999, 28, 5],
    ["Fast Charging Cable", "فاسٹ چارجنگ کیبل", "fast-charging-cable", "MOB-CBL-301", "8964004003014", "ChargeX", "mobile-accessories", true, "Type-C / 1m", 320, 650, 549, 90, 15],
    ["Phone Case", "فون کور", "phone-case", "MOB-CSE-302", "8964004003021", "GuardPro", "mobile-accessories", false, "Clear", 250, 550, null, 70, 10],
    ["Herbal Shampoo", "ہربل شیمپو", "herbal-shampoo", "COS-SHM-401", "8964005004017", "NatureCare", "cosmetics", false, "500 ml", 420, 699, 629, 40, 8],
    ["Non-stick Frying Pan", "نان اسٹک فرائنگ پین", "nonstick-frying-pan", "HOM-PAN-501", "8964006005010", "KitchenKing", "home-kitchen", true, "28 cm", 1650, 2499, 2199, 22, 5],
    ["Notebook Pack", "نوٹ بک پیک", "notebook-pack", "STN-NTB-601", "8964007006013", "WriteWell", "stationery", false, "Pack of 6", 480, 750, null, 65, 10],
    ["Laundry Detergent", "کپڑے دھونے کا پاؤڈر", "laundry-detergent", "HOU-DET-701", "8964008007016", "CleanPlus", "household", true, "2 kg", 690, 920, 849, 55, 10],
    ["Bluetooth Speaker", "بلوٹوتھ اسپیکر", "bluetooth-speaker", "ELC-SPK-103", "8964002001039", "SoundPro", "electronics", true, "Portable", 2400, 3999, null, 4, 5],
  ] as const;

  const variants: Record<string, string> = {};
  const productIds: Record<string, string> = {};
  for (const [nameEn, nameUr, slug, sku, barcode, brand, categorySlug, isFeatured, variantName, cost, price, discount, stock, min] of productData) {
    const product = await prisma.product.upsert({
      where: { slug },
      update: { nameEn, nameUr, brand, isFeatured, status: "ACTIVE", images: [`/products/${slug}.jpg`] },
      create: {
        nameEn, nameUr, slug, sku, barcode, brand, isFeatured,
        categoryId: categories[categorySlug],
        descriptionEn: `${nameEn} available at Ahad Ali Retail with same shared stock for online and counter sales.`,
        descriptionUr: `${nameUr} احد علی ریٹیل پر دستیاب ہے۔ آن لائن اور کاؤنٹر فروخت کے لیے ایک ہی اسٹاک استعمال ہوتا ہے۔`,
        images: [`/products/${slug}.jpg`],
      },
    });
    productIds[slug] = product.id;
    const variant = await prisma.productVariant.upsert({
      where: { sku: `${sku}-V1` },
      update: { nameEn: variantName, nameUr: variantName, costPrice: cost, sellingPrice: price, discountPrice: discount },
      create: {
        productId: product.id,
        nameEn: variantName,
        nameUr: variantName,
        sku: `${sku}-V1`,
        barcode,
        costPrice: cost,
        sellingPrice: price,
        discountPrice: discount,
        stockQuantity: stock,
        minimumStock: min,
        attributes: { option: variantName },
      },
    });
    variants[slug] = variant.id;
  }

  // Extra variants to prove variant-wise inventory.
  const tshirt = await prisma.product.findUniqueOrThrow({ where: { slug: "men-cotton-tshirt" } });
  await prisma.productVariant.upsert({
    where: { sku: "CLT-TSH-201-V2" },
    update: {},
    create: {
      productId: tshirt.id, nameEn: "Large / Black", nameUr: "بڑا / کالا",
      sku: "CLT-TSH-201-V2", barcode: "8964003002032",
      costPrice: 750, sellingPrice: 1299, discountPrice: 1099,
      stockQuantity: 32, minimumStock: 8,
      attributes: { size: "Large", color: "Black" },
    },
  });

  const customers = [
    ["Ahmed Raza", "0321-1111111", "ahmed@example.com", "Lahore", "House 12, Model Town, Lahore"],
    ["Ayesha Khan", "0333-2222222", "ayesha@example.com", "Karachi", "Flat 4B, Clifton, Karachi"],
    ["Usman Tariq", "0345-3333333", "usman@example.com", "Islamabad", "Street 8, G-11, Islamabad"],
    ["Hassan Javed", "0301-4444444", "hassan@example.com", "Lahore", "House 5, Johar Town, Lahore"],
    ["Mahnoor Fatima", "0322-5555555", "mahnoor@example.com", "Lahore", "House 21, DHA Phase 5, Lahore"],
    ["Ali Hamza", "0334-6666666", "hamza@example.com", "Karachi", "House 9, Gulshan-e-Iqbal, Karachi"],
    ["Zainab Noor", "0346-7777777", "zainab@example.com", "Islamabad", "House 3, F-10, Islamabad"],
    ["Bilal Ahmed", "0300-8888888", "bilal@example.com", "Lahore", "House 17, Wapda Town, Lahore"],
  ] as const;
  const customerIds: string[] = [];
  for (const [name, phone, email, city, address] of customers) {
    const customer = await prisma.customer.upsert({
      where: { phone },
      update: { name, email, city, address },
      create: { name, phone, email, city, address },
    });
    customerIds.push(customer.id);
  }

  const suppliers = [
    ["Punjab Wholesale Traders", "Imran Sheikh", "042-35770001", "Lahore"],
    ["Karachi Electronics Distributors", "Naveed Akhtar", "021-32440002", "Karachi"],
  ] as const;
  const supplierIds: string[] = [];
  for (const [name, contact, phone, address] of suppliers) {
    const existing = await prisma.supplier.findFirst({ where: { name } });
    const supplier = existing ?? await prisma.supplier.create({ data: { name, contact, phone, address } });
    supplierIds.push(supplier.id);
  }

  const expenseCategories = [
    ["Rent", "کرایہ"], ["Electricity", "بجلی"], ["Salaries", "تنخواہیں"],
    ["Internet", "انٹرنیٹ"], ["Delivery", "ڈیلیوری"], ["Maintenance", "مرمت"],
    ["Marketing", "مارکیٹنگ"], ["Other", "دیگر"],
  ] as const;
  for (const [nameEn, nameUr] of expenseCategories) {
    const existing = await prisma.expenseCategory.findFirst({ where: { nameEn } });
    if (!existing) await prisma.expenseCategory.create({ data: { nameEn, nameUr } });
  }
  // Realistic monthly operating expenses, kept clearly below gross profit so
  // the demo dashboard shows a profitable shop. Seeded titles are updated on
  // re-run so the demo numbers stay as designed.
  const daysAgo = (days: number, hour = 11) => {
    const date = new Date();
    date.setDate(date.getDate() - days);
    date.setHours(hour, 15, 0, 0);
    return date;
  };
  const expenseData = [
    ["Rent", "Shop rent - current month", 32000, 27],
    ["Electricity", "Electricity bill", 6400, 20],
    ["Internet", "Internet and phone", 2800, 18],
    ["Delivery", "Delivery fuel and rider costs", 3600, 5],
    ["Marketing", "Social media marketing", 2500, 12],
  ] as const;
  for (const [categoryName, title, amount, days] of expenseData) {
    const category = await prisma.expenseCategory.findFirstOrThrow({ where: { nameEn: categoryName } });
    const existing = await prisma.expense.findFirst({ where: { title } });
    if (existing) {
      await prisma.expense.update({
        where: { id: existing.id },
        data: { categoryId: category.id, amount, expenseDate: daysAgo(days) },
      });
    } else {
      await prisma.expense.create({
        data: { categoryId: category.id, title, amount, expenseDate: daysAgo(days) },
      });
    }
  }

  const banners = [
    ["Weekly Grocery Savings", "ہفتہ وار کریانہ بچت", "Fresh stock, fair prices, home delivery.", "تازہ اسٹاک، مناسب قیمتیں، گھر ڈیلیوری۔"],
    ["Electronics and Mobile Accessories", "الیکٹرانکس اور موبائل لوازمات", "Everyday tech with counter and online support.", "روزمرہ ٹیک، کاؤنٹر اور آن لائن سپورٹ کے ساتھ۔"],
  ] as const;
  for (const [titleEn, titleUr, subtitleEn, subtitleUr] of banners) {
    const existing = await prisma.banner.findFirst({ where: { titleEn } });
    if (!existing) await prisma.banner.create({ data: { titleEn, titleUr, subtitleEn, subtitleUr } });
  }

  // Demo sales history: 50 orders over the last 28 days (30 online, 20 POS)
  // so the dashboard, 7-day chart and top-products list look like a real,
  // profitable shop. Created once; re-running the seed does not duplicate
  // orders or deduct stock twice.
  const baskets: Record<string, [string, number][]> = {
    A: [["basmati-rice", 2], ["cooking-oil", 3], ["whole-wheat-flour", 1], ["laundry-detergent", 1]],
    B: [["wireless-earbuds", 1], ["fast-charging-cable", 2], ["phone-case", 1]],
    C: [["women-lawn-suit", 1], ["men-cotton-tshirt", 2]],
    D: [["nonstick-frying-pan", 1], ["led-bulb-12w", 4], ["laundry-detergent", 2]],
    E: [["basmati-rice", 1], ["herbal-shampoo", 2], ["notebook-pack", 2], ["cooking-oil", 2]],
    F: [["cooking-oil", 2], ["fast-charging-cable", 1], ["herbal-shampoo", 1]],
    G: [["men-cotton-tshirt", 1], ["phone-case", 1], ["led-bulb-12w", 2]],
    H: [["bluetooth-speaker", 1], ["fast-charging-cable", 1]],
    I: [["wireless-earbuds", 2], ["women-lawn-suit", 1], ["basmati-rice", 2]],
    J: [["whole-wheat-flour", 2], ["basmati-rice", 2], ["cooking-oil", 4], ["notebook-pack", 1]],
    K: [["wireless-earbuds", 1], ["nonstick-frying-pan", 1], ["fast-charging-cable", 2]],
    L: [["women-lawn-suit", 2], ["herbal-shampoo", 1], ["laundry-detergent", 2]],
  };
  const schedule: [number, "ONLINE" | "POS", string][] = [
    [27, "ONLINE", "J"], [26, "POS", "F"], [26, "ONLINE", "A"], [25, "ONLINE", "B"],
    [24, "POS", "G"], [24, "ONLINE", "B"], [23, "POS", "A"], [22, "ONLINE", "C"],
    [21, "POS", "B"], [21, "ONLINE", "D"], [20, "POS", "E"], [19, "ONLINE", "I"],
    [18, "POS", "G"], [18, "ONLINE", "E"], [17, "ONLINE", "D"], [16, "POS", "A"],
    [15, "POS", "H"], [15, "ONLINE", "C"], [14, "ONLINE", "B"], [13, "POS", "J"],
    [12, "POS", "F"], [12, "ONLINE", "I"], [11, "ONLINE", "C"], [10, "ONLINE", "K"],
    [10, "POS", "A"], [9, "POS", "G"], [9, "ONLINE", "K"], [8, "ONLINE", "E"],
    [8, "ONLINE", "L"], [7, "ONLINE", "L"], [7, "POS", "F"], [7, "ONLINE", "D"],
    [6, "POS", "H"], [6, "ONLINE", "J"], [5, "POS", "F"], [5, "ONLINE", "C"],
    [4, "POS", "G"], [4, "ONLINE", "E"], [3, "POS", "A"], [3, "ONLINE", "B"],
    [3, "ONLINE", "J"], [2, "POS", "F"], [2, "ONLINE", "I"], [2, "ONLINE", "D"],
    [1, "POS", "G"], [1, "ONLINE", "C"], [1, "ONLINE", "E"], [0, "POS", "F"],
    [0, "ONLINE", "B"], [0, "ONLINE", "A"],
  ];

  const seededOrders = await prisma.order.count({
    where: { orderNumber: { startsWith: "ORD-2" } },
  });
  if (seededOrders === 0) {
    const cashier = await prisma.user.findUniqueOrThrow({ where: { email: "cashier@ahadali.pk" } });
    const deliveryPerson = await prisma.user.findUniqueOrThrow({ where: { email: "delivery@ahadali.pk" } });
    const variantRows = await prisma.productVariant.findMany({
      where: { id: { in: Object.values(variants) } },
    });
    const variantBySlug = new Map(
      Object.entries(variants).map(([slug, id]) => [slug, variantRows.find((v) => v.id === id)!]),
    );
    const stockNow = new Map(variantRows.map((v) => [v.id, v.stockQuantity]));
    const cityFees: Record<string, number> = { Lahore: 200, Karachi: 350, Islamabad: 300 };
    let onlineSeq = 2000;
    let posSeq = 2000;

    for (const [index, [days, channel, basketKey]] of schedule.entries()) {
      const isPos = channel === "POS";
      const status = isPos || days >= 3
        ? "DELIVERED"
        : days === 2
          ? "CONFIRMED"
          : days === 1
            ? index % 2 === 0 ? "PROCESSING" : "CONFIRMED"
            : basketKey === "B" ? "PENDING" : "CONFIRMED";
      const customerIndex = isPos && index % 3 !== 0 ? -1 : index % customers.length;
      const customer = customerIndex >= 0 ? customers[customerIndex] : null;
      const createdAt = days === 0
        ? new Date(Date.now() - (index % 3 + 1) * 2 * 3600000)
        : daysAgo(days, 10 + (index % 9));
      const lines = baskets[basketKey].map(([slug, quantity]) => {
        const variant = variantBySlug.get(slug)!;
        const unitPrice = Number(variant.discountPrice ?? variant.sellingPrice);
        return { slug, variant, quantity, unitPrice, lineTotal: unitPrice * quantity };
      });
      const subtotal = lines.reduce((sum, line) => sum + line.lineTotal, 0);
      const costTotal = lines.reduce(
        (sum, line) => sum + Number(line.variant.costPrice) * line.quantity, 0,
      );
      const city = customer?.[3] ?? "Lahore";
      const deliveryFee = isPos || subtotal >= 5000 ? 0 : cityFees[city] ?? 250;
      const total = subtotal + deliveryFee;
      const paymentMethod = isPos
        ? (["CASH", "CARD", "DIGITAL_WALLET"] as const)[index % 3]
        : index % 5 === 4 ? "BANK_TRANSFER" : "COD";
      const paid = isPos || status === "DELIVERED";
      const orderNumber = isPos ? `POS-${++posSeq}` : `ORD-${++onlineSeq}`;
      const amountReceived = paymentMethod === "CASH" ? Math.ceil(total / 500) * 500 : total;

      const order = await prisma.order.create({
        data: {
          orderNumber,
          channel,
          status,
          customerId: customerIndex >= 0 ? customerIds[customerIndex] : null,
          customerName: customer?.[0] ?? "Walk-in customer",
          customerPhone: customer?.[1] ?? "0300-0000000",
          customerEmail: customer?.[2] ?? null,
          city,
          address: customer?.[4] ?? "Counter sale",
          deliveryMethod: isPos ? "NONE" : city === "Lahore" ? "OWN_DELIVERY" : "COURIER",
          paymentMethod,
          paymentStatus: paid ? "PAID" : "PENDING",
          subtotal,
          deliveryFee,
          total,
          costTotal,
          amountReceived: paid ? amountReceived : 0,
          changeGiven: paid && paymentMethod === "CASH" ? amountReceived - total : 0,
          stockDeducted: status !== "PENDING",
          createdById: isPos ? cashier.id : null,
          createdAt,
          items: {
            create: lines.map((line) => ({
              variantId: line.variant.id,
              productName: productData.find((p) => p[2] === line.slug)![0],
              variantName: line.variant.nameEn,
              sku: line.variant.sku,
              quantity: line.quantity,
              unitPrice: line.unitPrice,
              costPrice: line.variant.costPrice,
              lineTotal: line.lineTotal,
              createdAt,
            })),
          },
          payments: paid
            ? { create: [{ method: paymentMethod, status: "PAID", amount: total, createdAt }] }
            : undefined,
          statusHistory: {
            create: (status === "PENDING"
              ? [{ toStatus: "PENDING" as const }]
              : status === "CONFIRMED"
                ? [{ toStatus: "PENDING" as const }, { fromStatus: "PENDING" as const, toStatus: "CONFIRMED" as const }]
                : status === "PROCESSING"
                  ? [
                      { toStatus: "PENDING" as const },
                      { fromStatus: "PENDING" as const, toStatus: "CONFIRMED" as const },
                      { fromStatus: "CONFIRMED" as const, toStatus: "PROCESSING" as const },
                    ]
                  : [
                      { toStatus: "PENDING" as const },
                      { fromStatus: "PENDING" as const, toStatus: "CONFIRMED" as const },
                      { fromStatus: "CONFIRMED" as const, toStatus: "DELIVERED" as const },
                    ]
            ).map((entry) => ({ ...entry, createdAt })),
          },
          delivery: isPos
            ? undefined
            : {
                create: {
                  status: status === "DELIVERED" ? "DELIVERED" : status === "PENDING" ? "UNASSIGNED" : "ASSIGNED",
                  deliveryPersonId: status === "PENDING" ? null : deliveryPerson.id,
                  deliveryFee,
                  cashCollected: status === "DELIVERED" && paymentMethod === "COD" ? total : 0,
                  assignedAt: status === "PENDING" ? null : createdAt,
                  deliveredAt: status === "DELIVERED" ? new Date(createdAt.getTime() + 86400000) : null,
                  createdAt,
                },
              },
        },
      });

      // Mirror the real flow: confirmed/POS sales deduct stock, a pending
      // online order only reserves it. Every change writes a movement.
      for (const line of lines) {
        const previous = stockNow.get(line.variant.id)!;
        if (status === "PENDING") {
          await prisma.productVariant.update({
            where: { id: line.variant.id },
            data: { reservedStock: { increment: line.quantity } },
          });
          await prisma.stockMovement.create({
            data: {
              variantId: line.variant.id, type: "RESERVATION", quantity: line.quantity,
              previousQuantity: previous, newQuantity: previous,
              referenceType: "Order", referenceId: order.id, createdAt,
            },
          });
        } else {
          const next = previous - line.quantity;
          stockNow.set(line.variant.id, next);
          await prisma.productVariant.update({
            where: { id: line.variant.id },
            data: { stockQuantity: next },
          });
          await prisma.stockMovement.create({
            data: {
              variantId: line.variant.id,
              type: isPos ? "POS_SALE" : "ONLINE_ORDER",
              quantity: -line.quantity,
              previousQuantity: previous, newQuantity: next,
              referenceType: "Order", referenceId: order.id,
              userId: isPos ? cashier.id : null, createdAt,
            },
          });
        }
      }
    }
  }

  // Two received purchases so Purchases/Suppliers screens are not empty.
  const purchaseData = [
    ["PUR-2001", 0, 24, [["basmati-rice", 40], ["cooking-oil", 60], ["whole-wheat-flour", 30]]],
    ["PUR-2002", 1, 17, [["wireless-earbuds", 20], ["fast-charging-cable", 50], ["led-bulb-12w", 80]]],
  ] as const;
  for (const [purchaseNumber, supplierIndex, days, items] of purchaseData) {
    const existing = await prisma.purchase.findUnique({ where: { purchaseNumber } });
    if (existing) continue;
    const lines = await Promise.all(items.map(async ([slug, quantity]) => {
      const variant = await prisma.productVariant.findUniqueOrThrow({ where: { id: variants[slug] } });
      return { slug, quantity, variant };
    }));
    const subtotal = lines.reduce((sum, l) => sum + Number(l.variant.costPrice) * l.quantity, 0);
    await prisma.purchase.create({
      data: {
        purchaseNumber,
        supplierId: supplierIds[supplierIndex],
        status: "RECEIVED",
        subtotal,
        total: subtotal,
        paidAmount: subtotal,
        orderedAt: daysAgo(days + 2),
        receivedAt: daysAgo(days),
        createdAt: daysAgo(days + 2),
        items: {
          create: lines.map((l) => ({
            productId: productIds[l.slug],
            variantId: l.variant.id,
            quantity: l.quantity,
            receivedQuantity: l.quantity,
            costPrice: l.variant.costPrice,
          })),
        },
      },
    });
  }

  // A few in-app notifications for the demo.
  const notificationData = [
    ["NEW_ORDER", "New online order received", "نیا آن لائن آرڈر موصول ہوا", "A new online order is waiting for confirmation.", "نیا آن لائن آرڈر تصدیق کا منتظر ہے۔"],
    ["LOW_STOCK", "Low stock alert", "کم اسٹاک الرٹ", "Bluetooth Speaker stock is below the minimum level.", "بلوٹوتھ اسپیکر کا اسٹاک کم از کم سطح سے نیچے ہے۔"],
    ["ORDER_DELIVERED", "Order delivered", "آرڈر پہنچا دیا گیا", "A recent order was delivered and cash collected.", "حالیہ آرڈر پہنچا دیا گیا اور نقدی وصول ہو گئی۔"],
  ] as const;
  for (const [type, titleEn, titleUr, bodyEn, bodyUr] of notificationData) {
    const existing = await prisma.notification.findFirst({ where: { type, titleEn } });
    if (!existing) {
      await prisma.notification.create({ data: { type, titleEn, titleUr, bodyEn, bodyUr } });
    }
  }

  // Keep customer totals in sync with their orders.
  for (const customerId of customerIds) {
    const orders = await prisma.order.findMany({
      where: { customerId, status: { notIn: ["CANCELLED", "RETURNED"] } },
      orderBy: { createdAt: "desc" },
      select: { total: true, createdAt: true },
    });
    await prisma.customer.update({
      where: { id: customerId },
      data: {
        totalOrders: orders.length,
        totalSpent: orders.reduce((sum, o) => sum + Number(o.total), 0),
        lastOrderAt: orders[0]?.createdAt ?? null,
      },
    });
  }

  console.log("Seed complete. Admin: admin@ahadali.pk / admin12345");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => prisma.$disconnect());
