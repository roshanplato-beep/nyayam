// Unit tests for the deterministic legal helpers and dataset integrity.  Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { buildDocs, computeFee, findMappings, parseSectionQuery } from "../lib/legal.ts";

const load = async (f) => JSON.parse(await readFile(new URL(`../data/${f}`, import.meta.url), "utf8"));
const mappings = (await load("section_map.json")).entries;
const fees = (await load("fee_rules.json")).rules;
const stages = (await load("filing_stages.json")).stages;
const objections = (await load("objections.json")).entries;
const limitation = (await load("limitation.json")).entries;
const sections = (await load("key_sections.json")).entries;
const fee = (id) => fees.find((r) => r.id === id);

test("parses old and new section references", () => {
  assert.deepEqual(parseSectionQuery("CrPC 438"), { act: "CrPC", section: "438" });
  assert.deepEqual(parseSectionQuery("section 156(3) cr.p.c"), { act: "CrPC", section: "156" });
  assert.deepEqual(parseSectionQuery("498a IPC"), { act: "IPC", section: "498A" });
  assert.deepEqual(parseSectionQuery("Evidence Act 65B"), { act: "Evidence Act", section: "65B" });
  assert.deepEqual(parseSectionQuery("BNSS 482"), { act: "BNSS", section: "482" });
  assert.deepEqual(parseSectionQuery("bns 318"), { act: "BNS", section: "318" });
});

test("maps old sections to new ones", () => {
  const one = (q) => findMappings(mappings, parseSectionQuery(q));
  assert.equal(one("CrPC 438")[0].new_section, "482");
  assert.equal(one("CrPC 482")[0].new_section, "528");
  assert.equal(one("IPC 420")[0].new_section, "318(4)");
  assert.equal(one("IPC 302")[0].new_section, "103(1)");
  assert.equal(one("Evidence 65B")[0].new_section, "63");
  assert.equal(one("crpc 156(3)")[0].new_section, "175(3)");
});

test("reverse lookup from a new section", () => {
  const r = findMappings(mappings, parseSectionQuery("BNSS 482"));
  assert.equal(r[0].old_section, "438");
});

test("unknown sections return nothing (→ not sure)", () => {
  assert.equal(findMappings(mappings, parseSectionQuery("CrPC 999")).length, 0);
  assert.equal(findMappings(mappings, parseSectionQuery("what is bail")).length, 0);
});

test("court fee: 3% ad valorem, rounded up to the rupee", () => {
  assert.equal(computeFee(fee("cf-money-suit"), 100000).main, 3000);
  assert.equal(computeFee(fee("cf-money-suit"), 33.33).main, 1);
  assert.equal(computeFee(fee("cf-probate"), 5_000_000).main, 25000); // capped
  assert.equal(computeFee(fee("cf-writ-226"), 0).main, 1000);
});

test("stamp duty and registration fee", () => {
  const sale = computeFee(fee("sd-sale"), 1_000_000);
  assert.equal(sale.main, 70000);
  assert.equal(sale.reg, 20000);
  assert.equal(sale.total, 90000);
  const settlement = computeFee(fee("sd-settlement-family"), 10_000_000);
  assert.equal(settlement.main, 40000);
  assert.equal(settlement.reg, 10000);
});

test("dataset integrity: ids unique, every entry has a source, stage links resolve", () => {
  const all = [...mappings, ...fees, ...stages, ...objections, ...limitation, ...sections];
  assert.equal(new Set(all.map((e) => e.id)).size, all.length);
  for (const e of [...mappings, ...fees, ...objections, ...limitation, ...sections]) assert.ok(e.source_ref?.trim(), e.id);
  const oIds = new Set(objections.map((o) => o.id));
  const lIds = new Set(limitation.map((l) => l.id));
  for (const s of stages) {
    for (const id of s.objections) assert.ok(oIds.has(id), `${s.id} → ${id}`);
    for (const id of s.limitation) assert.ok(lIds.has(id), `${s.id} → ${id}`);
    for (const step of s.next_steps) assert.ok(step.source_ref?.trim(), s.id);
  }
});

test("buildDocs creates one RAG document per entry", () => {
  const docs = buildDocs({ mappings, sections, limitation, objections, stages, fees });
  assert.equal(docs.length, mappings.length + sections.length + limitation.length + objections.length + stages.length + fees.length);
  assert.ok(docs.every((d) => d.source_ref && d.body && d.title));
});
