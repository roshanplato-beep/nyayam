"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function DeleteData() {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setBusy(true); setError(null);
    const res = await fetch("/api/account/delete", { method: "POST" }).catch(() => null);
    setBusy(false);
    if (!res?.ok) { setError("Could not delete your data. Please try again."); return; }
    try { sessionStorage.clear(); localStorage.clear(); } catch {}
    router.replace("/onboarding");
    router.refresh();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Delete my data</CardTitle>
        <CardDescription>This permanently deletes your profile, questions, answers, usage and survey responses.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {!confirming ? (
          <Button variant="destructive" onClick={() => setConfirming(true)}>Delete my data</Button>
        ) : (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Confirm deletion">
            <Button className="bg-destructive text-white hover:bg-destructive/90 dark:text-[#1c0606]" onClick={remove} disabled={busy}>
              {busy ? "Deleting…" : "Yes, delete everything"}
            </Button>
            <Button variant="outline" onClick={() => setConfirming(false)} disabled={busy}>Cancel</Button>
          </div>
        )}
        {error && <p role="alert" className="text-sm font-semibold text-destructive">{error}</p>}
      </CardContent>
    </Card>
  );
}
