import { useMemo } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';

/** Living candle flames: one billboard each, shaped and flickered in the shader. */
export function Flames({ points, size, strength }: { points: [number, number, number][]; size: number; strength: () => number }) {
  const { mesh, u } = useMemo(() => {
    const base = new THREE.PlaneGeometry(1, 1);
    base.translate(0, 0.36, 0);
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute('position', base.attributes.position);
    g.setAttribute('uv', base.attributes.uv);
    g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(points.flat()), 3));
    g.instanceCount = points.length;
    const u = { time: { value: 0 }, k: { value: 1 }, size: { value: size } };
    const m = new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, premultipliedAlpha: true,
      // solid flame, glowing halo: colour is premultiplied so one pass does both
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec3 at; uniform float size, k; varying vec2 vUv; varying float id;
        void main(){ vUv = uv; id = at.x * 13. + at.z * 7.;
          vec4 c = modelViewMatrix * vec4(at, 1.);
          float s = length(modelMatrix[1].xyz) * size * (.25 + .75 * k);
          c.xy += position.xy * vec2(s, s); gl_Position = projectionMatrix * c; }`,
      fragmentShader: `uniform float time, k; varying vec2 vUv; varying float id;
        void main(){
          vec2 p = vUv - vec2(.5, .16);
          float t = time * 7. + id * 9.;
          p.x += (sin(t) * .028 + sin(t * 1.7) * .018) * smoothstep(0., .7, p.y) * 1.6;
          float h = .50 + .045 * sin(t * 1.3);
          float y = p.y / h;
          float w = .105 * sqrt(max(0., 1. - y)) * (1. + .9 * (1. - y)) * smoothstep(-.12, .10, p.y);
          w = max(w, .0008);
          float body = smoothstep(w, w * .45, abs(p.x)) * step(p.y, h) * smoothstep(-.10, -.04, p.y);
          float core = smoothstep(w * .70, 0., abs(p.x)) * smoothstep(.72, .05, y);
          vec3 c = mix(vec3(1., .30, .02), vec3(1., .66, .08), core);
          c = mix(c, vec3(1., .97, .82), core * core);
          c += vec3(.10, .22, .9) * smoothstep(.09, -.02, p.y) * body * .7;
          float glow = exp(-dot(p - vec2(0., .14), p - vec2(0., .14)) * 24.) * .30;
          gl_FragColor = vec4(c * k, 1.);
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * body + vec3(1., .70, .34) * glow * k * (1. - body), body * k);
        }`,
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = 5;
    return { mesh, u };
  }, [points, size]);
  useFrame(({ clock }) => {
    u.time.value = clock.elapsedTime;
    u.k.value = strength();
    mesh.visible = u.k.value > 0.01;
  });
  return <primitive object={mesh} />;
}
