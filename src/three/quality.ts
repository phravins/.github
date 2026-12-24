/** What this device can comfortably draw. Decided once, at start-up. */
const has = typeof window !== 'undefined';
const nav = has ? (navigator as Navigator & { deviceMemory?: number }) : undefined;
const phone = has && (matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 700);
const modest = phone && ((nav?.deviceMemory ?? 8) <= 3 || (nav?.hardwareConcurrency ?? 8) <= 4);

export const quality = {
  phone,
  maxDpr: modest ? 1.5 : 2,
  minDpr: phone ? 1 : 0.85,
  shadowMap: phone ? 1024 : 2048,
  grass: modest ? 1800 : phone ? 3400 : 7000,
  rain: modest ? 90 : phone ? 150 : 280,
  burst: modest ? 90 : phone ? 140 : 220,
  calm: has && matchMedia('(prefers-reduced-motion: reduce)').matches,
};

export function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    // phones only allow a few of these at a time, so hand it straight back
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}
