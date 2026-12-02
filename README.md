# Submarket — real-estate ERP

Frappe/ERPNext DocTypes (Selling, Buying, Accounts, Stock, CRM, Lending, Projects, HR, LMS) rendered as a QuickBooks-style workspace for real-estate investing. It runs on Next.js (Vercel) with Postgres + PostGIS (Supabase).

- `/` is the marketing site (`public/index.html`). It hands `#/login`, `#/signup` and `#/app` to the real routes.
- `/login`, `/signup` and `/reset-password` use Supabase Auth: email + password, magic link and password reset.
- `/app` is the ERP:
  - Top rail: company switcher, search, Reports, Favorites, Notifications, Settings, Help and profile.
  - Icon rail with a **+** Create flyout, plus a section side panel.
  - Business overview with Customize and Show all drawers.

## Screens

| Area | Routes |
|---|---|
| Home | `/app` overview, `/app/accounting`, `/app/map` (MapLibre + PostGIS + Pelias), `/app/loan-dashboard`, `/app/task-board`, `/app/reports` |
| Sales | `/app/invoices`, `/app/estimates`, `/app/receipts`, `/app/customers`, plus customer profile |
| Expenses | `/app/expenses`, `/app/bills`, `/app/pay-bills`, `/app/vendors` |
| Banking | `/app/banking`, `/app/bank-rules`, `/app/reconcile`, `/app/chart-of-accounts` |
| Lending | `/app/apply-loan` (6-step application), `/app/loan-dashboard` (approve/reject → create loan), `/app/calculators` (flip, rental, rehab, DCF, amortization, IO, balloon, APR, balance, yield) |
| Team | `/app/lms` (courses, lessons, enrollments, certificates), `/app/task-board` (kanban / list / calendar) |
| Settings | `/app/setup` (setup wizard or company settings), `/app/settings/users`, `/app/doc-layouts` (custom form styles) |
| Any DocType | `/app/<doctype-slug>` list, `/app/<doctype-slug>/new` and `/app/<doctype-slug>/<name>` Desk form (tabs, sections, depends_on, child tables, links, submit/cancel, mapped "Create →" actions), `/app/print/<doctype>/<name>` |

## Deploy

### 1. Supabase

1. Create a project.
2. In **Database → Extensions**, enable `postgis`.
3. In **Authentication → URL configuration**:
   - Set Site URL to your Vercel URL.
   - Add `https://<your-domain>/auth/callback` to the redirect URLs.
4. Apply the schema from your machine using the **direct** connection string (port 5432):

   ```bash
   npm install
   DATABASE_URL="postgres://postgres:<password>@db.<ref>.supabase.co:5432/postgres?sslmode=require" \
   SUPABASE=1 node scripts/apply-sql.mjs
   ```

   This applies `unified-schema.sql`, `02` (RLS and seeds), `03`, `05` (PostGIS and app tables), `06` and `07`.
   - It is idempotent: each file is recorded in `mini-services/pg/.state`. Delete that folder to re-apply against a new database.
   - `04_local_auth_shim.sql` is for plain local Postgres only and is skipped when `SUPABASE=1` is set.

### 2. Vercel

1. Import the repo. The framework is detected as Next.js and needs no build settings.
2. Add the variables from `.env.example`:
   - `DATABASE_URL` must use the **transaction pooler** URL (port 6543).
   - `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
   - `PELIAS_URL`, `PELIAS_API_KEY` and `PELIAS_COUNTRY`.
   - `DEFAULT_WORKSPACE` and `ALLOW_OPEN_SIGNUP`.
3. Deploy.
4. The first account to sign in becomes the **owner** and lands in the setup wizard. Invite everyone else from **Settings → Manage users**.

### 3. Geocoding (Pelias)

- Point `PELIAS_URL` at a self-hosted Pelias (`docker compose` from pelias/docker) or a hosted Pelias API such as geocode.earth. Put its key in `PELIAS_API_KEY`.
- Properties are geocoded on save from the map. **Locate N properties** batch-geocodes the rest.
- Geocoding stores the point in `item.geom` (PostGIS geography) for bbox queries.
- Base tiles come from OpenFreeMap (vector) and the Esri World Imagery (satellite) public endpoints. Replace them in `MapScreen.tsx` if you need an SLA.

## Local development

```bash
createdb submarket && psql submarket -c 'create extension postgis'
echo 'DATABASE_URL=postgres://postgres:postgres@localhost:5432/submarket' > .env.local
node scripts/apply-sql.mjs
npm run dev          # http://localhost:3000  (no Supabase vars = single local admin)
npx tsx scripts/test/flow.ts   # end-to-end API flow test against the dev server
```

## How it is wired

- Metadata:
  - `app_doctype`, `app_docfield`, `app_docaction` and `app_naming_series` hold the parsed Frappe DocType JSON.
  - `/api/meta/<doctype>` serves it, and every form and list renders from it.
- Documents:
  - `/api/doc/<doctype>` handles list (filters, `q`, sort) and create (`_submit` to submit).
  - `/api/doc/<doctype>/<name>` handles get, patch and delete, with `/submit` and `/cancel`.
  - `/api/doc/<doctype>/map-from` performs Frappe's `get_mapped_doc` for every "Create →" button.
- Fields without a physical column are stored in `custom_fields` jsonb and surfaced as normal fields.
- Money is integer **cents** in every API and table.
- Submitting a Sales or Purchase Invoice, Payment Entry or Journal Entry posts balanced GL entries (`lib/gl.ts`). Cancelling posts reversals.
- Tenancy: every row carries `tenant_id`, and each request sets `app.tenant_id` for RLS. The `x-workspace` header selects the workspace.

## Known limits

- Bank feeds: there is no Plaid integration. Bank transactions come from CSV import or manual entry; rules and reconciliation work on those.
- Email: there is no outbound mail server. The **Email** button on printed forms opens a pre-filled draft in the user's mail app, and Supabase sends the auth emails.
- PDF: printed forms use the browser's **Print → Save as PDF**. There is no server-side PDF rendering.
- Attachments are stored in Postgres (`app_file`, max 10 MB each). Move them to Supabase Storage if you expect large volumes.
- Document names (`name`) are primary keys per table across all tenants, so two workspaces cannot both have `CUST-2026-00001` at the same time. Naming series are global, which keeps them unique.
