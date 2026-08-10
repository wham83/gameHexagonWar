const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:4000";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function readResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const body = await response.json().catch(() => ({ error: response.statusText }));
    throw new ApiError(response.status, body.error ?? response.statusText);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

function csrfToken() {
  const prefix = "hex_war_csrf=";
  const value = document.cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith(prefix));
  return value ? decodeURIComponent(value.slice(prefix.length)) : undefined;
}

function mutationHeaders() {
  const token = csrfToken();
  return { "Content-Type": "application/json", ...(token ? { "X-CSRF-Token": token } : {}) };
}

export async function apiGet<T>(path: string): Promise<T> {
  return readResponse<T>(await fetch(`${API_BASE_URL}${path}`, { credentials: "include" }));
}

export async function apiPost<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: "POST",
    headers: mutationHeaders(),
    credentials: "include",
    body: body ? JSON.stringify(body) : undefined,
  });
  return readResponse<T>(response);
}

export async function apiDelete<T>(path: string): Promise<T> {
  return readResponse<T>(await fetch(`${API_BASE_URL}${path}`, { method: "DELETE", headers: mutationHeaders(), credentials: "include" }));
}
