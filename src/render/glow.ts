import { AdditiveBlending, Color, DoubleSide, Mesh, NormalBlending, PlaneGeometry, ShaderMaterial } from 'three';

/**
 * Fake volumetrics. Both are additive, unlit, fog-free quads, so they cost one draw call
 * each and never count as light sources.
 */

/**
 * A soft round halo, for the lamp glowing in the haze. Faces +z (the camera).
 * 'add' brightens (reads on dark surroundings); 'tint' blends the color in
 * (reads on bright fog, where adding light would be invisible).
 */
export function createHalo(color: number, radius: number, intensity: number, mode: 'add' | 'tint' = 'add'): Mesh {
  const tint = mode === 'tint';
  const material = new ShaderMaterial({
    uniforms: { uColor: { value: new Color(color) }, uIntensity: { value: intensity } },
    defines: tint ? { TINT: '' } : {},
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uIntensity;
      varying vec2 vUv;
      void main() {
        float d = length(vUv - 0.5) * 2.0;
        float a = pow(max(1.0 - d, 0.0), 2.2);
        #ifdef TINT
          gl_FragColor = vec4(uColor, a * uIntensity);
        #else
          gl_FragColor = vec4(uColor * a * uIntensity, 1.0);
        #endif
      }
    `,
    blending: tint ? NormalBlending : AdditiveBlending,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  return new Mesh(new PlaneGeometry(radius * 2, radius * 2), material);
}

/**
 * A pale shaft of light falling from a crack above. The quad's top edge is the crack;
 * it widens slightly and fades out toward the bottom, with faint streaks along its length.
 */
export function createLightShaft(opts: {
  color: number;
  length: number;
  topWidth: number;
  bottomWidth: number;
  intensity: number;
}): Mesh {
  const geo = new PlaneGeometry(1, opts.length, 1, 1);
  // Make it a trapezoid: top narrow, bottom wide. The top is at y = 0, extending down.
  const pos = geo.attributes.position!;
  for (let i = 0; i < pos.count; i++) {
    const top = pos.getY(i) > 0;
    pos.setX(i, pos.getX(i) * (top ? opts.topWidth : opts.bottomWidth));
    pos.setY(i, pos.getY(i) - opts.length / 2);
  }
  const material = new ShaderMaterial({
    uniforms: {
      uColor: { value: new Color(opts.color) },
      uIntensity: { value: opts.intensity },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uIntensity;
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        float edge = smoothstep(0.0, 0.35, vUv.x) * smoothstep(1.0, 0.65, vUv.x);
        float along = smoothstep(0.0, 0.55, vUv.y) * smoothstep(1.0, 0.92, vUv.y);
        float streaks = 0.75 + 0.25 * sin(vUv.x * 37.0 + sin(vUv.x * 11.0) * 2.0 + uTime * 0.15);
        gl_FragColor = vec4(uColor * edge * along * streaks * uIntensity, 1.0);
      }
    `,
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    fog: false,
  });
  return new Mesh(geo, material);
}
