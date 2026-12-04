import sectionMap from "@/data/section_map.json";
import keySections from "@/data/key_sections.json";
import limitation from "@/data/limitation.json";
import objections from "@/data/objections.json";
import filingStages from "@/data/filing_stages.json";
import feeRules from "@/data/fee_rules.json";
import { buildDocs, type Dataset, type FeeRule, type LegalDoc, type Stage } from "./legal";

export const dataset: Dataset = {
  mappings: sectionMap.entries,
  sections: keySections.entries,
  limitation: limitation.entries,
  objections: objections.entries,
  stages: filingStages.stages as Stage[],
  fees: feeRules.rules as FeeRule[],
};

export const docsById: Map<string, LegalDoc> = new Map(buildDocs(dataset).map((d) => [d.id, d]));

export const limitationNotes: string[] = limitation._meta.general_notes;
