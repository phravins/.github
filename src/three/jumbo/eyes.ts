import * as THREE from 'three';
import { jumboSkin, SKIN_TINT } from './skin';

export type EyeColor = 'brown' | 'blue';

export interface Eye {
  /** Attach to the head socket. */
  root: THREE.Group;
  /** -1..1 on both axes; where he is looking. */
  look: (x: number, y: number) => void;
  /** 0 = wide open, 1 = closed. */
  lid: (closed: number) => void;
  /** Lower lid: 0 hidden, 1 pushed right up into a happy "^ ^". */
  squint: (amount: number) => void;
}

const PALETTE = {
  brown: { rim: '#1c0f0a', mid: '#5b3221', glow: '#b9764c' },
  blue: { rim: '#071a3a', mid: '#1457b8', glow: '#58b1f5' },
};

const textures: Partial<Record<EyeColor, THREE.CanvasTexture>> = {};

/** The eyeball picture, projected straight onto the front of the ball. */
function irisTexture(color: EyeColor) {
  const cached = textures[color];
  if (cached) return cached;
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const { rim, mid, glow } = PALETTE[color];

  const white = g.createRadialGradient(S / 2, S * 0.56, S * 0.1, S / 2, S / 2, S * 0.5);
  white.addColorStop(0, '#ffffff');
  white.addColorStop(0.72, '#f7f8fc');
  white.addColorStop(1, '#c3c9da');
  g.fillStyle = white;
  g.fillRect(0, 0, S, S);

  const R = S * 0.33;
  g.save();
  g.translate(S / 2, S / 2);
  const soft = g.createRadialGradient(0, 0, R * 0.92, 0, 0, R * 1.12);
  soft.addColorStop(0, rim);
  soft.addColorStop(1, 'rgba(40,40,70,0)');
  g.fillStyle = soft;
  g.beginPath();
  g.arc(0, 0, R * 1.12, 0, 7);
  g.fill();

  g.beginPath();
  g.arc(0, 0, R, 0, 7);
  g.clip();
  const body = g.createLinearGradient(0, -R, 0, R);
  body.addColorStop(0, rim);
  body.addColorStop(0.5, mid);
  body.addColorStop(1, glow);
  g.fillStyle = body;
  g.fillRect(-R, -R, 2 * R, 2 * R);
  // iris fibres
  for (let i = 0; i < 150; i++) {
    const a = (i / 150) * Math.PI * 2 + Math.sin(i * 7.3) * 0.03;
    const r0 = R * (0.5 + 0.08 * Math.sin(i * 3.1));
    const r1 = R * (0.86 + 0.09 * Math.sin(i * 5.7));
    g.strokeStyle = i % 3 ? glow : rim;
    g.globalAlpha = 0.13 + 0.2 * Math.max(0, Math.sin(a));
    g.lineWidth = 2.2;
    g.beginPath();
    g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
    g.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    g.stroke();
  }
  g.globalAlpha = 1;
  const ring = g.createRadialGradient(0, 0, R * 0.74, 0, 0, R);
  ring.addColorStop(0, 'rgba(0,0,0,0)');
  ring.addColorStop(1, rim);
  g.fillStyle = ring;
  g.fillRect(-R, -R, 2 * R, 2 * R);
  // pupil
  const pr = R * 0.6;
  const pup = g.createRadialGradient(0, -R * 0.05, pr * 0.82, 0, -R * 0.05, pr);
  pup.addColorStop(0, '#050307');
  pup.addColorStop(1, 'rgba(5,3,7,0)');
  g.fillStyle = pup;
  g.beginPath();
  g.arc(0, -R * 0.05, pr, 0, 7);
  g.fill();
  g.restore();

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  textures[color] = t;
  return t;
}

/** Dome whose pole faces +Z, with the texture laid flat across it. */
function dome(radius: number, arc: number, seg = 32, rings = 14) {
  const g = new THREE.SphereGeometry(radius, seg, rings, 0, Math.PI * 2, 0, arc);
  g.rotateX(Math.PI / 2);
  const p = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const th = Math.acos(THREE.MathUtils.clamp(z / radius, -1, 1)) / (Math.PI / 2);
    const l = Math.hypot(x, y) || 1;
    uv.setXY(i, 0.5 + (0.5 * th * x) / l, 0.5 + (0.5 * th * y) / l);
  }
  return g;
}

/** Tapered tube through points. */
function lashTube(pts: THREE.Vector3[], radius: (t: number) => number, sides = 6) {
  const curve = new THREE.CatmullRomCurve3(pts);
  const seg = Math.max(8, pts.length * 2);
  const g = new THREE.TubeGeometry(curve, seg, 1, sides, false);
  const p = g.attributes.position;
  const c = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) {
    curve.getPointAt(i / seg, c);
    const r = radius(i / seg);
    for (let k = 0; k <= sides; k++) {
      const n = i * (sides + 1) + k;
      v.fromBufferAttribute(p, n).sub(c).multiplyScalar(r).add(c);
      p.setXYZ(n, v.x, v.y, v.z);
    }
  }
  return g;
}

function onBall(yaw: number, pitch: number, r: number) {
  return new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch) * r, Math.sin(pitch) * r, Math.cos(yaw) * Math.cos(pitch) * r);
}

const geo = {
  ball: null as THREE.BufferGeometry | null,
  lid: null as THREE.BufferGeometry | null,
  glintA: null as THREE.BufferGeometry | null,
  glintB: null as THREE.BufferGeometry | null,
};

const black = new THREE.MeshStandardMaterial({ color: '#0d0a10', roughness: 0.45 });
const glint = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
const lidSkin = jumboSkin(null, null);
lidSkin.color.set('#c0c4d1').multiply(SKIN_TINT);
const eyeball: Partial<Record<EyeColor, THREE.MeshPhysicalMaterial>> = {};

/** side: +1 for his left eye, -1 for his right. */
export function makeEye(side: 1 | -1, color: EyeColor): Eye {
  geo.ball ??= dome(1, Math.PI * 0.62);
  geo.lid ??= dome(1.045, Math.PI / 2, 28, 10);
  geo.glintA ??= new THREE.CircleGeometry(0.17, 24);
  geo.glintB ??= new THREE.CircleGeometry(0.075, 16);
  eyeball[color] ??= new THREE.MeshPhysicalMaterial({
    map: irisTexture(color), roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 0.9,
  });

  const root = new THREE.Group();
  root.rotation.set(-0.04, side * 0.30, 0);
  const shape = new THREE.Group();
  shape.scale.set(0.108, 0.132, 0.062);
  root.add(shape);

  const ball = new THREE.Mesh(geo.ball, eyeball[color]);
  shape.add(ball);

  // fixed catch-lights: big one up top, small one low on the other side
  const a = new THREE.Mesh(geo.glintA, glint);
  a.position.copy(onBall(0.24, 0.36, 1.012));
  a.lookAt(a.position.clone().multiplyScalar(2));
  const b = new THREE.Mesh(geo.glintB, glint);
  b.position.copy(onBall(-0.2, -0.36, 1.012));
  b.lookAt(b.position.clone().multiplyScalar(2));
  shape.add(a, b);

  const upper = new THREE.Group();
  const lidMesh = new THREE.Mesh(geo.lid, lidSkin);
  upper.add(lidMesh);
  // lash line runs along the lid's front edge (local -Y side of the dome)
  const edge: THREE.Vector3[] = [];
  for (let i = 0; i <= 12; i++) {
    const w = THREE.MathUtils.lerp(-1.32, 1.32, i / 12) * side;
    edge.push(new THREE.Vector3(Math.sin(w) * 1.06, -Math.cos(w) * 1.06, 0.0));
  }
  upper.add(new THREE.Mesh(lashTube(edge, (t) => 0.022 + 0.075 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.06)), 0.8)), black));
  for (const [w, len, lift] of [[0.62, 0.40, 0.30], [0.90, 0.46, 0.22], [1.16, 0.42, 0.08]] as const) {
    const p = new THREE.Vector3(Math.sin(w) * side * 1.06, -Math.cos(w) * 1.06, 0);
    const out = new THREE.Vector3(Math.sin(w) * side, -Math.cos(w) * 0.55, 0).normalize();
    const mid = p.clone().addScaledVector(out, len * 0.55).add(new THREE.Vector3(0, 0, len * lift * 0.5));
    const tip = p.clone().addScaledVector(out, len).add(new THREE.Vector3(0, 0, len * (lift + 0.62)));
    upper.add(new THREE.Mesh(lashTube([p, mid, tip], (t) => 0.078 * (1 - t) + 0.004, 5), black));
  }
  shape.add(upper);

  const lower = new THREE.Mesh(geo.lid, lidSkin);
  lower.scale.setScalar(0.985);
  shape.add(lower);

  const eye: Eye = {
    root,
    look: (x, y) => ball.rotation.set(-y * 0.42, x * 0.5, 0),
    // pole of the lid dome swings from up-and-back (open) to forward (closed)
    lid: (closed) => { upper.rotation.x = -THREE.MathUtils.lerp(2.62, 0.62, closed); },
    squint: (s) => { lower.rotation.x = THREE.MathUtils.lerp(2.75, 1.10, s); },
  };
  eye.look(0, 0);
  eye.lid(0);
  eye.squint(0);
  return eye;
}
