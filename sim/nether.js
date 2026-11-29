// JavaScript port of core/nether_portal.c. Keep both in sync; test/parity.js checks they agree.

export const PARAMS = {
  pulsePeriod: 4.0,
  vMin: 0.25,
  vMax: 0.7,
  hueBase: 198,
  hueDrift: 8,
  huePeriod: 11,
  satIdle: 235,
  waveSpeed: 4.0,
  waveDamp: 0.8,
  edgeDamp: 1.5,
  heightDecay: 0.3,
  stepDt: 1 / 120,
  maxSteps: 8,
  bumpSigma: 0.45,
  pressImpulse: 1.0,
  heightLimit: 2.0,
  rippleGain: 5.0,
  rippleValue: 0.6,
  rippleDesat: 0.15,
  rippleHue: 14,
  flashTau: 0.22,
  clockWrap: 44,
  xPerKey: 10.42,
  yPerKey: 12.19,
};

export const GRID = { dx: 0.25, u0: 1.0, v0: 1.7, w: 81, h: 13 };

export const CELLS = [
  [42, 16, 27], [43, 26, 27], [44, 36, 27], [45, 47, 27], [46, 57, 27], [47, 68, 27],
  [48, 78, 27], [49, 89, 27], [50, 99, 27], [51, 109, 27], [52, 120, 27], [53, 130, 27],
  [63, 18, 40], [64, 29, 40], [65, 39, 40], [66, 50, 40], [67, 60, 40], [68, 70, 40],
  [69, 81, 40], [70, 91, 40], [71, 102, 40], [72, 112, 40], [73, 123, 40],
  [79, 23, 52], [80, 34, 52], [81, 44, 52], [82, 55, 52], [83, 65, 52], [84, 76, 52],
  [85, 86, 52], [86, 96, 52], [87, 107, 52], [88, 117, 52],
  [59, 203, 27], [60, 214, 27], [76, 203, 40], [77, 214, 40], [92, 203, 52], [93, 214, 52],
].map(([led, x, y]) => ({ led, x, y }));

const NB_L = 1, NB_R = 2, NB_U = 4, NB_D = 8;

export class NetherPortal {
  constructor(params = PARAMS) {
    this.p = params;
    this.ledToCell = new Map();
    this.buildGeometry();
    this.reset();
  }

  keyU(k) { return CELLS[k].x / this.p.xPerKey; }
  keyV(k) { return CELLS[k].y / this.p.yPerKey; }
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
    this.acc += dt;
    let steps = 0;
    while (this.acc >= p.stepDt) {
      this.acc -= p.stepDt;
      if (steps < p.maxSteps) {
        this.waveStep();
        steps++;
      }
    }
  }

  pressLed(led) {
    const k = this.ledToCell.get(led);
    if (k === undefined) return;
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

  ripple(k) {
    const list = this.keyCells[k];
    if (!list.length) return 0;
    let sum = 0;
    for (const i of list) sum += Math.abs(this.height[i]);
    return sum / list.length;
  }

  // Returns {h, s, v} (0-255 each) or null for keys that stay dark.
  getHsv(led, masterV) {
    const c = this.ledToCell.get(led);
    if (c === undefined) return null;
    const p = this.p;
    const tau = Math.PI * 2;
    const pulse = 0.5 + 0.5 * Math.sin(tau * (this.clock / p.pulsePeriod + this.phasePulse[c]));
    let v = p.vMin + (p.vMax - p.vMin) * pulse;
    let hue = p.hueBase + p.hueDrift * Math.sin(tau * (this.clock / p.huePeriod + this.phaseHue[c]));
    const b = Math.min(1, Math.max(0, this.ripple(c) * p.rippleGain + this.flash[c]));
    v = Math.min(1, Math.max(0, v + b * p.rippleValue));
    const s = p.satIdle * (1 - p.rippleDesat * b);
    hue += p.rippleHue * b;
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
