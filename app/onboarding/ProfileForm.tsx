"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";

type Field = "full_name" | "phone" | "role" | "institution" | "city" | "consent";
type Errors = Partial<Record<Field | "form", string>>;

export function ProfileForm() {
  const router = useRouter();
  const [form, setForm] = useState({ full_name: "", phone: "", role: "", institution: "", city: "", consent: false });
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));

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

  const err = (k: Field) => errors[k] ? <p id={`${k}-err`} className="text-sm font-semibold text-destructive">{errors[k]}</p> : null;
  const aria = (k: Field) => ({ "aria-invalid": !!errors[k] || undefined, "aria-describedby": errors[k] ? `${k}-err` : undefined });

  return (
    <Card>
      <CardContent>
        <form className="space-y-4" onSubmit={submit} noValidate>
          <div className="grid gap-2">
            <Label htmlFor="full_name">Name</Label>
            <Input id="full_name" autoComplete="name" maxLength={80} value={form.full_name} onChange={(e) => set("full_name", e.target.value)} {...aria("full_name")} />
            {err("full_name")}
          </div>
          <div className="grid gap-2">
            <Label htmlFor="phone">Phone <span className="font-normal text-muted-foreground">(optional)</span></Label>
            <Input id="phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={14} value={form.phone} onChange={(e) => set("phone", e.target.value)} {...aria("phone")} />
            {err("phone")}
          </div>
          <div className="grid gap-2">
            <Label htmlFor="role">Role</Label>
            {/* Native picker: the phone's own list UI, and no extra JavaScript. */}
            <NativeSelect id="role" className="w-full" value={form.role} onChange={(e) => set("role", e.target.value)} {...aria("role")}>
              <NativeSelectOption value="" disabled>Choose…</NativeSelectOption>
              <NativeSelectOption value="law_student">Law student</NativeSelectOption>
              <NativeSelectOption value="junior_advocate">Junior advocate</NativeSelectOption>
              <NativeSelectOption value="other">Other</NativeSelectOption>
            </NativeSelect>
            {err("role")}
          </div>
          <div className="grid gap-2">
            <Label htmlFor="institution">College or court</Label>
            <Input id="institution" maxLength={120} value={form.institution} onChange={(e) => set("institution", e.target.value)} {...aria("institution")} />
            {err("institution")}
          </div>
          <div className="grid gap-2">
            <Label htmlFor="city">City</Label>
            <Input id="city" autoComplete="address-level2" maxLength={60} value={form.city} onChange={(e) => set("city", e.target.value)} {...aria("city")} />
            {err("city")}
          </div>
          <div className="space-y-2 rounded-lg bg-muted p-3">
            <div className="flex items-start gap-3">
              <Checkbox id="consent" checked={form.consent} onCheckedChange={(v) => set("consent", v === true)} className="mt-0.5" {...aria("consent")} />
              <Label htmlFor="consent" className="block text-base leading-snug font-normal">
                <span>I understand this is a prototype for a study and my usage is tracked to improve the product. I can delete my data at any time (<Link href="/privacy" className="text-primary underline underline-offset-2">privacy</Link>).</span>
              </Label>
            </div>
            {err("consent")}
          </div>
          {errors.form && <p role="alert" className="text-sm font-semibold text-destructive">{errors.form}</p>}
          <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy ? "Saving…" : "Start"}</Button>
        </form>
      </CardContent>
    </Card>
  );
}
