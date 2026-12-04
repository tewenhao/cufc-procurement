# CUFC procurement system

A mobile web app for the Cambridge University Fencing Club armoury. Armourers request kit, an agent researches suppliers, the treasurer approves every purchase, and every change lands in a tamper-evident audit log.

Spec: [Armory procurement system: v1 spec](https://claude.ai/artifact/W2g2958H8gcGmwESUe9YQp)

## What's built

### Slice 2: requests and research

- Armourers raise requests (item, specs, quantity, budget, deadline, preferred and avoided suppliers). Members suggest items; armourers accept or decline.
- The research agent (Claude with web search and web fetch) checks starred suppliers and price lists first, then other UK and EU shops, aiming for 3 to 5 suppliers to compare (at most three options each), UK shops first, including at least one cheaper or less well-known option. It saves up to 10 options with landed GBP price, match score, reason and the text it saw on the page. New shops are added to the supplier directory as "found by the agent".
- Price lists: armourers upload a supplier's order form (.xlsx, such as UNIC's termly bulk-buy form) on the supplier page. The parser finds the SKU, product and price columns, section headings, currency and list date. The agent is given the 20 closest rows for each request and can offer them without searching; their options are labelled "Price list". Re-uploading replaces the list and reports what changed (added, removed, price changes, renamed), worked out in the database with no AI cost. When a form reuses one code for different products, each gets a readable SKU from the words that tell them apart (UF-2044-800N, UF-2044-350N), and the printed code is kept as the order code for filling in the form. Products whose SKU changes this way keep their history.
- VAT: anything from outside the UK gets at least 20% UK import VAT on goods plus shipping, checked in code after the agent replies, so totals sent for approval include it.
- Avoiding a supplier also drops that brand's products from other shops (a UNIC blade sold by Excalibur), but not the other shop's other products.
- Out-of-stock options are hidden until you tick "Show out of stock".
- The treasurer must give a reason to reject. The request shows who rejected it, when and why, and an armourer can change the choice and send it again, search again, or cancel. Approved and rejected requests stay under "Open" until they are bought or cancelled.
- After approval, an armourer buys it on the supplier's site using the delivery address and recipient shown, then records who paid, the amount and a receipt (photo or PDF up to 10 MB, uploaded straight from the browser to the private receipts bucket). The treasurer then marks it repaid, and an officer marks it received. A request stays under Open until it is repaid and received. Once repaid, the payment record can't change, and a paid request can't be cancelled.
- On the chosen option, armourers and the treasurer see the price workings, the evidence and the other options the agent found, cheapest first.
- Sign-in: Supabase's built-in email sends only 2 sign-in emails an hour for the whole app (it can't be raised without a custom email service). When that runs out, an armourer or the treasurer opens People, taps "Sign-in link" next to the person and sends the copied message on WhatsApp. It holds a one-time link and a code (entered via "I have a code" on the sign-in page), valid for an hour. Only a treasurer can create one for a treasurer, and every link is logged. The email template for a future custom email service is in supabase/templates/magic-link.html.
- Members see a short version of the agent's reasoning; armourers and the treasurer see the full note, price workings and evidence.
- The shortlist sorts by match or price and filters by region, stock and starred suppliers. Armourers pick an option and quantity and send it to the treasurer, who approves or rejects with a reason.
- Push notifications (no email): each person turns them on per device from Home. On iPhone the app must be added to the home screen first (iOS 16.4 or later). Who hears what: a member's suggestion → armourers; options ready → the requester (and armourers, for a suggestion); sent for approval → the treasurer; approved or rejected (with the reason) → the requester and the armourer who sent it; purchase recorded → the treasurer; repaid → whoever paid; received → the requester. Nobody is told about their own action. Every morning at 08:00 UTC, Vercel Cron reminds the treasurer of anything that has waited over a day, and armourers see "Waiting over a day for approval" on the request. A device that signs in to another account moves to that account. Without the VAPID keys below, the Notifications card stays hidden and nothing is sent.
- Spend (officers): spending per term, worked out from recorded purchases by the UK date they were paid, with each purchase, who paid and whether they've been repaid, plus a total still to repay. There is no budget. Terms are set on the same page; they can't overlap, and purchases outside every term show under "Not in a term". 2026–27 starts with Michaelmas (1 Sep to 31 Dec), Lent (1 Jan to 31 Mar) and Easter (1 Apr to 31 Aug), back to back so vacation purchases count. Home shows this term's total.
- Research runs after the response (`after()` with `maxDuration = 300`), so pages stay fast; the request page refreshes until results arrive and offers a retry if it stalls.

### Slice 1

- Sign-in with an emailed code (or link), for people an officer has added. Sessions persist.
- Roles: armourer, treasurer, member. Officers add people and change roles on the People page.
- Supplier directory with club-wide favourites, seeded with UNIC and STM Fencing.
- The full database for later slices: requests, listings, orders, enquiries, terms.
- Workflow rules in the database: only the treasurer can approve or reject, payment needs a receipt, only the treasurer marks reimbursements, listings never change.
- Append-only, hash-chained audit log written by triggers, with a tamper check on the Activity page.
- Installable as an app (PWA manifest and icons).

All v1 items are built.

## Stack

Next.js 16 (App Router) · Supabase (Postgres, Auth, Storage) · Tailwind CSS 4 · Vercel. The research agent will run as a separate worker using the Claude API.

## Setup

### 1. Supabase

1. Create a project at [supabase.com](https://supabase.com). Region: London (eu-west-2).
2. Apply the migrations. Either install the [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started) and run:

   ```bash
   supabase init            # first time only; creates supabase/config.toml
   supabase link --project-ref <your-project-ref>
   supabase db push
   ```

   or paste each file in `supabase/migrations/` into the SQL editor, in name order.
3. **Authentication > Sign In / Providers > Email:** keep Email enabled. Turn **off** "Allow new users to sign up" so only people added in the app can sign in.
4. **Authentication > Email Templates > Magic Link:** replace the body with `supabase/templates/magic-link.html`. This puts the sign-in code in the email, which iPhone users need when the app is installed on the home screen.
5. **Authentication > URL Configuration:** set Site URL to your deployed URL and add `http://localhost:3000/**` to Redirect URLs.
6. Supabase's built-in email sender is rate-limited (a few emails an hour). Fine for testing; add a custom SMTP sender (e.g. Resend) before the club uses it.

### Research agent

Costs are kept down in four ways:

- **Prompt caching.** Each run takes several rounds; automatic caching re-reads the earlier rounds at a tenth of the normal input price.
- **Reusing results.** A request whose item and details match a search finished in the last 7 days (ignoring case, punctuation and word order) copies those options instead of searching again. The request page says so; "Search again" always does a fresh search.
- **Limits per run.** At most 12 web searches and 8 page reads (each capped at 3,000 tokens, one per shop), with 4,000 output tokens per round. Fetched pages are re-read at every later step, so they drive most of the cost; the agent is told to rely on search snippets where they show price and stock. Price list rows and the club's supplier directory give it places to start for free. Searches are cheap, so the agent gets enough to reach 3 to 5 shops (one search per shop). Officers can open the usage line on a request to see what was searched and read.
- **A daily cap.** At most `RESEARCH_DAILY_LIMIT` fresh searches a day (default 20). Officers see each run's searches and tokens on the request page.

Create an API key in the [Claude Console](https://platform.claude.com) and set `ANTHROPIC_API_KEY` in `.env.local` and in Vercel. Set a monthly spend limit in the Console. Without the key, requests are saved but research reports that it isn't set up.

### Notifications

Push needs a VAPID key pair and a cron secret, set in Vercel (Settings > Environment Variables, Production), then redeploy:

- `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`: generate with `npx web-push generate-vapid-keys`. The private key is a secret. Changing the pair later turns everyone's notifications off until they turn them on again.
- `CRON_SECRET`: any long random string (`openssl rand -hex 32`). Vercel Cron sends it to `/api/cron/approval-reminders`; other callers are refused.

### 2. Run locally

```bash
cp .env.example .env.local   # fill in from Project Settings > API
npm install
npm run dev
```

### 3. Create the first armourer

Sign-ups are off, so add yourself once in the Supabase dashboard: **Authentication > Users > Add user > Create new user**, with your email and "Auto confirm" ticked. Then in the SQL editor:

```sql
update public.profiles
set role = 'armourer', full_name = 'En Hao Tew', delivery_name = 'En Hao Tew'
where email = 'you@example.com';
```

Sign in at `/login`, then add Sky, Ali and others from the People page.

### 4. Deploy

Import the GitHub repo into [Vercel](https://vercel.com), add `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY`, and deploy. `NEXT_PUBLIC_SITE_URL` can stay unset; the app uses Vercel's production domain. Then in Supabase **Authentication > URL Configuration**, set Site URL to the Vercel URL and add `https://<your-vercel-domain>/**` to Redirect URLs.

## Database tests

`scripts/test-db.sh` applies the migrations to a throwaway local Postgres and runs the workflow and audit checks in `supabase/tests/`. Every "blocked as expected" line is a passing check.

```bash
PGHOST=localhost PGUSER=postgres ./scripts/test-db.sh
```

## Notes

- The service-role key is only used to create accounts (`src/lib/supabase/admin.ts`). Everything else runs as the signed-in user, so row-level security applies.
- Delivery address: University of Cambridge Sports Centre, Philippa Fawcett Drive, Cambridge CB3 0AS. Recipient is the ordering armourer's delivery name.
