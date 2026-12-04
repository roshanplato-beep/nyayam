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
    <figure className="card" style={{ margin: 0 }}>
      <figcaption><h3>{title}</h3></figcaption>
      {items.length === 0 ? (
        <p className="muted small">No data yet.</p>
      ) : (
        <ul className="bars">
          {items.map((i) => (
            <li key={i.label} className="bar-row">
              <span>{i.label}</span>
              <span className="bar-track" aria-hidden="true"><span className="bar-fill" style={{ display: "block", width: `${Math.min(100, (i.value / top) * 100)}%` }} /></span>
              <span className="bar-value">{i.display ?? format(i.value)}</span>
            </li>
          ))}
        </ul>
      )}
    </figure>
  );
}
