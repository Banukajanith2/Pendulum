import {
  AdditiveBlending,
  Color,
  DoubleSide,
  Group,
  Mesh,
  MeshLambertMaterial,
  PlaneGeometry,
  ShaderMaterial,
  type BufferAttribute,
} from 'three';
import { PALETTE } from '../config/palette';

export interface WaterOptions {
  /** Extent along x and z. */
  width: number;
  depth: number;
  /** Center of the sheet. The level (y) can change later with `setLevel`. */
  x: number;
  z: number;
  level: number;
}

export interface Water {
  readonly group: Group;
  setLevel(y: number): void;
  /** Adds a shimmering glint where a light source hits the surface. */
  addGlint(x: number, z: number, width: number, color?: number, intensity?: number): void;
  update(t: number): void;
}

/**
 * Dark, faceted water sheet with slow swell, animated on the CPU (a few hundred vertices),
 * plus additive glints. It sits below the playfield where height fog darkens it, so it
 * reads as a cold surface catching a little light rather than as a floor.
 */
export function createWater(o: WaterOptions): Water {
  const group = new Group();
  group.position.set(o.x, o.level, o.z);

  const segX = Math.max(8, Math.round(o.width / 1.6));
  const segZ = Math.max(4, Math.round(o.depth / 1.6));
  const geo = new PlaneGeometry(o.width, o.depth, segX, segZ);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as BufferAttribute;
  const base = Float32Array.from(pos.array as Float32Array);
  const surface = new Mesh(
    geo,
    new MeshLambertMaterial({ color: PALETTE.water, flatShading: true }),
  );
  group.add(surface);

  const glints: ShaderMaterial[] = [];

  return {
    group,
    setLevel(y) {
      group.position.y = y;
    },
    addGlint(x, z, width, color = PALETTE.fog, intensity = 0.5) {
      const material = new ShaderMaterial({
        uniforms: { uColor: { value: new Color(color) }, uIntensity: { value: intensity }, uTime: { value: 0 } },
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
            vec2 p = vUv - 0.5;
            float pool = exp(-dot(p * vec2(2.2, 4.0), p * vec2(2.2, 4.0)) * 6.0);
            // Broken horizontal streaks that drift, like light on moving water.
            float s = sin(vUv.y * 70.0 + sin(vUv.x * 9.0 + uTime * 0.6) * 2.0 + uTime * 0.8);
            float streaks = smoothstep(0.55, 1.0, s);
            gl_FragColor = vec4(uColor * pool * (0.25 + streaks) * uIntensity, 1.0);
          }
        `,
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        fog: false,
      });
      const glint = new Mesh(new PlaneGeometry(width, width * 0.6), material);
      glint.rotation.x = -Math.PI / 2;
      glint.position.set(x - o.x, 0.04, z - o.z);
      glint.renderOrder = 2;
      group.add(glint);
      glints.push(material);
    },
    update(t) {
      for (let i = 0; i < pos.count; i++) {
        const x = base[i * 3]!;
        const z = base[i * 3 + 2]!;
        const y = Math.sin(x * 0.35 + t * 0.5) * 0.08 + Math.sin(z * 0.6 - t * 0.35 + x * 0.12) * 0.06;
        pos.setY(i, y);
      }
      pos.needsUpdate = true;
      for (const m of glints) m.uniforms.uTime!.value = t;
    },
  };
}
