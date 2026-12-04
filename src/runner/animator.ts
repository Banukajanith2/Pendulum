import { Quaternion, Vector3 } from 'three';
import { TUNING, type Tuning } from '../config/tuning';
import { RUNNER_IDLE, RUNNER_LOOK } from '../config/runner';
import type { InteractType } from '../data/level';
import { INTERACTIONS } from '../interact/defs';
import type { Mode } from './controller';
import type { RunnerModel } from './model';

/** What the animator needs from the controller each fixed step. */
export interface AnimInput {
  mode: Mode;
  /** Horizontal velocity (world) and position change this step. */
  vx: number;
  vy: number;
  dx: number;
  facing: 1 | -1;
  landImpact: number;
  landTime: number;
  climbDistance: number;
  deathTime: number;
  /** Dead from a crush: pinned under the part instead of slumping forward. */
  crushed?: boolean;
  /** While interacting (mode 'interact'): which animation, and its clip time (s). */
  interact?: { type: InteractType; t: number } | null;
}

/** Body measurements the arm aiming needs (match runner/model.ts). */
const RIG = { hipY: 0.42, shoulderX: 0.01, shoulderY: 0.84, armReach: 0.46 };

function shoulderAt(torso: number, bodyTilt: number, bodyY: number): { sx: number; sy: number } {
  // The hip, plus the torso-local shoulder offset rotated by the lean.
  const lean = torso + bodyTilt;
  const ox = RIG.shoulderX;
  const oy = RIG.shoulderY - RIG.hipY;
  return {
    sx: ox * Math.cos(lean) - oy * Math.sin(lean),
    sy: RIG.hipY + bodyY + ox * Math.sin(lean) + oy * Math.cos(lean),
  };
}

/** A straight arm's aim: in-plane angle (about z, relative to the torso) and how far it
 *  angles back into the scene (radians) so a closer target is met without an elbow. */
export interface ArmAim {
  angle: number;
  out: number;
}

/**
 * Aims a straight arm from the shoulder at a target (dx, dy from the feet, facing frame).
 * Rz(θ) turns the hanging arm (0, −1) to (sin θ, −cos θ). If the target is nearer than the
 * arm's reach, the arm also angles back into the scene (objects stand slightly behind the
 * runner's plane) so that, seen from the camera, the hand lands exactly on the target.
 */
export function aimArm(dx: number, dy: number, torso: number, bodyTilt: number, bodyY = 0): ArmAim {
  const { sx, sy } = shoulderAt(torso, bodyTilt, bodyY);
  const world = Math.atan2(dx - sx, -(dy - sy));
  const d = Math.hypot(dx - sx, dy - sy);
  return { angle: world - torso - bodyTilt, out: d < RIG.armReach ? Math.acos(d / RIG.armReach) : 0 };
}

/** Where an arm aimed like this puts the hand, as seen from the camera (from the feet). */
export function handPosition(aim: ArmAim, torso: number, bodyTilt: number, bodyY = 0): { x: number; y: number } {
  const { sx, sy } = shoulderAt(torso, bodyTilt, bodyY);
  const w = aim.angle + torso + bodyTilt;
  const r = RIG.armReach * Math.cos(aim.out);
  return { x: sx + Math.sin(w) * r, y: sy - Math.cos(w) * r };
}

/** Joint angles (radians, about z) and body offsets for one frame. */
interface Pose {
  bodyY: number;
  bodyTilt: number;
  torso: number;
  head: number;
  armFront: number;
  armBack: number;
  /** How far each arm angles back into the scene (reaching an object behind the plane). */
  armFrontOut: number;
  armBackOut: number;
  legFront: number;
  legBack: number;
  kneeFront: number;
  kneeBack: number;
  /** 1 = the lantern hangs plumb from the hand; 0 = it goes limp with the arm (death). */
  lampHang: number;
}

const KEYS: (keyof Pose)[] = [
  'bodyY',
  'bodyTilt',
  'torso',
  'head',
  'armFront',
  'armBack',
  'armFrontOut',
  'armBackOut',
  'legFront',
  'legBack',
  'kneeFront',
  'kneeBack',
  'lampHang',
];

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

const DOWN = new Vector3(0, -1, 0);
const Z_AXIS = new Vector3(0, 0, 1);
const _dir = new Vector3();
const _q1 = new Quaternion();
const _q2 = new Quaternion();

/** Points an arm (hanging along −y) at in-plane angle θ, angled back into the scene by ψ. */
function setArm(q: Quaternion, angle: number, out: number): void {
  const c = Math.cos(out);
  _dir.set(Math.sin(angle) * c, -Math.cos(angle) * c, -Math.sin(out));
  q.setFromUnitVectors(DOWN, _dir);
}
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

function idlePose(): Pose {
  return {
    bodyY: 0,
    bodyTilt: 0,
    torso: RUNNER_IDLE.torsoLean,
    head: RUNNER_IDLE.headTilt,
    armFront: RUNNER_IDLE.armFront,
    armBack: RUNNER_IDLE.armBack,
    armFrontOut: 0,
    armBackOut: 0,
    legFront: RUNNER_IDLE.legFront,
    legBack: RUNNER_IDLE.legBack,
    kneeFront: -0.05,
    kneeBack: -0.05,
    lampHang: 1,
  };
}

/**
 * Procedural animation for the runner: no keyframes, every pose is a function of the
 * controller's state (speed, vertical velocity, landing, climbing, interactions, death) plus a few
 * phases. Joints ease toward each target pose, so transitions blend on their own. The
 * lantern is a damped pendulum kicked by the runner's acceleration.
 */
export class RunnerAnimator {
  readonly model: RunnerModel;
  readonly t: Tuning;

  private pose: Pose = idlePose();
  private prev: Pose = idlePose();
  private stridePhase = 0;
  private time = 0;
  private prevTime = 0;
  /** Facing blend in [−1, 1] (animated flip) and its previous value. */
  private face = 1;
  private prevFace = 1;
  /** Turn toward the camera: the 3/4 turn on the ground, back to the camera on ladders. */
  private turn: number;
  private prevTurn: number;
  /** Lantern pendulum angle and angular velocity (relative to hanging straight down). */
  private lampAngle = 0;
  private lampVel = 0;
  private prevLampAngle = 0;
  private lastVx = 0;

  constructor(model: RunnerModel, tuning: Tuning = TUNING) {
    this.model = model;
    this.t = tuning;
    this.turn = this.prevTurn = RUNNER_LOOK.turnToCamera;
  }

  /** Advance one fixed step. */
  update(dt: number, s: AnimInput): void {
    const a = this.t.anim;
    this.prev = { ...this.pose };
    this.prevTime = this.time;
    this.prevFace = this.face;
    this.prevTurn = this.turn;
    this.prevLampAngle = this.lampAngle;
    this.time += dt;

    // Facing: a quick paper-cut flip. Climbing always faces the ladder (back to camera).
    const climbing = s.mode === 'climb';
    const faceTarget = climbing ? 1 : s.facing;
    const flipRate = 2 / Math.max(0.01, a.turnTime);
    this.face += Math.sign(faceTarget - this.face) * Math.min(Math.abs(faceTarget - this.face), flipRate * dt);
    const turnTarget = climbing ? -Math.PI / 2 : RUNNER_LOOK.turnToCamera;
    this.turn += (turnTarget - this.turn) * (1 - Math.exp(-10 * dt));

    // Stride phase advances with distance, so feet don't slide at any speed.
    const speed = Math.abs(s.vx);
    const runMix = clamp01((speed - this.t.move.walkSpeed) / (this.t.move.runSpeed - this.t.move.walkSpeed));
    const stride = lerp(a.walkStride, a.runStride, runMix);
    if (s.mode === 'ground') this.stridePhase += (Math.abs(s.dx) / stride) * Math.PI * 2;

    const target = this.targetPose(s, speed, runMix);
    const k = 1 - Math.exp(-a.blend * dt);
    for (const key of KEYS) this.pose[key] += (target[key] - this.pose[key]) * k;

    // Lantern pendulum: accelerating forward swings it back, then it settles.
    const accel = ((s.vx - this.lastVx) / dt) * (this.face >= 0 ? 1 : -1);
    this.lastVx = s.vx;
    const w = a.lampFreq;
    const rest = -a.lampKick * accel;
    const acc = -w * w * (this.lampAngle - rest) - 2 * a.lampDamping * w * this.lampVel;
    this.lampVel += acc * dt;
    this.lampAngle = Math.max(-0.9, Math.min(0.9, this.lampAngle + this.lampVel * dt));
  }

  /** Writes the interpolated pose onto the model. Call once per rendered frame. */
  apply(alpha: number): void {
    const m = this.model;
    const p = {} as Pose;
    for (const key of KEYS) p[key] = lerp(this.prev[key], this.pose[key], alpha);
    m.body.position.y = p.bodyY;
    m.body.rotation.z = p.bodyTilt;
    m.torso.rotation.z = p.torso;
    m.head.rotation.z = p.head;
    setArm(m.armFront.quaternion, p.armFront, p.armFrontOut);
    setArm(m.armBack.quaternion, p.armBack, p.armBackOut);
    m.legFront.rotation.z = p.legFront;
    m.legBack.rotation.z = p.legBack;
    m.kneeFront.rotation.z = p.kneeFront;
    m.kneeBack.rotation.z = p.kneeBack;
    m.setFacingBlend(lerp(this.prevFace, this.face, alpha), lerp(this.prevTurn, this.turn, alpha));
    // Keep the lantern hanging plumb (unless limp), then add its swing: undo the arm's
    // rotation and the body's lean, then turn by the pendulum angle.
    const swing = lerp(this.prevLampAngle, this.lampAngle, alpha);
    _q1.copy(m.armFront.quaternion).invert();
    _q2.setFromAxisAngle(Z_AXIS, swing - p.bodyTilt - p.torso);
    _q1.multiply(_q2);
    m.lamp.quaternion.identity().slerp(_q1, p.lampHang);
  }

  /** Interpolated animation time (seconds), for anything that wants to sync with it. */
  timeAt(alpha: number): number {
    return lerp(this.prevTime, this.time, alpha);
  }

  // ------------------------------------------------------------------ poses

  private targetPose(s: AnimInput, speed: number, runMix: number): Pose {
    switch (s.mode) {
      case 'air':
        return this.airPose(s);
      case 'climb':
        return this.climbPose(s);
      case 'interact':
        return this.interactPose(s);
      case 'dead':
        return this.deathPose(s);
      default:
        return this.groundPose(s, speed, runMix);
    }
  }

  private groundPose(s: AnimInput, speed: number, runMix: number): Pose {
    const a = this.t.anim;
    const p = idlePose();
    const move = clamp01(speed / this.t.move.walkSpeed);
    const still = 1 - move;
    const sin = Math.sin(this.stridePhase);
    const cos = Math.cos(this.stridePhase);

    // Idle: slow breathing and a little weight shift.
    const breath = Math.sin(this.time * 1.7);
    p.torso += 0.018 * breath * still;
    p.head += 0.015 * Math.sin(this.time * 1.7 + 0.6) * still;
    p.armBack += 0.03 * breath * still;

    // Walk/run cycle: legs swing in opposition, the lifting leg bends at the knee.
    const swing = lerp(a.walkSwing, a.runSwing, runMix) * move;
    const knee = lerp(a.walkKnee, a.runKnee, runMix) * move;
    p.legFront = lerp(p.legFront, 0, move) + swing * sin;
    p.legBack = lerp(p.legBack, 0, move) - swing * sin;
    p.kneeFront = -0.05 - knee * Math.max(0, cos) - 0.12 * move;
    p.kneeBack = -0.05 - knee * Math.max(0, -cos) - 0.12 * move;
    // Lowest when the legs are spread (contact), highest as they pass.
    p.bodyY = -a.bob * (1 + runMix) * move * (1 - Math.abs(cos));
    p.torso += -a.runLean * runMix - 0.05 * move + 0.02 * move * Math.sin(this.stridePhase * 2);
    p.head += a.runLean * 0.5 * runMix;
    // Back arm swings against the back leg; the lantern arm barely moves.
    p.armBack = lerp(p.armBack, -0.1, move) + a.armSwing * (1 + 0.5 * runMix) * move * sin;
    p.armFront = lerp(p.armFront, 1.0, runMix * 0.6) - a.lampArmSwing * move * sin;

    // Landing squash: knees give, body dips, then recovers.
    const squash = s.landImpact * clamp01(1 - s.landTime / this.t.land.squashTime);
    if (squash > 0) {
      p.bodyY -= 0.16 * squash;
      p.kneeFront -= 1.15 * squash;
      p.kneeBack -= 1.1 * squash;
      p.legFront += 0.55 * squash;
      p.legBack += 0.4 * squash;
      p.torso -= 0.28 * squash;
      p.head += 0.12 * squash;
      p.armBack += 0.6 * squash;
      p.armFront -= 0.15 * squash;
    }
    return p;
  }

  private airPose(s: AnimInput): Pose {
    const p = idlePose();
    // u = 1 rising fast, 0 at the apex, −1 falling fast.
    const u = Math.max(-1, Math.min(1, s.vy / 5));
    const rise = clamp01(u);
    const fall = clamp01(-u);
    // Rising: front knee tucked up, back leg trailing, back arm thrown up and back.
    p.legFront = lerp(0.35, 0.65, rise) - 0.25 * fall;
    p.kneeFront = lerp(-0.6, -1.15, rise) + 0.35 * fall;
    p.legBack = lerp(-0.1, -0.25, rise) + 0.1 * fall;
    p.kneeBack = lerp(-0.45, -0.7, rise) + 0.2 * fall;
    p.armBack = lerp(0.6, -0.9, rise) + 1.4 * fall; // falling: reaches forward for balance
    p.armFront = 1.25 + 0.2 * fall;
    p.torso = lerp(-0.08, -0.12, rise) + 0.1 * fall;
    p.head = -0.05 + 0.1 * fall;
    return p;
  }

  private climbPose(s: AnimInput): Pose {
    const p = idlePose();
    // One full cycle per 0.6 climbed: hands and feet alternate.
    const c = (s.climbDistance / 0.6) * Math.PI * 2;
    const sin = Math.sin(c);
    p.armFront = 2.45 + 0.35 * sin;
    p.armBack = 2.45 - 0.35 * sin;
    p.legFront = 0.2 + 0.5 * Math.max(0, sin);
    p.kneeFront = -0.3 - 1.0 * Math.max(0, sin);
    p.legBack = 0.2 + 0.5 * Math.max(0, -sin);
    p.kneeBack = -0.3 - 1.0 * Math.max(0, -sin);
    p.torso = 0.02;
    p.head = 0.25; // looking up the ladder
    return p;
  }

  /**
   * The object's own authored animation (src/interact/defs.ts), in the facing frame. The
   * arms aim at the hand targets it gives (handle, rim, crank), so the hands stay on the
   * object as it moves.
   */
  private interactPose(s: AnimInput): Pose {
    const p = idlePose();
    if (!s.interact) return p;
    const q = INTERACTIONS[s.interact.type].pose(s.interact.t);
    p.torso = q.torso;
    p.head = q.head;
    p.bodyY = q.bodyY;
    p.legFront = q.legFront;
    p.legBack = q.legBack;
    p.kneeFront = q.kneeFront;
    p.kneeBack = q.kneeBack;
    const front = aimArm(q.front.dx, q.front.dy, p.torso, p.bodyTilt, p.bodyY);
    p.armFront = front.angle;
    p.armFrontOut = front.out;
    if (q.back) {
      const back = aimArm(q.back.dx, q.back.dy, p.torso, p.bodyTilt, p.bodyY);
      p.armBack = back.angle;
      p.armBackOut = back.out;
    } else {
      p.armBack = -0.1;
    }
    return p;
  }

  private deathPose(s: AnimInput): Pose {
    const p = idlePose();
    if (s.crushed) {
      // Pinned: the knees buckle and the head tucks under the weight, no fall (the scene
      // squashes the figure to fit under what came down).
      const k = clamp01(s.deathTime / 0.08);
      p.kneeFront = -0.3 * k;
      p.kneeBack = -0.35 * k;
      p.legFront = 0.15 * k;
      p.legBack = 0.1 * k;
      p.bodyY = -0.02 * k;
      p.torso = -0.2 * k;
      p.head = -0.35 * k;
      p.armFront = lerp(RUNNER_IDLE.armFront, 0.1, k);
      p.lampHang = 1 - k;
      return p;
    }
    // Knees give way to a kneel, then the body slumps forward over them. Kept above the
    // floor: the body tips from the knees, not through the deck.
    const k = clamp01(s.deathTime / 0.3);
    const fall = clamp01((s.deathTime - 0.15) / 0.35);
    p.kneeFront = -1.6 * k;
    p.kneeBack = -1.7 * k;
    p.legFront = 0.9 * k;
    p.legBack = 0.7 * k;
    p.bodyY = -0.13 * k;
    p.torso = -0.55 * k - 0.45 * fall;
    p.head = -0.35 * k;
    p.armFront = lerp(RUNNER_IDLE.armFront, 0.25, k);
    p.armBack = lerp(RUNNER_IDLE.armBack, 0.2, k);
    p.bodyTilt = -0.25 * fall;
    p.lampHang = 1 - k;
    return p;
  }
}
