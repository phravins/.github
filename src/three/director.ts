import { gsap } from 'gsap';
import { sfx } from '@/audio/sfx';
import { restingMood, type JumboMood, type JumboRig } from './jumbo/rig';
import { skyFor } from './Meadow';
import { TIER } from './PartySet';
import { quality } from './quality';
import { story, type SceneId } from './story';
import { world, type Shot } from './world';

export interface StageUi {
  /** Cross-fade to another scene. */
  next: (s: SceneId) => void;
  /** Jumbo has arrived and has something to say. */
  speak: () => void;
}

/** Walking left, but turned a little to the camera so his face still shows. */
const WALK = -1.12;

/** Framing for each scene, tall screens and wide ones. */
function shotFor(scene: SceneId, portrait: boolean): Shot {
  const full = { yaw: 0, pitch: 0.1, x0: 0, x1: 1, y0: 0, y1: 1 };
  switch (scene) {
    case 1: return portrait
      ? { ...full, x: 0, y: 1.12, z: 0, w: 2.95, h: 2.6, pitch: 0.24, y0: 0.10, y1: 0.76 }
      : { ...full, x: 0, y: 1.12, z: 0, w: 3.4, h: 2.75, pitch: 0.22, y0: 0.10, y1: 0.78 };
    case 2: return portrait
      ? { ...full, x: 0, y: 1.02, z: 0, w: 2.42, h: 2.3, y0: 0.08, y1: 0.62 }
      : { ...full, x: 0, y: 1.02, z: 0, w: 2.7, h: 2.35, x0: 0, x1: 0.74, y0: 0.05, y1: 0.92 };
    case 3: return portrait
      ? { ...full, x: 0, y: 1.42, z: -0.7, w: 3.0, h: 3.2, pitch: 0.13, y0: 0.06, y1: 0.80 }
      : { ...full, x: 0, y: 1.16, z: 0, w: 6.2, h: 3.15, pitch: 0.13, y0: 0.02, y1: 0.82 };
    case 4: return portrait
      ? { ...full, x: 0, y: 1.06, z: -0.1, w: 2.35, h: 2.5, pitch: 0.36, y0: 0.05, y1: 0.76 }
      : { ...full, x: 0, y: 1.10, z: -0.1, w: 3.2, h: 2.35, pitch: 0.32, y0: 0.0, y1: 0.73 };
    case 5: return portrait
      ? { ...full, x: 0, y: 1.08, z: 0, w: 2.3, h: 2.35, y0: 0.055, y1: 0.45 }
      : { ...full, x: 0, y: 1.08, z: 0, w: 2.4, h: 2.55, x0: 0.02, x1: 0.44, y0: 0.05, y1: 0.95 };
    case 6: return portrait
      ? { ...full, x: 0, y: 1.42, z: -0.7, w: 3.0, h: 3.2, pitch: 0.12, y0: 0.04, y1: 0.625 }
      : { ...full, x: 0, y: 1.16, z: 0, w: 6.2, h: 3.15, pitch: 0.12, y0: 0.01, y1: 0.65 };
  }
}

/** Mum at the back, two cousins on the step, the little ones in front. */
const PLACES = {
  tall: [[0, TIER.high, -1.75, 1.0, 0], [-0.92, TIER.low, -1.05, 0.66, 0.22], [0.92, TIER.low, -1.05, 0.68, -0.22], [-1.02, 0, 0.72, 0.42, 0.38], [1.02, 0, 0.72, 0.42, -0.38]],
  wide: [[0, TIER.high, -1.75, 1.12, 0], [-1.52, TIER.low, -0.95, 0.80, 0.24], [1.52, TIER.low, -0.95, 0.82, -0.24], [-2.55, 0, 0.15, 0.58, 0.42], [2.55, 0, 0.15, 0.58, -0.42]],
};

export function frameScene(scene: SceneId, portrait: boolean) {
  world.portrait = portrait;
  Object.assign(world.shot, shotFor(scene, portrait));
  world.family.forEach((f, i) => {
    const [x, y, z, s, turn] = PLACES[portrait ? 'tall' : 'wide'][i];
    Object.assign(f.mood, { x, y, z, scale: s, turn });
    f.ground = y;
    f.settle();
  });
}

const reset = (rig: JumboRig | null, to: Partial<JumboMood>) => {
  if (!rig) return;
  Object.assign(rig.mood, restingMood(), to);
  rig.ground = 0;
  rig.settle();
};

/** A proper cartoon hop: crouch, stretch, land, squash. */
function hop(m: JumboMood, height = 0.34, ground = 0) {
  if (quality.calm) height *= 0.4;
  return gsap.timeline()
    .to(m, { stretch: 0.86, duration: 0.14, ease: 'power2.out' })
    .to(m, { stretch: 1.12, duration: 0.10, ease: 'power2.in' })
    .to(m, { y: ground + height, duration: 0.24, ease: 'power2.out' }, '<')
    .to(m, { y: ground, duration: 0.22, ease: 'power2.in' })
    .to(m, { stretch: 0.88, duration: 0.08, ease: 'power2.out' })
    .to(m, { stretch: 1, duration: 0.5, ease: 'elastic.out(1.1, 0.42)' });
}

function footsteps(tl: gsap.core.Timeline, from: number, to: number, every = 0.24) {
  for (let t = from; t < to; t += every) tl.call(sfx.step, undefined, t);
}

/**
 * Plays a scene. Returns a clean-up that stops everything it started, so
 * scenes can be left at any moment.
 */
export function direct(scene: SceneId, ui: StageUi, whenReady: Promise<void>): () => void {
  let live = true;
  const { hero, cakey, family } = world;
  const all: gsap.core.Animation[] = [];
  const keep = <T extends gsap.core.Animation>(a: T) => { all.push(a); return a; };
  const wide = world.portrait ? 2.5 : 4.6;

  world.snap = true;
  story.actions = {};
  world.bouquet.on = false;
  world.bouquet.give = 0;
  world.heroHat = false;
  world.tray.on = false;
  world.smoke = 0;
  skyFor(scene).apply();
  if (scene !== 6) world.rain = 0;

  if (scene === 1) {
    const g = world.gift;
    Object.assign(g, { on: true, wiggle: 0, squash: 1, lidX: 0, lidY: 0, lidZ: 0, lidRX: 0, lidRZ: 0, bow: 0, glow: 0 });
    reset(hero, { scale: 0.0001 });
    const idle = keep(gsap.timeline({ repeat: -1, repeatDelay: 1.3, delay: 0.9 })
      .to(g, { wiggle: 1, squash: 0.95, duration: 0.12 })
      .to(g, { wiggle: 0.75, squash: 1.03, duration: 0.38 })
      .to(g, { wiggle: 0, squash: 1, duration: 0.42, ease: 'power2.out' }));
    let opened = false;
    story.actions.open = () => {
      if (opened) return;
      opened = true;
      idle.kill();
      sfx.rustle();
      // The box answers the tap at once, even if Jumbo is still downloading.
      const box = keep(gsap.timeline())
        .to(g, { wiggle: 1.15, squash: 0.97, duration: 0.2 })
        .to(g, { wiggle: 0, squash: 0.80, bow: 0.6, duration: 0.30, ease: 'power2.in' }, 0.3)
        .call(() => { sfx.pop(); sfx.whoosh(); sfx.chime(); world.burst?.(0, 1.7, 0, 1.3); }, undefined, 0.6)
        .to(g, { squash: 1.10, duration: 0.10 }, 0.6)
        .to(g, { squash: 1, duration: 0.8, ease: 'elastic.out(1, 0.35)' }, 0.7)
        .to(g, { glow: 1, duration: 0.22 }, 0.62)
        .to(g, { lidX: 1.75, lidZ: -1.5, lidRX: -3.6, lidRZ: -1.1, duration: 1.05, ease: 'none' }, 0.62)
        .to(g, { lidY: 1.9, duration: 0.45, ease: 'power2.out' }, 0.62)
        .to(g, { lidY: -1.12, duration: 0.60, ease: 'power2.in' }, 1.07);
      // He jumps out as the lid lifts, or as soon as he has arrived.
      void whenReady.then(() => {
        if (!live || !world.hero) return;
        const m = world.hero.mood, s = world.shot;
        reset(world.hero, { y: -0.55, scale: 0.74, cheer: 1, smile: 1, trunkUp: 0.7, turn: 0.1 });
        const late = box.time() > 1.2;
        keep(gsap.timeline({ delay: Math.max(0, 0.66 - box.time()) }))
          .call(() => { if (late) { sfx.pop(); world.burst?.(0, 1.7, 0, 1); } }, undefined, 0)
          .to(m, { y: 1.40, stretch: 1.2, duration: 0.36, ease: 'power2.out' }, 0)
          .to(m, { y: 0.96, stretch: 0.88, duration: 0.28, ease: 'power2.in' })
          .to(m, { stretch: 1, duration: 0.7, ease: 'elastic.out(1, 0.4)' })
          .to(m, { joy: 1, duration: 0.15 }, 0.49)
          .to(m, { joy: 0, duration: 0.2 }, 1.29)
          .call(sfx.toot, undefined, 0.59)
          .call(() => world.burst?.(0, 1.9, 0.2, 0.9), undefined, 0.89)
          .to(m, { cheer: 0, wave: 1, duration: 0.35 }, 1.39)
          .to(s, { w: s.w * 0.62, h: s.h * 0.62, y: 2.0, duration: 1.3, ease: 'power2.inOut' }, 1.54)
          .to(g, { glow: 1.7, duration: 0.8, ease: 'power2.in' }, 1.94)
          .call(() => ui.next(2), undefined, 2.49);
      });
    };
  }

  if (scene === 2 && hero) {
    const m = hero.mood;
    reset(hero, { x: wide, z: 0, turn: WALK, walk: 1, hold: 1, smile: 0.7, trunkSide: -0.35, trunkUp: 0.15 });
    world.bouquet.on = true;
    const tl = keep(gsap.timeline({ delay: 0.15 }))
      .to(m, { x: 0, duration: 2.0, ease: 'power1.out' }, 0)
      .to(m, { turn: 0.10, duration: 0.55, ease: 'power2.inOut' }, 1.55)
      .to(m, { walk: 0, duration: 0.4 }, 1.65)
      .add(hop(m, 0.30), 2.15)
      .call(sfx.boing, undefined, 2.3)
      .add(hop(m, 0.20), 2.95)
      .call(sfx.boing, undefined, 3.1)
      .to(m, { trunkSide: -0.85, trunkUp: 0.05, headTilt: 0.10, headNod: 0.03, smile: 1, duration: 0.7, ease: 'power2.inOut' }, 2.9)
      .to(m, { joy: 1, duration: 0.18 }, 3.0)
      .to(m, { joy: 0, duration: 0.2 }, 3.75)
      .call(ui.speak, undefined, 3.35);
    footsteps(tl, 0.05, 1.8);
    // now and then he leans in to smell the flowers
    keep(gsap.timeline({ repeat: -1, repeatDelay: 2.6, delay: 6 })
      .to(m, { headNod: 0.16, headTilt: 0.16, trunkSide: -1, duration: 0.6, ease: 'power2.inOut' })
      .to(m, { joy: 1, duration: 0.2 }, '<0.35')
      .to(m, { headNod: 0.03, headTilt: 0.10, trunkSide: -0.85, joy: 0, duration: 0.6, ease: 'power2.inOut' }, '+=0.7'));
    let busy = false;
    story.actions.poke = () => {
      if (busy) return;
      busy = true;
      sfx.toot();
      keep(hop(m, 0.30)).then(() => { busy = false; });
      keep(gsap.fromTo(m, { trunkUp: 0.05 }, { trunkUp: 0.55, duration: 0.25, yoyo: true, repeat: 1 }));
    };
    let gave = false;
    story.actions.give = () => {
      if (gave || !live) return;
      gave = true;
      story.actions.poke = undefined;
      for (const a of all) a.kill();
      const g = world.bouquet;
      const bye = keep(gsap.timeline())
        .to(m, { y: 0, stretch: 1, x: 0, walk: 0, joy: 0, headNod: 0, headTilt: 0, trunkSide: 0.4, trunkUp: 0.3, offer: 1, turn: 0, duration: 0.45, ease: 'power2.out' }, 0)
        .call(sfx.whoosh, undefined, 0.35)
        .to(g, { give: 1, duration: 0.95, ease: 'power1.inOut' }, 0.38)
        .to(m, { hold: 0, offer: 0, duration: 0.4 }, 0.6)
        .call(() => { sfx.chime(); world.burst?.(0, 1.3, 0.8, 0.7); }, undefined, 1.0)
        .to(m, { cheer: 1, joy: 1, trunkUp: 0.8, duration: 0.3 }, 1.0)
        .add(hop(m, 0.36), 1.05)
        .to(m, { cheer: 0, joy: 0, wave: 1, trunkUp: 0.2, duration: 0.3 }, 1.95)
        .to(m, { turn: WALK, walk: 1, duration: 0.45, ease: 'power2.inOut' }, 2.5)
        .to(m, { x: -wide - 0.4, duration: 1.45, ease: 'power1.in' }, 2.55)
        .to(m, { wave: 0, duration: 0.3 }, 2.8)
        .call(() => ui.next(3), undefined, 3.45);
      footsteps(bye, 2.75, 3.8);
    };
  }

  if (scene === 3 && cakey) {
    const m = cakey.mood;
    reset(cakey, { x: wide, z: 0.95, scale: world.portrait ? 0.74 : 0.86, turn: WALK, walk: 1, trunkUp: 0.72, smile: 0.9 });
    world.tray.on = true;
    family.forEach((f, i) => {
      Object.assign(f.mood, { walk: 0, joy: 0, smile: 0.7, dance: 0, trunkUp: [0.1, 0.25, 0.2, 0.85, 0.3][i], trunkSide: [0.55, 0.5, -0.5, 0.3, -0.45][i], lookX: 0.6, stretch: 1 });
      const base = f.ground;
      keep(gsap.timeline({ delay: 0.5 + i * 0.16, repeat: 1, repeatDelay: 1.5 }).add(hop(f.mood, 0.14, base)));
      keep(gsap.to(f.mood, { lookX: 0, duration: 1.6, delay: 1.0, ease: 'power1.inOut' }));
      keep(gsap.to(f.mood, { dance: 0.55, duration: 0.7, delay: 3.0 + i * 0.1 }));
      keep(gsap.timeline({ delay: 3.0 + i * 0.22, repeat: -1, repeatDelay: 1.7 }).to(f.mood, { joy: 1, duration: 0.18 }).to(f.mood, { joy: 0, duration: 0.2 }, '+=0.6'));
    });
    const tl = keep(gsap.timeline({ delay: 0.25 }))
      .to(m, { x: 0, duration: 2.1, ease: 'power1.out' }, 0)
      .to(m, { turn: 0.12, duration: 0.6, ease: 'power2.inOut' }, 1.6)
      .to(m, { walk: 0, duration: 0.4 }, 1.75)
      .to(m, { present: 1, trunkUp: 0.40, trunkSide: 0.42, headTilt: -0.07, smile: 1, duration: 0.6, ease: 'back.out(1.6)' }, 2.25)
      .call(() => { sfx.toot(); world.burst?.(world.portrait ? -0.9 : -2, 1.8, -0.2, 0.9); }, undefined, 2.6)
      .call(() => { sfx.chime(); world.burst?.(world.portrait ? 0.9 : 2, 1.8, -0.2, 0.9); }, undefined, 2.95)
      .to(m, { joy: 1, duration: 0.18 }, 3.0)
      .to(m, { joy: 0, duration: 0.2 }, 3.8)
      .call(() => ui.next(4), undefined, 6.0);
    footsteps(tl, 0.05, 1.9, 0.19);
  }

  if (scene === 4 && cakey) {
    const m = cakey.mood, c = world.cake, k = world.knife;
    reset(cakey, { y: 0.20, z: -1.28, scale: 0.92, smile: 1, trunkUp: 0.55, trunkSide: -0.7, lookY: -0.45, headNod: 0.05 });
    cakey.ground = 0.20; // on a little step behind the table
    Object.assign(c, { on: true, flame: 1, slice: 0 });
    Object.assign(k, { on: 0, aim: 0, x: 0, y: 0 });
    keep(gsap.to(k, { on: 1, duration: 0.6, delay: 0.5, ease: 'back.out(1.8)' }));
    keep(gsap.to(m, { dance: 0.35, duration: 0.6, delay: 0.4 }));
    keep(gsap.timeline({ repeat: -1, repeatDelay: 2.2, delay: 1.2 }).to(m, { joy: 1, duration: 0.18 }).to(m, { joy: 0, duration: 0.2 }, '+=0.7'));
    let cut = false;
    story.actions.cut = () => {
      if (cut || !live) return;
      cut = true;
      for (const a of all) a.kill();
      keep(gsap.timeline())
        .to(k, { on: 1, duration: 0.2 }, 0)
        .to(m, { dance: 0, joy: 0, trunkUp: 0.18, trunkSide: 0, headNod: -0.10, stretch: 1.05, duration: 0.32, ease: 'power2.out' }, 0)
        // he helps blow the candles out
        .call(() => { sfx.blow(); }, undefined, 0.34)
        .to(m, { headNod: 0.16, stretch: 0.96, duration: 0.22, ease: 'power2.in' }, 0.34)
        .to(c, { flame: 0, duration: 0.28, ease: 'power2.in' }, 0.46)
        .to(world, { smoke: 1, duration: 1.7, ease: 'none' }, 0.60)
        .to(m, { headNod: 0.05, stretch: 1, trunkUp: 0.55, trunkSide: -0.7, duration: 0.4 }, 0.72)
        .to(k, { aim: 1, duration: 0.55, ease: 'power2.inOut' }, 0.80)
        .to(k, { x: 1, duration: 0.1 }, 1.32)
        .to(k, { y: 1, duration: 0.42, ease: 'power2.in' }, 1.34)
        .call(sfx.slice, undefined, 1.42)
        .to(k, { y: 0, duration: 0.26, ease: 'power2.out' }, 1.80)
        .to(k, { aim: 2, duration: 0.30, ease: 'power2.inOut' }, 2.0)
        .to(k, { y: 1, duration: 0.38, ease: 'power2.in' }, 2.32)
        .call(sfx.slice, undefined, 2.40)
        .to(k, { y: 0, x: 0, duration: 0.28, ease: 'power2.out' }, 2.74)
        .to(k, { on: 0, duration: 0.3, ease: 'back.in(2)' }, 2.98)
        .to(c, { slice: 1, duration: 1.15, ease: 'power2.inOut' }, 2.86)
        .call(() => { sfx.cheer(); sfx.toot(); world.burst?.(-0.7, 1.5, 0.2, 1.1); world.burst?.(0.7, 1.5, 0.2, 1.1); }, undefined, 3.45)
        .to(m, { joy: 1, dance: 0.9, trunkUp: 0.9, headNod: 0, duration: 0.3 }, 3.45)
        .to(m, { joy: 0, duration: 0.25 }, 5.0)
        .call(() => ui.next(5), undefined, 6.3);
    };
  }

  if (scene === 5 && hero) {
    const m = hero.mood;
    reset(hero, { z: -3.4, scale: 1, walk: 1, hold: 1, smile: 1, trunkSide: -0.5, turn: 0 });
    world.bouquet.on = world.heroHat = true;
    const lean = world.portrait ? 0 : 0.16;
    const tl = keep(gsap.timeline({ delay: 0.1 }))
      .to(m, { z: 0, duration: 1.5, ease: 'power1.out' }, 0)
      .to(m, { walk: 0, turn: lean, duration: 0.35 }, 1.2)
      .add(hop(m, 0.26), 1.45)
      .call(sfx.boing, undefined, 1.6)
      .call(ui.speak, undefined, 1.35)
      .to(m, { trunkSide: -0.85, headTilt: 0.08, dance: 0.22, lookX: world.portrait ? 0 : 0.35, lookY: world.portrait ? 0.35 : 0.1, duration: 0.8 }, 2.0);
    footsteps(tl, 0.05, 1.3);
    keep(gsap.timeline({ repeat: -1, repeatDelay: 3, delay: 4 }).to(m, { joy: 1, duration: 0.2 }).to(m, { joy: 0, duration: 0.2 }, '+=0.9'));
    story.actions.poke = () => { sfx.toot(); };
  }

  if (scene === 6 && hero) {
    const m = hero.mood;
    reset(hero, { z: 0.95, scale: world.portrait ? 0.74 : 0.88, cheer: 1, dance: 1, smile: 1, trunkUp: 0.7 });
    world.heroHat = true;
    family.forEach((f, i) => {
      Object.assign(f.mood, { walk: 0, lookX: 0, smile: 1, dance: 0.9, joy: 0, stretch: 1, trunkUp: 0.75, trunkSide: [0.2, 0.4, -0.4, 0.2, -0.2][i] });
      keep(gsap.timeline({ delay: 0.4 + i * 0.3, repeat: -1, repeatDelay: 1.4 }).to(f.mood, { joy: 1, duration: 0.18 }).to(f.mood, { joy: 0, duration: 0.2 }, '+=0.8'));
    });
    keep(gsap.timeline({ repeat: -1, repeatDelay: 1.2, delay: 0.8 }).to(m, { joy: 1, duration: 0.18 }).to(m, { joy: 0, duration: 0.2 }, '+=1.0'));
    // a wave, both arms, a wave...
    keep(gsap.timeline({ repeat: -1, repeatDelay: 2.4, delay: 3 }).to(m, { cheer: 0, wave: 1, duration: 0.35 }).to(m, { cheer: 1, wave: 0, duration: 0.35 }, '+=2'));
    keep(gsap.to(world, { rain: 1, duration: 1.2 }));
    const x = world.portrait ? 1.1 : 2.7;
    const cannon = (s: number) => () => world.burst?.(s * x, 0.25, 0.7, 1.4);
    keep(gsap.timeline({ repeat: -1, repeatDelay: 2.6 }).call(cannon(-1), undefined, 0.15).call(cannon(1), undefined, 0.6));
    keep(gsap.delayedCall(0.2, () => { sfx.cheer(); sfx.toot(); }));
  }

  return () => {
    live = false;
    story.actions = {};
    for (const a of all) a.kill();
  };
}
