import {
  BoxGeometry,
  Color,
  Fog,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PointLight,
  Scene,
  SphereGeometry,
} from 'three';
import { PALETTE } from '../config/palette';
import type { Input } from '../core/input';

/**
 * Temporary scene for step 1. It only exists to prove the loop, interpolation
 * and input work. The real look-test scene replaces it in step 2.
 *
 * A grey block stands in for the runner: A/D move, Space/W jump, E toggles the lamp.
 */
export class ScaffoldScene {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(35, 16 / 9, 0.1, 200);

  private readonly runner: Mesh;
  private readonly lamp: PointLight;

  // Simulation state (fixed step) and the previous step, for interpolation.
  private x = -4;
  private y = 0;
  private vy = 0;
  private prevX = this.x;
  private prevY = this.y;
  private lampOn = true;

  constructor(private readonly input: Input) {
    this.scene.background = new Color(PALETTE.fog);
    this.scene.fog = new Fog(PALETTE.fog, 14, 60);

    this.camera.position.set(0, 2.2, 14);
    this.camera.lookAt(0, 1.2, 0);

    this.scene.add(new HemisphereLight(PALETTE.pale, PALETTE.black, 1.2));

    const flat = (color: number): MeshStandardMaterial =>
      new MeshStandardMaterial({ color, flatShading: true, roughness: 0.9 });

    // Playfield floor.
    const floor = new Mesh(new BoxGeometry(40, 0.5, 2), flat(PALETTE.mid));
    floor.position.set(0, -0.25, 0);
    this.scene.add(floor);

    // Pillars at increasing depth, to check that fog reads as distance.
    const pillarGeo = new BoxGeometry(1.2, 14, 1.2);
    const pillarMat = flat(PALETTE.dark);
    for (let i = 0; i < 6; i++) {
      const pillar = new Mesh(pillarGeo, pillarMat);
      pillar.position.set(-12 + i * 5.5, 5, -4 - i * 7);
      this.scene.add(pillar);
    }

    this.runner = new Mesh(new BoxGeometry(0.5, 1, 0.5), flat(PALETTE.dark));
    this.scene.add(this.runner);

    const bulb = new Mesh(
      new SphereGeometry(0.08, 6, 4),
      new MeshStandardMaterial({ color: PALETTE.amber, emissive: PALETTE.amber }),
    );
    bulb.position.set(0.4, 0.15, 0.3);
    this.runner.add(bulb);

    this.lamp = new PointLight(PALETTE.amber, 6, 6, 1.6);
    this.lamp.position.copy(bulb.position);
    this.runner.add(this.lamp);
  }

  update(dt: number): void {
    this.prevX = this.x;
    this.prevY = this.y;

    const speed = 4;
    this.x = Math.max(-18, Math.min(18, this.x + this.input.axisX() * speed * dt));

    const grounded = this.y <= 0;
    if (grounded && this.input.pressed('jump')) this.vy = 7;
    this.vy -= 24 * dt;
    this.y += this.vy * dt;
    if (this.y < 0) {
      this.y = 0;
      this.vy = 0;
    }

    if (this.input.pressed('interact')) this.lampOn = !this.lampOn;
  }

  render(alpha: number): void {
    const x = this.prevX + (this.x - this.prevX) * alpha;
    const y = this.prevY + (this.y - this.prevY) * alpha;
    this.runner.position.set(x, y + 0.5, 0);
    this.lamp.intensity = this.lampOn ? 6 : 0;
  }
}
