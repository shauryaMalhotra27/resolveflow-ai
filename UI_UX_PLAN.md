# ResolveFlow AI — UI/UX Architecture & Design System

**Project Folder:** `D:\freelancer projects\03-ai-customer-helpdesk`  
**Design Direction:** Crisp Operational Clarity — Inspired by Linear + Plain + Intercom Fin, engineered for high-velocity support teams spending 8 hours/day inside a live inbox.

---

## 1. Visual Identity, Color Palette & Typography

- **Typography:**
  - **UI & Headings:** `Plus Jakarta Sans` (weights `500`, `600`, `700`) — crisp geometric legibility for queue density.
  - **Body / Transcripts:** `Inter` (`400`, `500`, `600`) — neutral reading comfort for long customer threads.
  - **Ticket Keys, Timers & Token Metrics:** `JetBrains Mono` (`tabular-nums`) for `RF-1042`, `00:12:41 SLA`, and `$0.0014`.
- **Color Palette (Light Mode Primary + Dark Mode Support):**
  - **Canvas Background:** `#F8FAFC` (Slate 50) / Dark: `#0B1120`
  - **Surface Card / Pane:** `#FFFFFF` (border `#E2E8F0`) / Dark: `#111827` (border `#1F2937`)
  - **Primary Brand Accent (Indigo Pulse):** `#4F46E5` (Hover `#4338CA`, Subtle Tint `#EEF2FF`)
  - **AI / Intelligence Accent (Violet Teal):** `#7C3AED` with `#F5F3FF` surface for AI Triage & Draft cards
  - **Semantic Status Colors:**
    - `Success / SLA Healthy / Resolved`: `#10B981` (`#ECFDF5` bg)
    - `Warning / SLA < 20% Left / Frustrated`: `#F59E0B` (`#FFFBEB` bg)
    - `Danger / SLA Breached / Angry / Urgent`: `#EF4444` (`#FEF2F2` bg)
    - `Info / Escalated`: `#0284C7` (`#F0F9FF` bg)

---

## 2. Reusable Design System Components (`web/src/components/ui/`)

1. **`TicketStatusBadge` & `PriorityPill`:** High-contrast pills with status dot and accessible text labels (`URGENT`, `ESCALATED`, `AI_TRIAGED`).
2. **`SlaCountdownTimer`:** Live ticking monospace badge (`tabular-nums`) turning amber under 25% remaining time and pulsing red upon breach (`BREACHED +14m`).
3. **`AiDraftReviewCard`:** Violet-bordered card anchored above the composer showing confidence percentage (`91%`), prompt version (`reply_draft_v1.4`), clickable KB citation chips (`[KB-104]`), and 3 explicit action buttons: **Approve & Send**, **Edit into Composer**, **Discard**.
4. **`ConfidenceMeter` & `SentimentBadge`:** Visual indicator for AI triage certainty and customer emotion (`NEUTRAL`, `FRUSTRATED`, `ANGRY`).
5. **`ComposerBox`:** Mode toggle (`Public Reply` indigo border vs `Internal Note` amber tint `#FFFBEB`), Markdown formatting toolbar, attachment dropzone, and `Cmd/Ctrl+Enter` shortcut.
6. **`ToastNotification` & `ConnectionPill`:** Live Socket.IO status pill (`Live Connected` green dot / `Reconnecting...` amber).

---

## 3. Page-by-Page Screen Layouts

### 3.1 Agent Split-Pane Inbox (`/inbox`) — Primary Workspace
3-column adaptive layout on Desktop (`>=1280px`):

```text
+--------+--------------------+--------------------------------------+---------------------+
| Rail   | Ticket Queue (340) | Active Conversation Thread (Flex)    | Context Sidebar(300)|
| (64px) | [Search / Filter]  | [RF-1001] Double charge on Pro...    | Customer: Jordan P. |
|        | [All|Mine|Esc|SLA] | [SLA: 11m left] [ESCALATED] [Assign] | Tier: ENTERPRISE    |
| Inbox  | ------------------ | ------------------------------------ | ------------------- |
| KB     | > RF-1001  URGENT  | Customer: "Charged twice #INV-8821"  | AI Triage Insights: |
| SLA    |   Jordan P. 2m ago |                                      | Cat: BILLING (91%)  |
| Stats  |   [BILLING][FRUST] | +--- AI Draft (PENDING REVIEW) ----+ | Sentiment:FRUSTRATED|
| Widget | ------------------ | | Cited: [KB-104 Duplicate Charge] | | Escalation: Policy  |
| Admin  |   RF-1002  MEDIUM  | | "Hi Jordan, I verified..."       | | ------------------- |
|        |   Sarah K. 18m ago | | [Approve & Send] [Edit] [Reject] | | Suggested KB (3)    |
| [User] |   [TECH] [NEUTRAL] | +----------------------------------+ | [Insert Citation]   |
+--------+--------------------+--------------------------------------+---------------------+
|        |                    | [Public Reply | Internal Note]       |                     |
|        |                    | Write reply... (@kb to cite) [Send]  |                     |
+--------+--------------------+--------------------------------------+---------------------+
```

### 3.2 Knowledge Base Manager (`/kb`)
- Left category sidebar + top search/status filter (`ALL`, `PUBLISHED`, `DRAFT`, `ARCHIVED`).
- Split Markdown editor & live rendered preview drawer with keyword tag pills and AI Grounding Preview ("Test which queries match this article").

### 3.3 SLA & Team Settings (`/sla`, `/settings`)
- Editable SLA policy matrix table (`URGENT`, `HIGH`, `MEDIUM`, `LOW`) with FRT/Resolution minute inputs and live business impact hint.
- Team roster table showing online status indicator, role badge, active ticket load bar (`8 / 15`), and AI Governance controls (Confidence Threshold slider `0.50–0.95`, Auto-Triage toggle, Sandbox Mode indicator).

### 3.4 Analytics & AI Governance Dashboard (`/analytics`)
- Top 4 KPI cards: `Total Tickets`, `First Response SLA %`, `Avg CSAT Score (4.8/5)`, `AI Token Cost ($0.18 / 140 runs)`.
- Recharts visualizations:
  1. Ticket Volume & AI Escalation Trend (Stacked Area/Bar Chart).
  2. Category Breakdown & Resolution Time (Horizontal Bar Chart).
  3. AI Audit Log Table: Ticket #, Task Type, Provider (`GEMINI` vs `SANDBOX`), Prompt Version, Confidence, Citations Verified badge, Tokens & Cost.

### 3.5 Customer Help Center (`/portal/[orgSlug]`) & Live Chat Widget (`/widget-demo`)
- Clean branded search hero (`"How can we help?"`), browsable KB categories, article reader with `"Was this helpful? Yes / No"`, and "Submit a Request" form.
- Floating bottom-right chat launcher (`400px x 580px` panel) featuring real-time Socket.IO chat, typing dots, file attach button, **"Talk to a human agent"** escalation button, and post-resolution 1–5 star CSAT widget card.

---

## 4. Responsive Breakpoints

| Breakpoint | Width | Inbox & Layout Behavior |
|---|---|---|
| **Desktop Wide** | `>= 1280px` | Full 4-zone view (Nav Rail + Queue List + Thread + Customer/AI Context Sidebar) |
| **Tablet / Small Laptop** | `768px – 1279px` | Collapsible Nav + Queue List + Thread; Context Sidebar becomes slide-over Drawer |
| **Mobile** | `< 768px` | Bottom tab bar (`Inbox`, `KB`, `Stats`); Queue list navigates cleanly to full-screen Thread view with back button |

---

## 5. UI State Specifications (Loading, Empty, Error, Success)

- **Loading States:** Structural shimmer skeletons matching queue cards and chat bubbles (no jarring layout shift). AI triage shows an animated violet status pill `"AI analyzing ticket & searching KB..."`.
- **Empty States:**
  - Empty Queue: Illustrated inbox check icon + `"All caught up! No urgent or escalated tickets."` + `"Simulate Demo Ticket"` CTA in development/demo mode.
  - Empty Search: `"No tickets match 'invoice #999'"` + `"Clear filters"` button.
- **Error States:** Inline dismissible banner when REST fails with Retry action; Socket.IO disconnect banner `"Live connection lost — reconnecting automatically..."`; upload error toast showing exact file size/type reason.
- **Success States:** Optimistic message append confirmed by server timestamp check; subtle toast `"AI Draft approved & sent to customer via Widget + Email"`.

---

## 6. Accessibility (WCAG 2.1 AA)

- Keyboard shortcuts: `j` / `k` move through ticket queue, `r` focuses reply composer, `n` toggles internal note mode, `Cmd/Ctrl + Enter` submits reply.
- `aria-live="polite"` on chat message stream and SLA breach toast container.
- All color status indicators paired with text labels or icons (never color alone).
- Focus-visible rings (`2px solid #4F46E5`) and full `Escape` / focus-trap behavior in modals and widget launcher.
