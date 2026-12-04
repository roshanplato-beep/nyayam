import { capture, fail, json, parseJson, withUser } from "@/lib/api";
import { dataset } from "@/lib/data";
import { notSureText } from "@/lib/i18n";
import { computeFee, findMappings, formatINR, needsValue, parseSectionQuery } from "@/lib/legal";
import { LIMITS } from "@/lib/security";
import { LookupInput } from "@/lib/validation";

// Deterministic features (section mapper, "what do I file next?", fee helper). Results come
// straight from the dataset — no model involved — and each lookup is logged as an answer.
export async function POST(req: Request) {
  return withUser(req, [LIMITS.lookupUser], async ({ user, supabase }) => {
    const body = await parseJson(req, LookupInput, 2000);
    if (!body) return fail(400, "Invalid request.");

    let feature: "section_mapper" | "filing_next" | "fee_helper";
    let question: string;
    let answer: string;
    let notSure = false;
    let citations: { id: string; title: string; source_ref: string }[] = [];
    let payload: Record<string, unknown> = {};
    let inputType: "voice" | "text" | "select" = "select";

    if (body.kind === "map") {
      feature = "section_mapper";
      inputType = body.input_type;
      question = body.query;
      const parsed = parseSectionQuery(body.query);
      const results = findMappings(dataset.mappings, parsed);
      notSure = results.length === 0;
      answer = notSure
        ? notSureText("en-IN")
        : results.map((m) => `${m.old_act} s.${m.old_section} → ${m.new_act} s.${m.new_section} (${m.subject})`).join("; ");
      citations = results.map((m) => ({ id: `mapping:${m.id}`, title: m.subject, source_ref: m.source_ref }));
      payload = { parsed, results };
    } else if (body.kind === "stage") {
      feature = "filing_next";
      const stage = dataset.stages.find((s) => s.id === body.stage_id);
      if (!stage) return fail(404, "Unknown case stage.");
      question = stage.label;
      const objections = stage.objections.map((id) => dataset.objections.find((o) => o.id === id)).filter(Boolean);
      const limitation = stage.limitation.map((id) => dataset.limitation.find((l) => l.id === id)).filter(Boolean);
      answer = `Next: ${stage.next_steps.map((s) => s.step).join(" ")}`;
      citations = stage.next_steps.map((s, i) => ({ id: `stage:${stage.id}#${i + 1}`, title: `Step ${i + 1}`, source_ref: s.source_ref }));
      payload = { stage, objections, limitation };
    } else {
      feature = "fee_helper";
      const rule = dataset.fees.find((r) => r.id === body.rule_id);
      if (!rule) return fail(404, "Unknown case type.");
      if (needsValue(rule) && body.value === undefined) return fail(400, `Enter the ${rule.value_label ?? "value"}.`);
      const value = body.value ?? 0;
      const result = computeFee(rule, value);
      question = `${rule.label}${needsValue(rule) ? ` — ₹${formatINR(value)}` : ""}`;
      answer = `${result.mainLabel}: ₹${formatINR(result.main)} (${result.mainBasis})` +
        (result.reg !== null ? `; registration fee: ₹${formatINR(result.reg)} (${result.regBasis}); total ₹${formatINR(result.total)}` : "");
      citations = [{ id: `fee:${rule.id}`, title: rule.label, source_ref: rule.source_ref }];
      payload = { rule, value, result };
    }

    const { data: row } = await supabase.from("answers").insert({
      user_id: user.id,
      session_id: body.session_id ?? null,
      feature,
      mode: body.mode,
      input_type: inputType,
      language: "en-IN",
      question: question.slice(0, 600),
      answer: answer.slice(0, 6000),
      citations,
      not_sure: notSure,
      answer_kind: notSure ? "unknown" : "dataset",
      latency_ms: 0,
    }).select("id").single();

    capture(user.id, "question_asked", { feature, mode: body.mode, input_type: inputType, not_sure: notSure });
    return json({ answer_id: row?.id ?? null, answer, not_sure: notSure, kind: notSure ? "unknown" : "dataset", citations, ...payload });
  });
}
