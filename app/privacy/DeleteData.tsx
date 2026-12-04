"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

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
    <div className="card stack">
      <h2>Delete my data</h2>
      <p>This permanently deletes your account, questions, answers, usage and survey responses.</p>
      {!confirming ? (
        <button className="btn btn-danger" onClick={() => setConfirming(true)}>Delete my data</button>
      ) : (
        <div className="row" role="group" aria-label="Confirm deletion">
          <button className="btn btn-danger" onClick={remove} disabled={busy}>{busy ? "Deleting…" : "Yes, delete everything"}</button>
          <button className="btn" onClick={() => setConfirming(false)} disabled={busy}>Cancel</button>
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}
