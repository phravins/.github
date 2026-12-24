import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { rng } from './props/geo';
import { quality } from './quality';
import { world } from './world';

const COLORS = ['#ff4d6d', '#ffd23f', '#3ec6e0', '#7ddf64', '#ff8fc7', '#9d7bff', '#ff9a3c'].map((c) => new THREE.Color(c));

/** All the motion happens on the GPU: one draw call, nothing per-piece on the CPU. */
const VERT = /* glsl */ `
  attribute vec3 seed; attribute vec4 dir; attribute vec3 tint;
  uniform float time, age, amount, spread; uniform vec3 origin;
  varying vec3 vTint; varying float vLight; varying float vA;
  mat3 rotAxis(vec3 a, float r){ float s=sin(r), c=cos(r), o=1.-c;
    return mat3(o*a.x*a.x+c,o*a.x*a.y+a.z*s,o*a.x*a.z-a.y*s, o*a.x*a.y-a.z*s,o*a.y*a.y+c,o*a.y*a.z+a.x*s, o*a.x*a.z+a.y*s,o*a.y*a.z-a.x*s,o*a.z*a.z+c); }
  void main(){
    vec3 p; float t; vA = 1.;
    #ifdef RAIN
      float speed = .55 + seed.y * .55;
      float h = 5.4;
      t = time + seed.z * 40.;
      float fall = mod(seed.y * 97. * h + t * speed, h);
      p = vec3((seed.x - .5) * spread, 4.4 - fall, (seed.z - .5) * 3.4 + .3);
      p.x += sin(t * 1.3 + seed.z * 30.) * .16; p.z += cos(t * 1.1 + seed.x * 30.) * .12;
      vA = step(seed.x * .37 + seed.y * .63, amount) * smoothstep(-1., -.6, p.y);
    #else
      t = age;
      float drag = 1.9;
      float k = (1. - exp(-drag * t)) / drag;
      p = origin + dir.xyz * dir.w * k;
      p.y -= .95 * t * t * (.35 + .65 * (1. - exp(-t)));
      p.x += sin(t * 3. + seed.x * 20.) * .06 * t;
      p.y = max(p.y, .012 + seed.z * .01);
      vA = (1. - smoothstep(2.6, 3.4, t + seed.y * .7)) * step(.0001, age);
    #endif
    float still = step(p.y, .03);
    mat3 r = rotAxis(normalize(seed - .5 + vec3(.001)), (t * (3. + seed.x * 6.) + seed.y * 20.) * (1. - still));
    vec3 n = r * vec3(0., 0., 1.);
    if (still > .5) { r = mat3(1.,0.,0., 0.,0.,-1., 0.,1.,0.); n = vec3(0.,1.,0.); }
    p += r * (position * vec3(1., .62 + seed.z * .7, 1.)) * vA;
    vTint = tint; vLight = .62 + .55 * abs(dot(n, normalize(vec3(.4,.8,.5)))) + .55 * pow(abs(dot(n, normalize(vec3(.2,.5,.9)))), 14.);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
  }`;
const FRAG = /* glsl */ `
  varying vec3 vTint; varying float vLight; varying float vA;
  void main(){ if (vA < .02) discard; gl_FragColor = vec4(vTint * vLight, 1.);
  #include <colorspace_fragment>
  }`;

function make(count: number, seedN: number, rain: boolean) {
  const r = rng(seedN);
  const base = new THREE.PlaneGeometry(0.062, 0.062);
  const g = new THREE.InstancedBufferGeometry();
  g.index = base.index;
  g.setAttribute('position', base.attributes.position);
  const seed = new Float32Array(count * 3), dir = new Float32Array(count * 4), tint = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    seed.set([r(), r(), r()], i * 3);
    const a = r() * Math.PI * 2, e = 0.25 + r() * 1.25;
    dir.set([Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e), 2.2 + r() * 4.8], i * 4);
    const c = COLORS[i % COLORS.length];
    tint.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 3));
  g.setAttribute('dir', new THREE.InstancedBufferAttribute(dir, 4));
  g.setAttribute('tint', new THREE.InstancedBufferAttribute(tint, 3));
  g.instanceCount = count;
  const m = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, defines: rain ? { RAIN: 1 } : {},
    uniforms: { time: { value: 0 }, age: { value: 99 }, amount: { value: 0 }, spread: { value: 6 }, origin: { value: new THREE.Vector3() } },
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.visible = false;
  return { mesh, u: m.uniforms, power: 1 };
}

export function Confetti() {
  const { rain, bursts } = useMemo(() => ({
    rain: make(quality.rain, 21, true),
    bursts: [make(quality.burst, 5, false), make(quality.burst, 6, false), make(quality.burst, 7, false)],
  }), []);
  useEffect(() => {
    let next = 0;
    world.burst = (x, y, z, power = 1) => {
      const b = bursts[next++ % bursts.length];
      b.u.origin.value.set(x, y, z);
      b.u.age.value = 0;
      b.power = power;
    };
    return () => { world.burst = null; };
  }, [bursts]);
  useFrame(({ clock, viewport }, delta) => {
    rain.mesh.visible = world.rain > 0.01;
    rain.u.time.value = clock.elapsedTime;
    rain.u.amount.value = world.rain;
    rain.u.spread.value = viewport.aspect < 1 ? 3.6 : 8;
    for (const b of bursts) {
      b.u.age.value += Math.min(delta, 0.05) * (0.8 + 0.2 * b.power);
      b.mesh.visible = b.u.age.value < 4.2;
    }
  });
  return (
    <>
      <primitive object={rain.mesh} />
      {bursts.map((b, i) => <primitive key={i} object={b.mesh} />)}
    </>
  );
}
