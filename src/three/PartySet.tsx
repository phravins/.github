import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { balloonGeometry, balloonStringGeometry, buntingGeometry } from './props/party';
import { merge, paint } from './props/geo';
import type { SceneId } from './story';

const BALLOONS = ['#ff4f79', '#ffc531', '#37b6e6', '#8f6bff', '#ff8a3d', '#4fcf8b', '#ff8fc4'];

/** Glossy balloons bobbing at the edges, out of the way of the faces. */
export function Balloons({ scene }: { scene: SceneId }) {
  const portrait = useThree((s) => s.size.width < s.size.height * 0.9);
  const n = 12;
  const { skin, string } = useMemo(() => {
    const skinMat = new THREE.MeshStandardMaterial({ roughness: 0.22, metalness: 0, envMapIntensity: 1.15 });
    skinMat.onBeforeCompile = (s) => {
      // light passes through the rubber: brighter, more saturated edges
      s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `
        float bf = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
        outgoingLight += diffuseColor.rgb * (0.10 + 0.55 * bf * bf);
        #include <opaque_fragment>`);
    };
    const skin = new THREE.InstancedMesh(balloonGeometry(), skinMat, n);
    const string = new THREE.InstancedMesh(balloonStringGeometry(), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.75 }), n);
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) skin.setColorAt(i, c.set(BALLOONS[i % BALLOONS.length]));
    skin.frustumCulled = string.frustumCulled = false;
    return { skin, string };
  }, []);
  const o = useMemo(() => new THREE.Object3D(), []);
  const show = scene === 3 || scene === 4 || scene === 5 || scene === 6;
  useFrame(({ clock }) => {
    if (!show) return;
    const t = clock.elapsedTime;
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? 1 : -1, k = Math.floor(i / 2);
      const h = (i * 0.618) % 1;
      const spread = portrait ? 1.16 + 0.42 * ((k * 0.618) % 1) : 2.5 + 0.55 * k;
      const rise = scene === 6 ? ((t * (0.16 + 0.07 * h) + h) % 1) * 5.6 - 1.2 : 1.15 + ((k * 5) % 6) * 0.47 + h * 0.2;
      o.position.set(side * (spread + Math.sin(t * 0.5 + i) * 0.06), rise + Math.sin(t * 0.9 + i * 1.7) * 0.07, -1.5 - ((k * 5) % 6) * 0.30);
      o.rotation.set(Math.sin(t * 0.7 + i) * 0.06, t * 0.12 + i, Math.sin(t * 0.8 + i * 2) * 0.09);
      o.scale.setScalar(0.56 + 0.14 * h);
      o.updateMatrix();
      skin.setMatrixAt(i, o.matrix);
      string.setMatrixAt(i, o.matrix);
    }
    skin.instanceMatrix.needsUpdate = string.instanceMatrix.needsUpdate = true;
  });
  return (
    <group visible={show}>
      <primitive object={skin} />
      <primitive object={string} />
    </group>
  );
}

export function Bunting({ visible }: { visible: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const geo = useMemo(() => merge([
    buntingGeometry(5.2, 0.42, 14, ['#ff5d7e', '#ffd047', '#45bfe4', '#8edb6f', '#b18cff']).translate(-2.45, 3.25, -2.3),
    buntingGeometry(5.2, 0.42, 14, ['#ffd047', '#45bfe4', '#8edb6f', '#b18cff', '#ff5d7e']).translate(2.45, 3.25, -2.3),
  ]), []);
  useFrame(({ clock }) => {
    if (ref.current?.visible) ref.current.rotation.x = Math.sin(clock.elapsedTime * 0.9) * 0.012;
  });
  return (
    <group ref={ref} visible={visible}>
      <mesh geometry={geo}><meshStandardMaterial vertexColors side={THREE.DoubleSide} roughness={0.75} /></mesh>
    </group>
  );
}

/** Two round steps for the family to stand on. */
export const TIER = { low: 0.34, high: 0.72, z: -1.55 };

export function Podium({ visible }: { visible: boolean }) {
  const geo = useMemo(() => {
    const tier = (r: number, h: number, y: number, c: string, trim: string) => {
      const e = 0.05;
      const pts = [[0, 0], [r, 0], [r, h - e], [r - e * 0.3, h - e * 0.3], [r - e, h], [0, h]].map(([a, b]) => new THREE.Vector2(a, b));
      const body = paint(new THREE.LatheGeometry(pts, 72).translate(0, y, 0), (p) => new THREE.Color(p.y > y + h - 0.02 ? '#fff6ee' : c));
      const ring = paint(new THREE.TorusGeometry(r + 0.004, 0.022, 8, 80).rotateX(Math.PI / 2).translate(0, y + h - 0.085, 0), trim);
      // icing-like scallops round the edge
      const beads: THREE.BufferGeometry[] = [];
      const n = Math.round(r * 22);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        beads.push(paint(new THREE.SphereGeometry(0.034, 9, 7).translate(Math.cos(a) * (r + 0.01), y + h * 0.42, Math.sin(a) * (r + 0.01)), i % 2 ? '#ffffff' : trim));
      }
      return [body, ring, ...beads];
    };
    return merge([...tier(2.35, TIER.low, 0, '#ff9fb6', '#ffd366'), ...tier(1.25, TIER.high - TIER.low, TIER.low, '#8fd3ea', '#ffd366')]);
  }, []);
  return (
    <mesh geometry={geo} visible={visible} position-z={TIER.z} receiveShadow>
      <meshStandardMaterial vertexColors roughness={0.55} />
    </mesh>
  );
}
