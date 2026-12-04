import {
  Color,
  HalfFloatType,
  Mesh,
  OrthographicCamera,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type Camera,
  type WebGLRenderer,
} from 'three';
import { GRADE } from '../config/look';
import { PALETTE } from '../config/palette';
import { fullscreenTriangle } from './backdrop';

/** The six greys in sRGB, sorted dark to light, with their luminance. */
function paletteRamp(): { colors: Color[]; lums: number[] } {
  const greys = [PALETTE.black, PALETTE.dark, PALETTE.mid, PALETTE.light, PALETTE.pale, PALETTE.fog];
  const colors = greys.map((hex) => {
    const c = new Color();
    c.setRGB(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255); // raw sRGB
    return c;
  });
  const lums = colors.map((c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b);
  return { colors, lums };
}

/**
 * Single post pass: scene → half-float MSAA target → grade toward the palette,
 * vignette and film grain → screen (sRGB).
 */
export class PostFX {
  private readonly target: WebGLRenderTarget;
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly material: ShaderMaterial;

  constructor(private readonly renderer: WebGLRenderer) {
    this.target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 });
    const ramp = paletteRamp();

    this.material = new ShaderMaterial({
      uniforms: {
        tScene: { value: this.target.texture },
        uResolution: { value: new Vector2(1, 1) },
        uTime: { value: 0 },
        uFade: { value: 0 },
        uExposure: { value: 1 },
        uHole: { value: new Vector3(0.5, 0.5, 0) },
        uRamp: { value: ramp.colors },
        uRampLum: { value: ramp.lums },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = position.xy * 0.5 + 0.5;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tScene;
        uniform vec2 uResolution;
        uniform float uTime;
        uniform float uFade;
        uniform float uExposure;
        uniform vec3 uHole;
        uniform vec3 uRamp[6];
        uniform float uRampLum[6];
        varying vec2 vUv;

        vec3 toSRGB(vec3 c) {
          c = max(c, 0.0);
          return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
        }
        float hash(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        vec3 rampColor(float l) {
          vec3 c = uRamp[0];
          for (int i = 1; i < 6; i++) {
            c = mix(c, uRamp[i], smoothstep(uRampLum[i - 1], uRampLum[i], l));
          }
          // Beyond the palette's lightest grey, keep brightening along the same tint.
          return c * max(1.0, l / uRampLum[5]);
        }

        void main() {
          vec3 lin = texture2D(tScene, vUv).rgb * uExposure;
          // Soft roll-off for HDR highlights (the lamp) instead of a hard clip.
          vec3 over = max(lin - 0.8, 0.0);
          lin = lin - over + over / (1.0 + over * 1.5);
          vec3 c = toSRGB(lin);

          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          // The palette greys are all slightly cool (b > r), so any warmth came from amber
          // light. Keep it, including faint falloff; snap everything else to the ramp.
          float keep = smoothstep(${GRADE.keepWarmLow.toFixed(3)}, ${GRADE.keepWarmHigh.toFixed(3)}, c.r - c.b);
          c = mix(mix(c, rampColor(l), ${GRADE.strength.toFixed(3)}), c, keep);

          // Gentle S-curve around mid grey.
          c = mix(c, c * c * (3.0 - 2.0 * c), ${GRADE.contrast.toFixed(3)});

          vec2 q = vUv - 0.5;
          q.x *= uResolution.x / uResolution.y;
          float v = smoothstep(${GRADE.vignetteOuter.toFixed(3)}, ${GRADE.vignetteInner.toFixed(3)}, length(q) * 1.4);
          c *= mix(1.0 - ${GRADE.vignette.toFixed(3)}, 1.0, v);

          // Grain: per pixel, new every frame, stronger in the shadows.
          float n = hash(floor(gl_FragCoord.xy) + fract(uTime * 7.13) * vec2(97.0, 61.0)) - 0.5;
          c += n * ${GRADE.grain.toFixed(3)} * (1.0 - 0.6 * l);

          // Fade to dark (death, scene changes). A hole (x, y, radius in screen height)
          // can keep a small spot of warm light open: the title's lamp igniting alone in
          // the dark.
          vec2 hq = vUv - uHole.xy;
          hq.x *= uResolution.x / uResolution.y;
          float open = uHole.z > 0.0 ? 1.0 - smoothstep(uHole.z * 0.25, uHole.z, length(hq)) : 0.0;
          // Only warm light shows through the spot: the lamp and its glow, not the fog.
          open *= smoothstep(0.0, 0.12, c.r - c.b);
          c *= 1.0 - uFade * (1.0 - open);
          gl_FragColor = vec4(c, 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });
    const quad = new Mesh(fullscreenTriangle(), this.material);
    quad.frustumCulled = false;
    this.scene.add(quad);
  }

  setSize(width: number, height: number, pixelRatio: number): void {
    this.target.setSize(Math.round(width * pixelRatio), Math.round(height * pixelRatio));
    (this.material.uniforms.uResolution!.value as Vector2).set(width, height);
  }

  /** Brightness setting: −1 … 1 (0 = as authored). */
  setBrightness(b: number): void {
    this.material.uniforms.uExposure!.value = Math.pow(2, b * 0.7);
  }

  /**
   * `fade`: 0 = normal, 1 = black. `hole`: a spot (x, y in 0..1 from the bottom left,
   * radius in screen heights) that stays open through the fade.
   */
  render(scene: Scene, camera: Camera, time: number, fade = 0, hole: { x: number; y: number; r: number } | null = null): void {
    this.material.uniforms.uTime!.value = time;
    this.material.uniforms.uFade!.value = fade;
    (this.material.uniforms.uHole!.value as Vector3).set(hole?.x ?? 0.5, hole?.y ?? 0.5, hole?.r ?? 0);
    this.renderer.setRenderTarget(this.target);
    this.renderer.render(scene, camera);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.target.dispose();
    this.material.dispose();
  }
}
