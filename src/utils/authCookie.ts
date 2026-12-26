export const AUTH_COOKIE_NAME = "moods_session";

export interface AuthSessionCookie {
  userId: string;
  roleId: number;
  locationId?: string;
}

export function setAuthSessionCookie(session: AuthSessionCookie) {
  if (typeof document === "undefined") return;
  const payload = JSON.stringify({
    u: session.userId || "",
    r: Number(session.roleId) || 3,
    l: session.locationId || "",
  });
  const encoded = encodeURIComponent(payload);
  const maxAge = 60 * 60 * 24 * 30; // 30 days
  const secure = typeof window !== "undefined" && window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${AUTH_COOKIE_NAME}=${encoded}; Path=/; Max-Age=${maxAge}; SameSite=Lax${secure}`;
}

export function clearAuthSessionCookie() {
  if (typeof document === "undefined") return;
  const secure = typeof window !== "undefined" && window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${AUTH_COOKIE_NAME}=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax${secure}`;
}

export function parseAuthSessionCookie(rawValue?: string | null): AuthSessionCookie | null {
  if (!rawValue) return null;
  try {
    const decoded = decodeURIComponent(rawValue);
    const parsed = JSON.parse(decoded);
    const roleId = Number(parsed?.r);
    const userId = typeof parsed?.u === "string" ? parsed.u : "";
    if (!userId || (roleId !== 1 && roleId !== 2 && roleId !== 3)) {
      return null;
    }
    return {
      userId,
      roleId,
      locationId: typeof parsed?.l === "string" ? parsed.l : "",
    };
  } catch {
    return null;
  }
}
