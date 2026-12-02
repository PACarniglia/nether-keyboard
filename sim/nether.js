// JavaScript port of core/nether_portal.c. Keep both in sync; test/parity.js checks they agree.

export const STYLES = ["wave", "ring", "heat"];

export const PARAMS = {
  pulsePeriod: 4.0,
  vMin: 0.2,
  vMax: 0.5,
  hueBase: 194,
  hueDrift: 3,
  huePeriod: 11,
  satIdle: 235,
  rippleValue: 0.6,
  rippleDesat: 0.3,
  rippleHue: 14,
  // wave
  waveSpeed: 3,
  waveDamp: 1.5,
  edgeDamp: 1.5,
  heightDecay: 2.5,
  stepDt: 1 / 120,
  maxSteps: 8,
  bumpSigma: 0.2,
  pressImpulse: 1.85,
  heightLimit: 2.0,
  rippleGain: 8,
  flashTau: 0.22,
  // ring
  ringSpeed: 8,
  ringFrontWidth: 0.95,
  ringTailWidth: 1.2,
  ringFadeLen: 14,
  ringCutoff: 3,
  ringCooldown: 0.65,
  ringsPerPond: 3,
  // heat
  heatPress: 0.12,
  heatSpread: 0.65,
  heatRadius: 1.3,
  heatTau: 10,
  heatHueSpan: 95,
  heatValue: 0.7,
  heatDesat: 0.6,
  clockWrap: 44,
  xPerKey: 10.42,
  yPerKey: 12.19,
};

export const GRID = { dx: 0.25, u0: 1.0, v0: 1.7, w: 81, h: 13 };

export const CELLS = [
  [42, 16, 27], [43, 26, 27], [44, 36, 27], [45, 47, 27], [46, 57, 27], [47, 68, 27],
  [48, 78, 27], [49, 89, 27], [50, 99, 27], [51, 109, 27],
  [63, 18, 40], [64, 29, 40], [65, 39, 40], [66, 50, 40], [67, 60, 40], [68, 70, 40],
  [69, 81, 40], [70, 91, 40], [71, 102, 40],
  [79, 23, 52], [80, 34, 52], [81, 44, 52], [82, 55, 52], [83, 65, 52], [84, 76, 52],
  [85, 86, 52],
  [59, 203, 27], [60, 214, 27], [76, 203, 40], [77, 214, 40], [92, 203, 52], [93, 214, 52],
].map(([led, x, y]) => ({ led, x, y }));

// Cells [0, MAIN_CELLS) are the main portal, the rest are the numpad portal.
const MAIN_CELLS = 26;
const pondOf = (cell) => (cell < MAIN_CELLS ? 0 : 1);

const NB_L = 1, NB_R = 2, NB_U = 4, NB_D = 8;

export class NetherPortal {
  constructor(params = PARAMS, style = "ring") {
    this.p = params;
    this.style = style;
    this.ledToCell = new Map();
    this.buildGeometry();
    this.reset();
  }

  setStyle(style) {
    this.style = style;
    this.reset();
  }

  keyU(k) { return CELLS[k].x / this.p.xPerKey; }
  keyV(k) { return CELLS[k].y / this.p.yPerKey; }
  keyDist(a, b) { return Math.hypot(this.keyU(a) - this.keyU(b), this.keyV(a) - this.keyV(b)); }
  cellU(ix) { return GRID.u0 + (ix + 0.5) * GRID.dx; }
  cellV(iy) { return GRID.v0 + (iy + 0.5) * GRID.dx; }
  inKey(k, ix, iy) {
    return Math.abs(this.cellU(ix) - this.keyU(k)) < 0.5 && Math.abs(this.cellV(iy) - this.keyV(k)) < 0.5;
  }

  buildGeometry() {
    let lcg = 0x4e455448;
    const unit = () => {
      lcg = (Math.imul(lcg, 1664525) + 1013904223) >>> 0;
      return (lcg >>> 8) / 16777216;
    };
    this.phasePulse = [];
    this.phaseHue = [];
    CELLS.forEach((c, i) => {
      this.ledToCell.set(c.led, i);
      this.phasePulse.push(unit());
      this.phaseHue.push(unit());
    });

    const { w, h } = GRID;
    const inside = new Uint8Array(w * h);
    for (let iy = 0; iy < h; iy++)
      for (let ix = 0; ix < w; ix++)
        for (let k = 0; k < CELLS.length; k++)
          if (this.inKey(k, ix, iy)) { inside[iy * w + ix] = 1; break; }

    this.nb = new Uint8Array(w * h);
    this.edge = new Uint8Array(w * h);
    for (let iy = 0; iy < h; iy++) {
      for (let ix = 0; ix < w; ix++) {
        const i = iy * w + ix;
        if (!inside[i]) continue;
        let nb = 0;
        if (ix > 0 && inside[i - 1]) nb |= NB_L;
        if (ix < w - 1 && inside[i + 1]) nb |= NB_R;
        if (iy > 0 && inside[i - w]) nb |= NB_U;
        if (iy < h - 1 && inside[i + w]) nb |= NB_D;
        this.nb[i] = nb;
        this.edge[i] = nb !== (NB_L | NB_R | NB_U | NB_D) ? 1 : 0;
      }
    }

    this.keyCells = CELLS.map((_, k) => {
      const list = [];
      for (let iy = 0; iy < h; iy++)
        for (let ix = 0; ix < w; ix++)
          if (this.inKey(k, ix, iy)) list.push(iy * w + ix);
      return list;
    });
  }

  reset() {
    const n = GRID.w * GRID.h;
    this.height = new Float64Array(n);
    this.velocity = new Float64Array(n);
    this.flash = new Float64Array(CELLS.length);
    this.heat = new Float64Array(CELLS.length);
    this.rings = [0, 1].map(() => Array.from({ length: this.p.ringsPerPond }, () => ({ origin: -1, radius: 0, reach: 0 })));
    this.ringCooldown = [0, 0];
    this.clock = 0;
    this.acc = 0;
  }

  waveStep() {
    const p = this.p;
    const { w } = GRID;
    const n = this.height.length;
    const kAcc = (p.waveSpeed / GRID.dx) ** 2;
    const damp = 1 - p.waveDamp * p.stepDt;
    const edge = 1 - p.edgeDamp * p.stepDt;
    const leak = 1 - p.heightDecay * p.stepDt;
    const H = this.height, V = this.velocity;
    for (let i = 0; i < n; i++) {
      const nb = this.nb[i];
      if (!nb) continue;
      const hi = H[i];
      let lap = 0;
      if (nb & NB_L) lap += H[i - 1] - hi;
      if (nb & NB_R) lap += H[i + 1] - hi;
      if (nb & NB_U) lap += H[i - w] - hi;
      if (nb & NB_D) lap += H[i + w] - hi;
      let v = (V[i] + kAcc * lap * p.stepDt) * damp;
      if (this.edge[i]) v *= edge;
      V[i] = v;
    }
    for (let i = 0; i < n; i++) if (this.nb[i]) H[i] = (H[i] + V[i] * p.stepDt) * leak;
    const fade = Math.exp(-p.stepDt / p.flashTau);
    for (let k = 0; k < this.flash.length; k++) this.flash[k] *= fade;
  }

  advance(dt) {
    const p = this.p;
    this.clock += dt;
    if (this.clock >= p.clockWrap) this.clock -= p.clockWrap;
    if (this.style === "wave") {
      this.acc += dt;
      let steps = 0;
      while (this.acc >= p.stepDt) {
        this.acc -= p.stepDt;
        if (steps < p.maxSteps) {
          this.waveStep();
          steps++;
        }
      }
    } else if (this.style === "ring") {
      for (let pond = 0; pond < this.rings.length; pond++) {
        if (this.ringCooldown[pond] > 0) this.ringCooldown[pond] -= dt;
        for (const ring of this.rings[pond]) {
          if (ring.origin < 0) continue;
          ring.radius += p.ringSpeed * dt;
          if (ring.radius - ring.reach > p.ringCutoff * p.ringTailWidth) ring.origin = -1;
        }
      }
    } else {
      const cool = Math.exp(-dt / p.heatTau);
      for (let k = 0; k < this.heat.length; k++) this.heat[k] *= cool;
    }
  }

  pressLed(led) {
    const k = this.ledToCell.get(led);
    if (k === undefined) return;
    if (this.style === "wave") this.pressWave(k);
    else if (this.style === "ring") this.pressRing(k);
    else this.pressHeat(k);
  }

  pressWave(k) {
    const p = this.p;
    const inv = 1 / (2 * p.bumpSigma * p.bumpSigma);
    const uc = this.keyU(k), vc = this.keyV(k);
    for (let iy = 0; iy < GRID.h; iy++) {
      for (let ix = 0; ix < GRID.w; ix++) {
        const i = iy * GRID.w + ix;
        if (!this.nb[i]) continue;
        const du = this.cellU(ix) - uc, dv = this.cellV(iy) - vc;
        const r2 = du * du + dv * dv;
        if (r2 > 9 * p.bumpSigma * p.bumpSigma) continue;
        this.height[i] = Math.min(this.height[i] + p.pressImpulse * Math.exp(-r2 * inv), p.heightLimit);
      }
    }
    this.flash[k] = 1;
  }

  pressRing(k) {
    const pond = pondOf(k);
    // Presses inside the cooldown are ignored; that spaces out the rings.
    if (this.ringCooldown[pond] > 0) return;
    // Use a free slot, or replace the oldest ring if all are still fading.
    const slots = this.rings[pond];
    let ring = slots[0];
    for (const r of slots) {
      if (r.origin < 0) { ring = r; break; }
      if (r.radius > ring.radius) ring = r;
    }
    const first = pond === 0 ? 0 : MAIN_CELLS;
    const last = pond === 0 ? MAIN_CELLS : CELLS.length;
    let reach = 0;
    for (let i = first; i < last; i++) reach = Math.max(reach, this.keyDist(k, i));
    ring.origin = k;
    ring.radius = 0;
    ring.reach = reach;
    this.ringCooldown[pond] = this.p.ringCooldown;
  }

  pressHeat(k) {
    const p = this.p;
    for (let i = 0; i < CELLS.length; i++) {
      let gain = 0;
      if (i === k) gain = 1;
      else {
        const d = this.keyDist(k, i);
        if (d < p.heatRadius) gain = p.heatSpread * (1 - d / p.heatRadius);
      }
      if (gain <= 0) continue;
      this.heat[i] = Math.min(1, this.heat[i] + p.heatPress * gain);
    }
  }

  waveRipple(k) {
    const list = this.keyCells[k];
    if (!list.length) return 0;
    let sum = 0;
    for (const i of list) sum += Math.abs(this.height[i]);
    return sum / list.length;
  }

  ringRipple(k) {
    const p = this.p;
    let best = 0;
    for (const ring of this.rings[pondOf(k)]) {
      if (ring.origin < 0) continue;
      const x = this.keyDist(ring.origin, k) - ring.radius; // negative behind the front
      const width = x < 0 ? p.ringTailWidth : p.ringFrontWidth;
      best = Math.max(best, Math.exp((-x * x) / (2 * width * width)) * Math.exp(-ring.radius / p.ringFadeLen));
    }
    return best;
  }

  // Raw effect strength at a key: wave height, ring intensity or heat.
  ripple(k) {
    if (this.style === "wave") return this.waveRipple(k);
    if (this.style === "ring") return this.ringRipple(k);
    return this.heat[k];
  }

  // Returns {h, s, v} (0-255 each) or null for keys that stay dark.
  getHsv(led, masterV) {
    const c = this.ledToCell.get(led);
    if (c === undefined) return null;
    const p = this.p;
    const tau = Math.PI * 2;
    const clamp01 = (x) => Math.min(1, Math.max(0, x));
    const pulse = 0.5 + 0.5 * Math.sin(tau * (this.clock / p.pulsePeriod + this.phasePulse[c]));
    let v = p.vMin + (p.vMax - p.vMin) * pulse;
    let hue = p.hueBase + p.hueDrift * Math.sin(tau * (this.clock / p.huePeriod + this.phaseHue[c]));
    let s = p.satIdle;
    if (this.style === "heat") {
      const t = clamp01(this.heat[c]);
      v = clamp01(v + t * p.heatValue);
      s *= 1 - p.heatDesat * t;
      hue += p.heatHueSpan * t;
    } else {
      let b = this.ripple(c);
      if (this.style === "wave") b = b * p.rippleGain + this.flash[c];
      b = clamp01(b);
      v = clamp01(v + b * p.rippleValue);
      s *= 1 - p.rippleDesat * b;
      hue += p.rippleHue * b;
    }
    return { h: Math.floor(hue + 0.5) & 255, s: Math.floor(s + 0.5), v: Math.floor(v * masterV + 0.5) };
  }
}

// Same integer maths as QMK's hsv_to_rgb.
export function hsvToRgb({ h, s, v }) {
  if (s === 0) return [v, v, v];
  const region = Math.floor((h * 6) / 255);
  const remainder = ((h * 2 - region * 85) * 3) & 255;
  const p = (v * (255 - s)) >> 8;
  const q = (v * (255 - ((s * remainder) >> 8))) >> 8;
  const t = (v * (255 - ((s * (255 - remainder)) >> 8))) >> 8;
  switch (region) {
    case 0: case 6: return [v, t, p];
    case 1: return [q, v, p];
    case 2: return [p, v, t];
    case 3: return [p, q, v];
    case 4: return [t, p, v];
    default: return [v, p, q];
  }
}
