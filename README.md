# CGCC Chicago Gala — Table Assignment

Seating tool for the **CGCC Chicago Annual Gala** (Crystal Ballroom, Dec 8 2026).

- **Floor plan** (landscape, stage at the top) with every table and live "seats left": **P1–P14** premium rounds, **15–46** rounds (12 seats), **L1/L2** head tables (22 seats each).
- **Guest panel** grouped by affiliation: drag a person, a whole company, or several ticked people onto a table. Click a table to see who sits there, remove people, change its seat count or add a note.
- **Move whole tables**: drag a table on the floor plan onto another table (or use *Drag whole table* in its panel). An empty target takes everyone with the same seat numbers; an occupied one asks whether to **swap** the two tables or **merge** into the open seats. In a table's panel you can also tick guests (or *Select all*) and drag them, or use *Move to table…*.
- **VIPs** (anyone with *VIP cocktail* = Y) get a gold ★ next to their name everywhere; the guest list has a *VIPs* filter and each table shows its VIP count.
- **Whose guest list**: each guest can carry a list owner shown as a coloured tag (**Jie** red, **Ray** blue, others grey). Set it for a whole file in *Import list* (“Whose guest list is this?”) or per guest in the form; filter by it in the guest list; exported as *Guest List* in Excel. Importing someone else's list never marks the other lists' guests as "not in file", keeps their existing details by default, and flags look-alikes (e.g. *Xin He* vs *Xin Adam He*) so you can link them instead of adding a duplicate.
- **Not attending dinner**: guests who come to the event but not the gala dinner stay on the guest list without a table (sheet *Gala Dinner* = No, *Members Meeting only*, or untick *Attending gala dinner* in the form). They have their own *No dinner* filter and card, aren't counted as unseated, are left out when a company is dragged to a table, and are listed separately in Excel.
- **Head-table files**: *Import list* can mark everyone in a file VIP and seat them in file order at the long tables (L1, L2).
- **Merged cells**: a company/table label merged down a block of rows in Excel applies to every row in the block.
- **Original company**: a sheet entry like `BDO - Taft Law` is stored as affiliation *BDO* (the host they sit with) and original company *Taft Law*; shown as "BDO (Taft Law)", searchable, editable, and exported to Excel.
- **Download Excel** (top bar, Table list page, and for any saved version in History): one workbook with *By Table* (every seat of every table — 12 per round, 20 per long table — with open seats marked OPEN, then unseated guests), *Guests A-Z* (for check-in) and *Table Summary* (capacity, seated, open, companies). Values are written exactly as stored.
- **Table list** page: card per table, search, CSV export, print.
- **Add / edit guests** from anywhere, with a **duplicate check**: a similar name (ignoring case, spacing, swapped first/last, small typos), the same email or Chinese name, weighted by company, is flagged before saving and needs a second click to add anyway. Adding a named person for a company that still has unnamed *TBD* seats offers to fill one of those seats instead.
- **Imports with review**: load the Google Sheet export or any `.xlsx`/`.csv`. Nothing is overwritten automatically — a pop-up lists new guests, changed details and seat conflicts, and you choose *keep app* or *use file* per field.
- Several people can assign at once; changes appear live for everyone.
- **Version history**: the whole seating is saved automatically before every import (and before any restore); *History* lets you compare, download as CSV, or restore any version. You can also save a named version by hand, e.g. before sending the list to the venue.
- **Sign-in wall**: email + password, forgot-password and invite links; only emails on the team allow-list can see or change anything.

Stack: React + Vite → **Render static site (free)**, data + login + live sync on **Supabase (free tier)**.

---

## 1. Supabase (≈5 min)

1. Create a project at [supabase.com](https://supabase.com) (free plan).
2. **SQL Editor → New query** → paste [`supabase/schema.sql`](supabase/schema.sql) → **Run** (re-run it after pulling updates; it's safe to run again). This creates the tables (P1–P14, 15–46, L1, L2), security rules (signed-in users only) and live updates.
3. **Authentication → Sign In / Providers**: turn **off** "Allow new users to sign up".
4. **Team allow-list** — only emails listed here get past the sign-in wall (enforced by the database, so an account alone isn't enough). In the SQL Editor:
   ```sql
   insert into public.team_members (email, name) values
     ('you@example.com', 'Your Name');      -- lower-case emails
   ```
   To remove someone: `delete from public.team_members where email = '…';`
   The `name` is what the app shows in the top-right menu (people can also change it themselves via *Edit name*); without one, a name is made from the email address.
5. **Create the logins.** Pick one:
   - **No email needed (simplest):** Authentication → Users → **Add user → Create new user**, type a temporary password and tick **Auto Confirm User**. Send each person their password privately; they sign in and use **Change password** (top-right) to pick their own.
   - **Invite emails:** needs custom SMTP (see *Email* below), then **Invite user**.
6. **Authentication → URL Configuration**: set **Site URL** to your Render address (e.g. `https://cgcc-chicago-table-assignment.onrender.com`) and add it under **Redirect URLs** (plus `http://localhost:5173/**` if you test locally). Supabase's default is `http://localhost:3000`, which is why an unconfigured invite opens a "site can't be reached" page.
7. *(Only if you set up SMTP)* **Authentication → Emails**: use the templates in [`supabase/email-templates/`](supabase/email-templates/) for **Invite user** and **Reset password**. Their links aren't used up until the person clicks a button in the app, so email scanners (Outlook Safe Links, Defender) can't burn them.
8. **Project Settings → API**: copy the **Project URL** and the **anon / publishable** key.

> ⚠️ Only the anon/publishable key goes in the app. Never use the `service_role`/secret key in `VITE_…` variables or commit any `.env` file — copy `.env.example` to `.env.local` instead.

## 2. First data load

Either

- **In the app**: *Import list* → choose the RSVP `.xlsx` (or Google Sheets → File → Download → .xlsx/.csv) → *Review differences* → *Apply selected*; or
- **SQL**: `npm run import-sql -- "path/to/RSVP.xlsx" --direct` writes `supabase/imports/initial-load-*.sql`; paste it into the SQL Editor (only works while the guest list is empty).

Later updates: `npm run import-sql -- "new-file.xlsx" [--owner Ray] [--vip] [--head --assign L1,L2]` (without `--direct`) stages the file; the next time anyone opens the app a banner says *Import waiting for review*. `--head` tags everyone in the file “Head table” (the VIP list for the long tables).

How the sheet is read: the **Table** column uses `table-seat` codes (`5-7`, `P-24-3`). Excel/Sheets turns `1-1 … 12-31` into dates, so those are read back as month = table, day = seat. Tables 1–14 become **P1–P14**. Company names like `Angel Yeast 3` / `CGTN2` are grouped as `Angel Yeast` / `CGTN`. Rows with no name are kept as **TBD** placeholder seats.

`supabase/imports/`, `*.xlsx` and `*.csv` are git-ignored — they contain contact details and this repo is public.

## 3. Deploy on Render (free)

1. Render → **New → Blueprint** → connect this GitHub repo (it reads `render.yaml`).
2. Enter `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` when asked.
3. Deploy. Every push to `main` redeploys.

Without those two variables the deployed site stays **locked** (it shows a "not connected" notice instead of the app). To publish a throw-away demo that keeps data only in the visitor's browser, set `VITE_DEMO_MODE=true` instead.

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
| `import_batches` / `import_rows` | staged imports waiting for review (row copies are deleted once applied or discarded) |
| `seating_versions` | full snapshots of guests + tables for History / restore |

## Email (optional)

Supabase's built-in mailer is for testing only: it sends just a few emails per hour, only to members of your Supabase organization, and doesn't allow custom templates. For invite and "Forgot password?" emails to reach volunteers, add a sender under **Authentication → Emails → SMTP Settings**, for example:

| Provider | Host / port | Notes |
|---|---|---|
| Brevo (free, 300/day) | `smtp-relay.brevo.com` / `587` | Verify one sender address; username = Brevo login, password = an SMTP key |
| Gmail / Google Workspace | `smtp.gmail.com` / `465` | Needs 2-step verification + an **app password** |
| Resend (free, 100/day) | `smtp.resend.com` / `465` | Needs DNS records on a domain you control |

Use a CGCC Chicago mailbox as the sender. The SMTP password goes **only** into the Supabase dashboard — never into this repo, a `.env` file, or chat.

## Troubleshooting sign-in

| Symptom | Fix |
|---|---|
| Invite opens `localhost:3000` / "site can't be reached" | Set **Site URL** (step 6), then resend the invite. |
| `error_code=otp_expired` / "Email link is invalid or has expired" | The link was already used (often by an email scanner, or a first click that went to localhost) or is older than the expiry. Use the step-7 templates, then **resend** the invite (Users → ⋯ → Send invitation / magic link) or use *Forgot password?*. |
| Invite email never arrives | Built-in mailer only emails your Supabase org members — set up SMTP, or create the user with a password instead. |
| Signed in but "Access pending" | Add the email (lower-case) to `public.team_members`. |
