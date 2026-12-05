import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Activity,
  BarChart3,
  Braces,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Filter,
  Fingerprint,
  Layers3,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Users,
  Waypoints,
  Zap,
} from "lucide-react";
type Project = {
  id: string;
  workspaceId: string;
  name: string;
  origins: string[];
};
type Me = {
  userId: string;
  workspaces: { id: string; name: string }[];
  projects: Project[];
};
type Tab = "Overview" | "Events" | "Funnels" | "Retention" | "Setup";
type Overview = {
  totals: {
    events: number;
    users: number;
    sessions: number;
    conversion: number;
    purchasers: number;
  };
  series: { day: string; events: number; users: number }[];
  topEvents: { name: string; events: number; users: number }[];
};
type EventRow = {
  eventId: string;
  timestamp: string;
  name: string;
  userId: string;
  sessionId: string;
  country: string;
  device: string;
  properties: Record<string, unknown>;
};
type Events = {
  rows: EventRow[];
  total: number;
  page: number;
  names: string[];
};
type Funnel = {
  steps: { name: string; users: number; conversion: number; dropOff: number }[];
};
type Retention = {
  definition: string;
  rows: {
    cohort: string;
    size: number;
    d1: number;
    d7: number;
    d14: number;
    d28: number;
  }[];
};
const icons = {
  Overview: BarChart3,
  Events: Activity,
  Funnels: Waypoints,
  Retention: Users,
  Setup: Code2,
};
const count = (v: number | string) => Number(v).toLocaleString();
const date = (offset = 0) =>
  new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
async function api<T>(
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const res = await fetch("/api" + path, {
    credentials: "include",
    signal,
    ...(body !== undefined
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  if (res.status === 204) return undefined as T;
  const result = await res.json();
  if (!res.ok)
    throw new Error(
      result.details?.map((x: { message: string }) => x.message).join(". ") ||
        result.error ||
        "Request failed",
    );
  return result;
}
function Logo() {
  return (
    <div className="logo">
      <span className="logo-mark">
        <Layers3 size={22} />
      </span>
      eventlens<span className="beta">BETA</span>
    </div>
  );
}
function Auth({ onSuccess }: { onSuccess: () => void }) {
  const [register, setRegister] = useState(true),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(e.currentTarget);
    try {
      await api(
        `/auth/${register ? "register" : "login"}`,
        Object.fromEntries(form),
      );
      onSuccess();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="auth">
      <section className="auth-story">
        <Logo />
        <div>
          <span className="eyebrow">KNOW WHAT MOVES YOUR PRODUCT</span>
          <h1>
            Every event.
            <br />A clearer picture.
          </h1>
          <p>
            Follow the journey from first visit to lasting value. Your product’s
            story, all in one place.
          </p>
          <div className="story-lines">
            <div />
            <div />
            <div />
            <div />
            <div />
            <div />
            <div />
          </div>
          <span className="story-caption">Collect · Explore · Understand</span>
        </div>
        <span className="auth-foot">
          Independent product analytics, built for curious teams.
        </span>
      </section>
      <section className="auth-form">
        <div className="form-card">
          <span className="eyebrow">WELCOME TO EVENTLENS</span>
          <h2>
            {register ? "Make your next insight." : "Good to see you again."}
          </h2>
          <p>
            {register
              ? "Create your workspace to start understanding your users."
              : "Sign in to your product workspace."}
          </p>
          <form onSubmit={submit}>
            <label>
              Email address
              <input
                type="email"
                name="email"
                placeholder="you@company.com"
                required
                autoComplete="email"
              />
            </label>
            <label>
              Password
              <input
                type="password"
                name="password"
                minLength={10}
                maxLength={128}
                placeholder="At least 10 characters"
                required
                autoComplete={register ? "new-password" : "current-password"}
              />
            </label>
            {register && (
              <label>
                Workspace name
                <input
                  name="workspace"
                  placeholder="Acme Studio"
                  required
                  maxLength={80}
                />
              </label>
            )}
            {error && (
              <div className="error" role="alert">
                {error}
              </div>
            )}
            <button className="primary" disabled={busy}>
              {busy
                ? "Please wait…"
                : register
                  ? "Create workspace"
                  : "Sign in"}
            </button>
          </form>
          <p className="auth-switch">
            {register ? "Already have an account?" : "New to EventLens?"}{" "}
            <button
              className="text-button"
              onClick={() => {
                setRegister(!register);
                setError("");
              }}
            >
              {register ? "Sign in" : "Create an account"}
            </button>
          </p>
        </div>
      </section>
    </div>
  );
}
function Chart({
  series,
  from,
  to,
}: {
  series: Overview["series"];
  from: string;
  to: string;
}) {
  const [metric, setMetric] = useState<"events" | "users">("events");
  const data = useMemo(() => {
    const byDay = new Map(series.map((r) => [r.day, r]));
    const out = [];
    for (let t = Date.parse(from); t < Date.parse(to); t += 86400000) {
      const day = new Date(t).toISOString().slice(0, 10);
      out.push({
        day,
        events: Number(byDay.get(day)?.events ?? 0),
        users: Number(byDay.get(day)?.users ?? 0),
      });
    }
    return out;
  }, [series, from, to]);
  const max = Math.max(1, ...data.map((d) => d[metric])),
    width = 900,
    height = 220,
    left = 52,
    bottom = 185;
  const x = (i: number) =>
      left + (i / Math.max(1, data.length - 1)) * (width - left - 20),
    y = (v: number) => bottom - (v / max) * 155;
  const points = data.map((d, i) => `${x(i)},${y(d[metric])}`).join(" ");
  return (
    <section className="card chart-card">
      <div className="card-heading">
        <div>
          <h3>Activity over time</h3>
          <p>Your product’s daily pulse · UTC</p>
        </div>
        <div className="segmented">
          <button
            className={metric === "events" ? "selected" : ""}
            onClick={() => setMetric("events")}
          >
            Events
          </button>
          <button
            className={metric === "users" ? "selected" : ""}
            onClick={() => setMetric("users")}
          >
            Users
          </button>
        </div>
      </div>
      <div className="chart">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`Daily ${metric}, ${from} to ${to}`}
        >
          <defs>
            <linearGradient id="area" x1="0" x2="0" y1="0" y2="1">
              <stop stopColor="#42a779" stopOpacity=".2" />
              <stop offset="1" stopColor="#42a779" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[0, 0.25, 0.5, 0.75, 1].map((n) => (
            <g key={n}>
              <line
                x1={left}
                x2={width - 20}
                y1={y(n * max)}
                y2={y(n * max)}
                stroke="#e5ebe7"
                strokeDasharray="3 4"
              />
              <text x={left - 12} y={y(n * max) + 4} textAnchor="end">
                {count(Math.round(n * max))}
              </text>
            </g>
          ))}
          {data.length > 0 && (
            <>
              <polygon
                fill="url(#area)"
                points={`${left},${bottom} ${points} ${x(data.length - 1)},${bottom}`}
              />
              <polyline
                fill="none"
                stroke="#25845a"
                strokeWidth="3"
                strokeLinejoin="round"
                points={points}
              />
              {data.map((d, i) => (
                <circle
                  key={d.day}
                  cx={x(i)}
                  cy={y(d[metric])}
                  r="5"
                  fill="#25845a"
                  opacity="0"
                  className="chart-point"
                >
                  <title>
                    {d.day}: {count(d[metric])} {metric}
                  </title>
                </circle>
              ))}
            </>
          )}
          {data
            .filter(
              (_, i) =>
                i === 0 ||
                i === data.length - 1 ||
                i % Math.max(1, Math.floor(data.length / 5)) === 0,
            )
            .map((d) => (
              <text
                key={d.day}
                x={x(data.indexOf(d))}
                y={211}
                textAnchor="middle"
              >
                {d.day.slice(5)}
              </text>
            ))}
        </svg>
      </div>
    </section>
  );
}
function OverviewView({
  data,
  from,
  to,
  onEvents,
}: {
  data: Overview;
  from: string;
  to: string;
  onEvents: () => void;
}) {
  const metrics = [
    [
      "Total events",
      count(data.totals.events),
      Activity,
      "Every tracked interaction",
    ],
    [
      "Active users",
      count(data.totals.users),
      Users,
      "Unique users in this period",
    ],
    [
      "Sessions",
      count(data.totals.sessions),
      Fingerprint,
      "Unique user + session pairs",
    ],
    [
      "Purchase conversion",
      `${data.totals.conversion.toFixed(1)}%`,
      Zap,
      "Users with a purchase event",
    ],
  ] as const;
  return (
    <>
      <div className="metric-grid">
        {metrics.map(([label, value, Icon, note]) => (
          <section className="card metric" key={label}>
            <div>
              <span>{label}</span>
              <Icon size={18} />
            </div>
            <strong>{value}</strong>
            <small>{note}</small>
          </section>
        ))}
      </div>
      <Chart series={data.series} from={from} to={to} />
      <div className="overview-bottom">
        <section className="card">
          <div className="card-heading">
            <div>
              <h3>Top events</h3>
              <p>The actions behind your numbers</p>
            </div>
            <button className="text-button" onClick={onEvents}>
              Explore events <ChevronRight size={15} />
            </button>
          </div>
          <table>
            <thead>
              <tr>
                <th>Event name</th>
                <th>Events</th>
                <th>Users</th>
                <th className="share-col">Share of events</th>
              </tr>
            </thead>
            <tbody>
              {data.topEvents.map((r) => (
                <tr key={r.name}>
                  <td>
                    <span className="event-icon">
                      <Braces size={14} />
                    </span>
                    {r.name}
                  </td>
                  <td>{count(r.events)}</td>
                  <td>{count(r.users)}</td>
                  <td className="share-col">
                    <div className="share">
                      <i
                        style={{
                          width: `${(100 * Number(r.events)) / Math.max(1, data.totals.events)}%`,
                        }}
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!data.topEvents.length && (
            <Empty
              title="Your first insight starts with an event"
              text="Install the SDK or run the synthetic seeder to see activity here."
            />
          )}
        </section>
        <section className="insight-card">
          <div className="insight-icon">
            <Waypoints size={24} />
          </div>
          <span className="eyebrow">GO BEYOND THE COUNT</span>
          <h3>Where do users find value?</h3>
          <p>
            Build a funnel to see which steps turn curiosity into conversion.
          </p>
          <div className="mini-funnel">
            <i />
            <i />
            <i />
          </div>
          <span>Visit · Sign up · Purchase</span>
        </section>
      </div>
    </>
  );
}
function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="empty">
      <Search size={28} />
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  );
}
export default function App() {
  const [me, setMe] = useState<Me | null>(null),
    [boot, setBoot] = useState(true),
    [authError, setAuthError] = useState("");
  const [workspace, setWorkspace] = useState(""),
    [project, setProject] = useState(""),
    [tab, setTab] = useState<Tab>("Overview");
  const [from, setFrom] = useState(date(-29)),
    [to, setTo] = useState(date(1)),
    [country, setCountry] = useState(""),
    [device, setDevice] = useState(""),
    [event, setEvent] = useState(""),
    [property, setProperty] = useState(""),
    [value, setValue] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false),
    [page, setPage] = useState(0),
    [steps, setSteps] = useState("page_view,signup,purchase"),
    [windowDays, setWindowDays] = useState("7");
  const [reportResult, setReportResult] = useState<{
      tab: Tab;
      project: string;
      payload: unknown;
    } | null>(null),
    [loading, setLoading] = useState(false),
    [error, setError] = useState(""),
    [refresh, setRefresh] = useState(0),
    [key, setKey] = useState(""),
    [copied, setCopied] = useState(false),
    [actionBusy, setActionBusy] = useState(false);
  const data =
    reportResult?.tab === tab && reportResult.project === project
      ? reportResult.payload
      : null;
  async function load() {
    try {
      const result = await api<Me>("/me");
      setMe(result);
      setWorkspace((w) =>
        result.workspaces.some((x) => x.id === w)
          ? w
          : (result.workspaces[0]?.id ?? ""),
      );
      setAuthError("");
    } catch (err) {
      setMe(null);
      setAuthError((err as Error).message);
    } finally {
      setBoot(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  const projects =
    me?.projects.filter((p) => p.workspaceId === workspace) ?? [];
  const selected = projects.find((p) => p.id === project);
  useEffect(() => {
    setProject((p) =>
      projects.some((x) => x.id === p) ? p : (projects[0]?.id ?? ""),
    );
  }, [workspace, me]);
  useEffect(() => {
    setKey("");
  }, [workspace]);
  useEffect(() => {
    setPage(0);
  }, [project, from, to, country, device, event, property, value, tab]);
  useEffect(() => {
    setReportResult(null);
    setError("");
    if (!project || tab === "Setup") return;
    const controller = new AbortController();
    setLoading(true);
    const params = new URLSearchParams({
      from: `${from}T00:00:00.000Z`,
      to: `${to}T00:00:00.000Z`,
      page: String(page),
    });
    if (country) params.set("country", country);
    if (device) params.set("device", device);
    if (event && (tab === "Overview" || tab === "Events"))
      params.set("event", event);
    if (property) {
      params.set("property", property);
      params.set("value", value);
    }
    if (tab === "Funnels") {
      params.set("steps", steps);
      params.set("window", String(Number(windowDays) * 86400));
    }
    const report = {
      Overview: "overview",
      Events: "events",
      Funnels: "funnel",
      Retention: "retention",
    }[tab];
    api(
      `/projects/${project}/${report}?${params}`,
      undefined,
      controller.signal,
    )
      .then((payload) => {
        if (!controller.signal.aborted)
          setReportResult({ tab, project, payload });
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [
    project,
    tab,
    from,
    to,
    country,
    device,
    event,
    property,
    value,
    page,
    steps,
    windowDays,
    refresh,
  ]);
  async function createProject(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setActionBusy(true);
    setError("");
    const form = new FormData(e.currentTarget);
    try {
      const result = await api<Project & { key: string }>("/projects", {
        workspaceId: workspace,
        name: form.get("name"),
        origins: String(form.get("origins"))
          .split(",")
          .map((x) => x.trim()),
      });
      await load();
      setProject(result.id);
      setKey(result.key);
      setTab("Setup");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setActionBusy(false);
    }
  }
  async function createWorkspace(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setActionBusy(true);
    try {
      const result = await api<{ id: string }>("/workspaces", {
        name: new FormData(e.currentTarget).get("workspace"),
      });
      await load();
      setWorkspace(result.id);
      e.currentTarget?.reset();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setActionBusy(false);
    }
  }
  const sdkCode = `<script src="${location.origin}/sdk.js"></script>\n<script>\n  const analytics = EventLens.init({\n    key: '${key || "YOUR_PROJECT_KEY"}',\n    endpoint: '${location.origin}/api/collect',\n    consent: true, // Set after obtaining consent\n    autoPageview: true, captureClicks: true\n  });\n  analytics.track('signup', { plan: 'starter' });\n</script>`;
  if (boot)
    return (
      <div className="splash">
        <Logo />
        <p>Opening your workspace…</p>
      </div>
    );
  if (!me)
    return (
      <>
        <Auth onSuccess={() => void load()} />
        {authError && authError !== "Sign in required" && (
          <div className="connection-error" role="alert">
            {authError} · Check that the API is running.
          </div>
        )}
      </>
    );
  return (
    <div className="shell">
      <aside className="sidebar">
        <Logo />
        <div className="workspace">
          <span className="workspace-avatar">
            {me.workspaces
              .find((w) => w.id === workspace)
              ?.name.slice(0, 1)
              .toUpperCase()}
          </span>
          <label className="sr-only" htmlFor="workspace">
            Workspace
          </label>
          <select
            id="workspace"
            value={workspace}
            onChange={(e) => setWorkspace(e.target.value)}
          >
            {me.workspaces.map((w) => (
              <option value={w.id} key={w.id}>
                {w.name}
              </option>
            ))}
          </select>
          <ChevronDown size={14} />
        </div>
        <span className="nav-label">YOUR PRODUCT</span>
        <nav>
          {(Object.keys(icons) as Tab[]).map((t) => {
            const Icon = icons[t];
            return (
              <button
                className={tab === t ? "active" : ""}
                key={t}
                onClick={() => {
                  setTab(t);
                  setError("");
                }}
              >
                <Icon size={19} />
                {t}
                {t === tab && <span className="nav-dot" />}
              </button>
            );
          })}
        </nav>
        <div className="sidebar-note">
          <span className="eyebrow">BUILT FOR YOUR QUESTIONS</span>
          <p>
            Small signals.
            <br />
            Meaningful decisions.
          </p>
          <div className="note-orbit">
            <span />
            <span />
            <span />
          </div>
        </div>
        <div className="sidebar-bottom">
          <span className="avatar">{me.userId.slice(0, 2).toUpperCase()}</span>
          <div>
            <strong>Your workspace</strong>
            <small>Product analytics</small>
          </div>
          <button
            aria-label="Sign out"
            onClick={async () => {
              try {
                await api("/auth/logout", {});
                setMe(null);
              } catch (err) {
                setError((err as Error).message);
              }
            }}
          >
            <LogOut size={18} />
          </button>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <div>
            <span className="desktop-crumb">Workspace</span>
            <select
              className="compact-workspace"
              aria-label="Workspace"
              value={workspace}
              onChange={(e) => setWorkspace(e.target.value)}
            >
              {me.workspaces.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
            <ChevronRight size={14} />
            <label className="sr-only" htmlFor="project">
              Project
            </label>
            <select
              id="project"
              value={project}
              onChange={(e) => {
                setProject(e.target.value);
                setKey("");
              }}
            >
              {!projects.length && <option value="">No projects yet</option>}
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <span className="topbar-right">
            <span className="tag">Product analytics</span>
            <span className="avatar light">EL</span>
            <button
              className="compact-logout"
              aria-label="Sign out"
              onClick={async () => {
                try {
                  await api("/auth/logout", {});
                  setMe(null);
                } catch (err) {
                  setError((err as Error).message);
                }
              }}
            >
              <LogOut size={17} />
            </button>
          </span>
        </header>
        <main>
          <div className="page-heading">
            <div>
              <div className="breadcrumb">
                ANALYTICS <span>/</span> {selected?.name ?? "GET STARTED"}
              </div>
              <h1>
                {tab === "Overview"
                  ? "A pulse on your product."
                  : tab === "Events"
                    ? "Every interaction, in focus."
                    : tab === "Funnels"
                      ? "Find the moments that matter."
                      : tab === "Retention"
                        ? "Give users a reason to return."
                        : "Connect your product."}
              </h1>
              <p>
                {tab === "Overview"
                  ? "Understand how people discover, use, and return to your product."
                  : tab === "Events"
                    ? "Explore your event stream and the details behind each action."
                    : tab === "Funnels"
                      ? "Follow an ordered journey and see where users drop off."
                      : tab === "Retention"
                        ? "See how activity cohorts come back over time."
                        : "Create projects, install the tracker, and bring your data to life."}
              </p>
            </div>
            {tab !== "Setup" && project && (
              <button
                className="button"
                onClick={() => setRefresh((r) => r + 1)}
                disabled={loading}
              >
                <RefreshCw size={16} className={loading ? "spinning" : ""} />
                Refresh
              </button>
            )}
          </div>
          {project && tab !== "Setup" && (
            <>
              <div className="filterbar">
                <div className="date-range">
                  <label>
                    From
                    <input
                      type="date"
                      aria-label="From date (inclusive)"
                      value={from}
                      onChange={(e) => setFrom(e.target.value)}
                    />
                  </label>
                  <span>—</span>
                  <label>
                    Until
                    <input
                      type="date"
                      aria-label="Until date (exclusive)"
                      value={to}
                      onChange={(e) => setTo(e.target.value)}
                    />
                  </label>
                  <span className="utc">UTC</span>
                </div>
                <div className="filterbar-right">
                  <button
                    className={filtersOpen ? "button selected" : "button"}
                    onClick={() => setFiltersOpen(!filtersOpen)}
                  >
                    <Filter size={16} />
                    Filters
                    {[country, device, event, property].filter(Boolean).length >
                      0 && (
                      <span className="filter-count">
                        {
                          [country, device, event, property].filter(Boolean)
                            .length
                        }
                      </span>
                    )}
                  </button>
                  <span className="range-caption">End date excluded</span>
                </div>
              </div>
              {filtersOpen && (
                <div className="filter-panel">
                  <label>
                    Country (exact)
                    <input
                      placeholder="e.g. India"
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                    />
                  </label>
                  <label>
                    Device
                    <select
                      value={device}
                      onChange={(e) => setDevice(e.target.value)}
                    >
                      <option value="">All devices</option>
                      {["desktop", "mobile", "tablet", "unknown"].map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </label>
                  {(tab === "Overview" || tab === "Events") && (
                    <label>
                      Event name
                      <input
                        placeholder="All events"
                        value={event}
                        onChange={(e) => setEvent(e.target.value)}
                      />
                    </label>
                  )}
                  <label>
                    Property key
                    <input
                      placeholder="e.g. plan"
                      value={property}
                      onChange={(e) => setProperty(e.target.value)}
                    />
                  </label>
                  <label>
                    Property JSON value
                    <input
                      placeholder={'e.g. "pro"'}
                      value={value}
                      onChange={(e) => setValue(e.target.value)}
                    />
                  </label>
                  <button
                    className="text-button"
                    onClick={() => {
                      setCountry("");
                      setDevice("");
                      setEvent("");
                      setProperty("");
                      setValue("");
                    }}
                  >
                    Clear filters
                  </button>
                </div>
              )}
            </>
          )}
          {error && (
            <div className="error" role="alert">
              {error}
              <button
                className="text-button"
                onClick={() => setRefresh((r) => r + 1)}
              >
                Retry
              </button>
            </div>
          )}
          {!project && tab !== "Setup" && (
            <section className="card">
              <Empty
                title="Let’s get your product connected"
                text="Create a project to get a tracking key, then send your first events."
              />
              <button
                className="primary center-button"
                onClick={() => setTab("Setup")}
              >
                Create your first project
              </button>
            </section>
          )}
          {loading && project && tab !== "Setup" && (
            <div className="loading" role="status">
              <RefreshCw size={20} className="spinning" />
              Fetching your insights…
            </div>
          )}
          {data !== null && !loading && tab === "Overview" && (
            <OverviewView
              data={data as Overview}
              from={from}
              to={to}
              onEvents={() => setTab("Events")}
            />
          )}
          {data !== null && !loading && tab === "Events" && (
            <section className="card">
              <div className="card-heading">
                <div>
                  <h3>
                    Event stream{" "}
                    <span className="pill">
                      {count((data as Events).total)}
                    </span>
                  </h3>
                  <p>
                    Most recent first · expand an event to inspect its
                    properties
                  </p>
                </div>
                <Activity size={20} />
              </div>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Event</th>
                      <th>User</th>
                      <th>Time (UTC)</th>
                      <th>Country</th>
                      <th>Device</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data as Events).rows.map((r) => (
                      <tr key={r.eventId}>
                        <td>
                          <details>
                            <summary>
                              <span className="event-icon">
                                <Braces size={14} />
                              </span>
                              {r.name}
                            </summary>
                            <pre>
                              {JSON.stringify(
                                {
                                  eventId: r.eventId,
                                  sessionId: r.sessionId,
                                  ...r.properties,
                                },
                                null,
                                2,
                              )}
                            </pre>
                          </details>
                        </td>
                        <td className="mono">{r.userId}</td>
                        <td className="nowrap">{r.timestamp}</td>
                        <td>{r.country}</td>
                        <td>
                          <span className="pill">{r.device}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!(data as Events).rows.length && (
                <Empty
                  title="No matching events"
                  text="Adjust the date range or filters, or send new events to this project."
                />
              )}
              <div className="pagination">
                <span>
                  Page {page + 1} · {count((data as Events).total)} events
                </span>
                <div>
                  <button
                    className="button"
                    disabled={page === 0}
                    onClick={() => setPage((p) => p - 1)}
                  >
                    Previous
                  </button>
                  <button
                    className="button"
                    disabled={(page + 1) * 50 >= (data as Events).total}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </button>
                </div>
              </div>
            </section>
          )}
          {project && tab === "Funnels" && (
            <>
              <section className="card funnel-config">
                <label>
                  Ordered steps (comma separated)
                  <input
                    value={steps}
                    onChange={(e) => setSteps(e.target.value)}
                    placeholder="page_view,signup,purchase"
                  />
                </label>
                <label>
                  Conversion window
                  <select
                    value={windowDays}
                    onChange={(e) => setWindowDays(e.target.value)}
                  >
                    {[1, 3, 7, 14, 30].map((v) => (
                      <option key={v} value={v}>
                        {v} day{v > 1 ? "s" : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <span className="hint">
                  Unique users · strictly increasing timestamps
                </span>
              </section>
              {data !== null && !loading && (
                <section className="card">
                  <div className="card-heading">
                    <div>
                      <h3>Journey conversion</h3>
                      <p>
                        Steps must happen in order within the conversion window.
                      </p>
                    </div>
                    <span className="pill">
                      {(data as Funnel).steps.at(-1)?.conversion.toFixed(1)}%
                      overall
                    </span>
                  </div>
                  <div className="funnel">
                    {(data as Funnel).steps.map((s, i) => (
                      <div className="funnel-step" key={`${s.name}-${i}`}>
                        <div className="funnel-step-heading">
                          <span>
                            <i>{i + 1}</i>
                            {s.name}
                          </span>
                          <strong>
                            {count(s.users)} <small>users</small>
                          </strong>
                        </div>
                        <div className="funnel-track">
                          <div
                            style={{ width: `${Math.max(0, s.conversion)}%` }}
                          />
                        </div>
                        <div className="funnel-step-foot">
                          <span>{s.conversion.toFixed(1)}% of first step</span>
                          {i > 0 && (
                            <span>
                              {s.dropOff.toFixed(1)}% drop-off from previous
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
          {data !== null && !loading && tab === "Retention" && (
            <section className="card">
              <div className="card-heading">
                <div>
                  <h3>Activity retention</h3>
                  <p>
                    First activity in this date range · any returning event ·
                    exact day · UTC
                  </p>
                </div>
                <span className="pill">
                  {(data as Retention).rows.length} cohorts
                </span>
              </div>
              <div className="table-scroll">
                <table className="retention">
                  <thead>
                    <tr>
                      <th>Activity cohort</th>
                      <th>Users</th>
                      {[0, 1, 7, 14, 28].map((d) => (
                        <th key={d}>Day {d}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(data as Retention).rows.map((row) => (
                      <tr key={row.cohort}>
                        <td>{row.cohort}</td>
                        <td>{count(row.size)}</td>
                        {[0, 1, 7, 14, 28].map((d) => {
                          const mature =
                            Date.parse(row.cohort) + d * 86400000 <
                            Math.min(Date.parse(to), Date.parse(date()));
                          const users =
                            d === 0
                              ? Number(row.size)
                              : Number(row[`d${d}` as keyof typeof row]);
                          const pct = (100 * users) / Number(row.size);
                          return (
                            <td
                              key={d}
                              style={
                                mature
                                  ? {
                                      background: `rgba(37,132,90,${0.08 + (0.65 * pct) / 100})`,
                                      color: pct > 65 ? "white" : "#1d563d",
                                    }
                                  : {}
                              }
                              title={
                                mature
                                  ? `${users} of ${row.size} users`
                                  : "This observation day is not complete"
                              }
                            >
                              {mature ? `${pct.toFixed(0)}%` : "—"}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!(data as Retention).rows.length && (
                <Empty
                  title="No cohorts in this range"
                  text="Send events or widen your date range to measure returning activity."
                />
              )}
              <p className="table-note">
                A dash means the observation day is not complete. These are
                activity cohorts within the selected range, not lifetime
                acquisition cohorts. Property and device filters apply to both
                first and returning activity.
              </p>
            </section>
          )}
          {tab === "Setup" && (
            <div className="setup-grid">
              <section className="card setup-card">
                <div className="card-heading">
                  <div>
                    <h3>
                      <Plus size={18} /> Create a project
                    </h3>
                    <p>Keep each product’s analytics separate.</p>
                  </div>
                </div>
                <form onSubmit={createProject}>
                  <label>
                    Project name
                    <input
                      name="name"
                      placeholder="Acme Web"
                      maxLength={80}
                      required
                    />
                  </label>
                  <label>
                    Allowed website origins
                    <input
                      name="origins"
                      placeholder="http://localhost:5173, https://acme.com"
                      required
                    />
                  </label>
                  <p className="hint">
                    Exact origins without trailing slashes. The SDK’s key can
                    collect events but cannot read analytics.
                  </p>
                  <button className="primary" disabled={actionBusy}>
                    Create project
                  </button>
                </form>
                <hr />
                <h3>Another workspace?</h3>
                <form className="inline-form" onSubmit={createWorkspace}>
                  <label className="sr-only" htmlFor="new-workspace">
                    New workspace name
                  </label>
                  <input
                    id="new-workspace"
                    name="workspace"
                    placeholder="Workspace name"
                    maxLength={80}
                    required
                  />
                  <button className="button" disabled={actionBusy}>
                    Create
                  </button>
                </form>
              </section>
              <section className="card setup-card">
                <div className="card-heading">
                  <div>
                    <h3>
                      <Code2 size={18} /> Install the tracker
                    </h3>
                    <p>
                      {selected
                        ? `Connect ${selected.name} to EventLens.`
                        : "Create a project to get your tracking key."}
                    </p>
                  </div>
                </div>
                {selected && (
                  <>
                    <div className="key-row">
                      <label>
                        Project ID
                        <input readOnly value={project} />
                      </label>
                      <button
                        className="button"
                        disabled={actionBusy}
                        onClick={async () => {
                          setActionBusy(true);
                          try {
                            const r = await api<{ key: string }>(
                              `/projects/${project}/key`,
                              {},
                            );
                            setKey(r.key);
                          } catch (err) {
                            setError((err as Error).message);
                          } finally {
                            setActionBusy(false);
                          }
                        }}
                      >
                        Rotate key
                      </button>
                    </div>
                    {key && (
                      <p className="key-notice">
                        Save this key now. It is shown only after creation or
                        rotation. Rotating a key immediately invalidates the old
                        one.
                      </p>
                    )}
                    <div className="code-panel">
                      <div>
                        <span>HTML / JavaScript</span>
                        <button
                          aria-label="Copy installation code"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(sdkCode);
                              setCopied(true);
                              setTimeout(() => setCopied(false), 2000);
                            } catch {
                              setError(
                                "Copy unavailable. Select and copy the code below.",
                              );
                            }
                          }}
                        >
                          <Copy size={15} />
                          {copied ? "Copied" : "Copy"}
                        </button>
                      </div>
                      <pre>{sdkCode}</pre>
                    </div>
                    <p className="hint">
                      Only enable tracking after consent. Use pseudonymous user
                      IDs and avoid sensitive properties. Country is supplied by
                      your application; it is not inferred from IP addresses.
                    </p>
                  </>
                )}
                <div className="seed-note">
                  <Settings2 size={20} />
                  <div>
                    <strong>Want to explore with sample data?</strong>
                    <p>
                      Run <code>npm run seed</code> with the API running. The
                      seeder creates a separate demo account and project.
                    </p>
                  </div>
                </div>
              </section>
            </div>
          )}
          <footer>
            <span>
              <Layers3 size={14} /> EventLens
            </span>
            <span>Clear signals. Better products.</span>
          </footer>
        </main>
      </div>
    </div>
  );
}
