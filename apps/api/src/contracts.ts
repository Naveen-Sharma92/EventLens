import { z } from "zod";
export const eventSchema = z
  .object({
    eventId: z.string().uuid(),
    name: z.string().min(1).max(100),
    userId: z.string().min(1).max(200),
    sessionId: z.string().min(1).max(200),
    timestamp: z
      .string()
      .datetime({ offset: true })
      .refine((v) => {
        const age = Date.now() - Date.parse(v);
        return age >= -300_000 && age <= 366 * 86400_000;
      }, "Timestamp must be within the past year and no more than 5 minutes ahead"),
    country: z.string().max(64).default("Unknown"),
    device: z
      .enum(["desktop", "mobile", "tablet", "unknown"])
      .default("unknown"),
    properties: z
      .record(
        z.string().max(100),
        z.union([
          z.string().max(1000),
          z.number().finite(),
          z.boolean(),
          z.null(),
        ]),
      )
      .refine((v) => Object.keys(v).length <= 30)
      .default({}),
  })
  .strict();
export type EventInput = z.infer<typeof eventSchema>;
export type Project = {
  id: string;
  workspaceId: string;
  name: string;
  origins: string[];
};
export type User = { id: string; email: string };
export type Session = { userId: string };
export type Filter = {
  from: string;
  to: string;
  country?: string;
  device?: string;
  event?: string;
  property?: string;
  value?: string;
};
export interface Store {
  register(email: string, password: string, workspace: string): Promise<User>;
  login(email: string, password: string): Promise<User | null>;
  createSession(userId: string, hash: string): Promise<void>;
  session(hash: string): Promise<Session | null>;
  deleteSession(hash: string): Promise<void>;
  workspaces(userId: string): Promise<{ id: string; name: string }[]>;
  createWorkspace(
    userId: string,
    name: string,
  ): Promise<{ id: string; name: string }>;
  projects(userId: string): Promise<Project[]>;
  project(userId: string, projectId: string): Promise<Project | null>;
  createProject(
    userId: string,
    workspaceId: string,
    name: string,
    origins: string[],
    keyHash: string,
  ): Promise<Project | null>;
  projectByKey(hash: string): Promise<Project | null>;
  rotateKey(userId: string, projectId: string, hash: string): Promise<boolean>;
  health(): Promise<void>;
}
export interface Analytics {
  ingest(projectId: string, events: EventInput[]): Promise<void>;
  overview(projectId: string, f: Filter): Promise<unknown>;
  events(projectId: string, f: Filter, page: number): Promise<unknown>;
  funnel(
    projectId: string,
    f: Filter,
    steps: string[],
    window: number,
  ): Promise<unknown>;
  retention(projectId: string, f: Filter): Promise<unknown>;
  health(): Promise<void>;
}
