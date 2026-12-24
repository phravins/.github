import * as THREE from 'three';
import { merge, mix, paint, patch, place, rng, tube, v3 } from './geo';

/** Petals and leaves, one vertex-coloured mesh. */

function rose(tint: [string, string, string], petals = 21) {
  const [deep, body, edge] = tint;
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < petals; i++) {
    const t = i / (petals - 1);
    const a0 = i * 2.39996;
    const span = 2.5 - 0.9 * t;
    const R = 0.10 + 0.50 * Math.pow(t, 0.9);
    const H = 0.62 - 0.16 * t;
    const flare = 0.05 + 0.42 * t * t;
    const g = patch(7, 6, (u, v) => {
      const w = u * 2 - 1;
      const a = a0 + (w * span) / 2;
      const top = Math.max(0, v - 0.62) / 0.38;
      const r = R * (0.42 + 0.58 * Math.sin((v * Math.PI) / 2)) + flare * v * v * 0.75 + top * top * 0.10 * (0.4 + t);
      const y = H * v * (1 - 0.20 * w * w * w * w) - top * top * 0.07 * (0.4 + t) - 0.16 * t;
      return v3(Math.cos(a) * r, y, Math.sin(a) * r);
    });
    parts.push(paint(g, (_, __, v) => (v < 0.55 ? mix(deep, body, v / 0.55) : mix(body, edge, (v - 0.55) / 0.45))));
  }
  return merge(parts);
}

function daisy(petal: [string, string], centre: string, n = 14, layers = 1, pointed = 0.5) {
  const parts: THREE.BufferGeometry[] = [];
  for (let l = 0; l < layers; l++) {
    for (let i = 0; i < n; i++) {
      const a = ((i + l * 0.5) / n) * Math.PI * 2;
      const len = 0.78 * (1 - 0.1 * l) * (0.94 + 0.12 * Math.abs(Math.sin(i * 5.1)));
      const g = patch(4, 6, (u, v) => {
        const w = u * 2 - 1;
        const wid = 0.175 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.12 + v * 0.80)), pointed);
        const r = 0.17 + len * v;
        return v3(r, 0.10 * Math.sin(v * 2.4) - 0.10 * v * v + 0.05 * l - 0.06 * (1 - w * w) * (0.4 + v), w * wid * (n > 14 ? 0.92 : 1.12));
      });
      g.rotateY(a);
      parts.push(paint(g, (_, u, v) => mix(petal[1], petal[0], 0.15 + v * 0.95).multiplyScalar(1 - 0.10 * (1 - Math.abs(u * 2 - 1)))));
    }
  }
  const dome = new THREE.SphereGeometry(0.27, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  dome.scale(1, 0.62, 1);
  const base = new THREE.Color(centre);
  parts.push(paint(dome, base));
  // seeds in a sunflower spiral
  for (let i = 0; i < 46; i++) {
    const r = 0.255 * Math.sqrt((i + 0.5) / 46), a = i * 2.39996;
    const s = new THREE.IcosahedronGeometry(0.026, 0);
    place(s, [Math.cos(a) * r, 0.168 * Math.sqrt(Math.max(0, 1 - (r / 0.27) ** 2)), Math.sin(a) * r]);
    parts.push(paint(s, base.clone().multiplyScalar(i % 2 ? 1.35 : 0.72)));
  }
  return merge(parts);
}

function leaf(a = '#2f7d2b', b = '#8ccf4d') {
  const g = patch(6, 8, (u, v) => {
    const w = u * 2 - 1;
    const wid = 0.24 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.04 + v * 0.95)), 0.85);
    return v3(w * wid, 0.18 * Math.sin(v * 2.6) + 0.10 * Math.abs(w) * (1 - v * 0.4) * wid * 4, v);
  });
  return paint(g, (_, u, v) => {
    const rib = Math.exp(-(((u - 0.5) / 0.05) ** 2));
    const veins = 0.5 + 0.5 * Math.sin((v * 9 - Math.abs(u - 0.5) * 7) * Math.PI);
    return mix(a, b, 0.25 + 0.4 * v + 0.35 * rib + 0.10 * veins);
  });
}

function blossom() {
  return daisy(['#fffdf4', '#f7e9b0'], '#f2c53d', 5, 1, 0.7);
}

/**
 * The bouquet from the artwork: two pink roses, the sunflower, a purple and a
 * pink daisy, baby's-breath and lots of leaves. Flowers point +Y with the best
 * side turned to +Z; the hands hold it at the origin.
 */
export function bouquetGeometry() {
  const r = rng(11);
  const parts: THREE.BufferGeometry[] = [];
  const C = v3(0, 0.10, 0);
  const put = (g: THREE.BufferGeometry, dir: THREE.Vector3, dist: number, size: number, twist = 0) => {
    const d = dir.clone().normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), d);
    q.multiply(new THREE.Quaternion().setFromAxisAngle(v3(0, 1, 0), twist));
    const p = C.clone().addScaledVector(d, dist);
    parts.push(g.applyMatrix4(new THREE.Matrix4().compose(p, q, v3(size, size, size))));
  };
  const pink: [string, string, string] = ['#d9446c', '#f27d98', '#ffc1cb'];
  const blush: [string, string, string] = ['#e0567a', '#f793a8', '#ffd6db'];
  put(rose(pink), v3(-0.62, 0.62, 0.55), 0.270, 0.128, 0.4);
  put(rose(blush), v3(0.05, 1, 0.42), 0.300, 0.122, 1.7);
  put(daisy(['#ffd21f', '#f59a0c'], '#5b3216', 18, 2, 0.55), v3(0.20, 0.42, 0.90), 0.290, 0.132, 0.2);
  put(daisy(['#c3a0f2', '#8f62d6'], '#f7b718', 13), v3(-0.50, 0.12, 0.90), 0.275, 0.115);
  put(daisy(['#ff9fb8', '#ec5f88'], '#f9c22e', 12), v3(0.10, -0.10, 1.0), 0.265, 0.100, 0.6);
  put(rose(pink, 15), v3(0.72, 0.62, 0.30), 0.275, 0.098, 2.2);
  put(daisy(['#fff3f6', '#f7b8c8'], '#f6b93b', 12), v3(0.66, 0.16, 0.74), 0.265, 0.088, 0.3);
  put(rose(blush, 13), v3(-0.45, 0.80, -0.40), 0.265, 0.100, 0.9);
  put(daisy(['#c3a0f2', '#8f62d6'], '#f7b718', 12), v3(0.42, 0.84, -0.42), 0.265, 0.092, 0.9);
  for (const [x, y, z] of [[-0.95, 0.35, 0.5], [0.42, 0.95, 0.42], [-0.28, 0.98, 0.35], [-0.88, -0.18, 0.62], [0.62, -0.22, 0.90],
    [-0.22, -0.34, 0.95], [0.95, 0.42, 0.25], [-0.3, 0.55, 0.98]]) {
    put(blossom(), v3(x, y, z), 0.315 + r() * 0.03, 0.040 + r() * 0.010, r() * 6);
  }
  // baby's-breath
  for (let i = 0; i < 34; i++) {
    const a = r() * Math.PI * 2, e = -0.15 + r() * 1.35;
    const s = new THREE.IcosahedronGeometry(0.011 + r() * 0.006, 1);
    put(paint(s, i % 4 ? '#fffdf2' : '#ffe1ea'), v3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)), 0.335 + r() * 0.05, 1);
  }
  // foliage fills the gaps and frames the edge
  for (let i = 0; i < 46; i++) {
    const a = i * 2.39996, ring = i < 26;
    const e = ring ? -0.32 + 0.34 * r() : 0.1 + r() * 0.95;
    const g = leaf(i % 3 ? '#2c7a2a' : '#3f8f2f', i % 2 ? '#93d455' : '#6dbb42');
    const s = ring ? 0.20 + r() * 0.05 : 0.17;
    g.applyMatrix4(new THREE.Matrix4().makeScale(s, s, s));
    const d = v3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
    const q = new THREE.Quaternion().setFromUnitVectors(v3(0, 0, 1), d);
    g.applyMatrix4(new THREE.Matrix4().compose(C.clone().addScaledVector(d, ring ? 0.185 : 0.17), q, v3(1, 1, 1)));
    parts.push(g);
  }
  const core = new THREE.SphereGeometry(0.22, 14, 10);
  parts.push(paint(place(core, [0, 0.10, 0]), '#2a6327'));
  // stems, splayed below the hands
  for (let i = 0; i < 15; i++) {
    const a = i * 2.39996, k = Math.sqrt((i + 0.5) / 15);
    const x = Math.cos(a) * k, z = Math.sin(a) * k;
    parts.push(paint(tube([v3(x * 0.10, 0.02, z * 0.10), v3(x * 0.050, -0.12, z * 0.050), v3(x * 0.115, -0.34 - 0.04 * r(), z * 0.115)], 0.0125, 8, 6), i % 2 ? '#58a63a' : '#3f8a30'));
  }
  // pink ribbon round the waist of the bouquet
  const band = patch(28, 6, (u, v) => {
    const a = -u * Math.PI * 2;
    const rr = 0.066 + 0.014 * Math.abs(v - 0.5) * 2 + 0.003 * Math.sin(a * 9);
    return v3(Math.cos(a) * rr, -0.165 + v * 0.10, Math.sin(a) * rr);
  }, true);
  parts.push(paint(band, (_, __, v) => mix('#e0527c', '#ff9db8', 0.35 + 0.5 * Math.sin(v * Math.PI))));
  return merge(parts);
}

/** A yellow flower to tuck behind a baby elephant's ear. */
export function hairFlowerGeometry() {
  const parts = [daisy(['#ffe03a', '#f7ac10'], '#f58a1f', 6, 1, 0.9)];
  for (const a of [0.6, 2.4]) {
    const l = leaf();
    l.applyMatrix4(new THREE.Matrix4().makeScale(0.9, 0.9, 0.9));
    l.rotateY(a);
    l.translate(0, -0.12, 0);
    parts.push(l);
  }
  return merge(parts);
}

/** One loose rose petal, for the drifting petals. */
export function petalGeometry() {
  return patch(4, 5, (u, v) => {
    const w = u * 2 - 1;
    const wid = 0.5 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.1 + v * 0.8)), 0.7);
    return v3(w * wid, 0.22 * w * w + 0.18 * v * v, v - 0.5);
  });
}
