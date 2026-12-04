import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Bars } from "@/components/Bars";
import { audit, clientIp } from "@/lib/security";
import { supabaseServer } from "@/lib/supabase";
import { SURVEY } from "@/lib/survey";
import { requireProfile } from "@/lib/viewer";

export const metadata = { title: "Admin — Nyaya Voice" };

type Metrics = {
  generated_at: string;
  totals: Record<string, number | null>;
  retention: { day: number; eligible: number; returned: number }[];
  weekly: { week: string; sessions: number; users: number }[];
  feature_usage: Record<string, number>;
  feature_minutes: Record<string, number>;
  languages: Record<string, number>;
  modes: Record<string, number>;
  inputs: Record<string, number>;
  listening: { listens: number; avg_seconds: number | null; completion_rate: number | null; replays: number; skips: number };
  survey: Record<string, Record<string, number>>;
  users: {
    id: string; full_name: string; role: string; institution: string; city: string;
    first_seen: string | null; last_seen: string | null; days_since_last: number | null;
    sessions: number; total_minutes: number; avg_session_minutes: number | null; sessions_per_week: number;
    questions: number; not_sure: number;
  }[];
};

const FEATURE_LABEL: Record<string, string> = {
  voice_qa: "Voice Q&A", section_mapper: "Section mapper", filing_next: "Filing checklist", fee_helper: "Fee helper", other: "Other screens",
};
const toItems = (o: Record<string, number>, labels: Record<string, string> = {}) =>
  Object.entries(o ?? {}).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ label: labels[k] ?? k, value: Number(v) }));
const date = (s: string | null) => (s ? new Date(s).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "2-digit" }) : "—");

// Admin dashboard. Access is decided by the database admin role (public.admins + is_admin()),
// and admin_metrics() itself refuses non-admins — the URL is not a secret.
export default async function AdminPage() {
  const viewer = await requireProfile();
  const h = await headers();
  if (!viewer.isAdmin) {
    await audit("admin_access_denied", { userId: viewer.userId, ip: clientIp(h) });
    notFound();
  }
  await audit("admin_access", { userId: viewer.userId, ip: clientIp(h) });

  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("admin_metrics");
  if (error || !data) return <div className="container"><p className="error">Could not load metrics.</p></div>;
  const m = data as Metrics;
  const t = m.totals;

  const kpis: [string, string | number | null][] = [
    ["Users", t.users], ["Active (7 days)", t.active_users_7d], ["Sessions", t.sessions],
    ["Avg session (min)", t.avg_session_minutes], ["Total time (h)", t.total_hours], ["Questions", t.questions],
    ["“Not sure” replies", t.not_sure], ["Thumbs up", t.thumbs_up], ["Thumbs down", t.thumbs_down], ["Surveys", t.surveys],
  ];

  return (
    <div className="container wide stack">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h1 style={{ margin: 0 }}>Study dashboard</h1>
        <span className="small muted">Updated {new Date(m.generated_at).toLocaleString("en-IN")}</span>
      </div>

      <section aria-label="Key numbers" className="kpis">
        {kpis.map(([label, value]) => (
          <div key={label} className="kpi"><div className="v">{value ?? 0}</div><div className="l">{label}</div></div>
        ))}
      </section>

      <div className="grid-2">
        <Bars title="Retention (returned on/after day N)" max={100}
          items={m.retention.map((r) => ({
            label: `Day ${r.day}`,
            value: r.eligible ? (r.returned / r.eligible) * 100 : 0,
            display: r.eligible ? `${Math.round((r.returned / r.eligible) * 100)}% (${r.returned}/${r.eligible})` : "n/a",
          }))} />
        <Bars title="Sessions per week" items={m.weekly.map((w) => ({ label: w.week, value: w.sessions, display: `${w.sessions} · ${w.users} users` }))} />
        <Bars title="Questions by feature" items={toItems(m.feature_usage, FEATURE_LABEL)} />
        <Bars title="Minutes by feature" items={toItems(m.feature_minutes, FEATURE_LABEL)} />
        <Bars title="Language detected" items={toItems(m.languages)} />
        <Bars title="Mode chosen" items={toItems(m.modes, { quick: "Quick", explain: "Explain" })} />
        <Bars title="Input type" items={toItems(m.inputs, { voice: "Voice", text: "Typed", select: "Picked from list" })} />
        <div className="card">
          <h3>Voice answers listened</h3>
          <dl className="stack">
            <div><dt className="muted small">Plays reported</dt><dd style={{ margin: 0 }}>{m.listening.listens}</dd></div>
            <div><dt className="muted small">Average seconds listened</dt><dd style={{ margin: 0 }}>{m.listening.avg_seconds ?? "—"}</dd></div>
            <div><dt className="muted small">Listened to the end</dt><dd style={{ margin: 0 }}>{m.listening.completion_rate !== null ? `${Math.round(m.listening.completion_rate * 100)}%` : "—"}</dd></div>
            <div><dt className="muted small">Replays / skips</dt><dd style={{ margin: 0 }}>{m.listening.replays} / {m.listening.skips}</dd></div>
          </dl>
        </div>
      </div>

      <section className="stack">
        <h2>Survey</h2>
        <div className="grid-2">
          {SURVEY.map((q, i) => (
            <Bars key={q.id} title={`${i + 1}. ${q.text}`} items={q.options.map((o) => ({ label: o, value: m.survey?.[q.id]?.[o] ?? 0 }))} />
          ))}
        </div>
      </section>

      <section className="stack">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2 style={{ margin: 0 }}>Users</h2>
          <div className="row">
            {(["users", "sessions", "answers", "events", "surveys"] as const).map((d) => (
              <a key={d} className="btn" href={`/api/admin/export?dataset=${d}`} download>CSV: {d}</a>
            ))}
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Name</th><th>Role</th><th>College / court</th><th>City</th><th>First seen</th><th>Last seen</th>
                <th>Days since</th><th>Sessions</th><th>Per week</th><th>Total min</th><th>Avg min</th><th>Questions</th><th>Not sure</th>
              </tr>
            </thead>
            <tbody>
              {m.users.map((u) => (
                <tr key={u.id}>
                  <td>{u.full_name}</td><td>{u.role.replace("_", " ")}</td><td>{u.institution}</td><td>{u.city}</td>
                  <td>{date(u.first_seen)}</td><td>{date(u.last_seen)}</td><td>{u.days_since_last ?? "—"}</td>
                  <td>{u.sessions}</td><td>{u.sessions_per_week}</td><td>{u.total_minutes}</td><td>{u.avg_session_minutes ?? "—"}</td>
                  <td>{u.questions}</td><td>{u.not_sure}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
