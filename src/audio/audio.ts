import type { Ambience, SoundEvent, Surface } from './events';
import { envelopeOf, levelGain, type Envelope } from './level';

/**
 * Your own sound files: anything in src/assets/sfx/ named after a sound (see the README
 * there) replaces the synthesized version. `name-2.mp3`, `name-3.mp3`... are variations,
 * picked at random. Collected at build time, so missing files cost nothing.
 */
const FILES = import.meta.glob('../assets/sfx/*.{mp3,m4a,ogg,wav}', { query: '?url', import: 'default', eager: true }) as Record<string, string>;

function sampleUrls(): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const [path, url] of Object.entries(FILES)) {
    const file = path.split('/').pop()!.replace(/\.[a-z0-9]+$/i, '').toLowerCase();
    const name = file.replace(/-\d+$/, '');
    out.set(name, [...(out.get(name) ?? []), url]);
  }
  return out;
}

/**
 * All sound is synthesized with the Web Audio API (no files): filtered noise and simple
 * oscillators shaped by envelopes. Three beds run continuously (water, room tone, machine
 * hum) and follow the scene's ambience; events (steps, drips, rungs, valves, gates...)
 * are short one-shots, panned by their x and sent to a shared reverb and a tunnel echo
 * whose level rises in enclosed spaces, so a drip in a tunnel rings and repeats.
 *
 * The context starts on the first user gesture (browser autoplay rules): call `start()`.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private reverbSend!: GainNode;
  private echoSend!: GainNode;
  private echoFeedback!: GainNode;
  private noise!: AudioBuffer;
  private waterBed!: GainNode;
  private waterFilter!: BiquadFilterNode;
  private roomBed!: GainNode;
  private machineBed!: GainNode;
  private machineOsc!: OscillatorNode;
  private steamBed!: GainNode;
  private chainBed!: GainNode;
  private volume = 0.7;
  /** Decoded sound files by name (variations in a list). */
  private readonly samples = new Map<string, AudioBuffer[]>();
  /** Per-file levelling gain (see levelGain). */
  private readonly level = new WeakMap<AudioBuffer, number>();
  /** The room bed from a file needs more gain than the synthesized drone. */
  private roomScale = 1;
  private lastRung = 0;
  private beds: { water: AudioNode; room: AudioNode[]; machine: OscillatorNode } | null = null;
  private bedLevel = 1;
  private listenerX = 0;

  get started(): boolean {
    return this.ctx !== null;
  }

  /** Creates the context and the beds. Safe to call more than once. */
  start(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = (this.ctx = new Ctx());
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(ctx.destination);
    this.sfx = ctx.createGain();
    this.sfx.connect(this.master);

    // White noise, shared by every noise voice.
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    // Reverb: a generated decaying-noise impulse (a big wet stone room).
    const reverb = ctx.createConvolver();
    const len = Math.floor(ctx.sampleRate * 2.6);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    reverb.buffer = ir;
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 0.35;
    const reverbOut = ctx.createGain();
    reverbOut.gain.value = 0.55;
    this.reverbSend.connect(reverb).connect(reverbOut).connect(this.master);

    // Echo: a darkening feedback delay, up in tunnels.
    const delay = ctx.createDelay(1);
    delay.delayTime.value = 0.21;
    const dark = ctx.createBiquadFilter();
    dark.type = 'lowpass';
    dark.frequency.value = 1800;
    this.echoFeedback = ctx.createGain();
    this.echoFeedback.gain.value = 0.3;
    this.echoSend = ctx.createGain();
    this.echoSend.gain.value = 0.2;
    this.echoSend.connect(delay);
    delay.connect(dark).connect(this.echoFeedback).connect(delay);
    dark.connect(this.reverbSend);
    dark.connect(this.master);

    // Beds.
    const water = this.loopNoise();
    this.waterFilter = ctx.createBiquadFilter();
    this.waterFilter.type = 'lowpass';
    this.waterFilter.frequency.value = 520;
    this.waterBed = ctx.createGain();
    this.waterBed.gain.value = 0;
    water.connect(this.waterFilter).connect(this.waterBed).connect(this.master);
    // A slow swell on the water.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.13;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 160;
    lfo.connect(lfoGain).connect(this.waterFilter.frequency);
    lfo.start();

    this.roomBed = ctx.createGain();
    this.roomBed.gain.value = 0;
    const roomFilter = ctx.createBiquadFilter();
    roomFilter.type = 'lowpass';
    roomFilter.frequency.value = 160;
    for (const f of [46, 69.3, 92.7]) {
      const o = ctx.createOscillator();
      o.frequency.value = f;
      o.connect(roomFilter);
      o.start();
    }
    roomFilter.connect(this.roomBed).connect(this.master);

    this.machineBed = ctx.createGain();
    this.machineBed.gain.value = 0;
    this.machineOsc = ctx.createOscillator();
    this.machineOsc.type = 'sawtooth';
    this.machineOsc.frequency.value = 52;
    const machineFilter = ctx.createBiquadFilter();
    machineFilter.type = 'lowpass';
    machineFilter.frequency.value = 260;
    this.machineOsc.connect(machineFilter).connect(this.machineBed);
    this.machineBed.connect(this.master);
    this.machineBed.connect(this.reverbSend);
    this.machineOsc.start();

    // Steam: bright hissing noise, up when a jet blows near the listener.
    this.steamBed = ctx.createGain();
    this.steamBed.gain.value = 0;
    const hiss = ctx.createBiquadFilter();
    hiss.type = 'bandpass';
    hiss.frequency.value = 3400;
    hiss.Q.value = 0.6;
    this.loopNoise().connect(hiss).connect(this.steamBed);
    this.steamBed.connect(this.master);
    this.steamBed.connect(this.reverbSend);

    // Lift chain: a metallic rattle (band noise chopped by a fast pulse).
    this.chainBed = ctx.createGain();
    this.chainBed.gain.value = 0;
    const rattle = ctx.createBiquadFilter();
    rattle.type = 'bandpass';
    rattle.frequency.value = 1900;
    rattle.Q.value = 4;
    const chop = ctx.createGain();
    chop.gain.value = 0.5;
    const pulse = ctx.createOscillator();
    pulse.type = 'square';
    pulse.frequency.value = 13;
    const depth = ctx.createGain();
    depth.gain.value = 0.5;
    pulse.connect(depth).connect(chop.gain);
    pulse.start();
    this.loopNoise().connect(rattle).connect(chop).connect(this.chainBed);
    this.chainBed.connect(this.master);
    this.chainBed.connect(this.reverbSend);
    this.chainSynth = rattle;
    this.beds = { water: this.waterFilter, room: [roomFilter], machine: this.machineOsc };
    void this.loadSamples();
  }

  /** Fetches and decodes the sound files, then swaps in any looping beds. */
  private async loadSamples(): Promise<void> {
    const ctx = this.ctx!;
    await Promise.all(
      [...sampleUrls()].map(async ([name, urls]) => {
        const buffers: AudioBuffer[] = [];
        for (const url of urls) {
          try {
            const res = await fetch(url);
            const buf = await ctx.decodeAudioData(await res.arrayBuffer());
            const channels = Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c));
            this.level.set(buf, levelGain(channels));
            buffers.push(buf);
          } catch {
            // An unreadable file: that sound stays synthesized.
          }
        }
        if (buffers.length) this.samples.set(name, buffers);
      }),
    );
    // Looping beds from files replace the synthesized ones.
    const swap = (name: string, target: GainNode, synth: AudioNode | AudioNode[]): boolean => {
      const buf = this.samples.get(name)?.[0];
      if (!buf) return false;
      for (const n of Array.isArray(synth) ? synth : [synth]) n.disconnect();
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      // Skip the MP3 encoder's padding at both ends, so the seam doesn't click.
      if (buf.duration > 1) {
        src.loopStart = 0.06;
        src.loopEnd = buf.duration - 0.06;
      }
      const g = ctx.createGain();
      g.gain.value = this.level.get(buf) ?? 1;
      src.connect(g).connect(target);
      src.start(0, src.loopStart);
      return true;
    };
    if (this.beds) {
      swap('water-bed', this.waterBed, this.beds.water);
      if (this.chainSynth) swap('lift-chain', this.chainBed, this.chainSynth);
      if (swap('room-tone', this.roomBed, this.beds.room)) this.roomScale = 4;
      if (this.samples.has('machine-hum')) {
        this.machineOsc.disconnect();
        const src = ctx.createBufferSource();
        src.buffer = this.samples.get('machine-hum')![0]!;
        src.loop = true;
        src.connect(this.machineBed);
        src.start();
        this.machineLoop = src; // its speed follows the machine (playbackRate)
      }
    }
  }

  /** The machine hum from a file, when there is one (else the oscillator). */
  private machineLoop: AudioBufferSourceNode | null = null;
  private chainSynth: AudioNode | null = null;

  /** Plays a sound file if one exists for `name`. Returns false to fall back to synthesis. */
  private sample(name: string, gain: number, pan: number, send: number, rate = 1): boolean {
    const list = this.samples.get(name);
    if (!list?.length) return false;
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    const buf = list[Math.floor(Math.random() * list.length)]!;
    src.buffer = buf;
    src.playbackRate.value = rate * (0.95 + Math.random() * 0.1); // a little life in repeats
    const g = ctx.createGain();
    g.gain.value = gain * (this.level.get(buf) ?? 1);
    src.connect(g);
    this.out(g, pan, send);
    src.start();
    return true;
  }

  setVolume(v: number): void {
    this.volume = v;
    if (this.ctx) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }

  /** Overall level of the beds (the title sequence fades the water in). */
  setBedLevel(k: number): void {
    this.bedLevel = k;
  }

  /** Shapes the beds and the echo from the scene, every frame. */
  setAmbience(a: Ambience): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    this.listenerX = a.x;
    const tc = 0.25;
    this.waterBed.gain.setTargetAtTime((0.07 + Math.min(0.08, a.depth * 0.12)) * this.bedLevel, t, tc);
    this.roomBed.gain.setTargetAtTime((0.018 + 0.03 * a.enclosed) * this.roomScale * this.bedLevel, t, tc);
    this.echoSend.gain.setTargetAtTime(0.08 + 0.32 * a.enclosed, t, tc);
    this.echoFeedback.gain.setTargetAtTime(0.18 + 0.27 * a.enclosed, t, tc);
    this.reverbSend.gain.setTargetAtTime(0.28 + 0.2 * a.enclosed, t, tc);
    this.steamBed.gain.setTargetAtTime(0.05 * Math.min(1, a.steam ?? 0) * this.bedLevel, t, 0.06);
    this.chainBed.gain.setTargetAtTime(0.07 * Math.min(1, a.lift ?? 0) * this.bedLevel, t, 0.1);
    const m = Math.min(1, a.machine);
    this.machineBed.gain.setTargetAtTime(0.09 * m * this.bedLevel, t, 0.08);
    if (this.machineLoop) this.machineLoop.playbackRate.setTargetAtTime(0.85 + 0.35 * m, t, 0.1);
    else this.machineOsc.frequency.setTargetAtTime(48 + 26 * m, t, 0.1);
  }

  /** One-shot sound for a scene event. */
  play(e: SoundEvent): void {
    if (!this.ctx) return;
    const x = 'x' in e ? e.x : this.listenerX;
    const dx = x - this.listenerX;
    const pan = Math.max(-0.8, Math.min(0.8, dx / 9));
    const near = 1 / (1 + Math.abs(dx) / 7);
    if (this.playFile(e, near, pan)) return;
    switch (e.type) {
      case 'step':
        return this.step(e.surface, (e.run ? 1.3 : 1) * near, pan);
      case 'land':
        return this.step(e.surface, (1.4 + e.impact * 1.6) * near, pan, true);
      case 'rung':
        this.tone(880 + Math.random() * 60, 860, 'sine', 0.28, 0.05 * near, pan, 0.5);
        this.tone(310, 240, 'triangle', 0.06, 0.07 * near, pan, 0.2);
        return;
      case 'splash':
        this.noiseVoice(e.big ? 0.9 : 0.45, 'lowpass', 2600, 280, 0.7, (e.big ? 0.5 : 0.25) * near, pan, 0.01, 0.5);
        return;
      case 'drip': {
        // A single bright plink with a long tail: most of it goes to the echo and reverb.
        const f = 1300 + Math.random() * 500;
        this.tone(f, f * 0.55, 'sine', 0.09, 0.09 * near, pan, 1.0, 0.004);
        return;
      }
      case 'valve':
        return this.valve(e.duration, near, pan);
      case 'lever':
        this.noiseVoice(0.16, 'lowpass', 500, 300, 1, 0.25 * near, pan, 0.003, 0.3);
        this.tone(150, 110, 'triangle', 0.22, 0.12 * near, pan, 0.4);
        return;
      case 'gate':
        return this.gate(e.duration, near, pan);
      case 'thud':
        this.tone(72, 38, 'sine', 0.55, 0.45 * near, pan, 0.6);
        this.noiseVoice(0.25, 'lowpass', 300, 120, 0.8, 0.3 * near, pan, 0.003, 0.6);
        return;
      case 'lamp':
        this.noiseVoice(0.7, 'lowpass', 900, 220, 0.7, 0.08, pan, 0.08, 0.3);
        this.tone(220, 216, 'sine', 1.4, 0.025, pan, 0.6, 0.3);
        return;
      case 'rush':
        // Far off and long: a low swell of water pouring away, mostly reverb.
        this.noiseVoice(5.5, 'lowpass', 300, 900, 0.5, 0.16, pan * 0.4, 1.6, 1.2);
        this.noiseVoice(4.0, 'bandpass', 600, 260, 0.8, 0.07, pan * 0.4, 1.2, 1.0);
        return;
      case 'liftStart':
        this.tone(140, 90, 'triangle', 0.35, 0.16, 0, 0.5);
        this.noiseVoice(0.4, 'bandpass', 1800, 900, 2, 0.12, 0, 0.004, 0.4);
        return;
      case 'liftStop':
        this.tone(70, 40, 'sine', 0.7, 0.4, 0, 0.6);
        this.tone(620, 600, 'triangle', 0.5, 0.05, 0, 0.6);
        this.noiseVoice(0.35, 'lowpass', 900, 200, 0.8, 0.25, 0, 0.003, 0.5);
        return;
      case 'death':
        if (e.cause === 'drown') this.noiseVoice(1.0, 'lowpass', 2400, 200, 0.7, 0.5, pan, 0.01, 0.6);
        else this.tone(80, 40, 'sine', 0.6, 0.4, pan, 0.6);
        return;
      case 'respawn':
        this.tone(196, 196, 'sine', 1.2, 0.025, 0, 0.6, 0.4);
        return;
    }
  }

  /** Your files first: the name each event looks for (see src/assets/sfx/README.md). */
  private playFile(e: SoundEvent, near: number, pan: number): boolean {
    // Every file is levelled to the same loudness on load; these gains are the mix.
    switch (e.type) {
      case 'step': {
        const k = (e.run ? 0.62 : 0.5) * near;
        // Wading reuses the water steps, slower and heavier, when there is no wade file.
        if (e.surface === 'wade') return this.sample('step-wade', k, pan, 0.3) || this.sample('step-water', k * 1.25, pan, 0.3, 0.82);
        return this.sample(`step-${e.surface}`, k, pan, 0.3);
      }
      case 'land': {
        const k = (0.65 + 0.35 * e.impact) * near;
        const step = e.surface === 'wade' ? 'step-water' : `step-${e.surface}`;
        return this.sample(`land-${e.surface}`, k, pan, 0.35) || this.sample(step, k, pan, 0.35, 0.88);
      }
      case 'rung': {
        // Each recording is a whole hand-and-foot step: space them out on fast climbs.
        const now = this.ctx!.currentTime;
        if (this.samples.has('rung') && now - this.lastRung < 0.3) return true;
        this.lastRung = now;
        return this.sample('rung', 0.5 * near, pan, 0.35);
      }
      case 'splash':
        return this.sample('splash', near, pan, 0.5);
      case 'drip':
        // The recordings carry their own reverb: little extra echo.
        return this.sample('drip', 0.45 * near, pan, 0.15);
      case 'valve':
        return this.sample('valve', 0.7 * near, pan, 0.4);
      case 'lever':
        return this.sample('lever', 0.6 * near, pan, 0.4);
      case 'gate':
        return this.sample('gate', 0.8 * near, pan, 0.5);
      case 'thud':
        return this.sample('press-thud', 0.8 * near, pan, 0.6);
      case 'lamp':
        return this.sample('lamp', 0.8, pan, 0.5);
      case 'rush':
        return this.sample('water-rush', 0.7, pan * 0.4, 1.0);
      case 'liftStart':
        return this.sample('lift-start', 0.7, 0, 0.5);
      case 'liftStop':
        return this.sample('lift-stop', 0.8, 0, 0.6);
      case 'death':
        return this.sample(e.cause === 'drown' ? 'drown' : 'death', 0.9, pan, 0.6) || (e.cause === 'drown' && this.sample('splash', 1, pan, 0.6));
      case 'respawn':
        return this.sample('respawn', 0.6, 0, 0.5);
    }
  }

  /**
   * Plays a timed cue (the title's lamp): from its first audible sample, now. Returns its
   * envelope and the output latency (so a visual can follow it in step), or null when
   * there is no such file.
   */
  playCue(name: string, gain = 0.9): { envelope: Envelope; latency: number } | null {
    const buf = this.samples.get(name)?.[0];
    const ctx = this.ctx;
    if (!buf || !ctx) return null;
    let env = this.envelopes.get(buf);
    if (!env) {
      env = envelopeOf(Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c)), buf.sampleRate);
      this.envelopes.set(buf, env);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = gain * (this.level.get(buf) ?? 1);
    src.connect(g);
    this.out(g, 0, 0.3);
    src.start(0, env.onset);
    return { envelope: env, latency: (ctx.baseLatency || 0) + ((ctx as AudioContext & { outputLatency?: number }).outputLatency || 0) };
  }

  private readonly envelopes = new WeakMap<AudioBuffer, Envelope>();

  /** Quiet menu ticks. */
  ui(kind: 'move' | 'select' | 'back'): void {
    if (!this.ctx) return;
    if (this.sample(`ui-${kind}`, 0.6, 0, 0.2)) return;
    if (kind === 'move') this.tone(660, 650, 'sine', 0.06, 0.025, 0, 0.3, 0.003);
    else if (kind === 'select') this.tone(440, 660, 'sine', 0.16, 0.035, 0, 0.4, 0.005);
    else this.tone(520, 380, 'sine', 0.14, 0.03, 0, 0.4, 0.005);
  }

  // ------------------------------------------------------------------ voices

  private step(surface: Surface, k: number, pan: number, landing = false): void {
    const len = landing ? 1.6 : 1;
    switch (surface) {
      case 'water':
        this.noiseVoice(0.13 * len, 'bandpass', 1500 + Math.random() * 500, 700, 1.2, 0.16 * k, pan, 0.006, 0.25);
        this.noiseVoice(0.1 * len, 'lowpass', 420, 300, 0.7, 0.1 * k, pan, 0.004, 0.2);
        return;
      case 'wade':
        this.noiseVoice(0.38 * len, 'bandpass', 800 + Math.random() * 300, 380, 0.8, 0.26 * k, pan, 0.05, 0.3);
        return;
      case 'metal': {
        const f = 380 + Math.random() * 120;
        this.tone(f, f * 0.4, 'triangle', 0.09, 0.1 * k, pan, 0.3);
        this.tone(1700 + Math.random() * 300, 1650, 'sine', 0.22, 0.012 * k, pan, 0.6);
        this.noiseVoice(0.03, 'highpass', 3000, 3000, 0.7, 0.05 * k, pan, 0.001, 0.2);
        return;
      }
      case 'stone':
        this.noiseVoice(0.08 * len, 'lowpass', 280, 160, 0.9, 0.28 * k, pan, 0.002, 0.25);
        this.noiseVoice(0.03, 'bandpass', 1300, 1300, 1, 0.035 * k, pan, 0.001, 0.2);
        return;
    }
  }

  private valve(duration: number, near: number, pan: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // A rusty squeal that rises and falls with each pull of the wheel.
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(480, t);
    const vib = ctx.createOscillator();
    vib.frequency.value = 6;
    const vibGain = ctx.createGain();
    vibGain.gain.value = 35;
    vib.connect(vibGain).connect(o.frequency);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 950;
    bp.Q.value = 7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    const pulls = Math.max(2, Math.round(duration / 0.55));
    for (let i = 0; i < pulls; i++) {
      const s = t + (i * duration) / pulls;
      g.gain.linearRampToValueAtTime(0.028 * near, s + 0.12);
      g.gain.linearRampToValueAtTime(0.004, s + (duration / pulls) * 0.9);
      o.frequency.linearRampToValueAtTime(520 + (i % 2) * 70, s + 0.2);
    }
    g.gain.linearRampToValueAtTime(0, t + duration);
    o.connect(bp).connect(g);
    this.out(g, pan, 0.4);
    o.start(t);
    vib.start(t);
    o.stop(t + duration + 0.1);
    vib.stop(t + duration + 0.1);
    this.noiseVoice(0.12, 'lowpass', 600, 400, 1, 0.15 * near, pan, 0.002, 0.3);
  }

  private gate(duration: number, near: number, pan: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Grinding steel: low noise and a rough low tone, swelling then settling, a clunk.
    const src = this.loopNoise();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 220;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.32 * near, t + 0.4);
    g.gain.linearRampToValueAtTime(0.22 * near, t + duration * 0.8);
    g.gain.linearRampToValueAtTime(0, t + duration);
    src.connect(lp).connect(g);
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(38, t);
    o.frequency.linearRampToValueAtTime(46, t + duration);
    const og = ctx.createGain();
    og.gain.value = 0.25;
    o.connect(og).connect(lp);
    this.out(g, pan, 0.5);
    o.start(t);
    o.stop(t + duration + 0.1);
    src.stop(t + duration + 0.1);
    const end = ctx.currentTime + duration;
    this.tone(90, 50, 'sine', 0.4, 0.3 * near, pan, 0.6, 0.003, end);
  }

  private loopNoise(): AudioBufferSourceNode {
    const src = this.ctx!.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    src.loopStart = Math.random();
    src.start();
    return src;
  }

  /** A filtered noise burst whose filter sweeps from f0 to f1. */
  private noiseVoice(dur: number, type: BiquadFilterType, f0: number, f1: number, q: number, gain: number, pan: number, attack: number, send: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g);
    this.out(g, pan, send);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.05);
  }

  /** An oscillator gliding f0 → f1 with a fast attack and exponential decay. */
  private tone(f0: number, f1: number, type: OscillatorType, dur: number, gain: number, pan: number, send: number, attack = 0.002, at?: number): void {
    const ctx = this.ctx!;
    const t = at ?? ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    this.out(g, pan, send);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  /** Routes a voice: panned to the mix, and sent to the echo and the reverb. */
  private out(node: AudioNode, pan: number, send: number): void {
    const ctx = this.ctx!;
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    node.connect(p).connect(this.sfx);
    if (send > 0) {
      const s = ctx.createGain();
      s.gain.value = send;
      node.connect(s);
      s.connect(this.echoSend);
      s.connect(this.reverbSend);
    }
  }
}
