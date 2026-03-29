# Smart Reach Pilot

Smart Reach Pilot is an AI-assisted outreach platform that orchestrates marketing and sales email campaigns end-to-end. It combines AI-generated messaging, deterministic scheduling, automated follow-up delivery, live analytics, and infrastructure docs for Postfix-based sending.

## Feature Highlights

- **AI template + follow-up generation** – A guided dialog produces initial outreach emails and optional timed follow-ups using Gemini. It enforces legally required notices and stores drafts right on the campaign.
- **Custom follow-up scheduling** – Each campaign can queue an arbitrary delay or a fixed delivery timestamp. Supabase cron triggers and the `send-follow-ups` edge function pick these up automatically.
- **Contact ingestion & sender onboarding** – CSV upload, sender verification, and campaign targeting are all handled inside guided modals.
- **Conversion-first analytics** – The dashboard surfaces conversion rate, converted contact counts, failure/bounce trends, and campaign mix. Visual Insights unlocks charted timelines, outcome comparisons, and deliverability callouts powered by Recharts.
- **Light/Dark theme toggle** – A sun/moon toggle driven by `next-themes` lets every user pick the theme; preferences persist per browser.
- **Automated campaign send loop** – Rate-limited sending pulls per-user SMTP credentials from Supabase, coordinates with the local Express bridge, and logs outcomes to `email_logs` for daily quota enforcement.
- **Supabase-first backend** – Policies, RPCs, and cron functions live in Supabase. Migrations capture schema growth, and the provided DB diagram keeps collaborators aligned.

## Tech Stack

- **Frontend** – React 18 + TypeScript on Vite, Tailwind CSS with Shadcn/Radix UI primitives, TanStack Query for caching, React Router DOM, Recharts, Papa Parse, Lucide icons, Sonner + custom toast system, Supabase JS client.
- **Backend bridge** – Node 18, Express, Nodemailer, Supabase JS, ts-node-dev watcher. SMTP credentials are fetched per user from Supabase and masked with JWT envelopes.
- **Supabase platform** – Auth, Postgres, row-level security, migrations, storage, and edge functions written in Deno. Follow-ups use Resend, while AI drafting hits Google Gemini 2.5 Flash.
- **Tooling & quality** – pnpm workspaces, ESLint flat config, Tailwind plugins, Vitest unit tests, Lovable Tagger component annotations.

## Architecture at a Glance

| Layer | Responsibilities |
| --- | --- |
| **React/Vite frontend** | Campaign management UI, guided send flow, Visual Insights bottom sheet, TanStack Query data layer, Supabase auth session handling. |
| **Node/Express backend (`backend/`)** | Local email relay service that fetches sender credentials from Supabase, enforces daily quotas via `email_logs`, and forwards Nodemailer payloads to Postfix (or another SMTP server). |
| **Supabase** | Auth, Postgres database, `senders` + `email_logs` tables, edge functions (`generate-email-template`, `send-campaign`, `send-follow-ups`, `upsert-sender`), storage, and scheduled follow-up jobs. |
| **Postfix / SMTP provider** | Outbound transport of campaign mail. Provided docs describe fetching credentials, SPF/DKIM, and warm-up tips. |

The data model, including campaigns, contacts, messages, events, senders, and follow-up metadata, is summarized below.

![Database schema](./SalesPilotAI_DB_Schema.png)

## Backend & Database Flow

1. **Campaign authoring** – Frontend calls Supabase to persist campaign details, template content, and follow-up settings.
2. **Batch sending** – `startCampaignSend` (frontend) iterates contacts, POSTs to the local backend (`backend/src/server.ts`), which pulls the sender’s SMTP credentials from Supabase, respects per-minute limits, and logs message status as well as daily counts in `email_logs`.
3. **Follow-up automation** – Campaign follow-ups stamped with `follow_up_delay_minutes` or `follow_up_at` are queued. Supabase cron invokes `supabase/functions/send-follow-ups` to send pending follow-ups via Resend while maintaining Supabase status logs.
4. **AI drafting** – `generate-email-template` edge function orchestrates Gemini prompts, enforces the “Ignore if you already saw this.” notice, and writes AI outputs back to Supabase.
5. **Analytics** – Dashboard widgets query Supabase counts (campaigns, messages by status, replies). Charts derive data for timeline, outcome distribution, and campaign status, while conversion metrics emphasize downstream success.
6. **Daily quotas** – The backend checks `email_logs` before each send. Defaults limit to 10 emails per user per day and can be raised via Supabase configuration.

## Prerequisites

- **Node.js 18+** and **pnpm** (`npm i -g pnpm`).
- **Supabase CLI** for running local functions and applying migrations (`npm i -g supabase`).
- **Working SMTP/Postfix relay** (see Postfix section below) or alternate SMTP credentials.
- **Gemini API key** (for AI template generation) stored in Supabase edge function secrets.

## Environment Configuration

Copy `.env.example` files if present, or create the following manually:

**Root `.env`** (frontend)

```env
VITE_SUPABASE_URL=your_supabase_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
SUPABASE_URL=your_supabase_url
SUPABASE_ANON_KEY=your_supabase_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
```

Keys without the `VITE_` prefix stay server-side; do not commit `.env` files to source control.

**`backend/.env`** (Express + Nodemailer bridge)

```env
SUPABASE_URL=your_supabase_url
SUPABASE_ANON_KEY=your_supabase_anon_key
SMTP_HOST=mail.yourdomain.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=postfix_username
SMTP_PASS=postfix_password
SMTP_FROM=no-reply@yourdomain.com
PORT=5000
```

Additional optional variables:

- `GEMINI_API_KEY`, `CALENDLY_LINK`, and `RESEND_API_KEY` stored via `supabase secrets set` for edge functions.
- `SENDER_SECRET` for encrypting stored SMTP credentials when calling the `upsert-sender` edge function.
- `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` should also be added as Supabase secrets for edge functions.
- `DEMO_FAST=1` (secret) reduces server-side send delays during demos.
- `POSTFIX_TRANSPORT` in backend if you create custom transport selection logic.
- Override `PORT` or adjust the CORS origin in `backend/src/server.ts` if the frontend runs somewhere other than `http://localhost:8080`.

## Installing Dependencies

```bash
# clone the repository
git clone <repo_url>
cd smart-reach-pilot-main

# install frontend toolchain
pnpm install

# install backend toolchain
cd backend
pnpm install
cd ..
```

Supabase functions use Deno; the CLI will fetch dependencies on first run.

## Running the Stack

| Service | Command | Notes |
| --- | --- | --- |
| Frontend (Vite) | `pnpm dev` | SPA available at `http://localhost:8080` (configurable in `vite.config.ts`). |
| Backend (Express bridge) | `cd backend && pnpm start` | Watches TypeScript via `ts-node-dev`. Requires valid SMTP/Postfix credentials. |
| Supabase local (optional) | `supabase start` | Spins up Postgres and APIs locally. |
| Edge functions | `supabase functions serve` | Hot-reloads edge functions (e.g., `generate-email-template`). Use `--env-file` if needed. |
| Scheduled follow-ups | Configure via Supabase dashboard | Create a cron job targeting the `send-follow-ups` function (e.g., every 15 minutes). |

When running the backend and frontend simultaneously, ensure CORS values in `backend/src/server.ts` match your frontend origin (defaults to `http://localhost:8080`).

## Database Management

- Apply migrations with `supabase migration up` when using the Supabase CLI locally.
- Review policies inside `supabase/migrations/*.sql` for row-level security expectations.
- Run the latest migrations (including `220251006223130_create_email_logs_table.sql`) to provision quota tracking tables before enabling the rate limiter.
- The schema diagram (`SalesPilotAI_DB_Schema.png`) reflects the current production layout; regenerate it if you extend tables.

## Email Delivery with Postfix

- **Postfix setup** – `Postfix_MTA_Instruction.md` and `full_postfix_setup.md` document TLS certs, DNS records (SPF, DKIM, DMARC), queue monitoring, and warm-up strategy.
- **Backend integration** – `backend/src/email.ts` wires Nodemailer to authenticate against Postfix. Sender credentials are fetched on demand from Supabase, decrypted, and cached for the active send loop.
- **Switching to Exchange or another SMTP** – Update `backend/src/email.ts` to point to the Exchange hostname, supply NTLM/OAuth credentials if required, and adjust the transport options (e.g., `authMethod`, `secure`, or EWS integration). The rest of the pipeline (Supabase status logging, follow-up scheduling) stays the same.

### Using Microsoft Exchange

1. Replace SMTP host/port with your Exchange server or use Microsoft Graph’s SMTP endpoint.
2. Update Nodemailer options to match Exchange auth (NTLM, OAuth2, or basic auth depending on policy).
3. If using EWS/Graph REST instead of SMTP, swap `nodemailer.createTransport` for the relevant SDK and keep the `sendMailToBackend` contract intact so Supabase message logs are still written.

## Supabase Edge Functions

- `supabase/functions/generate-email-template` – Gemini prompt orchestration for cold outreach and follow-ups with Calendly link injection and notice enforcement.
- `supabase/functions/send-campaign` – Server-side batch sending entry point (optional when using the local bridge). Honors per-minute limits and decrypts SMTP credentials sealed with `SENDER_SECRET`.
- `supabase/functions/send-follow-ups` – Cron-invoked follow-up delivery; respects `follow_up_delay_minutes` offsets and dispatches through Resend with the legal notice appended.
- `supabase/functions/upsert-sender` – Adds or updates sender profiles in Supabase, encrypts SMTP credentials, and validates requests via JWT signatures.

Deploy functions with:

```bash
supabase functions deploy generate-email-template
supabase functions deploy send-follow-ups
supabase functions deploy send-campaign
supabase functions deploy upsert-sender
```

## Testing & Quality

- Frontend unit tests: `pnpm test` (uses Vitest).
- ESLint: `pnpm lint`.
- Manual verification: send a sample campaign, confirm message status in Supabase, and review Visual Insights to validate conversions/metrics.

## Project Structure (Reference)

```text
.
├── backend/
│   ├── src/email.ts          # Nodemailer + Postfix transport
│   └── src/server.ts         # Express API (send mail, health checks)
├── src/
│   ├── components/           # ShadCN-based UI + dialogs
│   ├── pages/Dashboard.tsx   # Campaign dashboard, Visual Insights
│   ├── integrations/supabase # Supabase client helper & generated types
│   └── main.tsx              # App entry wrapped in ThemeProvider + QueryProvider
├── supabase/
│   ├── functions/            # Deno edge functions
│   └── migrations/           # Postgres DDL and policies
├── tests/                    # Vitest suites (e.g. personalization tokens)
└── SalesPilotAI_DB_Schema.png
```

## Contribution Guidelines

We welcome issues and pull requests. Please include:

1. A summary of your change.
2. Steps to reproduce/test.
3. Updates to documentation or migrations when modifying the data model.

## License

Released under the MIT License. See `LICENSE` for details.
