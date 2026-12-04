import { MapperView } from "@/components/MapperView";
import { requireProfile } from "@/lib/viewer";

export const metadata = { title: "Section mapper — Nyaya Voice" };

export default async function MapPage() {
  await requireProfile();
  return <div className="mx-auto w-full max-w-xl px-4 py-4"><MapperView /></div>;
}
