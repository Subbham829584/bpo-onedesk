# BPO OneDesk

OneDesk is the agent workspace for a BPO / customer-support team. It covers the omnichannel inbox, call logging, tickets with SLAs, Customer 360, notes, the knowledge base, the tech toolkit, QA scorecards, analytics and team administration. It runs on **Next.js 16 (App Router)** and **Supabase** (Postgres, Auth, Row Level Security, Realtime).

All data comes from your Supabase project. The app has no demo or mock data. When a table is empty, the UI shows an empty state.

---

## 1. Requirements

- Node.js 20.12 or newer
- A Supabase project

## 2. Environment

Copy `.env.example` to `.env.local` and fill it in:

| Variable | Required | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | yes | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | yes | Public anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | Server-only. Used to look up an email at login, send OTPs, invite agents and enforce rate limits |
| `GEMINI_API_KEY` | no | Turns on the AI assist buttons. Without it they stay disabled and say why |
| `GEMINI_MODEL` | no | Defaults to `gemini-flash-latest` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | no | Outbound email to customers (replies on email conversations) and invite emails. Without these, replies are saved and marked "not delivered" |
| `NEXT_PUBLIC_SITE_URL` | no | Public app URL used in links inside emails |

## 3. Database setup (one time)

In the Supabase dashboard, open **SQL Editor** and run these files in order:

1. `supabase/migrations/20261204000000_initial_schema.sql`. Skip it if the tables already exist; it is safe to re-run.
2. `supabase/migrations/20261205000000_production_hardening.sql`. Idempotent and non-destructive. It adds:
   - table grants, role-aware RLS policies and extra profile columns
   - typed assignee/author columns
   - SLA policies, ticket numbering, the audit trail and QA audits
   - private rate-limit and OTP tables
   - the reporting functions and the Realtime publication

3. `supabase/migrations/20261206000000_account_approval.sql`. Adds the self-registration and approval workflow (`approval_status`, the new-user trigger and a policy that hides pending registrations from regular agents).

4. `supabase/migrations/20261207000000_audit_log.sql`. Adds the audit log table (Team Leaders can read it; nobody can edit or delete entries through the API).

If you use the Supabase CLI instead: `supabase db push`.

Until steps 2 and 3 are applied (step 4 only adds the audit log), the app shows a **"Database setup required"** screen instead of failing silently.

`supabase/maintenance/legacy_sample_data.sql` holds the old demo rows (for example "Rahul Sharma" and "Ananya (You)"). Do not run it in production. If those rows are already in your database, `supabase/maintenance/remove_sample_data.sql` deletes exactly those rows. Review that file before running it.

## 4. How people get access

1. **You (the admin)** are created once with a script (section 5).
2. **A new person registers** on `/login` → *Create an account* with their name, work email and a password of their own. The password is stored by Supabase Auth (hashed). The account is created **pending**: Row Level Security gives it no workspace data at all, and the app shows a "Waiting for approval" screen.
3. **A Team Lead approves** the request under **Team & Access → Registration requests**, choosing the person's role (CX, Tech, Process or Team Lead), or rejects it. Pending requests show a badge in the sidebar and in the alerts bell.
4. **Approved people sign in** with email + password. Wrong password → rejected by Supabase Auth. They then see the modules their role allows. Deactivating an account blocks them immediately.

No email is needed for this flow. Optional paths that **do** need email delivery: *Forgot password* (emailed code) and *Add agent* (pre-approves an email, which the person activates with an emailed code). For these, configure custom SMTP in Supabase and put `{{ .Token }}` in the **Magic link / OTP** email template (Supabase only lets you edit templates once custom SMTP is set).

Recommended Supabase settings under **Authentication**:

- Turn off **Allow new users to sign up**. OneDesk creates accounts server-side, so it still works, and nobody can bypass the approval step through the public API.
- Set **Email OTP Expiration** to `600` seconds if you use the email-code paths.
- Set the **Site URL** to your deployed URL.

## 5. Create the first Team Lead (admin)

```bash
npm install
node scripts/bootstrap-admin.mjs you@company.com "Your Name"   # creates / promotes the Team Lead
node scripts/set-password.mjs you@company.com                  # sets the password (hidden prompt, no email)
```

Then sign in at `/login` with that email and password. If the Team Lead forgets their password and email isn't set up, run `set-password.mjs` again.

## 6. Run

```bash
npm run dev      # http://localhost:3000
npm run lint
npx tsc --noEmit
npm run build && npm start
```

## Handy features

- **CSV export** on Tickets, Calls, Customers, QA audits, the Performance team board, the Team list and the audit log. It exports exactly the rows you are looking at (after search, filters and sort). Cells that start with `=`, `+`, `-` or `@` are neutralised so spreadsheets can't run them as formulas.
- **Ticket board:** switch Tickets between *List* and *Board*. Drag a card between status columns (or use the *Move to* menu on touch devices).
- **Alerts:** the bell-with-ring button in the header turns on a sound and desktop notifications for new customer messages, SLA breaches, tickets assigned to you and (Team Leaders) new registrations. It is off until you turn it on, and the browser asks for permission.
- **Audit log** (Team & Access, Team Leaders only): registrations, approvals, rejections, role changes, activation changes, SLA edits, password changes and customer/ticket deletions, newest first, exportable.

## Architecture

```
proxy.ts                 Session refresh and route protection (Next 16 "proxy", formerly middleware)
app/page.tsx             Server entry: auth and profile checks, loads the workspace via RLS queries
app/login, set-password  Authentication screens
app/auth/signout         Clears the session (expired, inactive or manual sign-out)
app/actions/*.ts         Server Actions (zod-validated, role-checked, then RLS-enforced in Postgres)
lib/supabase/*           Server, browser and service-role clients
lib/auth/*               Session guard, rate limiting
lib/data/*               Workspace loader and row→domain mappers
components/*View.tsx     Feature screens (client), sharing state through components/workspace-context.tsx
supabase/migrations      Database schema and security
```

### Security model

- **Roles:** `cx` (CX agent), `tech` (Tech support L2), `process` (Process expert), `tl` (Team lead).
- **Defence in depth:** every write is checked three times:
  1. Server Actions validate input with zod and check the role.
  2. Postgres RLS policies enforce the same rules.
  3. Column-level grants stop agents from editing their own role or active flag.
- **Personal notes** are visible only to their author. QA scores are visible to the agent audited and to Team Leads.
- **OTP flow:**
  - 60-second resend cooldown, at most 5 verification attempts, 10-minute expiry.
  - Rate limits are per IP and per email, enforced in Postgres.
  - Resetting a password needs a recent OTP session; changing it needs the current password.
- **Registration abuse:** self-registered accounts can never choose their role or approve themselves (role and activation come only from server-set `app_metadata`; column grants block profile edits). Registration is rate-limited per IP and per email. Because email ownership isn't verified at registration, Team Leads should confirm that a request really comes from the person before approving it.
- **Sessions:** HTTP-only cookies managed by `@supabase/ssr`. Deactivated agents are banned in Supabase Auth and signed out.

### Not included / integration points

- **Telephony:** there is no SIP, Twilio or other dialer integration. Agents start a call timer, dial from their own device (`tel:` link), then log disposition and notes.
- **WhatsApp / social channels:** no inbound connectors. Messages from those channels are logged in OneDesk manually with **Log customer message**.
- **Outbound email:** only sent when SMTP is configured. Each message records whether it was delivered.
- **CSAT:** no survey integration, so no CSAT figures are shown.
