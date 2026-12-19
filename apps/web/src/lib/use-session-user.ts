"use client";

import { useEffect, useState } from "react";
import { getStoredSessionUser, type SessionUser } from "./auth";

// The server and the first client render must agree before reading localStorage.
export function useSessionUser() {
  const [user, setUser] = useState<SessionUser | null | undefined>(undefined);
  useEffect(() => { setUser(getStoredSessionUser()); }, []);
  return user;
}
