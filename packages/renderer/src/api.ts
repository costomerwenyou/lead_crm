// Central API URL — injected via VITE_API_URL; never hardcode localhost in source
export const API_URL = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '');

export function authHeaders(token: string) {
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
}

export async function apiFetch(path: string, token: string, options?: RequestInit) {
  if (!API_URL) throw new Error('VITE_API_URL is not configured.');
  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: { ...authHeaders(token), ...(options?.headers ?? {}) },
  });
  if (res.status === 401) window.dispatchEvent(new Event('auth:unauthorized'));
  if (!res.ok) {
    const body = await res.json().catch(() => ({ message: 'Request failed' }));
    throw new Error(body.message ?? 'Request failed');
  }
  return res.json();
}
