# ResolveFlow AI — Project Overview

**Project Folder:** `D:\freelancer projects\03-ai-customer-helpdesk`  
**Product Name:** **ResolveFlow AI**  
**Category:** AI · SaaS · Real-Time Customer Support & Helpdesk Platform  
**Version:** 1.0 (Blueprint)

---

## 1. Product Vision

ResolveFlow AI is an AI-native, real-time customer support and helpdesk SaaS platform engineered for modern SaaS companies, digital agencies, and e-commerce operators. It unifies multi-channel customer intake (live website chat widget, inbound support email, and customer portal) into a single agent workspace, pairing Socket.IO real-time messaging with Gemini-powered automatic triage, sentiment analysis, knowledge-base-grounded reply drafting, SLA breach countdowns, and human-in-the-loop escalation workflows.

Unlike legacy ticket queues that force support teams to manually tag, prioritize, and copy-paste answers from scattered documentation, ResolveFlow AI processes every incoming ticket within seconds—assigning structured categories, urgency scores, and verified KB citations while keeping human agents firmly in control of sensitive customer actions.

---

## 2. Problem Statement

Growing SaaS and e-commerce teams face a widening gap between ticket volume and support headcount:

1. **Slow First Response Times (FRT):** Inbound emails and chat messages sit untriaged in shared inboxes, causing SLA breaches on high-value enterprise or billing emergencies.
2. **Manual Classification & Routing Overhead:** Support agents spend 25–35% of shift time reading tickets just to categorize them (`Billing`, `Bug Report`, `Account`), detect angry customers, and forward them to the right specialist.
3. **Inconsistent Answers & AI Hallucination Risk:** Naive chatbots either give rigid keyword-matched links or hallucinate refund/policy promises when connected directly to an LLM without grounding or human approval gates.
4. **Disconnected Real-Time Chat & Async Email:** Teams often juggle separate live-chat tools (Intercom/Crisp) and email ticketing systems (Freshdesk/Zendesk), fragmenting conversation history and customer context.
5. **Opaque AI Spend & Quality:** Off-the-shelf helpdesks bundle "AI add-ons" with opaque per-resolution fees and zero visibility into prompt versions, confidence scores, or token economics.

---

## 3. Target Audience & User Personas

| Persona | Role in System | Primary Goals | Pain Points Solved |
|---|---|---|---|
| **Maya Lin — Support Operations Manager** | `ADMIN` | Configure SLA policies, manage team seats, curate KB articles, monitor CSAT, FRT/resolution metrics, and AI cost/deflection ROI. | Eliminates manual triage spreadsheets, prevents silent SLA breaches, tracks exact Gemini token costs. |
| **Devon Brooks — Senior Tier-2 Agent** | `SUPERVISOR` / `AGENT` | Resolve escalated technical/billing tickets fast, review AI-drafted responses with source citations, collaborate via internal notes, chat live with customers. | Stops repetitive typing; gets instant summary + KB-grounded draft + customer tier context in one split-pane inbox. |
| **Elena Rostova — Tier-1 Support Rep** | `AGENT` | Handle high-volume live widget chats and standard queries accurately without breaking company policy. | Confidence threshold badges flag uncertain drafts; inline KB drawer makes citation insertion one click. |
| **Jordan Patel — SaaS End Customer** | `END_USER` | Get fast, accurate answers via embedded web widget, support portal, or email reply, and rate support quality afterward. | Real-time typing/delivery feedback, seamless transition from AI-assisted intake to live human agent, clear ticket tracking. |

---

## 4. Core Business Use Cases

### Use Case 1: Live Website Chat Widget with AI Intake & Seamless Human Handoff
A paying customer on a SaaS billing page opens the embedded ResolveFlow widget and sends: *"I was charged twice for our Pro Annual plan after switching cards—invoice #INV-8821!"*
1. Socket.IO delivers the message immediately to the customer's thread and creates/updates the ticket.
2. BullMQ (or the local in-process queue) runs `TriageTicketJob`. Gemini analyzes the text, sets `category = BILLING`, `priority = URGENT`, `sentiment = FRUSTRATED`, `aiConfidence = 0.91`, and flags `requiresHumanApproval = true` (billing/refund policy guardrail).
3. Gemini drafts a polite, KB-grounded reply citing *"KB-104: Duplicate Charge & Refund SLA"* and routes the ticket directly to the Billing Queue with a 15-minute Urgent SLA timer.
4. Agent Devon sees the ticket flash into the live queue, reviews the pre-filled AI draft and citation snippet, adjusts the refund timeline, clicks **Approve & Send**, and resolves the chat in under 3 minutes.

### Use Case 2: Inbound Email Threading & Auto-Triage
A customer emails `support@acme.resolveflow.dev` with a technical webhook issue.
1. The inbound email webhook parses sender, subject, thread headers (`In-Reply-To`), and attachments (saving to S3/local adapter).
2. If the subject contains an existing ticket token `[RF-1042]`, the message appends to the existing thread; otherwise, a new ticket is opened and AI-triaged.
3. Agent replies in the ResolveFlow dashboard are dispatched via Resend with proper `Message-ID` headers so the customer experiences a seamless email thread.

### Use Case 3: Post-Resolution CSAT & SLA Accountability
When a ticket transitions to `RESOLVED`, a queued job dispatches a one-click CSAT rating prompt (in-widget card + signed email link). Scores (1–5) and optional comments feed into the Analytics dashboard alongside SLA compliance rates (`First Response Met %`, `Resolution Met %`) per agent and priority tier.

### Use Case 4: Knowledge Base Deflection & Citation Auditing
Admins author Markdown KB articles (e.g., API authentication, SSO setup, billing). When AI generates a reply draft, the backend grounds the prompt with top-matching published KB articles, verifies every cited `kbArticleId` actually exists and is `PUBLISHED`, and logs `citationsVerified = true` in `AiInteractionLog`.

---

## 5. Unique Selling Propositions (USPs)

1. **Glass-Box AI Governance:** Every AI triage decision and reply draft stores its `promptVersion`, `confidence` score, `inputTokens`/`outputTokens`, `estimatedCostUsd`, and verified KB article citations—preventing blind hallucination.
2. **Human-in-the-Loop Escalation Guardrails:** High-risk intents (`BILLING` refunds, `SECURITY` incidents, `ANGRY` sentiment, or confidence `< 0.72`) automatically require human approval before external transmission and trigger instant escalation alerts.
3. **Unified Real-Time + Async Omnichannel Timeline:** Live Socket.IO chat messages, inbound/outbound Resend emails, S3 attachments, internal agent notes, and AI triage badges live in a single chronological conversation stream.
4. **Deterministic Local-First Sandbox Architecture:** Runs out-of-the-box locally on Node 26 with embedded `@electric-sql/pglite` PostgreSQL, an in-process queue/cache fallback, local disk attachment storage, and a deterministic AI/Email sandbox—while seamlessly upgrading to managed PostgreSQL, Redis/BullMQ, Gemini API, Resend, and AWS S3 via environment variables.

---

## 6. Competitor & Reference Product Analysis

| Product | Strengths | Limitations / Gaps | How ResolveFlow AI Differentiates |
|---|---|---|---|
| **Zendesk / Freshdesk** | Mature SLA & email ticketing, reporting | Bloated legacy UI, expensive per-agent AI add-on, slow real-time chat ergonomics | Clean modern split-pane workspace, native Socket.IO speed, transparent Gemini token telemetry built in |
| **Intercom (Fin AI)** | Slick widget & AI deflection | Very high usage pricing ($0.99/resolution), weak open prompt/cost auditability | Self-hostable NestJS/Next.js stack, configurable confidence threshold, explicit KB citation verification |
| **Plain / Linear Asks** | Fast developer-centric UX | Limited multi-channel email + SLA + CSAT + non-technical KB workflow | Full SLA policy engine, CSAT loop, multi-role agent console, and embeddable customer widget |

---

## 7. Scope Boundary: MVP (v1.0) vs. Phase 2 Enhancements

### MVP Scope (Included in Current Blueprint)
- Multi-tenant organization workspace with JWT authentication + RBAC (`ADMIN`, `SUPERVISOR`, `AGENT`, `END_USER`).
- Customer-facing **Support Portal** (`/portal`) + **Embeddable Live Chat Widget** (`/widget-demo` + embed script) powered by Socket.IO.
- Agent **Split-Pane Inbox** (`/inbox`) with real-time chat, internal notes, typing indicators, online presence, file attachments, and ticket status/assignee controls.
- **AI Triage & KB-Grounded Reply Drafting** (`@google/genai` + deterministic sandbox) with prompt versioning, confidence scoring, escalation rules, and token/cost logging.
- **Knowledge Base CRUD** (`/kb`) with Markdown editor, publish workflow, search indexing, and public customer help center.
- **SLA Policy Engine** with live countdown timers, warning thresholds, and automatic breach tracking.
- **CSAT Rating Loop** (in-widget + tokenized link) and **Analytics Dashboard** (`/analytics`) for ticket volume, SLA compliance, CSAT average, and AI cost/confidence breakdown.
- **Resend Email & S3 Attachment Adapters** with local deterministic sandboxes.

### Phase 2 Enhancements (Post-MVP Roadmap)
- Semantic vector search (`pgvector`) over 10,000+ KB articles and historical solved tickets.
- Multi-language auto-translation for global support queues.
- Slack/Discord bi-directional escalation alerts and Jira/GitHub issue linking.
- Custom visual automation triggers connecting ResolveFlow tickets directly into **FlowForge AI** webhooks.

---

## 8. Success Metrics & Portfolio Value

- **Technical KPIs:** Real-time WebSocket message delivery `< 100ms` locally; AI triage completion `< 2.5s` (Gemini) / `< 150ms` (Sandbox); 0 unverified KB citations in approved drafts; ≥ 80% backend unit/integration test coverage and passing Playwright E2E flows.
- **Business KPIs Simulated in Demo:** Ticket triage time reduced from ~4 minutes manual to `< 3 seconds`; First Response SLA compliance > 95%; transparent cost tracking (< $0.002 per triaged ticket on Gemini 2.5 Flash).
- **Portfolio Value:** Demonstrates production-grade SaaS engineering combining NestJS + Next.js App Router + Prisma 7 + Socket.IO real-time rooms + async job processing + responsible AI governance.
