import * as THREE from 'three';
import type { JumboRig } from './jumbo/rig';

/** What the camera should frame, and where on the screen to put it. */
export interface Shot {
  x: number; y: number; z: number;
  /** Size of the subject that must stay in view. */
  w: number; h: number;
  /** Orbit angles, radians. */
  yaw: number; pitch: number;
  /** Part of the screen the subject sits in, 0..1 from the left / bottom. */
  x0: number; x1: number; y0: number; y1: number;
}

/**
 * Mutable stage state. The director tweens it, the frame loop reads it, and
 * React never re-renders because of it.
 */
export const world = {
  hero: null as JumboRig | null,
  cakey: null as JumboRig | null,
  family: [] as JumboRig[],

  shot: { x: 0, y: 1, z: 0, w: 3, h: 3, yaw: 0, pitch: 0.12, x0: 0, x1: 1, y0: 0, y1: 1 } as Shot,
  /** Jump to the shot instead of gliding. */
  snap: true,
  portrait: true,
  pointer: { x: 0, y: 0 },

  sky: { top: new THREE.Color('#ff9fb5'), horizon: new THREE.Color('#ffe3e8'), floor: new THREE.Color('#ffc2cf') },

  gift: { on: true, wiggle: 0, squash: 1, lidX: 0, lidY: 0, lidZ: 0, lidRX: 0, lidRZ: 0, bow: 0, glow: 0 },
  bouquet: { on: false, give: 0 },
  heroHat: false,
  tray: { on: false },
  cake: { on: false, flame: 1, slice: 0 },
  knife: { on: 0, aim: 0, x: 0, y: 0 },

  rain: 0,
  burst: null as null | ((x: number, y: number, z: number, power?: number) => void),
  smoke: 0,
};

export type World = typeof world;
