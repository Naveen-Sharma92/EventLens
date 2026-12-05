import { randomUUID } from "node:crypto";
import type {
  Store,
  Project,
  User,
  Session,
  Analytics,
  EventInput,
} from "../src/contracts.js";
import { passwordHash, passwordMatches } from "../src/security.js";
export class MemoryStore implements Store {
  users = new Map<string, User & { password: string }>();
  sessions = new Map<string, Session>();
  spaces = new Map<string, { id: string; name: string; owner: string }>();
  items = new Map<string, Project & { keyHash: string }>();
  async register(email: string, password: string, workspace: string) {
    if (this.users.has(email))
      throw Object.assign(new Error("duplicate"), { code: "23505" });
    const u = {
      id: randomUUID(),
      email,
      password: await passwordHash(password),
    };
    this.users.set(email, u);
    await this.createWorkspace(u.id, workspace);
    return { id: u.id, email };
  }
  async login(email: string, password: string) {
    const u = this.users.get(email);
    return u && (await passwordMatches(password, u.password))
      ? { id: u.id, email }
      : null;
  }
  async createSession(userId: string, hash: string) {
    this.sessions.set(hash, { userId });
  }
  async session(hash: string) {
    return this.sessions.get(hash) ?? null;
  }
  async deleteSession(hash: string) {
    this.sessions.delete(hash);
  }
  async workspaces(userId: string) {
    return [...this.spaces.values()]
      .filter((w) => w.owner === userId)
      .map(({ id, name }) => ({ id, name }));
  }
  async createWorkspace(userId: string, name: string) {
    const w = { id: randomUUID(), name, owner: userId };
    this.spaces.set(w.id, w);
    return { id: w.id, name };
  }
  async projects(userId: string) {
    return [...this.items.values()]
      .filter((p) => this.spaces.get(p.workspaceId)?.owner === userId)
      .map(({ keyHash, ...p }) => p);
  }
  async project(userId: string, id: string) {
    return (await this.projects(userId)).find((p) => p.id === id) ?? null;
  }
  async createProject(
    userId: string,
    workspaceId: string,
    name: string,
    origins: string[],
    keyHash: string,
  ) {
    if (this.spaces.get(workspaceId)?.owner !== userId) return null;
    const p = { id: randomUUID(), workspaceId, name, origins, keyHash };
    this.items.set(p.id, p);
    const { keyHash: _, ...publicProject } = p;
    return publicProject;
  }
  async projectByKey(hash: string) {
    const p = [...this.items.values()].find((p) => p.keyHash === hash);
    return p ?? null;
  }
  async rotateKey(userId: string, id: string, hash: string) {
    if (!(await this.project(userId, id))) return false;
    this.items.get(id)!.keyHash = hash;
    return true;
  }
  async health() {}
}
export class RecordingAnalytics implements Analytics {
  writes: { projectId: string; events: EventInput[] }[] = [];
  reads: string[] = [];
  async ingest(projectId: string, events: EventInput[]) {
    this.writes.push({ projectId, events });
  }
  async overview(id: string) {
    this.reads.push(id);
    return { ok: true };
  }
  async events(id: string) {
    this.reads.push(id);
    return { ok: true };
  }
  async funnel(id: string) {
    this.reads.push(id);
    return { ok: true };
  }
  async retention(id: string) {
    this.reads.push(id);
    return { ok: true };
  }
  async health() {}
}
export function fixtureEvent(overrides: Partial<EventInput> = {}): EventInput {
  return {
    eventId: randomUUID(),
    name: "page_view",
    userId: "visitor-1",
    sessionId: "session-1",
    timestamp: new Date().toISOString(),
    country: "India",
    device: "desktop",
    properties: { plan: "pro" },
    ...overrides,
  };
}
