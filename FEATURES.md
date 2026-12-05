# ResolveFlow AI — Feature Catalog

1. **Multi-Channel Ticket Ingestion**: Accepts conversations from the real-time Socket.IO Widget, Customer Web Portal (`/portal/acme-cloud`), Inbound Email Webhook, and Staff Desk with transactional sequential `RF-XXXX` keys.
2. **AI Triage & Guardrailed Drafts**: Assigns priority/category/sentiment (`triage_v1.2`), drafts KB-grounded replies (`reply_draft_v1.4`), and enforces supervisor sign-off on billing refunds or security incidents.
3. **Human-in-the-Loop Draft Approval**: Agents can **Approve & Send**, **Edit into Composer**, or **Discard** AI suggestions; internal notes stay isolated from customer widget streams.
4. **SLA Matrix & Breach Sweep**: Configurable SLA policies per priority with live deadline scanning and Socket.IO alerts.
5. **KB Library & Self-Service Help Center**: Markdown articles organized by category with helpful voting and AI grounding keywords.
6. **CSAT & AI FinOps Telemetry**: Signed 1–5 star post-resolution CSAT tokens and AI interaction audit table.
