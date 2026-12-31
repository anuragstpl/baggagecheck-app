// Hooks for the emulator smoke test and store screenshots: play a shift by the answers, with
// or without mistakes, and stop at any point.
import { core } from "./kit/core";
import { go, wait } from "./kit/ui";
import { rulebookScreen, shiftScreen, titleScreen, upgradesScreen } from "./screens";

type W = Window & Record<string, any>;
async function until(f: () => boolean, ms = 20000) {
  const t = Date.now();
  while (Date.now() - t < ms) {
    if (f()) return true;
    await wait(100);
  }
  return false;
}
const text = () => (document.querySelector("#app .screen") as HTMLElement | null)?.innerText.slice(0, 400) ?? "";
const click = (sel: string) => (document.querySelector(sel) as HTMLElement | null)?.click();

export function installTestHooks(): void {
  const w = window as W;
  w.__g = {
    core,
    text,
    go: { title: () => go(titleScreen()), upgrades: () => go(upgradesScreen()), rules: () => go(rulebookScreen()) },
    /** Plays day `day` by the answers; `wrong` travellers get a wrong call. Stops before traveller `stop` (-1: to the end). */
    async auto(day = 1, wrong: number[] = [], stop = -1, pace = 300) {
      go(shiftScreen({ day }));
      if (!(await until(() => !!document.querySelector(".sheet-wrap .btn.primary")))) return "no rules sheet: " + text();
      await wait(400);
      click(".sheet-wrap .btn.primary");
      for (;;) {
        if (!(await until(() => w.__shift && (w.__shift.phase === "docs" || w.__shift.phase === "done"), 30000))) return "stuck: " + text();
        if (w.__shift.phase === "done") break;
        const i = w.__shift.i;
        if (i === stop) return "stopped at " + i;
        const t = w.__shift.sh.travellers[i];
        const bad = wrong.includes(i);
        await wait(pace);
        const refuse = t.fault !== "none";
        if (refuse !== bad) {
          click("#btn-refuse");
        } else {
          click("#btn-docs-ok");
          await until(() => w.__shift.phase === "bag");
          await wait(pace);
          t.bag.forEach((it: any, k: number) => { if (it.banned !== bad) w.__shift.screen.toggle(k); });
          await wait(pace);
          click("#btn-clear");
        }
        await until(() => !!document.querySelector("#btn-next"));
        await wait(pace + 300);
        click("#btn-next");
      }
      if (!(await until(() => !!document.querySelector(".screen.results"), 30000))) return "no results: " + text();
      await wait(500);
      return text();
    },
  };
}
