import { render } from "preact";
import { App } from "./App";
import "./styles/base.css";
import "./styles/controls.css";
import "./styles/table.css";

render(<App />, document.getElementById("app")!);
