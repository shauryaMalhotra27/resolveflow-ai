"use client";

import React, { useEffect, useState } from "react";
import HelpdeskShell from "@/components/HelpdeskShell";
import { apiRequest } from "@/lib/api";

export default function SettingsPage() {
  const [team, setTeam] = useState<Array<{
    id: string;
    fullName: string;
    email: string;
    role: string;
    isOnline: boolean;
    maxConcurrentTickets: number;
    activeTicketCount: number;
  }>>([]);
  const [threshold, setThreshold] = useState(0.72);
  const [autoTriage, setAutoTriage] = useState(true);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    apiRequest<typeof team>("/team").then(setTeam);
    apiRequest<{ aiConfidenceThreshold: number; aiAutoTriageEnabled: boolean }>("/organization")
      .then((org) => {
        if (org) {
          setThreshold(org.aiConfidenceThreshold);
          setAutoTriage(org.aiAutoTriageEnabled);
        }
      })
      .catch(() => {});
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest("/organization", {
      method: "PATCH",
      body: JSON.stringify({ aiConfidenceThreshold: threshold, aiAutoTriageEnabled: autoTriage }),
    });
    setSaved(true);
  };

  return (
    <HelpdeskShell>
      <div className="mx-auto max-w-5xl space-y-6 p-6 lg:p-8">
        <header>
          <h1 className="font-heading text-2xl font-semibold">Team Roster &amp; AI Governance</h1>
          <p className="mt-1 text-sm text-slate-500">
            Configure human escalation confidence thresholds and monitor active agent workload caps.
          </p>
        </header>

        <form onSubmit={handleSave} className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">AI Guardrail Thresholds</h2>
          <div className="mt-4 flex flex-wrap items-center gap-6">
            <label className="flex items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={autoTriage}
                onChange={(e) => setAutoTriage(e.target.checked)}
              />
              Enable Auto-Triage &amp; Draft Generation
            </label>
            <div className="flex items-center gap-3 text-xs">
              <span>Min Confidence ({Math.round(threshold * 100)}%)</span>
              <input
                type="range"
                min={0.5}
                max={0.95}
                step={0.01}
                value={threshold}
                onChange={(e) => setThreshold(Number(e.target.value))}
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-[#4F46E5] px-4 py-2 text-xs font-semibold text-white"
            >
              Save Policy
            </button>
          </div>
          {saved && <p className="mt-2 text-xs text-emerald-700">Organization governance updated.</p>}
        </form>

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Agent</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Presence</th>
                <th className="px-4 py-3">Active Capacity</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {team.map((m) => (
                <tr key={m.id}>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900">{m.fullName}</p>
                    <p className="font-mono-metrics text-[11px] text-slate-500">{m.email}</p>
                  </td>
                  <td className="px-4 py-3">{m.role}</td>
                  <td className="px-4 py-3 text-emerald-700">{m.isOnline ? "Online" : "Offline"}</td>
                  <td className="font-mono-metrics px-4 py-3">
                    {m.activeTicketCount} / {m.maxConcurrentTickets}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </HelpdeskShell>
  );
}
