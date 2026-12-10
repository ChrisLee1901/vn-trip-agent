/** Mọi fetch runtime ngoài LLM đi qua đây. */
export const RUNTIME_HOSTS = ["api.open-meteo.com", "open.er-api.com"];

export async function safeFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const u = new URL(url);
  if (u.protocol !== "https:" || !RUNTIME_HOSTS.includes(u.hostname))
    throw new Error(`host not allowed: ${u.hostname}`);
  return fetch(u, { ...init, redirect: "error" });
}
