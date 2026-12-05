import express, {
  type Request,
  type Response,
  type NextFunction,
} from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { fileURLToPath } from "node:url";
import type { Store, Analytics, Filter } from "./contracts.js";
import { eventSchema } from "./contracts.js";
import { hash, secret } from "./security.js";
const uuid = z.string().uuid();
const authBody = z.object({
  email: z
    .string()
    .email()
    .max(254)
    .transform((v) => v.toLowerCase()),
  password: z.string().min(10).max(128),
  workspace: z.string().trim().min(1).max(80).default("My workspace"),
});
const origin = z
  .string()
  .url()
  .refine((v) => {
    try {
      const u = new URL(v);
      return ["http:", "https:"].includes(u.protocol) && u.origin === v;
    } catch {
      return false;
    }
  }, "Use an exact http(s) origin without a trailing slash");
const projectBody = z
  .object({
    workspaceId: uuid,
    name: z.string().trim().min(1).max(80),
    origins: z.array(origin).min(1).max(20),
  })
  .strict();
const filterSchema = z
  .object({
    from: z.string().datetime({ offset: true }),
    to: z.string().datetime({ offset: true }),
    country: z.string().max(64).optional(),
    device: z.enum(["desktop", "mobile", "tablet", "unknown"]).optional(),
    event: z.string().max(100).optional(),
    property: z.string().min(1).max(100).optional(),
    value: z.string().max(1100).optional(),
    page: z.coerce.number().int().min(0).max(10000).default(0),
  })
  .refine(
    (f) =>
      Date.parse(f.to) > Date.parse(f.from) &&
      Date.parse(f.to) - Date.parse(f.from) <= 366 * 86400_000,
    "Select a date range of 1–366 days",
  )
  .refine(
    (f) => !!f.property === (f.value !== undefined),
    "Property key and JSON value are both required",
  )
  .refine((f) => {
    if (f.value === undefined) return true;
    try {
      const v = JSON.parse(f.value);
      return v === null || ["string", "number", "boolean"].includes(typeof v);
    } catch {
      return false;
    }
  }, "Property value must be a JSON scalar");
type AuthedRequest = Request & { userId?: string };
const wrap =
  (
    fn: (
      req: AuthedRequest,
      res: Response,
      next: NextFunction,
    ) => Promise<unknown>,
  ) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
function cookieToken(req: Request) {
  return (
    req.headers.cookie
      ?.split(";")
      .map((s) => s.trim())
      .find((s) => s.startsWith("el_session="))
      ?.slice(11) ?? ""
  );
}
export function createApp(
  store: Store,
  analytics: Analytics,
  config = { webOrigin: "http://localhost:5173", production: false },
) {
  const app = express();
  app.disable("x-powered-by");
  app.use(helmet());
  // Do not trust proxy headers by default. Set trusted proxies explicitly in deployment.
  app.use((req, res, next) => {
    if (
      req.headers.origin === config.webOrigin &&
      !req.path.startsWith("/api/collect")
    ) {
      res.setHeader("Access-Control-Allow-Origin", config.webOrigin);
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.vary("Origin");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");
      res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
    }
    if (req.method === "OPTIONS" && !req.path.startsWith("/api/collect")) {
      res.sendStatus(204);
      return;
    }
    if (
      ["POST", "PUT", "DELETE", "PATCH"].includes(req.method) &&
      !req.path.startsWith("/api/collect") &&
      req.headers.origin &&
      req.headers.origin !== config.webOrigin
    ) {
      res.status(403).json({ error: "Origin rejected" });
      return;
    }
    next();
  });
  app.use(
    express.json({ limit: "512kb", type: ["application/json", "text/plain"] }),
  );
  app.use(
    "/api",
    rateLimit({
      windowMs: 60_000,
      limit: 600,
      standardHeaders: "draft-7",
      legacyHeaders: false,
    }),
  );
  const authLimit = rateLimit({
    windowMs: 15 * 60_000,
    limit: 30,
    standardHeaders: "draft-7",
    legacyHeaders: false,
  });
  app.get("/health/live", (_req, res) => res.json({ status: "ok" }));
  app.get(
    "/health/ready",
    wrap(async (_req, res) => {
      await Promise.all([store.health(), analytics.health()]);
      res.json({ status: "ready" });
    }),
  );
  app.get("/sdk.js", (_req, res) => {
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    res
      .type("application/javascript")
      .sendFile(
        fileURLToPath(
          new URL("../../../packages/sdk/browser.js", import.meta.url),
        ),
      );
  });
  async function signIn(res: Response, userId: string) {
    const token = secret();
    await store.createSession(userId, hash(token));
    res.cookie("el_session", token, {
      httpOnly: true,
      secure: config.production,
      sameSite: "strict",
      path: "/",
      maxAge: 7 * 86400_000,
    });
  }
  app.post(
    "/api/auth/register",
    authLimit,
    wrap(async (req, res) => {
      const body = authBody.parse(req.body);
      const user = await store.register(
        body.email,
        body.password,
        body.workspace,
      );
      await signIn(res, user.id);
      res.status(201).json({ user });
    }),
  );
  app.post(
    "/api/auth/login",
    authLimit,
    wrap(async (req, res) => {
      const body = authBody.parse(req.body),
        user = await store.login(body.email, body.password);
      if (!user) {
        res.status(401).json({ error: "Invalid email or password" });
        return;
      }
      await signIn(res, user.id);
      res.json({ user });
    }),
  );
  const requireAuth = wrap(async (req, res, next) => {
    const session = await store.session(hash(cookieToken(req)));
    if (!session) {
      res.status(401).json({ error: "Sign in required" });
      return;
    }
    req.userId = session.userId;
    next();
  });
  app.post(
    "/api/auth/logout",
    requireAuth,
    wrap(async (req, res) => {
      await store.deleteSession(hash(cookieToken(req)));
      res.clearCookie("el_session", { path: "/" });
      res.sendStatus(204);
    }),
  );
  app.get(
    "/api/me",
    requireAuth,
    wrap(async (req, res) =>
      res.json({
        userId: req.userId,
        workspaces: await store.workspaces(req.userId!),
        projects: await store.projects(req.userId!),
      }),
    ),
  );
  app.post(
    "/api/workspaces",
    requireAuth,
    wrap(async (req, res) => {
      const { name } = z
        .object({ name: z.string().trim().min(1).max(80) })
        .parse(req.body);
      res.status(201).json(await store.createWorkspace(req.userId!, name));
    }),
  );
  app.post(
    "/api/projects",
    requireAuth,
    wrap(async (req, res) => {
      const body = projectBody.parse(req.body),
        key = `el_${secret()}`;
      const project = await store.createProject(
        req.userId!,
        body.workspaceId,
        body.name,
        body.origins,
        hash(key),
      );
      if (!project) {
        res.status(404).json({ error: "Workspace not found" });
        return;
      }
      res.status(201).json({ ...project, key });
    }),
  );
  app.post(
    "/api/projects/:id/key",
    requireAuth,
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.id),
        key = `el_${secret()}`;
      if (!(await store.rotateKey(req.userId!, id, hash(key)))) {
        res.status(404).json({ error: "Project not found" });
        return;
      }
      res.json({ key });
    }),
  );
  app.options("/api/collect", (_req, res) => {
    // Public ingestion uses an explicit project key; never browser cookies.
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("Access-Control-Allow-Methods", "POST,OPTIONS");
    res.sendStatus(204);
  });
  app.post(
    "/api/collect",
    rateLimit({
      windowMs: 60_000,
      limit: 120,
      standardHeaders: "draft-7",
      legacyHeaders: false,
    }),
    wrap(async (req, res) => {
      const body = z
        .object({
          key: z.string().min(20).max(100),
          events: z.array(eventSchema).min(1).max(500),
        })
        .strict()
        .parse(req.body);
      const project = await store.projectByKey(hash(body.key));
      if (!project) {
        res.status(401).json({ error: "Invalid project key" });
        return;
      }
      if (req.headers.origin && !project.origins.includes(req.headers.origin)) {
        res.status(403).json({ error: "Origin rejected" });
        return;
      }
      res.setHeader("Access-Control-Allow-Origin", "*");
      // Normalize offsets before storing timestamps as UTC.
      await analytics.ingest(
        project.id,
        body.events.map((e) => ({
          ...e,
          timestamp: new Date(e.timestamp).toISOString(),
        })),
      );
      res.status(202).json({ accepted: body.events.length });
    }),
  );
  app.get(
    "/api/projects/:id/:report",
    requireAuth,
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.id);
      if (!(await store.project(req.userId!, id))) {
        res.status(404).json({ error: "Project not found" });
        return;
      }
      const now = new Date();
      const f = filterSchema.parse({
        from: new Date(now.getTime() - 30 * 86400_000).toISOString(),
        to: now.toISOString(),
        ...req.query,
      });
      let data: unknown;
      switch (req.params.report) {
        case "overview":
          data = await analytics.overview(id, f as Filter);
          break;
        case "events":
          data = await analytics.events(id, f as Filter, f.page);
          break;
        case "retention":
          data = await analytics.retention(id, f as Filter);
          break;
        case "funnel": {
          const steps = z
            .string()
            .transform((v) => v.split(","))
            .pipe(z.array(z.string().min(1).max(100)).min(2).max(8))
            .parse(req.query.steps ?? "page_view,signup,purchase");
          const window = z.coerce
            .number()
            .int()
            .min(1)
            .max(30 * 86400)
            .parse(req.query.window ?? 7 * 86400);
          data = await analytics.funnel(id, f as Filter, steps, window);
          break;
        }
        default:
          res.status(404).json({ error: "Report not found" });
          return;
      }
      res.json(data);
    }),
  );
  app.use((_req, res) => res.status(404).json({ error: "Not found" }));
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof z.ZodError) {
      res
        .status(400)
        .json({
          error: "Validation failed",
          details: err.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        });
      return;
    }
    const e = err as { code?: string; type?: string; status?: number };
    if (e.code === "23505") {
      res.status(409).json({ error: "Account already exists" });
      return;
    }
    if (e.type === "entity.too.large") {
      res.status(413).json({ error: "Request too large" });
      return;
    }
    if (e.type === "entity.parse.failed") {
      res.status(400).json({ error: "Invalid JSON" });
      return;
    }
    console.error(
      "Request failed",
      err instanceof Error ? err.message : "Unknown error",
    );
    res.status(503).json({ error: "Service unavailable. Please retry." });
  });
  return app;
}
