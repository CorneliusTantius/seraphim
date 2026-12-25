import { render } from "preact";
import { App } from "./core/App";
import "./modules";
import "./ui/styles/tokens.css";
import "./ui/styles/base.css";
import "./ui/styles/controls.css";

// The page is as high as what a phone's keyboard leaves free. Otherwise the browser pushes the page up by its own guess.
const seen = window.visualViewport;
const fit = () => {
  if (!seen || seen.scale > 1.01) return; // zoomed in by hand
  document.documentElement.style.setProperty("--seen", `${seen.height}px`);
  document.documentElement.style.setProperty("--seen-top", `${seen.offsetTop}px`);
};
seen?.addEventListener("resize", fit);
seen?.addEventListener("scroll", fit);
fit();

render(<App />, document.getElementById("app")!);
