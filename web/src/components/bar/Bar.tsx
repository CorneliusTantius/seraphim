import "./bar.css";

/** The line above the cards. It stays in sight when the page scrolls. */
export function Bar({ title, onSettings }: { title: string; onSettings: () => void }) {
  return <header class="bar"><h1>{title}</h1><button type="button" class="button small" onClick={onSettings}>Settings</button></header>;
}
