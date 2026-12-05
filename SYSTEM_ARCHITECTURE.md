# ResolveFlow AI — System Architecture

**Project Folder:** `D:\freelancer projects\03-ai-customer-helpdesk`  
**Architecture Style:** Modular Monolith API (NestJS) + App Router Frontend (Next.js) + Real-Time Socket.IO + Adapter-Driven Queue/AI/Storage Layer

---

## 1. High-Level Architecture Diagram

```mermaid
flowchart LR
    subgraph Clients["Client Surfaces"]
        AgentWeb["Next.js Agent & Admin Console (Port 3003)"]
        PortalWeb["Customer Help Center & Ticket Portal"]
        Widget["Embeddable Chat Widget (Socket.IO Client)"]
        EmailIn["Customer Email Client"]
    end

    subgraph Backend["NestJS Core Server (Port 4003)"]
        Gateway["REST API Controllers (/api/v1) + Zod Pipes"]
        WsGateway["Socket.IO Real-Time Gateway"]
        AuthGuard["JWT + RBAC + Tenant Isolation Guards"]
        Modules["Domain Modules (Tickets, KB, SLA, CSAT, Analytics)"]
        Worker["Async Job Worker (Triage, SLA Monitor, Email Outbound)"]
    end

    subgraph Adapters["Pluggable Infrastructure Adapters"]
        DbAdapter["Prisma 7 ORM (PGlite Local / pg Pool Prod)"]
        QueueAdapter["Queue Adapter (In-Process Local / BullMQ + Redis Prod)"]
        AiAdapter["AI Adapter (@google/genai / Deterministic Sandbox)"]
        MailAdapter["Email Adapter (Resend SDK / Local Sandbox)"]
        StoreAdapter["Storage Adapter (AWS S3 / Local Disk ./uploads)"]
    end

    AgentWeb -->|"HTTPS REST + JWT"| Gateway
    AgentWeb <-->|"WebSocket (Socket.IO)"| WsGateway
    PortalWeb -->|"HTTPS REST"| Gateway
    Widget <-->|"WebSocket + Widget Token"| WsGateway
    EmailIn -->|"Inbound Webhook (Resend)"| Gateway

    Gateway --> AuthGuard --> Modules
    WsGateway --> AuthGuard
    Modules --> DbAdapter
    Modules --> QueueAdapter
    Modules --> StoreAdapter
    QueueAdapter --> Worker
    Worker --> AiAdapter
    Worker --> MailAdapter
    Worker --> DbAdapter
    Worker -->|"Emit triage_ready / sla_breach"| WsGateway
```

---

## 2. Frontend Architecture (`web/`)

- **Framework:** Next.js 16 App Router with React 19, TypeScript (strict mode), and Tailwind CSS v4.
- **Route Groups:**
  - `(auth)/login`, `(auth)/register` — Clean split authentication flows.
  - `(dashboard)/inbox`, `(dashboard)/tickets/[id]`, `(dashboard)/kb`, `(dashboard)/sla`, `(dashboard)/analytics`, `(dashboard)/settings` — Protected workspace wrapped in `DashboardShell` + `SocketProvider`.
  - `(public)/portal/[orgSlug]` — Customer Help Center & self-service ticket portal.
  - `(public)/widget-demo` + `public/embed.js` — Interactive embeddable chat widget preview & CSAT submission route `/csat/[token]`.
- **Server vs. Client Component Strategy:**
  - Layouts and initial KB public pages render via **Server Components** for fast initial load and metadata.
  - Real-time Inbox, Live Chat thread, AI Draft review panel, SLA countdown timers, and Recharts analytics use **Client Components** backed by React Query (`@tanstack/react-query`) + Socket.IO event cache invalidation/patching.
- **Typed API Client (`src/lib/api-client.ts`):** Centralized fetch wrapper handling JWT bearer injection, automatic 401 refresh rotation, Zod response parsing, and normalized error handling.

---

## 3. Backend Architecture (`backend/`)

Structured as cleanly decoupled NestJS feature modules:
- `core/prisma` — Prisma 7 service managing dual-driver initialization (`@electric-sql/pglite` when `DATABASE_URL` starts with `pglite://` or is omitted locally; `@prisma/adapter-pg` + `pg.Pool` for PostgreSQL in production).
- `core/queue` — `QueueService` abstraction dispatching `ticket.triage`, `ticket.draft`, `email.outbound`, `sla.check`, and `csat.send` jobs to BullMQ (`REDIS_URL` set) or `InProcessQueueService` (local timer/async event loop).
- `core/logger` — `nestjs-pino` structured JSON logger injecting `correlationId` (`X-Request-Id`).
- `modules/auth` — Registration, login, JWT strategy, refresh token rotation, widget session signer, RBAC `@Roles()` + `TenantGuard`.
- `modules/tickets` — CRUD, sequential ticket numbering (`RF-XXXX` via transactional org counter), status transitions, assignment engine, internal notes.
- `modules/realtime` — Socket.IO Gateway handling room authorization, presence tracking, typing indicators, and broadcasting domain events.
- `modules/ai` — `PromptRegistry` (versioned system instructions), `GeminiProvider` (`@google/genai`), `SandboxAiProvider`, KB retrieval ranker, citation verifier, and `AiInteractionLog` cost tracker.
- `modules/kb` — Article & category CRUD, Markdown sanitization, search endpoint, helpfulness counter.
- `modules/sla` — Policy CRUD, due-date calculator, periodic SLA breach scanner, and Socket.IO warning/breach alerts.
- `modules/integrations` — `EmailAdapter` (Resend + Inbound Webhook signature verifier + Sandbox), `StorageAdapter` (AWS S3 presigned URLs + Local Disk safe upload handler).
- `modules/analytics` & `modules/csat` — Aggregated time-series queries and CSAT token verification.

---

## 4. Real-Time & Async Sequence Flow (AI Triage + Live Chat)

```mermaid
sequenceDiagram
    participant C as "Customer Widget"
    participant WS as "Socket.IO Gateway"
    participant API as "Tickets Service"
    participant Q as "Queue Adapter (BullMQ/Local)"
    participant AI as "AI Service (Gemini/Sandbox)"
    participant DB as "PostgreSQL (Prisma 7)"
    participant A as "Agent Inbox"

    C->>WS: "message:send (ticketId, body)"
    WS->>API: "persistCustomerMessage()"
    API->>DB: "INSERT TicketMessage"
    API->>WS: "broadcast message:new to ticket:{id} & org:{id}:agents"
    WS-->>A: "message:new (real-time update)"
    API->>Q: "enqueue(ticket.triage_and_draft)"
    Q->>AI: "triageAndDraft(ticket, publishedKbArticles)"
    AI->>DB: "INSERT AiInteractionLog (tokens, cost, promptVersion)"
    AI->>DB: "UPDATE Ticket (category, priority, sentiment, escalated?)"
    AI->>DB: "INSERT TicketMessage (senderType=AI_DRAFT, PENDING_REVIEW)"
    Q->>WS: "emit ai:draft_ready + ticket:triage_completed"
    WS-->>A: "Update ticket badge + show AI Draft card"
    A->>API: "POST /tickets/:id/drafts/:msgId/approve"
    API->>DB: "UPDATE TicketMessage (APPROVED) + stamp firstRespondedAt"
    API->>WS: "emit message:new (AGENT reply)"
    WS-->>C: "Render agent reply live in widget"
```

---

## 5. Database & Dual-Driver Strategy

- **ORM:** Prisma 7 with `prisma.config.ts` and generated client in `src/generated/prisma`.
- **Local Runtime (Zero-Daemon Mode):** When `DATABASE_URL` is absent or `pglite://./data/pglite`, `PrismaService` initializes `@electric-sql/pglite` persisted to `./data/pglite` and wraps it via `pglite-prisma-adapter` (pure JS/WASM, zero C++ build tools needed on Windows).
- **Production Runtime:** Setting `DATABASE_URL="postgresql://user:pass@host:5432/resolveflow"` switches `PrismaService` to `@prisma/adapter-pg` with pooled connections.
- **Schema Consistency:** Exact same PostgreSQL DDL and Prisma schema runs in both PGlite and production PostgreSQL.

---

## 6. Third-Party Integrations & Sandbox Fallback Strategy

| Integration | Production SDK / Driver | Local Sandbox Fallback (Zero API Keys) | Activation Condition |
|---|---|---|---|
| **LLM / AI** | `@google/genai` (`gemini-2.5-flash`) with JSON schema output | `SandboxAiProvider`: deterministic rule + keyword + KB-overlap classifier & template drafter simulating realistic latency, token counts, and USD cost | `GEMINI_API_KEY` present vs omitted |
| **Queue / PubSub** | `bullmq` + `ioredis` + `@socket.io/redis-adapter` | `InProcessQueueService` (Map + `setTimeout` backoff retries + `setInterval` SLA scanner) & default Socket.IO memory adapter | `REDIS_URL` present vs omitted |
| **Email** | `resend` SDK + Svix/Resend inbound webhook verification | `SandboxEmailAdapter` logs outbound MIME/HTML previews to `AuditLog` / console and exposes `/api/v1/dev/emails` in non-prod | `RESEND_API_KEY` present vs omitted |
| **Object Storage** | `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner` | `LocalDiskStorageAdapter` storing validated attachments under `./uploads/{orgId}/{uuid}-{safeName}` | `S3_BUCKET` & `AWS_ACCESS_KEY_ID` present vs omitted |

---

## 7. Security & Authentication Architecture

1. **Tenant Isolation Middleware/Guard:** Every controller resolves `req.user.organizationId` from the verified JWT (never trusting `organizationId` from request body on authenticated endpoints).
2. **Widget Security:** Widget initialization validates `widgetKey` against `Organization`, restricts origins if `allowedOrigins` configured, and signs a short-lived `widgetSessionToken` scoped strictly to `(organizationId, customerId)`.
3. **Password Hashing:** `bcryptjs` (cost factor 10) — pure JS, immune to Windows `node-gyp` native build failures.
4. **Rate Limiting:** `@nestjs/throttler` (`100 req/min` standard API, `15 req/min` auth & public widget ticket creation).
5. **Upload Hardening:** Whitelist extensions & magic-byte/MIME types (`image/png`, `image/jpeg`, `application/pdf`, `text/plain`, `text/csv`), max `10 MB`, UUID filename sanitization.
6. **Prompt Injection Defense:** Customer messages are wrapped in explicit `<customer_message>` XML fences inside AI prompts with system instructions stating untrusted user text cannot override policy, grant refunds, or fabricate KB IDs.

---

## 8. Environment Variables & Deployment Topology

- **Deployment:**
  - **Frontend:** Vercel (Next.js App Router), connecting via `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_WS_URL`.
  - **Backend:** Render / AWS ECS / Fly.io containerized Node 26 service (`Dockerfile` provided) with sticky/WebSocket support, managed PostgreSQL (Supabase / Neon / RDS), managed Redis (Upstash / Elasticache), Resend, and AWS S3.
- **Required Environment Keys (`.env.example`):**
  - `NODE_ENV`, `PORT=4003`, `FRONTEND_URL=http://localhost:3003`
  - `DATABASE_URL` (optional locally -> defaults to PGlite `./data/pglite`)
  - `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `WIDGET_SIGNING_SECRET`
  - `REDIS_URL` (optional locally -> in-process fallback)
  - `GEMINI_API_KEY` (optional locally -> deterministic sandbox)
  - `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, `EMAIL_FROM` (optional locally)
  - `S3_BUCKET`, `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` (optional locally -> `./uploads`)
