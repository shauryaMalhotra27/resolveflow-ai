# ResolveFlow AI — Seed Workspace & Deployment Guide

- **Organization:** Acme Cloud SaaS (`acme-cloud`) | **Widget Key:** `wk_live_acme_98a7bc21` | **Support Email:** `support@acme-cloud.resolveflow.local`
- **Staff Accounts (Password: `DemoUser123!`):**
  - `admin@acme.resolveflow.io` (`ADMIN` — Clara Morales)
  - `supervisor@acme.resolveflow.io` (`SUPERVISOR` — Devon Brooks)
  - `agent@acme.resolveflow.io` (`AGENT` — Mia Chen)
- **Seeded Tickets:** `RF-1001` (Urgent duplicate invoice escalation with KB-104 draft), `RF-1002` (High webhook HTTP 500 timeout with KB-208 draft), `RF-1003` (Resolved Okta SAML rollover with 5-star CSAT rating).

## Production Deployment

Set `DATABASE_URL` to PostgreSQL 16, run `npx prisma migrate deploy`, configure `GEMINI_API_KEY` and `RESEND_API_KEY`, and launch `docker compose up --build`.
