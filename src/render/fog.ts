import { Color, ShaderChunk } from 'three';
import { FOG, FOG_GRADIENT } from '../config/look';

const f = (n: number): string => n.toFixed(5);
const vec3 = (c: Color): string => `vec3(${f(c.r)}, ${f(c.g)}, ${f(c.b)})`;

/**
 * GLSL for the fog/backdrop color along a world-space view direction.
 * Colors are converted to linear (Color does this from hex), matching the render target.
 */
function buildGradientGLSL(): string {
  const stops = FOG_GRADIENT.map((s) => ({ slope: s.slope, color: new Color(s.color) }));
  const first = stops[0];
  if (!first) throw new Error('FOG_GRADIENT is empty');
  let code = 'vec3 pendulumFogColor(vec3 dir) {\n';
  code += '  float s = dir.y / max(length(dir.xz), 1e-4);\n';
  code += `  vec3 c = ${vec3(first.color)};\n`;
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1]!;
    const b = stops[i]!;
    code += `  c = mix(c, ${vec3(b.color)}, smoothstep(${f(a.slope)}, ${f(b.slope)}, s));\n`;
  }
  code += '  return c;\n}\n';
  return code;
}

export const FOG_GRADIENT_GLSL = buildGradientGLSL();

/**
 * Replaces Three's built-in fog with Pendulum fog for every material that has `fog: true`:
 *  - distance fog with a clear zone near the camera,
 *  - height fog that thickens below the playfield,
 *  - fog color taken from the same vertical gradient as the backdrop, so silhouettes
 *    dissolve into exactly the color behind them.
 * Must run before the first material compiles. The scene still needs a `scene.fog`
 * object so Three defines USE_FOG; its color and range are ignored.
 */
export function installPendulumFog(): void {
  ShaderChunk.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
  varying vec3 vFogWorldPos;
#endif
`;

  ShaderChunk.fog_vertex = /* glsl */ `
#ifdef USE_FOG
  vec4 fogWorld = vec4(transformed, 1.0);
  #ifdef USE_BATCHING
    fogWorld = batchingMatrix * fogWorld;
  #endif
  #ifdef USE_INSTANCING
    fogWorld = instanceMatrix * fogWorld;
  #endif
  vFogWorldPos = (modelMatrix * fogWorld).xyz;
#endif
`;

  ShaderChunk.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
  varying vec3 vFogWorldPos;
  ${FOG_GRADIENT_GLSL}
#endif
`;

  ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  vec3 fogRay = vFogWorldPos - cameraPosition;
  float fogDist = length(fogRay);
  float fogD = 1.0 - exp(-max(0.0, fogDist - ${f(FOG.start)}) * ${f(FOG.density)});
  float fogH = 1.0 - exp(-max(0.0, ${f(FOG.heightTop)} - vFogWorldPos.y) * ${f(FOG.heightDensity)});
  float fogFactor = 1.0 - (1.0 - fogD) * (1.0 - fogH);
  vec3 fogDir = fogRay / fogDist;
  float fogFlat = max(length(fogDir.xz), 1e-4);
  float fogSlope = fogDir.y / fogFlat;
  float fogAbove = smoothstep(${f(FOG.heightTop - 1.0)}, ${f(FOG.heightTop + 0.5)}, vFogWorldPos.y);
  fogSlope = mix(fogSlope, max(fogSlope, ${f(FOG.minSlopeAbove)}), fogAbove);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, pendulumFogColor(vec3(fogDir.x, fogSlope * fogFlat, fogDir.z)), fogFactor);
#endif
`;
}
