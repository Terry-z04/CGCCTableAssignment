# CGCC Gala — Table Assignment

Seating tool for the **CGCC Chicago Annual Gala** (Crystal Ballroom, Dec 8 2026).

- **Floor plan** (landscape, stage at the top) with every table and live "seats left": **P1–P14** premium rounds, **15–46** rounds (12 seats), **L1/L2** long tables (20 seats).
- **Guest panel** grouped by affiliation: drag a person, a whole company, or several ticked people onto a table. Click a table to see who sits there, remove people, change its seat count or add a note.
- **Table list** page: card per table, search, CSV export, print.
- **Add / edit guests** from anywhere.
- **Imports with review**: load the Google Sheet export or any `.xlsx`/`.csv`. Nothing is overwritten automatically — a pop-up lists new guests, changed details and seat conflicts, and you choose *keep app* or *use file* per field.
- Several people can assign at once; changes appear live for everyone.

Stack: React + Vite → **Render static site (free)**, data + login + live sync on **Supabase (free tier)**.

---

## 1. Supabase (≈5 min)

1. Create a project at [supabase.com](https://supabase.com) (free plan).
2. **SQL Editor → New query** → paste [`supabase/schema.sql`](supabase/schema.sql) → **Run**. This creates the tables (P1–P14, 15–46, L1, L2), security rules (signed-in users only) and live updates.
3. **Authentication → Sign In / Providers**: turn **off** "Allow new users to sign up".
4. **Authentication → Users → Add user** for each person on the seating team (email + password, tick *Auto confirm*).
5. **Project Settings → API**: copy the **Project URL** and the **anon / publishable** key.

> ⚠️ Only the anon/publishable key goes in the app. Never use the `service_role`/secret key in `VITE_…` variables or commit any `.env` file — copy `.env.example` to `.env.local` instead.

## 2. First data load

Either

- **In the app**: *Import list* → choose the RSVP `.xlsx` (or Google Sheets → File → Download → .xlsx/.csv) → *Review differences* → *Apply selected*; or
- **SQL**: `npm run import-sql -- "path/to/RSVP.xlsx" --direct` writes `supabase/imports/initial-load-*.sql`; paste it into the SQL Editor (only works while the guest list is empty).

Later updates: `npm run import-sql -- "new-file.xlsx"` (without `--direct`) stages the file; the next time anyone opens the app a banner says *Import waiting for review*.

How the sheet is read: the **Table** column uses `table-seat` codes (`5-7`, `P-24-3`). Excel/Sheets turns `1-1 … 12-31` into dates, so those are read back as month = table, day = seat. Tables 1–14 become **P1–P14**. Company names like `Angel Yeast 3` / `CGTN2` are grouped as `Angel Yeast` / `CGTN`. Rows with no name are kept as **TBD** placeholder seats.

`supabase/imports/`, `*.xlsx` and `*.csv` are git-ignored — they contain contact details and this repo is public.

## 3. Deploy on Render (free)

1. Render → **New → Blueprint** → connect this GitHub repo (it reads `render.yaml`).
2. Enter `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` when asked.
3. Deploy. Every push to `main` redeploys.

Without those two variables the site runs in **demo mode** (data stays in the browser), which is handy for trying it out.

## Local development

```bash
npm install
cp .env.example .env.local   # fill in your values (optional — demo mode without them)
npm run dev
```

## Data model

| table | purpose |
|---|---|
| `event_tables` | id (`P1`…`P14`, `15`…`46`, `L1`, `L2`), capacity, premium flag, notes |
| `guests` | name, Chinese name, affiliation, title, email, phone, category, pending, VIP cocktail, members meeting, `table_id`, `seat` |
| `import_batches` / `import_rows` | staged imports waiting for review |
