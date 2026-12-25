const still = matchMedia("(prefers-reduced-motion:reduce)").matches;

// The eye follows the pointer, a pixel at a time.
const eye = document.querySelector(".hero .pupil"), box = eye.ownerSVGElement;
if (!still) addEventListener("pointermove", (e) => {
  const r = box.getBoundingClientRect(), look = (at, middle) => Math.max(-1, Math.min(1, Math.round((at - middle) / 200)));
  eye.setAttribute("transform", `translate(${look(e.clientX, r.x + r.width / 2)} ${look(e.clientY, r.y + r.height / 2)})`);
}, { passive: true });

// The chat plays once, when it comes into view. Without this it just shows how it ends.
const app = document.querySelector(".app"), talk = app.querySelector(".talk");
if (!still) new IntersectionObserver(([seen], watch) => {
  if (!seen.isIntersecting) return;
  watch.disconnect();
  talk.style.height = `${talk.offsetHeight}px`; // or the page would jump with every message
  app.classList.add("playing");
  const parts = [...app.querySelectorAll("[data-at]")];
  for (const part of parts) {
    const { at, done } = part.dataset, time = part.querySelector("small"), end = time?.textContent;
    if (done) { part.classList.add("working"); time.textContent = "Working"; }
    setTimeout(() => part.classList.add("in"), at);
    if (!done) continue;
    const steps = [...part.querySelectorAll(".steps i")], each = (done - at) / steps.length;
    steps.forEach((s, i) => setTimeout(() => { steps[i - 1]?.classList.replace("now", "on"); s.classList.add("now"); }, +at + i * each));
    setTimeout(() => { part.classList.remove("working"); time.textContent = end; }, done);
  }
  setTimeout(() => { app.classList.remove("playing"); talk.style.height = ""; }, 9000);
}, { threshold: .35 }).observe(app);

const copy = document.querySelector(".code button"), said = copy.textContent;
copy.onclick = () => navigator.clipboard.writeText(document.querySelector(".code pre").textContent).then(() => "Copied", () => "Select and copy them").then((t) => { copy.textContent = t; setTimeout(() => (copy.textContent = said), 2000); });
