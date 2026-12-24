import * as THREE from 'three';
import { makeEye, type Eye, type EyeColor } from './eyes';

const { clamp, damp } = THREE.MathUtils;
const TAU = Math.PI * 2;

/**
 * Everything a scene can ask of Jumbo. Plain numbers so GSAP can tween them;
 * the rig turns them into a pose every frame, layered over breathing,
 * blinking, ear physics and trunk sway that never stop.
 */
export interface JumboMood {
  x: number; y: number; z: number;
  /** Which way he faces, radians. 0 = towards the viewer. */
  turn: number;
  scale: number;
  /** Squash (<1) and stretch (>1). */
  stretch: number;
  /** 0..1, how much the walk cycle shows. Steps are driven by distance. */
  walk: number;
  /** Standing body: arms wrapped round the bouquet. */
  hold: number;
  /** Standing body: arms held out to give the bouquet away. */
  offer: number;
  /** Standing body: big wave with his right arm. */
  wave: number;
  /** Standing body: both arms up. */
  cheer: number;
  /** On all fours: front-left foot raised to carry the tray. */
  present: number;
  dance: number;
  /** -1..1: trunk to his right / left. */
  trunkSide: number;
  /** 0..1: trunk lifted and curled. */
  trunkUp: number;
  /** 0..1 grin. */
  smile: number;
  /** 0..1 happy closed eyes. */
  joy: number;
  headTilt: number;
  headNod: number;
  lookX: number; lookY: number;
}

export const restingMood = (): JumboMood => ({
  x: 0, y: 0, z: 0, turn: 0, scale: 1, stretch: 1, walk: 0, hold: 0, offer: 0, wave: 0, cheer: 0,
  present: 0, dance: 0, trunkSide: 0, trunkUp: 0, smile: 0.4, joy: 0, headTilt: 0, headNod: 0, lookX: 0, lookY: 0,
});

/** A springy angle that lags behind whatever drives it. */
class Spring {
  v = 0;
  x = 0;
  private k: number;
  private c: number;
  constructor(k: number, c: number) { this.k = k; this.c = c; }
  step(target: number, dt: number) {
    this.v += ((target - this.x) * this.k - this.v * this.c) * dt;
    this.x += this.v * dt;
    return this.x;
  }
}

const seeded = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

export class JumboRig {
  readonly mood = restingMood();
  readonly root: THREE.Object3D;
  readonly standing: boolean;
  /** Height of whatever he is standing on. */
  ground = 0;
  /** Extra eye direction, e.g. towards the visitor's pointer. */
  readonly follow = new THREE.Vector2();
  /** Beats per second he dances to. */
  beat = 1.75;

  private bones: Record<string, THREE.Object3D> = {};
  private rot: Record<string, THREE.Vector3> = {};
  private eyes: Eye[] = [];
  private phase = 0;
  private last = new THREE.Vector2();
  private lastY = 0;
  private lastTurn = 0;
  private vy = 0;
  private earL = new Spring(120, 9);
  private earR = new Spring(120, 9);
  private trunkLag = new Spring(60, 9);
  private nextBlink: number;
  private blinkAt = -10;
  private flapAt = -10;
  private nextFlap: number;
  private gaze = new THREE.Vector2();
  private glance = new THREE.Vector2();
  private nextGlance = 0;
  private offset: number;
  private rand: () => number;

  constructor(model: THREE.Object3D, eyeColor: EyeColor, seed = 1) {
    this.root = model;
    model.traverse((o) => { if (o.name) this.bones[o.name] = o; });
    this.standing = !!this.bones.armL0;
    for (const n of Object.keys(this.bones)) this.rot[n] = new THREE.Vector3();
    for (const [socket, side] of [['eyeL', 1], ['eyeR', -1]] as const) {
      const eye = makeEye(side, eyeColor);
      this.bones[socket].add(eye.root);
      this.eyes.push(eye);
    }
    this.rand = seeded(seed * 7919 + 13);
    this.offset = this.rand() * 20;
    this.nextBlink = 1 + this.rand() * 3;
    this.nextFlap = 1 + this.rand() * 3;
  }

  /** A named attachment point: hat, trunkTip, handL, handR, hoofL... */
  socket(name: string) { return this.bones[name]; }

  /** Forget motion history, so teleporting between scenes doesn't fling his ears. */
  settle() {
    const m = this.mood;
    this.last.set(m.x, m.z);
    this.lastY = m.y;
    this.lastTurn = m.turn;
    this.vy = 0;
    for (const s of [this.earL, this.earR, this.trunkLag]) s.x = s.v = 0;
  }

  private add(bone: string, x: number, y = 0, z = 0) {
    const r = this.rot[bone];
    if (r) { r.x += x; r.y += y; r.z += z; }
  }

  update(time: number, delta: number) {
    const dt = Math.min(delta, 1 / 24);
    if (dt <= 0) return;
    const m = this.mood;
    const t = time + this.offset;
    const s = Math.sin, c = Math.cos;
    for (const k in this.rot) this.rot[k].set(0, 0, 0);

    // --- where he is, and how far he has stepped
    const moved = Math.hypot(m.x - this.last.x, m.z - this.last.y);
    this.last.set(m.x, m.z);
    const stride = (this.standing ? 0.44 : 0.62) * m.scale;
    this.phase += Math.min(moved / stride, 0.6) * Math.PI;
    const p = this.phase;
    const vy = (m.y - this.lastY) / dt;
    this.lastY = m.y;
    const ay = clamp((vy - this.vy) * 0.02, -0.9, 0.9);
    this.vy = vy;
    const spin = clamp((m.turn - this.lastTurn) / dt, -6, 6);
    this.lastTurn = m.turn;

    const beat = time * this.beat * TAU;
    const d = m.dance;
    const hop = Math.abs(s(beat / 2));
    const w = m.walk;

    const breathe = s(t * 1.9);
    const bob = this.standing ? Math.abs(s(p)) * 0.045 : Math.abs(s(p)) * 0.022;
    this.root.position.set(m.x, m.y + (bob * w + hop * 0.085 * d) * m.scale, m.z);
    const st = m.stretch * (1 + (hop - 0.5) * 0.05 * d);
    const wide = 1 / Math.sqrt(st);
    this.root.scale.set(m.scale * wide, m.scale * st, m.scale * wide);
    this.root.rotation.set(0, m.turn + s(beat / 4) * 0.16 * d, s(beat / 2) * 0.085 * d + s(t * 0.9) * 0.008 * (1 - w));

    // --- body
    this.add('spine', breathe * 0.012, 0, 0);
    this.bones.spine?.scale.setScalar(1 + breathe * 0.007);
    if (this.standing) {
      this.add('hips', 0, s(p) * 0.12 * w, c(p) * 0.07 * w);
      this.add('spine', 0.04 * w, -s(p) * 0.18 * w, -c(p) * 0.09 * w - s(beat / 2) * 0.10 * d);
      const step = 0.62 * w;
      this.add('legL0', -s(p) * step - 0.10 * d * Math.max(0, s(beat / 2)));
      this.add('legR0', s(p) * step - 0.10 * d * Math.max(0, -s(beat / 2)));
      this.add('legL1', Math.max(0, c(p)) * 0.55 * w);
      this.add('legR1', Math.max(0, -c(p)) * 0.55 * w);
      this.arms(t, beat, p);
    } else {
      this.quadLegs(t, p, w, d, beat, m.present);
    }

    // --- head
    const nod = s(t * 1.9 - 0.7) * 0.014;
    this.add('head',
      nod + m.headNod - Math.abs(s(p)) * 0.05 * w + (hop - 0.5) * 0.10 * d - ay * 0.05,
      s(t * 0.62) * 0.05 * (1 - w) + (m.lookX + this.follow.x * 0.6) * 0.16,
      m.headTilt + s(t * 0.47) * 0.03 + s(beat / 2) * 0.12 * d - c(p) * 0.03 * w);
    this.add('jaw', 0.03 + m.smile * 0.16 + s(t * 1.9) * 0.012 + hop * 0.08 * d);

    this.trunk(t, dt, beat, spin);
    this.ears(time, dt, beat, spin, ay, p);

    // --- tail
    const wag = s(t * (3.2 + 3 * d + 2 * w)) * (0.32 + 0.3 * d + 0.2 * w);
    this.add('tail0', s(t * 1.1) * 0.08, wag * 0.6);
    this.add('tail1', 0, wag * 0.7);
    this.add('tail2', 0, wag * 0.9);

    this.face(time, dt);
    for (const k in this.rot) {
      const r = this.rot[k];
      const b = this.bones[k];
      if (b !== this.root && k !== 'root' && !k.startsWith('eye')) b.rotation.set(r.x, r.y, r.z);
    }
  }

  private arms(t: number, beat: number, p: number) {
    const m = this.mood;
    const hug = Math.max(m.hold, m.offer);
    const free = 1 - hug;
    const s = Math.sin;
    // relaxed by his sides, swinging opposite the legs
    const swing = s(p) * 0.55 * m.walk;
    const idle = s(t * 1.9) * 0.02;
    this.add('armL0', free * (0.25 + swing), 0.12 * free, free * (-0.42 + idle));
    this.add('armR0', free * (0.25 - swing), -0.12 * free, free * (0.42 - idle));

    // wrapped round the bouquet
    this.add('armL0', 0.06 * hug, -0.62 * hug, (-0.06 + idle) * hug);
    this.add('armR0', 0.06 * hug, 0.62 * hug, (0.06 - idle) * hug);
    this.add('armL1', 0, -0.62 * hug, 0.10 * hug);
    this.add('armR1', 0, 0.62 * hug, -0.10 * hug);
    // reaching out with it
    const o = m.offer;
    this.add('armL0', -0.28 * o, 0.10 * o, 0.12 * o);
    this.add('armR0', -0.28 * o, -0.10 * o, -0.12 * o);
    this.add('armL1', -0.22 * o, 0.34 * o);
    this.add('armR1', -0.22 * o, -0.34 * o);

    // wave
    const v = m.wave * (1 - m.cheer);
    const flap = s(t * 9.5);
    this.add('armR0', 0.1 * v, 0.35 * v, (-1.75 + flap * 0.10) * v);
    this.add('armR1', 0, 0.15 * v, (-0.35 + flap * 0.42) * v);
    this.add('armR2', 0, 0, flap * 0.35 * v);
    // both arms up
    const u = m.cheer;
    this.add('armL0', 0.1 * u, -0.3 * u, (1.65 + s(beat) * 0.16) * u);
    this.add('armR0', 0.1 * u, 0.3 * u, (-1.65 - s(beat + 0.6) * 0.16) * u);
    this.add('armL1', 0, 0, (0.3 + s(beat) * 0.3) * u);
    this.add('armR1', 0, 0, (-0.3 - s(beat + 0.6) * 0.3) * u);
    // little pumps while dancing with free arms
    const g = m.dance * free * (1 - u) * (1 - v);
    this.add('armL0', 0, -0.3 * g, (0.75 + s(beat / 2) * 0.55) * g);
    this.add('armR0', 0, 0.3 * g, (-0.75 + s(beat / 2) * 0.55) * g);
  }

  private quadLegs(t: number, p: number, w: number, d: number, beat: number, raise: number) {
    const s = Math.sin, c = Math.cos;
    const A = 0.42 * w;
    const leg = (name: string, ph: number, amt = 1) => {
      this.add(`${name}0`, -s(ph) * A * amt);
      this.add(`${name}1`, Math.max(0, c(ph)) * 0.62 * w * amt);
    };
    leg('legL', p, 1 - raise);
    leg('hindR', p + 0.5);
    leg('legR', p + Math.PI);
    leg('hindL', p + Math.PI + 0.5);
    this.add('spine', 0, s(p) * 0.045 * w, c(p) * 0.04 * w + s(beat / 2) * 0.05 * d);
    this.add('hips', 0, -s(p) * 0.05 * w, s(beat / 2) * 0.07 * d);
    // stamping front feet to the music
    const l = Math.max(0, s(beat / 2)) * d * (1 - raise), r = Math.max(0, -s(beat / 2)) * d;
    this.add('legL0', -0.55 * l); this.add('legL1', 0.75 * l);
    this.add('legR0', -0.55 * r); this.add('legR1', 0.75 * r);
    // front-left foot up, holding the tray
    this.add('legL0', (-1.12 + s(t * 1.9) * 0.015) * raise, 0.34 * raise, 0.34 * raise);
    this.add('legL1', -0.46 * raise);
    this.add('spine', -0.03 * raise, 0, -0.04 * raise);
  }

  private trunk(t: number, dt: number, beat: number, spin: number) {
    const m = this.mood;
    const lag = this.trunkLag.step(-spin * 0.06, dt);
    for (let i = 0; i < 6; i++) {
      const f = i / 5;
      const sway = Math.sin(t * 1.25 - i * 0.55) * (0.045 + 0.05 * f);
      const nod = Math.sin(t * 1.7 - i * 0.7) * (0.02 + 0.035 * f);
      const groove = Math.sin(beat / 2 - i * 0.5) * 0.13 * m.dance;
      // sideways first, then the tip rolls back up towards the viewer
      const side = m.trunkSide * (i < 3 ? 0.32 - 0.05 * i : -0.16 * (i - 2));
      const up = m.trunkUp * -(0.16 + 0.17 * f * 1.6);
      const settle = Math.abs(m.trunkSide) * (i < 3 ? 0.03 : -0.10);
      this.add(`trunk${i}`, nod + up + settle, sway + groove + side + lag * (0.4 + f), 0);
    }
  }

  private ears(time: number, dt: number, beat: number, spin: number, ay: number, p: number) {
    const m = this.mood;
    if (time > this.nextFlap) {
      this.flapAt = time;
      this.nextFlap = time + 2.4 + this.rand() * 4;
    }
    const since = time - this.flapAt;
    const flap = since < 0.9 ? Math.sin((since / 0.9) * TAU * 2) * (1 - since / 0.9) * 0.42 : 0;
    const drift = Math.sin(time * 1.5 + this.offset) * 0.05;
    const step = Math.sin(p * 2) * 0.13 * m.walk + Math.sin(beat) * 0.24 * m.dance;
    const base = flap + drift + step + ay * 0.8;
    const l = this.earL.step(base - spin * 0.09, dt);
    const r = this.earR.step(base + spin * 0.09, dt);
    this.add('earL0', 0, -l * 0.75, l * 0.10);
    this.add('earR0', 0, r * 0.75, -r * 0.10);
    this.add('earL1', 0, -l * 0.85 + this.earL.v * 0.012, 0);
    this.add('earR1', 0, r * 0.85 - this.earR.v * 0.012, 0);
  }

  private face(time: number, dt: number) {
    const m = this.mood;
    if (time > this.nextBlink) {
      this.blinkAt = time;
      this.nextBlink = time + (this.rand() < 0.2 ? 0.28 : 1.8 + this.rand() * 3.4);
    }
    const b = (time - this.blinkAt) / 0.17;
    const blink = b >= 0 && b < 1 ? Math.sin(b * Math.PI) : 0;
    if (time > this.nextGlance) {
      this.glance.set((this.rand() - 0.5) * 0.5, (this.rand() - 0.5) * 0.22);
      this.nextGlance = time + 0.8 + this.rand() * 2.2;
    }
    this.gaze.x = damp(this.gaze.x, clamp(m.lookX + this.follow.x + this.glance.x, -1, 1), 14, dt);
    this.gaze.y = damp(this.gaze.y, clamp(m.lookY + this.follow.y + this.glance.y, -1, 1), 14, dt);
    // smiling eyes: cheeks push the lower lid up to meet the upper one
    const lid = Math.max(blink, 0.30 * m.joy);
    for (const e of this.eyes) {
      e.look(this.gaze.x, this.gaze.y);
      e.lid(lid);
      e.squint(Math.max(m.joy, m.smile * 0.2) * (1 - blink * 0.5));
    }
  }
}
