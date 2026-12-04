import { Color, MeshLambertMaterial, Vector3, type Camera } from 'three';
import { PALETTE } from '../config/palette';
import { RUNNER_LOOK } from '../config/runner';

export interface RunnerMaterial {
  readonly material: MeshLambertMaterial;
  /** Call each frame with the lamp's world position, before rendering. */
  update(camera: Camera, lampWorld: Vector3): void;
}

/**
 * The runner's material: the same flat-shaded vertex-color Lambert as the world (so it takes
 * scene light and fog and sits in the world), plus a faint amber rim on the silhouette edges
 * that face the runner's own lamp. The rim is a shader term, not an extra light source.
 */
export function createRunnerMaterial(): RunnerMaterial {
  const material = new MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const uniforms = {
    uRimColor: { value: new Color(PALETTE.amber) },
    uRimStrength: { value: RUNNER_LOOK.rimStrength },
    uRimPower: { value: RUNNER_LOOK.rimPower },
    uLampView: { value: new Vector3() },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform vec3 uRimColor;
        uniform float uRimStrength;
        uniform float uRimPower;
        uniform vec3 uLampView;`,
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        {
          vec3 viewDir = normalize(vViewPosition);
          float fres = pow(1.0 - clamp(dot(normal, viewDir), 0.0, 1.0), uRimPower);
          vec3 toLamp = normalize(uLampView + vViewPosition); // lamp minus fragment, view space
          float facing = smoothstep(-0.2, 0.8, dot(normal, toLamp));
          outgoingLight += uRimColor * fres * facing * uRimStrength;
        }
        #include <opaque_fragment>`,
      );
  };
  material.customProgramCacheKey = () => 'runner-rim';

  return {
    material,
    update(camera, lampWorld) {
      uniforms.uLampView.value.copy(lampWorld).applyMatrix4(camera.matrixWorldInverse);
    },
  };
}
