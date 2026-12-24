import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { merge, paint, patch, place, rng, v3 } from './props/geo';
import { petalGeometry } from './props/flowers';
import { quality } from './quality';
import { world } from './world';

function grassField() {
  const r = rng(42);
  const blade = patch(2, 4, (u, v) => {
    const w = (u * 2 - 1) * 0.0125 * (1 - v * v * 0.94);
    return v3(w, v, 0.16 * v * v + Math.abs(u - 0.5) * 0.012);
  });
  paint(blade, (_, __, v) => new THREE.Color('#5fae58').lerp(new THREE.Color('#c9ee86'), v * 0.95));
  // light the blades like the ground they grow from: soft, no flicker
  const n = blade.attributes.normal;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 0.94, 0.34);
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const time = { value: 0 };
  mat.onBeforeCompile = (s) => {
    s.uniforms.time = time;
    s.vertexShader = 'uniform float time;\n' + s.vertexShader.replace('#include <begin_vertex>', `
      vec3 transformed = position;
      vec3 root = vec3(instanceMatrix[3]);
      float gust = sin(time * 1.5 + root.x * 1.6 + root.z * 1.1) * .5 + sin(time * 2.7 + root.x * 4.) * .22;
      transformed.x += gust * .24 * position.y * position.y;`);
    // both sides of a blade catch the same light
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
  };
  const N = quality.grass;
  const mesh = new THREE.InstancedMesh(blade, mat, N);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
  for (let i = 0; i < N; i++) {
    const a = r() * Math.PI * 2, rad = 0.10 + Math.pow(r(), 0.60) * 3.7;
    const tuft = r() * 0.05;
    q.setFromEuler(e.set((r() - 0.5) * 0.5, r() * 6.28, (r() - 0.5) * 0.5));
    const near = Math.min(1, rad / 0.75);
    const h = (0.070 + r() * 0.105) * (0.45 + 0.55 * near) * (1 - 0.35 * (rad / 4.2));
    m.compose(v3(Math.cos(a) * rad + tuft, 0, Math.sin(a) * rad + tuft), q, v3(1.15 + r() * 0.6, h, h * 1.4));
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, c.setHSL(0.27 + r() * 0.06, 0.25 + r() * 0.3, 0.72 + r() * 0.24));
  }
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  return { mesh, time };
}

/** Little daisies dotted through the grass. */
function wildflowers() {
  const r = rng(8);
  const parts: THREE.BufferGeometry[] = [];
  const cols = ['#ffffff', '#ffd1e0', '#fff0a8', '#e3d0ff'];
  for (let i = 0; i < 46; i++) {
    const a = r() * Math.PI * 2, rad = 0.85 + Math.pow(r(), 0.7) * 3.0;
    const x = Math.cos(a) * rad, z = Math.sin(a) * rad, h = 0.10 + r() * 0.07, s = 0.026 + r() * 0.014;
    for (let k = 0; k < 6; k++) {
      const p = new THREE.SphereGeometry(1, 7, 5);
      const b = (k / 6) * Math.PI * 2;
      place(p, [x + Math.cos(b) * s * 1.05, h + Math.sin(b * 1) * s * 0.18, z + Math.sin(b) * s * 1.05], [0, -b, 0.2], [s * 0.86, s * 0.26, s * 0.5]);
      parts.push(paint(p, cols[i % cols.length]));
    }
    parts.push(paint(place(new THREE.SphereGeometry(s * 0.52, 8, 6), [x, h + s * 0.16, z]), '#ffbe2e'));
    parts.push(paint(place(new THREE.CylinderGeometry(0.004, 0.005, h, 4), [x, h / 2, z]), '#5aa348'));
  }
  return merge(parts);
}

function cloudGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  for (const [x, y, z, s] of [[0, 0, 0, 0.62], [0.62, -0.08, 0.05, 0.48], [-0.60, -0.10, 0.08, 0.50], [0.26, 0.34, -0.04, 0.46], [-0.28, 0.26, 0.02, 0.42], [1.08, -0.20, 0, 0.32], [-1.04, -0.22, 0, 0.32]]) {
    parts.push(place(new THREE.IcosahedronGeometry(1, 4), [x, y, z], [0, x, 0], [s, s * 0.86, s * 0.8]));
  }
  return merge(parts.map((g) => paint(g, (p) => new THREE.Color('#e7dff2').lerp(new THREE.Color('#ffffff'), THREE.MathUtils.smoothstep(p.y, -0.45, 0.2)))));
}

/** Soft clouds, shared by the meadow and the birthday message. */
export function Clouds({ visible }: { visible: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const [geo, mat] = useMemo(() => [cloudGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, emissive: '#ffffff', emissiveIntensity: 0.24 })], []);
  useFrame(({ clock }) => {
    if (!ref.current?.visible) return;
    ref.current.children.forEach((c, i) => {
      const t = clock.elapsedTime * (0.06 + i * 0.012) + i * 3.1;
      c.position.x = ((t + 9) % 18) - 9;
      c.position.y = 3.1 + (i % 3) * 0.95 + Math.sin(clock.elapsedTime * 0.4 + i) * 0.06;
    });
  });
  return (
    <group ref={ref} visible={visible}>
      {[0.85, 0.6, 1.0, 0.7, 0.55].map((s, i) => <mesh key={i} geometry={geo} material={mat} scale={s} position-z={-5.5 - i * 0.9} />)}
    </group>
  );
}

const WINGS = ['#ff8a4c', '#8f7bff', '#ff6fa5', '#36b9d6'];

function Butterflies() {
  const refs = useRef<(THREE.Group | null)[]>([]);
  const [wing, body, mats] = useMemo(() => {
    const g = patch(8, 8, (u, v) => {
      const a = (v - 0.42) * 2.7;
      const r = u * (0.62 + 0.38 * Math.cos((v - 0.30) * 7.5));
      return v3(Math.cos(a) * r, 0, Math.sin(a) * r * 1.15);
    });
    paint(g, (_, u) => new THREE.Color(u > 0.84 ? '#2b1c33' : u > 0.55 ? '#ffffff' : '#ffe9b8'));
    const b = new THREE.CapsuleGeometry(0.055, 0.62, 3, 8).rotateX(Math.PI / 2);
    return [g, b, WINGS.map((c) => new THREE.MeshStandardMaterial({ color: c, vertexColors: true, side: THREE.DoubleSide, roughness: 0.6 }))] as const;
  }, []);
  const dark = useMemo(() => new THREE.MeshStandardMaterial({ color: '#2b1c33', roughness: 0.8 }), []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    refs.current.forEach((g, i) => {
      if (!g) return;
      const k = t * (0.32 + i * 0.05) + i * 2.1;
      const x = Math.sin(k) * (1.05 + 0.18 * i), z = Math.cos(k * 1.3) * 0.75 + 0.35, y = 1.15 + Math.sin(k * 2.3 + i) * 0.42 + i * 0.14;
      g.rotation.y = Math.atan2(x - g.position.x, z - g.position.z);
      g.position.set(x, y, z);
      const f = Math.sin(t * 13 + i * 2) * 0.95 + 0.25;
      g.children[0].rotation.z = f;
      g.children[1].rotation.z = -f;
    });
  });
  return (
    <>
      {WINGS.map((_, i) => (
        <group key={i} ref={(g) => { refs.current[i] = g; }} scale={0.082}>
          <mesh geometry={wing} material={mats[i]} />
          <mesh geometry={wing} material={mats[i]} scale-x={-1} />
          <mesh geometry={body} material={dark} />
        </group>
      ))}
    </>
  );
}

/** Petals carried on the breeze. */
function DriftingPetals() {
  const n = quality.phone ? 22 : 40;
  const mesh = useMemo(() => {
    const g = petalGeometry().scale(0.075, 0.075, 0.075);
    const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: '#ffffff', side: THREE.DoubleSide, roughness: 0.6 }), n);
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) m.setColorAt(i, c.set(['#ff9db5', '#ffc4d2', '#f7809f', '#ffe0e6'][i % 4]));
    m.frustumCulled = false;
    return m;
  }, [n]);
  const o = useMemo(() => new THREE.Object3D(), []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    for (let i = 0; i < n; i++) {
      const s = (i * 0.618) % 1, q = (i * 0.377) % 1;
      const life = (t * (0.07 + 0.05 * q) + s) % 1;
      o.position.set(3.2 - life * 6.4 + Math.sin(t + i) * 0.12, 0.25 + q * 2.4 + Math.sin(life * 9 + i) * 0.22 - life * 0.4, -1.8 + s * 3.2);
      o.rotation.set(t * (0.8 + q) + i, t * 0.6 + i, t * (0.5 + s));
      o.scale.setScalar(Math.min(1, Math.sin(life * Math.PI) * 4) * (0.7 + 0.5 * q));
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });
  return <primitive object={mesh} />;
}

export function Meadow({ visible }: { visible: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const grass = useMemo(() => grassField(), []);
  const flowers = useMemo(() => wildflowers(), []);
  useFrame(({ clock }) => { if (ref.current?.visible) grass.time.value = clock.elapsedTime; });
  return (
    <group ref={ref} visible={visible}>
      <primitive object={grass.mesh} />
      <mesh geometry={flowers}><meshStandardMaterial vertexColors roughness={0.7} /></mesh>
      {([[-5.5, -9, 6.5, 2.4, '#bfe6b4'], [5.8, -11, 8, 3.1, '#cdeccb'], [0.5, -15, 11, 3.0, '#dcefe0']] as const).map(([x, z, w, h, c], i) => (
        <mesh key={i} position={[x, -0.4, z]} scale={[w, h, w * 0.6]}>
          <sphereGeometry args={[1, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshLambertMaterial color={c} emissive={c} emissiveIntensity={0.28} />
        </mesh>
      ))}
      {visible && <Butterflies />}
      {visible && <DriftingPetals />}
    </group>
  );
}

/** Sky colours per scene; close to version 1's gradients. */
export const SKIES: Record<number, [string, string, string]> = {
  1: ['#ff8fac', '#ffe6ea', '#ffc0cd'],
  2: ['#6fd3e2', '#fdeaf0', '#93cf7f'],
  3: ['#ffb37d', '#fff1de', '#ffcfae'],
  4: ['#ff86ab', '#ffe4ec', '#fbbccd'],
  5: ['#76abf5', '#e6f5ff', '#bcdcf6'],
  6: ['#ff7c98', '#ffe9dc', '#ffbccb'],
};

/** Point the live sky colours at a scene. */
export function skyFor(scene: number) {
  const [top, horizon, floor] = SKIES[scene].map((c) => new THREE.Color(c));
  return { top, horizon, floor, apply: () => { world.sky.top.copy(top); world.sky.horizon.copy(horizon); world.sky.floor.copy(floor); } };
}
