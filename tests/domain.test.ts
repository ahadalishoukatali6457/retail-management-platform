import { describe, expect, it } from "vitest";
import {
  availableStock,
  calculateTotals,
  canTransitionOrder,
  deliveryFeeFor,
  profitSummary,
} from "../src/lib/domain";
import { hasPermission } from "../src/lib/permissions";
import { dictionary } from "../src/lib/i18n/dictionary";

describe("pricing", () => {
  it("calculates subtotal, discount, tax and total on the server side", () => {
    const totals = calculateTotals(
      [{ variantId: "v1", quantity: 2, unitPrice: 1000, costPrice: 600, discount: 100, taxRate: 10 }],
      { orderDiscount: 50, deliveryFee: 200 },
    );
    expect(totals.subtotal).toBe(2000);
    expect(totals.discount).toBe(150);
    expect(totals.tax).toBe(190);
    expect(totals.total).toBe(2240);
    expect(totals.costTotal).toBe(1200);
  });

  it("applies free delivery and city fees", () => {
    const settings = {
      defaultDeliveryFee: 250, ownDeliveryFee: 200, courierFee: 350,
      pickupFee: 0, freeDeliveryAbove: 5000, cityDeliveryFees: { Karachi: 400 },
    };
    expect(deliveryFeeFor({ method: "OWN_DELIVERY", city: "Lahore", subtotal: 1000, settings })).toBe(200);
    expect(deliveryFeeFor({ method: "COURIER", city: "Karachi", subtotal: 1000, settings })).toBe(400);
    expect(deliveryFeeFor({ method: "OWN_DELIVERY", city: "Lahore", subtotal: 6000, settings })).toBe(0);
    expect(deliveryFeeFor({ method: "PICKUP", subtotal: 1000, settings })).toBe(0);
  });
});

describe("inventory and orders", () => {
  it("subtracts reserved stock from availability", () => {
    expect(availableStock({ stockQuantity: 20, reservedStock: 3 })).toBe(17);
    expect(availableStock({ stockQuantity: 2, reservedStock: 5 })).toBe(0);
  });

  it("only allows valid order transitions", () => {
    expect(canTransitionOrder("PENDING", "CONFIRMED")).toBe(true);
    expect(canTransitionOrder("PENDING", "DELIVERED")).toBe(false);
    expect(canTransitionOrder("DELIVERED", "PARTIALLY_RETURNED")).toBe(true);
    expect(canTransitionOrder("CANCELLED", "CONFIRMED")).toBe(false);
  });
});

describe("profit and permissions", () => {
  it("does not confuse revenue with profit", () => {
    expect(profitSummary({
      grossSales: 100000, discounts: 5000, refunds: 2000,
      costOfGoodsSold: 60000, operatingExpenses: 15000,
    })).toEqual({ netSales: 93000, grossProfit: 33000, estimatedNetProfit: 18000 });
  });

  it("enforces role permissions", () => {
    expect(hasPermission({ role: "CASHIER" }, "pos.sell")).toBe(true);
    expect(hasPermission({ role: "CASHIER" }, "reports.financial")).toBe(false);
    expect(hasPermission({ role: "DELIVERY_PERSON" }, "delivery.own")).toBe(true);
    expect(hasPermission({ role: "CUSTOMER" }, "orders.view")).toBe(false);
    expect(hasPermission({ role: "CASHIER", permissions: ["reports.view"] }, "reports.view")).toBe(true);
  });
});

describe("translations", () => {
  it("keeps English and Urdu dictionaries in parity", () => {
    expect(Object.keys(dictionary.ur).sort()).toEqual(Object.keys(dictionary.en).sort());
  });
});
