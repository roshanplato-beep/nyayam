import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { DownloadIcon } from "lucide-react";
import { Bars } from "@/components/Bars";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { audit, clientIp } from "@/lib/security";
import { supabaseServer } from "@/lib/supabase";
import { SURVEY } from "@/lib/survey";
import { requireProfile } from "@/lib/viewer";

export const metadata = { title: "Admin — Nyayam" };

type User = {
  id: string; full_name: string; role: string; institution: string; city: string;
  first_seen: string | null; last_seen: string | null; days_since_last: number | null;
  sessions: number; total_minutes: number; avg_session_minutes: number | null; sessions_per_week: number;
  questions: number; not_sure: number;
};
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
  users: User[];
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
  if (error || !data) return <div className="mx-auto max-w-xl px-4 py-4"><p className="font-semibold text-destructive">Could not load metrics.</p></div>;
  const m = data as Metrics;
  const t = m.totals;
  // Admin RLS policy allows reading every answer row; tally where answers came from.
  const { data: kindRows } = await supabase.from("answers").select("answer_kind").limit(20000);
  const kinds: Record<string, number> = {};
  for (const r of kindRows ?? []) kinds[r.answer_kind] = (kinds[r.answer_kind] ?? 0) + 1;

  const kpis: [string, string | number | null][] = [
    ["Users", t.users], ["Active (7 days)", t.active_users_7d], ["Sessions", t.sessions],
    ["Avg session (min)", t.avg_session_minutes], ["Total time (h)", t.total_hours], ["Questions", t.questions],
    ["“Not sure” replies", t.not_sure], ["Thumbs up", t.thumbs_up], ["Thumbs down", t.thumbs_down], ["Surveys", t.surveys],
  ];
  const listening: [string, string | number][] = [
    ["Plays reported", m.listening.listens],
    ["Avg seconds listened", m.listening.avg_seconds ?? "—"],
    ["Listened to the end", m.listening.completion_rate !== null ? `${Math.round(m.listening.completion_rate * 100)}%` : "—"],
    ["Replays / skips", `${m.listening.replays} / ${m.listening.skips}`],
  ];

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl">Study dashboard</h1>
        <span className="text-sm text-muted-foreground">Updated {new Date(m.generated_at).toLocaleString("en-IN")}</span>
      </div>

      <section aria-label="Key numbers" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {kpis.map(([label, value]) => (
          <Card key={label} className="gap-1 py-4">
            <CardContent className="px-4">
              <div className="font-heading text-3xl font-semibold tabular-nums">{value ?? 0}</div>
              <div className="text-sm text-muted-foreground">{label}</div>
            </CardContent>
          </Card>
        ))}
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <Bars title="Retention (returned on/after day N)" max={100}
          items={m.retention.map((r) => ({
            label: `Day ${r.day}`,
            value: r.eligible ? (r.returned / r.eligible) * 100 : 0,
            display: r.eligible ? `${Math.round((r.returned / r.eligible) * 100)}% (${r.returned}/${r.eligible})` : "n/a",
          }))} />
        <Bars title="Sessions per week" items={m.weekly.map((w) => ({ label: w.week, value: w.sessions, display: `${w.sessions} · ${w.users} users` }))} />
        <Bars title="Questions by feature" items={toItems(m.feature_usage, FEATURE_LABEL)} />
        <Bars title="Minutes by feature" items={toItems(m.feature_minutes, FEATURE_LABEL)} />
        <Bars title="Answer source" items={toItems(kinds, { dataset: "Verified dataset", general: "General (unverified)", chat: "Small talk", unknown: "Not sure" })} />
        <Bars title="Language detected" items={toItems(m.languages)} />
        <Bars title="Mode chosen" items={toItems(m.modes, { quick: "Quick", explain: "Explain" })} />
        <Bars title="Input type" items={toItems(m.inputs, { voice: "Voice", text: "Typed", select: "Picked from list" })} />
        <Card className="gap-3">
          <CardHeader><CardTitle className="font-sans text-base font-semibold">Voice answers listened</CardTitle></CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-3">
              {listening.map(([label, value]) => (
                <div key={label}><dt className="text-sm text-muted-foreground">{label}</dt><dd className="text-lg font-semibold tabular-nums">{value}</dd></div>
              ))}
            </dl>
          </CardContent>
        </Card>
      </div>

      <section className="space-y-3">
        <h2 className="text-xl">Survey</h2>
        <div className="grid gap-4 md:grid-cols-2">
          {SURVEY.map((q, i) => (
            <Bars key={q.id} title={`${i + 1}. ${q.text}`} items={q.options.map((o) => ({ label: o, value: m.survey?.[q.id]?.[o] ?? 0 }))} />
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl">Users</h2>
          <div className="flex flex-wrap gap-2">
            {(["users", "sessions", "answers", "events", "surveys"] as const).map((d) => (
              <Button key={d} variant="outline" size="sm" asChild>
                <a href={`/api/admin/export?dataset=${d}`} download><DownloadIcon /> {d}.csv</a>
              </Button>
            ))}
          </div>
        </div>

        {/* Phones: one card per user. Wider screens: the full table. */}
        <ul className="grid gap-3 md:hidden">
          {m.users.map((u) => (
            <li key={u.id}>
              <Card className="gap-2 py-4">
                <CardContent className="space-y-2 px-4">
                  <div>
                    <div className="font-semibold">{u.full_name}</div>
                    <div className="text-sm text-muted-foreground">{u.role.replace("_", " ")} · {u.institution} · {u.city}</div>
                  </div>
                  <dl className="grid grid-cols-3 gap-2 text-sm">
                    <div><dt className="text-muted-foreground">Sessions</dt><dd className="font-semibold">{u.sessions}</dd></div>
                    <div><dt className="text-muted-foreground">Minutes</dt><dd className="font-semibold">{u.total_minutes}</dd></div>
                    <div><dt className="text-muted-foreground">Questions</dt><dd className="font-semibold">{u.questions}</dd></div>
                    <div><dt className="text-muted-foreground">Last seen</dt><dd className="font-semibold">{date(u.last_seen)}</dd></div>
                    <div><dt className="text-muted-foreground">Days since</dt><dd className="font-semibold">{u.days_since_last ?? "—"}</dd></div>
                    <div><dt className="text-muted-foreground">Not sure</dt><dd className="font-semibold">{u.not_sure}</dd></div>
                  </dl>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
        <div className="hidden overflow-hidden rounded-xl border md:block">
          <Table>
            <TableHeader className="bg-muted">
              <TableRow>
                {["Name", "Role", "College / court", "City", "First seen", "Last seen", "Days since", "Sessions", "Per week", "Total min", "Avg min", "Questions", "Not sure"].map((c) => (
                  <TableHead key={c}>{c}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {m.users.map((u) => (
                <TableRow key={u.id}>
                  <TableCell className="font-medium">{u.full_name}</TableCell>
                  <TableCell>{u.role.replace("_", " ")}</TableCell>
                  <TableCell>{u.institution}</TableCell>
                  <TableCell>{u.city}</TableCell>
                  <TableCell>{date(u.first_seen)}</TableCell>
                  <TableCell>{date(u.last_seen)}</TableCell>
                  <TableCell>{u.days_since_last ?? "—"}</TableCell>
                  <TableCell>{u.sessions}</TableCell>
                  <TableCell>{u.sessions_per_week}</TableCell>
                  <TableCell>{u.total_minutes}</TableCell>
                  <TableCell>{u.avg_session_minutes ?? "—"}</TableCell>
                  <TableCell>{u.questions}</TableCell>
                  <TableCell>{u.not_sure}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>
    </div>
  );
}
