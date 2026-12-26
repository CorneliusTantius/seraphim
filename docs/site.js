const still = matchMedia("(prefers-reduced-motion:reduce)").matches;

// The eye follows the pointer, a pixel at a time.
const eye = document.querySelector(".hero .pupil"), box = eye.ownerSVGElement;
if (!still) addEventListener("pointermove", (e) => {
  const r = box.getBoundingClientRect(), look = (at, middle) => Math.max(-1, Math.min(1, Math.round((at - middle) / 200)));
  eye.setAttribute("transform", `translate(${look(e.clientX, r.x + r.width / 2)} ${look(e.clientY, r.y + r.height / 2)})`);
}, { passive: true });

// The chat plays over and over while it is in view, until somebody stops it. The page itself holds how it ends, for then and for when nothing may move.
const stage = document.querySelector(".stage"), again = document.querySelector(".again"), end = stage.innerHTML;
let run = 0, playing = false, stopped = false, seen = false;

function finish() {
  run++; playing = false;
  stage.classList.remove("playing", "leaving");
  stage.innerHTML = end;
}

function clear() {
  finish();
  stage.classList.add("playing");
  stage.querySelector(".open").classList.remove("open");
}

async function play() {
  clear();
  playing = true;
  const mine = run, wait = (ms) => new Promise((go) => setTimeout(() => mine === run && go(), ms)); // one that was skipped just never goes on
  const [asked, picked] = stage.querySelectorAll(".you"), [slow, post, small] = stage.querySelectorAll(".card"), [why, cookies, result] = stage.querySelectorAll(".pop"), pointer = stage.querySelector(".pointer");

  async function work(card, each) {
    const time = card.querySelector("small"), doing = card.dataset.doing.split("|"), far = card.appendChild(document.createElement("div"));
    far.className = "far"; time.textContent = "Working";
    card.classList.remove("concluded"); card.classList.add("working", "in");
    for (const [at, now] of doing.entries()) {
      far.innerHTML = `${doing.map((_, i) => `<i class="${i < at ? "on" : i === at ? "now" : ""}"></i>`).join("")}<span>${now}</span>`;
      await wait(each);
    }
    far.remove(); time.textContent = card.dataset.took;
    card.classList.remove("working");
  }
  async function tap(it) {
    const to = it.getBoundingClientRect(), from = stage.getBoundingClientRect();
    pointer.style.translate = `${to.x - from.x + to.width / 2}px ${to.y - from.y + to.height / 2}px`;
    pointer.classList.add("in");
    await wait(800);
    pointer.classList.add("tap"); it.classList.add("pressed");
    await wait(200);
    pointer.classList.remove("tap"); it.classList.remove("pressed");
  }

  const conclude = (card) => { card.classList.add("concluded"); card.querySelector("small").textContent = "Concluded"; };

  await wait(300);
  asked.classList.add("in");
  await wait(700);
  const first = work(slow, 700);
  await wait(250);
  await Promise.all([first, work(post, 800)]);
  await wait(500);

  await tap(slow);
  why.classList.add("open");
  await wait(2300);
  await tap(why.querySelector(".picks .key"));
  why.classList.remove("open");
  picked.classList.add("in");
  await wait(500);
  const fixing = work(small, 1500);
  await wait(500);

  await tap(post);
  cookies.classList.add("open");
  await wait(2000);
  await tap(cookies.querySelector(".key"));
  cookies.classList.remove("open");
  conclude(post);
  await fixing;
  await wait(400);

  await tap(small);
  result.classList.add("open");
  pointer.classList.remove("in");
  await wait(3500);
  await tap(result.querySelector(".key"));
  result.classList.remove("open"); pointer.classList.remove("in");
  conclude(small);
  await wait(1500);
  stage.classList.add("leaving");
  await wait(400);
  playing = false;
  if (seen) play();
}

if (!still) {
  clear();
  again.hidden = false;
  again.onclick = () => {
    stopped = !stopped;
    again.textContent = stopped ? "Play" : "Stop";
    if (stopped) finish(); else play();
  };
  new IntersectionObserver((news) => { seen = news.at(-1).isIntersecting; if (seen && !playing && !stopped) play(); }, { threshold: .35 }).observe(stage);
}

const copy = document.querySelector(".code button"), said = copy.textContent;
copy.onclick = () => navigator.clipboard.writeText(document.querySelector(".code pre").textContent).then(() => "Copied", () => "Select and copy them").then((t) => { copy.textContent = t; setTimeout(() => (copy.textContent = said), 2000); });
