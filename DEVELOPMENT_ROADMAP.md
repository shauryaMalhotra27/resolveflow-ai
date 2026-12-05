# ResolveFlow AI — Development Roadmap

**Project Folder:** `D:\freelancer projects\03-ai-customer-helpdesk`  
**Execution Model:** Phase-by-phase verified delivery tailored for local Node 26 + PGlite + Playwright environment.

---

## 1. Repository Layout Blueprint

```text
03-ai-customer-helpdesk/
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma
│   │   ├── prisma.config.ts
│   │   └── seed.ts
│   ├── src/
│   │   ├── core/ (prisma, queue, logger, config, guards)
│   │   └── modules/ (auth, organization, tickets, realtime, ai, kb, sla, csat, analytics, integrations)
│   ├── test/ (unit + supertest integration + ai-eval)
│   └── package.json
├── web/
│   ├── src/
│   │   ├── app/ ((auth), (dashboard), (public)/portal, (public)/widget-demo, csat)
│   │   ├── components/ (ui, inbox, kb, analytics, widget)
│   │   └── lib/ (api-client, socket, auth-store, schemas)
│   ├── tests/e2e/ (Playwright browser tests)
│   └── package.json
├── docker-compose.yml (Production Postgres + Redis reference)
└── README.md
```

---

## 2. Phased Implementation Plan

### Phase 1: Project Scaffolding, Prisma 7 Schema & Dual-Driver Core
- **Objective:** Establish NestJS backend, Next.js frontend, Prisma 7 database layer with `@electric-sql/pglite` local persistence and `@prisma/adapter-pg` prod support, plus comprehensive seed data.
- **Features:** Workspace config, Zod validation pipe, Pino logger, Prisma schema + seed (`Acme Cloud`, 3 agents, 4 SLA policies, 6 KB articles, 5 realistic tickets).
- **Tasks:**
  1. Initialize `backend/` (NestJS 11, Zod, `nestjs-pino`, `@prisma/client`, `@electric-sql/pglite`, `pglite-prisma-adapter`, `bcryptjs`).
  2. Initialize `web/` (Next.js 16 App Router, Tailwind CSS v4, React Query, Socket.IO client, Recharts, Lucide).
  3. Author `prisma/schema.prisma` and `PrismaService` supporting automatic PGlite bootstrap locally and `pg` pool when `DATABASE_URL` points to PostgreSQL.
  4. Write idempotent `seed.ts` script and `/api/v1/health` probe.
- **Dependencies:** None.
- **Expected Deliverables:** Running API (`:4003`) + Web (`:3003`) + seeded PGlite DB.
- **Acceptance Criteria:** `GET /api/v1/health` returns `{ status: "ok", db: "pglite", queue: "in-process" }` and seed creates verifiable records.

### Phase 2: Authentication, RBAC & Organization Management
- **Objective:** Secure multi-tenant authentication for staff and scoped session tokens for customers.
- **Features:** Register org, login, JWT access + refresh token rotation, RBAC guard, team roster CRUD, widget session issuance.
- **Tasks:**
  1. Implement `AuthModule` (`bcryptjs`, `@nestjs/jwt`, `RefreshToken` hashing & rotation).
  2. Implement `RolesGuard` + `TenantGuard` isolating every query by `req.user.organizationId`.
  3. Build `/login`, `/register`, and `/settings` (Team & Organization settings) UI pages.
- **Dependencies:** Phase 1.
- **Expected Deliverables:** Auth REST endpoints + protected dashboard shell.
- **Acceptance Criteria:** Cross-tenant access attempts return `403/404`; `AGENT` cannot modify org SLA/team settings.

### Phase 3: Ticketing Core, SLA Engine & Attachment/Email Adapters
- **Objective:** Full ticket lifecycle, sequential numbering, SLA calculation, file uploads, and Resend/inbound email adapters.
- **Features:** Ticket CRUD, filtering, internal notes, SLA policy matching, scheduled breach scanner, attachment upload/download, Resend + Sandbox email adapter.
- **Tasks:**
  1. Build `TicketsModule` with atomic `RF-XXXX` counter and status transition validation.
  2. Build `SlaModule` with policy CRUD, deadline calculator, and periodic breach detector.
  3. Implement `StorageAdapter` (`LocalDiskStorageAdapter` + `S3StorageAdapter`) and `EmailAdapter` (`ResendEmailAdapter` + `SandboxEmailAdapter` + inbound email webhook).
- **Dependencies:** Phase 2.
- **Expected Deliverables:** Working ticket API, SLA countdowns, attachment upload, inbound email parser.
- **Acceptance Criteria:** Creating an `URGENT` ticket computes 15-min FRT deadline; uploading a `.exe` returns `400`; inbound email `[RF-1001]` appends to existing thread.

### Phase 4: Real-Time Socket.IO Chat, Public Portal & Embeddable Widget
- **Objective:** Bidirectional real-time communication between customers and agents.
- **Features:** Socket.IO Gateway, presence & typing indicators, split-pane Inbox UI, Customer Help Center `/portal/[orgSlug]`, and Interactive Widget Demo `/widget-demo`.
- **Tasks:**
  1. Build `RealtimeGateway` with JWT + `widgetSessionToken` verification and isolated rooms (`ticket:{id}`, `org:{id}:agents`).
  2. Ensure internal notes are stripped from customer WS broadcasts and widget APIs.
  3. Build Agent 3-column Split-Pane Inbox (`/inbox`) with live queue updates and composer.
  4. Build floating customer chat widget + `/portal/[orgSlug]` KB help center.
- **Dependencies:** Phase 3.
- **Expected Deliverables:** Instant message sync across two browser contexts (Customer Widget <-> Agent Inbox).
- **Acceptance Criteria:** Message sent from widget appears in Agent Inbox `< 200ms` without page refresh; internal note stays invisible in widget.

### Phase 5: Knowledge Base & Gemini AI Triage / Drafting / Escalation Engine
- **Objective:** Responsible, measurable AI automation with KB grounding and human approval gates.
- **Features:** KB CRUD + Markdown preview, Async Queue (`QueueService` BullMQ + In-Process fallback), `@google/genai` + `SandboxAiProvider`, Prompt Registry, Citation Verifier, Token/Cost Logger, Escalation workflow.
- **Tasks:**
  1. Build `KbModule` and `/kb` Markdown management UI.
  2. Build `QueueModule` (`InProcessQueueAdapter` + `BullMqQueueAdapter`) dispatching `ticket.triage_and_draft`.
  3. Implement `AiService` with structured JSON schemas, `PromptVersion` tagging, KB matching + citation verification, confidence escalation rules, and `AiInteractionLog` persistence.
  4. Render `AiDraftReviewCard` in `/inbox` with Approve / Edit / Discard controls.
- **Dependencies:** Phase 4.
- **Expected Deliverables:** Automated triage badges, verified KB citations, AI cost ledger, and working human-approval workflow.
- **Acceptance Criteria:** Fabricated KB IDs are caught and flagged; low-confidence or angry billing tickets escalate automatically; token usage & cost persist in DB.

### Phase 6: CSAT, Analytics Dashboard, Verification & Portfolio Polish
- **Objective:** Close the feedback loop with CSAT, executive metrics, end-to-end tests, and production documentation.
- **Features:** CSAT rating capture, `/analytics` Recharts dashboard + AI audit table, Playwright E2E suite, AI evaluation script, README & Docker configs.
- **Tasks:**
  1. Implement `CsatModule` + `/csat/[token]` + in-widget CSAT card on `RESOLVED`.
  2. Build `AnalyticsModule` + `/analytics` dashboard charts and CSV export.
  3. Execute full Vitest/Jest backend unit + integration suite, AI evaluation test suite, and Playwright Chromium E2E tests against live PGlite servers.
  4. Capture verification screenshots and finalize `README.md` + `.env.example` + `Dockerfile`.
- **Dependencies:** Phase 5.
- **Expected Deliverables:** Verified, tested full-stack application ready for deployment and portfolio showcase.
- **Acceptance Criteria:** Zero TypeScript errors, 100% passing unit/integration/E2E suites, verified dark/light UI responsiveness across desktop & mobile.

---

## 3. Technical Risks & Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Windows local build lacks C++ compiler (`bcrypt` / `better-sqlite3` fail) | Blocks `npm install` | Standardize on pure JS `bcryptjs` and WASM `@electric-sql/pglite` |
| No local Redis or Postgres daemon running | Queue/DB startup fails | Built-in `InProcessQueueAdapter` and embedded PGlite mode by default |
| LLM hallucinates refund policy or nonexistent KB ID | Trust/compliance failure | Strict `requiresHumanApproval` on billing/security/low-confidence + DB verification of all `citedArticleIds` |
| Socket.IO room leakage across organizations | Cross-tenant data exposure | Enforce `organizationId` verification during `ticket:join` handshake and room authorization |
