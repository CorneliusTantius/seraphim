import "./pills.css";

type Props<T extends string> = { label: string; options: readonly T[]; value: T; onChange: (value: T) => void };

/** A few choices side by side, one of them on. */
export function Pills<T extends string>({ label, options, value, onChange }: Props<T>) {
  return (
    <div class="pills" role="group" aria-label={label}>
      {options.map((o) => <button key={o} type="button" aria-pressed={o === value} onClick={() => onChange(o)}>{o}</button>)}
    </div>
  );
}
