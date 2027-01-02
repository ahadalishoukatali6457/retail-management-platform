"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  BarChart3, Bell, Boxes, ClipboardList, Download, LayoutDashboard,
  LogIn, LogOut, Menu, Moon, Package, Receipt, Settings, ShoppingBag,
  ShoppingCart, Store, Sun, Truck, Users, Wallet, X,
} from "lucide-react";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { Input } from "./ui/input";
import { Badge } from "./ui/badge";
import { AdminView } from "./admin-views";
import { PosView } from "./pos-view";
import {
  EmptyState, Field, Modal, available, money, productName, runAction,
  variantName, variantPrice, type AnyRecord,
} from "./shared";
import { translate, type Locale, type TranslationKey } from "@/lib/i18n/dictionary";
import { hasPermission, isStaff, type Permission } from "@/lib/permissions";
import { calculateTotals, deliveryFeeFor } from "@/lib/domain";

type View =
  | "store" | "dashboard" | "pos" | "products" | "categories" | "inventory"
  | "purchases" | "suppliers" | "orders" | "delivery" | "customers"
  | "employees" | "expenses" | "reports" | "settings" | "notifications";

type CartItem = { productId: string; variantId: string; quantity: number };

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});
const checkoutSchema = z.object({
  customerName: z.string().min(2),
  customerPhone: z.string().min(10),
  customerEmail: z.string().email().optional().or(z.literal("")),
  city: z.string().min(2),
  address: z.string().min(5),
  deliveryNotes: z.string().optional(),
  deliveryMethod: z.enum(["OWN_DELIVERY", "COURIER", "PICKUP"]),
  paymentMethod: z.enum(["COD", "BANK_TRANSFER", "CARD", "DIGITAL_WALLET"]),
});

const NAV: { view: View; key: TranslationKey; icon: typeof Store; permission?: Permission }[] = [
  { view: "store", key: "store", icon: Store },
  { view: "dashboard", key: "dashboard", icon: LayoutDashboard, permission: "reports.view" },
  { view: "pos", key: "pos", icon: Receipt, permission: "pos.sell" },
  { view: "products", key: "products", icon: Package, permission: "products.view" },
  { view: "categories", key: "categories", icon: ClipboardList, permission: "categories.manage" },
  { view: "inventory", key: "inventory", icon: Boxes, permission: "inventory.view" },
  { view: "purchases", key: "purchases", icon: Download, permission: "purchases.manage" },
  { view: "suppliers", key: "suppliers", icon: Truck, permission: "suppliers.manage" },
  { view: "orders", key: "orders", icon: ShoppingBag, permission: "orders.view" },
  { view: "delivery", key: "delivery", icon: Truck, permission: "delivery.view" },
  { view: "customers", key: "customers", icon: Users, permission: "customers.view" },
  { view: "employees", key: "employees", icon: Users, permission: "employees.manage" },
  { view: "expenses", key: "expenses", icon: Wallet, permission: "expenses.view" },
  { view: "reports", key: "reports", icon: BarChart3, permission: "reports.view" },
  { view: "notifications", key: "notifications", icon: Bell, permission: "notifications.view" },
  { view: "settings", key: "settings", icon: Settings, permission: "settings.manage" },
];

async function fetchBootstrap(): Promise<AnyRecord> {
  const response = await fetch("/api/bootstrap", { cache: "no-store" });
  if (!response.ok) throw new Error("Unable to load the platform.");
  return response.json();
}

export function PlatformApp() {
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ["bootstrap"],
    queryFn: fetchBootstrap,
  });

  const [locale, setLocale] = useState<Locale>("en");
  const [dark, setDark] = useState(false);
  const [view, setView] = useState<View>("store");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<AnyRecord | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState("");
  const [detailQty, setDetailQty] = useState(1);
  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [sort, setSort] = useState("newest");
  const [maxPrice, setMaxPrice] = useState("");
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [visibleCount, setVisibleCount] = useState(12);
  const [toastMessage, setToastMessage] = useState("");
  const [orderConfirmation, setOrderConfirmation] = useState<AnyRecord | null>(null);
  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const [online, setOnline] = useState(true);

  const t = (key: TranslationKey) => translate(locale, key);
  const user = data?.user ?? null;
  const staff = isStaff(user);
  const products: AnyRecord[] = data?.products ?? [];
  const categories: AnyRecord[] = data?.categories ?? [];
  const settings = data?.settings ?? {};

  useEffect(() => {
    const savedLocale = localStorage.getItem("retail-locale");
    if (savedLocale === "ur" || savedLocale === "en") setLocale(savedLocale);
    setDark(localStorage.getItem("retail-theme") === "dark");
    try {
      setCart(JSON.parse(localStorage.getItem("retail-cart") || "[]"));
    } catch {
      setCart([]);
    }
    setOnline(navigator.onLine);
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    const onInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event);
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener("beforeinstallprompt", onInstall);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("beforeinstallprompt", onInstall);
    };
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "ur" ? "rtl" : "ltr";
    localStorage.setItem("retail-locale", locale);
  }, [locale]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage.setItem("retail-theme", dark ? "dark" : "light");
  }, [dark]);

  useEffect(() => {
    localStorage.setItem("retail-cart", JSON.stringify(cart));
  }, [cart]);

  function toast(message: string) {
    setToastMessage(message);
    window.setTimeout(() => setToastMessage(""), 3200);
  }

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
  }

  const cartDetails = useMemo(() => cart.flatMap((item) => {
    const product = products.find((p) => p.id === item.productId);
    const variant = product?.variants.find((v: AnyRecord) => v.id === item.variantId);
    return product && variant ? [{ ...item, product, variant }] : [];
  }), [cart, products]);

  const cartTotals = calculateTotals(cartDetails.map((item) => ({
    variantId: item.variantId,
    quantity: item.quantity,
    unitPrice: variantPrice(item.variant),
    costPrice: Number(item.variant.costPrice),
    taxRate: Number(item.product.taxRate || settings.taxRate || 0),
  })));

  function addToCart(product: AnyRecord, variant: AnyRecord, quantity = 1) {
    if (available(variant) <= 0) {
      toast(t("outOfStock"));
      return;
    }
    setCart((current) => {
      const existing = current.find((item) => item.variantId === variant.id);
      if (existing) {
        return current.map((item) =>
          item.variantId === variant.id
            ? { ...item, quantity: Math.min(item.quantity + quantity, available(variant)) }
            : item,
        );
      }
      return [...current, { productId: product.id, variantId: variant.id, quantity }];
    });
    toast(t("addToCart"));
  }

  const filteredProducts = useMemo(() => {
    let rows = products.filter((product) => {
      const text = `${product.nameEn} ${product.nameUr} ${product.sku} ${product.brand ?? ""}`.toLowerCase();
      const price = Math.min(...product.variants.map((v: AnyRecord) => variantPrice(v)));
      return text.includes(search.toLowerCase())
        && (!categoryId || product.categoryId === categoryId)
        && (!maxPrice || price <= Number(maxPrice))
        && (!onlyAvailable || product.variants.some((v: AnyRecord) => available(v) > 0));
    });
    if (sort === "priceLow") {
      rows = [...rows].sort((a, b) => variantPrice(a.variants[0]) - variantPrice(b.variants[0]));
    } else if (sort === "priceHigh") {
      rows = [...rows].sort((a, b) => variantPrice(b.variants[0]) - variantPrice(a.variants[0]));
    } else {
      rows = [...rows].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    }
    return rows;
  }, [products, search, categoryId, maxPrice, onlyAvailable, sort]);

  // Featured first, then the rest as "latest" — a product never repeats
  // across the two storefront sections.
  const featuredRows = products.filter((p) => p.isFeatured).slice(0, 8);
  const featuredIds = new Set(featuredRows.map((p) => p.id));
  const latestRows = [...products]
    .filter((p) => !featuredIds.has(p.id))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, 8);
  const sections = [
    { title: t("featuredProducts"), rows: featuredRows },
    { title: t("latestProducts"), rows: latestRows },
  ].filter((section) => section.rows.length);

  const loginForm = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "admin@ahadali.pk", password: "admin12345" },
  });
  const checkoutForm = useForm<z.infer<typeof checkoutSchema>>({
    resolver: zodResolver(checkoutSchema),
    defaultValues: {
      customerName: "", customerPhone: "", customerEmail: "", city: "Lahore",
      address: "", deliveryNotes: "", deliveryMethod: "OWN_DELIVERY", paymentMethod: "COD",
    },
  });
  const deliveryMethod = checkoutForm.watch("deliveryMethod");
  const checkoutFee = deliveryFeeFor({
    method: deliveryMethod,
    city: checkoutForm.watch("city"),
    subtotal: cartTotals.subtotal - cartTotals.discount,
    settings: {
      defaultDeliveryFee: Number(settings.defaultDeliveryFee ?? 250),
      ownDeliveryFee: Number(settings.ownDeliveryFee ?? 200),
      courierFee: Number(settings.courierFee ?? 350),
      pickupFee: Number(settings.pickupFee ?? 0),
      freeDeliveryAbove: Number(settings.freeDeliveryAbove ?? 5000),
      cityDeliveryFees: settings.cityDeliveryFees ?? {},
    },
  });

  async function handleLogin(values: z.infer<typeof loginSchema>) {
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(values),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      toast(result.error || t("error"));
      return;
    }
    setLoginOpen(false);
    await refresh();
    setView(result.user.role === "DELIVERY_PERSON" ? "delivery" : "dashboard");
    toast(t("login"));
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setView("store");
    await refresh();
    toast(t("logout"));
  }

  async function handleCheckout(values: z.infer<typeof checkoutSchema>) {
    try {
      const order = await runAction("createOnlineOrder", {
        ...values,
        items: cartDetails.map((item) => ({ variantId: item.variantId, quantity: item.quantity })),
        idempotencyKey: crypto.randomUUID(),
      });
      setCart([]);
      setCheckoutOpen(false);
      setCartOpen(false);
      setOrderConfirmation(order);
      await refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : t("error"));
    }
  }

  function ProductCard({ product }: { product: AnyRecord }) {
    const variant = product.variants[0];
    if (!variant) return null;
    const stock = product.variants.reduce((sum: number, v: AnyRecord) => sum + available(v), 0);
    const discountPct = variant.discountPrice && Number(variant.sellingPrice) > 0
      ? Math.round((1 - Number(variant.discountPrice) / Number(variant.sellingPrice)) * 100)
      : 0;
    return (
      <Card className="group overflow-hidden transition duration-200 hover:-translate-y-0.5 hover:shadow-lg">
        <button
          type="button"
          className="block w-full text-start"
          onClick={() => {
            setSelectedProduct(product);
            setSelectedVariantId(variant.id);
            setDetailQty(1);
          }}
        >
          <div className="relative aspect-[4/3] overflow-hidden bg-white">
            {product.images?.[0] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={product.images[0]}
                alt={productName(product, locale)}
                loading="lazy"
                className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
              />
            ) : (
              <div className="grid h-full place-items-center bg-slate-100 text-5xl font-bold text-indigo-600 dark:bg-slate-800">
                {productName(product, locale).slice(0, 1)}
              </div>
            )}
            {discountPct > 0 ? (
              <span dir="ltr" className="absolute start-3 top-3 rounded-full bg-red-600 px-2.5 py-1 text-xs font-bold text-white shadow-sm">
                -{discountPct}%
              </span>
            ) : null}
            {stock <= 0 ? (
              <span className="absolute inset-x-0 bottom-0 bg-slate-950/70 py-1.5 text-center text-xs font-semibold text-white">
                {t("outOfStock")}
              </span>
            ) : null}
          </div>
          <div className="p-4">
            <p className="text-xs font-medium text-slate-500">
              {product.brand ? `${product.brand} · ` : ""}
              {locale === "ur" ? product.category.nameUr : product.category.nameEn}
            </p>
            <h3 className="mt-1 line-clamp-1 font-bold">{productName(product, locale)}</h3>
            <p className="mt-0.5 text-sm text-slate-500">{variantName(variant, locale)}</p>
            <div className="mt-2.5 flex flex-wrap items-baseline gap-x-2">
              <strong className="text-lg text-slate-900 dark:text-white">{money(variantPrice(variant), locale)}</strong>
              {variant.discountPrice ? (
                <span className="text-sm text-slate-400 line-through">{money(variant.sellingPrice, locale)}</span>
              ) : null}
            </div>
            <p className={`mt-1.5 flex items-center gap-1.5 text-xs font-medium ${stock > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${stock > 0 ? "bg-emerald-500" : "bg-red-500"}`} />
              {stock > 0 ? `${stock} ${t("inStock")}` : t("outOfStock")}
            </p>
          </div>
        </button>
        <div className="flex gap-2 px-4 pb-4">
          <Button className="flex-1" disabled={stock <= 0} onClick={() => addToCart(product, variant)}>
            {t("addToCart")}
          </Button>
          <Button
            variant="outline"
            disabled={stock <= 0}
            onClick={() => {
              addToCart(product, variant);
              setCartOpen(true);
            }}
          >
            {t("buyNow")}
          </Button>
        </div>
      </Card>
    );
  }

  if (isLoading) {
    return (
      <main className="mx-auto max-w-7xl space-y-4 p-6">
        <div className="skeleton h-16" />
        <div className="skeleton h-72" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((item) => <div key={item} className="skeleton h-64" />)}
        </div>
      </main>
    );
  }

  if (error || !data) {
    return (
      <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center px-6 text-center">
        <h1 className="text-2xl font-bold">{t("error")}</h1>
        <p className="mt-2 text-slate-500">
          Check that PostgreSQL is running, DATABASE_URL is set, and migrations plus seed have been applied.
        </p>
        <Button className="mt-5" onClick={() => refresh()}>Retry</Button>
      </main>
    );
  }

  const visibleNav = NAV.filter((item) =>
    item.view === "store" || (staff && (!item.permission || hasPermission(user, item.permission)
      || (item.view === "delivery" && hasPermission(user, "delivery.own")))),
  );
  const unread = (data.staff?.notifications ?? []).filter((n: AnyRecord) => !n.isRead).length;
  const shopName = locale === "ur" ? settings.shopNameUr : settings.shopNameEn;

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/92 backdrop-blur dark:border-slate-800 dark:bg-slate-950/92">
        <div className="mx-auto flex max-w-[1500px] items-center gap-3 px-4 py-3 lg:px-6">
          <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Menu" onClick={() => setSidebarOpen(!sidebarOpen)}>
            {sidebarOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </Button>
          <button type="button" className="flex shrink-0 items-center gap-3 text-start" onClick={() => setView("store")}>
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-indigo-600 font-bold text-white">AA</span>
            <span className="hidden min-[480px]:block">
              <strong className="block whitespace-nowrap leading-tight">{shopName || "Ahad Ali Retail"}</strong>
              {locale === "en" ? (
                <span className="hidden whitespace-nowrap text-xs text-slate-500 lg:block">{t("shopTagline")}</span>
              ) : null}
            </span>
          </button>

          <div className="mx-2 hidden min-w-0 flex-1 md:block">
            <Input
              placeholder={t("searchProducts")}
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setView("store");
              }}
            />
          </div>

          <div className="ms-auto flex items-center gap-1.5">
            {!online ? <Badge className="bg-red-50 text-red-700">{t("offline")}</Badge> : null}
            {installPrompt ? (
              <Button size="sm" variant="outline" className="hidden sm:inline-flex" onClick={async () => {
                await installPrompt.prompt();
                setInstallPrompt(null);
              }}>{t("installApp")}</Button>
            ) : null}
            <div className="flex rounded-full border border-slate-200 p-1 dark:border-slate-800" role="group" aria-label="Language">
              {(["en", "ur"] as Locale[]).map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setLocale(item)}
                  className={`rounded-full px-3 py-1.5 text-sm font-semibold ${locale === item ? "bg-indigo-600 text-white" : ""}`}
                >
                  {item === "en" ? <><span className="hidden sm:inline">English</span><span className="sm:hidden">EN</span></> : "اردو"}
                </button>
              ))}
            </div>
            <Button variant="ghost" size="icon" aria-label="Theme" className="hidden min-[480px]:inline-flex" onClick={() => setDark(!dark)}>
              {dark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </Button>
            <Button variant="ghost" size="icon" aria-label={t("cart")} className="relative" onClick={() => setCartOpen(true)}>
              <ShoppingCart className="h-5 w-5" />
              {cart.length ? (
                <span className="absolute -end-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-red-600 px-1 text-[11px] font-bold text-white">
                  {cart.reduce((sum, item) => sum + item.quantity, 0)}
                </span>
              ) : null}
            </Button>
            {user ? (
              <Button variant="outline" onClick={handleLogout}>
                <LogOut className="h-4 w-4" />
                <span className="hidden sm:inline">{user.name}</span>
              </Button>
            ) : (
              <Button onClick={() => setLoginOpen(true)}>
                <LogIn className="h-4 w-4" />{t("login")}
              </Button>
            )}
          </div>
        </div>
        <div className="px-4 pb-3 md:hidden">
          <Input placeholder={t("searchProducts")} value={search} onChange={(e) => { setSearch(e.target.value); setView("store"); }} />
        </div>
      </header>

      <div className="mx-auto flex max-w-[1500px]">
        <aside className={`${sidebarOpen ? "block" : "hidden"} fixed inset-y-0 start-0 z-30 w-72 overflow-y-auto border-e border-slate-200 bg-white p-4 pt-24 dark:border-slate-800 dark:bg-slate-950 lg:sticky lg:top-[73px] lg:block lg:h-[calc(100vh-73px)] lg:pt-5`}>
          <nav className="space-y-1" aria-label="Main">
            {visibleNav.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.view}
                  type="button"
                  onClick={() => {
                    setView(item.view);
                    setSidebarOpen(false);
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-start text-sm font-semibold transition ${
                    view === item.view
                      ? "bg-indigo-600 text-white"
                      : "hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
                >
                  <Icon className="h-5 w-5 shrink-0" />
                  <span className="flex-1">{t(item.key)}</span>
                  {item.view === "notifications" && unread ? (
                    <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs text-white">{unread}</span>
                  ) : null}
                </button>
              );
            })}
          </nav>
          {user ? (
            <Card className="mt-5 p-4 text-sm">
              <strong>{user.name}</strong>
              <p className="text-slate-500">{user.email}</p>
              <Badge className="mt-2">{user.role}</Badge>
              <details className="mt-3">
                <summary className="cursor-pointer font-semibold text-slate-600 dark:text-slate-300">
                  Change password
                </summary>
                <form
                  className="mt-2 grid gap-2"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    const form = event.currentTarget;
                    const data = new FormData(form);
                    if (data.get("newPassword") !== data.get("confirmPassword")) {
                      toast("New passwords do not match.");
                      return;
                    }
                    try {
                      await runAction("changePassword", {
                        currentPassword: String(data.get("currentPassword") || ""),
                        newPassword: String(data.get("newPassword") || ""),
                      });
                      form.reset();
                      toast("Password changed.");
                    } catch (error) {
                      toast(error instanceof Error ? error.message : t("error"));
                    }
                  }}
                >
                  <input name="currentPassword" type="password" required placeholder="Current password" className="h-10 rounded-xl border border-slate-200 px-3 dark:border-slate-700 dark:bg-slate-900" />
                  <input name="newPassword" type="password" required placeholder="New password (10+ characters, letter + number)" className="h-10 rounded-xl border border-slate-200 px-3 dark:border-slate-700 dark:bg-slate-900" />
                  <input name="confirmPassword" type="password" required placeholder="Confirm new password" className="h-10 rounded-xl border border-slate-200 px-3 dark:border-slate-700 dark:bg-slate-900" />
                  <button type="submit" className="h-10 rounded-xl bg-indigo-600 font-semibold text-white">
                    Change password
                  </button>
                </form>
              </details>
            </Card>
          ) : (
            <details className="mt-5 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm dark:border-slate-800 dark:bg-slate-900">
              <summary className="cursor-pointer font-semibold text-slate-600 dark:text-slate-300">
                {t("demoAccounts")}
              </summary>
              <p className="mt-2 text-slate-500" dir="ltr">admin@ahadali.pk / admin12345</p>
              <p className="text-slate-500" dir="ltr">cashier@ahadali.pk / staff12345</p>
              <p className="mt-1 text-slate-500">Demo accounts are view-only.</p>
            </details>
          )}
        </aside>

        <main className="min-w-0 flex-1 px-4 py-6 lg:px-7">
          {view === "store" ? (
            <div className="space-y-10">
              <section className="relative overflow-hidden rounded-3xl bg-slate-950 text-white shadow-sm">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/hero-store.jpg"
                  alt=""
                  className="absolute inset-0 h-full w-full object-cover opacity-45"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-slate-950/85 via-slate-950/55 to-transparent rtl:bg-gradient-to-l" />
                <div className="relative px-6 py-12 sm:px-10 sm:py-16">
                  <p className="text-sm font-semibold uppercase tracking-widest text-indigo-200">{shopName}</p>
                  <h1 className="mt-3 max-w-2xl text-4xl font-bold leading-tight sm:text-5xl">{t("heroTitle")}</h1>
                  <p className="mt-4 max-w-xl text-slate-200">{t("heroText")}</p>
                  <div className="mt-7 flex flex-wrap gap-3">
                    <Button size="lg" className="bg-white text-slate-950 hover:bg-slate-100" onClick={() =>
                      document.getElementById("catalog")?.scrollIntoView({ behavior: "smooth" })}>
                      {t("shopNow")}
                    </Button>
                    {staff ? (
                      <Button size="lg" variant="outline" className="border-white/50 text-white hover:bg-white/10" onClick={() => setView("pos")}>
                        {t("openPos")}
                      </Button>
                    ) : null}
                    {settings.whatsappNumber ? (
                      <a
                        className="inline-flex h-11 items-center rounded-xl bg-emerald-600 px-6 text-sm font-semibold text-white transition hover:bg-emerald-500"
                        target="_blank" rel="noreferrer"
                        href={`https://wa.me/${settings.whatsappNumber}`}
                      >
                        WhatsApp
                      </a>
                    ) : null}
                  </div>
                  <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm font-medium text-slate-100">
                    <li className="flex items-center gap-2">
                      <Wallet className="h-4 w-4 text-emerald-300" /> {t("cashOnDelivery")}
                    </li>
                    <li className="flex items-center gap-2">
                      <Truck className="h-4 w-4 text-emerald-300" />
                      {t("freeDeliveryAbove")} {money(Number(settings.freeDeliveryAbove ?? 5000), locale)}
                    </li>
                    <li className="flex items-center gap-2">
                      <Store className="h-4 w-4 text-emerald-300" />
                      {locale === "ur" ? "آن لائن اور دکان، ایک ہی اسٹاک" : "Same stock online and in store"}
                    </li>
                  </ul>
                  {(data.banners ?? []).map((banner: AnyRecord) => (
                    <div key={banner.id} className="mt-6 max-w-xl rounded-2xl bg-white/10 p-4 backdrop-blur">
                      <strong>{locale === "ur" ? banner.titleUr : banner.titleEn}</strong>
                      <p className="text-sm text-slate-200">{locale === "ur" ? banner.subtitleUr : banner.subtitleEn}</p>
                    </div>
                  ))}
                </div>
              </section>

              <section aria-label={t("featuredCategories")}>
                <div className="flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  <button
                    type="button"
                    onClick={() => {
                      setCategoryId("");
                      document.getElementById("catalog")?.scrollIntoView({ behavior: "smooth" });
                    }}
                    className={`shrink-0 rounded-full border px-4 py-2 text-sm font-semibold transition ${
                      !categoryId
                        ? "border-indigo-600 bg-indigo-600 text-white"
                        : "border-slate-200 bg-white hover:border-indigo-400 dark:border-slate-800 dark:bg-slate-900"
                    }`}
                  >
                    {t("allCategories")}
                  </button>
                  {categories.map((category) => (
                    <button
                      key={category.id}
                      type="button"
                      onClick={() => {
                        setCategoryId(category.id);
                        document.getElementById("catalog")?.scrollIntoView({ behavior: "smooth" });
                      }}
                      className={`shrink-0 rounded-full border px-4 py-2 text-sm font-semibold transition ${
                        categoryId === category.id
                          ? "border-indigo-600 bg-indigo-600 text-white"
                          : "border-slate-200 bg-white hover:border-indigo-400 dark:border-slate-800 dark:bg-slate-900"
                      }`}
                    >
                      {locale === "ur" ? category.nameUr : category.nameEn}
                      <span className="ms-1.5 text-xs opacity-70">
                        {products.filter((p) => p.categoryId === category.id).length}
                      </span>
                    </button>
                  ))}
                </div>
              </section>

              {sections.map((section) => (
                <section key={section.title}>
                  <h2 className="mb-4 text-2xl font-bold">{section.title}</h2>
                  <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    {section.rows.map((product) => (
                      <ProductCard key={product.id} product={product} />
                    ))}
                  </div>
                </section>
              ))}

              <section id="catalog">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-2xl font-bold">{t("allProducts")}</h2>
                  <div className="flex flex-wrap gap-2">
                    <select className="w-48" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} aria-label={t("category")}>
                      <option value="">{t("allCategories")}</option>
                      {categories.map((category) => (
                        <option key={category.id} value={category.id}>
                          {locale === "ur" ? category.nameUr : category.nameEn}
                        </option>
                      ))}
                    </select>
                    <Input className="w-36" type="number" placeholder={t("price")} value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} />
                    <select className="w-44" value={sort} onChange={(e) => setSort(e.target.value)} aria-label={t("sortBy")}>
                      <option value="newest">{t("newest")}</option>
                      <option value="priceLow">{t("priceLow")}</option>
                      <option value="priceHigh">{t("priceHigh")}</option>
                    </select>
                    <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 text-sm font-semibold dark:border-slate-800">
                      <input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={onlyAvailable} onChange={(e) => setOnlyAvailable(e.target.checked)} />
                      {t("inStock")}
                    </label>
                  </div>
                </div>
                {filteredProducts.length ? (
                  <>
                    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                      {filteredProducts.slice(0, visibleCount).map((product) => (
                        <ProductCard key={product.id} product={product} />
                      ))}
                    </div>
                    {visibleCount < filteredProducts.length ? (
                      <div className="mt-6 text-center">
                        <Button variant="outline" onClick={() => setVisibleCount(visibleCount + 12)}>
                          {t("allProducts")} +
                        </Button>
                      </div>
                    ) : null}
                  </>
                ) : <EmptyState text={t("noData")} />}
              </section>

              <footer className="rounded-3xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                <div className="grid gap-5 sm:grid-cols-3">
                  <div>
                    <strong>{shopName}</strong>
                    <p className="mt-1 text-sm text-slate-500">{locale === "ur" ? settings.addressUr : settings.addressEn}</p>
                  </div>
                  <div className="text-sm">
                    <strong>{t("returnPolicy")}</strong>
                    <p className="mt-1 text-slate-500">{locale === "ur" ? settings.returnPolicyUr : settings.returnPolicyEn}</p>
                  </div>
                </div>
                <p className="mt-6 border-t border-slate-200 pt-4 text-center text-sm text-slate-500 dark:border-slate-800">
                  Built by Ahad Ali · Node.js + TypeScript + PostgreSQL
                </p>
              </footer>
            </div>
          ) : view === "pos" ? (
            <PosView data={data} locale={locale} t={t} refresh={refresh} toast={toast} user={user} />
          ) : (
            <AdminView view={view} data={data} locale={locale} t={t} refresh={refresh} toast={toast} user={user} />
          )}
        </main>
      </div>

      {selectedProduct ? (
        <Modal title={productName(selectedProduct, locale)} onClose={() => setSelectedProduct(null)} wide>
          <div className="grid gap-6 md:grid-cols-2">
            <div className="flex min-h-72 items-center justify-center rounded-2xl bg-slate-100 text-7xl font-bold text-indigo-600 dark:bg-slate-800">
              {selectedProduct.images?.[0] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={selectedProduct.images[0]} alt={productName(selectedProduct, locale)} className="h-full max-h-96 w-full rounded-2xl object-cover" />
              ) : productName(selectedProduct, locale).slice(0, 1)}
            </div>
            <div className="space-y-4">
              <p className="text-slate-500">
                {locale === "ur" ? selectedProduct.descriptionUr : selectedProduct.descriptionEn}
              </p>
              <Field label={t("variant")}>
                <select value={selectedVariantId} onChange={(e) => setSelectedVariantId(e.target.value)}>
                  {selectedProduct.variants.map((variant: AnyRecord) => (
                    <option key={variant.id} value={variant.id}>
                      {variantName(variant, locale)} — {money(variantPrice(variant), locale)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t("quantity")}>
                <Input type="number" min={1} value={detailQty} onChange={(e) => setDetailQty(Number(e.target.value))} />
              </Field>
              {(() => {
                const variant = selectedProduct.variants.find((v: AnyRecord) => v.id === selectedVariantId)
                  ?? selectedProduct.variants[0];
                return (
                  <>
                    <p className="text-2xl font-bold">{money(variantPrice(variant), locale)}</p>
                    <Badge>{available(variant) > 0 ? `${available(variant)} ${t("inStock")}` : t("outOfStock")}</Badge>
                    <div className="flex gap-2">
                      <Button disabled={available(variant) <= 0} onClick={() => addToCart(selectedProduct, variant, detailQty)}>
                        {t("addToCart")}
                      </Button>
                      <Button variant="outline" disabled={available(variant) <= 0} onClick={() => {
                        addToCart(selectedProduct, variant, detailQty);
                        setSelectedProduct(null);
                        setCartOpen(true);
                      }}>{t("buyNow")}</Button>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
          <h3 className="mb-3 mt-8 font-bold">{t("relatedProducts")}</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {products
              .filter((p) => p.categoryId === selectedProduct.categoryId && p.id !== selectedProduct.id)
              .slice(0, 4)
              .map((product) => <ProductCard key={product.id} product={product} />)}
          </div>
        </Modal>
      ) : null}

      {cartOpen ? (
        <Modal title={t("cart")} onClose={() => setCartOpen(false)}>
          {cartDetails.length ? (
            <div className="space-y-4">
              {cartDetails.map((item) => (
                <div key={item.variantId} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                  <div>
                    <strong className="text-sm">{productName(item.product, locale)}</strong>
                    <p className="text-xs text-slate-500">{variantName(item.variant, locale)}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="outline" onClick={() => setCart(cart.map((row) =>
                      row.variantId === item.variantId ? { ...row, quantity: Math.max(row.quantity - 1, 1) } : row))}>−</Button>
                    <strong>{item.quantity}</strong>
                    <Button size="sm" variant="outline" onClick={() => addToCart(item.product, item.variant)}>+</Button>
                    <Button size="sm" variant="ghost" onClick={() => setCart(cart.filter((row) => row.variantId !== item.variantId))}>
                      {t("delete")}
                    </Button>
                  </div>
                  <strong>{money(variantPrice(item.variant) * item.quantity, locale)}</strong>
                </div>
              ))}
              <div className="space-y-1 border-t border-slate-200 pt-4 text-sm dark:border-slate-800">
                <div className="flex justify-between"><span>{t("subtotal")}</span><strong>{money(cartTotals.subtotal, locale)}</strong></div>
                <div className="flex justify-between"><span>{t("tax")}</span><strong>{money(cartTotals.tax, locale)}</strong></div>
                <div className="flex justify-between text-lg"><span>{t("total")}</span><strong>{money(cartTotals.total, locale)}</strong></div>
              </div>
              <Button className="w-full" size="lg" onClick={() => setCheckoutOpen(true)}>{t("checkout")}</Button>
            </div>
          ) : (
            <div className="py-10 text-center">
              <p className="font-medium">{t("emptyCart")}</p>
              <Button className="mt-4" onClick={() => setCartOpen(false)}>{t("continueShopping")}</Button>
            </div>
          )}
        </Modal>
      ) : null}

      {checkoutOpen ? (
        <Modal title={t("checkout")} onClose={() => setCheckoutOpen(false)} wide>
          <form className="grid gap-4 sm:grid-cols-2" onSubmit={checkoutForm.handleSubmit(handleCheckout)}>
            <Field label={t("name")}>
              <Input {...checkoutForm.register("customerName")} required />
            </Field>
            <Field label={t("phone")}>
              <Input {...checkoutForm.register("customerPhone")} required dir="ltr" />
            </Field>
            <Field label={t("email")}>
              <Input type="email" {...checkoutForm.register("customerEmail")} />
            </Field>
            <Field label={t("city")}>
              <Input {...checkoutForm.register("city")} required />
            </Field>
            <div className="sm:col-span-2">
              <Field label={t("address")}>
                <textarea rows={3} {...checkoutForm.register("address")} required />
              </Field>
            </div>
            <div className="sm:col-span-2">
              <Field label={t("delivery")}>
                <textarea rows={2} {...checkoutForm.register("deliveryNotes")} />
              </Field>
            </div>
            <Field label={t("deliveryMethod")}>
              <select {...checkoutForm.register("deliveryMethod")}>
                <option value="OWN_DELIVERY">{t("ownDelivery")}</option>
                <option value="COURIER">{t("courier")}</option>
                <option value="PICKUP">{t("pickup")}</option>
              </select>
            </Field>
            <Field label={t("paymentMethod")}>
              <select {...checkoutForm.register("paymentMethod")}>
                <option value="COD">{t("cashOnDelivery")}</option>
                <option value="BANK_TRANSFER">{t("bankTransfer")}</option>
                <option value="CARD">{t("card")}</option>
                <option value="DIGITAL_WALLET">{t("digitalWallet")}</option>
              </select>
            </Field>
            <div className="rounded-xl bg-slate-50 p-4 text-sm dark:bg-slate-800 sm:col-span-2">
              <div className="flex justify-between"><span>{t("subtotal")}</span><strong>{money(cartTotals.subtotal, locale)}</strong></div>
              <div className="flex justify-between"><span>{t("deliveryFee")}</span><strong>{money(checkoutFee, locale)}</strong></div>
              <div className="flex justify-between text-lg"><span>{t("total")}</span><strong>{money(cartTotals.total + checkoutFee, locale)}</strong></div>
              <p className="mt-2 text-slate-500">
                Prices and stock are verified again on the server before the order is created.
              </p>
            </div>
            <Button className="sm:col-span-2" size="lg" disabled={checkoutForm.formState.isSubmitting || !cartDetails.length}>
              {checkoutForm.formState.isSubmitting ? t("loading") : t("placeOrder")}
            </Button>
          </form>
        </Modal>
      ) : null}

      {loginOpen ? (
        <Modal title={t("login")} onClose={() => setLoginOpen(false)}>
          <form className="space-y-4" onSubmit={loginForm.handleSubmit(handleLogin)}>
            <Field label={t("email")}>
              <Input type="email" dir="ltr" {...loginForm.register("email")} required />
            </Field>
            <Field label={t("password")}>
              <Input type="password" dir="ltr" {...loginForm.register("password")} required />
            </Field>
            <Button className="w-full" size="lg" disabled={loginForm.formState.isSubmitting}>
              {loginForm.formState.isSubmitting ? t("loading") : t("login")}
            </Button>
          </form>
          <div className="mt-5 rounded-xl bg-slate-50 p-4 text-sm dark:bg-slate-800">
            <strong>{t("demoAccounts")}</strong>
            <div className="mt-2 grid gap-2">
              {[
                ["Admin", "admin@ahadali.pk", "admin12345"],
                ["Manager", "manager@ahadali.pk", "staff12345"],
                ["Cashier", "cashier@ahadali.pk", "staff12345"],
                ["Delivery", "delivery@ahadali.pk", "staff12345"],
              ].map(([label, email, password]) => (
                <button
                  key={email}
                  type="button"
                  className="rounded-lg border border-slate-200 px-3 py-2 text-start hover:border-indigo-400 dark:border-slate-700"
                  onClick={() => {
                    loginForm.setValue("email", email);
                    loginForm.setValue("password", password);
                  }}
                >
                  {label} · <span dir="ltr">{email}</span>
                </button>
              ))}
            </div>
          </div>
        </Modal>
      ) : null}

      {orderConfirmation ? (
        <Modal title={t("orderPlaced")} onClose={() => setOrderConfirmation(null)}>
          <div className="space-y-3 text-center">
            <p className="text-4xl font-bold text-emerald-600">✓</p>
            <p>{t("orderNumber")}: <strong>{orderConfirmation.orderNumber}</strong></p>
            <p>{t("total")}: <strong>{money(orderConfirmation.total, locale)}</strong></p>
            {settings.whatsappNumber ? (
              <a
                className="inline-flex h-10 items-center rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white"
                target="_blank" rel="noreferrer"
                href={`https://wa.me/${settings.whatsappNumber}?text=${encodeURIComponent(`Assalam-o-Alaikum, I placed order ${orderConfirmation.orderNumber}.`)}`}
              >
                WhatsApp
              </a>
            ) : null}
          </div>
        </Modal>
      ) : null}

      {toastMessage ? (
        <div className="fixed bottom-5 start-1/2 z-[60] -translate-x-1/2 rounded-full bg-slate-950 px-5 py-3 text-sm font-semibold text-white shadow-xl dark:bg-white dark:text-slate-950" role="status">
          {toastMessage}
        </div>
      ) : null}
    </div>
  );
}
