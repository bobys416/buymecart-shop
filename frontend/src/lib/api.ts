export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ??
  (typeof window !== "undefined" &&
  window.location.hostname !== "localhost" &&
  window.location.hostname !== "127.0.0.1"
    ? ""
    : "http://127.0.0.1:8000");

export function mediaUrl(path?: string | null): string {
  if (!path) return "/buymecart-icon.jpg";
  if (path.startsWith("http://") || path.startsWith("https://") || path.startsWith("/buymecart")) {
    return path;
  }
  return `${API_BASE}${path}`;
}

export function isVideoMedia(path?: string | null): boolean {
  if (!path) return false;
  const lower = path.toLowerCase();
  return lower.includes("kind=video") || /\.(mp4|webm|mov|m4v)(\?|$)/.test(lower);
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      detail = data.detail || detail;
    } catch {
      // ignore json parse error
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}
