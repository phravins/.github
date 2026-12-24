import { useEffect } from 'react';
import type { StageUi } from '@/three/director';
import { story, type SceneId } from '@/three/story';

const art = (name: string) => `${import.meta.env.BASE_URL}art/${name}.webp`;

/** The original artwork, for devices that can't draw 3D. Same story, same taps. */
export default function Fallback2D({ scene, ui, onReady }: { scene: SceneId; ui: StageUi; onReady: () => void }) {
  useEffect(onReady, [onReady]);
  useEffect(() => {
    const timers: number[] = [];
    const later = (fn: () => void, ms: number) => { timers.push(window.setTimeout(fn, ms)); };
    story.actions = {
      open: () => later(() => ui.next(2), 500),
      give: () => later(() => ui.next(3), 500),
      cut: () => later(() => ui.next(5), 1200),
    };
    if (scene === 2 || scene === 5) later(ui.speak, 900);
    if (scene === 3) later(() => ui.next(4), 4000);
    return () => { timers.forEach(clearTimeout); story.actions = {}; };
  }, [scene, ui]);
  return (
    <div className={`flat flat-${scene}`}>
      {scene === 1 && <span className="flat-emoji">🎁</span>}
      {(scene === 2 || scene === 5 || scene === 6) && <img src={art('elephant-bouquet')} alt="Jumbo holding a bouquet" />}
      {scene === 3 && <><img src={art('elephant-cake')} alt="Jumbo carrying a birthday cake" /><img src={art('elephant-group')} alt="The elephant family" /></>}
      {scene === 4 && <span className="flat-emoji">🎂</span>}
    </div>
  );
}
