"use client";

import React, { useEffect, useState } from "react";
import { Clock, ShieldCheck } from "lucide-react";
import HelpdeskShell from "@/components/HelpdeskShell";
import { apiRequest } from "@/lib/api";

interface SlaPolicy {
  id: string;
  name: string;
  priority: string;
  firstResponseMinutes: number;
  resolutionMinutes: number;
}

export default function SlaPage() {
  const [policies, setPolicies] = useState<SlaPolicy[]>([]);
  const [scanMsg, setScanMsg] = useState("");

  const load = () => apiRequest<SlaPolicy[]>("/sla/policies").then(setPolicies);
  useEffect(() => { load(); }, []);

  const handleScan = async () => {
    const res = await apiRequest<{ scanned: number }>("/sla/scan", { method: "PUT" });
    setScanMsg(`SLA scan complete: evaluated ${res.scanned} active SLA windows.`);
  };

  return (
    <HelpdeskShell>
      <div className="mx-auto max-w-5xl space-y-6 p-6 lg:p-8">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-heading text-2xl font-semibold">SLA Target Matrix</h1>
            <p className="mt-1 text-sm text-slate-500">
              Automatic deadline tracking &amp; Socket.IO breach escalation alerts per ticket priority.
            </p>
          </div>
          <button
            type="button"
            onClick={handleScan}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#4F46E5] px-4 py-2 text-xs font-semibold text-white"
          >
            <Clock className="h-4 w-4" />
            Run SLA Breach Sweep
          </button>
        </header>

        {scanMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
            <ShieldCheck className="h-4 w-4" />
            {scanMsg}
          </div>
        )}

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-5 py-3">Policy Name</th>
                <th className="px-5 py-3">Priority</th>
                <th className="px-5 py-3">First Response Target</th>
                <th className="px-5 py-3">Resolution Target</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {policies.map((p) => (
                <tr key={p.id}>
                  <td className="px-5 py-3.5 font-medium text-slate-900">{p.name}</td>
                  <td className="px-5 py-3.5">
                    <span className="rounded bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                      {p.priority}
                    </span>
                  </td>
                  <td className="font-mono-metrics px-5 py-3.5 text-slate-700">
                    {p.firstResponseMinutes} mins
                  </td>
                  <td className="font-mono-metrics px-5 py-3.5 text-slate-700">
                    {p.resolutionMinutes} mins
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
