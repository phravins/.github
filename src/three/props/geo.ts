import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Small modelling kit: everything here ends up merged into few draw calls. */

type Paint = THREE.ColorRepresentation | ((p: THREE.Vector3, u: number, v: number) => THREE.Color);

/** Grid patch bent through `fn(u, v)`, u and v in 0..1. */
export function patch(nu: number, nv: number, fn: (u: number, v: number) => THREE.Vector3, close = false) {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const p = fn(i / nu, j / nv);
      pos.push(p.x, p.y, p.z);
      uv.push(i / nu, j / nv);
    }
  }
  const w = nu + 1;
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = j * w + i;
      idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (close) {
    // share normals across the seam so it disappears
    const n = g.attributes.normal;
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    for (let j = 0; j <= nv; j++) {
      a.fromBufferAttribute(n, j * w).add(b.fromBufferAttribute(n, j * w + nu)).normalize();
      n.setXYZ(j * w, a.x, a.y, a.z);
      n.setXYZ(j * w + nu, a.x, a.y, a.z);
    }
  }
  return g;
}

/** Turn a patch inside out (for ones whose u/v run the other way round). */
export function flip(g: THREE.BufferGeometry) {
  const i = g.index!, n = g.attributes.normal;
  for (let k = 0; k < i.count; k += 3) {
    const a = i.getX(k);
    i.setX(k, i.getX(k + 1));
    i.setX(k + 1, a);
  }
  for (let k = 0; k < n.count; k++) n.setXYZ(k, -n.getX(k), -n.getY(k), -n.getZ(k));
  return g;
}

/** Bake a colour (flat or per-vertex) into the geometry. */
export function paint(g: THREE.BufferGeometry, color: Paint) {
  const p = g.attributes.position, uv = g.attributes.uv;
  const arr = new Float32Array(p.count * 3);
  const c = new THREE.Color(), v = new THREE.Vector3();
  const flat = typeof color === 'function' ? null : c.set(color);
  for (let i = 0; i < p.count; i++) {
    const k = flat ?? (color as (p: THREE.Vector3, u: number, v: number) => THREE.Color)(v.fromBufferAttribute(p, i), uv?.getX(i) ?? 0, uv?.getY(i) ?? 0);
    arr[i * 3] = k.r; arr[i * 3 + 1] = k.g; arr[i * 3 + 2] = k.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler();
export function place(g: THREE.BufferGeometry, pos: [number, number, number], rot: [number, number, number] = [0, 0, 0], scale: number | [number, number, number] = 1) {
  const s = typeof scale === 'number' ? new THREE.Vector3(scale, scale, scale) : new THREE.Vector3(...scale);
  return g.applyMatrix4(M.compose(new THREE.Vector3(...pos), Q.setFromEuler(E.set(...rot)), s));
}

export function merge(list: THREE.BufferGeometry[]) {
  const clean = list.map((g) => {
    if (!g.index) {
      const n = g.attributes.position.count;
      g.setIndex(Array.from({ length: n }, (_, i) => i));
    }
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
    return g;
  });
  const out = mergeGeometries(clean, false);
  for (const g of clean) g.dispose();
  return out;
}

export function tube(pts: THREE.Vector3[], r: number, seg = 16, sides = 7) {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, r, sides, false);
}

/** Repeatable randomness, so props look the same on every visit. */
export function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

export const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export const mix = (a: THREE.ColorRepresentation, b: THREE.ColorRepresentation, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), THREE.MathUtils.clamp(t, 0, 1));

export function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
