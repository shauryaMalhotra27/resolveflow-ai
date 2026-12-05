# ResolveFlow AI — Requirements Specification

**Project Folder:** `D:\freelancer projects\03-ai-customer-helpdesk`  
**Standard:** Functional, Role-Based, AI Governance & Non-Functional Requirements

---

## 1. User Roles & Permissions Matrix (RBAC)

ResolveFlow AI enforces multi-tenant isolation (`organizationId` scoped on every query) and four distinct roles:

| Capability / Resource | `ADMIN` | `SUPERVISOR` | `AGENT` | `END_USER` |
|---|---|---|---|---|
| Manage Organization Settings & Widget Keys | Allow | Deny | Deny | Deny |
| Manage Team Users & Roles | Allow | Read Only | Deny | Deny |
| Configure SLA Policies & Escalation Rules | Allow | Allow | Read Only | Deny |
| Create / Edit / Publish KB Articles | Allow | Allow | Draft Only | Read Published |
| View All Organization Tickets | Allow | Allow | Allow (Queue) | Own Tickets Only |
| Assign / Reassign / Escalate Tickets | Allow | Allow | Self / Escalate | Deny |
| Send Public Replies & Internal Notes | Allow | Allow | Allow (Public + Note) | Public Reply Only |
| Approve / Edit / Reject AI Reply Drafts | Allow | Allow | Allow (Standard) / Supervisor for Escalated | Deny |
| View AI Token Usage, Cost & Prompt Versions | Allow | Allow | Read Draft Confidence | Deny |
| View Analytics & Export Reports | Allow | Allow | Personal Metrics | Deny |
| Submit CSAT Rating (1–5 + Comment) | Deny | Deny | Deny | Own Resolved Ticket |

---

## 2. Functional Requirements

### 2.1 Authentication & Multi-Tenancy
- **FR-01 — Registration & Workspace Provisioning:** Support creating an organization + initial `ADMIN` account (`POST /api/v1/auth/register`), automatically provisioning default SLA policies (`LOW`, `MEDIUM`, `HIGH`, `URGENT`) and starter KB categories.
- **FR-02 — JWT Authentication & Refresh Rotation:** Issue short-lived access JWTs (15 min) + HTTP-only refresh tokens (7 days) stored hashed (`SHA-256`) in `RefreshToken` table with rotation and explicit logout revocation.
- **FR-03 — Widget Session Token:** Issue scoped HMAC-signed `widgetSessionToken` for anonymous/authenticated end-users interacting through the embeddable website widget without requiring full dashboard login.

### 2.2 Omnichannel Ticket Creation & Management
- **FR-04 — Multi-Channel Ticket Intake:** Create tickets via:
  - Authenticated Agent Dashboard (`POST /api/v1/tickets`)
  - Customer Support Portal (`POST /api/v1/portal/tickets`)
  - Real-time Embedded Widget (`POST /api/v1/widget/tickets` + Socket.IO stream)
  - Inbound Email Webhook (`POST /api/v1/webhooks/email/inbound`)
- **FR-05 — Sequential Human-Readable Ticket Numbers:** Generate per-organization sequential keys (`RF-1001`, `RF-1002`, ...) alongside UUID primary keys.
- **FR-06 — Ticket State Machine:** Enforce valid transitions across `OPEN`, `AI_TRIAGED`, `IN_PROGRESS`, `WAITING_CUSTOMER`, `ESCALATED`, `RESOLVED`, and `CLOSED`. Reopening a `RESOLVED` ticket via customer reply transitions it back to `IN_PROGRESS` and records `reopenedAt`.
- **FR-07 — Assignment & Queues:** Support manual assignment, "Claim Next Unassigned", and automatic round-robin/load-aware assignment among online agents (`isOnline = true` and active ticket count < `maxConcurrentTickets`).
- **FR-08 — Attachments:** Upload files (PNG, JPG, PDF, TXT, LOG, CSV up to 10 MB) linked to tickets or messages via `StorageAdapter` (S3 presigned or safe local disk storage).

### 2.3 Real-Time Messaging & Collaboration (Socket.IO)
- **FR-09 — Live Bidirectional Chat:** Stream customer and agent messages instantly to subscribed rooms (`ticket:{ticketId}`, `org:{organizationId}:agents`) with optimistic UI delivery states.
- **FR-10 — Presence & Typing Indicators:** Broadcast agent online/away presence and live `typing:start` / `typing:stop` indicators with automatic 4-second debounce timeout.
- **FR-11 — Internal Agent Notes:** Allow agents to post `isInternalNote = true` messages visible only to authenticated workspace staff—never emitted to customer Socket.IO rooms or customer email notifications.

### 2.4 AI Triage, Drafting, Grounding & Escalation
- **FR-12 — Automatic Ticket Triage:** Every new ticket (or customer follow-up when untriaged) triggers an async job calling `AiService.triageTicket()` returning strict Zod-validated JSON:
  - `category`: `BILLING | TECHNICAL | ACCOUNT | BUG_REPORT | FEATURE_REQUEST | SECURITY | GENERAL`
  - `priority`: `LOW | MEDIUM | HIGH | URGENT`
  - `sentiment`: `POSITIVE | NEUTRAL | FRUSTRATED | ANGRY`
  - `confidence`: float `0.0 - 1.0`
  - `shouldEscalate`: boolean + `escalationReason` string
  - `summary`: 1–2 sentence executive summary for the agent
- **FR-13 — KB-Grounded Reply Drafting:** `AiService.generateReplyDraft()` retrieves top 3–5 matching `PUBLISHED` KB articles (full-text / keyword + title relevance ranking), injects them with `[KB:<id>]` delimiters into the prompt, and returns:
  - `draftReply`: customer-ready Markdown response
  - `citedArticleIds`: array of KB article IDs referenced
  - `confidence`: float `0.0 - 1.0`
  - `requiresHumanApproval`: boolean
- **FR-14 — Hallucination Prevention & Citation Verification:** Before persisting a draft, the backend validates that every ID in `citedArticleIds` exists in `KbArticle` with `status = 'PUBLISHED'` for that `organizationId`. Any fabricated ID is stripped, `hallucinationFlag` is recorded in `AiInteractionLog`, and `requiresHumanApproval` is forced `true`.
- **FR-15 — Human Escalation Rules:** Automatically set ticket status to `ESCALATED` and notify supervisors when ANY of these conditions hold:
  1. `aiConfidence < org.aiConfidenceThreshold` (default `0.72`)
  2. `sentiment === 'ANGRY'` or `priority === 'URGENT'`
  3. `category === 'SECURITY'` or refund/legal keywords detected
  4. Customer clicks **"Talk to a human agent"** in the chat widget
- **FR-16 — Draft Approval Lifecycle:** Agents inspect AI drafts (`senderType = 'AI_DRAFT'`, `aiDraftStatus = 'PENDING_REVIEW'`) and explicitly choose **Approve & Send** (`APPROVED`), **Edit & Send** (`EDITED_AND_SENT`), or **Discard** (`REJECTED`). Auto-sending without human review is disabled by default and strictly disallowed whenever `requiresHumanApproval = true`.

### 2.5 Knowledge Base (KB)
- **FR-17 — KB Management:** Create, edit, categorize, preview, publish, and archive Markdown articles (`KbArticle` + `KbCategory`).
- **FR-18 — Public Help Center & Search:** Expose published articles via `GET /api/v1/portal/:orgSlug/kb` with instant search and helpfulness voting (`helpfulCount`).

### 2.6 SLA Tracking, CSAT & Analytics
- **FR-19 — SLA Policy Evaluation:** Upon ticket creation, match `SlaPolicy` by `priority` (falling back to default policy) and compute `firstResponseDueAt` and `resolutionDueAt`.
- **FR-20 — SLA Breach Detection:** Background scheduler checks active tickets every 30 seconds (configurable). When `now > firstResponseDueAt` (and `firstRespondedAt IS NULL`) or `now > resolutionDueAt` (and `resolvedAt IS NULL`), mark breach flag, insert `SlaBreachEvent`, and emit Socket.IO `sla:breached` alert.
- **FR-21 — CSAT Survey Collection:** Trigger CSAT request upon ticket resolution; capture 1–5 star score and optional feedback comment (`CsatRating`), enforcing one rating per ticket.
- **FR-22 — Analytics Dashboard:** Aggregate KPIs over selectable date windows (`7d`, `30d`, `90d`):
  - Ticket volume by channel, category, and status
  - Average First Response Time (FRT) & Resolution Time
  - SLA compliance percentage
  - CSAT average & distribution
  - AI telemetry: triage accuracy proxy (draft approval vs edit/reject rate), total tokens, estimated USD cost, and escalation rate.

---

## 3. Core End-to-End Workflows

1. **Ticket Intake -> AI Triage -> Agent Resolution:**
   Customer submits query (Widget/Portal/Email) -> Ticket persisted (`OPEN`) -> Socket.IO notifies agents -> Async queue runs AI Triage (`AI_TRIAGED` or `ESCALATED`) + KB Draft (`AI_DRAFT` pending review) -> Agent opens thread, edits/approves draft -> Public reply saved, `firstRespondedAt` stamped, Socket.IO pushes to widget + Resend emails customer -> Customer confirms fix -> Ticket marked `RESOLVED` -> CSAT survey issued.
2. **Inbound Email Reply Threading:**
   Email webhook receives payload -> Extract `[RF-XXXX]` or `In-Reply-To` -> Verify sender belongs to org customer (or auto-create `Customer`) -> Append `TicketMessage` -> Emit `message:new` to live dashboard -> If ticket was `WAITING_CUSTOMER` or `RESOLVED`, transition to `IN_PROGRESS`.
3. **Human Escalation Handoff:**
   Customer in widget clicks "Escalate to Human" OR AI detects `ANGRY` + `confidence < 0.72` -> Ticket moves to `ESCALATED`, assigned to online `SUPERVISOR` -> Priority badge pulses red in Inbox -> Supervisor joins live Socket.IO chat room.

---

## 4. Non-Functional Requirements

| Category | Target / Standard | Implementation Mechanism |
|---|---|---|
| **Performance** | API p95 `< 200ms` (non-AI endpoints); Socket.IO message broadcast `< 100ms` | Indexed Prisma queries, connection pooling, lean JSON DTOs, Redis pub/sub adapter in prod |
| **Security (OWASP)** | Zero XSS, SQLi, IDOR, or leaked API secrets | Prisma parameterized queries, Zod strict schemas, `organizationId` tenant guard on every query, `bcryptjs` hashing, Helmet headers, MIME & size checks on uploads, rate limiting (`@nestjs/throttler`) |
| **AI Governance** | 100% structured JSON outputs; tracked token cost; prompt version traceability | `@google/genai` `responseSchema` + Zod re-validation, `PromptRegistry` version IDs, `AiInteractionLog` ledger, sandbox fallback when `GEMINI_API_KEY` is omitted |
| **Reliability & Fallback** | Zero external daemon failures block local dev/testing | `@electric-sql/pglite` embedded PostgreSQL locally, `InProcessQueueAdapter` when `REDIS_URL` omitted, `SandboxEmailAdapter`, `LocalDiskStorageAdapter` |
| **Accessibility** | WCAG 2.1 Level AA compliance | Semantic landmarks, keyboard inbox navigation (`j`/`k`, `Cmd+Enter`), focus rings, contrast >= 4.5:1, `aria-live="polite"` for live chat |
| **Observability** | Correlated structured logs across HTTP, WS, and Jobs | `nestjs-pino` JSON logs with `requestId`, `organizationId`, `ticketId`, and `aiTaskId` |
