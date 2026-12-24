import * as THREE from 'three';
import { canvasTexture, merge, paint, patch, place, rng, tube, v3 } from './geo';

/** Red, yellow and blue spiral stripes, like the hat in the artwork. */
export function hatTexture() {
  return canvasTexture(512, 256, (g) => {
    const cols = ['#e5262b', '#ffcf1a', '#1f86e0', '#ffcf1a'];
    const w = 512 / 8;
    for (let k = -8; k < 16; k++) {
      g.fillStyle = cols[((k % 4) + 4) % 4];
      g.beginPath();
      g.moveTo(k * w, 256);
      g.lineTo((k + 1) * w + 1, 256);
      g.lineTo((k + 1) * w + 1 + 192, 0);
      g.lineTo(k * w + 192, 0);
      g.fill();
    }
    // paper sheen
    for (let i = 0; i < 700; i++) {
      g.fillStyle = `rgba(255,255,255,${Math.random() * 0.05})`;
      g.fillRect(Math.random() * 512, Math.random() * 256, 2, 14);
    }
  });
}

export function hatConeGeometry() {
  return patch(40, 10, (u, v) => {
    const a = u * Math.PI * 2;
    const r = 0.175 * (1 - v * 0.97) + 0.004;
    return v3(Math.sin(a) * r, v * 0.40, Math.cos(a) * r);
  }, true);
}

/** Fluffy yellow pompom and trim, sewn from little spikes. */
export function hatFluffGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  const r = rng(5);
  const tuft = (p: THREE.Vector3, d: THREE.Vector3, l: number, w: number, c: string) => {
    const g = new THREE.ConeGeometry(w, l, 5, 1, true);
    g.translate(0, l / 2, 0);
    g.applyMatrix4(new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), d.normalize()), v3(1, 1, 1)));
    parts.push(paint(g, c));
  };
  const N = 150;
  for (let i = 0; i < N; i++) {
    const y = 1 - (2 * (i + 0.5)) / N, a = i * 2.39996, q = Math.sqrt(1 - y * y);
    const d = v3(Math.cos(a) * q, y, Math.sin(a) * q);
    tuft(v3(0, 0.415, 0).addScaledVector(d, 0.032), d.clone().add(v3(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(0.5)), 0.034, 0.013, i % 3 ? '#ffd12e' : '#ffe680');
  }
  parts.push(paint(place(new THREE.SphereGeometry(0.043, 12, 10), [0, 0.415, 0]), '#f2b515'));
  for (let i = 0; i < 90; i++) {
    const a = (i / 90) * Math.PI * 2;
    const d = v3(Math.cos(a), (r() - 0.35) * 0.9, Math.sin(a));
    tuft(v3(Math.cos(a) * 0.172, 0.004, Math.sin(a) * 0.172), d, 0.030, 0.011, i % 3 ? '#ffd12e' : '#ffe680');
  }
  return merge(parts);
}

export function balloonGeometry() {
  // teardrop, with a little tied knot
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 26; i++) {
    const a = (i / 26) * Math.PI;
    const s = Math.sin(a);
    pts.push(new THREE.Vector2(0.40 * s * (1 - 0.16 * Math.max(0, Math.cos(a))), -Math.cos(a) * (Math.cos(a) > 0 ? 0.56 : 0.46)));
  }
  pts.unshift(new THREE.Vector2(0.045, -0.615), new THREE.Vector2(0.018, -0.572));
  return new THREE.LatheGeometry(pts, 26);
}

export function balloonStringGeometry() {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 12; i++) pts.push(v3(Math.sin(i * 0.9) * 0.035, -0.6 - i * 0.15, Math.cos(i * 1.1) * 0.03));
  return tube(pts, 0.0055, 26, 4);
}

/** A swag of pennants from a to b. */
export function buntingGeometry(width: number, sag: number, n: number, colors: string[]) {
  const parts: THREE.BufferGeometry[] = [];
  const at = (t: number) => v3((t - 0.5) * width, -sag * 4 * t * (1 - t), 0);
  parts.push(paint(tube(Array.from({ length: 21 }, (_, i) => at(i / 20)), 0.010, 40, 5), '#fff6ec'));
  for (let i = 0; i < n; i++) {
    const t0 = (i + 0.10) / n, t1 = (i + 0.90) / n;
    const a = at(t0), b = at(t1);
    const h = (b.x - a.x) * 1.15;
    const lean = Math.sin(i * 2.3) * 0.12;
    const g = patch(5, 5, (u, v) => {
      const top = a.clone().lerp(b, u);
      const tip = a.clone().lerp(b, 0.5).add(v3(0, -h, h * lean));
      const p = top.lerp(tip, v);
      p.z += Math.sin(u * Math.PI) * 0.05 * (1 - v) + Math.sin(v * 3 + i) * 0.02;
      return p;
    });
    const c = new THREE.Color(colors[i % colors.length]);
    const dots = i % 2 === 0;
    parts.push(paint(g, (_, u, v) => (dots && (Math.floor(u * 5) + Math.floor(v * 5)) % 2 ? c.clone().lerp(new THREE.Color('#fff'), 0.30) : c)));
  }
  return merge(parts);
}

/** Round soft-edged sprite used for contact shadows, bokeh and glows. */
export function softDot(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)', core = 0) {
  return canvasTexture(128, 128, (g) => {
    const r = g.createRadialGradient(64, 64, core * 64, 64, 64, 64);
    r.addColorStop(0, inner);
    r.addColorStop(0.45, inner.replace(/[\d.]+\)$/, (m) => `${parseFloat(m) * 0.42})`));
    r.addColorStop(1, outer);
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
  });
}
