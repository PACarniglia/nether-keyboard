// Checks that sim/nether.js and core/nether_portal.c produce the same colours.
// Usage: node test/parity.js <path to compiled harness executable>
import { execFileSync } from "node:child_process";
import { NetherPortal, CELLS } from "../sim/nether.js";

const harness = process.argv[2];
if (!harness) throw new Error("usage: node test/parity.js <harness executable>");

const expected = new Map();
for (const line of execFileSync(harness, { encoding: "utf8" }).trim().split(/\r?\n/)) {
  const [frame, led, h, s, v] = line.split(" ").map(Number);
  expected.set(`${frame}:${led}`, { h, s, v });
}

const np = new NetherPortal();
let worst = 0, checked = 0;
for (let frame = 0; frame < 240; frame++) {
  if (frame === 10) np.pressLed(67);
  if (frame === 60) np.pressLed(42);
  if (frame === 61) np.pressLed(85);
  if (frame === 90) np.pressLed(76);
  if (frame === 120) np.pressLed(51);
  if (frame === 130) np.pressLed(53);
  np.advance(1 / 60);
  if (frame % 5 !== 0) continue;
  for (const { led } of CELLS) {
    const got = np.getHsv(led, 255);
    const want = expected.get(`${frame}:${led}`);
    const diff = Math.max(Math.abs(got.h - want.h), Math.abs(got.s - want.s), Math.abs(got.v - want.v));
    worst = Math.max(worst, diff);
    checked++;
    if (diff > 3) {
      console.error(`mismatch frame ${frame} led ${led}: js ${JSON.stringify(got)} c ${JSON.stringify(want)}`);
      process.exit(1);
    }
  }
}
// Punctuation next to the letters and the rest of the numpad stay dark.
for (const led of [20, 41, 52, 53, 54, 58, 72, 73, 75, 86, 87, 88, 91]) if (np.getHsv(led, 255) !== null) throw new Error(`LED ${led} should stay dark`);

// The numpad portal is a separate pond: pressing it must not disturb the main portal.
const MAIN = 26;
const iso = new NetherPortal();
iso.pressLed(76);
for (let f = 0; f < 120; f++) iso.advance(1 / 60);
const mainLeak = Math.max(...CELLS.slice(0, MAIN).map((_, k) => iso.ripple(k)));
const padRipple = Math.max(...CELLS.slice(MAIN).map((_, k) => iso.ripple(MAIN + k)));
if (mainLeak > 1e-9 || padRipple <= 0) throw new Error(`ponds not isolated: main ${mainLeak}, numpad ${padRipple}`);
console.log(`parity ok: ${checked} samples, worst channel difference ${worst}`);
