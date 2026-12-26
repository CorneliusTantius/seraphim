export type AppearanceProps = Record<"quiet" | "light", boolean> & Record<"onQuiet" | "onLight", (on: boolean) => void>;

/** How the page looks. Each device keeps its own, as with the workspace it is at. */
export const Appearance = ({ quiet, onQuiet, light, onLight }: AppearanceProps) => (
  <>
    <label class="row"><h3>Light mode</h3><input type="checkbox" role="switch" class="switch" checked={light} onChange={(e) => onLight(e.currentTarget.checked)} /></label>
    <hr />
    <label class="row"><h3>Less text <small>Experimental</small></h3><input type="checkbox" role="switch" class="switch" checked={quiet} onChange={(e) => onQuiet(e.currentTarget.checked)} /></label>
    <p class="dim">Shows the agents at work instead of the chat, and their answers as cards.</p>
    <hr />
    <p class="dim">Both are only for this device.</p>
  </>
);
