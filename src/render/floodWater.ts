import { BufferGeometry, Color, Float32BufferAttribute, Mesh, MeshLambertMaterial, Vector3, Vector4, type Material } from 'three';
import { PALETTE } from '../config/palette';

/**
 * The flood: a strip of water along the gameplay plane that follows the camera (snapped to
 * its grid, so the surface never slides). Ripples are rings displaced in the vertex shader
 * (up to RIPPLES at once): footsteps, landings, splashes and drips. Lambert + flat shading,
 * so the facets catch the shaft and the runner's lamp; slightly see-through, so shallow
 * floors show under it and deep water reads dark (the height fog darkens what is below).
 */

const RIPPLES = 16;
const CELL = 0.22;
const HALF_WIDTH = 24;

export interface FloodWater {
  readonly mesh: Mesh;
  setLevel(y: number): void;
  /** How much of the fog/sky the surface reflects (lower under a tunnel roof). */
  setReflect(k: number): void;
  /** The runner's lamp (world): it glints amber on the ripple facets near it. */
  setLamp(x: number, y: number, z: number): void;
  /** A ring starting at (x, z) now, with this amplitude (units). */
  ripple(x: number, z: number, amplitude: number): void;
  update(t: number, cameraX: number): void;
}

function stripGeometry(): BufferGeometry {
  const xs: number[] = [];
  for (let x = -HALF_WIDTH; x <= HALF_WIDTH + 1e-6; x += CELL) xs.push(x);
  // Fine rows around the gameplay plane (where the ripples are), coarse toward the camera.
  const zs = [-8, -6.2, -4.6, -3.4, -2.8, -2.3, -1.9, -1.6];
  for (let z = -1.4; z <= 2.61; z += 0.2) zs.push(Math.round(z * 100) / 100);
  zs.push(3.2, 4.0, 5.2, 6.8, 9.5);
  const pos: number[] = [];
  for (const z of zs) for (const x of xs) pos.push(x, 0, z);
  const index: number[] = [];
  const n = xs.length;
  for (let j = 0; j < zs.length - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const a = j * n + i;
      const b = a + 1;
      const c = a + n;
      const d = c + 1;
      index.push(a, c, b, b, c, d);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(pos.map((_, k) => (k % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(index);
  return g;
}

export function createFloodWater(level: number): FloodWater {
  const uniforms = {
    uTime: { value: 0 },
    uOffset: { value: 0 },
    uReflect: { value: 1 },
    uLamp: { value: new Vector3() },
    uLampColor: { value: new Color(PALETTE.amber).multiplyScalar(2.2) },
    uRip: { value: Array.from({ length: RIPPLES }, () => new Vector4(0, 0, -100, 0)) },
  };
  const material = new MeshLambertMaterial({ color: PALETTE.water, flatShading: true, transparent: true, opacity: 0.8 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uOffset;
        uniform vec4 uRip[${RIPPLES}];`,
      )
      .replace(
        '#include <begin_vertex>',
        `vec3 transformed = vec3(position);
        vec2 wp = vec2(transformed.x + uOffset, transformed.z);
        // Slow swell, then the rings: each travels out, decays with age and distance.
        float h = sin(wp.x * 0.9 + uTime * 0.8) * 0.012 + sin(wp.x * 0.37 - wp.y * 1.3 + uTime * 0.55) * 0.016;
        for (int i = 0; i < ${RIPPLES}; i++) {
          vec4 r = uRip[i];
          float age = uTime - r.z;
          if (age > 0.0 && age < 3.0) {
            float d = distance(wp, r.xy);
            float w = d - age * 1.15;
            h += r.w * sin(w * 7.5) * exp(-w * w * 4.0) * exp(-age * 1.3) / (1.0 + d * 1.2);
          }
        }
        // Calm away from the gameplay plane: the big rows near the camera stay flat.
        transformed.y += h * exp(-max(0.0, abs(wp.y - 0.4) - 2.4));`,
      );
    // Water, not floor: a dark body that mirrors the fog gradient at grazing angles
    // (Fresnel), so every facet of a ripple catches a different brightness.
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uReflect;
        uniform vec3 uLamp;
        uniform vec3 uLampColor;`)
      .replace(
        '#include <opaque_fragment>',
        `{
          vec3 viewDir = normalize(vViewPosition);
          float fres = pow(1.0 - clamp(dot(normal, viewDir), 0.0, 1.0), 4.0);
          vec3 refl = inverseTransformDirection(reflect(-viewDir, normal), viewMatrix);
          #ifdef USE_FOG
            vec3 sky = pendulumFogColor(refl);
          #else
            vec3 sky = vec3(0.6);
          #endif
          outgoingLight = mix(outgoingLight * 0.2, sky * uReflect, clamp(fres, 0.0, 0.45));
          #ifdef USE_FOG
            // The lamp mirrored in the facets: sharp amber glints that move with the ripples.
            vec3 toLamp = uLamp - vFogWorldPos;
            float lampDist = length(toLamp);
            // Held close, the lamp lets you see into the water: the lit floor shows
            // through, and where there is no floor (a hidden gap) it stays black.
            // A ring, not a disc: right at the runner's feet the water stays as it is (the
            // waterline on the legs, the ripples); the see-through starts a step ahead.
            float lampD = length(vFogWorldPos.xz - uLamp.xz);
            float lampNear = smoothstep(0.35, 0.85, lampD) * (1.0 - smoothstep(1.2, 3.0, lampD));
            diffuseColor.a *= 1.0 - 0.75 * lampNear;
            outgoingLight *= 1.0 - 0.55 * lampNear;
            float glint = pow(max(dot(refl, toLamp / lampDist), 0.0), 900.0);
            outgoingLight += uLampColor * glint * 2.5 * exp(-lampDist * 0.6);
          #endif
        }
        #include <opaque_fragment>`,
      );
  };
  (material as Material).customProgramCacheKey = () => 'pendulum-flood';
  const mesh = new Mesh(stripGeometry(), material);
  mesh.position.y = level;
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  let next = 0;
  let time = 0;

  return {
    mesh,
    setLevel(y) {
      mesh.position.y = y;
    },
    setReflect(k) {
      uniforms.uReflect.value = k;
    },
    setLamp(x, y, z) {
      uniforms.uLamp.value.set(x, y, z);
    },
    ripple(x, z, amplitude) {
      uniforms.uRip.value[next]!.set(x, z, time, amplitude);
      next = (next + 1) % RIPPLES;
    },
    update(t, cameraX) {
      time = t;
      uniforms.uTime.value = t;
      mesh.position.x = Math.round(cameraX / CELL) * CELL;
      uniforms.uOffset.value = mesh.position.x;
    },
  };
}
