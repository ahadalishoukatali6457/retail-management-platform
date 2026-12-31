"use client";

import { useMemo, useState, type ReactNode } from "react";
import {
  BarChart3, Bell, Boxes, Download, Package, Plus, Printer, Receipt,
  ShoppingBag, Truck, Users, Wallet,
} from "lucide-react";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { Input } from "./ui/input";
import { Badge } from "./ui/badge";
import {
  Barcode, DataTable, EmptyState, Field, Modal, StatCard, TextField,
  available, downloadCsv, money, printHtml, productName, runAction,
  variantName, variantPrice, type AnyRecord, type Translate,
} from "./shared";
import type { Locale } from "@/lib/i18n/dictionary";
import { PERMISSIONS } from "@/lib/permissions";

export type AdminProps = {
  view: string;
  data: AnyRecord;
  locale: Locale;
  t: Translate;
  refresh: () => Promise<void>;
  toast: (message: string) => void;
  user: AnyRecord;
};

type FormField = {
  name: string;
  label: string;
  type?: "text" | "number" | "email" | "password" | "date" | "select" | "textarea" | "checkbox";
  options?: { value: string; label: string }[];
  required?: boolean;
};

function FormDialog({
  title, fields, initial, submitLabel, onClose, onSubmit,
}: {
  title: string;
  fields: FormField[];
  initial: AnyRecord;
  submitLabel: string;
  onClose: () => void;
  onSubmit: (values: AnyRecord) => Promise<void>;
}) {
  const [values, setValues] = useState<AnyRecord>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  return (
    <Modal title={title} onClose={onClose} wide={fields.length > 8}>
      <form
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          try {
            const payload: AnyRecord = {};
            for (const field of fields) {
              const value = values[field.name];
              payload[field.name] =
                field.type === "number" ? Number(value || 0)
                : field.type === "checkbox" ? Boolean(value)
                : value;
            }
            await onSubmit(payload);
            onClose();
          } catch (err) {
            setError(err instanceof Error ? err.message : "Something went wrong.");
          } finally {
            setBusy(false);
          }
        }}
      >
        {fields.map((field) => (
          <Field key={field.name} label={field.label}>
            {field.type === "select" ? (
              <select
                value={String(values[field.name] ?? "")}
                required={field.required}
                onChange={(e) => setValues({ ...values, [field.name]: e.target.value })}
              >
                <option value="">—</option>
                {field.options?.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            ) : field.type === "textarea" ? (
              <textarea
                rows={3}
                value={String(values[field.name] ?? "")}
                required={field.required}
                onChange={(e) => setValues({ ...values, [field.name]: e.target.value })}
              />
            ) : field.type === "checkbox" ? (
              <input
                type="checkbox"
                className="h-5 w-5 accent-indigo-600"
                checked={Boolean(values[field.name])}
                onChange={(e) => setValues({ ...values, [field.name]: e.target.checked })}
              />
            ) : (
              <Input
                type={field.type ?? "text"}
                value={String(values[field.name] ?? "")}
                required={field.required}
                onChange={(e) => setValues({ ...values, [field.name]: e.target.value })}
              />
            )}
          </Field>
        ))}
        {error ? <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 sm:col-span-2 dark:bg-red-950 dark:text-red-300">{error}</p> : null}
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? "…" : submitLabel}</Button>
        </div>
      </form>
    </Modal>
  );
}

function SectionHead({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-2xl font-bold">{title}</h2>
      {action}
    </div>
  );
}

export function AdminView(props: AdminProps) {
  const { view, data, locale, t, refresh, toast } = props;
  const staff = data.staff ?? {};
  const dashboard = staff.dashboard ?? {};
  const products: AnyRecord[] = data.products ?? [];
  const categories: AnyRecord[] = data.categories ?? [];
  const orders: AnyRecord[] = staff.orders ?? [];
  const [dialog, setDialog] = useState<ReactNode>(null);
  const [search, setSearch] = useState("");
  const [reportFrom, setReportFrom] = useState("");
  const [reportTo, setReportTo] = useState("");

  const act = async (type: string, payload: AnyRecord, message = t("saved")) => {
    await runAction(type, payload);
    toast(message);
    await refresh();
  };

  const openForm = (
    title: string,
    fields: FormField[],
    initial: AnyRecord,
    submit: (values: AnyRecord) => Promise<void>,
  ) => setDialog(
    <FormDialog
      title={title}
      fields={fields}
      initial={initial}
      submitLabel={t("save")}
      onClose={() => setDialog(null)}
      onSubmit={submit}
    />,
  );

  const categoryOptions = categories.map((c) => ({
    value: c.id,
    label: locale === "ur" ? c.nameUr : c.nameEn,
  }));
  const variantOptions = products.flatMap((p) =>
    p.variants.map((v: AnyRecord) => ({
      value: v.id,
      label: `${productName(p, locale)} — ${variantName(v, locale)} (${v.sku})`,
    })),
  );

  const filteredOrders = useMemo(() => orders.filter((order) => {
    const text = `${order.orderNumber} ${order.customerName} ${order.customerPhone} ${order.status}`.toLowerCase();
    const date = String(order.createdAt).slice(0, 10);
    return text.includes(search.toLowerCase())
      && (!reportFrom || date >= reportFrom)
      && (!reportTo || date <= reportTo);
  }), [orders, search, reportFrom, reportTo]);

  const invoiceHtml = (order: AnyRecord) => `
    <h1>${data.settings?.shopNameEn ?? "Ahad Ali Retail"}</h1>
    <p class="center muted">${data.settings?.addressEn ?? ""}<br>${data.settings?.phone ?? ""}</p>
    <div class="row"><span>Invoice</span><strong>${order.orderNumber}</strong></div>
    <div class="row"><span>Date</span><span>${new Date(order.createdAt).toLocaleString()}</span></div>
    <div class="row"><span>Customer</span><span>${order.customerName} · ${order.customerPhone}</span></div>
    <table><thead><tr><th>Item</th><th>Qty</th><th class="right">Price</th><th class="right">Total</th></tr></thead>
    <tbody>${order.items.map((item: AnyRecord) => `<tr><td>${item.productName} (${item.variantName})</td><td>${item.quantity}</td><td class="right">${money(item.unitPrice, locale)}</td><td class="right">${money(item.lineTotal, locale)}</td></tr>`).join("")}</tbody></table>
    <div class="row"><span>Subtotal</span><span>${money(order.subtotal, locale)}</span></div>
    <div class="row"><span>Discount</span><span>-${money(order.discount, locale)}</span></div>
    <div class="row"><span>Tax</span><span>${money(order.tax, locale)}</span></div>
    <div class="row"><span>Delivery</span><span>${money(order.deliveryFee, locale)}</span></div>
    <div class="row total"><span>Grand total</span><span>${money(order.total, locale)}</span></div>
    <p class="muted">${data.settings?.returnPolicyEn ?? ""}</p>`;

  if (view === "dashboard") {
    const maxSales = Math.max(...(dashboard.salesByDay ?? []).map((d: AnyRecord) => d.online + d.pos), 1);
    return (
      <div className="space-y-6">
        <SectionHead title={t("dashboard")} />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label={t("totalRevenue")} value={money(dashboard.totalRevenue, locale)} />
          <StatCard label={t("todaySales")} value={money(dashboard.todaySales, locale)} />
          <StatCard label={t("onlineSales")} value={money(dashboard.onlineSales, locale)} />
          <StatCard label={t("posSales")} value={money(dashboard.posSales, locale)} />
          <StatCard label={t("totalOrders")} value={String(dashboard.totalOrders ?? 0)} hint={`${t("pendingOrders")}: ${dashboard.pendingOrders ?? 0}`} />
          <StatCard label={t("deliveredOrders")} value={String(dashboard.deliveredOrders ?? 0)} />
          <StatCard label={t("totalCustomers")} value={String(dashboard.totalCustomers ?? 0)} />
          <StatCard label={t("totalProducts")} value={String(dashboard.totalProducts ?? 0)} hint={`${t("lowStock")}: ${dashboard.lowStock ?? 0} · ${t("outOfStock")}: ${dashboard.outOfStock ?? 0}`} />
          <StatCard label={t("totalExpenses")} value={money(dashboard.totalExpenses, locale)} />
          <StatCard label={t("grossProfit")} value={money(dashboard.grossProfit, locale)} />
          <StatCard label={t("estimatedNetProfit")} value={money(dashboard.estimatedNetProfit, locale)} />
          <StatCard label={t("stockValue")} value={money(dashboard.stockValue, locale)} />
        </div>

        <div className="grid gap-4 xl:grid-cols-3">
          <Card className="p-5 xl:col-span-2">
            <h3 className="mb-4 flex items-center gap-2 font-bold"><BarChart3 className="h-5 w-5" />{t("salesChart")}</h3>
            <div className="flex h-52 items-end gap-3">
              {(dashboard.salesByDay ?? []).map((day: AnyRecord) => (
                <div key={day.date} className="flex flex-1 flex-col items-center gap-2">
                  <div className="flex w-full items-end justify-center gap-1" style={{ height: 170 }}>
                    <div className="w-4 rounded-t bg-indigo-500" style={{ height: `${Math.max((day.online / maxSales) * 100, day.online ? 4 : 0)}%` }} title={`Online ${money(day.online, locale)}`} />
                    <div className="w-4 rounded-t bg-teal-500" style={{ height: `${Math.max((day.pos / maxSales) * 100, day.pos ? 4 : 0)}%` }} title={`POS ${money(day.pos, locale)}`} />
                  </div>
                  <span className="text-xs text-slate-500">{day.date.slice(5)}</span>
                </div>
              ))}
            </div>
          </Card>
          <Card className="p-5">
            <h3 className="mb-3 font-bold">{t("topProducts")}</h3>
            {(dashboard.topProducts ?? []).length ? (
              <ul className="space-y-2 text-sm">
                {dashboard.topProducts.map((item: AnyRecord) => (
                  <li key={item.name} className="flex justify-between gap-3">
                    <span>{item.name}</span><strong>{item.quantity}</strong>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-slate-500">{t("noData")}</p>}
          </Card>
        </div>

        <div className="grid gap-4 xl:grid-cols-2">
          <div>
            <h3 className="mb-3 font-bold">{t("recentOrders")}</h3>
            <DataTable
              headers={[t("orderNumber"), t("customers"), t("status"), t("total")]}
              emptyText={t("noData")}
              rows={orders.slice(0, 8).map((o) => [o.orderNumber, o.customerName, <Badge key="s">{o.status}</Badge>, money(o.total, locale)])}
            />
          </div>
          <div>
            <h3 className="mb-3 font-bold">{t("inventoryAlerts")}</h3>
            <DataTable
              headers={[t("products"), t("variant"), t("stock")]}
              emptyText={t("noData")}
              rows={products.flatMap((p) => p.variants
                .filter((v: AnyRecord) => v.stockQuantity <= v.minimumStock)
                .map((v: AnyRecord) => [productName(p, locale), variantName(v, locale), v.stockQuantity]))}
            />
          </div>
        </div>
      </div>
    );
  }

  if (view === "products") {
    const rows = products.filter((p) =>
      `${p.nameEn} ${p.nameUr} ${p.sku} ${p.barcode ?? ""}`.toLowerCase().includes(search.toLowerCase()));
    return (
      <div>
        <SectionHead title={t("products")} action={
          <Button onClick={() => openForm(t("addProduct"), [
            { name: "nameEn", label: `${t("name")} (EN)`, required: true },
            { name: "nameUr", label: `${t("name")} (اردو)`, required: true },
            { name: "categoryId", label: t("category"), type: "select", options: categoryOptions, required: true },
            { name: "sku", label: t("sku"), required: true },
            { name: "barcode", label: t("barcode") },
            { name: "brand", label: t("brand") },
            { name: "variantNameEn", label: `${t("variant")} (EN)` },
            { name: "variantNameUr", label: `${t("variant")} (اردو)` },
            { name: "costPrice", label: t("costPrice"), type: "number", required: true },
            { name: "sellingPrice", label: t("sellingPrice"), type: "number", required: true },
            { name: "discountPrice", label: t("discountPrice"), type: "number" },
            { name: "stockQuantity", label: t("stock"), type: "number", required: true },
            { name: "minimumStock", label: t("minimumStock"), type: "number" },
            { name: "imageUrl", label: t("imageUrl") },
            { name: "descriptionEn", label: `${t("description")} (EN)`, type: "textarea" },
            { name: "descriptionUr", label: `${t("description")} (اردو)`, type: "textarea" },
            { name: "isFeatured", label: t("featuredProducts"), type: "checkbox" },
          ], { minimumStock: 5 }, async (values) => act("createProduct", values))}>
            <Plus className="h-4 w-4" />{t("addProduct")}
          </Button>
        } />
        <Input className="mb-4 max-w-md" placeholder={t("searchProducts")} value={search} onChange={(e) => setSearch(e.target.value)} />
        <DataTable
          headers={[t("products"), t("category"), t("sku"), t("price"), t("stock"), t("status"), t("actions")]}
          emptyText={t("noData")}
          rows={rows.map((p) => [
            <span key="n" className="flex items-center gap-3">
              {p.images?.[0] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.images[0]} alt={productName(p, locale)} className="h-11 w-14 shrink-0 rounded-lg object-cover" />
              ) : null}
              <span><strong>{productName(p, locale)}</strong><br /><span className="text-slate-500">{p.brand ?? ""}</span></span>
            </span>,
            locale === "ur" ? p.category.nameUr : p.category.nameEn,
            p.sku,
            money(variantPrice(p.variants[0] ?? {}), locale),
            p.variants.reduce((sum: number, v: AnyRecord) => sum + v.stockQuantity, 0),
            <Badge key="s">{p.status}</Badge>,
            <span key="a" className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => openForm(t("edit"), [
                { name: "nameEn", label: `${t("name")} (EN)`, required: true },
                { name: "nameUr", label: `${t("name")} (اردو)`, required: true },
                { name: "categoryId", label: t("category"), type: "select", options: categoryOptions, required: true },
                { name: "brand", label: t("brand") },
                { name: "status", label: t("status"), type: "select", options: ["ACTIVE", "DRAFT", "ARCHIVED"].map((v) => ({ value: v, label: v })) },
                { name: "costPrice", label: t("costPrice"), type: "number" },
                { name: "sellingPrice", label: t("sellingPrice"), type: "number" },
                { name: "discountPrice", label: t("discountPrice"), type: "number" },
                { name: "minimumStock", label: t("minimumStock"), type: "number" },
                { name: "imageUrl", label: t("imageUrl") },
                { name: "isFeatured", label: t("featuredProducts"), type: "checkbox" },
              ], {
                ...p,
                variantId: p.variants[0]?.id,
                costPrice: p.variants[0]?.costPrice,
                sellingPrice: p.variants[0]?.sellingPrice,
                discountPrice: p.variants[0]?.discountPrice ?? "",
                minimumStock: p.variants[0]?.minimumStock,
                imageUrl: p.images?.[0] ?? "",
              }, async (values) => act("updateProduct", { ...values, id: p.id, variantId: p.variants[0]?.id }))}>
                {t("edit")}
              </Button>
              <Button size="sm" variant="ghost" onClick={async () => {
                if (window.confirm(t("confirmDelete"))) await act("deleteProduct", { id: p.id }, t("deleted"));
              }}>{t("delete")}</Button>
            </span>,
          ])}
        />
        {dialog}
      </div>
    );
  }

  if (view === "categories") {
    return (
      <div>
        <SectionHead title={t("categories")} action={
          <Button onClick={() => openForm(t("addCategory"), [
            { name: "nameEn", label: `${t("name")} (EN)`, required: true },
            { name: "nameUr", label: `${t("name")} (اردو)`, required: true },
            { name: "parentId", label: t("category"), type: "select", options: categoryOptions },
            { name: "imageUrl", label: t("imageUrl") },
            { name: "isFeatured", label: t("featuredCategories"), type: "checkbox" },
          ], {}, async (values) => act("createCategory", values))}>
            <Plus className="h-4 w-4" />{t("addCategory")}
          </Button>
        } />
        <DataTable
          headers={[t("name"), t("category"), t("products"), t("status"), t("actions")]}
          emptyText={t("noData")}
          rows={categories.map((c) => [
            locale === "ur" ? c.nameUr : c.nameEn,
            categories.find((p) => p.id === c.parentId)?.nameEn ?? "—",
            products.filter((p) => p.categoryId === c.id).length,
            c.isActive ? t("active") : t("inactive"),
            <Button key="e" size="sm" variant="outline" onClick={() => openForm(t("edit"), [
              { name: "nameEn", label: `${t("name")} (EN)`, required: true },
              { name: "nameUr", label: `${t("name")} (اردو)`, required: true },
              { name: "parentId", label: t("category"), type: "select", options: categoryOptions },
              { name: "isFeatured", label: t("featuredCategories"), type: "checkbox" },
              { name: "isActive", label: t("active"), type: "checkbox" },
            ], c, async (values) => act("updateCategory", { ...values, id: c.id }))}>{t("edit")}</Button>,
          ])}
        />
        {dialog}
      </div>
    );
  }

  if (view === "inventory") {
    const variants = products.flatMap((p) => p.variants.map((v: AnyRecord) => ({ product: p, variant: v })));
    return (
      <div className="space-y-6">
        <SectionHead title={t("inventory")} action={
          <Button variant="outline" onClick={() => printHtml(t("barcodeLabels"),
            variants.map(({ product, variant }) => `<div style="display:inline-block;width:180px;margin:8px;text-align:center"><strong>${product.nameEn}</strong><br>${variant.nameEn}<br><span style="font-family:monospace;font-size:22px;letter-spacing:2px">||||| || |||||</span><br>${variant.barcode || variant.sku}</div>`).join(""),
          )}>
            <Printer className="h-4 w-4" />{t("printLabels")}
          </Button>
        } />
        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard label={t("stockValue")} value={money(dashboard.stockValue, locale)} />
          <StatCard label={t("lowStock")} value={String(dashboard.lowStock ?? 0)} />
          <StatCard label={t("outOfStock")} value={String(dashboard.outOfStock ?? 0)} />
        </div>
        <DataTable
          headers={[t("products"), t("variant"), t("sku"), t("stock"), t("minimumStock"), t("barcode"), t("actions")]}
          emptyText={t("noData")}
          rows={variants.map(({ product, variant }) => [
            productName(product, locale), variantName(variant, locale), variant.sku,
            <span key="s"><strong>{variant.stockQuantity}</strong> ({available(variant)} {t("availability")})</span>,
            variant.minimumStock,
            <span key="b" className="block w-32"><Barcode value={variant.barcode || variant.sku} /></span>,
            <Button key="a" size="sm" variant="outline" onClick={() => openForm(t("adjustStock"), [
              { name: "quantity", label: `${t("quantity")} (+/-)`, type: "number", required: true },
              { name: "movementType", label: t("status"), type: "select", options: ["MANUAL_ADJUSTMENT", "DAMAGED", "SUPPLIER_RETURN"].map((v) => ({ value: v, label: v })) },
              { name: "notes", label: t("internalNotes"), type: "textarea" },
            ], { movementType: "MANUAL_ADJUSTMENT" }, async (values) => act("adjustStock", { ...values, variantId: variant.id }))}>
              {t("adjustStock")}
            </Button>,
          ])}
        />
        <h3 className="font-bold">{t("stockMovements")}</h3>
        <DataTable
          headers={[t("date"), t("products"), t("status"), t("quantity"), t("stock")]}
          emptyText={t("noData")}
          rows={(staff.movements ?? []).slice(0, 50).map((m: AnyRecord) => [
            new Date(m.createdAt).toLocaleString(),
            `${m.variant.product.nameEn} — ${m.variant.nameEn}`,
            m.type, m.quantity, `${m.previousQuantity} → ${m.newQuantity}`,
          ])}
        />
        {dialog}
      </div>
    );
  }

  if (view === "orders" || view === "delivery") {
    const deliveryPeople = (staff.employees ?? []).filter((e: AnyRecord) => e.role === "DELIVERY_PERSON");
    return (
      <div>
        <SectionHead title={view === "orders" ? t("orders") : t("delivery")} action={
          <Button variant="outline" onClick={() => downloadCsv("orders.csv", [
            ["Order", "Channel", "Customer", "Phone", "Status", "Payment", "Total", "Date"],
            ...filteredOrders.map((o) => [o.orderNumber, o.channel, o.customerName, o.customerPhone, o.status, o.paymentMethod, o.total, o.createdAt]),
          ])}>
            <Download className="h-4 w-4" />{t("exportCsv")}
          </Button>
        } />
        <Input className="mb-4 max-w-md" placeholder={t("search")} value={search} onChange={(e) => setSearch(e.target.value)} />
        <DataTable
          headers={[t("orderNumber"), t("customers"), t("status"), t("deliveryMethod"), t("paymentMethod"), t("total"), t("actions")]}
          emptyText={t("noData")}
          rows={filteredOrders.map((order) => [
            order.orderNumber,
            <span key="c">{order.customerName}<br /><span className="text-slate-500" dir="ltr">{order.customerPhone}</span></span>,
            <Badge key="s">{order.status}</Badge>,
            order.deliveryMethod, order.paymentMethod, money(order.total, locale),
            <span key="a" className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => setDialog(
                <Modal title={`${t("orderDetails")} · ${order.orderNumber}`} onClose={() => setDialog(null)} wide>
                  <div className="space-y-4">
                    <DataTable
                      headers={[t("products"), t("quantity"), t("price"), t("total"), t("actions")]}
                      emptyText={t("noData")}
                      rows={order.items.map((item: AnyRecord) => [
                        `${item.productName} (${item.variantName})`, item.quantity,
                        money(item.unitPrice, locale), money(item.lineTotal, locale),
                        <Button key="r" size="sm" variant="ghost" onClick={async () => {
                          await act("returnOrderItem", { orderItemId: item.id, quantity: 1 });
                          setDialog(null);
                        }}>{t("returnItem")}</Button>,
                      ])}
                    />
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label={t("updateStatus")}>
                        <select id="order-status-select" defaultValue={order.status}>
                          {["PENDING", "CONFIRMED", "PROCESSING", "READY_FOR_DISPATCH", "READY_FOR_PICKUP", "SHIPPED", "DELIVERED", "CANCELLED", "RETURNED", "PARTIALLY_RETURNED"].map((s) => (
                            <option key={s} value={s}>{s}</option>
                          ))}
                        </select>
                      </Field>
                      <Field label={t("assignDelivery")}>
                        <select id="delivery-person-select" defaultValue={order.delivery?.deliveryPersonId ?? ""}>
                          <option value="">—</option>
                          {deliveryPeople.map((person: AnyRecord) => (
                            <option key={person.id} value={person.id}>{person.name}</option>
                          ))}
                        </select>
                      </Field>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button onClick={async () => {
                        const status = (document.getElementById("order-status-select") as HTMLSelectElement).value;
                        await act("updateOrderStatus", { orderId: order.id, status });
                        setDialog(null);
                      }}>{t("save")}</Button>
                      <Button variant="outline" onClick={async () => {
                        const deliveryPersonId = (document.getElementById("delivery-person-select") as HTMLSelectElement).value;
                        await act("assignDelivery", { orderId: order.id, deliveryPersonId: deliveryPersonId || null });
                        setDialog(null);
                      }}>{t("assignDelivery")}</Button>
                      <Button variant="outline" onClick={() => printHtml(order.orderNumber, invoiceHtml(order))}>
                        <Printer className="h-4 w-4" />{t("printInvoice")}
                      </Button>
                      <a
                        className="inline-flex h-10 items-center rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white"
                        target="_blank" rel="noreferrer"
                        href={`https://wa.me/${String(order.customerPhone).replace(/\D/g, "").replace(/^0/, "92")}?text=${encodeURIComponent(`Assalam-o-Alaikum ${order.customerName}, your order ${order.orderNumber} is ${order.status}.`)}`}
                      >
                        WhatsApp
                      </a>
                    </div>
                    <div>
                      <h3 className="mb-2 font-bold">{t("bookShipment")}</h3>
                      <div className="grid gap-3 sm:grid-cols-3">
                        <Input id="courier-provider" placeholder={t("courierProvider")} defaultValue={order.courierShipment?.provider ?? ""} />
                        <Input id="courier-tracking" placeholder={t("trackingNumber")} defaultValue={order.courierShipment?.trackingNumber ?? ""} />
                        <Button variant="outline" onClick={async () => {
                          await act("bookCourier", {
                            orderId: order.id,
                            provider: (document.getElementById("courier-provider") as HTMLInputElement).value,
                            trackingNumber: (document.getElementById("courier-tracking") as HTMLInputElement).value,
                          });
                          setDialog(null);
                        }}>{t("bookShipment")}</Button>
                      </div>
                      {order.courierShipment ? (
                        <p className="mt-2 text-sm text-slate-500">
                          {order.courierShipment.provider} · {order.courierShipment.trackingNumber ?? "—"}
                          {order.courierShipment.isManual ? " · manual booking" : ""}
                        </p>
                      ) : null}
                    </div>
                    <div className="text-sm text-slate-500">
                      {order.statusHistory?.map((h: AnyRecord) => (
                        <p key={h.id}>{new Date(h.createdAt).toLocaleString()} — {h.fromStatus ?? "—"} → {h.toStatus}</p>
                      ))}
                    </div>
                  </div>
                </Modal>,
              )}>{t("orderDetails")}</Button>
              {view === "delivery" && order.delivery ? (
                <Button size="sm" variant="ghost" onClick={() => openForm(t("delivery"), [
                  { name: "status", label: t("status"), type: "select", options: ["ASSIGNED", "PICKED_UP", "OUT_FOR_DELIVERY", "DELIVERED", "FAILED", "RETURNED_TO_ORIGIN"].map((v) => ({ value: v, label: v })) },
                  { name: "cashCollected", label: t("cashCollected"), type: "number" },
                  { name: "failureReason", label: t("failureReason") },
                  { name: "notes", label: t("internalNotes"), type: "textarea" },
                ], order.delivery, async (values) => act("updateDelivery", { ...values, orderId: order.id }))}>
                  {t("edit")}
                </Button>
              ) : null}
            </span>,
          ])}
        />
        {dialog}
      </div>
    );
  }

  if (view === "purchases" || view === "suppliers") {
    return (
      <div className="space-y-8">
        <div>
          <SectionHead title={t("suppliers")} action={
            <Button onClick={() => openForm(t("addSupplier"), [
              { name: "name", label: t("name"), required: true },
              { name: "contact", label: t("contactUs") },
              { name: "phone", label: t("phone") },
              { name: "email", label: t("email"), type: "email" },
              { name: "address", label: t("address"), type: "textarea" },
            ], {}, async (values) => act("createSupplier", values))}>
              <Plus className="h-4 w-4" />{t("addSupplier")}
            </Button>
          } />
          <DataTable
            headers={[t("name"), t("phone"), t("address"), t("balance"), t("status")]}
            emptyText={t("noData")}
            rows={(staff.suppliers ?? []).map((s: AnyRecord) => [
              s.name, s.phone ?? "—", s.address ?? "—", money(s.balance, locale), s.isActive ? t("active") : t("inactive"),
            ])}
          />
        </div>
        <div>
          <SectionHead title={t("purchases")} action={
            <Button onClick={() => openForm(t("createPurchase"), [
              { name: "supplierId", label: t("supplier"), type: "select", required: true, options: (staff.suppliers ?? []).map((s: AnyRecord) => ({ value: s.id, label: s.name })) },
              { name: "variantId", label: t("products"), type: "select", required: true, options: variantOptions },
              { name: "quantity", label: t("quantity"), type: "number", required: true },
              { name: "costPrice", label: t("costPrice"), type: "number", required: true },
              { name: "discount", label: t("discount"), type: "number" },
              { name: "extraExpenses", label: t("expenses"), type: "number" },
              { name: "paidAmount", label: t("amount"), type: "number" },
              { name: "notes", label: t("internalNotes"), type: "textarea" },
            ], {}, async (values) => act("createPurchase", {
              ...values,
              items: [{ variantId: values.variantId, quantity: values.quantity, costPrice: values.costPrice }],
            }))}>
              <Plus className="h-4 w-4" />{t("createPurchase")}
            </Button>
          } />
          <DataTable
            headers={[t("orderNumber"), t("supplier"), t("status"), t("total"), t("actions")]}
            emptyText={t("noData")}
            rows={(staff.purchases ?? []).map((purchase: AnyRecord) => [
              purchase.purchaseNumber, purchase.supplier.name, <Badge key="s">{purchase.status}</Badge>,
              money(purchase.total, locale),
              purchase.status !== "RECEIVED" ? (
                <Button key="r" size="sm" variant="outline" onClick={async () => act("receivePurchase", { purchaseId: purchase.id })}>
                  {t("receiveStock")}
                </Button>
              ) : "—",
            ])}
          />
        </div>
        {dialog}
      </div>
    );
  }

  if (view === "customers") {
    const rows = (staff.customers ?? []).filter((c: AnyRecord) =>
      `${c.name} ${c.phone} ${c.email ?? ""}`.toLowerCase().includes(search.toLowerCase()));
    return (
      <div>
        <SectionHead title={t("customers")} action={
          <Button onClick={() => openForm(t("addCustomer"), [
            { name: "name", label: t("name"), required: true },
            { name: "phone", label: t("phone"), required: true },
            { name: "email", label: t("email"), type: "email" },
            { name: "city", label: t("city") },
            { name: "address", label: t("address"), type: "textarea" },
            { name: "notes", label: t("internalNotes"), type: "textarea" },
          ], {}, async (values) => act("createCustomer", values))}>
            <Plus className="h-4 w-4" />{t("addCustomer")}
          </Button>
        } />
        <Input className="mb-4 max-w-md" placeholder={t("search")} value={search} onChange={(e) => setSearch(e.target.value)} />
        <DataTable
          headers={[t("name"), t("phone"), t("city"), t("totalOrders"), t("totalRevenue"), t("actions")]}
          emptyText={t("noData")}
          rows={rows.map((c: AnyRecord) => [
            c.name, c.phone, c.city ?? "—", c.totalOrders, money(c.totalSpent, locale),
            <Button key="e" size="sm" variant="outline" onClick={() => openForm(t("edit"), [
              { name: "name", label: t("name"), required: true },
              { name: "phone", label: t("phone"), required: true },
              { name: "email", label: t("email"), type: "email" },
              { name: "city", label: t("city") },
              { name: "address", label: t("address"), type: "textarea" },
              { name: "notes", label: t("internalNotes"), type: "textarea" },
              { name: "isActive", label: t("active"), type: "checkbox" },
            ], c, async (values) => act("updateCustomer", { ...values, id: c.id }))}>{t("edit")}</Button>,
          ])}
        />
        {dialog}
      </div>
    );
  }

  if (view === "employees") {
    return (
      <div className="space-y-8">
        <div>
          <SectionHead title={t("employees")} action={
            <Button onClick={() => openForm(t("addEmployee"), [
              { name: "name", label: t("name"), required: true },
              { name: "email", label: t("email"), type: "email", required: true },
              { name: "phone", label: t("phone") },
              { name: "password", label: t("password"), type: "password", required: true },
              { name: "role", label: t("role"), type: "select", required: true, options: ["SHOP_OWNER", "SHOP_MANAGER", "CASHIER", "INVENTORY_MANAGER", "ORDER_MANAGER", "DELIVERY_PERSON"].map((v) => ({ value: v, label: v })) },
            ], { role: "CASHIER" }, async (values) => act("createEmployee", values))}>
              <Plus className="h-4 w-4" />{t("addEmployee")}
            </Button>
          } />
          <DataTable
            headers={[t("name"), t("email"), t("role"), t("status"), t("actions")]}
            emptyText={t("noData")}
            rows={(staff.employees ?? []).map((employee: AnyRecord) => [
              employee.name, employee.email, employee.role,
              employee.isActive ? t("active") : t("inactive"),
              <Button key="e" size="sm" variant="outline" onClick={() => setDialog(
                <Modal title={`${t("permissions")} · ${employee.name}`} onClose={() => setDialog(null)} wide>
                  <EmployeePermissions
                    employee={employee}
                    onSave={async (permissions, isActive, role) => {
                      await act("updateEmployee", { id: employee.id, permissions, isActive, role });
                      setDialog(null);
                    }}
                  />
                </Modal>,
              )}>{t("permissions")}</Button>,
            ])}
          />
        </div>
        <div>
          <h3 className="mb-3 font-bold">{t("salesHistory")} · Shifts</h3>
          <DataTable
            headers={[t("employees"), t("openingCash"), t("expectedCash"), t("actualCash"), t("cashDifference"), t("status")]}
            emptyText={t("noData")}
            rows={(staff.shifts ?? []).map((shift: AnyRecord) => [
              shift.cashier.name, money(shift.openingCash, locale),
              shift.expectedCash === null ? "—" : money(shift.expectedCash, locale),
              shift.actualCash === null ? "—" : money(shift.actualCash, locale),
              shift.cashDifference === null ? "—" : money(shift.cashDifference, locale),
              shift.closedAt ? "Closed" : "Open",
            ])}
          />
        </div>
        {dialog}
      </div>
    );
  }

  if (view === "expenses") {
    return (
      <div>
        <SectionHead title={t("expenses")} action={
          <span className="flex gap-2">
            <Button variant="outline" onClick={() => openForm(t("expenseCategory"), [
              { name: "nameEn", label: `${t("name")} (EN)`, required: true },
              { name: "nameUr", label: `${t("name")} (اردو)`, required: true },
            ], {}, async (values) => act("createExpenseCategory", values))}>
              <Plus className="h-4 w-4" />{t("expenseCategory")}
            </Button>
            <Button onClick={() => openForm(t("addExpense"), [
              { name: "categoryId", label: t("expenseCategory"), type: "select", required: true, options: (staff.expenseCategories ?? []).map((c: AnyRecord) => ({ value: c.id, label: locale === "ur" ? c.nameUr : c.nameEn })) },
              { name: "title", label: t("title"), required: true },
              { name: "amount", label: t("amount"), type: "number", required: true },
              { name: "expenseDate", label: t("date"), type: "date" },
              { name: "notes", label: t("internalNotes"), type: "textarea" },
            ], {}, async (values) => act("createExpense", values))}>
              <Plus className="h-4 w-4" />{t("addExpense")}
            </Button>
          </span>
        } />
        <DataTable
          headers={[t("date"), t("title"), t("expenseCategory"), t("amount")]}
          emptyText={t("noData")}
          rows={(staff.expenses ?? []).map((expense: AnyRecord) => [
            new Date(expense.expenseDate).toLocaleDateString(),
            expense.title,
            locale === "ur" ? expense.category.nameUr : expense.category.nameEn,
            money(expense.amount, locale),
          ])}
        />
        {dialog}
      </div>
    );
  }

  if (view === "reports") {
    return (
      <div className="space-y-6">
        <SectionHead title={t("reports")} action={
          <span className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => downloadCsv("sales-report.csv", [
              ["Order", "Channel", "Status", "Subtotal", "Discount", "Tax", "Delivery", "Total", "Cost", "Date"],
              ...filteredOrders.map((o) => [o.orderNumber, o.channel, o.status, o.subtotal, o.discount, o.tax, o.deliveryFee, o.total, o.costTotal, o.createdAt]),
            ])}>
              <Download className="h-4 w-4" />{t("exportCsv")}
            </Button>
            <Button variant="outline" onClick={() => window.print()}>
              <Printer className="h-4 w-4" />{t("printReport")}
            </Button>
          </span>
        } />
        <Card className="flex flex-wrap items-end gap-3 p-4">
          <TextField label={t("date")} type="date" value={reportFrom} onChange={setReportFrom} />
          <TextField label={t("date")} type="date" value={reportTo} onChange={setReportTo} />
          <Input className="max-w-xs" placeholder={t("search")} value={search} onChange={(e) => setSearch(e.target.value)} />
        </Card>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label={t("grossSales")} value={money(dashboard.totalRevenue, locale)} />
          <StatCard label={t("netSales")} value={money(dashboard.netSales, locale)} />
          <StatCard label={t("costOfGoods")} value={money(Number(dashboard.netSales ?? 0) - Number(dashboard.grossProfit ?? 0), locale)} />
          <StatCard label={t("estimatedNetProfit")} value={money(dashboard.estimatedNetProfit, locale)} />
        </div>
        <div className="grid gap-4 xl:grid-cols-3">
          {[
            [t("paymentBreakdown"), dashboard.paymentBreakdown ?? []],
            [t("categorySales"), dashboard.categorySales ?? []],
            [t("employeeSales"), dashboard.employeeSales ?? []],
          ].map(([title, rows]) => (
            <Card key={String(title)} className="p-5">
              <h3 className="mb-3 font-bold">{String(title)}</h3>
              {(rows as AnyRecord[]).length ? (
                <ul className="space-y-2 text-sm">
                  {(rows as AnyRecord[]).map((row) => (
                    <li key={row.name} className="flex justify-between gap-3">
                      <span>{row.name}</span><strong>{money(row.total, locale)}</strong>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-slate-500">{t("noData")}</p>}
            </Card>
          ))}
        </div>
        <DataTable
          headers={[t("orderNumber"), t("status"), t("subtotal"), t("discount"), t("total"), t("date")]}
          emptyText={t("noData")}
          rows={filteredOrders.map((o) => [
            o.orderNumber, o.status, money(o.subtotal, locale),
            money(o.discount, locale), money(o.total, locale),
            new Date(o.createdAt).toLocaleDateString(),
          ])}
        />
      </div>
    );
  }

  if (view === "notifications") {
    return (
      <div>
        <SectionHead title={t("notifications")} action={
          <Button variant="outline" onClick={async () => act("markNotificationsRead", {})}>
            <Bell className="h-4 w-4" />{t("markAllRead")}
          </Button>
        } />
        <div className="space-y-3">
          {(staff.notifications ?? []).length ? staff.notifications.map((n: AnyRecord) => (
            <Card key={n.id} className={`p-4 ${n.isRead ? "opacity-70" : ""}`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <strong>{locale === "ur" ? n.titleUr : n.titleEn}</strong>
                  <p className="mt-1 text-sm text-slate-500">{locale === "ur" ? n.bodyUr : n.bodyEn}</p>
                </div>
                {!n.isRead ? <Badge>New</Badge> : null}
              </div>
              <p className="mt-2 text-xs text-slate-400">{new Date(n.createdAt).toLocaleString()}</p>
            </Card>
          )) : <EmptyState text={t("noData")} />}
        </div>
      </div>
    );
  }

  if (view === "settings") {
    const settings = data.settings ?? {};
    return (
      <div className="space-y-8">
        <div>
          <SectionHead title={t("shopSettings")} action={
            <Button onClick={() => openForm(t("shopSettings"), [
              { name: "shopNameEn", label: `${t("shopName")} (EN)`, required: true },
              { name: "shopNameUr", label: `${t("shopName")} (اردو)`, required: true },
              { name: "phone", label: t("phone") },
              { name: "whatsappNumber", label: t("whatsapp") },
              { name: "email", label: t("email"), type: "email" },
              { name: "addressEn", label: `${t("address")} (EN)`, type: "textarea" },
              { name: "addressUr", label: `${t("address")} (اردو)`, type: "textarea" },
              { name: "taxRate", label: `${t("tax")} %`, type: "number" },
              { name: "defaultDeliveryFee", label: t("deliveryFee"), type: "number" },
              { name: "ownDeliveryFee", label: t("ownDelivery"), type: "number" },
              { name: "courierFee", label: t("courier"), type: "number" },
              { name: "pickupFee", label: t("pickup"), type: "number" },
              { name: "freeDeliveryAbove", label: t("freeDeliveryAbove"), type: "number" },
              { name: "returnPolicyEn", label: `${t("returnPolicy")} (EN)`, type: "textarea" },
              { name: "returnPolicyUr", label: `${t("returnPolicy")} (اردو)`, type: "textarea" },
            ], settings, async (values) => act("updateSettings", values))}>
              {t("edit")}
            </Button>
          } />
          <Card className="grid gap-3 p-5 sm:grid-cols-2">
            <p><strong>{t("shopName")}:</strong> {locale === "ur" ? settings.shopNameUr : settings.shopNameEn}</p>
            <p><strong>{t("phone")}:</strong> <span dir="ltr">{settings.phone}</span></p>
            <p><strong>{t("whatsapp")}:</strong> <span dir="ltr">{settings.whatsappNumber}</span></p>
            <p><strong>{t("deliveryFee")}:</strong> {money(settings.defaultDeliveryFee, locale)}</p>
            <p><strong>{t("freeDeliveryAbove")}:</strong> {money(settings.freeDeliveryAbove, locale)}</p>
            <p><strong>{t("tax")}:</strong> {settings.taxRate}%</p>
          </Card>
        </div>
        <div>
          <SectionHead title={t("banners")} action={
            <Button onClick={() => openForm(t("addBanner"), [
              { name: "titleEn", label: `${t("title")} (EN)`, required: true },
              { name: "titleUr", label: `${t("title")} (اردو)`, required: true },
              { name: "subtitleEn", label: `${t("subtitle")} (EN)` },
              { name: "subtitleUr", label: `${t("subtitle")} (اردو)` },
              { name: "imageUrl", label: t("imageUrl") },
              { name: "linkUrl", label: t("link") },
              { name: "isActive", label: t("active"), type: "checkbox" },
            ], { isActive: true }, async (values) => act("createBanner", values))}>
              <Plus className="h-4 w-4" />{t("addBanner")}
            </Button>
          } />
          <DataTable
            headers={[t("title"), t("subtitle"), t("status")]}
            emptyText={t("noData")}
            rows={(data.banners ?? []).map((banner: AnyRecord) => [
              locale === "ur" ? banner.titleUr : banner.titleEn,
              locale === "ur" ? banner.subtitleUr : banner.subtitleEn,
              banner.isActive ? t("active") : t("inactive"),
            ])}
          />
        </div>
        {dialog}
      </div>
    );
  }

  return (
    <EmptyState text={t("noData")} />
  );
}

function EmployeePermissions({
  employee, onSave,
}: {
  employee: AnyRecord;
  onSave: (permissions: string[], isActive: boolean, role: string) => Promise<void>;
}) {
  const [permissions, setPermissions] = useState<string[]>(employee.permissions ?? []);
  const [isActive, setIsActive] = useState(Boolean(employee.isActive));
  const [role, setRole] = useState(String(employee.role));
  const [busy, setBusy] = useState(false);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Role">
          <select value={role} onChange={(e) => setRole(e.target.value)}>
            {["SUPER_ADMIN", "SHOP_OWNER", "SHOP_MANAGER", "CASHIER", "INVENTORY_MANAGER", "ORDER_MANAGER", "DELIVERY_PERSON"].map((value) => (
              <option key={value} value={value}>{value}</option>
            ))}
          </select>
        </Field>
        <label className="flex items-center gap-2 pt-7 text-sm font-semibold">
          <input type="checkbox" className="h-5 w-5 accent-indigo-600" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
          Active
        </label>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {PERMISSIONS.map((permission) => (
          <label key={permission} className="flex items-center gap-2 rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-800">
            <input
              type="checkbox"
              className="h-4 w-4 accent-indigo-600"
              checked={permissions.includes(permission)}
              onChange={(e) => setPermissions(
                e.target.checked
                  ? [...permissions, permission]
                  : permissions.filter((item) => item !== permission),
              )}
            />
            {permission}
          </label>
        ))}
      </div>
      <div className="flex justify-end">
        <Button disabled={busy} onClick={async () => {
          setBusy(true);
          try { await onSave(permissions, isActive, role); } finally { setBusy(false); }
        }}>
          {busy ? "…" : "Save"}
        </Button>
      </div>
    </div>
  );
}

export const ADMIN_ICONS = {
  dashboard: BarChart3,
  products: Package,
  inventory: Boxes,
  orders: ShoppingBag,
  delivery: Truck,
  customers: Users,
  expenses: Wallet,
  notifications: Bell,
  reports: Receipt,
};
