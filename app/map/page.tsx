import { MapperView } from "@/components/MapperView";
import { requireProfile } from "@/lib/viewer";

export const metadata = { title: "Section mapper — Nyaya Voice" };

export default async function MapPage() {
  await requireProfile();
  return <div className="container"><MapperView /></div>;
}
