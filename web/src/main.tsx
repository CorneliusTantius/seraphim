import { render } from "preact";
import { App } from "./App";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/controls.css";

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
