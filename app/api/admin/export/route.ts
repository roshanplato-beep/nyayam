import { fail, withUser } from "@/lib/api";
import { audit, LIMITS } from "@/lib/security";
import { ExportQuery } from "@/lib/validation";

const MAX_ROWS = 10000;

const TABLES = {
  answers: { table: "answers", order: "created_at" },
  events: { table: "events", order: "created_at" },
  sessions: { table: "app_sessions", order: "started_at" },
  surveys: { table: "survey_responses", order: "created_at" },
} as const;

// Neutralises spreadsheet formula injection and quotes every cell.
function cell(value: unknown): string {
  let s = value === null || value === undefined ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

function toCsv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return "";
  const cols = Object.keys(rows[0]!);
  return [cols.join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\r\n");
}

// Admin-only CSV export. Access is checked against the database admin role (not a hidden URL),
// and RLS still applies to every query.
export async function GET(req: Request) {
  return withUser(req, [LIMITS.adminUser], async ({ user, supabase, ip }) => {
    const { data: isAdmin } = await supabase.rpc("is_admin");
    if (isAdmin !== true) {
      await audit("admin_access_denied", { userId: user.id, ip, meta: { path: "export" } });
      return fail(403, "Admins only.");
    }
    const parsed = ExportQuery.safeParse({ dataset: new URL(req.url).searchParams.get("dataset") });
    if (!parsed.success) return fail(400, "Unknown dataset.");
    const dataset = parsed.data.dataset;
    await audit("admin_export", { userId: user.id, ip, meta: { dataset } });

    let rows: Record<string, unknown>[] = [];
    if (dataset === "users") {
      const { data } = await supabase.rpc("admin_metrics");
      rows = (data as { users?: Record<string, unknown>[] } | null)?.users ?? [];
    } else {
      const { table, order } = TABLES[dataset];
      const { data, error } = await supabase.from(table).select("*").order(order, { ascending: false }).limit(MAX_ROWS);
      if (error) return fail(500, "Export failed.");
      rows = data ?? [];
    }

    const stamp = new Date().toISOString().slice(0, 10);
    return new Response(toCsv(rows), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="nyaya-${dataset}-${stamp}.csv"`,
        "cache-control": "no-store",
      },
    });
  });
}
