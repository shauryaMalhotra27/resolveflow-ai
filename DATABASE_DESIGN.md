# ResolveFlow AI — Database Design

**Project Folder:** `D:\freelancer projects\03-ai-customer-helpdesk`  
**Database Engine:** PostgreSQL 16 (Production) / Embedded `@electric-sql/pglite` (Local)  
**ORM:** Prisma 7 (`prisma.config.ts`)

---

## 1. Entity Relationship Diagram (ERD)

```mermaid
erDiagram
    Organization ||--o{ User : "employs"
    Organization ||--o{ Customer : "serves"
    Organization ||--o{ SlaPolicy : "defines"
    Organization ||--o{ Ticket : "owns"
    Organization ||--o{ KbCategory : "organizes"
    Organization ||--o{ KbArticle : "publishes"
    Organization ||--o{ AiInteractionLog : "audits"
    Organization ||--o{ AuditLog : "records"

    Customer ||--o{ Ticket : "submits"
    Customer ||--o{ CsatRating : "provides"
    User ||--o{ Ticket : "assigned_to"
    User ||--o{ RefreshToken : "holds"
    User ||--o{ KbArticle : "authors"

    SlaPolicy ||--o{ Ticket : "governs"
    Ticket ||--o{ TicketMessage : "contains"
    Ticket ||--o{ Attachment : "has"
    Ticket ||--o{ AiInteractionLog : "analyzed_by"
    Ticket ||--o{ SlaBreachEvent : "triggers"
    Ticket ||--o| CsatRating : "rated_with"

    TicketMessage ||--o{ Attachment : "includes"
    KbCategory ||--o{ KbArticle : "groups"
```

---

## 2. Enums & Domain Types

- **`UserRole`:** `ADMIN`, `SUPERVISOR`, `AGENT`, `END_USER`
- **`CustomerTier`:** `FREE`, `PRO`, `ENTERPRISE`
- **`TicketChannel`:** `WIDGET`, `EMAIL`, `PORTAL`, `API`
- **`TicketStatus`:** `OPEN`, `AI_TRIAGED`, `IN_PROGRESS`, `WAITING_CUSTOMER`, `ESCALATED`, `RESOLVED`, `CLOSED`
- **`TicketPriority`:** `LOW`, `MEDIUM`, `HIGH`, `URGENT`
- **`TicketCategory`:** `BILLING`, `TECHNICAL`, `ACCOUNT`, `BUG_REPORT`, `FEATURE_REQUEST`, `SECURITY`, `GENERAL`
- **`SentimentType`:** `POSITIVE`, `NEUTRAL`, `FRUSTRATED`, `ANGRY`
- **`MessageSenderType`:** `CUSTOMER`, `AGENT`, `AI_DRAFT`, `AI_AUTO`, `SYSTEM`
- **`AiDraftStatus`:** `PENDING_REVIEW`, `APPROVED`, `EDITED_AND_SENT`, `REJECTED`
- **`KbArticleStatus`:** `DRAFT`, `PUBLISHED`, `ARCHIVED`
- **`AiTaskType`:** `TRIAGE`, `REPLY_DRAFT`, `SUMMARY`, `SENTIMENT`
- **`SlaBreachType`:** `FIRST_RESPONSE`, `RESOLUTION`
- **`StorageProvider`:** `LOCAL`, `S3`

---

## 3. Complete Table & Column Definitions

### 3.1 `organizations` (`Organization`)
| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `UUID` | PK, default `uuid()` | Organization ID |
| `name` | `VARCHAR(120)` | NOT NULL | Display workspace name |
| `slug` | `VARCHAR(80)` | UNIQUE, NOT NULL | URL slug for portal (`/portal/acme`) |
| `widgetKey` | `VARCHAR(64)` | UNIQUE, NOT NULL | Public key embedded in chat widget |
| `supportEmail` | `VARCHAR(255)` | UNIQUE, NOT NULL | Inbound email alias (`support@acme...`) |
| `ticketSeq` | `INTEGER` | DEFAULT 1000 | Atomic counter for `RF-1001` keys |
| `aiAutoTriageEnabled` | `BOOLEAN` | DEFAULT `true` | Auto-run AI triage on new tickets |
| `aiConfidenceThreshold` | `DOUBLE PRECISION` | DEFAULT `0.72` | Threshold below which human escalation triggers |
| `allowedOrigins` | `TEXT[]` | DEFAULT `{}` | Allowed widget host origins |
| `createdAt` | `TIMESTAMPTZ` | DEFAULT `now()` | Creation timestamp |
| `updatedAt` | `TIMESTAMPTZ` | `@updatedAt` | Last update timestamp |

### 3.2 `users` (`User`)
| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `UUID` | PK | User ID |
| `organizationId` | `UUID` | FK -> `organizations.id` CASCADE | Tenant owner |
| `email` | `VARCHAR(255)` | NOT NULL | Login email |
| `passwordHash` | `VARCHAR(255)` | NOT NULL | `bcryptjs` hash |
| `fullName` | `VARCHAR(120)` | NOT NULL | Agent/user full name |
| `role` | `UserRole` | DEFAULT `AGENT` | RBAC role |
| `isOnline` | `BOOLEAN` | DEFAULT `false` | Live availability for routing |
| `maxConcurrentTickets` | `INTEGER` | DEFAULT `15` | Auto-assignment capacity limit |
| `lastSeenAt` | `TIMESTAMPTZ` | NULLABLE | Last Socket.IO heartbeat |
| `createdAt` / `updatedAt` | `TIMESTAMPTZ` | Auto | Timestamps |
| *Unique Constraint* | `(organizationId, email)` | UNIQUE | Per-tenant email uniqueness |

### 3.3 `customers` (`Customer`)
| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `UUID` | PK | Customer ID |
| `organizationId` | `UUID` | FK -> `organizations.id` CASCADE | Tenant owner |
| `email` | `VARCHAR(255)` | NOT NULL | Customer email |
| `name` | `VARCHAR(120)` | NOT NULL | Display name |
| `company` | `VARCHAR(120)` | NULLABLE | Account company name |
| `tier` | `CustomerTier` | DEFAULT `FREE` | Impacts SLA/priority heuristics |
| `metadata` | `JSONB` | DEFAULT `{}` | Custom CRM traits (plan, MRR, browser) |
| `createdAt` / `updatedAt` | `TIMESTAMPTZ` | Auto | Timestamps |
| *Unique Constraint* | `(organizationId, email)` | UNIQUE | Deduplicates customer per org |

### 3.4 `sla_policies` (`SlaPolicy`)
| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `UUID` | PK | Policy ID |
| `organizationId` | `UUID` | FK -> `organizations.id` CASCADE | Tenant owner |
| `name` | `VARCHAR(100)` | NOT NULL | e.g., `"Urgent Billing SLA"` |
| `priority` | `TicketPriority` | NOT NULL | Matching priority |
| `firstResponseMinutes` | `INTEGER` | NOT NULL | FRT target (e.g. `15`, `60`, `240`, `480`) |
| `resolutionMinutes` | `INTEGER` | NOT NULL | Resolution target (e.g. `120`, `480`, `1440`, `2880`) |
| `isDefault` | `BOOLEAN` | DEFAULT `false` | Fallback policy flag |
| `createdAt` | `TIMESTAMPTZ` | DEFAULT `now()` | Timestamp |
| *Unique Constraint* | `(organizationId, priority)` | UNIQUE | One active policy per priority per org |

### 3.5 `tickets` (`Ticket`)
| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `UUID` | PK | Ticket ID |
| `organizationId` | `UUID` | FK -> `organizations.id` CASCADE | Tenant owner |
| `ticketNumber` | `VARCHAR(24)` | NOT NULL | Human ID e.g. `RF-1001` |
| `subject` | `VARCHAR(255)` | NOT NULL | Ticket subject |
| `description` | `TEXT` | NOT NULL | Initial query description |
| `channel` | `TicketChannel` | NOT NULL | `WIDGET`, `EMAIL`, `PORTAL`, `API` |
| `status` | `TicketStatus` | DEFAULT `OPEN` | Current workflow state |
| `priority` | `TicketPriority` | DEFAULT `MEDIUM` | Urgency level |
| `category` | `TicketCategory` | DEFAULT `GENERAL` | AI or agent classification |
| `sentiment` | `SentimentType` | DEFAULT `NEUTRAL` | Customer sentiment |
| `aiSummary` | `TEXT` | NULLABLE | 1–2 sentence AI summary |
| `aiConfidence` | `DOUBLE PRECISION` | NULLABLE | Latest triage confidence `0..1` |
| `requiresHumanApproval` | `BOOLEAN` | DEFAULT `false` | Guardrail flag |
| `escalationReason` | `VARCHAR(255)` | NULLABLE | Why ticket escalated |
| `customerId` | `UUID` | FK -> `customers.id` | Requester |
| `assigneeId` | `UUID` | FK -> `users.id`, NULLABLE | Assigned agent |
| `slaPolicyId` | `UUID` | FK -> `sla_policies.id`, NULLABLE | Applied SLA policy |
| `firstResponseDueAt` | `TIMESTAMPTZ` | NULLABLE | Calculated FRT deadline |
| `firstRespondedAt` | `TIMESTAMPTZ` | NULLABLE | Timestamp of first human public reply |
| `resolutionDueAt` | `TIMESTAMPTZ` | NULLABLE | Calculated resolution deadline |
| `resolvedAt` | `TIMESTAMPTZ` | NULLABLE | Timestamp ticket resolved |
| `slaFirstResponseBreached` | `BOOLEAN` | DEFAULT `false` | Breach state |
| `slaResolutionBreached` | `BOOLEAN` | DEFAULT `false` | Breach state |
| `tags` | `TEXT[]` | DEFAULT `{}` | Searchable tags |
| `createdAt` / `updatedAt` | `TIMESTAMPTZ` | Auto | Timestamps |
| *Unique Constraint* | `(organizationId, ticketNumber)` | UNIQUE | Unique per workspace |

### 3.6 `ticket_messages` (`TicketMessage`)
| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `UUID` | PK | Message ID |
| `ticketId` | `UUID` | FK -> `tickets.id` CASCADE | Parent ticket |
| `senderType` | `MessageSenderType` | NOT NULL | `CUSTOMER`, `AGENT`, `AI_DRAFT`, `AI_AUTO`, `SYSTEM` |
| `senderUserId` | `UUID` | FK -> `users.id`, NULLABLE | Set when agent authored/approved |
| `senderCustomerId` | `UUID` | FK -> `customers.id`, NULLABLE | Set when customer sent |
| `body` | `TEXT` | NOT NULL | Markdown/plain content |
| `isInternalNote` | `BOOLEAN` | DEFAULT `false` | Private staff-only note |
| `aiDraftStatus` | `AiDraftStatus` | NULLABLE | Review status for `AI_DRAFT` |
| `citedArticleIds` | `TEXT[]` | DEFAULT `{}` | Verified `KbArticle` UUIDs |
| `externalMessageId` | `VARCHAR(255)` | NULLABLE | Email `Message-ID` for threading |
| `createdAt` | `TIMESTAMPTZ` | DEFAULT `now()` | Creation timestamp |

### 3.7 `attachments` (`Attachment`)
| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `UUID` | PK | Attachment ID |
| `organizationId` | `UUID` | FK -> `organizations.id` CASCADE | Tenant owner |
| `ticketId` | `UUID` | FK -> `tickets.id` CASCADE | Linked ticket |
| `messageId` | `UUID` | FK -> `ticket_messages.id`, NULLABLE | Linked message |
| `fileName` | `VARCHAR(255)` | NOT NULL | Sanitized original filename |
| `mimeType` | `VARCHAR(100)` | NOT NULL | Validated MIME type |
| `sizeBytes` | `INTEGER` | NOT NULL | File size <= `10485760` |
| `storageProvider` | `StorageProvider` | NOT NULL | `LOCAL` or `S3` |
| `storageKey` | `VARCHAR(512)` | NOT NULL | Relative path or S3 object key |
| `createdAt` | `TIMESTAMPTZ` | DEFAULT `now()` | Timestamp |

### 3.8 `kb_categories`, `kb_articles`, `ai_interaction_logs`, `csat_ratings`, `sla_breach_events`, `audit_logs`, `refresh_tokens`
- **`kb_categories`:** `id`, `organizationId`, `name`, `slug` (unique per org), `description`, `sortOrder`
- **`kb_articles`:** `id`, `organizationId`, `categoryId` (FK), `title`, `slug` (unique per org), `contentMarkdown`, `summary`, `keywords` (`TEXT[]`), `status` (`KbArticleStatus`), `viewCount`, `helpfulCount`, `authorId` (FK), `createdAt`, `updatedAt`
- **`ai_interaction_logs`:** `id`, `organizationId`, `ticketId` (FK), `taskType` (`AiTaskType`), `provider` (`GEMINI` | `SANDBOX`), `model`, `promptVersion` (e.g. `triage_v1.2`), `inputTokens`, `outputTokens`, `estimatedCostUsd` (`DECIMAL(10,6)`), `latencyMs`, `confidence`, `structuredOutput` (`JSONB`), `citationsVerified` (`BOOLEAN`), `hallucinationFlag` (`BOOLEAN`), `createdAt`
- **`csat_ratings`:** `id`, `organizationId`, `ticketId` (UNIQUE FK), `customerId` (FK), `agentId` (FK nullable), `score` (`SMALLINT` check 1..5), `comment` (`TEXT` nullable), `tokenHash` (`VARCHAR(128)`), `submittedAt`
- **`sla_breach_events`:** `id`, `organizationId`, `ticketId` (FK), `breachType` (`SlaBreachType`), `dueAt`, `breachedAt`, `acknowledgedAt`
- **`audit_logs`:** `id`, `organizationId`, `actorId` (nullable), `action`, `resourceType`, `resourceId`, `metadata` (`JSONB`), `ipAddress`, `createdAt`
- **`refresh_tokens`:** `id`, `userId` (FK), `tokenHash` (UNIQUE), `expiresAt`, `revokedAt`, `createdAt`

---

## 4. Indexing Strategy

| Table | Index Definition | Rationale |
|---|---|---|
| `tickets` | `(organizationId, status, priority, createdAt DESC)` | Powers primary Inbox queue filtering & priority sort in `< 10ms` |
| `tickets` | `(organizationId, assigneeId, status)` | Fast "My Assigned Tickets" & workload cap checks |
| `tickets` | `(status, firstResponseDueAt)` | SLA scanner sweeps only active tickets approaching/past FRT deadline |
| `tickets` | `(status, resolutionDueAt)` | SLA scanner sweeps resolution deadlines |
| `ticket_messages` | `(ticketId, createdAt ASC)` | Ordered chronological conversation thread retrieval |
| `ticket_messages` | `(externalMessageId)` | O(1) email `In-Reply-To` threading lookup |
| `kb_articles` | `(organizationId, status, updatedAt DESC)` | Public help center listing & AI grounding candidate fetch |
| `ai_interaction_logs` | `(organizationId, createdAt DESC)` | Analytics cost & token aggregation queries |
| `csat_ratings` | `(organizationId, submittedAt DESC)` | CSAT time-series charts |

---

## 5. Server-Side Validation Rules (Zod + DB Constraints)

1. `Ticket` creation: `subject` 3–255 chars; `description` 5–10,000 chars; `customerEmail` valid email; `priority` valid enum.
2. `Attachment` upload: `sizeBytes > 0 && sizeBytes <= 10 * 1024 * 1024`; `mimeType` in allowlist (`image/png`, `image/jpeg`, `image/webp`, `application/pdf`, `text/plain`, `text/csv`).
3. `CsatRating`: `score` integer `1..5`; `comment` max 1,000 chars; one submission per `ticketId`.
4. `SlaPolicy`: `firstResponseMinutes >= 5`; `resolutionMinutes > firstResponseMinutes`.
5. `AiInteractionLog`: `confidence` clamped `0.0..1.0`; `inputTokens >= 0`; `outputTokens >= 0`.

---

## 6. Realistic Seed Sample Data

```json
{
  "organization": {
    "name": "Acme Cloud SaaS",
    "slug": "acme-cloud",
    "supportEmail": "support@acme-cloud.resolveflow.local",
    "widgetKey": "wk_live_acme_98a7bc21",
    "aiConfidenceThreshold": 0.72
  },
  "sampleTicket": {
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
    "aiSummary": "Enterprise-tier customer reports duplicate invoice charge (#INV-8821) after card update and requests immediate refund."
  }
}
```
