import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { JumboRig } from './jumbo/rig';
import { jumboSkin } from './jumbo/skin';
import type { EyeColor } from './jumbo/eyes';
import { bouquetGeometry, hairFlowerGeometry } from './props/flowers';
import { hatConeGeometry, hatFluffGeometry, hatTexture, softDot } from './props/party';
import { cakePiece, trayGeometry } from './props/cake';
import { merge, paint } from './props/geo';
import { candlesGeometry, FLAME_POINTS } from './CakeSet';
import { Flames } from './Flames';
import type { SceneId } from './story';
import { world } from './world';

const BASE = import.meta.env.BASE_URL;
const FILES = ['stand', 'four', 'four-lite'].map((n) => `${BASE}models/jumbo-${n}.glb`);
const withMeshopt = (l: GLTFLoader) => { l.setMeshoptDecoder(MeshoptDecoder); };
/** Start fetching right away, while the gift is on screen. */
export const preloadCast = () => useLoader.preload(GLTFLoader, FILES, withMeshopt);

const FAMILY_SEEDS = [31, 47, 59, 73, 97];

export function Cast({ scene, onReady }: { scene: SceneId; onReady: () => void }) {
  const [stand, four, lite] = useLoader(GLTFLoader, FILES, withMeshopt);
  const { gl, scene: stage, camera } = useThree();

  const cast = useMemo(() => {
    const skins = new Map<string, THREE.Material>();
    const details = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 });
    const dress = (src: THREE.Object3D, skinFrom: THREE.Object3D, key: string, eyes: EyeColor, seed: number, shadow: boolean) => {
      const model = clone(src);
      if (!skins.has(key)) {
        skinFrom.traverse((o) => {
          const mat = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
          if (mat?.map) {
            mat.map.anisotropy = 4;
            skins.set(key, jumboSkin(mat.map, mat.normalMap, mat.normalScale));
          }
        });
      }
      model.traverse((o) => {
        const mesh = o as THREE.SkinnedMesh;
        if (!mesh.isSkinnedMesh) return;
        mesh.frustumCulled = false;
        mesh.castShadow = shadow;
        mesh.receiveShadow = shadow;
        mesh.material = mesh.geometry.attributes.color ? details : skins.get(key)!;
      });
      return new JumboRig(model, eyes, seed);
    };

    const cone = hatConeGeometry(), fluff = hatFluffGeometry();
    const paper = new THREE.MeshPhysicalMaterial({ map: hatTexture(), roughness: 0.38, clearcoat: 0.5, side: THREE.DoubleSide });
    const wool = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
    const hat = (rig: JumboRig) => {
      const h = new THREE.Group();
      const a = new THREE.Mesh(cone, paper), b = new THREE.Mesh(fluff, wool);
      a.castShadow = true;
      h.add(a, b);
      h.position.set(-0.17, -0.055, -0.08);
      h.rotation.set(-0.14, 0, 0.36);
      rig.socket('hat').add(h);
      return h;
    };

    const hero = dress(stand.scene, stand.scene, 'stand', 'brown', 3, true);
    const cakey = dress(four.scene, four.scene, 'four', 'blue', 17, true);
    const family = FAMILY_SEEDS.map((s) => dress(lite.scene, four.scene, 'four', 'blue', s, false));
    hero.mood.scale = 0; // off stage until the director calls him
    const heroHat = hat(hero);
    hat(cakey);
    const flower = new THREE.Mesh(hairFlowerGeometry(), wool);
    flower.scale.setScalar(0.17);
    flower.position.set(0.30, -0.10, 0.17);
    flower.rotation.set(0.95, 0, -0.62);
    family[4].socket('hat').add(flower);

    const bouquet = new THREE.Mesh(bouquetGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }));
    bouquet.castShadow = true;
    bouquet.receiveShadow = true;

    const whole = cakePiece(-Math.PI, Math.PI, 0.6);
    const mini = new THREE.Mesh(merge([whole.icing, whole.sponge, whole.sweets, candlesGeometry()]),
      new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.38, clearcoat: 0.45, side: THREE.DoubleSide }));
    mini.castShadow = true;
    const silver = new THREE.Mesh(paint(trayGeometry(1.42), '#ffffff'), new THREE.MeshStandardMaterial({ color: '#e9ecf2', metalness: 1, roughness: 0.2, envMapIntensity: 1.35, side: THREE.DoubleSide }));
    silver.castShadow = true;

    const blobs = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: softDot('rgba(255,255,255,1)'), color: '#4a2546', transparent: true, depthWrite: false, opacity: 0.55 }), 2 + family.length);
    blobs.frustumCulled = false;
    blobs.renderOrder = 1;
    return { hero, cakey, family, heroHat, bouquet, mini, silver, blobs, tray: new THREE.Group() };
  }, [stand, four, lite]);

  useEffect(() => {
    world.hero = cast.hero;
    world.cakey = cast.cakey;
    world.family = cast.family;
    // Compile every shader and upload every texture now, so no scene change hitches.
    const hidden: THREE.Object3D[] = [];
    let live = true;
    const done = () => { if (live) onReady(); };
    // Some graphics drivers never report that they finished, so don't wait for long.
    const enough = window.setTimeout(done, 2000);
    try {
      stage.traverse((o) => {
        if (!o.visible) { hidden.push(o); o.visible = true; }
        const mat = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        for (const t of [mat?.map, mat?.normalMap, mat?.bumpMap, mat?.roughnessMap]) if (t) gl.initTexture(t);
      });
      gl.compileAsync(stage, camera).then(done, done);
    } catch { done(); }
    for (const o of hidden) o.visible = false;
    return () => {
      live = false;
      window.clearTimeout(enough);
      world.hero = world.cakey = null;
      world.family = [];
    };
  }, [cast, gl, stage, camera, onReady]);

  const tmp = useMemo(() => ({ a: new THREE.Vector3(), b: new THREE.Vector3(), q: new THREE.Quaternion(), e: new THREE.Euler(), o: new THREE.Object3D() }), []);

  useFrame(({ clock }, delta) => {
    const t = clock.elapsedTime;
    const { hero, cakey, family, bouquet, tray, blobs } = cast;
    const { a, b, q, e, o } = tmp;
    const heroOn = scene === 1 || scene === 2 || scene === 5 || scene === 6;
    const cakeyOn = scene === 3 || scene === 4;
    const familyOn = scene === 3 || scene === 6;
    hero.root.visible = heroOn && hero.mood.scale > 0.001;
    cakey.root.visible = cakeyOn;
    cast.heroHat.visible = world.heroHat;

    const all = [hero, cakey, ...family];
    all.forEach((rig, i) => {
      if (i > 1) rig.root.visible = familyOn;
      if (rig.root.visible) {
        rig.follow.set(world.pointer.x * 0.55, world.pointer.y * 0.4);
        rig.update(t, delta);
      }
      // soft contact shadow, fading as he jumps
      const m = rig.mood, up = Math.max(0, m.y - rig.ground);
      const on = rig.root.visible && !(scene === 1);
      const s = on ? m.scale * Math.max(0, 1 - up * 0.45) : 0;
      o.position.set(m.x, rig.ground + 0.006, m.z);
      o.rotation.set(0, m.turn, 0);
      o.scale.set(s * (rig.standing ? 1.35 : 1.45), 1, s * (rig.standing ? 1.15 : 1.95));
      o.updateMatrix();
      blobs.setMatrixAt(i, o.matrix);
    });
    blobs.instanceMatrix.needsUpdate = true;

    // bouquet rides between his hands until he gives it to you
    bouquet.visible = heroOn && world.bouquet.on;
    if (bouquet.visible) {
      const m = hero.mood, g = world.bouquet.give;
      hero.root.updateWorldMatrix(true, true);
      hero.socket('handL').getWorldPosition(a);
      hero.socket('handR').getWorldPosition(b);
      a.add(b).multiplyScalar(0.5);
      b.set(-0.10 + 0.10 * m.offer, 0.12, 0.085 + 0.05 * m.offer).multiplyScalar(m.scale).applyAxisAngle(THREE.Object3D.DEFAULT_UP, m.turn);
      a.add(b);
      q.setFromEuler(e.set(0.42 + 0.35 * m.offer, m.turn, 0.34 - 0.34 * m.offer + Math.sin(t * 1.9) * 0.015, 'YXZ'));
      bouquet.position.copy(a);
      bouquet.quaternion.copy(q);
      let s = m.scale * 1.12;
      if (g > 0) {
        const k = g * g * (3 - 2 * g);
        b.set(0, -0.10, -1.35).applyMatrix4(camera.matrixWorld);
        bouquet.position.lerp(b, k).y += Math.sin(k * Math.PI) * 0.35;
        q.copy(camera.quaternion).multiply(new THREE.Quaternion().setFromEuler(e.set(0.75, Math.sin(k * Math.PI) * 0.8, 0)));
        bouquet.quaternion.slerp(q, k);
        s *= 1 - 0.35 * k;
      }
      bouquet.scale.setScalar(s);
    }

    // cake tray: carried on his curled trunk, then on his raised foot
    tray.visible = cakeyOn && world.tray.on;
    if (tray.visible) {
      const m = cakey.mood;
      cakey.root.updateWorldMatrix(true, true);
      cakey.socket('trunkTip').getWorldPosition(a);
      b.set(0, 0.07, 0.10).multiplyScalar(m.scale).applyAxisAngle(THREE.Object3D.DEFAULT_UP, m.turn);
      a.add(b);
      cakey.socket('hoofL').getWorldPosition(b);
      o.position.set(0.02, 0.235, -0.02).multiplyScalar(m.scale).applyAxisAngle(THREE.Object3D.DEFAULT_UP, m.turn);
      b.add(o.position);
      tray.position.lerpVectors(a, b, m.present);
      tray.rotation.set(Math.sin(t * 5.1) * 0.025 * (0.4 + m.walk), m.turn + 0.3, Math.sin(t * 4.3) * 0.03 * (0.4 + m.walk));
      tray.scale.setScalar(m.scale * 0.305);
    }
  });

  return (
    <>
      <primitive object={cast.hero.root} />
      <primitive object={cast.cakey.root} />
      {cast.family.map((f, i) => <primitive key={i} object={f.root} />)}
      <primitive object={cast.bouquet} />
      <primitive object={cast.blobs} />
      <primitive object={cast.tray}>
        <primitive object={cast.silver} />
        <primitive object={cast.mini} />
        <Flames points={FLAME_POINTS} size={0.42} strength={() => 1} />
      </primitive>
    </>
  );
}
