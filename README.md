# Client Tracker

A private web app for running personal-training clients: packages and sessions from Setmore, onboarding,
programme templates, session logging, lift progress and personal bests.

- **Front end:** React + Vite (this folder), hosted on Vercel
- **Database and logins:** Supabase project "Client Tracker" (London region)
- **Bookings:** read from Setmore every 10 minutes (Supabase Edge Function `setmore-sync`). The app never writes to Setmore.

## Screens

| Screen | What it does |
|---|---|
| Client Home | Every client with status, current phase, sessions left, last and next session |
| Session Tracker | Type each client's package size and start date; completed, left, booked ahead and when the package runs out come from Setmore |
| Client Onboarding | New Setmore clients and their next actions (contact details, PAR-Q, goal, package, programme) |
| Programme Builder | Multi-phase templates; assign to a client with starting weights, later phases follow on |
| Client dashboard | Package, phase progress, 1RM chart, main lifts, log a session, programme plan with this week highlighted, goals, PBs, history |

## Run it on your computer

```bash
npm install
npm run dev
```

The Supabase address and publishable key are in `.env`. The publishable key is safe to ship in the browser:
every table is protected so only emails in the `trainers` table can read or change anything.

## Deploy on Vercel

1. Push this folder to a GitHub repository.
2. In Vercel: **Add New › Project**, import the repository. Framework preset: **Vite**.
3. Add two environment variables (copy from `.env`): `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.
4. Deploy. Every push to the main branch redeploys automatically.
5. In Supabase: **Authentication › URL Configuration** → set **Site URL** to your Vercel address, so confirmation emails link back to the app.

## Who can log in

Only emails listed in the `trainers` table. To add one, run in the Supabase SQL editor:

```sql
insert into public.trainers (email) values ('you@example.com');
```

After your own login works, turn off new sign-ups: **Authentication › Sign In / Providers › Allow new users to sign up** → off.
