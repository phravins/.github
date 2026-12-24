import { Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useThree } from '@react-three/fiber';
import { Backdrop, CameraRig, SmoothGuard, StudioLight } from './Backdrop';
import { CakeSet } from './CakeSet';
import { Cast, preloadCast } from './Cast';
import { Confetti } from './Confetti';
import { direct, frameScene, type StageUi } from './director';
import { GiftSet } from './GiftSet';
import { Clouds, Meadow } from './Meadow';
import { Balloons, Bunting, Podium } from './PartySet';
import { quality } from './quality';
import type { SceneId } from './story';
import { world } from './world';

preloadCast();

/** Hands the scene to the director whenever it (or the screen shape) changes. */
function Direction({ scene, ready, whenReady, ui }: { scene: SceneId; ready: boolean; whenReady: Promise<void>; ui: StageUi }) {
  const portrait = useThree((s) => s.size.width < s.size.height * 0.9);
  const shape = useRef(portrait);
  // layout effects, so the actors are in place before the new set is first drawn
  useLayoutEffect(() => {
    shape.current = portrait;
    frameScene(scene, portrait);
  }, [scene, portrait, ready]);
  useLayoutEffect(() => {
    if (scene !== 1 && !ready) return;
    frameScene(scene, shape.current);
    return direct(scene, ui, whenReady);
    // Scene 1 plays before the models arrive, so `ready` must not restart it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, scene === 1 || ready, ui, whenReady]);
  return null;
}

interface StageProps {
  scene: SceneId;
  ui: StageUi;
  onFirstFrame: () => void;
  /** Jumbo and his family have arrived. */
  onCast: () => void;
  /** The device gave up on 3D and did not recover. */
  onLost: () => void;
}

export default function Stage({ scene, ui, onFirstFrame, onCast, onLost }: StageProps) {
  const [ready, setReady] = useState(false);
  const [gate] = useState(() => {
    let open = () => {};
    const when = new Promise<void>((r) => { open = r; });
    return { when, open };
  });
  const [handleReady] = useState(() => () => { setReady(true); gate.open(); onCast(); });

  useEffect(() => {
    const move = (e: PointerEvent) => {
      world.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      world.pointer.y = 1 - (e.clientY / window.innerHeight) * 2;
    };
    const rest = (e: PointerEvent) => { if (e.pointerType !== 'mouse') world.pointer.x = world.pointer.y = 0; };
    window.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('pointerup', rest, { passive: true });
    window.addEventListener('pointercancel', rest, { passive: true });
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', rest);
      window.removeEventListener('pointercancel', rest);
    };
  }, []);

  return (
    <Canvas
      className="stage"
      aria-hidden
      shadows="percentage"
      dpr={[1, quality.maxDpr]}
      camera={{ fov: 30, near: 0.3, far: 70, position: [0, 1.5, 9] }}
      gl={{ antialias: true, alpha: false, powerPreference: 'high-performance', stencil: false }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.NeutralToneMapping;
        gl.toneMappingExposure = 1.02;
        const el = gl.domElement;
        let gone = 0;
        el.addEventListener('webglcontextlost', () => { gone = window.setTimeout(() => { if (el.isConnected) onLost(); }, 3000); });
        el.addEventListener('webglcontextrestored', () => window.clearTimeout(gone));
        requestAnimationFrame(() => requestAnimationFrame(onFirstFrame));
      }}
    >
      <StudioLight />
      <Backdrop />
      <CameraRig />
      <SmoothGuard scene={scene} />
      <GiftSet visible={scene === 1} />
      <Meadow visible={scene === 2} />
      <Clouds visible={scene === 2 || scene === 5} />
      <Podium visible={scene === 3 || scene === 6} />
      <Bunting visible={scene === 3 || scene === 6} />
      <Balloons scene={scene} />
      <CakeSet visible={scene === 4} />
      <Confetti />
      <Suspense fallback={null}>
        <Cast scene={scene} onReady={handleReady} />
      </Suspense>
      <Direction scene={scene} ready={ready} whenReady={gate.when} ui={ui} />
    </Canvas>
  );
}
