// Seeds the legal dataset into Supabase (public.legal_docs) with Gemini embeddings.
//   npm run seed            → embed + upsert every entry, remove stale rows
//   npm run seed -- --dry   → only build and validate the documents (no API calls)
// Requires SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and GEMINI_API_KEY in .env.local.
import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";
import { buildDocs } from "../lib/legal.ts";

const DRY = process.argv.includes("--dry");
const BATCH = 50;
const DIMS = 768;
const root = new URL("../data/", import.meta.url);
const load = async (f) => JSON.parse(await readFile(new URL(f, root), "utf8"));

const [sectionMap, keySections, limitation, objections, stages, fees] = await Promise.all([
  load("section_map.json"), load("key_sections.json"), load("limitation.json"),
  load("objections.json"), load("filing_stages.json"), load("fee_rules.json"),
]);

const docs = buildDocs({
  mappings: sectionMap.entries, sections: keySections.entries, limitation: limitation.entries,
  objections: objections.entries, stages: stages.stages, fees: fees.rules,
});

const missing = docs.filter((d) => !d.source_ref?.trim());
if (missing.length) throw new Error(`Entries without a source reference: ${missing.map((d) => d.id).join(", ")}`);
if (new Set(docs.map((d) => d.id)).size !== docs.length) throw new Error("Duplicate document ids");
console.log(`Built ${docs.length} documents, all with source references.`);
if (DRY) process.exit(0);

for (const name of ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "GEMINI_API_KEY"]) {
  if (!process.env[name]) throw new Error(`Missing ${name} (put it in .env.local)`);
}
const model = process.env.GEMINI_EMBED_MODEL || "gemini-embedding-001";
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function embedBatch(batch) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:batchEmbedContents`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
      body: JSON.stringify({
        requests: batch.map((d) => ({
          model: `models/${model}`,
          content: { parts: [{ text: `${d.title}\n${d.body}\nSource: ${d.source_ref}` }] },
          taskType: "RETRIEVAL_DOCUMENT",
          title: d.title,
          outputDimensionality: DIMS,
        })),
      }),
    });
    if (res.ok) {
      const { embeddings } = await res.json();
      return embeddings.map((e) => {
        const norm = Math.sqrt(e.values.reduce((s, v) => s + v * v, 0)) || 1;
        return e.values.map((v) => v / norm);
      });
    }
    if (res.status === 429 && attempt < 6) {
      console.log(`Rate limited by Gemini (free tier) — waiting ${attempt * 15}s…`);
      await sleep(attempt * 15000);
      continue;
    }
    throw new Error(`Gemini embedding failed: HTTP ${res.status}`);
  }
}

for (let i = 0; i < docs.length; i += BATCH) {
  const batch = docs.slice(i, i + BATCH);
  const vectors = await embedBatch(batch);
  const rows = batch.map((d, j) => ({
    id: d.id, kind: d.kind, title: d.title, body: d.body, source_ref: d.source_ref, meta: d.meta,
    embedding: JSON.stringify(vectors[j]), updated_at: new Date().toISOString(),
  }));
  const { error } = await supabase.from("legal_docs").upsert(rows);
  if (error) throw new Error(`Upsert failed: ${error.message}`);
  console.log(`Seeded ${Math.min(i + BATCH, docs.length)}/${docs.length}`);
  await sleep(1500);
}

const { data: existing } = await supabase.from("legal_docs").select("id");
const keep = new Set(docs.map((d) => d.id));
const stale = (existing ?? []).map((r) => r.id).filter((id) => !keep.has(id));
if (stale.length) {
  await supabase.from("legal_docs").delete().in("id", stale);
  console.log(`Removed ${stale.length} stale documents.`);
}
console.log("Done.");
