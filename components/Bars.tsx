import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

// Labelled horizontal bars. Every value is printed as text, so colour is never the only signal
// (chart guidance from the ui-ux-pro-max skill: bullet/progress bars with visible numbers).
export function Bars({ title, items, format = (v) => String(v), max }: {
  title: string;
  items: { label: string; value: number; display?: string }[];
  format?: (v: number) => string;
  max?: number;
}) {
  const top = max ?? Math.max(1, ...items.map((i) => i.value));
  return (
    <Card className="gap-3">
      <CardHeader><CardTitle className="font-sans text-base font-semibold">{title}</CardTitle></CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground">No data yet.</p>
        ) : (
          <ul className="grid gap-2">
            {items.map((i) => (
              <li key={i.label} className="grid grid-cols-[minmax(84px,34%)_1fr_auto] items-center gap-2 text-sm">
                <span className="truncate" title={i.label}>{i.label}</span>
                <span className="h-3.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                  <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.min(100, (i.value / top) * 100)}%` }} />
                </span>
                <span className="font-semibold tabular-nums">{i.display ?? format(i.value)}</span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
