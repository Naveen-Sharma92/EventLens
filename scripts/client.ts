export const base = process.env.API_URL ?? "http://localhost:3001";
export const email = process.env.DEMO_EMAIL ?? "demo@eventlens.local";
export const password = process.env.DEMO_PASSWORD ?? "EventLens-demo-2026!";
export class Client {
  cookie = "";
  async request<T = any>(path: string, body?: unknown): Promise<T> {
    const r = await fetch(base + path, {
      headers: {
        "Content-Type": "application/json",
        ...(this.cookie ? { Cookie: this.cookie } : {}),
      },
      method: body === undefined ? "GET" : "POST",
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    });
    const cookie = r.headers.get("set-cookie");
    if (cookie) this.cookie = cookie.split(";")[0]!;
    const text = await r.text();
    const result = text ? JSON.parse(text) : null;
    if (!r.ok)
      throw Object.assign(
        new Error(`${r.status} ${path}: ${JSON.stringify(result)}`),
        { status: r.status },
      );
    return result as T;
  }
  async login() {
    await this.request("/api/auth/login", { email, password });
  }
  async register() {
    try {
      await this.request("/api/auth/register", {
        email,
        password,
        workspace: "Demo studio",
      });
    } catch (e) {
      if ((e as { status: number }).status !== 409) throw e;
      await this.login();
    }
  }
}
export function random(seed = 42) {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
