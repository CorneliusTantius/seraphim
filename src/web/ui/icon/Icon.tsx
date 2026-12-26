const shapes = {
  open: "m9 6 6 6-6 6",
  back: "m15 6-6 6 6 6",
  plus: "M12 5v14M5 12h14",
  close: "m6 6 12 12M18 6 6 18",
  settings: "M4 8h9M19 8h1M4 16h1M11 16h9M16 5.5v5M8 13.5v5",
  terminal: "m5 7 5 5-5 5M13 17h6",
  send: "M12 19V5M5.5 11.5 12 5l6.5 6.5",
  stop: "M8 8h8v8H8z",
};

/** Drawn in the colour of the text around it. The button it sits in carries the name. */
export const Icon = ({ name }: { name: keyof typeof shapes }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill={name === "stop" ? "currentColor" : "none"} stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={shapes[name]} /></svg>
);
