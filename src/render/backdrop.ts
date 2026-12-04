import { BufferGeometry, Float32BufferAttribute, Mesh, ShaderMaterial, type PerspectiveCamera } from 'three';
import { HAZE } from '../config/look';
import { FOG_GRADIENT_GLSL } from './fog';

/** One triangle that covers the whole screen. Shared by the backdrop and the post pass. */
export function fullscreenTriangle(): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  return g;
}

/**
 * The fog wall: drawn first at the far plane, colored by the same gradient the fog uses,
 * with slow low-frequency haze drifting through it.
 */
export function createBackdrop(camera: PerspectiveCamera): { mesh: Mesh; setTime(t: number): void } {
  const material = new ShaderMaterial({
    uniforms: {
      uProjInv: { value: camera.projectionMatrixInverse },
      uCamWorld: { value: camera.matrixWorld },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vNdc;
      void main() {
        vNdc = position.xy;
        gl_Position = vec4(position.xy, 1.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform mat4 uProjInv;
      uniform mat4 uCamWorld;
      uniform float uTime;
      varying vec2 vNdc;
      ${FOG_GRADIENT_GLSL}

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x),
                   mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
      }
      float fbm(vec2 p) {
        float v = 0.0; float a = 0.5;
        for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 17.0; a *= 0.5; }
        return v;
      }

      void main() {
        vec4 view = uProjInv * vec4(vNdc, 1.0, 1.0);
        vec3 dir = normalize((uCamWorld * vec4(view.xyz / view.w, 0.0)).xyz);
        vec3 c = pendulumFogColor(dir);
        // Haze: stretched horizontally like banks of mist, drifting slowly.
        vec2 p = vec2(dir.x / max(-dir.z, 0.1) * 0.6, dir.y / max(-dir.z, 0.1) * 2.0);
        float h = fbm(p * ${HAZE.scale.toFixed(3)} + vec2(uTime * ${HAZE.drift.toFixed(4)}, 0.0));
        c *= 1.0 + (h - 0.5) * 2.0 * ${HAZE.amount.toFixed(3)};
        gl_FragColor = vec4(c, 1.0);
      }
    `,
    depthWrite: false,
    depthTest: false,
    fog: false,
  });
  const mesh = new Mesh(fullscreenTriangle(), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  return {
    mesh,
    setTime(t: number) {
      material.uniforms.uTime!.value = t;
    },
  };
}
