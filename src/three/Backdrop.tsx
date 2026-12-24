import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import type { SceneId } from './story';
import { world } from './world';
import { quality } from './quality';

/** Studio lighting baked into a tiny reflection map: soft boxes and a pastel room. */
export function StudioLight() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    const room = new THREE.Scene();
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(10, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        vertexShader: 'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
        fragmentShader: `varying vec3 p; void main(){
          vec3 c = mix(vec3(.62,.50,.52), vec3(.86,.88,1.), smoothstep(-.5,.7,p.y));
          c += vec3(.25,.16,.14) * smoothstep(.5,.0,abs(p.y));
          gl_FragColor = vec4(c, 1.); }`,
      }),
    );
    room.add(dome);
    const panel = (x: number, y: number, z: number, w: number, h: number, k: number, tint = '#ffffff') => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(k), side: THREE.DoubleSide }));
      m.position.set(x, y, z);
      m.lookAt(0, 0, 0);
      room.add(m);
    };
    panel(3.5, 6, 4, 4, 3, 9, '#fff1de');
    panel(-5, 3.5, 3, 2.4, 4, 5, '#ffe3ee');
    panel(4, 2, -5, 3, 4, 4, '#dfeaff');
    panel(0, 8, -2, 5, 2, 5);
    const pmrem = new THREE.PMREMGenerator(gl);
    const target = pmrem.fromScene(room, 0.03);
    scene.environment = target.texture;
    scene.environmentIntensity = 0.58;
    pmrem.dispose();
    return () => { target.dispose(); };
  }, [gl, scene]);

  const sun = useRef<THREE.DirectionalLight>(null);
  useEffect(() => {
    const l = sun.current;
    if (!l) return;
    Object.assign(l.shadow.camera, { left: -2.6, right: 2.6, top: 3.2, bottom: -1.6, near: 1, far: 16 });
    l.shadow.camera.updateProjectionMatrix();
    l.shadow.radius = 5;
    l.shadow.normalBias = 0.025;
  }, []);
  return (
    <>
      <hemisphereLight args={['#fff4f6', '#e7b7c4', 0.55]} />
      <directionalLight ref={sun} position={[3, 6, 5]} intensity={2.15} color="#fff0dd" castShadow shadow-mapSize={[quality.shadowMap, quality.shadowMap]} />
      <directionalLight position={[-4, 3, -4]} intensity={0.9} color="#cfdcff" />
    </>
  );
}

/** Gradient sky and a floor that melts into it. */
export function Backdrop() {
  const uniforms = useMemo(() => ({
    top: { value: world.sky.top }, horizon: { value: world.sky.horizon }, floor: { value: world.sky.floor }, time: { value: 0 },
  }), []);
  const [skyMat, floorMat] = useMemo(() => [
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms,
      vertexShader: 'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `uniform vec3 top, horizon; varying vec3 p;
        void main(){
          float h = p.y;
          vec3 c = mix(horizon, top, smoothstep(.0, .46, h));
          float sun = max(0., dot(normalize(p), normalize(vec3(.35,.30,-1.))));
          c = mix(c, vec3(1.,.985,.95), .55 * pow(sun, 7.));
          gl_FragColor = vec4(c, 1.);
          #include <colorspace_fragment>
        }`,
    }),
    new THREE.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false,
      vertexShader: 'varying vec3 p; void main(){ p = (modelMatrix * vec4(position,1.)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `uniform vec3 floor, horizon; varying vec3 p;
        void main(){
          float r = length(p.xz);
          vec3 c = mix(floor * 1.05, floor, smoothstep(0., 3.5, r));
          c = mix(c, horizon, smoothstep(3., 13., r));
          gl_FragColor = vec4(c, 1. - smoothstep(6., 15., r));
          #include <colorspace_fragment>
        }`,
    }),
  ], [uniforms]);
  return (
    <>
      <mesh material={skyMat} renderOrder={-10} frustumCulled={false}><sphereGeometry args={[45, 32, 20]} /></mesh>
      <mesh material={floorMat} rotation-x={-Math.PI / 2} position-y={-0.004} renderOrder={-9}><circleGeometry args={[16, 48]} /></mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={0.001} receiveShadow>
        <circleGeometry args={[7, 40]} />
        <shadowMaterial color="#5b2a4d" opacity={0.20} />
      </mesh>
    </>
  );
}

/** Frames the current shot on any screen shape. */
export function CameraRig() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const now = useRef({ x: 0, y: 1, z: 0, dist: 8, yaw: 0, pitch: 0.1, ox: 0, oy: 0 });
  useFrame(({ clock }, delta) => {
    const s = world.shot, n = now.current;
    const aspect = size.width / Math.max(1, size.height);
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    const visH = Math.max(s.h / (s.y1 - s.y0), s.w / (aspect * (s.x1 - s.x0)));
    const t = clock.elapsedTime, calm = quality.calm ? 0 : 1;
    const goal = {
      x: s.x, y: s.y, z: s.z,
      dist: visH / (2 * tan),
      yaw: s.yaw + calm * (Math.sin(t * 0.23) * 0.035 + world.pointer.x * 0.07),
      pitch: s.pitch + calm * (Math.sin(t * 0.31) * 0.012 - world.pointer.y * 0.025),
      ox: (0.5 - (s.x0 + s.x1) / 2) * visH * aspect,
      oy: (0.5 - (s.y0 + s.y1) / 2) * visH,
    };
    const k = world.snap ? 1 : 1 - Math.exp(-3.4 * Math.min(delta, 0.05));
    world.snap = false;
    for (const key of Object.keys(goal) as (keyof typeof goal)[]) n[key] += (goal[key] - n[key]) * k;

    const cp = Math.cos(n.pitch), sp = Math.sin(n.pitch), cy = Math.cos(n.yaw), sy = Math.sin(n.yaw);
    // slide camera and target together so the subject lands in its part of the screen
    const rx = cy, rz = -sy;
    const ux = -sy * sp, uy = cp, uz = -cy * sp;
    const tx = n.x + rx * n.ox + ux * n.oy, ty = n.y + uy * n.oy, tz = n.z + rz * n.ox + uz * n.oy;
    camera.position.set(tx + sy * cp * n.dist, ty + sp * n.dist, tz + cy * cp * n.dist);
    if (camera.position.y < 0.12) camera.position.y = 0.12;
    camera.lookAt(tx, ty, tz);
  });
  return null;
}

/**
 * Drops resolution a notch when frames run long, instead of letting the
 * animation stutter. Never climbs back up, so it can't oscillate.
 */
export function SmoothGuard({ scene }: { scene: SceneId }) {
  const setDpr = useThree((s) => s.setDpr);
  const stat = useRef({ n: 0, sum: 0, rest: 1.2, dpr: 0 });
  useEffect(() => { stat.current.rest = 1.2; stat.current.n = 0; stat.current.sum = 0; }, [scene]);
  useFrame((state, delta) => {
    const s = stat.current;
    s.dpr ||= state.gl.getPixelRatio();
    if (delta > 0.25) return;
    if (s.rest > 0) { s.rest -= delta; return; }
    s.n++; s.sum += delta;
    if (s.n < 40) return;
    const avg = s.sum / s.n;
    s.n = s.sum = 0;
    if (avg > 1 / 44 && s.dpr > quality.minDpr) {
      s.dpr = Math.max(quality.minDpr, s.dpr - (avg > 1 / 28 ? 0.5 : 0.25));
      s.rest = 0.8;
      setDpr(s.dpr);
    }
  });
  return null;
}
