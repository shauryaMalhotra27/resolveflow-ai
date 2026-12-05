# ResolveFlow AI — API & Real-Time Specification

**Project Folder:** `D:\freelancer projects\03-ai-customer-helpdesk`  
**Base URL:** `http://localhost:4003/api/v1`  
**WebSocket URL:** `ws://localhost:4003` (Socket.IO)

---

## 1. Conventions, Auth & Error Contract

- **Authentication:** `Authorization: Bearer <accessToken>` header for dashboard/agent/admin endpoints; `X-Widget-Session: <widgetSessionToken>` for live widget routes; HMAC signature header (`svix-signature` or `x-resolveflow-signature`) for webhooks.
- **Rate Limits:** Standard routes `100 req/min`; Auth & Widget ticket creation `15 req/min` (returns HTTP `429` with `Retry-After` header).
- **Standard Pagination:** `?page=1&limit=25` returning `{ data: [...], meta: { total, page, limit, totalPages } }`.
- **Standard Error Envelope:**

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Ticket priority must be one of LOW, MEDIUM, HIGH, URGENT.",
    "details": [{ "path": ["priority"], "message": "Invalid enum value" }],
    "requestId": "req_01JDF8W9K3"
  }
}
```

---

## 2. REST Endpoints Catalog

### 2.1 Auth & Organization (`/auth`, `/organization`)
| Method | Path | Auth / Roles | Purpose |
|---|---|---|---|
| `POST` | `/auth/register` | Public | Create Organization + first `ADMIN` + default SLA policies |
| `POST` | `/auth/login` | Public | Authenticate user, issue access JWT + refresh cookie/token |
| `POST` | `/auth/refresh` | Refresh Token | Rotate refresh token and return new access JWT |
| `POST` | `/auth/logout` | Authenticated | Revoke current refresh token |
| `GET` | `/auth/me` | Authenticated | Return active user & organization summary |
| `GET` | `/organization` | `ADMIN`, `SUPERVISOR` | Get workspace settings, `widgetKey`, AI threshold |
| `PATCH` | `/organization` | `ADMIN` | Update AI confidence threshold, auto-triage toggle, allowed origins |
| `GET` | `/team` | `ADMIN`, `SUPERVISOR` | List agents, online status, active ticket counts |
| `POST` | `/team` | `ADMIN` | Invite/create team agent or supervisor |
| `PATCH` | `/team/:userId` | `ADMIN` | Update role or capacity (`maxConcurrentTickets`) |

### 2.2 Tickets, Messages & AI Drafts (`/tickets`)
| Method | Path | Auth / Roles | Purpose |
|---|---|---|---|
| `GET` | `/tickets` | `ADMIN`, `SUPERVISOR`, `AGENT` | Filter/paginate tickets (`status`, `priority`, `category`, `assigneeId`, `slaBreached`, `q`) |
| `POST` | `/tickets` | `ADMIN`, `SUPERVISOR`, `AGENT` | Create ticket manually & enqueue AI triage |
| `GET` | `/tickets/:id` | Staff (or owner) | Fetch ticket details, SLA timers, chronological messages, pending AI drafts, AI logs |
| `PATCH` | `/tickets/:id` | Staff | Update `status`, `priority`, `category`, `assigneeId`, `tags` |
| `POST` | `/tickets/:id/escalate` | Staff | Force escalate to human `SUPERVISOR` with reason |
| `POST` | `/tickets/:id/messages` | Staff | Post public agent reply (emails customer + emits WS) or internal note (`isInternalNote: true`) |
| `POST` | `/tickets/:id/ai-triage` | Staff | Re-run AI triage & KB reply drafting on demand |
| `POST` | `/tickets/:id/drafts/:messageId/approve` | Staff | Approve or edit-and-send an `AI_DRAFT` message |
| `POST` | `/tickets/:id/drafts/:messageId/reject` | Staff | Discard an `AI_DRAFT` with optional feedback |
| `POST` | `/tickets/:id/attachments` | Staff / Widget | Multipart upload (`file`, optional `messageId`) via `StorageAdapter` |
| `GET` | `/attachments/:id/download` | Authorized | Stream local file or redirect to S3 presigned URL |

#### Example: `GET /api/v1/tickets?status=ESCALATED&priority=URGENT`
**Response (`200 OK`):**
```json
{
  "data": [
    {
      "id": "b6d9f1a0-2c44-4d2e-9a91-112233445566",
      "ticketNumber": "RF-1001",
      "subject": "Double charge on Pro Annual upgrade (#INV-8821)",
      "channel": "WIDGET",
      "status": "ESCALATED",
      "priority": "URGENT",
      "category": "BILLING",
      "sentiment": "FRUSTRATED",
      "aiConfidence": 0.91,
      "requiresHumanApproval": true,
      "escalationReason": "Billing refund policy requires supervisor confirmation",
      "customer": {
        "id": "c3321100-1122-4455-8899-aabbccddeeff",
        "name": "Jordan Patel",
        "email": "jordan@northstar.io",
        "tier": "ENTERPRISE"
      },
      "assignee": null,
      "firstResponseDueAt": "2026-11-27T11:10:00.000Z",
      "slaFirstResponseBreached": false,
      "createdAt": "2026-11-27T10:55:00.000Z"
    }
  ],
  "meta": { "total": 1, "page": 1, "limit": 25, "totalPages": 1 }
}
```

#### Example: `POST /api/v1/tickets/:id/drafts/:messageId/approve`
**Request:**
```json
{
  "editedBody": "Hi Jordan,\n\nI've verified duplicate invoice #INV-8821 on your Northstar Enterprise account and initiated an immediate $588.00 refund back to your Visa ending in 4242. Per our billing policy (KB-104), funds appear within 3-5 business days.\n\nBest,\nDevon",
  "markStatus": "WAITING_CUSTOMER"
}
```
**Response (`200 OK`):**
```json
{
  "message": {
    "id": "m9988776-5544-3322-1100-ffeeddccbbaa",
    "senderType": "AGENT",
    "aiDraftStatus": "EDITED_AND_SENT",
    "citedArticleIds": ["kb-104-uuid"],
    "createdAt": "2026-11-27T10:58:12.000Z"
  },
  "ticket": {
    "id": "b6d9f1a0-2c44-4d2e-9a91-112233445566",
    "status": "WAITING_CUSTOMER",
    "firstRespondedAt": "2026-11-27T10:58:12.000Z"
  }
}
```

### 2.3 Public Portal, Widget & Webhooks (`/widget`, `/portal`, `/webhooks`, `/csat`)
| Method | Path | Auth | Purpose |
|---|---|---|---|
| `POST` | `/widget/session` | `widgetKey` | Initialize customer widget session, return `widgetSessionToken` + org branding |
| `POST` | `/widget/tickets` | `X-Widget-Session` | Create ticket from live chat widget & join Socket.IO room |
| `GET` | `/widget/tickets/:id` | `X-Widget-Session` | Fetch customer's live conversation history (excludes internal notes & pending drafts) |
| `POST` | `/widget/tickets/:id/messages` | `X-Widget-Session` | Customer sends real-time chat message |
| `POST` | `/widget/tickets/:id/escalate` | `X-Widget-Session` | Customer clicks "Talk to a human agent" |
| `GET` | `/portal/:orgSlug/kb` | Public | List & search published KB articles & categories |
| `POST` | `/portal/:orgSlug/kb/:articleId/helpful` | Public | Increment `helpfulCount` |
| `POST` | `/portal/:orgSlug/tickets` | Public / Customer Token | Submit ticket from customer web form |
| `POST` | `/webhooks/email/inbound` | HMAC / Resend | Ingest inbound email reply or create new ticket |
| `POST` | `/csat/:token` | CSAT Token | Submit 1–5 rating and optional comment |

### 2.4 Knowledge Base, SLA & Analytics (`/kb`, `/sla`, `/analytics`)
| Method | Path | Auth / Roles | Purpose |
|---|---|---|---|
| `GET` | `/kb/articles` | Staff | List all KB articles (`DRAFT`, `PUBLISHED`, `ARCHIVED`) |
| `POST` | `/kb/articles` | `ADMIN`, `SUPERVISOR`, `AGENT` | Create KB article (agents create `DRAFT`) |
| `PATCH` | `/kb/articles/:id` | `ADMIN`, `SUPERVISOR` | Update content, category, keywords, or publish status |
| `DELETE` | `/kb/articles/:id` | `ADMIN` | Archive or delete article |
| `GET` | `/sla/policies` | Staff | List SLA policies |
| `PUT` | `/sla/policies/:priority` | `ADMIN`, `SUPERVISOR` | Configure FRT and Resolution minute targets |
| `GET` | `/analytics/overview` | `ADMIN`, `SUPERVISOR`, `AGENT` | Return KPI summary (`?range=7d\|30d\|90d`): volume, FRT, SLA %, CSAT avg, AI token/cost stats |
| `GET` | `/analytics/ai-logs` | `ADMIN`, `SUPERVISOR` | Paginated AI interaction audit table (prompt version, tokens, cost, citationsVerified, hallucinationFlag) |
| `GET` | `/health` | Public | DB + Queue + Adapter health probe |

---

## 3. Socket.IO Real-Time Event Contract

**Handshake Auth:**
- Staff connect with `auth: { token: "<accessToken>" }` -> joined to `org:{orgId}:agents` and `user:{userId}`.
- Customers connect with `auth: { widgetSessionToken: "<token>" }` -> allowed only to join their own `ticket:{ticketId}` rooms.

| Direction | Event Name | Payload Schema | Description |
|---|---|---|---|
| C -> S | `ticket:join` | `{ ticketId: string }` | Subscribe to live room updates for open thread |
| C -> S | `ticket:leave` | `{ ticketId: string }` | Unsubscribe when navigating away |
| C -> S | `typing:start` | `{ ticketId: string }` | Broadcast typing indicator (4s auto-expire) |
| C -> S | `typing:stop` | `{ ticketId: string }` | Clear typing indicator |
| C -> S | `agent:presence` | `{ isOnline: boolean }` | Toggle agent online/away routing status |
| S -> C | `ticket:created` | `{ ticket: TicketSummary }` | New ticket added to agent queue |
| S -> C | `ticket:triage_completed` | `{ ticketId, category, priority, sentiment, aiConfidence, status }` | Live badge update after AI worker completes |
| S -> C | `ai:draft_ready` | `{ ticketId, messageId, body, citedArticleIds, requiresHumanApproval }` | Pushes draft review card into open agent pane |
| S -> C | `message:new` | `{ ticketId, message: PublicMessage }` | Appends message live (internal notes sent only to `:agents` room) |
| S -> C | `sla:breached` | `{ ticketId, ticketNumber, breachType, breachedAt }` | Triggers toast + red SLA badge in agent inbox |
