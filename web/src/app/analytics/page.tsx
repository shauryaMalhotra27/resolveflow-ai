"use client";

import React, { useEffect, useState } from "react";
import { Activity, Coins, ShieldCheck, Ticket } from "lucide-react";
import HelpdeskShell from "@/components/HelpdeskShell";
import { apiRequest } from "@/lib/api";

interface Overview {
  totalTickets: number;
  escalatedTickets: number;
  frtSlaCompliancePct: number;
  avgCsat: number;
  aiRuns: number;
  totalAiTokens: number;
  totalAiCostUsd: number;
  byCategory: Array<{ name: string; count: number }>;
}

interface AiLog {
  id: string;
  taskType: string;
  provider: string;
  model: string;
  promptVersion: string;
  confidence: number;
  citationsVerified: boolean;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  ticket?: { ticketNumber: string; subject: string } | null;
}

export default function AnalyticsPage() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [logs, setLogs] = useState<AiLog[]>([]);

  useEffect(() => {
    Promise.all([
      apiRequest<Overview>("/analytics/overview"),
      apiRequest<AiLog[]>("/analytics/ai-logs"),
    ]).then(([ov, lg]) => {
      setOverview(ov);
      setLogs(lg);
    });
  }, []);

  return (
    <HelpdeskShell>
      <div className="mx-auto max-w-6xl space-y-6 p-6 lg:p-8">
        <header>
          <h1 className="font-heading text-2xl font-semibold">Helpdesk Telemetry &amp; AI Governance</h1>
          <p className="mt-1 text-sm text-slate-500">
            SLA adherence, CSAT quality, category distribution, and auditable prompt telemetry.
          </p>
        </header>

        {overview && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Total Tickets</span>
                <Ticket className="h-4 w-4 text-indigo-600" />
              </div>
              <p className="font-mono-metrics mt-2 text-2xl font-semibold">{overview.totalTickets}</p>
              <p className="mt-1 text-xs text-amber-700">{overview.escalatedTickets} escalated to human</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>FRT SLA Compliance</span>
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
              </div>
              <p className="font-mono-metrics mt-2 text-2xl font-semibold">
                {overview.frtSlaCompliancePct}%
              </p>
              <p className="mt-1 text-xs text-slate-500">Within priority FRT target</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Customer Satisfaction</span>
                <Activity className="h-4 w-4 text-violet-600" />
              </div>
              <p className="font-mono-metrics mt-2 text-2xl font-semibold">{overview.avgCsat} / 5.0</p>
              <p className="mt-1 text-xs text-slate-500">Verified CSAT ratings</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>AI Triage &amp; Draft Runs</span>
                <Coins className="h-4 w-4 text-amber-600" />
              </div>
              <p className="font-mono-metrics mt-2 text-2xl font-semibold">{overview.aiRuns}</p>
              <p className="mt-1 text-xs text-slate-500">
                {overview.totalAiTokens.toLocaleString()} tok (${overview.totalAiCostUsd})
              </p>
            </div>
          </div>
        )}

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">AI Interaction Governance Log</h2>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Ticket</th>
                <th className="px-4 py-3">Task / Prompt</th>
                <th className="px-4 py-3">Provider</th>
                <th className="px-4 py-3">Confidence</th>
                <th className="px-4 py-3">Citations</th>
                <th className="px-4 py-3">Latency</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((log) => (
                <tr key={log.id}>
                  <td className="font-mono-metrics px-4 py-3 font-semibold text-indigo-700">
                    {log.ticket?.ticketNumber || "-"}
                  </td>
                  <td className="px-4 py-3">
                    <span className="font-medium text-slate-900">{log.taskType}</span>{" "}
                    <span className="font-mono-metrics text-[11px] text-slate-500">{log.promptVersion}</span>
                  </td>
                  <td className="font-mono-metrics px-4 py-3 text-slate-600">{log.provider}</td>
                  <td className="font-mono-metrics px-4 py-3 text-slate-800">
                    {Math.round(log.confidence * 100)}%
                  </td>
                  <td className="px-4 py-3 text-emerald-700">
                    {log.citationsVerified ? "Verified" : "Unverified"}
                  </td>
                  <td className="font-mono-metrics px-4 py-3 text-slate-500">{log.latencyMs}ms</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </HelpdeskShell>
  );
}
