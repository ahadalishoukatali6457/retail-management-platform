"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Minus, Plus, Printer, Search, ShoppingCart, Trash2, Wifi, WifiOff } from "lucide-react";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { Input } from "./ui/input";
import { Badge } from "./ui/badge";
import {
  DataTable, EmptyState, Field, available, money, printHtml, productName,
  runAction, variantName, variantPrice, type AnyRecord, type Translate,
} from "./shared";
import type { Locale } from "@/lib/i18n/dictionary";
import { calculateTotals } from "@/lib/domain";

type PosLine = { product: AnyRecord; variant: AnyRecord; quantity: number; discount: number };

export function PosView({
  data, locale, t, refresh, toast, user,
}: {
  data: AnyRecord;
  locale: Locale;
  t: Translate;
  refresh: () => Promise<void>;
  toast: (message: string) => void;
  user: AnyRecord;
}) {
  const products: AnyRecord[] = data.products ?? [];
  const categories: AnyRecord[] = data.categories ?? [];
  const customers: AnyRecord[] = data.staff?.customers ?? [];
  const orders: AnyRecord[] = (data.staff?.orders ?? []).filter((o: AnyRecord) => o.channel === "POS");
  const shifts: AnyRecord[] = data.staff?.shifts ?? [];
  const openShift = shifts.find((shift) => shift.cashierId === user.id && !shift.closedAt);

  const [search, setSearch] = useState("");
  const [barcode, setBarcode] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [lines, setLines] = useState<PosLine[]>([]);
  const [customerId, setCustomerId] = useState("");
  const [orderDiscount, setOrderDiscount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState("CASH");
  const [splitCard, setSplitCard] = useState(0);
  const [received, setReceived] = useState(0);
  const [busy, setBusy] = useState(false);
  const [online, setOnline] = useState(true);
  const [queue, setQueue] = useState<AnyRecord[]>([]);
  const [openingCash, setOpeningCash] = useState(0);
  const [actualCash, setActualCash] = useState(0);
  const barcodeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setOnline(navigator.onLine);
    try {
      setQueue(JSON.parse(localStorage.getItem("retail-pos-offline-queue") || "[]"));
    } catch {
      setQueue([]);
    }
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    barcodeRef.current?.focus();
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const visibleProducts = useMemo(() => products.filter((product) => {
    const text = `${product.nameEn} ${product.nameUr} ${product.sku} ${product.barcode ?? ""}`.toLowerCase();
    return (!categoryId || product.categoryId === categoryId)
      && text.includes(search.toLowerCase())
      && product.status === "ACTIVE";
  }), [products, categoryId, search]);

  const totals = calculateTotals(
    lines.map((line) => ({
      variantId: line.variant.id,
      quantity: line.quantity,
      unitPrice: variantPrice(line.variant),
      costPrice: Number(line.variant.costPrice),
      discount: line.discount,
      taxRate: Number(line.product.taxRate || data.settings?.taxRate || 0),
    })),
    { orderDiscount },
  );

  function addVariant(product: AnyRecord, variant: AnyRecord) {
    if (available(variant) <= 0) {
      toast(t("outOfStock"));
      return;
    }
    setLines((current) => {
      const existing = current.find((line) => line.variant.id === variant.id);
      if (existing) {
        return current.map((line) =>
          line.variant.id === variant.id
            ? { ...line, quantity: Math.min(line.quantity + 1, available(variant)) }
            : line,
        );
      }
      return [...current, { product, variant, quantity: 1, discount: 0 }];
    });
  }

  function handleBarcode() {
    const code = barcode.trim();
    if (!code) return;
    for (const product of products) {
      const variant = product.variants.find(
        (item: AnyRecord) => item.barcode === code || item.sku === code || product.barcode === code,
      );
      if (variant) {
        addVariant(product, variant);
        setBarcode("");
        return;
      }
    }
    toast(t("unknownBarcode"));
    setBarcode("");
  }

  function receiptHtml(order: AnyRecord) {
    return `
      <h1>${data.settings?.shopNameEn ?? "Ahad Ali Retail"}</h1>
      <p class="center muted">${data.settings?.addressEn ?? ""}<br>${data.settings?.phone ?? ""}</p>
      <div class="row"><span>Receipt</span><strong>${order.orderNumber}</strong></div>
      <div class="row"><span>Date</span><span>${new Date(order.createdAt).toLocaleString()}</span></div>
      <div class="row"><span>Cashier</span><span>${user.name}</span></div>
      <table><thead><tr><th>Item</th><th>Qty</th><th class="right">Total</th></tr></thead>
      <tbody>${order.items.map((item: AnyRecord) => `<tr><td>${item.productName} (${item.variantName})</td><td>${item.quantity}</td><td class="right">${money(item.lineTotal, locale)}</td></tr>`).join("")}</tbody></table>
      <div class="row"><span>Subtotal</span><span>${money(order.subtotal, locale)}</span></div>
      <div class="row"><span>Discount</span><span>-${money(order.discount, locale)}</span></div>
      <div class="row"><span>Tax</span><span>${money(order.tax, locale)}</span></div>
      <div class="row total"><span>Grand total</span><span>${money(order.total, locale)}</span></div>
      <div class="row"><span>Payment</span><span>${order.paymentMethod}</span></div>
      <div class="row"><span>Received</span><span>${money(order.amountReceived, locale)}</span></div>
      <div class="row"><span>Change</span><span>${money(order.changeGiven, locale)}</span></div>
      <p class="center muted">${data.settings?.returnPolicyEn ?? ""}</p>`;
  }

  async function completeSale() {
    if (!lines.length) return;
    const customer = customers.find((item) => item.id === customerId);
    const payload: AnyRecord = {
      items: lines.map((line) => ({
        variantId: line.variant.id,
        quantity: line.quantity,
        discount: line.discount,
      })),
      customerId: customerId || null,
      customerName: customer?.name || "Walk-in customer",
      customerPhone: customer?.phone || "",
      discount: orderDiscount,
      paymentMethod,
      amountReceived: received || totals.total,
      shiftId: openShift?.id || null,
      idempotencyKey: crypto.randomUUID(),
      payments: splitCard > 0
        ? [
            { method: "CASH", amount: Math.max(totals.total - splitCard, 0) },
            { method: "CARD", amount: splitCard },
          ]
        : [{ method: paymentMethod, amount: totals.total }],
    };

    if (!navigator.onLine) {
      const nextQueue = [...queue, { payload, queuedAt: new Date().toISOString() }];
      setQueue(nextQueue);
      localStorage.setItem("retail-pos-offline-queue", JSON.stringify(nextQueue));
      setLines([]);
      toast(t("pendingSync"));
      return;
    }

    setBusy(true);
    try {
      const order = await runAction("createPosSale", payload);
      toast(`${t("orderPlaced")} · ${order.orderNumber}`);
      printHtml(order.orderNumber, receiptHtml(order), 80);
      setLines([]);
      setOrderDiscount(0);
      setReceived(0);
      setSplitCard(0);
      await refresh();
      barcodeRef.current?.focus();
    } catch (error) {
      toast(error instanceof Error ? error.message : t("error"));
    } finally {
      setBusy(false);
    }
  }

  async function syncQueue() {
    if (!queue.length) return;
    setBusy(true);
    const remaining: AnyRecord[] = [];
    for (const entry of queue) {
      try {
        await runAction("createPosSale", entry.payload);
      } catch {
        remaining.push(entry);
      }
    }
    setQueue(remaining);
    localStorage.setItem("retail-pos-offline-queue", JSON.stringify(remaining));
    setBusy(false);
    toast(remaining.length ? t("pendingSync") : t("saved"));
    await refresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold">{t("pos")}</h2>
        <div className="flex flex-wrap items-center gap-2">
          <Badge className={online ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" : "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300"}>
            {online ? <Wifi className="me-1 h-4 w-4" /> : <WifiOff className="me-1 h-4 w-4" />}
            {online ? t("online") : t("offline")}
          </Badge>
          {queue.length ? (
            <Button size="sm" variant="outline" disabled={busy || !online} onClick={syncQueue}>
              {t("offlinePosQueue")}: {queue.length} · {t("syncNow")}
            </Button>
          ) : null}
        </div>
      </div>

      <Card className="flex flex-wrap items-end gap-3 p-4">
        {openShift ? (
          <>
            <p className="text-sm">
              <strong>{t("openShift")}:</strong> {new Date(openShift.openedAt).toLocaleString()} ·{" "}
              {t("openingCash")}: {money(openShift.openingCash, locale)}
            </p>
            <Field label={t("actualCash")}>
              <Input type="number" value={actualCash} onChange={(e) => setActualCash(Number(e.target.value))} />
            </Field>
            <Button variant="outline" onClick={async () => {
              await runAction("closeShift", { shiftId: openShift.id, actualCash });
              toast(t("saved"));
              await refresh();
            }}>{t("closeShift")}</Button>
          </>
        ) : (
          <>
            <Field label={t("openingCash")}>
              <Input type="number" value={openingCash} onChange={(e) => setOpeningCash(Number(e.target.value))} />
            </Field>
            <Button onClick={async () => {
              await runAction("openShift", { openingCash });
              toast(t("saved"));
              await refresh();
            }}>{t("openShift")}</Button>
          </>
        )}
      </Card>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_420px]">
        <section className="space-y-4">
          <div className="grid gap-3 md:grid-cols-[1fr_220px]">
            <div className="relative">
              <Search className="pointer-events-none absolute start-3 top-3 h-4 w-4 text-slate-400" />
              <Input
                className="ps-9"
                placeholder={t("searchProducts")}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">{t("allCategories")}</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {locale === "ur" ? category.nameUr : category.nameEn}
                </option>
              ))}
            </select>
          </div>
          <Input
            ref={barcodeRef}
            placeholder={t("scanBarcode")}
            value={barcode}
            onChange={(e) => setBarcode(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleBarcode();
              }
            }}
          />

          {visibleProducts.length ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {visibleProducts.map((product) => (
                <Card key={product.id} className="p-4">
                  <div className="mb-3 flex h-28 items-center justify-center rounded-xl bg-slate-100 text-3xl font-bold text-indigo-600 dark:bg-slate-800">
                    {product.images?.[0] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={product.images[0]} alt={productName(product, locale)} className="h-full w-full rounded-xl object-cover" />
                    ) : productName(product, locale).slice(0, 1)}
                  </div>
                  <h3 className="font-bold">{productName(product, locale)}</h3>
                  <p className="text-sm text-slate-500">{product.sku}</p>
                  <div className="mt-3 space-y-2">
                    {product.variants.map((variant: AnyRecord) => (
                      <button
                        key={variant.id}
                        type="button"
                        disabled={available(variant) <= 0}
                        onClick={() => addVariant(product, variant)}
                        className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-start text-sm hover:border-indigo-400 disabled:opacity-45 dark:border-slate-800"
                      >
                        <span>
                          {variantName(variant, locale)}
                          <span className="block text-xs text-slate-500">
                            {available(variant) > 0 ? `${available(variant)} ${t("inStock")}` : t("outOfStock")}
                          </span>
                        </span>
                        <strong>{money(variantPrice(variant), locale)}</strong>
                      </button>
                    ))}
                  </div>
                </Card>
              ))}
            </div>
          ) : <EmptyState text={t("noData")} />}
        </section>

        <Card className="h-fit p-5 xl:sticky xl:top-24">
          <h3 className="mb-4 flex items-center gap-2 text-lg font-bold">
            <ShoppingCart className="h-5 w-5" />{t("cart")}
          </h3>
          <Field label={t("selectCustomer")}>
            <select value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
              <option value="">{t("walkInCustomer")}</option>
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.name} · {customer.phone}
                </option>
              ))}
            </select>
          </Field>

          <div className="mt-4 space-y-3">
            {lines.length ? lines.map((line) => (
              <div key={line.variant.id} className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <strong className="text-sm">{productName(line.product, locale)}</strong>
                    <p className="text-xs text-slate-500">{variantName(line.variant, locale)} · {line.variant.sku}</p>
                  </div>
                  <Button size="icon" variant="ghost" aria-label={t("delete")} onClick={() =>
                    setLines(lines.filter((item) => item.variant.id !== line.variant.id))}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <Button size="icon" variant="outline" aria-label="-" onClick={() =>
                      setLines(lines.map((item) => item.variant.id === line.variant.id
                        ? { ...item, quantity: Math.max(item.quantity - 1, 1) } : item))}>
                      <Minus className="h-4 w-4" />
                    </Button>
                    <span className="w-8 text-center font-bold">{line.quantity}</span>
                    <Button size="icon" variant="outline" aria-label="+" onClick={() => addVariant(line.product, line.variant)}>
                      <Plus className="h-4 w-4" />
                    </Button>
                  </div>
                  <strong>{money(variantPrice(line.variant) * line.quantity - line.discount, locale)}</strong>
                </div>
                <Input
                  className="mt-2"
                  type="number"
                  min={0}
                  placeholder={t("discount")}
                  value={line.discount || ""}
                  onChange={(e) => setLines(lines.map((item) =>
                    item.variant.id === line.variant.id
                      ? { ...item, discount: Number(e.target.value || 0) }
                      : item))}
                />
              </div>
            )) : <p className="py-8 text-center text-sm text-slate-500">{t("emptyCart")}</p>}
          </div>

          <div className="mt-5 space-y-3 border-t border-slate-200 pt-4 text-sm dark:border-slate-800">
            <div className="flex justify-between"><span>{t("subtotal")}</span><strong>{money(totals.subtotal, locale)}</strong></div>
            <Field label={t("discount")}>
              <Input type="number" min={0} value={orderDiscount || ""} onChange={(e) => setOrderDiscount(Number(e.target.value || 0))} />
            </Field>
            <div className="flex justify-between"><span>{t("tax")}</span><strong>{money(totals.tax, locale)}</strong></div>
            <div className="flex justify-between text-lg"><span>{t("total")}</span><strong>{money(totals.total, locale)}</strong></div>
            <Field label={t("paymentMethod")}>
              <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
                <option value="CASH">{t("cash")}</option>
                <option value="CARD">{t("card")}</option>
                <option value="BANK_TRANSFER">{t("bankTransfer")}</option>
                <option value="DIGITAL_WALLET">{t("digitalWallet")}</option>
              </select>
            </Field>
            <Field label={`${t("card")} / split`}>
              <Input type="number" min={0} value={splitCard || ""} onChange={(e) => setSplitCard(Number(e.target.value || 0))} />
            </Field>
            <Field label={t("receivedAmount")}>
              <Input type="number" min={0} value={received || ""} onChange={(e) => setReceived(Number(e.target.value || 0))} />
            </Field>
            <div className="flex justify-between">
              <span>{t("change")}</span>
              <strong>{money(Math.max((received || totals.total) - totals.total, 0), locale)}</strong>
            </div>
            <Button className="w-full" size="lg" disabled={busy || !lines.length} onClick={completeSale}>
              {busy ? t("loading") : t("completeSale")}
            </Button>
          </div>
        </Card>
      </div>

      <section>
        <h3 className="mb-3 font-bold">{t("salesHistory")}</h3>
        <DataTable
          headers={[t("orderNumber"), t("customers"), t("paymentMethod"), t("total"), t("date"), t("actions")]}
          emptyText={t("noData")}
          rows={orders.slice(0, 30).map((order) => [
            order.orderNumber, order.customerName, order.paymentMethod,
            money(order.total, locale), new Date(order.createdAt).toLocaleString(),
            <Button key="p" size="sm" variant="outline" onClick={() => printHtml(order.orderNumber, receiptHtml(order), 80)}>
              <Printer className="h-4 w-4" />{t("printReceipt")}
            </Button>,
          ])}
        />
      </section>
    </div>
  );
}
