"use client";

import React, { useEffect, useState } from "react";
import { BookOpen, Plus } from "lucide-react";
import HelpdeskShell from "@/components/HelpdeskShell";
import { apiRequest } from "@/lib/api";

interface KbArticle {
  id: string;
  title: string;
  summary: string;
  contentMarkdown: string;
  keywords: string[];
  status: string;
  helpfulCount: number;
  category: { id: string; name: string };
}

export default function KbPage() {
  const [articles, setArticles] = useState<KbArticle[]>([]);
  const [categories, setCategories] = useState<Array<{ id: string; name: string }>>([]);
  const [selected, setSelected] = useState<KbArticle | null>(null);
  const [title, setTitle] = useState("");
  const [catId, setCatId] = useState("");
  const [markdown, setMarkdown] = useState("");
  const [keywords, setKeywords] = useState("billing, refund");

  const load = async () => {
    const [arts, cats] = await Promise.all([
      apiRequest<KbArticle[]>("/kb/articles"),
      apiRequest<Array<{ id: string; name: string }>>("/kb/categories"),
    ]);
    setArticles(arts);
    setCategories(cats);
    if (!selected && arts[0]) setSelected(arts[0]);
    if (!catId && cats[0]) setCatId(cats[0].id);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest("/kb/articles", {
      method: "POST",
      body: JSON.stringify({
        categoryId: catId,
        title,
        contentMarkdown: markdown,
        keywords: keywords.split(",").map((k) => k.trim()).filter(Boolean),
        status: "PUBLISHED",
      }),
    });
    setTitle("");
    setMarkdown("");
    await load();
  };

  return (
    <HelpdeskShell>
      <div className="mx-auto max-w-6xl space-y-6 p-6 lg:p-8">
        <header>
          <h1 className="font-heading text-2xl font-semibold">Knowledge Base Grounding Library</h1>
          <p className="mt-1 text-sm text-slate-500">
            Published articles automatically ground ResolveFlow AI ticket draft replies and public Help Center search.
          </p>
        </header>

        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-3 lg:col-span-2">
            {articles.map((art) => (
              <div
                key={art.id}
                onClick={() => setSelected(art)}
                className={`cursor-pointer rounded-2xl border bg-white p-5 transition ${
                  selected?.id === art.id ? "border-[#4F46E5] ring-1 ring-indigo-200" : "border-slate-200"
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-indigo-700">{art.category.name}</span>
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                    {art.status} &bull; {art.helpfulCount} helpful
                  </span>
                </div>
                <h2 className="font-heading mt-1.5 text-base font-semibold text-slate-900">{art.title}</h2>
                <p className="mt-1 text-xs text-slate-600">{art.summary}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {art.keywords.map((kw) => (
                    <span key={kw} className="rounded bg-slate-100 px-2 py-0.5 text-[10px] text-slate-600">
                      #{kw}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-4">
            {selected && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <div className="flex items-center gap-2 text-xs font-semibold text-indigo-700">
                  <BookOpen className="h-4 w-4" />
                  Article Markdown Preview
                </div>
                <pre className="mt-3 whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-700">
                  {selected.contentMarkdown}
                </pre>
              </div>
            )}

            <form onSubmit={handleCreate} className="rounded-2xl border border-slate-200 bg-white p-5">
              <h3 className="text-sm font-semibold">Author New KB Article</h3>
              <div className="mt-3 space-y-2.5">
                <select
                  value={catId}
                  onChange={(e) => setCatId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  placeholder="Article Title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <textarea
                  rows={4}
                  required
                  placeholder="Markdown content..."
                  value={markdown}
                  onChange={(e) => setMarkdown(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  placeholder="Keywords (CSV)"
                  value={keywords}
                  onChange={(e) => setKeywords(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#4F46E5] px-4 py-2 text-xs font-semibold text-white"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Save Article
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </HelpdeskShell>
  );
}
