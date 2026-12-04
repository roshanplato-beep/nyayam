import { NextView } from "@/components/NextView";
import { dataset } from "@/lib/data";
import { requireProfile } from "@/lib/viewer";

export const metadata = { title: "What do I file next? — Nyaya Voice" };

export default async function NextPage() {
  await requireProfile();
  const stages = dataset.stages.map(({ id, track, label }) => ({ id, track, label }));
  return <div className="mx-auto w-full max-w-xl px-4 py-4"><NextView stages={stages} /></div>;
}
