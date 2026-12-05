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
2. `supabase/migrations/20261205000000_production_hardening.sql`. This one is idempotent and non-destructive. It adds:
   - table grants, role-aware RLS policies and extra profile columns
   - typed assignee/author columns
   - SLA policies, ticket numbering, the audit trail and QA audits
   - private rate-limit and OTP tables
   - the reporting functions and the Realtime publication

If you use the Supabase CLI instead: `supabase db push`.

Until step 2 is applied, the app shows a **"Database setup required"** screen instead of failing silently.

`supabase/maintenance/legacy_sample_data.sql` holds the old demo rows (for example "Rahul Sharma" and "Ananya (You)"). Do not run it in production. If those rows are already in your database, `supabase/maintenance/remove_sample_data.sql` deletes exactly those rows. Review that file before running it.

## 4. Supabase Auth settings

Sign-in works like this:

- **First sign-in:** the agent enters a registered email, receives a one-time code, verifies it, creates a password, then lands on the dashboard.
- **Later sign-ins:** email and password.
- **Forgot password:** the agent gets a code by email, verifies it, and sets a new password.

Configure the following under **Authentication** in the dashboard:

1. **Email templates → Magic Link.** The template must include the code, e.g. `Your OneDesk verification code is {{ .Token }}`. Without `{{ .Token }}`, users get a link but no code.
2. **Providers → Email.** Set **Email OTP Expiration** to `600` seconds to match the app.
3. **SMTP Settings.** Configure a custom SMTP server. The built-in mailer sends only a few emails per hour and is not meant for production.
4. **Sign In / Providers.** Turn off **Allow new users to sign up**. As a second safeguard, self-registered accounts are created inactive with the lowest role, and only invited users can sign in.
5. **URL Configuration.** Set the Site URL to your deployed URL.

## 5. Create the first Team Lead

```bash
npm install
node scripts/bootstrap-admin.mjs you@company.com "Your Name"
```

Then open `/login`, enter that email, and follow the code + password steps. Team Leads add everyone else under **Team → Invite agent**.

## 6. Run

```bash
npm run dev      # http://localhost:3000
npm run lint
npx tsc --noEmit
npm run build && npm start
```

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
- **Sessions:** HTTP-only cookies managed by `@supabase/ssr`. Deactivated agents are banned in Supabase Auth and signed out.

### Not included / integration points

- **Telephony:** there is no SIP, Twilio or other dialer integration. Agents start a call timer, dial from their own device (`tel:` link), then log disposition and notes.
- **WhatsApp / social channels:** no inbound connectors. Messages from those channels are logged in OneDesk manually with **Log customer message**.
- **Outbound email:** only sent when SMTP is configured. Each message records whether it was delivered.
- **CSAT:** no survey integration, so no CSAT figures are shown.
