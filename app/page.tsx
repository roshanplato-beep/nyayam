import { VoiceHome } from "@/components/VoiceHome";
import { requireProfile } from "@/lib/viewer";

export default async function Home() {
  await requireProfile();
  return (
    <div className="mx-auto w-full max-w-xl px-4 py-4">
      <h1 className="sr-only">Ask a procedure question</h1>
      <VoiceHome />
    </div>
  );
}
