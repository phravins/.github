import * as THREE from 'three';

/** Pulls the lit skin down to the soft grey of the artwork. */
export const SKIN_TINT = new THREE.Color('#dde0e8');

/**
 * Skin that reads as soft and slightly fuzzy: a velvet edge light plus a warm
 * bleed on the shadow side, both far cheaper on phones than real subsurface.
 */
export function jumboSkin(map: THREE.Texture | null, normalMap: THREE.Texture | null, normalScale?: THREE.Vector2) {
  const m = new THREE.MeshStandardMaterial({ map, normalMap, roughness: 0.7, metalness: 0 });
  m.color.copy(SKIN_TINT);
  if (normalScale) m.normalScale.copy(normalScale);
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <opaque_fragment>',
      /* glsl */ `
      float jFacing = saturate(dot(normalize(vNormal), normalize(vViewPosition)));
      float jRim = pow(1.0 - jFacing, 3.0);
      outgoingLight += jRim * (0.10 + 0.55 * diffuseColor.rgb) * vec3(0.92, 0.95, 1.05) * 0.36;
      outgoingLight += diffuseColor.rgb * vec3(0.085, 0.045, 0.05);
      #include <opaque_fragment>`,
    );
  };
  m.customProgramCacheKey = () => 'jumbo-skin';
  return m;
}
