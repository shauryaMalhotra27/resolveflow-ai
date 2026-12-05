# ResolveFlow AI — Omnichannel Helpdesk & Real-Time Support Platform

ResolveFlow AI is a production-grade omnichannel customer support platform combining a **NestJS 11 + Socket.IO + Prisma 7 (`PGlite` / PostgreSQL)** backend with a **Next.js 16** Agent Split Inbox, Live Chat Widget, Customer Help Center, and AI Governance Console.

## Highlights

- **Real-Time Socket.IO Gateway**: Authenticates both staff agents (`Bearer` JWT) and live widget customers (`X-Widget-Session` JWT) into room-scoped channels (`org:{id}:agents`, `ticket:{id}`) for instant ticket arrival, typing indicators, presence tracking, and message streaming.
- **Automated AI Triage & KB-Cited Reply Drafting**: Classifies category, priority, and sentiment, retrieves matching `PUBLISHED` KB articles, drafts grounded responses with explicit human approval gates on refunds, security issues, and low-confidence cases (`< 0.72`), and logs structured prompt telemetry.
- **SLA Deadline & Breach Engine**: Priority-based FRT/Resolution targets (`URGENT` 15m/120m, `HIGH` 60m/480m, etc.) with proactive breach scanning and Socket.IO alerts.
- **Public Portal & Widget Surfaces**: Branded self-service Help Center (`/portal/acme-cloud`) and interactive Socket.IO Widget (`/widget-demo`) alongside CSAT rating verification.

## Quick Start

```powershell
# Terminal 1: Backend API & Socket.IO (Port 4003)
cd backend
npm.cmd run db:setup
npm.cmd run build
npm.cmd run start

# Terminal 2: Agent & Customer Web Console (Port 3003)
cd web
npm.cmd run build
npm.cmd run start
```

Demo Workspace (`acme-cloud`) credentials (`DemoUser123!`):
- Supervisor: `supervisor@acme.resolveflow.io`
- Admin: `admin@acme.resolveflow.io`
- Agent: `agent@acme.resolveflow.io`

## Screenshots

| Screen | Preview |
|---|---|
| **Agent Inbox & AI Draft Gate** — Socket.IO queue, triage telemetry & human-approved AI replies | ![Inbox AI Draft](screenshots/02-inbox-ai-draft.png) |
| **Knowledge Base Grounding Library** — Markdown KB editor & published articles | ![KB Library](screenshots/03-kb-library.png) |
| **SLA Target Matrix** — Priority-based first response & resolution deadlines | ![SLA Matrix](screenshots/04-sla-matrix.png) |
| **Helpdesk Telemetry & AI Governance** — SLA compliance & prompt audit log | ![Analytics & Governance](screenshots/05-analytics-governance.png) |
| **Customer Help Center Portal** — Public self-service search & ticket intake | ![Customer Portal](screenshots/06-customer-portal.png) |
| **Embeddable Support Chat Widget** — Live Socket.IO customer channel | ![Widget Demo](screenshots/07-widget-demo.png) |
| **Agent Workspace Sign-In** | ![Workspace Login](screenshots/01-login.png) |
