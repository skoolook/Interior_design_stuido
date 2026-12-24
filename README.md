# Fitwise

The AI back office for interior design and fit-out studios in the UAE: from first lead to a client-approved quotation, and later procurement and delivery.

Product plan: [Phase 1A build plan](https://claude.ai/artifact/CT2ndcABkz7ERgSWUHoxv3).

## Status

**Week 2–3 (done):** leads with a board and list view, transparent lead scoring with "cash cow" flags, round-robin assignment, speed-to-lead alerts, activity log with click-to-call and WhatsApp, won/lost capture with competitor and price, a partner portal for referrers with commission tracking, and sales numbers on the dashboard.

**Week 1 (done):** sign-up for studios and freelance project managers, sign-in, studios with branding and commercial defaults, team invitations with eight roles, studio switching for people in several studios, and a platform admin page.

## Stack

Next.js (App Router, server actions), TypeScript, Tailwind CSS, PostgreSQL with Drizzle ORM, encrypted cookie sessions (iron-session). Hosted on Railway.

## Running locally

1. Start a Postgres database and create a `fitwise` database.
2. Copy `.env.example` to `.env.local` and fill in the values.
3. Install and migrate:

```bash
npm install
```

```bash
npm run db:migrate
```

4. Start the app at http://localhost:3000:

```bash
npm run dev
```

## Database changes

Edit `src/db/schema.ts`, then generate a migration and apply it:

```bash
npm run db:generate
```

```bash
npm run db:migrate
```

On Railway, the `web` service runs `npm run db:migrate` as its pre-deploy command, so migrations apply before each deploy. Build, start, pre-deploy and healthcheck settings live on the service in Railway, not in a file in this repo.

## Environment variables

| Name | Purpose |
| --- | --- |
| `DATABASE_URL` | Postgres connection string |
| `SESSION_PASSWORD` | 32+ random characters used to encrypt the session cookie |
| `PLATFORM_ADMIN_EMAILS` | Comma-separated emails that get the platform admin page |
