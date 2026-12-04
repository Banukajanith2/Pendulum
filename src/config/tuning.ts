/**
 * FEEL TUNING: every number that shapes how the runner moves, animates and is framed.
 * Units are world units (the runner is ~1.4 tall) and seconds. Edit freely; nothing else
 * in the code hard-codes these. Kept free of imports so tests can load it directly.
 */
export const TUNING = {
  move: {
    /** Top speed walking (no Shift). */
    walkSpeed: 2.4,
    /** Top speed with Shift held. */
    runSpeed: 4.4,
    /** How fast the runner reaches top speed on the ground (units/s²). */
    groundAccel: 26,
    /** How fast the runner stops on the ground when no direction is held. */
    groundDecel: 34,
    /** Extra accel when pushing against current motion (snappier turnarounds). */
    turnAccel: 48,
    /** Steering in the air: some control, not full (keeps jumps committed). */
    airAccel: 14,
    /** Air drag when no direction is held. Low, so momentum carries over gaps. */
    airDecel: 4,
  },

  jump: {
    /** Apex height of a full (held) jump above the take-off point. */
    height: 1.2,
    /** Seconds to reach the apex of a full jump. Shorter = snappier, heavier. */
    timeToApex: 0.33,
    /** Gravity multiplier while falling. > 1 kills floaty arcs. */
    fallGravity: 1.9,
    /** Gravity multiplier while rising with the button released: tap = short hop. */
    releaseGravity: 2.8,
    /** Fastest fall speed (units/s). */
    maxFallSpeed: 13,
    /** Grace period after walking off a ledge during which a jump still works (s). */
    coyoteTime: 0.1,
    /** A jump pressed this long before landing fires on landing (s). */
    bufferTime: 0.12,
  },

  body: {
    /** Collider half-width and height (feet at the bottom). */
    halfWidth: 0.2,
    height: 1.2,
    /** Collision substep size, so fast falls never tunnel through thin decks. */
    maxStep: 0.05,
  },

  ladder: {
    climbSpeed: 1.6,
    /** How close (x) the runner must be to a ladder to grab it. */
    grabRange: 0.35,
    /** How fast the runner slides onto the ladder's x while climbing (1/s). */
    snap: 14,
    /** Sideways push when jumping off a ladder. */
    jumpOffSpeed: 2.6,
  },

  land: {
    /** Landing squash: duration (s), and the fall speed that gives the full squash. */
    squashTime: 0.22,
    hardFallSpeed: 9,
  },

  /**
   * Interactions (E). Each object type has ONE authored animation, used from ONE side:
   * pressing E walks the runner to the object's anchor (its `side` in the level data, at
   * `standOff` from it), faces it, and plays that animation. Distances are from the
   * object's base; heights are above the floor.
   */
  interact: {
    /** How close (x) the runner must be to start an interaction. */
    range: 1.4,
    /** Walking speed while stepping to the anchor. */
    approachSpeed: 2.0,
    lever: {
      /** Pulled and held, then let go (on its own after autoRelease, or E/jump/walk away). */
      standOff: 0.45,
      pivotY: 0.5,
      gripHeight: 0.62,
      /** Pulled angle (toward the runner, radians) and time to pull it. */
      pull: 0.45,
      pullTime: 0.4,
      /** A spillway lever (`releases`) counts as released once held pulled this long (s). */
      releaseHold: 1.1,
      /** The runner lets go on their own after this long (s); E, a jump or walking away
       *  lets go sooner. */
      autoRelease: 1.7,
    },
    valve: {
      /** One-shot: both hands on the rim, a full turn with re-grips. */
      standOff: 0.55,
      centerY: 0.95,
      radius: 0.26,
      duration: 2.2,
      turns: 1,
      /** The hands ride the rim this far (radians) before letting go and re-gripping. */
      regrip: 1.1,
    },
    crank: {
      /** One-shot: one hand turns the crank handle in circles, driving a gear. */
      standOff: 0.42,
      axleY: 0.75,
      armLength: 0.2,
      duration: 2.4,
      turns: 2,
      /** Gear turns per crank turn (smaller than 1: the big gear turns slowly). */
      gearRatio: 0.35,
    },
  },

  /** Position-driven machines (curves and ranges are level data, in src/data/). */
  machines: {
    /** A moving part's underside closer than body height + this to the floor crushes. */
    crushMargin: 0.02,
    /** The feet within this of a moving part's top ride it. */
    carryTolerance: 0.03,
    /** Jumping off a rising platform adds this share of its upward speed. */
    jumpInherit: 1,
    /** A machine's start sound plays again only after it stood still this long (s). */
    soundRest: 0.35,
    /** Crushed: the runner squashes to fit under the part (its standing height, s to squash). */
    crushVisualHeight: 1.32,
    crushSquashTime: 0.07,
    /** A steam jet shorter than this is harmless (a wisp at the nozzle). */
    minJet: 0.08,
    /** A vent shut off by its crank dies down over this long (s). */
    ventShutTime: 1.4,
  },

  /** Flood water (levels are data: LevelData.water). */
  water: {
    /** Deeper than this over the feet, the runner wades (slower). */
    wadeDepth: 0.4,
    wadeFactor: 0.78,
    /** Drowns when the water is this far above the feet (over the hood). */
    drownDepth: 1.1,
    /** How fast the level climbs to its ratchet target (units/s). */
    riseSpeed: 0.06,
  },

  death: {
    /** Falling below this y kills the runner. */
    fallY: -6,
    /** Seconds from death to respawn. The screen fades to dark over fadeOut (after a
     *  short beat of the death pose), stays dark, then fades back in after the respawn. */
    collapseTime: 1.0,
    fadeOutStart: 0.18,
    fadeOutEnd: 0.45,
    fadeIn: 0.35,
  },

  camera: {
    fov: 35,
    /** Distance from the gameplay plane and height above the runner's feet. */
    distance: 13,
    height: 2.2,
    /** How far below the camera it looks, at the runner's plane. */
    lookDown: 0.45,
    /** Follow lag (1/s): higher = tighter. Separate for x and y. */
    lagX: 3.2,
    lagY: 2.4,
    /** Leads the runner in the facing direction by this much, eased in. */
    lookAhead: 1.3,
    lookAheadLag: 1.6,
    /** Vertical dead zone: small hops don't move the camera. */
    deadZoneY: 0.5,
    /** How fast distance/height ease to a new camera zone (1/s). */
    zoneLag: 1.1,
    /** Faint idle sway (units) and its speed. */
    sway: 0.035,
    swaySpeed: 0.35,
    /** Climbs (camera zones with climbLead): how fast the upward look-ahead eases (1/s). */
    climbLeadLag: 1.4,
  },

  /**
   * The service lift that joins the zones. Arriving, the cage rises `arriveDrop` into place
   * over `arriveTime` s; leaving, it speeds up over `departTime` s to `departRise` above the
   * landing; the zone counts as finished `finishAt` s into the ride (then the fade).
   */
  lift: {
    arriveDrop: 3.4,
    arriveTime: 3.2,
    departRise: 12,
    departTime: 4.0,
    finishAt: 1.0,
    /** Stepping this far inside the cage's deck (from either end) sets it off. */
    inset: 0.35,
  },

  anim: {
    /** Distance per full walk cycle (two steps) and per full run cycle. */
    walkStride: 1.1,
    runStride: 1.6,
    /** Leg swing amplitude (radians) walking and running; knee bend on the lifting leg. */
    walkSwing: 0.5,
    runSwing: 0.85,
    walkKnee: 0.7,
    runKnee: 1.25,
    /** Back-arm swing; the lantern arm swings much less so the light stays steady. */
    armSwing: 0.55,
    lampArmSwing: 0.12,
    /** Vertical bob per step and forward lean at full run (radians). */
    bob: 0.035,
    runLean: 0.2,
    /** Seconds to flip facing (the paper-cut turn). */
    turnTime: 0.09,
    /** Joint smoothing toward each pose (1/s). Higher = snappier. */
    blend: 16,
    /** Lantern pendulum: natural frequency (1/s), damping ratio, and how hard the runner's
     *  acceleration kicks it. */
    lampFreq: 6.5,
    lampDamping: 0.18,
    lampKick: 0.045,
  },
};

export type Tuning = typeof TUNING;
