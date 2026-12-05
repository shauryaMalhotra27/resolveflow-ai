"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { BookOpen, Search, ThumbsUp, Zap } from "lucide-react";
import { getApiBase } from "@/lib/api";

export default function PublicPortalPage() {
  const params = useParams<{ orgSlug: string }>();
  const orgSlug = params.orgSlug || "acme-cloud";
  const [query, setQuery] = useState("");
  const [portalData, setPortalData] = useState<{
    organization: { name: string };
    articles: Array<{
      id: string;
      title: string;
      summary: string;
      helpfulCount: number;
      category: { name: string };
    }>;
  } | null>(null);
  const [subj, setSubj] = useState("");
  const [desc, setDesc] = useState("");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [submittedKey, setSubmittedKey] = useState("");

  const loadPortal = async (q = "") => {
    const res = await fetch(
      `${getApiBase()}/api/v1/portal/${orgSlug}/kb${q ? `?q=${encodeURIComponent(q)}` : ""}`,
    );
    if (res.ok) setPortalData(await res.json());
  };

  useEffect(() => {
    loadPortal();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orgSlug]);

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch(`${getApiBase()}/api/v1/portal/${orgSlug}/tickets`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        subject: subj,
        description: desc,
        customerEmail: email,
        customerName: name,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setSubmittedKey(data.ticketNumber);
      setSubj("");
      setDesc("");
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      <header className="bg-[#0B1120] px-6 py-10 text-white">
        <div className="mx-auto max-w-4xl">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Zap className="h-5 w-5 text-indigo-400" />
              <span className="font-heading text-base font-semibold">
                {portalData?.organization.name || "Acme Cloud"} Help Center
              </span>
            </div>
            <Link href="/widget-demo" className="text-xs text-indigo-300 hover:underline">
              Open Live Chat Widget &rarr;
            </Link>
          </div>
          <h1 className="font-heading mt-6 text-3xl font-bold">How can we help you today?</h1>
          <div className="mt-4 flex items-center gap-2 rounded-xl bg-white p-2 text-slate-900">
            <Search className="ml-2 h-4 w-4 text-slate-400" />
            <input
              type="search"
              placeholder="Search billing refunds, webhook retries, SAML SSO..."
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                loadPortal(e.target.value);
              }}
              className="w-full px-2 py-1.5 text-sm outline-none"
            />
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-4xl gap-8 px-6 py-10 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <h2 className="font-heading text-lg font-semibold">Published Guides</h2>
          {portalData?.articles.map((art) => (
            <div key={art.id} className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1 font-medium text-indigo-700">
                  <BookOpen className="h-3.5 w-3.5" />
                  {art.category.name}
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    await fetch(
                      `${getApiBase()}/api/v1/portal/${orgSlug}/kb/${art.id}/helpful`,
                      { method: "POST" },
                    );
                    loadPortal(query);
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-50"
                >
                  <ThumbsUp className="h-3 w-3" /> Helpful ({art.helpfulCount})
                </button>
              </div>
              <h3 className="mt-2 font-semibold text-slate-900">{art.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">{art.summary}</p>
            </div>
          ))}
        </div>

        <form onSubmit={handleSubmitTicket} className="h-fit rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="font-heading text-base font-semibold">Submit Support Request</h2>
          <div className="mt-4 space-y-3">
            <input
              type="text"
              required
              placeholder="Your Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              type="email"
              required
              placeholder="Work Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              type="text"
              required
              placeholder="Subject"
              value={subj}
              onChange={(e) => setSubj(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <textarea
              rows={4}
              required
              placeholder="How can our support engineers help?"
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="w-full rounded-lg bg-[#4F46E5] px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Submit Request
            </button>
            {submittedKey && (
              <p className="rounded-lg bg-emerald-50 p-2 text-xs font-medium text-emerald-700">
                Ticket {submittedKey} created &amp; triaged!
              </p>
            )}
          </div>
        </form>
      </main>
    </div>
  );
}
