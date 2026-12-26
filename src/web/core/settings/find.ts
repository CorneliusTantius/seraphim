/** Something in Settings that can be found: its name, the tab it is in, how its row there starts if the tab has several, and other words people may look for. */
export type Place = { name: string; tab: string; row?: string; words?: string };

/** What is in the app's own tabs. A new setting needs a line here. */
export const PLACES: Place[] = [
  { name: "Default model", tab: "General", row: "Model", words: "thinking main" },
  { name: "Model for easy tasks", tab: "General", row: "Easy", words: "thinking" },
  { name: "Model for medium tasks", tab: "General", row: "Medium", words: "thinking" },
  { name: "Model for hard tasks", tab: "General", row: "Hard", words: "thinking" },
  { name: "Model of the judge", tab: "General", row: "Judge", words: "thinking score after" },
  { name: "Model of the librarian", tab: "General", row: "Librarian", words: "thinking memory after" },
  { name: "Model of the builder", tab: "General", row: "Builder", words: "thinking skills improve after" },
  { name: "Tasks at once", tab: "General", row: "Tasks at once", words: "limit cap number parallel queue line" },
  { name: "Workspaces", tab: "Workspaces", words: "folder project repo repository path add remove" },
  { name: "Models of a workspace", tab: "Workspaces", words: "own override thinking" },
  { name: "Accounts", tab: "Accounts", words: "provider login sign in out api key subscription add disconnect claude openai" },
  { name: "Plan usage", tab: "Accounts", words: "limits used resets subscription" },
  { name: "Agents", tab: "Agents", words: "profiles instructions prompt add edit undo coder maker investigator researcher writer" },
  { name: "Light mode", tab: "Appearance", row: "Light mode", words: "dark theme colours colors look" },
  { name: "Less text", tab: "Appearance", row: "Less text", words: "quiet angels cards view experimental" },
];

/** The places every word fits, by how it starts. Those with the words in their name come first. */
export function find(all: Place[], asked: string): Place[] {
  const words = asked.toLowerCase().split(/\s+/).filter(Boolean), fits = (text: string) => words.filter((w) => ` ${text.toLowerCase()}`.includes(` ${w}`)).length;
  return all.filter((p) => fits(`${p.name} ${p.tab} ${p.words ?? ""}`) === words.length).sort((a, b) => fits(b.name) - fits(a.name));
}
