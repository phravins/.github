import * as THREE from 'three';
import { canvasTexture, flip, merge, mix, paint, patch, place, rng, tube, v3 } from './geo';

/**
 * The birthday cake from the artwork: chocolate sponge, a seam of pink cream,
 * strawberry icing dripping down the sides, sugar pearls and three twisted
 * candles. Radius 1, height ~0.8. It can be built as any wedge, with real cut
 * faces, so a slice can come out of it.
 */
export const CAKE_H = 0.74;
const R = 1;
const TAU = Math.PI * 2;
/** Where the slice comes out: facing the viewer, a touch to one side. */
export const SLICE = { from: -0.36, to: 0.42 };

const at = (a: number, r: number, y: number) => v3(Math.sin(a) * r, y, Math.cos(a) * r);

/** How far icing runs down the side at angle a; slow swells plus fat drips. */
function drip(a: number) {
  const n = 19;
  const k = (((a / TAU) * n) % n + n) % n;
  const i = Math.floor(k), f = k - i;
  const len = [0.10, 0.27, 0.15, 0.21, 0.08, 0.30, 0.17, 0.12, 0.25, 0.09, 0.20, 0.31, 0.13, 0.18, 0.07, 0.26, 0.16, 0.11, 0.23][i];
  const lobe = Math.pow(Math.sin(f * Math.PI), 0.62);
  return 0.085 + len * lobe;
}

function icing(from: number, to: number, seg: number) {
  const top = CAKE_H + 0.045;
  const nv = 26;
  return flip(patch(seg, nv, (u, v) => {
    const a = from + (to - from) * u;
    const D = drip(a);
    if (v < 0.42) {
      const r = (v / 0.42) * (R - 0.05);
      return at(a, r, top + 0.008 * Math.sin(r * 9 + a * 3) - 0.006 * Math.cos(a * 5) * r);
    }
    if (v < 0.60) {
      const q = ((v - 0.42) / 0.18) * (Math.PI / 2);
      return at(a, R - 0.05 + Math.sin(q) * 0.095, top - 0.095 + Math.cos(q) * 0.095);
    }
    const q = (v - 0.60) / 0.40;
    // bead of icing gathers at the end of each run, then tucks back in
    const bead = Math.exp(-(((q - 0.80) / 0.17) ** 2)) * 0.030;
    const tuck = q > 0.86 ? (q - 0.86) / 0.14 : 0;
    return at(a, R + 0.045 + bead - tuck * tuck * 0.075, top - 0.095 - D * Math.sin(Math.min(1, q * 1.02) * Math.PI / 2));
  }, to - from > 6.2));
}

function sponge(from: number, to: number, seg: number, y0: number, y1: number, r = R) {
  return flip(patch(seg, 5, (u, v) => {
    const a = from + (to - from) * u;
    const e = Math.min(1, Math.min(v, 1 - v) * 7);
    return at(a, r - 0.022 * (1 - e) + 0.006 * Math.sin(a * 41 + v * 9) * Math.sin(a * 23), y1 + (y0 - y1) * v);
  }, to - from > 6.2));
}

function cream(from: number, to: number, seg: number) {
  return flip(patch(seg, 6, (u, v) => {
    const a = from + (to - from) * u;
    const b = Math.sin(v * Math.PI);
    return at(a, R - 0.01 + b * (0.032 + 0.012 * Math.sin(a * 17) + 0.008 * Math.sin(a * 37)), 0.40 - v * 0.095 - 0.012 * Math.sin(a * 13) * v);
  }, to - from > 6.2));
}

/** Flat cut face at angle a, textured with the layers. */
function cutFace(a: number, flip: boolean) {
  return patch(1, 1, (u, v) => at(a, (flip ? 1 - u : u) * (R + 0.035), v * (CAKE_H + 0.043)));
}

export function cutFaceTexture() {
  return canvasTexture(512, 384, (g) => {
    const r = rng(77);
    const H = 384, y = (k: number) => H - (k / (CAKE_H + 0.043)) * H;
    g.fillStyle = '#6b3b1e';
    g.fillRect(0, 0, 512, H);
    // open, moist crumb
    for (let i = 0; i < 5200; i++) {
      const s = 1 + r() * 4.5;
      g.fillStyle = r() > 0.52 ? `rgba(150,92,52,${0.18 + r() * 0.35})` : `rgba(45,20,8,${0.18 + r() * 0.42})`;
      g.beginPath();
      g.ellipse(r() * 512, r() * H, s, s * (0.5 + r() * 0.5), r() * 3, 0, 7);
      g.fill();
    }
    const band = (a: number, b: number, c0: string, c1: string) => {
      const gr = g.createLinearGradient(0, y(b), 0, y(a));
      gr.addColorStop(0, c0); gr.addColorStop(1, c1);
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(0, y(b));
      for (let x = 0; x <= 512; x += 16) g.lineTo(x, y(b) + Math.sin(x * 0.05) * 3 + r() * 2);
      for (let x = 512; x >= 0; x -= 16) g.lineTo(x, y(a) + Math.sin(x * 0.07 + 2) * 3 - r() * 2);
      g.fill();
    };
    band(0.305, 0.405, '#ffd0dc', '#f7a3b8');
    band(CAKE_H - 0.012, CAKE_H + 0.06, '#fff2f5', '#ff9fb9');
    // strawberry pieces in the filling
    for (let i = 0; i < 9; i++) {
      g.fillStyle = i % 2 ? '#d92f45' : '#ef5b69';
      g.beginPath();
      g.ellipse(30 + i * 56 + r() * 14, y(0.352), 13 + r() * 8, 8 + r() * 4, r(), 0, 7);
      g.fill();
    }
  });
}

/** Crumb bump/tint for the outside of the sponge. */
export function crumbTexture() {
  const t = canvasTexture(256, 256, (g) => {
    const r = rng(31);
    g.fillStyle = '#9a9a9a';
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) {
      const s = 0.8 + r() * 3.2, k = Math.floor(70 + r() * 165);
      g.fillStyle = `rgba(${k},${k},${k},0.5)`;
      g.beginPath();
      g.ellipse(r() * 256, r() * 256, s, s * 0.7, r() * 3, 0, 7);
      g.fill();
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(8, 1);
  return t;
}

const CANDY = ['#ff5fa2', '#ffb01f', '#3aa0ff', '#46c35a', '#ffd93b', '#b46bff', '#ff6b4a'];

/** The same angle, counted upwards from `from`. */
const wrap = (a: number, from: number) => (a < from ? a + TAU : a);

function pearls(from: number, to: number) {
  const parts: THREE.BufferGeometry[] = [];
  const n = 18;
  for (let i = 0; i < n; i++) {
    const a = wrap(-Math.PI + ((i + 0.5) / n) * TAU, from);
    if (a < from + 0.03 || a > to - 0.03) continue;
    const s = new THREE.SphereGeometry(0.054, 14, 10);
    parts.push(paint(place(s, at(a, 0.82, CAKE_H + 0.085).toArray()), CANDY[i % CANDY.length]));
  }
  const r = rng(9);
  for (let i = 0; i < 90; i++) {
    const a = wrap(-Math.PI + r() * TAU, from), q = 0.12 + Math.sqrt(r()) * 0.62;
    const tilt = r() * Math.PI;
    if (a < from + 0.05 || a > to - 0.05) continue;
    const s = new THREE.CapsuleGeometry(0.0085, 0.034, 2, 5);
    parts.push(paint(place(s, at(a, q, CAKE_H + 0.056).toArray(), [Math.PI / 2, 0, tilt]), CANDY[(i * 3) % CANDY.length]));
  }
  return parts;
}

/** Piped cream shells round the foot of the cake. */
function piping(from: number, to: number) {
  const parts: THREE.BufferGeometry[] = [];
  const n = 40;
  for (let i = 0; i < n; i++) {
    const a = wrap(-Math.PI + ((i + 0.5) / n) * TAU, from);
    if (a < from + 0.02 || a > to - 0.02) continue;
    const g = patch(18, 7, (u, v) => {
      const t = u * TAU;
      const rr = 0.078 * Math.pow(1 - v, 0.62) * (1 + 0.14 * Math.cos(t * 6 + v * 3.2));
      return v3(Math.cos(t) * rr, v * 0.115, -Math.sin(t) * rr);
    }, true);
    parts.push(paint(place(g, at(a, R + 0.035, 0).toArray(), [0, a, 0]), (_, __, v) => mix('#ffb3c7', '#fff0f4', v * 1.2)));
  }
  return parts;
}

export interface CakePiece {
  icing: THREE.BufferGeometry;
  sponge: THREE.BufferGeometry;
  sweets: THREE.BufferGeometry;
  faces: THREE.BufferGeometry | null;
}

/** Angles run round +Y from +Z. A full turn gives an uncut cake. */
export function cakePiece(from: number, to: number, detail = 1): CakePiece {
  const seg = Math.max(10, Math.round(((to - from) / TAU) * 210 * detail));
  const whole = to - from > 6.2;
  const dark = (_: THREE.Vector3, __: number, v: number) => mix('#7d4826', '#5f3218', Math.abs(v - 0.5) * 1.6);
  return {
    icing: paint(icing(from, to, seg), (p) => {
      const flat = THREE.MathUtils.smoothstep(p.y, CAKE_H - 0.02, CAKE_H + 0.03);
      const edge = Math.hypot(p.x, p.z);
      return mix('#ff86a8', '#fff1f3', flat * (1 - THREE.MathUtils.smoothstep(edge, 0.80, 1.0) * 0.75));
    }),
    sponge: merge([
      paint(sponge(from, to, seg, 0, 0.31), dark),
      paint(sponge(from, to, seg, 0.40, CAKE_H, R - 0.01), dark),
      paint(cream(from, to, seg), (_, __, v) => mix('#ffe3ea', '#ffb2c6', v)),
    ]),
    sweets: merge([...pearls(from, to), ...piping(from, to)]),
    faces: whole ? null : merge([cutFace(from, false), cutFace(to, true)]),
  };
}

/** Twisted wax candle, standing on y = 0. */
export function candleGeometry(color: string, h = 0.42, r = 0.052) {
  const c = new THREE.Color(color);
  const g = patch(36, 44, (u, v) => {
    const a = u * TAU;
    const tw = a * 3 + v * 15;
    const cap = v > 0.96 ? Math.sqrt(Math.max(0, 1 - ((v - 0.96) / 0.04) ** 2)) : 1;
    const rr = r * (1 + 0.13 * Math.sin(tw)) * cap;
    return v3(Math.sin(a) * rr, v * h, Math.cos(a) * rr);
  }, true);
  paint(g, (_, u, v) => c.clone().lerp(new THREE.Color('#ffffff'), 0.34 * Math.max(0, Math.sin(u * TAU * 3 + v * 15))));
  const wick = paint(tube([v3(0, h - 0.01, 0), v3(0.004, h + 0.03, 0), v3(0.014, h + 0.055, 0)], 0.006, 6, 5), '#33261f');
  return merge([g, wick]);
}

/** Silver cake stand / tray. */
export function trayGeometry(r = 1.42) {
  const pts = [[0, 0], [r * 0.80, 0], [r * 0.86, 0.012], [r * 0.95, 0.062], [r * 0.985, 0.074], [r, 0.066], [r * 0.985, 0.052],
    [r * 0.94, 0.036], [r * 0.85, -0.022], [r * 0.78, -0.036], [0, -0.036]].map(([x, y]) => new THREE.Vector2(x, y));
  return new THREE.LatheGeometry(pts.reverse(), 72);
}

export function pedestalGeometry() {
  const pts = [[0, -0.02], [0.34, -0.03], [0.20, -0.10], [0.13, -0.22], [0.115, -0.36], [0.15, -0.47], [0.30, -0.55], [0.52, -0.60], [0.58, -0.63], [0.58, -0.66], [0, -0.66]]
    .map(([x, y]) => new THREE.Vector2(x, y));
  return new THREE.LatheGeometry(pts.reverse(), 56);
}

/** Cake knife, tip at the origin, blade running up +Y with its edge facing +X. */
export function knifeGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0.02, 0);
  s.bezierCurveTo(0.10, 0.10, 0.155, 0.32, 0.155, 0.55);
  s.lineTo(0.15, 1.42);
  s.lineTo(-0.03, 1.42);
  s.lineTo(-0.045, 0.35);
  s.bezierCurveTo(-0.045, 0.18, -0.02, 0.05, 0.02, 0);
  const blade = new THREE.ExtrudeGeometry(s, { depth: 0.010, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.012, bevelSegments: 2, curveSegments: 16 });
  blade.translate(0, 0, -0.005);
  const grip = patch(24, 18, (u, v) => {
    const a = u * TAU;
    const w = 0.066 + 0.020 * Math.sin(v * Math.PI * 1.6 + 0.5) + 0.020 * v;
    const cap = v > 0.93 ? Math.sqrt(Math.max(0, 1 - ((v - 0.93) / 0.07) ** 2)) : 1;
    return v3(0.055 + Math.sin(a) * w * cap - 0.05 * v * v, 1.50 + v * 0.66, Math.cos(a) * 0.046 * cap);
  }, true);
  const collar = new THREE.CylinderGeometry(0.068, 0.078, 0.10, 24);
  collar.scale(1.15, 1, 0.72);
  collar.translate(0.058, 1.46, 0);
  const rivets = [1.66, 1.98].map((y) => {
    const c = new THREE.CylinderGeometry(0.019, 0.019, 0.112, 14);
    c.rotateX(Math.PI / 2);
    return c.translate(0.05, y, 0);
  });
  return { blade, metal: merge([collar, ...rivets]), grip };
}
