export type CartLine = {
  variantId: string;
  quantity: number;
  unitPrice: number;
  costPrice: number;
  discount?: number;
  taxRate?: number;
};

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function calculateTotals(
  lines: CartLine[],
  options: { orderDiscount?: number; deliveryFee?: number } = {},
) {
  const subtotal = roundMoney(lines.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0));
  const lineDiscount = roundMoney(lines.reduce((sum, l) => sum + (l.discount ?? 0), 0));
  const discount = roundMoney(lineDiscount + (options.orderDiscount ?? 0));
  const taxable = Math.max(subtotal - discount, 0);
  const tax = roundMoney(
    lines.reduce((sum, l) => {
      const lineNet = Math.max(l.unitPrice * l.quantity - (l.discount ?? 0), 0);
      return sum + lineNet * ((l.taxRate ?? 0) / 100);
    }, 0),
  );
  const deliveryFee = roundMoney(options.deliveryFee ?? 0);
  const costTotal = roundMoney(lines.reduce((sum, l) => sum + l.costPrice * l.quantity, 0));
  return {
    subtotal,
    discount,
    tax,
    deliveryFee,
    costTotal,
    total: roundMoney(taxable + tax + deliveryFee),
  };
}

export function deliveryFeeFor(input: {
  method: string;
  city?: string;
  subtotal: number;
  settings: {
    defaultDeliveryFee: number;
    ownDeliveryFee: number;
    courierFee: number;
    pickupFee: number;
    freeDeliveryAbove: number;
    cityDeliveryFees?: Record<string, number>;
  };
}): number {
  if (input.method === "PICKUP" || input.method === "NONE") return input.settings.pickupFee;
  if (input.settings.freeDeliveryAbove > 0 && input.subtotal >= input.settings.freeDeliveryAbove) return 0;
  const cityFee = input.city ? input.settings.cityDeliveryFees?.[input.city] : undefined;
  if (typeof cityFee === "number") return cityFee;
  if (input.method === "COURIER") return input.settings.courierFee;
  if (input.method === "OWN_DELIVERY") return input.settings.ownDeliveryFee;
  return input.settings.defaultDeliveryFee;
}

export const ORDER_TRANSITIONS: Record<string, string[]> = {
  PENDING: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["PROCESSING", "READY_FOR_PICKUP", "CANCELLED"],
  PROCESSING: ["READY_FOR_DISPATCH", "READY_FOR_PICKUP", "CANCELLED"],
  READY_FOR_DISPATCH: ["SHIPPED", "CANCELLED"],
  READY_FOR_PICKUP: ["DELIVERED", "CANCELLED"],
  SHIPPED: ["DELIVERED", "RETURNED"],
  DELIVERED: ["RETURNED", "PARTIALLY_RETURNED"],
  PARTIALLY_RETURNED: ["RETURNED"],
  CANCELLED: [],
  RETURNED: [],
};

export function canTransitionOrder(from: string, to: string): boolean {
  return (ORDER_TRANSITIONS[from] ?? []).includes(to);
}

export function availableStock(variant: { stockQuantity: number; reservedStock: number }): number {
  return Math.max(variant.stockQuantity - variant.reservedStock, 0);
}

export function profitSummary(input: {
  grossSales: number;
  discounts: number;
  refunds: number;
  costOfGoodsSold: number;
  operatingExpenses: number;
}) {
  const netSales = roundMoney(input.grossSales - input.discounts - input.refunds);
  const grossProfit = roundMoney(netSales - input.costOfGoodsSold);
  const estimatedNetProfit = roundMoney(grossProfit - input.operatingExpenses);
  return { netSales, grossProfit, estimatedNetProfit };
}

export function formatPKR(value: number, locale: "en" | "ur" = "en"): string {
  return new Intl.NumberFormat(locale === "ur" ? "ur-PK" : "en-PK", {
    style: "currency",
    currency: "PKR",
    maximumFractionDigits: 0,
  }).format(value);
}
