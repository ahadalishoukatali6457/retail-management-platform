# Retail Management Platform — Ahad Ali

A unified multi-category retail platform where the online store and the physical
POS counter share **one database, one product catalog and one inventory**.
Built with Node.js, TypeScript, Next.js and PostgreSQL. Currency is PKR and the
interface works in English (LTR) and Urdu (RTL).

**Live demo:** https://retail-management-platform.onrender.com

**Demo accounts** (after seeding, view-only — changes are blocked server-side):

| Role | Email | Password |
|---|---|---|
| Super Admin | `admin@ahadali.pk` | `admin12345` |
| Shop Manager | `manager@ahadali.pk` | `staff12345` |
| Cashier | `cashier@ahadali.pk` | `staff12345` |
| Inventory Manager | `inventory@ahadali.pk` | `staff12345` |
| Order Manager | `orders@ahadali.pk` | `staff12345` |
| Delivery Person | `delivery@ahadali.pk` | `staff12345` |

Change these passwords before using the system for a real shop.

![Storefront](docs/screenshots/storefront.png)

![Admin dashboard](docs/screenshots/dashboard.png)

![POS terminal](docs/screenshots/pos.png)

![Urdu storefront](docs/screenshots/urdu-storefront.png)

![Mobile view](docs/screenshots/mobile.png)

## What is included

- **Online store** — hero banners (admin controlled), featured categories,
  featured/latest/best-selling/discounted sections, search, category, price and
  availability filters, sorting, product details with variants and related
  products, cart and guest checkout.
- **Checkout** — server-side price, discount, tax and delivery calculation
  (frontend prices are never trusted), stock reservation, idempotency key
  against duplicate submissions, unique order numbers, COD / bank transfer /
  card / digital wallet options.
- **POS terminal** — product grid, category filters, USB barcode-scanner input
  (keyboard wedge) with repeat-scan quantity increase, customer selection,
  per-line and order discounts, tax, split payments, cash received/change,
  80mm receipt printing, sales history with reprint, and an offline queue that
  stores pending sales on the device and syncs with idempotency keys.
- **One shared inventory** — online orders reserve stock, confirmation deducts
  it, cancellation releases/restores it, POS sales deduct immediately, returns
  restock by condition. Every change writes a stock-movement record with
  previous/new quantity, reference, user and timestamp. Overselling is blocked
  inside database transactions.
- **Products & categories** — unlimited categories/subcategories, Urdu + English
  names, SKU, barcode, brand, images, cost/selling/discounted prices, variants
  with their own SKU/barcode/stock, minimum-stock alerts, barcode labels.
- **Purchases & suppliers** — supplier records, purchase orders with discounts
  and extra expenses, partial receiving (stock increases only when received).
- **Orders** — Pending → Confirmed → Processing → Ready for Dispatch/Pickup →
  Shipped → Delivered, plus Cancelled/Returned/Partially Returned, with
  validated transitions and permanent status history, internal notes, invoice
  printing (save as PDF from the print dialog), returns and refunds.
- **Delivery** — own delivery-person assignment and mobile-friendly status
  updates with cash collection and failure reasons, manual courier booking with
  tracking number, customer pickup, and configurable delivery fees
  (default / own / courier / pickup / city-wise / free-delivery threshold).
- **Customers (CRM)** — guest checkout auto-creates or reuses a customer by
  phone, order history and totals across online + POS, notes and status.
- **Employees & shifts** — Super Admin, Shop Owner, Shop Manager, Cashier,
  Inventory Manager, Order Manager, Delivery Person and Customer roles with
  granular permissions checked on the server, plus cashier shift open/close
  with expected vs actual cash and difference.
- **Finance & reports** — daily/weekly/monthly/custom-range style filtering,
  online vs POS sales, payment-method, category, product and employee
  breakdowns, expense categories, gross/net sales, cost of goods sold, gross
  profit and estimated net profit, charts, CSV export and printable reports.
- **Dashboard** — revenue, today's/online/POS sales, orders, customers,
  products, low/out-of-stock, expenses, profit, stock value, 7-day sales
  chart, top products, recent orders and inventory alerts, all from real
  database queries.
- **Urdu + English** — centralized translation dictionaries, proper RTL layout,
  Noto Nastaliq Urdu typography, persisted language choice, mixed-direction
  prices/SKUs/phone numbers handled.
- **PWA** — installable manifest, icons, service worker, offline fallback page,
  online/offline indicator. Checkout is never faked while offline.
- **Notifications & WhatsApp** — in-app notifications for new orders, status
  changes and low/out-of-stock; WhatsApp click-to-chat for customers and order
  updates.
- **Security** — bcrypt password hashing, hashed session tokens in HttpOnly
  SameSite=Strict cookies, login throttling, CSRF origin checks, server-side
  permission checks, Zod validation, audit log, security headers.

## Tech stack

- **Frontend:** Next.js (App Router), React, TypeScript, Tailwind CSS,
  shadcn-style UI components, Lucide icons, React Hook Form + Zod,
  TanStack Query.
- **Backend:** Node.js + TypeScript only — Next.js route handlers as a REST
  API (`/api/bootstrap`, `/api/actions`, `/api/auth/*`, `/api/health`) with a
  shared business-logic layer in `src/lib`.
- **Database:** PostgreSQL with Prisma ORM, migrations, transactions and a
  seed script.
- **Auth:** bcrypt + database sessions + role/permission-based authorization.

## Run locally

Requirements: **Node.js 20.9+** and **PostgreSQL** (local, Docker, or a free
Neon/Supabase database).

```bash
cd retail-management-platform
cp .env.example .env        # set DATABASE_URL in .env
npm install
npx prisma generate
npx prisma migrate deploy   # creates all tables
npm run db:seed             # demo users, catalog, 28 days of sample online/POS sales
npm run dev
```

Then open http://localhost:3000 and log in with `admin@ahadali.pk` /
`admin12345`.

With Docker for the database only:

```bash
docker compose up -d        # PostgreSQL on localhost:5432
# DATABASE_URL="postgresql://retail:retail@localhost:5432/retail_platform?schema=public"
```

Windows: after setting `.env`, double-click `start.bat`.
Mac/Linux: `bash start.sh`.

## Deploy

1. Push this folder to its own GitHub repository.
2. Create a free PostgreSQL database (Neon, Supabase, Railway or Render) and
   copy its connection string.
3. **Render:** New → Web Service → connect the repo. `render.yaml` fills in
   build/start commands and the health check. Add `DATABASE_URL`.
   **Railway:** New Project → Deploy from GitHub repo, add a PostgreSQL
   database, set `DATABASE_URL`. `railway.json` sets build/start/health check.
   **Vercel:** import the repo, add `DATABASE_URL` and `SESSION_SECRET`, then
   run `npx prisma migrate deploy` once against the production database.
4. After the first deploy, seed once with `npm run db:seed` (locally with the
   production `DATABASE_URL`, or from the host shell), then change the demo
   passwords and put your live link at the top of this README.

## Tests

```bash
npm test            # pricing, delivery fees, stock, order transitions,
                    # profit, permissions, translation parity
npm run typecheck
npm run build
```

## Honest integration limits

These need the shop owner's own accounts/credentials, so the platform ships
with working fallbacks instead of pretending:

- **Online payment gateway** — card/wallet options are recorded as payment
  methods; charging a real card needs a gateway account (e.g. Stripe, Safepay)
  and its keys.
- **Courier APIs** — shipment booking is a manual workflow with tracking
  number entry until a courier's API credentials/documentation are provided.
  Manual shipments are labelled as manual, never shown as auto-tracked.
- **WhatsApp Business Cloud API / email (SMTP)** — click-to-chat links work
  today; automated messages need `WHATSAPP_CLOUD_TOKEN` /
  `WHATSAPP_PHONE_NUMBER_ID` or SMTP settings in `.env`.
- **Cloudinary image uploads** — product/banner image URLs work today; direct
  upload needs Cloudinary keys in `.env`.
- **Realtime** — data refreshes through TanStack Query after every action;
  WebSocket push is not included.
- **PDF invoices** — generated through the browser print dialog (Save as PDF),
  for A4 invoices and 58/80mm receipts.

## GitHub repository

Suggested name: `retail-management-platform`

**Description:** Unified multi-category retail platform — online store, POS,
shared inventory, delivery, CRM and analytics. Node.js, TypeScript, Next.js,
PostgreSQL, Urdu/English RTL, PWA. Built by Ahad Ali.

**Topics:** `nextjs`, `typescript`, `nodejs`, `postgresql`, `prisma`, `pos`,
`ecommerce`, `inventory-management`, `retail`, `pwa`, `urdu`, `tailwindcss`

## Project structure

```text
retail-management-platform/
├── prisma/
│   ├── schema.prisma        # Full relational schema (25+ models)
│   ├── migrations/          # SQL migration
│   └── seed.ts              # Demo users, catalog, sample sales history
├── src/
│   ├── app/                 # Pages, layout, PWA offline page
│   │   └── api/             # REST API: bootstrap, actions, auth, health
│   ├── components/          # Storefront shell, admin views, POS, UI kit
│   └── lib/                 # Auth, permissions, pricing/order domain, i18n
├── public/                  # Manifest, service worker, icons
├── tests/                   # Vitest unit tests
├── docker-compose.yml       # Local PostgreSQL
├── render.yaml / railway.json
└── docs/screenshots/
```

## License

MIT — see [LICENSE](LICENSE). Built by Ahad Ali.
