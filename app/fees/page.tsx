import { FeesView } from "@/components/FeesView";
import { dataset } from "@/lib/data";
import { needsValue } from "@/lib/legal";
import { requireProfile } from "@/lib/viewer";

export const metadata = { title: "Court fee / stamp duty — Nyaya Voice" };

export default async function FeesPage() {
  await requireProfile();
  const rules = dataset.fees.map((r) => ({ id: r.id, category: r.category, label: r.label, value_label: r.value_label, needs_value: needsValue(r) }));
  return <div className="mx-auto w-full max-w-xl px-4 py-4"><FeesView rules={rules} /></div>;
}
