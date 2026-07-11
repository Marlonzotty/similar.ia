"use client";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: "admin" | "reviewer" | "client";
  credits: number;
  emailVerified: boolean;
};

const TOKEN_KEY = "similiaria.session-token";
const USER_KEY = "similiaria.session-user";

export function getStoredSessionToken() {
  if (typeof window === "undefined") {
    return null;
  }

  return window.localStorage.getItem(TOKEN_KEY);
}

export function getStoredSessionUser() {
  if (typeof window === "undefined") {
    return null;
  }

  const rawUser = window.localStorage.getItem(USER_KEY);

  if (!rawUser) {
    return null;
  }

  try {
    return JSON.parse(rawUser) as SessionUser;
  } catch {
    window.localStorage.removeItem(USER_KEY);
    return null;
  }
}

export function storeSession(token: string, user: SessionUser) {
  window.localStorage.setItem(TOKEN_KEY, token);
  window.localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function updateStoredSessionCredits(credits: number) {
  if (typeof window === "undefined") {
    return;
  }

  const user = getStoredSessionUser();
  if (user) {
    window.localStorage.setItem(USER_KEY, JSON.stringify({ ...user, credits }));
  }
}

export function clearStoredSession() {
  if (typeof window === "undefined") {
    return;
  }

  window.localStorage.removeItem(TOKEN_KEY);
  window.localStorage.removeItem(USER_KEY);
}
