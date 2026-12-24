import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { muteSfx, unlockAudio } from './audio/sfx';
import Fallback2D from './components/Fallback2D';
import { webglAvailable } from './three/quality';
import { story, type SceneId } from './three/story';
import './App.css';

// The 3D engine loads behind the splash, so the page itself appears instantly.
const Stage = lazy(() => import('./three/Stage'));

const VEIL_MS = 340;

/** While developing, ?scene=4 jumps straight to a scene. */
const firstScene = ((import.meta.env.DEV && Number(new URLSearchParams(location.search).get('scene'))) || 1) as SceneId;

/** If 3D fails for any reason, the story still gets told in 2D. */
class StageBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) { console.error('3D stage failed, showing the 2D version', error); }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

/** Birthday piano, with a memory of whether the visitor wants sound. */
function useMusic() {
  const audio = useRef<HTMLAudioElement | null>(null);
  const wanted = useRef(true);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const a = new Audio(`${import.meta.env.BASE_URL}Piano.mpeg.mp3`);
    a.loop = true;
    a.volume = 0.5;
    a.preload = 'metadata';
    audio.current = a;
    const on = () => setPlaying(true), off = () => setPlaying(false);
    a.addEventListener('play', on);
    a.addEventListener('pause', off);
    // don't keep playing in someone's pocket
    let resume = false;
    const vis = () => {
      if (document.hidden) { resume = !a.paused; a.pause(); }
      else if (resume) a.play().catch(() => {});
    };
    document.addEventListener('visibilitychange', vis);
    return () => {
      a.pause();
      a.removeEventListener('play', on);
      a.removeEventListener('pause', off);
      document.removeEventListener('visibilitychange', vis);
    };
  }, []);

  const start = useCallback(() => {
    unlockAudio();
    if (wanted.current) audio.current?.play().catch(() => {});
  }, []);
  const toggle = useCallback(() => {
    const a = audio.current;
    if (!a) return;
    wanted.current = a.paused;
    muteSfx(!a.paused);
    if (a.paused) { unlockAudio(); a.play().catch(() => {}); } else a.pause();
  }, []);
  return { playing, start, toggle };
}

const Letters = ({ text }: { text: string }) => (
  <span aria-hidden>
    {text.split(' ').map((word, w) => (
      <span className="word" key={w}>
        {[...word].map((ch, i) => <span className="letter" key={i} style={{ animationDelay: `${w * 0.3 + i * 0.06}s` }}>{ch}</span>)}
      </span>
    ))}
  </span>
);

export default function App() {
  const [scene, setScene] = useState<SceneId>(firstScene);
  const [veil, setVeil] = useState(false);
  const [spoke, setSpoke] = useState<SceneId | 0>(0);
  const [touched, setTouched] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [can3D] = useState(webglAvailable);
  const music = useMusic();
  const timer = useRef(0);
  const current = useRef<SceneId>(firstScene);

  const next = useCallback((to: SceneId) => {
    setVeil(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      current.current = to;
      setScene(to);
      setSpoke(0);
      setTouched(false);
      setVeil(false);
    }, VEIL_MS);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const ui = useMemo(() => ({ next, speak: () => setSpoke(current.current) }), [next]);
  const firstFrame = useCallback(() => setLoaded(true), []);

  const open = () => { music.start(); setTouched(true); story.actions.open?.(); };
  const cut = () => { setTouched(true); story.actions.cut?.(); };

  const flat = <Fallback2D scene={scene} ui={ui} onReady={firstFrame} />;
  return (
    <main className="birthday" data-scene={scene}>
      {can3D ? (
        <StageBoundary fallback={flat}>
          <Suspense fallback={null}><Stage scene={scene} ui={ui} onFirstFrame={firstFrame} /></Suspense>
        </StageBoundary>
      ) : flat}

      {scene === 1 && (
        <>
          <button className="tap" onClick={open} aria-label="Open the gift" />
          <header className={`title ${touched ? 'leave' : ''}`}>
            <h1>🎁 Surprise 🎁</h1>
            <p className="hint">Tap the gift to open</p>
          </header>
          <p className="made-by">made by jumbo · v{__APP_VERSION__}</p>
        </>
      )}

      {scene === 2 && (
        <>
          <button className="tap" onClick={() => story.actions.poke?.()} aria-label="Say hello to Jumbo" />
          {spoke === 2 && (
            <button className={`bubble ${touched ? 'leave' : ''}`} onClick={() => { setTouched(true); story.actions.give?.(); }}>
              Get your bouquet from Jumbo 💐<i aria-hidden />
            </button>
          )}
        </>
      )}

      {scene === 3 && <header className="title late"><h1>Happy Birthday to You 🎉</h1></header>}

      {scene === 4 && (
        <>
          <button className="tap" onClick={cut} aria-label="Cut the cake" />
          <header className={`title ${touched ? 'leave' : ''}`}>
            <h1>🎂 Time to Cut the Cake! 🎂</h1>
            <p className="hint">Tap on the cake to cut slices</p>
          </header>
        </>
      )}

      {scene === 5 && (
        <>
          <button className="tap" onClick={() => spoke === 5 && next(6)} aria-label="Continue" />
          {spoke === 5 && (
            <article className="card">
              <p>Hi dear,</p>
              <p className="highlight">🎉 Happy Birthday Beaula Jenefa🎂</p>
              <p>May your day arrive wrapped in laughter, sprinkled with small miracles, and leave behind memories that glow longer than the candles on your cake.</p>
              <p>Here's to another year of bold ideas, quiet wins, and moments that make you pause and smile.</p>
              <p>Celebrate loudly or softly, just make it unmistakably yours. 🥳✨</p>
              <p className="signature">Your lovable,<br />Jumbo 🐘</p>
            </article>
          )}
          {spoke === 5 && <p className="continue">(Tap anywhere to continue)</p>}
        </>
      )}

      {scene === 6 && (
        <section className="finale">
          <h1 aria-label="Happy birthday!"><Letters text="🎊 HAPPY BIRTHDAY! 🎊" /></h1>
          <p>Wishing you the most wonderful day!</p>
          <button className="replay" onClick={() => next(1)}>🎁 Remember your beautiful day with jumbo 🐘</button>
        </section>
      )}

      <div className={`veil ${veil ? 'on' : ''}`} aria-hidden />
      <div className={`splash ${loaded ? 'gone' : ''}`} role="status">
        <span className="splash-gift" aria-hidden>🎁</span>
        <span>Wrapping your surprise…</span>
      </div>

      <button className="music" onClick={music.toggle} aria-label={music.playing ? 'Turn sound off' : 'Turn sound on'} aria-pressed={music.playing}>
        <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4Z" fill="currentColor" />
          {music.playing ? <><path d="M15.5 9a4.2 4.2 0 0 1 0 6" /><path d="M18.3 6.5a8 8 0 0 1 0 11" /></> : <><path d="m16 9.5 5 5" /><path d="m21 9.5-5 5" /></>}
        </svg>
      </button>
    </main>
  );
}
