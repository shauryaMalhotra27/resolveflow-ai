"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, ShieldAlert, Sparkles, Zap } from "lucide-react";
import { staffLogin } from "@/lib/api";

const DEMO_ROLES = [
  { label: "Supervisor", email: "supervisor@acme.resolveflow.io", role: "SUPERVISOR" },
  { label: "Support Admin", email: "admin@acme.resolveflow.io", role: "ADMIN" },
  { label: "Frontline Agent", email: "agent@acme.resolveflow.io", role: "AGENT" },
];

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("supervisor@acme.resolveflow.io");
  const [password, setPassword] = useState("DemoUser123!");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await staffLogin(email, password);
      router.push("/inbox");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      <div className="flex flex-1 flex-col justify-between bg-[#0B1120] p-8 text-white lg:p-14">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#4F46E5]">
            <Zap className="h-5 w-5 text-white" />
          </div>
          <span className="font-heading text-lg font-semibold">ResolveFlow AI</span>
        </div>

        <div className="my-10 max-w-xl">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-500/20 px-3 py-1 text-xs font-medium text-violet-300 ring-1 ring-violet-500/30">
            <Sparkles className="h-3.5 w-3.5" />
            Real-Time Socket.IO Inbox &amp; KB-Cited AI Triage
          </span>
          <h1 className="font-heading mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
            Resolve high-stakes customer tickets faster with verified AI draft replies.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-slate-300">
            Automatically classify urgency and sentiment, enforce live SLA countdowns, require human supervisor approval on refund or security escalations, and sync bidirectional chat with customer widgets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400">
          <Link href="/portal/acme-cloud" className="text-indigo-400 hover:underline">
            Public Customer Portal &rarr;
          </Link>
          <Link href="/widget-demo" className="text-violet-400 hover:underline">
            Interactive Live Chat Widget &rarr;
          </Link>
        </div>
      </div>

      <div className="flex flex-1 items-center justify-center bg-[#F8FAFC] p-6 sm:p-12">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          <h2 className="font-heading text-xl font-semibold text-slate-900">Agent Workspace Sign In</h2>
          <p className="mt-1 text-xs text-slate-500">Acme Cloud SaaS Demo Support Desk</p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="email" className="block text-xs font-medium text-slate-700">
                Agent Email
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[#4F46E5]"
              />
            </div>
            <div>
              <label htmlFor="password" className="block text-xs font-medium text-slate-700">
                Password
              </label>
              <input
                id="password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[#4F46E5]"
              />
            </div>

            {error && (
              <div className="flex items-center gap-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                <ShieldAlert className="h-4 w-4" />
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#4F46E5] px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {loading ? "Signing in..." : "Enter Inbox"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="mt-6 border-t border-slate-200 pt-4">
            <p className="mb-2 text-[11px] font-medium text-slate-500">
              Quick Demo Credentials (Password: DemoUser123!)
            </p>
            <div className="grid gap-1.5">
              {DEMO_ROLES.map((r) => (
                <button
                  key={r.email}
                  type="button"
                  onClick={() => {
                    setEmail(r.email);
                    setPassword("DemoUser123!");
                  }}
                  className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs hover:bg-slate-50"
                >
                  <span className="font-medium text-slate-800">{r.label}</span>
                  <span className="font-mono-metrics text-[11px] text-indigo-700">{r.email}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
