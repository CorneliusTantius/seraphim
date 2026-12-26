export type AppearanceProps = { quiet: boolean; onQuiet: (quiet: boolean) => void };

/** How the page looks. Each device keeps its own, as with the workspace it is at. */
export const Appearance = ({ quiet, onQuiet }: AppearanceProps) => (
  <>
    <label class="row"><h3>Less text</h3><input type="checkbox" role="switch" class="switch" checked={quiet} onChange={(e) => onQuiet(e.currentTarget.checked)} /></label>
    <p class="dim">Shows the agents at work instead of the chat, and their answers as cards. Only on this device.</p>
  </>
);
