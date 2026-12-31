export const PERMISSIONS = [
  "products.view", "products.create", "products.edit", "products.delete",
  "categories.manage", "inventory.view", "inventory.adjust",
  "pos.sell", "pos.discount", "pos.refund", "pos.history",
  "orders.view", "orders.manage", "delivery.view", "delivery.manage", "delivery.own",
  "customers.view", "customers.manage", "suppliers.manage", "purchases.manage",
  "expenses.view", "expenses.manage", "reports.view", "reports.financial",
  "employees.manage", "settings.manage", "notifications.view",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const ALL = [...PERMISSIONS];

export const ROLE_PERMISSIONS: Record<string, Permission[]> = {
  SUPER_ADMIN: ALL,
  SHOP_OWNER: ALL,
  SHOP_MANAGER: ALL.filter((p) => p !== "employees.manage"),
  CASHIER: ["products.view", "inventory.view", "pos.sell", "pos.history", "customers.view", "notifications.view"],
  INVENTORY_MANAGER: ["products.view", "products.create", "products.edit", "categories.manage", "inventory.view", "inventory.adjust", "suppliers.manage", "purchases.manage", "notifications.view"],
  ORDER_MANAGER: ["products.view", "inventory.view", "orders.view", "orders.manage", "delivery.view", "delivery.manage", "customers.view", "customers.manage", "notifications.view"],
  DELIVERY_PERSON: ["delivery.own", "notifications.view"],
  CUSTOMER: [],
};

export function hasPermission(
  user: { role: string; permissions?: string[] } | null | undefined,
  permission: Permission,
): boolean {
  if (!user) return false;
  if (user.permissions?.includes(permission)) return true;
  return (ROLE_PERMISSIONS[user.role] ?? []).includes(permission);
}

export function isStaff(user: { role: string } | null | undefined): boolean {
  return Boolean(user && user.role !== "CUSTOMER");
}
