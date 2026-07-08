/** 小程序 web-view 内 H5 会话：Cookie 可能不可用，用 sessionStorage 存 JWT */
const KEY = "qy:mp_jwt";

export function setMpJwt(token: string): void {
  if (typeof window === "undefined") return;
  sessionStorage.setItem(KEY, token);
}

export function getMpJwt(): string | null {
  if (typeof window === "undefined") return null;
  return sessionStorage.getItem(KEY);
}

export function clearMpJwt(): void {
  if (typeof window === "undefined") return;
  sessionStorage.removeItem(KEY);
}
