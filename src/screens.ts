// Screens: the title (the checkpoint with its queue), a shift (papers, the X-ray, the call),
// the results, upgrades, the rulebook and settings.
import { afterRound } from "./kit/adplan";
import { core } from "./kit/core";
import { icon } from "./kit/icons";
import { keepAwake, rewardedReady, showRewarded } from "./kit/native";
import { askIfDue, noteGoodMoment } from "./kit/review";
import { settingsScreen } from "./kit/settings";
import { sfx, vibrate } from "./kit/sound";
import { go, h, sheet, toast, wait, type Screen } from "./kit/ui";
import { Loop } from "./kit/loop";
import { alteredLook, randomLook, type Look } from "./cast";
import { Checkpoint, type BagItem } from "./world";
import * as L from "./lines";

const PRIVACY = "https://anuragstpl.github.io/baggagecheck/privacy/";
const S = (d: string, size = 22) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ic = {
  star: `<svg width="40" height="40" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 6 6.6.8-4.9 4.6 1.3 6.5L12 17.2 6.1 20.4l1.3-6.5L2.5 9.3l6.6-.8z" fill="currentColor" stroke="#7a4b12" stroke-width="1.2" stroke-linejoin="round"/></svg>`,
  coin: `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#FFC531" stroke="#B8860B" stroke-width="1.6"/><path d="M12 7v10M9.5 9.5h4a1.5 1.5 0 0 1 0 3h-3a1.5 1.5 0 0 0 0 3h4" stroke="#8a5a00" stroke-width="1.6" fill="none" stroke-linecap="round"/></svg>`,
  ok: S('<path d="M4 12.5l5 5L20 6.5"/>', 22),
  no: S('<path d="M6 6l12 12M18 6L6 18"/>', 22),
  bag: S('<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V4.5h6V7M3 12h18"/>', 20),
  book: S('<path d="M4 4.5h6a2 2 0 0 1 2 2V20a1.5 1.5 0 0 0-1.5-1.5H4zM20 4.5h-6a2 2 0 0 0-2 2V20a1.5 1.5 0 0 1 1.5-1.5H20z"/>', 20),
  up: S('<path d="M12 19V5M5 12l7-7 7 7"/>', 20),
  badge: S('<path d="M12 3l7 3v5c0 5-3.2 8.3-7 10-3.8-1.7-7-5-7-10V6z"/><path d="M9 12l2 2 4-4"/>', 20),
  sun: S('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>', 20),
  pause: S('<path d="M9 5v14M15 5v14"/>', 20),
  rules: S('<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>', 20),
};

interface UpgradeInfo { what: "trainee" | "coffee" | "scanner" | "desk"; have: number; max: number; price: number | null }
interface RuleInfo { id: string; day: number; text: string }
interface State {
  day: number; stars: number; starsByDay: number[]; coins: number; upgrades: UpgradeInfo[]; travellers: number; caught: number;
  shelf: Array<[string, number]>; rules: RuleInfo[]; dailyStreak: number; dailyBest: number; dailyLast: number; canDouble: boolean;
}
interface Traveller {
  look: number; photo: number; photo_diff: number; name: string; pass_name: string; country: string; born: string; expires: string;
  bp_date: string; flight: string; dest: string; seat: string; bag: BagItem[]; bag_style: number; fault: string; fault_text: string;
}
interface Shift { day: number; date: string; rules: string[]; new_rules: string[]; cancelled: string[]; travellers: Traveller[]; hints: number; forgive: number }
interface Verdict { docs_ok: boolean; caught: number[]; missed: number[]; wrong: number[]; mistakes: number; points: number; wrongly_refused: boolean; let_through: boolean }
interface Judged { verdict: Verdict; fault: string; faultText: string; banned: Array<{ i: number; kind: string; name: string; rule: string | null }> }
interface Finish { stars: number; mistakes: number; forgiven: number; points: number; pay: number; caught: number; people: number; best: boolean; nextDay: boolean; daily: boolean; streak: number; state: State }

const RULE_TEXT: Record<string, string> = {
  expired: "Passports must be in date.", sharp: "No knives or scissors.", liquids: "No liquids over 100 ml.", date: "Boarding pass dated today.",
  name: "Names must match.", flames: "No lighters or spray cans.", photo: "Photo must match the face.", fireworks: "No fireworks.",
  cancelled: "No boarding cancelled flights.", tools: "No hammers or wrenches.", animals: "No live animals.", snow_globe: "No snow globes today.", durian: "No durians today.",
};
const RULE_LONG: Record<string, string> = {
  expired: "Passports must be in date. Check the expiry date against today's date.", sharp: "No knives or scissors in cabin bags.",
  liquids: "No liquids over 100 ml: big bottles of water or perfume. Small bottles are fine.", date: "The boarding pass must be for today's date.",
  name: "The name on the boarding pass must match the passport, letter for letter.", flames: "No lighters or spray cans.",
  photo: "The passport photo must match the face in front of you: hair, glasses, beard, skin.", fireworks: "No fireworks. Not even small ones.",
  cancelled: "Nobody boards a flight to a city on today's cancelled list.", tools: "No hammers or wrenches in cabin bags.",
  animals: "No live animals in cabin bags. Yes, crabs too.", snow_globe: "Rule of the day: no snow globes (the liquid inside counts).",
  durian: "Rule of the day: no durians. The smell is too strong.",
};
const UP_TEXT: Record<string, [string, string]> = {
  trainee: ["Trainee", "One more supervisor hint every shift"],
  coffee: ["Strong coffee", "One mistake a shift is forgiven"],
  scanner: ["Better scanner", "Level 1: a bigger X-ray. Level 2: metal outlined"],
  desk: ["Cosy desk", "A plant, a mug, a radio. +10% pay each"],
};

function webglOk(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

/** Today in the game's calendar (days since 1 January 2027, local time). */
export function todayIndex(): number {
  const d = new Date();
  return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(2027, 0, 1)) / 86400000);
}

const coinRow = (n: number) => h("span", { class: "coins" }, h("span", { html: ic.coin }), h("b", { id: "coin-n" }, String(n)));
const backRow = (title: string, back: () => void, extra?: HTMLElement) =>
  h("div", { class: "row", style: { marginBottom: "14px" } }, h("button", { class: "icon-btn", "aria-label": "Back", html: icon.back, onclick: back }), h("h2", { class: "grow" }, title), extra ?? null);

// ---- title -----------------------------------------------------------------------------------

export function titleScreen(): Screen {
  let cp: Checkpoint | null = null;
  let loop: Loop | null = null;
  let chatter: ReturnType<typeof setInterval> | null = null;
  return {
    banner: true,
    render() {
      return h("div", { class: "screen title" },
        h("div", { class: "title-stage" }, h("canvas", { id: "stage" })),
        h("div", { class: "title-top" }, h("div", { id: "coins-top" }), h("div", { class: "grow" }), h("button", { class: "icon-btn glass", "aria-label": "Settings", html: icon.gear, onclick: () => go(settings()) })),
        h("div", { class: "spacer" }),
        h("div", { class: "title-card" },
          h("div", { class: "logo" }, h("span", { class: "l1" }, "Baggage"), h("span", { class: "l2" }, "Check")),
          h("p", { class: "tag" }, "Check the papers. Scan the bags. Keep the line moving."),
          h("div", { class: "col", id: "title-buttons" }),
        ),
      );
    },
    async mounted(root) {
      const st = await core<State>("state");
      root.querySelector("#coins-top")!.append(coinRow(st.coins));
      const doneToday = st.dailyStreak > 0 && st.dailyLast === todayIndex();
      root.querySelector("#title-buttons")!.append(
        h("button", { class: "btn primary wide big", id: "btn-play", onclick: () => go(shiftScreen({ day: st.day })) }, h("span", { html: icon.play }), ` Start shift · Day ${st.day}`),
        h("button", { class: "btn wide daily", id: "btn-daily", disabled: doneToday, onclick: () => go(shiftScreen({ daily: todayIndex() })) },
          h("span", { html: ic.sun }), doneToday ? " Daily shift done" : " Daily shift", st.dailyStreak ? h("small", {}, ` · ${st.dailyStreak} day${st.dailyStreak > 1 ? "s" : ""} in a row`) : null),
        h("div", { class: "row" },
          h("button", { class: "btn wide", id: "btn-upgrades", onclick: () => go(upgradesScreen()) }, h("span", { html: ic.up }), " Upgrades"),
          h("button", { class: "btn wide", id: "btn-rules", onclick: () => go(rulebookScreen()) }, h("span", { html: ic.book }), " Rulebook"),
        ),
        h("div", { class: "row stats" }, h("span", {}, h("b", {}, st.travellers.toLocaleString()), " checked"), h("span", {}, h("b", {}, String(st.caught)), " caught"), h("span", {}, h("b", {}, String(st.stars)), " stars")),
      );
      if (!webglOk()) return;
      cp = new Checkpoint(root.querySelector<HTMLCanvasElement>("#stage")!);
      cp.idle = true;
      const fit = () => cp && cp.resize(root.clientWidth, root.clientHeight);
      fit();
      window.addEventListener("resize", fit);
      await cp.load();
      cp.setDesk(st.upgrades.find((u) => u.what === "desk")?.have ?? 0);
      const seed = 7000 + st.day * 13;
      const looks: Look[] = Array.from({ length: 5 }, (_, i) => randomLook(seed + i));
      cp.setQueue(looks, true);
      cp.callNext(() => cp?.current?.say(2.5));
      let k = 5;
      chatter = setInterval(() => {
        if (!cp) return;
        const moods = ["happy", "happy", "neutral", "surprised"] as const;
        const p = cp.current;
        if (p) {
          p.setMood(moods[k % 4]);
          if (k % 3 === 0) p.play("wave");
          else p.say(2);
          if (k % 4 === 3) {
            cp.dismiss(true);
            cp.setQueue([...cp.queue.map((q) => q.look), randomLook(seed + k + 10)]);
            setTimeout(() => cp?.callNext(() => cp?.current?.say(2)), 600);
          }
        }
        k++;
      }, 3200);
      loop = new Loop((dt) => cp?.step(dt));
      loop.start();
      (window as unknown as Record<string, unknown>).__title = cp;
    },
    leave() {
      loop?.stop();
      if (chatter) clearInterval(chatter);
      cp?.dispose();
    },
  };
}

function settings(): Screen {
  return settingsScreen({
    about: "Baggage Check. Work the security checkpoint at a busy airport: check passports and boarding passes, read the X-ray of every bag and catch what isn't allowed. Made by AIPATH DIGINEXT.",
    privacy: PRIVACY,
    onReset: async () => void (await core("reset")),
    back: () => go(titleScreen()),
    backIcon: icon.back,
  });
}

// ---- a shift ---------------------------------------------------------------------------------

type Phase = "arrive" | "docs" | "bag" | "verdict" | "done";

export function shiftScreen(opts: { day?: number; daily?: number }): Screen {
  let cp: Checkpoint | null = null;
  let loop: Loop | null = null;
  let sh: Shift | null = null;
  let st: State | null = null;
  let i = -1;
  let phase: Phase = "arrive";
  let flags = new Set<number>();
  let hintsLeft = 0;
  let mistakes = 0;
  let root: HTMLElement;
  let ended = false;
  let leavingNow: (() => void) | null = null;
  const looks: Look[] = [];
  const W = window as unknown as Record<string, unknown>;

  const panel = () => root.querySelector<HTMLElement>("#panel")!;
  const say = (text: string, ms = 2600) => {
    const b = root.querySelector<HTMLElement>("#bubble")!;
    b.textContent = text;
    b.classList.add("on");
    b.dataset.until = String(Date.now() + ms);
    setTimeout(() => { if (Number(b.dataset.until) <= Date.now()) b.classList.remove("on"); }, ms + 20);
  };
  const t = () => sh!.travellers[i];
  const scanner = () => st?.upgrades.find((u) => u.what === "scanner")?.have ?? 0;

  function hud(): void {
    const n = sh!.travellers.length;
    root.querySelector("#count")!.textContent = `${Math.min(i + 1, n)} / ${n}`;
    root.querySelector<HTMLElement>("#hint-n")!.textContent = String(hintsLeft);
  }

  function docField(label: string, value: string, id: string) {
    return h("div", { class: "field", id }, h("span", {}, label), h("b", { class: value.length > 11 ? "long" : "" }, value));
  }

  function showDocs(): void {
    phase = "docs";
    const tr = t();
    const look = looks[i];
    const photoLook = tr.photo !== tr.look ? alteredLook(look, tr.photo, tr.photo_diff) : look;
    const photo = cp ? cp.photo(photoLook) : "";
    const [given, ...rest] = tr.name.split(" ");
    const cancelled = sh!.cancelled.includes(tr.dest);
    void cancelled;
    panel().replaceChildren(
      h("div", { class: "docs" },
        h("div", { class: "passport" },
          h("div", { class: "pp-head" }, h("span", {}, "PASSPORT"), h("small", {}, tr.country.toUpperCase())),
          h("div", { class: "pp-body" },
            h("img", { class: "pp-photo", id: "f-photo", src: photo, alt: "Passport photo", onclick: (e: Event) => (e.currentTarget as HTMLElement).classList.toggle("big") }),
            h("div", { class: "pp-fields" },
              docField("Surname", rest.join(" "), "f-surname"),
              docField("Given name", given.toUpperCase(), "f-given"),
              docField("Born", tr.born, "f-born"),
              docField("Expires", tr.expires, "f-expires"),
            ),
          ),
        ),
        h("div", { class: "pass" },
          h("div", { class: "bp-head" }, h("span", {}, "BOARDING PASS"), h("small", {}, tr.flight)),
          docField("Name", tr.pass_name.toUpperCase(), "f-pname"),
          h("div", { class: "bp-row" }, docField("To", tr.dest.toUpperCase(), "f-dest"), docField("Seat", tr.seat, "f-seat")),
          docField("Date", tr.bp_date, "f-date"),
        ),
      ),
      h("div", { class: "actions" },
        h("button", { class: "btn danger wide", id: "btn-refuse", onclick: () => decideDocs(true) }, h("span", { html: ic.no }), " Refuse"),
        h("button", { class: "btn good wide", id: "btn-docs-ok", onclick: () => decideDocs(false) }, h("span", { html: ic.ok }), " Papers OK"),
      ),
    );
  }

  function decideDocs(refuse: boolean): void {
    if (phase !== "docs") return;
    sfx.tap();
    if (refuse) return void judge(true);
    showBag();
  }

  function showBag(): void {
    phase = "bag";
    flags = new Set();
    const tr = t();
    const tall = scanner() >= 1;
    panel().classList.add("bag");
    panel().replaceChildren(
      h("div", { class: `xray-wrap ${tall ? "tall" : ""}` },
        h("div", { class: "xray", id: "xray" }),
        h("div", { class: "xray-label" }, h("span", { class: "rec" }), "X-RAY · tap anything that isn't allowed"),
        h("div", { class: "legend" }, h("i", { class: "o" }), "organic", h("i", { class: "p" }), "plastic, glass", h("i", { class: "m" }), "metal"),
      ),
      h("div", { class: "actions" },
        h("button", { class: "btn good wide big", id: "btn-clear", onclick: () => judge(false) }, h("span", { html: ic.ok }), h("span", { id: "clear-label" }, " Clear bag")),
      ),
    );
    if (!cp) return;
    cp.scanner = scanner();
    cp.showBag(tr.bag, tr.bag_style);
    const x = root.querySelector<HTMLElement>("#xray")!;
    requestAnimationFrame(() => { if (cp) cp.xrect = x.getBoundingClientRect(); });
    const b = cp.belt[cp.belt.length - 1];
    if (b) b.userData.go = true;
    x.addEventListener("pointerdown", (e) => {
      if (!cp || phase !== "bag") return;
      cp.xrect = x.getBoundingClientRect();
      const k = cp.pick(e.clientX, e.clientY);
      if (k < 0) return;
      if (flags.has(k)) flags.delete(k);
      else flags.add(k);
      sfx.tap();
      vibrate(10);
      drawFlags();
    });
  }

  function drawFlags(hint = -1): void {
    const x = root.querySelector<HTMLElement>("#xray");
    if (!x || !cp) return;
    x.querySelectorAll(".flag").forEach((f) => f.remove());
    const box = x.getBoundingClientRect();
    const ring = (k: number, cls: string) => {
      const p = cp!.itemOnPage(k);
      if (!p) return;
      x.append(h("div", { class: `flag ${cls}`, style: { left: `${p.x - box.left}px`, top: `${p.y - box.top}px`, width: `${p.r * 2}px`, height: `${p.r * 2}px` } }));
    };
    flags.forEach((k) => ring(k, "on"));
    if (hint >= 0) ring(hint, "hint");
    const n = flags.size;
    root.querySelector("#clear-label")!.textContent = n ? ` Take ${n} thing${n > 1 ? "s" : ""}, clear` : " Clear bag";
  }

  async function judge(refuse: boolean): Promise<void> {
    if (phase !== "docs" && phase !== "bag") return;
    phase = "verdict";
    const tr = t();
    const r = await core<Judged>("judge", { i, refuse, flags: [...flags] });
    const v = r.verdict;
    mistakes += v.mistakes;
    const p = cp?.current;
    const seed = tr.look;
    let title = "";
    const notes: string[] = [];
    let good = v.mistakes === 0;
    if (refuse) {
      if (v.docs_ok) {
        title = "Good catch!";
        notes.push(r.faultText);
        p?.setMood("sad");
        p?.play("shake");
        say(L.line(L.refusedRight, seed));
      } else {
        title = "Their papers were fine";
        notes.push("Nothing was wrong with this traveller's papers.");
        p?.setMood("angry");
        p?.play("angry");
        say(L.line(L.refusedWrong, seed));
      }
    } else {
      if (v.let_through) notes.push(`Missed: ${r.faultText}`);
      for (const k of v.caught) {
        const b = r.banned.find((x) => x.i === k);
        if (b) cp?.confiscate(b.kind, v.caught.indexOf(k));
      }
      if (v.caught.length) {
        const kind = tr.bag[v.caught[0]].kind;
        p?.setMood("worried");
        p?.play("think");
        say(L.caughtLine(kind, seed));
        notes.push(`Taken: ${v.caught.map((k) => r.banned.find((x) => x.i === k)?.name ?? "").join(", ")}.`);
      }
      if (v.missed.length) notes.push(`Missed in the bag: ${v.missed.map((k) => r.banned.find((x) => x.i === k)?.name ?? "").join(", ")}.`);
      if (v.wrong.length) {
        const kind = tr.bag[v.wrong[0]].kind;
        notes.push(`Allowed, no need to take: ${v.wrong.map((k) => tr.bag[k].kind.replace(/_/g, " ")).join(", ")}.`);
        if (!v.caught.length) {
          p?.setMood("angry");
          p?.play("angry");
          say(L.wrongLine(kind, seed));
        }
      }
      if (!v.caught.length && !v.wrong.length) {
        p?.setMood("happy");
        p?.play(v.let_through ? "wave" : "happy");
        say(L.line(v.let_through ? L.letThrough : L.cleared, seed));
      }
      title = good ? (v.caught.length ? "Well spotted!" : "All clear!") : "Oops";
      if (v.wrong.length && good) title = "Okay, but...";
    }
    good = v.mistakes === 0;
    if (good) { sfx.good(); noteGoodMoment(0.3); } else { sfx.bad(); vibrate(40); }
    if (cp) {
      cp.xrect = null;
      cp.clearBag();
    }
    panel().classList.remove("bag");
    panel().replaceChildren(
      h("div", { class: `verdict ${good ? "good" : "bad"}` },
        h("div", { class: "v-title" }, h("span", { html: good ? ic.ok : ic.no }), " ", title, v.points ? h("small", {}, `${v.points > 0 ? "+" : ""}${v.points}`) : null),
        ...notes.filter(Boolean).map((n) => h("p", {}, n)),
      ),
      h("div", { class: "actions" }, h("button", { class: "btn primary wide big", id: "btn-next", onclick: () => next() }, i + 1 >= sh!.travellers.length ? "Finish the shift" : "Next traveller")),
    );
    const leaving = cp?.current ?? null;
    const through = !refuse || !v.docs_ok;
    leavingNow = () => cp?.dismiss(through, leaving);
    setTimeout(() => leavingNow?.(), 1600);
  }

  async function next(): Promise<void> {
    if (phase !== "verdict") return;
    phase = "arrive";
    leavingNow?.();
    leavingNow = null;
    i++;
    if (i >= sh!.travellers.length) return void finish();
    hud();
    panel().replaceChildren(h("div", { class: "waiting" }, "Next, please!"));
    if (!cp) {
      setTimeout(() => showDocs(), 200);
      return;
    }
    cp.setQueue(looks.slice(i, i + 5));
    const p = cp.callNext(() => {
      const tr = t();
      p?.setMood("happy");
      p?.say(2.2);
      say(L.line(L.hello, tr.look));
      cp?.beltBag(tr.bag_style);
      showDocs();
    });
    if (!p) showDocs();
  }

  async function finish(): Promise<void> {
    if (ended) return;
    ended = true;
    phase = "done";
    const res = await core<Finish>("finish");
    await afterRound();
    go(resultsScreen(res, opts));
  }

  async function useHint(): Promise<void> {
    if (phase !== "docs" && phase !== "bag") return;
    let r = await core<{ ok: boolean; left: number }>("hint");
    if (!r.ok) {
      if (!rewardedReady()) return void toast("The supervisor is busy. Try again in a moment.");
      const ans = await sheet(h("div", {}, h("h3", {}, "Ask the supervisor?"), h("p", {}, "You've used today's hints. Watch a short video to ask once more.")), [
        { label: "Not now", value: "no", kind: "ghost" },
        { label: "Watch", value: "yes", kind: "reward" },
      ]);
      if (ans !== "yes" || !(await showRewarded())) return;
      r = await core<{ ok: boolean; left: number }>("hint", { ad: true });
      if (!r.ok) return;
    }
    hintsLeft = r.left;
    hud();
    const tr = t();
    if (phase === "docs") {
      const ids: Record<string, string[]> = { expired: ["f-expires"], date: ["f-date"], name: ["f-pname", "f-given", "f-surname"], photo: ["f-photo"], cancelled: ["f-dest"] };
      if (tr.fault !== "none") {
        (ids[tr.fault] ?? []).forEach((id) => root.querySelector(`#${id}`)?.classList.add("hinted"));
        toast("Supervisor: look closely at the highlighted part.", 2600);
      } else toast("Supervisor: these papers look fine to me.", 2400);
    } else {
      const k = tr.bag.findIndex((it, j) => it.banned && !flags.has(j));
      if (k >= 0) {
        drawFlags(k);
        toast("Supervisor: have a closer look at this one.", 2400);
      } else toast(tr.bag.some((it) => it.banned) ? "Supervisor: you've got everything." : "Supervisor: this bag looks clean.", 2400);
    }
  }

  return {
    banner: false,
    render() {
      return h("div", { class: "screen game" },
        h("canvas", { id: "stage" }),
        h("div", { class: "hud" },
          h("button", { class: "icon-btn glass", "aria-label": "Pause", html: ic.pause, onclick: () => void pause() }),
          h("div", { class: "pill", id: "date" }, ""),
          h("div", { class: "grow" }),
          h("div", { class: "pill" }, h("span", { html: S('<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/>', 16) }), h("b", { id: "count" }, "")),
          h("button", { class: "icon-btn glass", id: "btn-rules-hud", "aria-label": "Today's rules", html: ic.rules, onclick: () => showRules(false) }),
          h("button", { class: "icon-btn glass hint-btn", id: "btn-hint", "aria-label": "Ask the supervisor", onclick: () => void useHint() }, h("span", { html: ic.badge }), h("b", { id: "hint-n" }, "0")),
        ),
        h("div", { class: "cancel-chip", id: "cancel-chip" }),
        h("div", { class: "bubble", id: "bubble" }),
        h("div", { class: "panel", id: "panel" }, h("div", { class: "waiting" }, "Opening the checkpoint...")),
      );
    },
    async mounted(el) {
      root = el;
      keepAwake(true);
      st = await core<State>("state");
      try {
        sh = await core<Shift>("start", opts.daily !== undefined ? { daily: opts.daily } : { day: opts.day });
      } catch (e) {
        toast(String(e));
        go(titleScreen());
        return;
      }
      hintsLeft = sh.hints;
      looks.push(...sh.travellers.map((tr) => randomLook(tr.look)));
      root.querySelector("#date")!.textContent = `${sh.day ? `Day ${sh.day}` : "Daily"} · ${sh.date}`;
      if (sh.cancelled.length) root.querySelector("#cancel-chip")!.replaceChildren(h("span", {}, "Cancelled today: "), h("b", {}, sh.cancelled.join(", ")));
      W.__shift = { sh, get i() { return i; }, get phase() { return phase; }, flags: () => flags, screen: { decideDocs, judge, next, toggle: (k: number) => { flags.has(k) ? flags.delete(k) : flags.add(k); drawFlags(); } } };
      hud();
      if (webglOk()) {
        cp = new Checkpoint(root.querySelector<HTMLCanvasElement>("#stage")!);
        const fit = () => {
          if (!cp) return;
          cp.resize(root.clientWidth, root.clientHeight);
          const x = root.querySelector<HTMLElement>("#xray");
          if (x && phase === "bag") cp.xrect = x.getBoundingClientRect();
        };
        fit();
        window.addEventListener("resize", fit);
        await cp.load();
        cp.setDesk(st.upgrades.find((u) => u.what === "desk")?.have ?? 0);
        cp.setQueue(looks.slice(0, 5), true);
        loop = new Loop((dt) => {
          cp?.step(dt);
          const p = cp?.current;
          const b = root.querySelector<HTMLElement>("#bubble");
          if (p && b && cp) {
            const at = cp.headOnPage(p);
            if (at) {
              b.style.left = `${at.x}px`;
              b.style.top = `${at.y}px`;
            }
          }
        });
        loop.start();
        W.__cp = cp;
      }
      await showRules(true);
      phase = "verdict";
      await next();
    },
    leave() {
      keepAwake(false);
      loop?.stop();
      cp?.dispose();
      cp = null;
    },
    back() {
      void pause();
      return true;
    },
  };

  async function showRules(intro: boolean): Promise<void> {
    if (!sh) return;
    const fresh = new Set(sh.new_rules);
    const list = h("div", { class: "rule-list" },
      sh.rules.map((r) => h("div", { class: `rule ${fresh.has(r) ? "new" : ""}` }, fresh.has(r) ? h("em", {}, "NEW") : null, RULE_LONG[r] ?? RULE_TEXT[r] ?? r)),
      sh.cancelled.length ? h("div", { class: "rule new" }, h("em", {}, "TODAY"), `Cancelled: ${sh.cancelled.join(", ")}.`) : null,
    );
    const content = h("div", {},
      h("h3", {}, intro ? (sh.day ? `Day ${sh.day}: today's rules` : "The daily shift") : "Today's rules"),
      h("p", { class: "muted" }, `Today is ${sh.date}. ${sh.travellers.length} travellers are waiting.`),
      list,
    );
    await sheet(content, [{ label: intro ? "Open the checkpoint" : "Back to work", value: "go", kind: "primary" }]);
  }

  async function pause(): Promise<void> {
    const ans = await sheet(h("div", {}, h("h3", {}, "Take a break?"), h("p", {}, "If you leave now, this shift won't count.")), [
      { label: "Leave the shift", value: "leave", kind: "ghost" },
      { label: "Keep working", value: "stay", kind: "primary" },
    ]);
    if (ans === "leave") go(titleScreen());
  }
}

// ---- results ---------------------------------------------------------------------------------

function resultsScreen(res: Finish, opts: { day?: number; daily?: number }): Screen {
  return {
    banner: true,
    render() {
      const stars = [0, 1, 2].map((k) => h("span", { class: `star ${k < res.stars ? "on" : ""}`, html: ic.star }));
      return h("div", { class: "screen results" },
        h("div", { class: "res-card" },
          h("h2", {}, res.daily ? "Daily shift done" : res.stars ? `Day ${opts.day} done!` : "A rough shift"),
          h("div", { class: "stars" }, stars),
          h("div", { class: "res-rows" },
            h("div", {}, h("span", {}, "Travellers checked"), h("b", {}, String(res.people))),
            h("div", {}, h("span", {}, "Things caught"), h("b", {}, String(res.caught))),
            h("div", {}, h("span", {}, "Mistakes"), h("b", {}, res.forgiven ? `${res.mistakes} (${res.forgiven} forgiven)` : String(res.mistakes))),
            res.daily ? h("div", {}, h("span", {}, "Daily streak"), h("b", {}, `${res.streak} day${res.streak === 1 ? "" : "s"}`)) : null,
            h("div", { class: "pay" }, h("span", {}, "Pay"), h("b", {}, h("span", { html: ic.coin }), ` ${res.pay}`)),
          ),
          res.stars === 0 && !res.daily ? h("p", { class: "muted" }, "Get at least one star (three mistakes or fewer) to move on to the next day.") : null,
          h("div", { class: "col", id: "res-buttons" }),
        ),
      );
    },
    mounted(root) {
      const box = root.querySelector("#res-buttons")!;
      if (res.state.canDouble && rewardedReady()) {
        const b = h("button", { class: "btn reward wide", id: "btn-double", onclick: async () => {
          b.setAttribute("disabled", "");
          if (await showRewarded()) {
            await core("double");
            toast(`Paid twice: +${res.pay}`);
            b.remove();
          } else b.removeAttribute("disabled");
        } }, h("span", { html: ic.coin }), " Double the pay");
        box.append(b);
      }
      const nextDay = res.state.day;
      box.append(
        res.daily
          ? h("button", { class: "btn primary wide big", id: "btn-next", onclick: () => go(titleScreen()) }, "Done")
          : h("button", { class: "btn primary wide big", id: "btn-next", onclick: () => go(shiftScreen({ day: res.nextDay ? nextDay : opts.day })) }, res.nextDay ? `Day ${nextDay}` : "Try again"),
        h("div", { class: "row" },
          h("button", { class: "btn wide", onclick: () => go(upgradesScreen()) }, h("span", { html: ic.up }), " Upgrades"),
          h("button", { class: "btn wide", onclick: () => go(titleScreen()) }, "Home"),
        ),
      );
      if (res.stars === 3) askIfDue(3);
    },
  };
}

// ---- upgrades and the rulebook ---------------------------------------------------------------

export function upgradesScreen(): Screen {
  return {
    banner: true,
    render() {
      return h("div", { class: "screen list" }, backRow("Upgrades", () => go(titleScreen()), h("div", { id: "coins-up" })), h("div", { class: "col", id: "ups" }));
    },
    async mounted(root) {
      const draw = (st: State) => {
        root.querySelector("#coins-up")!.replaceChildren(coinRow(st.coins));
        root.querySelector("#ups")!.replaceChildren(
          ...st.upgrades.map((u) => {
            const [name, what] = UP_TEXT[u.what];
            const pips = h("div", { class: "pips" }, Array.from({ length: u.max }, (_, k) => h("i", { class: k < u.have ? "on" : "" })));
            return h("div", { class: "card up" },
              h("div", { class: "grow" }, h("b", {}, name), h("p", {}, what), pips),
              u.price === null
                ? h("span", { class: "done" }, "Best")
                : h("button", { class: "btn primary", id: `buy-${u.what}`, disabled: st.coins < u.price, onclick: async () => {
                  try {
                    draw(await core<State>("buy", { what: u.what }));
                    sfx.good();
                  } catch (e) {
                    toast(String(e));
                  }
                } }, h("span", { html: ic.coin }), ` ${u.price}`));
          }),
        );
      };
      draw(await core<State>("state"));
    },
  };
}

export function rulebookScreen(): Screen {
  return {
    banner: true,
    render() {
      return h("div", { class: "screen list" }, backRow("Rulebook", () => go(titleScreen())), h("div", { class: "col", id: "rb" }));
    },
    async mounted(root) {
      const st = await core<State>("state");
      const box = root.querySelector("#rb")!;
      if (!st.rules.length) box.append(h("p", { class: "muted" }, "Your first shift's rules will show here."));
      box.append(...st.rules.map((r) => h("div", { class: "card rule" }, h("small", {}, `From day ${r.day}`), h("p", {}, r.text))));
      if (st.shelf.length) {
        box.append(h("h3", { style: { marginTop: "18px" } }, "The confiscation shelf"),
          h("div", { class: "shelf" }, st.shelf.map(([k, n]) => h("span", { class: "chip" }, `${k.replace(/_/g, " ")} × ${n}`))));
      }
    },
  };
}

export { wait };
