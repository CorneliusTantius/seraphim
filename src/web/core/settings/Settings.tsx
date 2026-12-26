import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { Modal } from "../../ui/modal/Modal";
import { modules } from "../modules";
import { Accounts, type AccountsProps } from "./Accounts";
import { Agents } from "./Agents";
import { Appearance, type AppearanceProps } from "./Appearance";
import { find, type Place, PLACES } from "./find";
import { General, type GeneralProps } from "./General";
import { Workspaces } from "./Workspaces";
import "./settings.css";

/** The app's own tabs. Add a name here, its page below, and what is on it in find.ts. Those of the modules follow. */
const TABS = ["General", "Workspaces", "Accounts", "Agents", "Appearance"] as const;
export type Tab = (typeof TABS)[number];

export function Settings({ start, workspace, general, accounts, appearance, onClose }: { start: Tab; workspace: string; general: GeneralProps; accounts: AccountsProps; appearance: AppearanceProps; onClose: () => void }) {
  const [tab, setTab] = useState<string>(start), own = modules.flatMap((m) => m.tab ?? []);
  const [asked, setAsked] = useState(""), [found, setFound] = useState<Place>(), field = useRef<HTMLInputElement>(null), page = useRef<HTMLDivElement>(null);
  const places = asked.trim() ? find([...PLACES, ...own.map((t) => ({ name: t.title, tab: t.title, words: t.words }))], asked) : undefined;
  const go = (place: Place) => { setTab(place.tab); setAsked(""); setFound({ ...place }); };
  useEffect(() => { if (matchMedia("(pointer:fine)").matches) field.current!.focus(); }, []); // on a phone this would open the keyboard
  useLayoutEffect(() => { // show where it is, as a tab can have many
    const row = found?.row && [...page.current!.querySelectorAll<HTMLElement>(".row")].find((r) => r.textContent!.startsWith(found.row!));
    if (!row) return;
    row.scrollIntoView({ block: "center" });
    row.querySelector<HTMLElement>("select,input")?.focus({ preventScroll: true });
    row.animate([{ background: "var(--raised)", boxShadow: "0 0 0 6px var(--raised)", borderRadius: "4px" }, { background: "var(--raised)", boxShadow: "0 0 0 6px var(--raised)", borderRadius: "4px" }, {}], { duration: 1600, easing: "ease-out" });
  }, [found]);
  return (
    <Modal title="Settings" onClose={onClose}>
      <div class="settings">
        <input ref={field} type="search" aria-label="Search settings" placeholder="Search" enterkeyhint="search" autocomplete="off" spellcheck={false} value={asked} onInput={(e) => setAsked(e.currentTarget.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && places?.[0] && !e.isComposing) { e.preventDefault(); go(places[0]); } else if (e.key === "Escape" && asked) { e.preventDefault(); setAsked(""); } }} />
        {places ? (
          <div class="found" role="group" aria-label="Found">
            {places.map((p) => <button key={p.name} type="button" class="button quiet" onClick={() => go(p)}>{p.name}{p.name !== p.tab && <small>{p.tab}</small>}</button>)}
            {!places.length && <p class="dim">Nothing found</p>}
          </div>
        ) : <>
          <nav aria-label="Settings">{[...TABS, ...own.map((t) => t.title)].map((t) => <button key={t} type="button" class="button quiet" aria-current={t === tab ? "page" : undefined} onClick={() => setTab(t)}>{t}</button>)}</nav>
          <div ref={page} class="page">
            {tab === "General" && <General {...general} />}
            {tab === "Workspaces" && <Workspaces {...general} />}
            {tab === "Accounts" && <Accounts {...accounts} />}
            {tab === "Agents" && <Agents workspace={workspace} />}
            {tab === "Appearance" && <Appearance {...appearance} />}
            {own.map(({ title, page: Page }) => title === tab && <Page key={title} workspace={workspace} />)}
          </div>
        </>}
      </div>
    </Modal>
  );
}
