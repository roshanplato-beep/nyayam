// Pure helpers over the legal dataset. No imports, only erasable TypeScript syntax, so this
// file also runs directly under Node (scripts/seed.mjs, tests/) via built-in type stripping.

export type Mapping = {
  id: string; old_act: string; old_section: string; new_act: string; new_section: string;
  subject: string; note: string; source_ref: string;
};
export type KeySection = { id: string; act: string; section: string; title: string; note: string; source_ref: string };
export type Limitation = {
  id: string; title: string; period: string; starts_from: string; law: string;
  source_ref: string; track: string; note?: string;
};
export type Objection = { id: string; title: string; fix: string; applies_to: string[]; source_ref: string };
export type Stage = {
  id: string; track: "civil" | "criminal"; label: string;
  next_steps: { step: string; source_ref: string }[];
  objections: string[]; limitation: string[];
};
export type Calc =
  | { type: "percent"; rate: number; min?: number; max?: number }
  | { type: "fixed"; amount: number };
export type FeeRule = {
  id: string; category: "court_fee" | "stamp_duty"; label: string; value_label: string | null;
  calc: Calc; reg_fee?: Calc; source_ref: string; note?: string;
};
export type Dataset = {
  mappings: Mapping[]; sections: KeySection[]; limitation: Limitation[];
  objections: Objection[]; stages: Stage[]; fees: FeeRule[];
};
export type LegalDoc = { id: string; kind: string; title: string; body: string; source_ref: string; meta: Record<string, unknown> };

// ---------------------------------------------------------------------------
// Section mapper
// ---------------------------------------------------------------------------
export type ActCode = "CrPC" | "IPC" | "Evidence Act" | "BNSS" | "BNS" | "BSA";

const ACT_PATTERNS: [ActCode, RegExp][] = [
  ["BNSS", /\bb\.?\s?n\.?\s?s\.?\s?s\b|nagarik\s+suraksha/i],
  ["BSA", /\bb\.?\s?s\.?\s?a\b|sakshya/i],
  ["BNS", /\bb\.?\s?n\.?\s?s\b|nyaya\s+sanhita/i],
  ["CrPC", /\bcr\.?\s?p\.?\s?c\b|criminal\s+procedure|code\s+of\s+criminal/i],
  ["IPC", /\bi\.?\s?p\.?\s?c\b|penal\s+code/i],
  ["Evidence Act", /\bi\.?\s?e\.?\s?a\b|evidence(\s+act)?/i],
];

export type SectionQuery = { act: ActCode | null; section: string | null };

/** Parses things like "CrPC 438", "section 156(3) crpc", "498A IPC", "BNSS 482", "65B evidence". */
export function parseSectionQuery(text: string): SectionQuery {
  const t = text.normalize("NFKC");
  let act: ActCode | null = null;
  for (const [code, re] of ACT_PATTERNS) {
    if (re.test(t)) { act = code; break; }
  }
  const m = t.match(/(?<![\d.])(\d{1,3})([A-Da-d]{1,2})?(?:\s*\(\s*(\d{1,2})\s*\))?(?![\d])/);
  const section = m ? `${m[1]}${(m[2] ?? "").toUpperCase()}` : null;
  return { act, section };
}

function baseSection(s: string): string {
  return s.replace(/\s+/g, "").replace(/\(.*$/, "").replace(/proviso$/i, "").toUpperCase();
}

const OLD_ACTS: ActCode[] = ["CrPC", "IPC", "Evidence Act"];

export function findMappings(mappings: Mapping[], q: SectionQuery): Mapping[] {
  if (!q.section) return [];
  const want = baseSection(q.section);
  const isNew = q.act !== null && !OLD_ACTS.includes(q.act);
  return mappings.filter((m) => {
    if (q.act === null) return baseSection(m.old_section) === want || baseSection(m.new_section) === want;
    if (isNew) return m.new_act === q.act && baseSection(m.new_section) === want;
    return m.old_act === q.act && baseSection(m.old_section) === want;
  }).slice(0, 8);
}

// ---------------------------------------------------------------------------
// Fee helper
// ---------------------------------------------------------------------------
export function applyCalc(calc: Calc, value: number): number {
  if (calc.type === "fixed") return calc.amount;
  let fee = Math.ceil((value * calc.rate) / 100); // s.21-A: fractions of a rupee round up
  if (calc.min !== undefined) fee = Math.max(fee, calc.min);
  if (calc.max !== undefined) fee = Math.min(fee, calc.max);
  return fee;
}

export function describeCalc(calc: Calc): string {
  if (calc.type === "fixed") return `fixed ₹${formatINR(calc.amount)}`;
  const parts = [`${calc.rate}% of value`];
  if (calc.min !== undefined) parts.push(`minimum ₹${formatINR(calc.min)}`);
  if (calc.max !== undefined) parts.push(`maximum ₹${formatINR(calc.max)}`);
  return parts.join(", ");
}

export function needsValue(rule: FeeRule): boolean {
  return rule.calc.type === "percent" || rule.reg_fee?.type === "percent";
}

export function computeFee(rule: FeeRule, value: number) {
  const main = applyCalc(rule.calc, value);
  const reg = rule.reg_fee ? applyCalc(rule.reg_fee, value) : null;
  return {
    main,
    reg,
    total: main + (reg ?? 0),
    mainLabel: rule.category === "court_fee" ? "Court fee" : "Stamp duty",
    mainBasis: describeCalc(rule.calc),
    regBasis: rule.reg_fee ? describeCalc(rule.reg_fee) : null,
  };
}

export function formatINR(n: number): string {
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(n);
}

// ---------------------------------------------------------------------------
// RAG documents — one per dataset entry, each carrying its source reference.
// ---------------------------------------------------------------------------
export function mappingDoc(m: Mapping): LegalDoc {
  const corresponds = m.new_section === "—"
    ? `${m.old_act} section ${m.old_section} (${m.subject}) has no direct equivalent in the ${m.new_act}.`
    : `${m.old_act} section ${m.old_section} (${m.subject}) corresponds to ${m.new_act} section ${m.new_section}.`;
  return {
    id: `mapping:${m.id}`, kind: "mapping",
    title: `${m.old_act} s.${m.old_section} → ${m.new_act} s.${m.new_section}: ${m.subject}`,
    body: `${corresponds} ${m.note}`, source_ref: m.source_ref,
    meta: { old_act: m.old_act, old_section: m.old_section, new_act: m.new_act, new_section: m.new_section },
  };
}

export function buildDocs(d: Dataset): LegalDoc[] {
  const objectionById = new Map(d.objections.map((o) => [o.id, o]));
  const limitationById = new Map(d.limitation.map((l) => [l.id, l]));
  const docs: LegalDoc[] = [];

  for (const m of d.mappings) docs.push(mappingDoc(m));
  for (const s of d.sections) {
    docs.push({ id: `section:${s.id}`, kind: "section", title: `${s.act} s.${s.section} — ${s.title}`, body: s.note, source_ref: s.source_ref, meta: { act: s.act, section: s.section } });
  }
  for (const l of d.limitation) {
    docs.push({
      id: `limitation:${l.id}`, kind: "limitation", title: `Limitation: ${l.title}`,
      body: `Limitation period for ${l.title}: ${l.period}. Time starts from: ${l.starts_from}. Law: ${l.law}.${l.note ? ` ${l.note}` : ""}`,
      source_ref: l.source_ref, meta: { track: l.track },
    });
  }
  for (const o of d.objections) {
    docs.push({
      id: `objection:${o.id}`, kind: "objection", title: `Registry objection: ${o.title}`,
      body: `Common registry objection: ${o.title}. How to cure it: ${o.fix}`, source_ref: o.source_ref, meta: { applies_to: o.applies_to },
    });
  }
  for (const s of d.stages) {
    const steps = s.next_steps.map((x, i) => `${i + 1}. ${x.step} (${x.source_ref})`).join(" ");
    const objs = s.objections.map((id) => objectionById.get(id)?.title).filter(Boolean).join("; ");
    const lims = s.limitation.map((id) => limitationById.get(id)).filter(Boolean).map((l) => `${l!.title}: ${l!.period}`).join("; ");
    docs.push({
      id: `stage:${s.id}`, kind: "filing_stage", title: `What to file next — ${s.label}`,
      body: `Stage: ${s.label} (${s.track}). Next steps: ${steps}${objs ? ` Likely registry objections: ${objs}.` : ""}${lims ? ` Limitation: ${lims}.` : ""}`,
      source_ref: Array.from(new Set(s.next_steps.map((x) => x.source_ref))).join("; "), meta: { track: s.track },
    });
  }
  for (const f of d.fees) {
    const reg = f.reg_fee ? ` Registration fee: ${describeCalc(f.reg_fee)}.` : "";
    docs.push({
      id: `fee:${f.id}`, kind: "fee_rule",
      title: `${f.category === "court_fee" ? "Tamil Nadu court fee" : "Tamil Nadu stamp duty"}: ${f.label}`,
      body: `${f.category === "court_fee" ? "Court fee" : "Stamp duty"} for ${f.label} in Tamil Nadu: ${describeCalc(f.calc)}.${reg}${f.note ? ` ${f.note}` : ""}`,
      source_ref: f.source_ref, meta: { category: f.category },
    });
  }
  return docs;
}
