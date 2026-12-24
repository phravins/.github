import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { canvasTexture, merge, patch, rng, v3 } from './geo';

export const BOX = { w: 1.7, h: 1.35, lid: 0.34 };

/** Blue wrapping paper with scattered gold and white stars. */
export function paperTexture(base: string, light: string) {
  const t = canvasTexture(512, 512, (g) => {
    const r = rng(3);
    g.fillStyle = base;
    g.fillRect(0, 0, 512, 512);
    const star = (x: number, y: number, s: number, a: number, c: string) => {
      g.fillStyle = c;
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const q = a + (i / 10) * Math.PI * 2, k = i % 2 ? s * 0.45 : s;
        g.lineTo(x + Math.cos(q) * k, y + Math.sin(q) * k);
      }
      g.fill();
    };
    for (let j = 0; j < 4; j++) {
      for (let i = 0; i < 4; i++) {
        const x = i * 128 + (j % 2 ? 96 : 32), y = j * 128 + 64;
        star(x, y, 19, r() * 6, i % 2 === j % 2 ? '#ffd76a' : '#ffffff');
        g.fillStyle = light;
        g.beginPath();
        g.arc((x + 64) % 512, y + (r() - 0.5) * 26, 6, 0, 7);
        g.fill();
      }
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Wrap the pattern round a box at one constant size. */
function wrapUv(g: THREE.BufferGeometry, size: number) {
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = Math.abs(n.getX(i)), y = Math.abs(n.getY(i)), z = Math.abs(n.getZ(i));
    if (y > x && y > z) uv.setXY(i, p.getX(i) / size, p.getZ(i) / size);
    else if (x > z) uv.setXY(i, p.getZ(i) / size, p.getY(i) / size);
    else uv.setXY(i, p.getX(i) / size, p.getY(i) / size);
  }
  return g;
}

export function boxGeometry() {
  const { w, h } = BOX;
  const g = new RoundedBoxGeometry(w, h, w, 4, 0.045);
  return wrapUv(g.translate(0, h / 2, 0), 1.15);
}

/** Dark inside, so the open box has depth. */
export function boxInsideGeometry() {
  const { w, h } = BOX;
  const g = new THREE.PlaneGeometry(w - 0.10, w - 0.10);
  g.rotateX(-Math.PI / 2);
  return g.translate(0, h + 0.002, 0);
}

export function lidGeometry() {
  const { w, lid } = BOX;
  const g = new RoundedBoxGeometry(w + 0.12, lid, w + 0.12, 4, 0.05);
  return wrapUv(g.translate(0, lid / 2, 0), 1.15);
}

/** Satin band wrapped round a slab: slightly proud of it, with soft edges. */
function band(size: number, y0: number, y1: number, width: number, over: boolean) {
  const s = size / 2 + 0.014, parts: THREE.BufferGeometry[] = [];
  const strip = (a: THREE.Vector3, b: THREE.Vector3, side: THREE.Vector3, out: THREE.Vector3) => patch(10, 6, (u, v) => {
    const w = u * 2 - 1;
    return a.clone().lerp(b, v).addScaledVector(side, (w * width) / 2).addScaledVector(out, 0.014 * (1 - w ** 6) - 0.012);
  });
  for (const [x, z] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
    const out = v3(x, 0, z), side = v3(z, 0, -x);
    parts.push(strip(out.clone().multiplyScalar(s).setY(y0), out.clone().multiplyScalar(s).setY(y1), side, out));
    if (over) parts.push(strip(out.clone().multiplyScalar(s).setY(y1), v3(0, y1, 0), side, v3(0, 1, 0)));
  }
  return merge(parts);
}

export const boxRibbonGeometry = () => band(BOX.w, 0.02, BOX.h - 0.02, 0.27, false);
export const lidRibbonGeometry = () => band(BOX.w + 0.12, 0.0, BOX.lid + 0.012, 0.27, true);

/** A loop of ribbon following a closed-ish path in its own plane. */
function loop(len: number, height: number, width: number, seed: number) {
  const curve = new THREE.CatmullRomCurve3([
    v3(0, 0, 0), v3(len * 0.30, height * 0.62, 0), v3(len * 0.72, height * 1.02, 0), v3(len * 1.02, height * 0.70, 0),
    v3(len * 0.94, height * 0.18, 0), v3(len * 0.50, height * 0.02, 0), v3(0, 0.01, 0)]);
  return patch(8, 40, (u, v) => {
    const p = curve.getPointAt(v), t = curve.getTangentAt(v);
    const w = u * 2 - 1;
    const pinch = 0.34 + 0.66 * Math.pow(Math.sin(v * Math.PI), 0.55);
    const n = v3(-t.y, t.x, 0);
    // gathers fan out from the knot
    const pleat = Math.cos(w * 7 + seed) * 0.020 * Math.pow(1 - Math.sin(v * Math.PI), 1.4);
    return p.addScaledVector(n, pleat + 0.035 * (w * w - 0.3)).add(v3(0, 0, (w * width * pinch) / 2));
  });
}

function tail(len: number, width: number, seed: number) {
  return patch(6, 24, (u, v) => {
    const w = u * 2 - 1;
    const notch = v > 0.94 ? (1 - Math.abs(w)) * 0.09 : 0;
    const x = v * len - notch;
    const y = 0.02 + 0.15 * Math.sin(v * 3.0) - 0.16 * v * v + 0.030 * Math.sin(v * 9 + seed);
    return v3(x, y, (w * width * (0.36 + 0.64 * Math.min(1, v * 2.4))) / 2 + 0.05 * Math.sin(v * 5 + seed));
  });
}

/** Full satin bow, knot at the origin. */
export function bowGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  const spin = (g: THREE.BufferGeometry, y: number, z = 0) => { g.rotateZ(z); g.rotateY(y); parts.push(g); };
  spin(loop(0.72, 0.50, 0.32, 0.4), 0.18, 0.05);
  spin(loop(0.72, 0.50, 0.32, 1.9), Math.PI + 0.18, 0.05);
  spin(loop(0.54, 0.46, 0.28, 2.6), 1.05, 0.20);
  spin(loop(0.54, 0.46, 0.28, 3.4), 1.05 + Math.PI, 0.20);
  spin(loop(0.40, 0.44, 0.24, 1.2), -0.72, 0.62);
  spin(loop(0.40, 0.44, 0.24, 4.2), Math.PI - 0.72, 0.62);
  spin(tail(0.92, 0.26, 0.3), -0.62);
  spin(tail(0.86, 0.26, 2.1), -Math.PI + 0.68);
  const knot = new THREE.SphereGeometry(0.115, 20, 14);
  knot.scale(1.05, 0.86, 1);
  knot.translate(0, 0.075, 0);
  parts.push(knot);
  return merge(parts);
}

/** Fine satin weave: faint streaks across the ribbon. */
export function satinTexture() {
  const t = canvasTexture(128, 128, (g) => {
    g.fillStyle = '#b4b4b4';
    g.fillRect(0, 0, 128, 128);
    const r = rng(17);
    for (let i = 0; i < 128; i++) {
      const k = Math.floor(135 + r() * 110);
      g.fillStyle = `rgba(${k},${k},${k},.55)`;
      g.fillRect(0, i, 128, 1);
    }
  }, false);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, 6);
  return t;
}
