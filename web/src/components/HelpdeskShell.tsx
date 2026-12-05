"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { io } from "socket.io-client";
import {
  BarChart3,
  BookOpen,
  Clock,
  Globe,
  Inbox,
  LogOut,
  MessageCircle,
  Settings,
  Zap,
} from "lucide-react";
import {
  clearStaffSession,
  getApiBase,
  getStoredAccessToken,
  getStoredStaffUser,
  type StaffUser,
} from "@/lib/api";

const NAV_LINKS = [
  { href: "/inbox", label: "Inbox", icon: Inbox },
  { href: "/kb", label: "Knowledge Base", icon: BookOpen },
  { href: "/sla", label: "SLA Policies", icon: Clock },
  { href: "/analytics", label: "Analytics & AI", icon: BarChart3 },
  { href: "/settings", label: "Team & Governance", icon: Settings },
];

export default function HelpdeskShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<StaffUser | null>(null);
  const [wsConnected, setWsConnected] = useState(false);

  useEffect(() => {
    const u = getStoredStaffUser();
    const token = getStoredAccessToken();
    if (!u || !token) {
      router.replace("/login");
      return;
    }
    setUser(u);

    const sock = io(getApiBase(), {
      auth: { token },
      transports: ["websocket", "polling"],
    });
    sock.on("connect", () => setWsConnected(true));
    sock.on("disconnect", () => setWsConnected(false));

    return () => {
      sock.disconnect();
    };
  }, [router]);

  const handleLogout = () => {
    clearStaffSession();
    router.replace("/login");
  };

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-xs font-medium text-slate-500">
        Connecting to ResolveFlow AI Workspace...
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-[#F8FAFC] text-slate-900">
      <aside className="hidden w-60 shrink-0 flex-col border-r border-slate-800 bg-[#0B1120] text-slate-100 lg:flex">
        <div className="flex h-15 items-center justify-between border-b border-slate-800 px-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#4F46E5] text-white">
              <Zap className="h-4 w-4" />
            </div>
            <div>
              <p className="font-heading text-sm font-semibold text-white">ResolveFlow AI</p>
              <p className="text-[11px] text-slate-400">Acme Cloud SaaS</p>
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Agent Workspace">
          {NAV_LINKS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition ${
                  active
                    ? "bg-[#4F46E5] text-white"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </Link>
            );
          })}

          <div className="my-3 border-t border-slate-800 pt-3">
            <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Customer Surfaces
            </p>
            <Link
              href="/portal/acme-cloud"
              className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              <Globe className="h-4 w-4" />
              Help Center Portal
            </Link>
            <Link
              href="/widget-demo"
              className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              <MessageCircle className="h-4 w-4" />
              Live Chat Widget
            </Link>
          </div>
        </nav>

        <div className="space-y-2.5 border-t border-slate-800 p-4">
          <div className="flex items-center justify-between rounded-lg bg-slate-900 px-3 py-2 text-[11px]">
            <span className="text-slate-400">Socket.IO</span>
            <span className="inline-flex items-center gap-1.5 font-medium text-emerald-400">
              <span
                className={`h-2 w-2 rounded-full ${wsConnected ? "bg-emerald-400" : "bg-amber-400"}`}
              />
              {wsConnected ? "Live Connected" : "Connecting"}
            </span>
          </div>

          <div className="flex items-center justify-between">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-white">{user.fullName}</p>
              <p className="truncate text-[10px] text-slate-400">{user.role}</p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Sign Out"
              className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      <main className="min-w-0 flex-1">{children}</main>
    </div>
  );
}
