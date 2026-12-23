import "./select.css";

type Props = { label: string; options: readonly string[]; value: string; onChange: (value: string) => void };

/** A small dropdown for a card's title bar. */
export function Select({ label, options, value, onChange }: Props) {
  return <select class="select" aria-label={label} value={value} onChange={(e) => onChange(e.currentTarget.value)}>{options.map((o) => <option key={o}>{o}</option>)}</select>;
}
