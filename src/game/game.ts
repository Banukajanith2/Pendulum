import { AudioEngine } from '../audio/audio';
import type { Ambience } from '../audio/events';
import type { Input } from '../core/input';
import type { Envelope } from '../audio/level';
import { lampLevel, lampLevelFromSound } from '../props/lampCurves';
import type { PostFX } from '../render/postfx';
import type { ControlAction, ControlInput } from '../runner/controller';
import { createIntakeHall } from '../scene/intakeHall';
import type { PlayScene } from '../scene/play';
import { LiftTransition } from '../scene/transition';
import { Menus, type MenuItem } from '../ui/menus';
import { resumeTarget, slotWhere, type Carry } from './progress';
import { AutoSaves, type KeyValueStore, type SaveSlot } from './saves';
import { ZONES } from './zones';
import { DEFAULT_SETTINGS, loadSettings, saveSettings, type Settings } from './settings';

/** The game's name and tagline (the only text before the menus). */
export const TITLE = 'Pendulum';
export const TAGLINE = 'Someone has to keep it swinging.';
/** The credit under the main menu. */
export const AUTHOR = { name: 'Banuka Janith', url: 'https://banukajanith2.github.io/Portfolio/' };

type State = 'prompt' | 'intro' | 'menu' | 'playing' | 'paused' | 'transition' | 'ending';

/** What the game draws: a level, the menu's level, or the lift between zones. */
interface Drawn {
  readonly scene: PlayScene['scene'];
  readonly camera: PlayScene['camera'];
  render(alpha: number): number;
  fade(): number;
  ambience(): Ambience;
}

/** No input: the menu's runner just stands there holding the lamp. */
const STILL: ControlInput = { held: (_a: ControlAction) => false, pressed: (_a: ControlAction) => false };

/** The title sequence (seconds after the first key): water, the lamp, the scene, the title. */
const INTRO = { lamp: 1.8, open: 3.6, title: 4.6, menu: 5.6 };

function storage(): KeyValueStore | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const clock = (s: number): string => {
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
};

/**
 * The whole game around the levels: the title sequence, the main menu over a live view of
 * the Intake Hall, new game / continue / load (five autosaves), settings, pause, the
 * chapter end. (No Quit: a browser page can't close its tab.) Death needs no screen: one second of dark, then the last checkpoint.
 */
export class Game {
  readonly audio = new AudioEngine();
  readonly menus: Menus;
  readonly saves: AutoSaves;
  settings: Settings;
  /** The live menu background (a cinematic Intake Hall). */
  readonly menuScene: PlayScene;
  /** The level being played (null at the menu). */
  play: PlayScene | null = null;
  /** Which zone `play` is (index into ZONES). */
  zone = 0;
  /** The lift ride between zones (null otherwise). */
  transition: LiftTransition | null = null;
  private nextZone: { index: number; carry: Carry } | null = null;
  state: State = 'prompt';
  private stateTime = 0;
  private playFade = 0;
  private lastCheckpoint: object | null = null;
  private endAt = -1;
  /** The title lamp's sound, when it is a file: its envelope drives the flicker. */
  private introCue: { envelope: Envelope; latency: number } | null = null;

  constructor(
    private readonly input: Input,
    private readonly post: PostFX,
    start: 'intro' | 'menu' | 'play' = 'intro',
  ) {
    const store = storage();
    this.saves = new AutoSaves(store);
    this.settings = loadSettings(store);
    this.menus = new Menus((k) => this.audio.ui(k));
    this.menuScene = createIntakeHall(STILL, {
      // The first gantry over the flooded pit: no foreground pillar crosses this view, the
      // light shaft falls behind, the water fills the bottom of the screen.
      cinematic: { camX: 45.4, camY: 3.0, distance: 11.5, runnerX: 48.55, runnerY: 2.4, facing: -1 },
    });
    this.wireSound(this.menuScene);
    this.applySettings();
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('pointerdown', this.onFirstGesture);
    if (start === 'menu') this.toMenu(true);
    else if (start === 'play') this.newGame();
    else this.menus.showPrompt(true);
  }

  /** Dev and scripts: start zone `index` directly (with the earlier lamps already lit). */
  startZone(index: number): void {
    const lamps = ZONES.slice(0, index).flatMap((z) => (z.level.lamps ?? []).map((l) => l.id));
    this.startPlay(null, index, index > 0 ? { lamps, playTime: 0, deaths: 0 } : null);
  }

  // ------------------------------------------------------------------ frame

  update(dt: number): void {
    this.stateTime += dt;
    if (this.state === 'playing' && this.play) {
      const p = this.play;
      p.update(dt);
      const w = p.world;
      // Autosave each time a new checkpoint is reached.
      if (w.controller.checkpoint !== this.lastCheckpoint) {
        this.lastCheckpoint = w.controller.checkpoint;
        if (w.time > 0.5) this.autosave(false);
      }
      if (w.finished && this.endAt < 0) {
        this.endAt = this.stateTime;
        this.autosave(true);
      }
      if (this.endAt >= 0 && this.stateTime - this.endAt > 1.6) {
        if (this.zone + 1 < ZONES.length) this.startTransition();
        else this.showEnding();
      }
      this.playFade = Math.max(0, this.playFade - dt / 0.8);
    } else if (this.state === 'transition' && this.transition) {
      this.transition.update(dt);
      if (this.transition.done && this.nextZone) {
        const n = this.nextZone;
        this.startPlay(null, n.index, n.carry);
      }
    } else if (this.state !== 'paused' && this.state !== 'ending') {
      this.menuScene.update(dt);
    }
    if (this.state === 'intro') {
      const t = this.stateTime;
      if (t >= INTRO.lamp && t - dt < INTRO.lamp) {
        // Your recording if there is one (the lamp then flickers with it), else synthesis.
        this.introCue = this.audio.playCue('opening-lamp-flicker');
        if (!this.introCue) this.audio.play({ type: 'lamp', x: this.menuScene.camera.position.x });
      }
      if (t >= INTRO.title && !this.menus.isOpen) this.showMainMenu();
      if (t >= INTRO.menu) this.state = 'menu';
    }
  }

  /** The scene to draw now, its fade, and the open spot (the title's lamp). */
  frame(alpha: number): { scene: Drawn; t: number; fade: number; hole: { x: number; y: number; r: number } | null } {
    if (this.state === 'transition' && this.transition) {
      const tr = this.transition;
      const t = tr.render(alpha);
      this.audio.setBedLevel(1);
      this.audio.setAmbience(tr.ambience());
      this.menus.setHints([]);
      return { scene: tr, t, fade: tr.fade(), hole: null };
    }
    const playing = this.play && (this.state === 'playing' || this.state === 'paused' || this.state === 'ending');
    const scene = playing ? this.play! : this.menuScene;
    if (scene === this.play) scene.hintsEnabled = this.settings.hints && this.state === 'playing';
    const t = scene.render(alpha);
    let fade = scene.fade();
    let hole: { x: number; y: number; r: number } | null = null;
    if (scene === this.play) {
      fade = Math.max(fade, this.playFade);
      if (this.endAt >= 0) fade = Math.max(fade, Math.min(1, (this.stateTime - this.endAt) / 1.4));
    } else if (this.state === 'prompt' || this.state === 'intro') {
      // Black, the water comes up, one lamp ignites in the dark, then the hall fades up.
      const s = this.state === 'prompt' ? 0 : this.stateTime;
      const cue = this.introCue;
      const age = s - INTRO.lamp - (cue?.latency ?? 0);
      const lamp = s < INTRO.lamp ? 0 : cue ? lampLevelFromSound(age, s, cue.envelope.values, cue.envelope.step) : lampLevel(age, s);
      this.menuScene.lampLevel = lamp;
      this.audio.setBedLevel(Math.min(1, s / 1.5));
      fade = s < INTRO.open ? 1 : Math.max(0, 1 - (s - INTRO.open) / 1.8);
      const p = this.menuScene.lampScreen();
      hole = { x: p.x, y: p.y, r: 0.13 * Math.min(1, lamp) };
    } else {
      this.menuScene.lampLevel = 1;
      this.audio.setBedLevel(1);
    }
    this.audio.setAmbience(scene.ambience());
    if (scene === this.play && this.state === 'playing') {
      this.menus.setHints(
        scene.hints.hints.flatMap((h) => {
          const p = scene.hintScreen(h.id);
          return p ? [{ id: h.id, keys: h.keys, label: h.label, ...p }] : [];
        }),
      );
    } else this.menus.setHints([]);
    return { scene, t, fade, hole };
  }

  // ------------------------------------------------------------------ flow

  private begin(): void {
    if (this.state !== 'prompt') return;
    this.audio.start();
    this.audio.setVolume(this.settings.volume);
    this.menus.showPrompt(false);
    this.state = 'intro';
    this.stateTime = 0;
  }

  private toMenu(immediate = false): void {
    this.disposePlay();
    this.transition?.dispose();
    this.transition = null;
    this.state = 'menu';
    this.stateTime = immediate ? INTRO.menu : 0;
    this.menus.showPrompt(false);
    this.showMainMenu();
  }

  private showMainMenu(): void {
    const latest = this.saves.latest();
    const items: MenuItem[] = [];
    if (latest) items.push({ label: 'Continue', onSelect: () => this.load(latest) });
    items.push(
      { label: 'New Game', onSelect: () => this.newGame() },
      { label: 'Load Game', disabled: !latest, onSelect: () => this.showLoad() },
      { label: 'Settings', onSelect: () => this.showSettings(() => this.showMainMenu()) },
      { label: 'Controls', onSelect: () => this.showControls(() => this.showMainMenu()) },
    );
    const credit = document.createElement('div');
    const link = document.createElement('a');
    link.href = AUTHOR.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = AUTHOR.name;
    credit.append('A Game By ', link);
    this.menus.show({ layout: 'side', title: TITLE, tagline: TAGLINE, items, footer: credit });
  }

  private showLoad(): void {
    const slots = this.saves.list();
    const items: MenuItem[] = [];
    for (let i = 0; i < 5; i++) {
      const s = slots[i];
      if (!s) {
        items.push({ label: 'Empty', disabled: true });
        continue;
      }
      const where = slotWhere(s);
      const when = new Date(s.savedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
      items.push({ label: s.zoneName, sub: `${where}  ·  ${clock(s.world.playTime)} played  ·  ${when}`, onSelect: () => this.load(s) });
    }
    items.push({ label: 'Back', onSelect: () => this.showMainMenu() });
    this.menus.show({ layout: 'side', heading: 'Load Game', items, onBack: () => this.showMainMenu() });
  }

  private showSettings(back: () => void): void {
    const set = (patch: Partial<Settings>): void => {
      this.settings = { ...this.settings, ...patch };
      saveSettings(storage(), this.settings);
      this.applySettings();
    };
    const items: MenuItem[] = [
      { label: 'Volume', slider: { value: () => this.settings.volume, change: (v) => set({ volume: v }) } },
      { label: 'Brightness', slider: { value: () => (this.settings.brightness + 1) / 2, change: (v) => set({ brightness: v * 2 - 1 }) } },
      { label: 'Control hints', toggle: { value: () => this.settings.hints, change: (v) => set({ hints: v }) } },
      { label: 'Camera sway', toggle: { value: () => this.settings.sway, change: (v) => set({ sway: v }) } },
      { label: 'Fullscreen', toggle: { value: () => !!document.fullscreenElement, change: (v) => void (v ? document.documentElement.requestFullscreen?.() : document.exitFullscreen?.()) } },
      {
        label: 'Reset settings',
        onSelect: () => {
          set({ ...DEFAULT_SETTINGS });
          this.showSettings(back); // redraw with the defaults
        },
      },
      { label: 'Back', onSelect: back },
    ];
    this.menus.show({ layout: 'side', heading: 'Settings', items, onBack: back, scrim: this.play ? 'full' : 'side' });
  }

  private showControls(back: () => void): void {
    const body = document.createElement('div');
    body.className = 'keys';
    const rows: [string[], string][] = [
      [['A', 'D'], 'Move'],
      [['Shift'], 'Run'],
      [['Space'], 'Jump'],
      [['W', 'S'], 'Climb ladders'],
      [['E'], 'Use valves and levers'],
      [['Esc'], 'Pause'],
    ];
    for (const [keys, what] of rows) {
      const k = document.createElement('div');
      for (const key of keys) {
        const cap = document.createElement('span');
        cap.className = 'cap';
        cap.textContent = key;
        k.appendChild(cap);
      }
      const d = document.createElement('div');
      d.textContent = what;
      body.append(k, d);
    }
    this.menus.show({ layout: 'side', heading: 'Controls', body, items: [{ label: 'Back', onSelect: back }], onBack: back, scrim: this.play ? 'full' : 'side' });
  }

  private showPause(): void {
    this.menus.show({
      layout: 'side',
      heading: 'Paused',
      scrim: 'full',
      items: [
        { label: 'Resume', onSelect: () => this.resume() },
        { label: 'Settings', onSelect: () => this.showSettings(() => this.showPause()) },
        { label: 'Controls', onSelect: () => this.showControls(() => this.showPause()) },
        { label: 'Main Menu', onSelect: () => this.toMenu() },
      ],
      onBack: () => this.resume(),
    });
  }

  /** The chapter's end (after the last built zone): the climb so far, back to the menu. */
  private showEnding(stats?: { time: number; deaths: number; lamps: number }): void {
    if (this.state === 'ending') return;
    const w = this.play?.world;
    const s = stats ?? { time: w?.time ?? 0, deaths: w?.deaths ?? 0, lamps: w?.lamps.lit().length ?? 0 };
    this.state = 'ending';
    const body = document.createElement('div');
    const lead = document.createElement('p');
    lead.className = 'lead';
    lead.textContent = 'Below you, the lamps still burn. The climb goes on.';
    const line = document.createElement('div');
    line.className = 'stats';
    line.textContent = `${clock(s.time)} climbing  ·  ${s.deaths} ${s.deaths === 1 ? 'fall' : 'falls'}  ·  ${s.lamps} ${s.lamps === 1 ? 'lamp' : 'lamps'} lit`;
    body.append(lead, line);
    const last = ZONES[ZONES.length - 1]!.level;
    this.menus.show({ layout: 'center', heading: last.name ?? 'The climb', body, items: [{ label: 'Main Menu', onSelect: () => this.toMenu() }] });
  }

  newGame(): void {
    this.startPlay(null, 0, null);
  }

  private load(slot: SaveSlot): void {
    const r = resumeTarget(slot);
    if (r.kind === 'ending') {
      this.disposePlay();
      this.menus.hide();
      this.showEnding({ time: slot.world.playTime, deaths: slot.world.deaths, lamps: slot.world.lamps.length });
      return;
    }
    this.startPlay(r.restore ? slot : null, r.index, r.carry);
  }

  /** The level's end: ride the service lift up to the next zone. */
  private startTransition(): void {
    const w = this.play!.world;
    this.nextZone = { index: this.zone + 1, carry: { lamps: w.lamps.lit(), playTime: w.time, deaths: w.deaths } };
    this.disposePlay();
    this.transition?.dispose();
    this.transition = new LiftTransition();
    this.transition.onSound = (e) => this.audio.play(e);
    this.state = 'transition';
    this.stateTime = 0;
  }

  private startPlay(slot: SaveSlot | null, index: number, carry: Carry | null): void {
    this.disposePlay();
    this.transition?.dispose();
    this.transition = null;
    this.nextZone = null;
    this.menus.hide();
    this.menus.showPrompt(false);
    this.zone = Math.max(0, Math.min(ZONES.length - 1, index));
    const p = ZONES[this.zone]!.create(this.input);
    if (slot) p.world.restore(slot.world);
    else if (carry) p.world.carryIn(carry);
    p.afterRestore();
    this.play = p;
    this.wireSound(p);
    this.applySettings();
    this.lastCheckpoint = p.world.controller.checkpoint;
    this.endAt = -1;
    this.playFade = 1;
    this.state = 'playing';
    this.stateTime = 0;
  }

  private pause(): void {
    if (this.state !== 'playing' || this.endAt >= 0) return;
    this.state = 'paused';
    this.audio.ui('back');
    this.showPause();
  }

  private resume(): void {
    this.menus.hide();
    this.state = 'playing';
  }

  private autosave(complete: boolean): void {
    const p = this.play;
    if (!p) return;
    const w = p.world;
    const cp = w.controller.checkpoint;
    const z = ZONES[this.zone]!;
    this.saves.push({
      zone: z.id,
      zoneName: z.level.name ?? z.id,
      checkpointIndex: Math.max(0, z.level.checkpoints.indexOf(cp)),
      complete,
      savedAt: Date.now(),
      world: w.snapshot(),
    });
  }

  private disposePlay(): void {
    if (!this.play) return;
    this.play.dispose();
    this.play = null;
  }

  private applySettings(): void {
    const s = this.settings;
    this.audio.setVolume(s.volume);
    this.post.setBrightness(s.brightness);
    for (const p of [this.menuScene, this.play]) {
      if (!p) continue;
      p.swayScale = s.sway ? 1 : 0;
      p.hintsEnabled = s.hints;
    }
  }

  private wireSound(p: PlayScene): void {
    p.onSound = (e) => this.audio.play(e);
  }

  // ------------------------------------------------------------------ input

  private onFirstGesture = (): void => {
    this.audio.start();
    if (this.state === 'prompt') this.begin();
  };

  private onKey = (e: KeyboardEvent): void => {
    if (this.state === 'prompt') {
      if (e.code !== 'F3') this.begin();
      return;
    }
    if (e.code === 'Escape' && !e.repeat && this.state === 'playing') this.pause();
  };

  /** Dev (F3 panel). */
  dev = {
    lightLamps: (): void => {
      const p = this.play ?? this.menuScene;
      for (const s of p.world.lamps.slots) p.world.lamps.light(s.id, p.world.time);
    },
    resetLamps: (): void => (this.play ?? this.menuScene).world.lamps.reset(),
    startRunners: (): void => (this.play ?? this.menuScene).startFarRunners(),
    resetHints: (): void => this.play?.hints.done.clear(),
    finish: (): void => {
      if (this.play) this.play.world.finished = true;
    },
    zone: (i: number): void => this.startZone(i),
    autosave: (): void => this.autosave(false),
    clearSaves: (): void => this.saves.clear(),
    replayIntro: (): void => {
      this.introCue = null;
      this.disposePlay();
      this.menus.hide();
      this.state = 'intro';
      this.stateTime = 0;
    },
  };
}
