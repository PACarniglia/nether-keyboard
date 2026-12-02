// Checks that sim/nether.js and core/nether_portal.c produce the same colours in every style,
// plus a few behaviour checks per style.
// Usage: node test/parity.js <path to compiled harness executable>
import { execFileSync } from "node:child_process";
import { NetherPortal, CELLS, STYLES } from "../sim/nether.js";

const harness = process.argv[2];
if (!harness) throw new Error("usage: node test/parity.js <harness executable>");

const PRESSES = { 10: [67], 60: [42], 61: [85], 70: [63], 90: [76], 110: [70], 120: [51], 130: [53], 150: [67], 152: [67], 154: [67], 156: [67] };
const MAIN = 26;
const fail = (msg) => { throw new Error(msg); };

let worst = 0, checked = 0;
for (const style of STYLES) {
  const expected = new Map();
  for (const line of execFileSync(harness, [style], { encoding: "utf8" }).trim().split(/\r?\n/)) {
    const [frame, led, h, s, v] = line.split(" ").map(Number);
    expected.set(`${frame}:${led}`, { h, s, v });
  }
  const np = new NetherPortal(undefined, style);
  for (let frame = 0; frame < 240; frame++) {
    for (const led of PRESSES[frame] ?? []) np.pressLed(led);
    np.advance(1 / 60);
    if (frame % 5 !== 0) continue;
    for (const { led } of CELLS) {
      const got = np.getHsv(led, 255);
      const want = expected.get(`${frame}:${led}`);
      const diff = Math.max(Math.abs(got.h - want.h), Math.abs(got.s - want.s), Math.abs(got.v - want.v));
      worst = Math.max(worst, diff);
      checked++;
      if (diff > 3) fail(`${style}: mismatch frame ${frame} led ${led}: js ${JSON.stringify(got)} c ${JSON.stringify(want)}`);
    }
  }
  // Punctuation next to the letters and the rest of the numpad stay dark.
  for (const led of [20, 41, 52, 53, 54, 58, 72, 73, 75, 86, 87, 88, 91]) if (np.getHsv(led, 255) !== null) fail(`${style}: LED ${led} should stay dark`);
}

const maxOver = (np, from, to) => Math.max(0, ...CELLS.slice(from, to).map((_, k) => np.ripple(from + k)));

// Wave: the numpad portal is a separate pond, so pressing it must not disturb the main portal.
{
  const np = new NetherPortal(undefined, "wave");
  np.pressLed(76);
  for (let f = 0; f < 120; f++) np.advance(1 / 60);
  if (maxOver(np, 0, MAIN) > 1e-9 || maxOver(np, MAIN, CELLS.length) <= 0) fail("wave: ponds not isolated");
}

// Ring: a cooldown spaces out the rings in a portal, but the other portal is free.
{
  const np = new NetherPortal(undefined, "ring");
  np.pressLed(42);
  np.advance(0.1);
  np.pressLed(51);
  if (np.rings[0].filter((r) => r.origin >= 0).length !== 1) fail("ring: a press inside the cooldown should be ignored");
  np.pressLed(76);
  if (np.rings[1].every((r) => r.origin < 0)) fail("ring: numpad portal should ripple independently");
  if (maxOver(np, 0, MAIN) <= 0 || maxOver(np, MAIN, CELLS.length) <= 0) fail("ring: both portals should be lit");
  // Just after the cooldown the first ring is still crossing the portal, so the new one overlaps it.
  np.advance(0.75);
  if (np.rings[0].every((r) => r.origin < 0)) fail("ring: first ring should still be running after 0.85s");
  np.pressLed(51);
  if (np.rings[0].filter((r) => r.origin >= 0).length !== 2) fail("ring: a press after the cooldown should start a new ring");
  np.pressLed(50);
  if (np.rings[0].filter((r) => r.origin >= 0).length !== 2) fail("ring: cooldown should apply again after a new ring");
  for (let f = 0; f < 240; f++) np.advance(1 / 60);
  if (np.rings.flat().some((r) => r.origin >= 0)) fail("ring: ripples should finish");
}

// Heat: presses warm the key and its neighbours, repeats build up, it cools down, and the numpad stays separate.
{
  const np = new NetherPortal(undefined, "heat");
  np.pressLed(67); // G, cell 14
  const once = np.ripple(14);
  if (!(once > 0 && np.ripple(13) > 0 && np.ripple(13) < once)) fail("heat: press should warm the key most and its neighbours less");
  if (np.ripple(0) !== 0 || maxOver(np, MAIN, CELLS.length) !== 0) fail("heat: far keys should stay cold");
  np.pressLed(67);
  np.pressLed(67);
  if (!(np.ripple(14) > once * 2.5)) fail("heat: repeated presses should build up");
  const hot = np.getHsv(67, 255), cold = np.getHsv(42, 255);
  if (!(hot.v > cold.v)) fail("heat: a hot key should be brighter than a cold one");
  const peak = np.ripple(14);
  for (let f = 0; f < 1500; f++) np.advance(1 / 60);
  if (!(np.ripple(14) < peak * 0.1)) fail("heat: keys should cool down");
}
console.log(`parity ok: ${checked} samples over ${STYLES.length} styles, worst channel difference ${worst}`);
