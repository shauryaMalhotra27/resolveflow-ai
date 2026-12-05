"use client";

import React, { useCallback, useEffect, useState } from "react";
import { io } from "socket.io-client";
import {
  AlertTriangle,
  Check,
  Clock,
  Lock,
  Plus,
  Send,
  Sparkles,
  UserCheck,
  X,
} from "lucide-react";
import HelpdeskShell from "@/components/HelpdeskShell";
import { apiRequest, getApiBase, getStoredAccessToken } from "@/lib/api";

interface TicketItem {
  id: string;
  ticketNumber: string;
  subject: string;
  description: string;
  channel: string;
  status: string;
  priority: string;
  category: string;
  sentiment: string;
  aiSummary: string | null;
  aiConfidence: number | null;
  requiresHumanApproval: boolean;
  escalationReason: string | null;
  slaFirstResponseBreached: boolean;
  firstResponseDueAt: string | null;
  customer: { id: string; name: string; email: string; company?: string | null; tier: string };
  assignee: { id: string; fullName: string; role: string } | null;
  createdAt: string;
  messages?: Array<{
    id: string;
    senderType: string;
    body: string;
    isInternalNote: boolean;
    aiDraftStatus?: string | null;
    citedArticleIds?: string[];
    createdAt: string;
    senderUser?: { fullName: string } | null;
    senderCustomer?: { name: string } | null;
  }>;
}

const PRIORITY_STYLE: Record<string, string> = {
  URGENT: "bg-rose-50 text-rose-700 ring-1 ring-rose-200",
  HIGH: "bg-amber-50 text-amber-700 ring-1 ring-amber-200",
  MEDIUM: "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200",
  LOW: "bg-slate-100 text-slate-600",
};

export default function InboxPage() {
  const [tickets, setTickets] = useState<TicketItem[]>([]);
  const [selectedTicket, setSelectedTicket] = useState<TicketItem | null>(null);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [replyBody, setReplyBody] = useState("");
  const [isInternalNote, setIsInternalNote] = useState(false);
  const [showNewModal, setShowNewModal] = useState(false);
  const [newSubj, setNewSubj] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newCustEmail, setNewCustEmail] = useState("david@vertexcloud.io");
  const [newCustName, setNewCustName] = useState("David Lin");
  const [toast, setToast] = useState("");

  const loadQueue = useCallback(async () => {
    const params = new URLSearchParams();
    if (statusFilter !== "ALL") params.set("status", statusFilter);
    if (search.trim()) params.set("q", search.trim());
    const res = await apiRequest<{ data: TicketItem[] }>(`/tickets?${params.toString()}`);
    setTickets(res.data);
    if (res.data.length > 0 && !selectedTicket) {
      const detail = await apiRequest<TicketItem>(`/tickets/${res.data[0].id}`);
      setSelectedTicket(detail);
    }
  }, [statusFilter, search, selectedTicket]);

  const openTicket = useCallback(async (id: string) => {
    const detail = await apiRequest<TicketItem>(`/tickets/${id}`);
    setSelectedTicket(detail);
  }, []);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  useEffect(() => {
    const token = getStoredAccessToken();
    if (!token) return;
    const sock = io(getApiBase(), { auth: { token }, transports: ["websocket", "polling"] });

    sock.on("ticket:created", () => {
      loadQueue();
    });
    sock.on("message:new", ({ ticketId }) => {
      if (selectedTicket?.id === ticketId) openTicket(ticketId);
      loadQueue();
    });
    sock.on("ticket:triage_completed", ({ ticketId }) => {
      if (selectedTicket?.id === ticketId) openTicket(ticketId);
      loadQueue();
    });

    return () => {
      sock.disconnect();
    };
  }, [loadQueue, openTicket, selectedTicket?.id]);

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !replyBody.trim()) return;
    await apiRequest(`/tickets/${selectedTicket.id}/messages`, {
      method: "POST",
      body: JSON.stringify({ body: replyBody, isInternalNote }),
    });
    setReplyBody("");
    setToast(isInternalNote ? "Internal staff note saved." : "Public reply sent to customer.");
    await openTicket(selectedTicket.id);
    await loadQueue();
  };

  const handleApproveDraft = async (draftId: string, edited?: string) => {
    if (!selectedTicket) return;
    await apiRequest(`/tickets/${selectedTicket.id}/drafts/${draftId}/approve`, {
      method: "POST",
      body: JSON.stringify({ editedBody: edited, markStatus: "WAITING_CUSTOMER" }),
    });
    setToast("AI Draft approved & delivered to customer.");
    await openTicket(selectedTicket.id);
    await loadQueue();
  };

  const handleRejectDraft = async (draftId: string) => {
    if (!selectedTicket) return;
    await apiRequest(`/tickets/${selectedTicket.id}/drafts/${draftId}/reject`, { method: "POST" });
    await openTicket(selectedTicket.id);
  };

  const handleEscalate = async () => {
    if (!selectedTicket) return;
    await apiRequest(`/tickets/${selectedTicket.id}/escalate`, {
      method: "POST",
      body: JSON.stringify({ reason: "Escalated from agent inbox for specialist review" }),
    });
    await openTicket(selectedTicket.id);
    await loadQueue();
  };

  const handleResolve = async () => {
    if (!selectedTicket) return;
    await apiRequest(`/tickets/${selectedTicket.id}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "RESOLVED" }),
    });
    setToast(`Ticket ${selectedTicket.ticketNumber} marked RESOLVED.`);
    await openTicket(selectedTicket.id);
    await loadQueue();
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    const created = await apiRequest<TicketItem>("/tickets", {
      method: "POST",
      body: JSON.stringify({
        subject: newSubj,
        description: newDesc,
        customerEmail: newCustEmail,
        customerName: newCustName,
        customerTier: "PRO",
        channel: "PORTAL",
      }),
    });
    setShowNewModal(false);
    setNewSubj("");
    setNewDesc("");
    setSelectedTicket(created);
    await loadQueue();
  };

  const pendingDraft = selectedTicket?.messages?.find(
    (m) => m.senderType === "AI_DRAFT" && m.aiDraftStatus === "PENDING_REVIEW",
  );

  return (
    <HelpdeskShell>
      <div className="flex h-screen flex-col lg:flex-row">
        {/* Left Queue List */}
        <section className="flex w-full shrink-0 flex-col border-b border-slate-200 bg-white lg:w-80 lg:border-b-0 lg:border-r">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <h1 className="font-heading text-sm font-semibold text-slate-900">Support Queue</h1>
            <button
              type="button"
              onClick={() => setShowNewModal(true)}
              className="inline-flex items-center gap-1 rounded-md bg-[#4F46E5] px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" />
              New Ticket
            </button>
          </div>

          <div className="space-y-2 border-b border-slate-100 p-3">
            <input
              type="search"
              placeholder="Search RF-1001, subject, body..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs outline-none focus:border-[#4F46E5]"
            />
            <div className="flex flex-wrap gap-1">
              {["ALL", "ESCALATED", "AI_TRIAGED", "RESOLVED"].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-md px-2 py-1 text-[10px] font-semibold ${
                    statusFilter === st
                      ? "bg-[#4F46E5] text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {st.replace("_", " ")}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 divide-y divide-slate-100 overflow-y-auto">
            {tickets.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => openTicket(t.id)}
                className={`w-full p-3.5 text-left transition ${
                  selectedTicket?.id === t.id ? "bg-indigo-50/70" : "hover:bg-slate-50"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono-metrics text-[11px] font-semibold text-indigo-700">
                    {t.ticketNumber}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${PRIORITY_STYLE[t.priority] || "bg-slate-100"}`}
                  >
                    {t.priority}
                  </span>
                </div>
                <p className="mt-1 line-clamp-1 text-xs font-semibold text-slate-900">{t.subject}</p>
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
                  <span>{t.customer.name}</span>
                  <span>{t.category}</span>
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* Center Conversation + Draft Approval */}
        <section className="flex min-w-0 flex-1 flex-col bg-[#F8FAFC]">
          {selectedTicket ? (
            <>
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3.5">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-metrics text-xs font-semibold text-indigo-700">
                      {selectedTicket.ticketNumber}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                      {selectedTicket.status}
                    </span>
                    {selectedTicket.requiresHumanApproval && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 ring-1 ring-amber-200">
                        <AlertTriangle className="h-3 w-3" />
                        Human Approval Required
                      </span>
                    )}
                  </div>
                  <h2 className="font-heading mt-1 text-base font-semibold text-slate-900">
                    {selectedTicket.subject}
                  </h2>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleEscalate}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Escalate
                  </button>
                  <button
                    type="button"
                    onClick={handleResolve}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Resolve
                  </button>
                </div>
              </header>

              {toast && (
                <div className="border-b border-emerald-200 bg-emerald-50 px-5 py-2 text-xs font-medium text-emerald-800">
                  {toast}
                </div>
              )}

              <div className="flex-1 space-y-4 overflow-y-auto p-5">
                {selectedTicket.messages
                  ?.filter((m) => m.senderType !== "AI_DRAFT")
                  .map((m) => (
                    <div
                      key={m.id}
                      className={`max-w-2xl rounded-2xl border p-4 text-xs leading-relaxed shadow-sm ${
                        m.isInternalNote
                          ? "ml-auto border-amber-200 bg-amber-50/70 text-amber-950"
                          : m.senderType === "CUSTOMER"
                            ? "border-slate-200 bg-white text-slate-800"
                            : "ml-auto border-indigo-200 bg-indigo-600 text-white"
                      }`}
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-4 text-[10px] opacity-80">
                        <span className="inline-flex items-center gap-1 font-semibold uppercase">
                          {m.isInternalNote && <Lock className="h-3 w-3" />}
                          {m.senderType === "CUSTOMER"
                            ? m.senderCustomer?.name || selectedTicket.customer.name
                            : m.senderUser?.fullName || m.senderType}
                        </span>
                        <span className="font-mono-metrics">
                          {new Date(m.createdAt).toLocaleTimeString()}
                        </span>
                      </div>
                      <p className="whitespace-pre-wrap text-[13px]">{m.body}</p>
                    </div>
                  ))}

                {/* Violet AI Draft Review Card */}
                {pendingDraft && (
                  <div className="rounded-2xl border border-violet-300 bg-violet-50/80 p-4 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-900">
                        <Sparkles className="h-4 w-4 text-[#7C3AED]" />
                        AI Draft Suggestion (Pending Human Review)
                      </span>
                      <span className="font-mono-metrics text-[11px] font-medium text-violet-700">
                        Confidence {Math.round((selectedTicket.aiConfidence || 0.85) * 100)}%
                      </span>
                    </div>
                    <p className="mt-2.5 whitespace-pre-wrap rounded-xl bg-white p-3.5 text-xs leading-relaxed text-slate-800 ring-1 ring-violet-100">
                      {pendingDraft.body}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleApproveDraft(pendingDraft.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#7C3AED] px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-700"
                      >
                        <UserCheck className="h-3.5 w-3.5" />
                        Approve &amp; Send
                      </button>
                      <button
                        type="button"
                        onClick={() => setReplyBody(pendingDraft.body)}
                        className="rounded-lg border border-violet-300 bg-white px-3 py-1.5 text-xs font-medium text-violet-900 hover:bg-violet-100"
                      >
                        Edit into Composer
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRejectDraft(pendingDraft.id)}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
                      >
                        Discard
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <form onSubmit={handleSendReply} className="border-t border-slate-200 bg-white p-4">
                <div className="mb-2 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsInternalNote(false)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                      !isInternalNote ? "bg-[#4F46E5] text-white" : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    Public Reply
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsInternalNote(true)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                      isInternalNote ? "bg-amber-500 text-white" : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    Internal Note
                  </button>
                </div>
                <div className="flex gap-2">
                  <textarea
                    rows={2}
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                    placeholder={
                      isInternalNote
                        ? "Write private internal staff note..."
                        : "Write reply to customer..."
                    }
                    className={`flex-1 rounded-xl border p-3 text-xs outline-none ${
                      isInternalNote
                        ? "border-amber-300 bg-amber-50/40"
                        : "border-slate-300 focus:border-[#4F46E5]"
                    }`}
                  />
                  <button
                    type="submit"
                    disabled={!replyBody.trim()}
                    className="inline-flex items-center gap-1.5 self-end rounded-xl bg-[#4F46E5] px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Send
                  </button>
                </div>
              </form>
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center text-xs text-slate-500">
              Select a ticket from the queue to inspect AI triage and live messages.
            </div>
          )}
        </section>

        {/* Right Customer & AI Triage Sidebar */}
        {selectedTicket && (
          <aside className="hidden w-72 shrink-0 flex-col space-y-4 border-l border-slate-200 bg-white p-4 xl:flex">
            <div className="rounded-xl border border-slate-200 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Customer Profile
              </p>
              <p className="mt-1.5 text-sm font-semibold text-slate-900">
                {selectedTicket.customer.name}
              </p>
              <p className="font-mono-metrics text-[11px] text-slate-500">
                {selectedTicket.customer.email}
              </p>
              <div className="mt-2 flex items-center gap-2">
                <span className="rounded bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                  {selectedTicket.customer.tier}
                </span>
                {selectedTicket.customer.company && (
                  <span className="text-[11px] text-slate-600">{selectedTicket.customer.company}</span>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-violet-200 bg-violet-50/40 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-violet-700">
                AI Triage Telemetry
              </p>
              <div className="mt-2 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-600">Category</span>
                  <span className="font-semibold text-slate-900">{selectedTicket.category}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Sentiment</span>
                  <span className="font-semibold text-slate-900">{selectedTicket.sentiment}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Confidence</span>
                  <span className="font-mono-metrics font-semibold text-violet-800">
                    {Math.round((selectedTicket.aiConfidence || 0) * 100)}%
                  </span>
                </div>
              </div>
              {selectedTicket.escalationReason && (
                <p className="mt-2 rounded-lg bg-amber-50 p-2 text-[11px] text-amber-800">
                  {selectedTicket.escalationReason}
                </p>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <Clock className="h-3.5 w-3.5" />
                SLA Target
              </div>
              <p className="font-mono-metrics mt-1.5 text-xs text-slate-700">
                FRT Due:{" "}
                {selectedTicket.firstResponseDueAt
                  ? new Date(selectedTicket.firstResponseDueAt).toLocaleTimeString()
                  : "N/A"}
              </p>
            </div>
          </aside>
        )}
      </div>

      {/* Create Ticket Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <form
            onSubmit={handleCreateTicket}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-base font-semibold">Create Ticket &amp; Run AI Triage</h3>
              <button type="button" onClick={() => setShowNewModal(false)}>
                <X className="h-4 w-4 text-slate-500" />
              </button>
            </div>
            <div className="mt-4 space-y-3">
              <input
                type="text"
                required
                placeholder="Customer Name"
                value={newCustName}
                onChange={(e) => setNewCustName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                type="email"
                required
                placeholder="Customer Email"
                value={newCustEmail}
                onChange={(e) => setNewCustEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                type="text"
                required
                placeholder="Subject (e.g. Webhook HTTP 500 timeout retries)"
                value={newSubj}
                onChange={(e) => setNewSubj(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <textarea
                rows={3}
                required
                placeholder="Describe customer issue..."
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#4F46E5] px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Create &amp; Auto-Triage
              </button>
            </div>
          </form>
        </div>
      )}
    </HelpdeskShell>
  );
}
