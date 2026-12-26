import type { ComponentType } from "preact";

/** What a module adds to the page. */
export type Module = {
  /** A tab in Settings. `words` are others to find it by. */
  tab?: { title: string; words?: string; page: ComponentType<{ workspace: string }> };
  /** A button at the top of the page, once there is a workspace. */
  button?: ComponentType<{ workspace: string }>;
  /** Draws what the main agent shows with the module's own kind of piece. `onPick` answers for the person. */
  piece?: { kind: string; view: ComponentType<PieceProps> };
};
/** Only the module knows what is in its `piece`. */
export type PieceProps<T = any> = { piece: T; workspace: string; onPick: (text: string) => void };

export const modules: Module[] = [];
