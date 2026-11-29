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
  if (frame === 61) np.pressLed(88);
  if (frame === 120) np.pressLed(53);
  if (frame === 130) np.pressLed(20);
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
for (const led of [20, 41, 54]) if (np.getHsv(led, 255) !== null) throw new Error(`LED ${led} should stay dark`);
console.log(`parity ok: ${checked} samples, worst channel difference ${worst}`);
