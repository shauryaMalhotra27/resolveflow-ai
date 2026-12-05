const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4003";

const TOKEN_KEY = "resolveflow_access_token";
const REFRESH_KEY = "resolveflow_refresh_token";
const USER_KEY = "resolveflow_user";

export interface StaffUser {
  id: string;
  organizationId: string;
  email: string;
  fullName: string;
  role: "ADMIN" | "SUPERVISOR" | "AGENT" | "END_USER";
}

export function getApiBase(): string {
  return API_BASE;
}

export function getStoredAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function getStoredStaffUser(): StaffUser | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as StaffUser;
  } catch {
    return null;
  }
}

export function saveStaffSession(accessToken: string, refreshToken: string, user: StaffUser) {
  window.localStorage.setItem(TOKEN_KEY, accessToken);
  window.localStorage.setItem(REFRESH_KEY, refreshToken);
  window.localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearStaffSession() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(TOKEN_KEY);
  window.localStorage.removeItem(REFRESH_KEY);
  window.localStorage.removeItem(USER_KEY);
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredAccessToken();
  const headers = new Headers(init.headers || {});
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (!(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`${API_BASE}/api/v1${path}`, { ...init, headers });
  if (res.status === 401 && typeof window !== "undefined") {
    clearStaffSession();
    window.location.href = "/login";
    throw new Error("Session expired");
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export async function staffLogin(email: string, password: string): Promise<StaffUser> {
  const res = await fetch(`${API_BASE}/api/v1/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message || "Invalid credentials");
  }
  const data = await res.json();
  saveStaffSession(data.accessToken, data.refreshToken, data.user);
  return data.user as StaffUser;
}
