import { InstancedMesh, Matrix4, type BufferGeometry, type Material } from 'three';
import { placeMatrix, type Place } from './builder';

/**
 * One draw call for many copies of a kit piece (catwalk modules, ladders, rocks...).
 * Works with Pendulum fog, which reads instanceMatrix. Static by default.
 */
export function instanced(geometry: BufferGeometry, material: Material, placements: readonly Place[]): InstancedMesh {
  const mesh = new InstancedMesh(geometry, material, placements.length);
  const m = new Matrix4();
  placements.forEach((p, i) => mesh.setMatrixAt(i, placeMatrix(p, m)));
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}
