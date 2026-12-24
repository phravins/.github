import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { CAKE_H, cakePiece, candleGeometry, crumbTexture, cutFaceTexture, knifeGeometry, pedestalGeometry, SLICE, trayGeometry } from './props/cake';
import { merge, paint, patch, v3 } from './props/geo';
import { softDot } from './props/party';
import { Flames } from './Flames';
import { world } from './world';

const TAU = Math.PI * 2;
export const CAKE = { x: 0, y: 0.70, z: 0.22, scale: 0.6 };
const TABLE_Y = 0.5;

const CANDLES: { at: [number, number]; color: string }[] = [
  { at: [-0.34, -0.20], color: '#2f8fe6' }, { at: [0, -0.36], color: '#ffc21f' }, { at: [0.34, -0.20], color: '#e4283c' }];

export const candlesGeometry = () => merge(CANDLES.map(({ at, color }) => candleGeometry(color).translate(at[0], CAKE_H + 0.04, at[1])));
export const FLAME_POINTS = CANDLES.map(({ at }) => [at[0] + 0.012, CAKE_H + 0.04 + 0.455, at[1]] as [number, number, number]);

export function cakeMaterials() {
  const crumb = crumbTexture();
  return {
    icing: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.22, side: THREE.DoubleSide }),
    sponge: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, bumpMap: crumb, bumpScale: 2.2 }),
    sweets: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.24, clearcoat: 0.8, clearcoatRoughness: 0.12 }),
    silver: new THREE.MeshStandardMaterial({ color: '#e9ecf2', metalness: 1, roughness: 0.2, envMapIntensity: 1.35, side: THREE.DoubleSide }),
  };
}

function tablecloth() {
  const R = 1.12;
  const g = patch(140, 22, (u, v) => {
    const a = u * TAU;
    if (v < 0.4) { const r = (v / 0.4) * R; return v3(Math.sin(a) * r, TABLE_Y, Math.cos(a) * r); }
    const t = (v - 0.4) / 0.6;
    const fold = Math.sin(a * 13) * 0.055 + Math.sin(a * 7 + 1) * 0.035;
    const r = R + 0.03 * Math.sin(Math.min(1, t * 6) * Math.PI / 2) + (0.10 + fold) * t;
    return v3(Math.sin(a) * r, TABLE_Y - 0.03 * Math.min(1, t * 6) - t * 0.42, Math.cos(a) * r);
  }, true);
  return paint(g, (_, __, v) => {
    const t = (v - 0.4) / 0.6;
    return new THREE.Color(t > 0.80 ? '#ff8fb0' : t > 0.72 ? '#ffd9e4' : '#fff7f8');
  });
}

const qA = new THREE.Quaternion(), qB = new THREE.Quaternion(), basis = new THREE.Matrix4();
/** Blade laid along the radius at angle a, edge down. */
function bladeAt(a: number, out: THREE.Quaternion) {
  const d = v3(Math.sin(a), 0, Math.cos(a)), x = v3(0, -1, 0);
  return out.setFromRotationMatrix(basis.makeBasis(x, d, x.clone().cross(d)));
}

/** Scene 4: the big cake, ready to cut. */
export function CakeSet({ visible }: { visible: boolean }) {
  const slice = useRef<THREE.Group>(null), plate = useRef<THREE.Mesh>(null), knife = useRef<THREE.Group>(null), smoke = useRef<THREE.Group>(null);
  const m = useMemo(() => cakeMaterials(), []);
  const g = useMemo(() => {
    const candle = candlesGeometry();
    return {
      main: cakePiece(SLICE.to, SLICE.from + TAU), slice: cakePiece(SLICE.from, SLICE.to), candle, tray: trayGeometry(1.38), stand: pedestalGeometry(),
      plate: trayGeometry(0.60), cloth: tablecloth(), knife: knifeGeometry(),
    };
  }, []);
  const face = useMemo(() => new THREE.MeshStandardMaterial({ map: cutFaceTexture(), roughness: 0.9, side: THREE.DoubleSide }), []);
  const metal = useMemo(() => new THREE.MeshStandardMaterial({ color: '#f4f6fa', metalness: 1, roughness: 0.2, envMapIntensity: 2.1 }), []);
  const brass = useMemo(() => new THREE.MeshStandardMaterial({ color: '#f1c15b', metalness: 1, roughness: 0.25 }), []);
  const wood = useMemo(() => new THREE.MeshPhysicalMaterial({ color: '#7a3b22', roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.3 }), []);
  const puff = useMemo(() => new THREE.SpriteMaterial({ map: softDot('rgba(255,255,255,.75)'), color: '#f3eef6', transparent: true, depthWrite: false }), []);

  useFrame(({ clock }) => {
    if (!visible || !slice.current || !plate.current || !knife.current || !smoke.current) return;
    const t = clock.elapsedTime, c = world.cake, k = world.knife;
    // slice: slide out, lift, then turn to show off the layers
    const mid = (SLICE.from + SLICE.to) / 2, s = c.slice;
    const go = THREE.MathUtils.smoothstep(s, 0, 0.6), show = THREE.MathUtils.smoothstep(s, 0.45, 1);
    const cx = 0.60; // pivot near the middle of the wedge
    const r = go * 0.86;
    slice.current.position.set(Math.sin(mid) * (cx + r), 0.10 * Math.sin(go * Math.PI) + show * 0.05 + 0.02 * Math.sin(t * 2) * show, Math.cos(mid) * (cx + r));
    slice.current.rotation.set(show * 0.10, show * 1.02, 0);
    slice.current.children[0].position.set(-Math.sin(mid) * cx, 0, -Math.cos(mid) * cx);
    plate.current.visible = s > 0.02;
    plate.current.position.copy(slice.current.position).add(v3(0, -0.035, 0));
    plate.current.scale.setScalar(THREE.MathUtils.smoothstep(s, 0.0, 0.35));

    // knife: hover -> first cut -> second cut -> away
    const a = THREE.MathUtils.lerp(SLICE.to, SLICE.from, THREE.MathUtils.clamp(k.aim - 1, 0, 1));
    bladeAt(a, qA);
    qB.setFromEuler(new THREE.Euler(0.12, -0.75, -0.24 + Math.sin(t * 1.3) * 0.05));
    const lock = THREE.MathUtils.smoothstep(k.aim, 0, 1);
    knife.current.quaternion.slerpQuaternions(qB, qA, lock);
    const saw = Math.sin(t * 21) * 0.035 * k.x;
    knife.current.position.set(
      THREE.MathUtils.lerp(1.20, Math.sin(a) * (0.02 + saw), lock),
      THREE.MathUtils.lerp(1.28 + Math.sin(t * 1.9) * 0.06, THREE.MathUtils.lerp(CAKE_H + 0.62, 0.16, k.y), lock),
      THREE.MathUtils.lerp(0.75, Math.cos(a) * (0.02 + saw), lock));
    knife.current.scale.setScalar(Math.max(0.001, k.on));
    knife.current.visible = k.on > 0.01;

    smoke.current.visible = world.smoke > 0 && world.smoke < 1;
    puff.opacity = 0.55 * Math.sin(Math.min(1, world.smoke) * Math.PI);
    smoke.current.children.forEach((p, i) => {
      const w = Math.min(1, world.smoke * 1.25 + (i % 3) * 0.06), f = FLAME_POINTS[Math.floor(i / 3)];
      p.position.set(f[0] + Math.sin(w * 7 + i) * 0.07 * w, f[1] + w * (0.55 + 0.22 * (i % 3)), f[2]);
      p.scale.setScalar(0.07 + w * 0.26);
    });
  });

  return (
    <group visible={visible}>
      <mesh geometry={g.cloth} position={[CAKE.x, 0, CAKE.z]} castShadow receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.85} side={THREE.DoubleSide} />
      </mesh>
      <group position={[CAKE.x, CAKE.y, CAKE.z]} scale={CAKE.scale}>
        <mesh geometry={g.tray} material={m.silver} position-y={-0.004} castShadow receiveShadow />
        <mesh geometry={g.stand} material={m.silver} scale={[1, 0.46, 1]} castShadow />
        <mesh geometry={g.main.icing} material={m.icing} castShadow receiveShadow />
        <mesh geometry={g.main.sponge} material={m.sponge} receiveShadow />
        <mesh geometry={g.main.sweets} material={m.sweets} castShadow />
        <mesh geometry={g.main.faces!} material={face} />
        <mesh geometry={g.candle} material={m.sweets} castShadow />
        <Flames points={FLAME_POINTS} size={0.42} strength={() => world.cake.flame} />
        <group ref={smoke}>{Array.from({ length: 9 }, (_, i) => <sprite key={i} material={puff} />)}</group>
        <group ref={slice}>
          <group>
            <mesh geometry={g.slice.icing} material={m.icing} castShadow />
            <mesh geometry={g.slice.sponge} material={m.sponge} />
            <mesh geometry={g.slice.sweets} material={m.sweets} />
            <mesh geometry={g.slice.faces!} material={face} />
          </group>
        </group>
        <mesh ref={plate} geometry={g.plate} material={m.silver} />
        <group ref={knife}>
          <mesh geometry={g.knife.blade} material={metal} castShadow />
          <mesh geometry={g.knife.metal} material={brass} />
          <mesh geometry={g.knife.grip} material={wood} castShadow />
        </group>
      </group>
    </group>
  );
}
