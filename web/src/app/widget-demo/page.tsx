"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { io } from "socket.io-client";
import { MessageCircle, Send, UserCheck } from "lucide-react";
import { getApiBase } from "@/lib/api";

export default function WidgetDemoPage() {
  const [name, setName] = useState("Elena Ortiz");
  const [email, setEmail] = useState("elena@northstar.io");
  const [widgetToken, setWidgetToken] = useState("");
  const [ticketId, setTicketId] = useState("");
  const [ticketNumber, setTicketNumber] = useState("");
  const [subject, setSubject] = useState("Duplicate charge on card update");
  const [message, setMessage] = useState("We were charged twice for #INV-8821. Can an agent help?");
  const [thread, setThread] = useState<Array<{ id: string; senderType: string; body: string }>>([]);

  useEffect(() => {
    if (!widgetToken || !ticketId) return;
    const sock = io(getApiBase(), {
      auth: { widgetSessionToken: widgetToken },
      transports: ["websocket", "polling"],
    });
    sock.emit("ticket:join", { ticketId });
    sock.on("message:new", ({ message: incoming }) => {
      setThread((prev) =>
        prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming],
      );
    });
    return () => {
      sock.disconnect();
    };
  }, [widgetToken, ticketId]);

  const startWidgetChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const sessRes = await fetch(`${getApiBase()}/api/v1/widget/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        widgetKey: "wk_live_acme_98a7bc21",
        customerEmail: email,
        customerName: name,
      }),
    });
    const sess = await sessRes.json();
    setWidgetToken(sess.widgetSessionToken);

    const tRes = await fetch(`${getApiBase()}/api/v1/widget/tickets`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Widget-Session": sess.widgetSessionToken,
      },
      body: JSON.stringify({ subject, description: message }),
    });
    const ticket = await tRes.json();
    setTicketId(ticket.id);
    setTicketNumber(ticket.ticketNumber);
    setThread(ticket.messages.filter((m: { isInternalNote: boolean }) => !m.isInternalNote));
    setMessage("");
  };

  const sendFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim() || !widgetToken || !ticketId) return;
    await fetch(`${getApiBase()}/api/v1/widget/tickets/${ticketId}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Widget-Session": widgetToken,
      },
      body: JSON.stringify({ body: message }),
    });
    setMessage("");
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F8FAFC] p-6">
      <div className="mb-4 flex w-full max-w-md items-center justify-between text-xs">
        <Link href="/inbox" className="font-medium text-indigo-700 hover:underline">
          &larr; Open Agent Inbox
        </Link>
        <Link href="/portal/acme-cloud" className="font-medium text-slate-600 hover:underline">
          Help Center
        </Link>
      </div>

      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg">
        <div className="flex items-center justify-between bg-[#4F46E5] px-5 py-4 text-white">
          <div className="flex items-center gap-2">
            <MessageCircle className="h-5 w-5" />
            <div>
              <p className="font-heading text-sm font-semibold">Acme Support Widget</p>
              <p className="text-[11px] text-indigo-100">
                {ticketNumber ? `Connected to ${ticketNumber}` : "Live Socket.IO Support Channel"}
              </p>
            </div>
          </div>
          {ticketId && (
            <button
              type="button"
              onClick={() =>
                fetch(`${getApiBase()}/api/v1/widget/tickets/${ticketId}/escalate`, {
                  method: "POST",
                  headers: { "X-Widget-Session": widgetToken },
                })
              }
              className="inline-flex items-center gap-1 rounded-md bg-white/20 px-2 py-1 text-[10px] font-medium"
            >
              <UserCheck className="h-3 w-3" />
              Human Agent
            </button>
          )}
        </div>

        {!ticketId ? (
          <form onSubmit={startWidgetChat} className="space-y-3 p-5">
            <input
              type="text"
              required
              placeholder="Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              type="email"
              required
              placeholder="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              type="text"
              required
              placeholder="Subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <textarea
              rows={3}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="w-full rounded-lg bg-[#4F46E5] px-4 py-2.5 text-xs font-semibold text-white"
            >
              Start Live Support Chat
            </button>
          </form>
        ) : (
          <div className="flex h-96 flex-col">
            <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50 p-4">
              {thread.map((m) => (
                <div
                  key={m.id}
                  className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-xs ${
                    m.senderType === "CUSTOMER"
                      ? "ml-auto bg-[#4F46E5] text-white"
                      : "bg-white text-slate-800 ring-1 ring-slate-200"
                  }`}
                >
                  {m.body}
                </div>
              ))}
            </div>
            <form onSubmit={sendFollowUp} className="flex gap-2 border-t border-slate-200 p-3">
              <input
                type="text"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Type a reply..."
                className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              />
              <button
                type="submit"
                className="rounded-lg bg-[#4F46E5] px-3 py-1.5 text-white"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
