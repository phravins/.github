import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { BOX, bowGeometry, boxGeometry, boxInsideGeometry, boxRibbonGeometry, lidGeometry, lidRibbonGeometry, paperTexture, satinTexture } from './props/gift';
import { softDot } from './props/party';
import { quality } from './quality';
import { world } from './world';

/** The present: star-print paper, satin ribbon, and something wriggling inside. */
export function GiftSet({ visible }: { visible: boolean }) {
  const root = useRef<THREE.Group>(null), lid = useRef<THREE.Group>(null), bow = useRef<THREE.Mesh>(null), glow = useRef<THREE.Group>(null);
  const g = useMemo(() => ({
    box: boxGeometry(), inside: boxInsideGeometry(), lid: lidGeometry(), boxRibbon: boxRibbonGeometry(), lidRibbon: lidRibbonGeometry(), bow: bowGeometry(),
  }), []);
  const m = useMemo(() => {
    const satin = satinTexture();
    return {
      paper: new THREE.MeshPhysicalMaterial({ map: paperTexture('#1f7fe8', '#8cc4ff'), roughness: 0.34, clearcoat: 0.55, clearcoatRoughness: 0.25 }),
      lid: new THREE.MeshPhysicalMaterial({ map: paperTexture('#2f62dc', '#8cc4ff'), roughness: 0.32, clearcoat: 0.55, clearcoatRoughness: 0.25 }),
      satin: new THREE.MeshPhysicalMaterial({ color: '#e0162f', roughness: 0.38, roughnessMap: satin, bumpMap: satin, bumpScale: 0.35, sheen: 1, sheenColor: '#ff8f9c', sheenRoughness: 0.35, side: THREE.DoubleSide }),
      inside: new THREE.MeshBasicMaterial({ color: '#47150f' }),
    };
  }, []);
  const rays = useMemo(() => new THREE.ShaderMaterial({
    // only the far side of the cone, so the light stays behind Jumbo
    transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
    uniforms: { k: { value: 0 }, time: { value: 0 } },
    vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `varying vec2 u; uniform float k, time;
      void main(){ float s = .55 + .45 * sin(u.x * 44. + time * 1.4) * sin(u.x * 18. - time * .9);
      float a = pow(1. - u.y, 1.7) * s * k; gl_FragColor = vec4(vec3(1., .84, .50) * a, a); }`,
  }), []);
  const halo = useMemo(() => new THREE.SpriteMaterial({ map: softDot('rgba(255,226,150,1)', 'rgba(255,200,120,0)'), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }), []);
  const sparkle = useMemo(() => {
    const n = quality.phone ? 16 : 26;
    const mesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.036, 0), new THREE.MeshStandardMaterial({ color: '#ffd45e', metalness: 1, roughness: 0.18, emissive: '#ffb52e', emissiveIntensity: 0.5 }), n);
    mesh.frustumCulled = false;
    return { mesh, n };
  }, []);
  const o = useMemo(() => new THREE.Object3D(), []);

  useFrame(({ clock }) => {
    if (!visible || !root.current || !lid.current || !bow.current || !glow.current) return;
    const s = world.gift, t = clock.elapsedTime;
    const wide = 1 / Math.sqrt(s.squash);
    root.current.scale.set(wide, s.squash, wide);
    root.current.rotation.set(0, Math.sin(t * 0.5) * 0.10 + 0.42, Math.sin(t * 34) * 0.035 * s.wiggle);
    root.current.position.set(Math.sin(t * 41) * 0.018 * s.wiggle, Math.abs(Math.sin(t * 17)) * 0.05 * s.wiggle, 0);
    lid.current.position.set(s.lidX, BOX.h - 0.03 + s.lidY + Math.abs(Math.sin(t * 17)) * 0.07 * s.wiggle, s.lidZ);
    lid.current.rotation.set(s.lidRX, 0, s.lidRZ + Math.sin(t * 29) * 0.035 * s.wiggle);
    const b = 1 + Math.sin(t * 2.1) * 0.015 + s.wiggle * 0.06 * Math.sin(t * 25);
    bow.current.scale.set(b * (1 + s.bow * 0.5), b * (1 - s.bow * 0.55), b * (1 + s.bow * 0.5));
    glow.current.visible = s.glow > 0.01;
    rays.uniforms.k.value = s.glow;
    rays.uniforms.time.value = t;
    halo.opacity = s.glow * 0.75;
    for (let i = 0; i < sparkle.n; i++) {
      const a = (i / sparkle.n) * Math.PI * 2 + t * 0.22, r = 1.55 + 0.32 * Math.sin(i * 2.7);
      const boost = 1 + s.glow * 0.9;
      o.position.set(Math.cos(a) * r * boost, 1.05 + Math.sin(i * 1.9 + t * 0.8) * 0.85 + s.glow * 0.4, Math.sin(a) * r * 0.75 * boost);
      o.rotation.set(t * 1.2 + i, t + i * 2, 0);
      o.scale.setScalar(0.55 + 0.45 * Math.sin(t * 2.6 + i * 1.7));
      o.updateMatrix();
      sparkle.mesh.setMatrixAt(i, o.matrix);
    }
    sparkle.mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <group visible={visible}>
      <group ref={root}>
        <mesh geometry={g.box} material={m.paper} castShadow receiveShadow />
        <mesh geometry={g.inside} material={m.inside} />
        <mesh geometry={g.boxRibbon} material={m.satin} receiveShadow />
        <group ref={lid}>
          <mesh geometry={g.lid} material={m.lid} castShadow receiveShadow />
          <mesh geometry={g.lidRibbon} material={m.satin} receiveShadow />
          <mesh ref={bow} geometry={g.bow} material={m.satin} position-y={BOX.lid + 0.02} castShadow receiveShadow />
        </group>
        <group ref={glow}>
          <mesh material={rays} position-y={BOX.h + 1.1}><cylinderGeometry args={[1.75, 0.72, 2.2, 48, 1, true]} /></mesh>
          <sprite material={halo} position={[0.42, BOX.h + 0.45, -0.95]} scale={3.8} />
        </group>
      </group>
      <primitive object={sparkle.mesh} />
    </group>
  );
}
