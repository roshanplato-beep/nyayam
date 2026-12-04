"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

type Errors = Partial<Record<"full_name" | "phone" | "role" | "institution" | "city" | "consent" | "form", string>>;

export function ProfileForm() {
  const router = useRouter();
  const [form, setForm] = useState({ full_name: "", phone: "", role: "", institution: "", city: "", consent: false });
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value }));

  function validate(): Errors {
    const e: Errors = {};
    if (!form.full_name.trim()) e.full_name = "Enter your name.";
    if (form.phone.trim() && !/^\+?[0-9]{10,13}$/.test(form.phone.trim())) e.phone = "Enter 10–13 digits, or leave blank.";
    if (!form.role) e.role = "Choose your role.";
    if (!form.institution.trim()) e.institution = "Enter your college or court.";
    if (!form.city.trim()) e.city = "Enter your city.";
    if (!form.consent) e.consent = "Please accept the study notice to continue.";
    return e;
  }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) { document.getElementById(Object.keys(e)[0]!)?.focus(); return; }
    setBusy(true);
    const res = await fetch("/api/profile", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(form) }).catch(() => null);
    setBusy(false);
    if (!res?.ok) { setErrors({ form: (await res?.json().catch(() => null))?.error ?? "Could not save. Please try again." }); return; }
    router.replace("/");
    router.refresh();
  }

  const err = (k: keyof Errors) => errors[k] ? <span id={`${k}-err`} className="error">{errors[k]}</span> : null;
  const aria = (k: keyof Errors) => ({ "aria-invalid": !!errors[k], "aria-describedby": errors[k] ? `${k}-err` : undefined });

  return (
    <form className="card stack" onSubmit={submit} noValidate>
      <div className="field">
        <label htmlFor="full_name">Name</label>
        <input id="full_name" className="input" autoComplete="name" maxLength={80} value={form.full_name} onChange={set("full_name")} {...aria("full_name")} />
        {err("full_name")}
      </div>
      <div className="field">
        <label htmlFor="phone">Phone <span className="muted">(optional)</span></label>
        <input id="phone" className="input" type="tel" inputMode="tel" autoComplete="tel" maxLength={14} value={form.phone} onChange={set("phone")} {...aria("phone")} />
        {err("phone")}
      </div>
      <div className="field">
        <label htmlFor="role">Role</label>
        <select id="role" className="input" value={form.role} onChange={set("role")} {...aria("role")}>
          <option value="">Choose…</option>
          <option value="law_student">Law student</option>
          <option value="junior_advocate">Junior advocate</option>
          <option value="other">Other</option>
        </select>
        {err("role")}
      </div>
      <div className="field">
        <label htmlFor="institution">College or court</label>
        <input id="institution" className="input" maxLength={120} value={form.institution} onChange={set("institution")} {...aria("institution")} />
        {err("institution")}
      </div>
      <div className="field">
        <label htmlFor="city">City</label>
        <input id="city" className="input" autoComplete="address-level2" maxLength={60} value={form.city} onChange={set("city")} {...aria("city")} />
        {err("city")}
      </div>
      <div className="notice">
        <label className="row" style={{ alignItems: "flex-start", flexWrap: "nowrap" }}>
          <input id="consent" type="checkbox" checked={form.consent} onChange={set("consent")} style={{ width: 22, height: 22, marginTop: 2 }} {...aria("consent")} />
          <span>I understand this is a prototype for a study and my usage is tracked to improve the product. I can delete my data at any time (<Link href="/privacy">privacy</Link>).</span>
        </label>
        {err("consent")}
      </div>
      {errors.form && <p className="error" role="alert">{errors.form}</p>}
      <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? "Saving…" : "Start"}</button>
    </form>
  );
}
