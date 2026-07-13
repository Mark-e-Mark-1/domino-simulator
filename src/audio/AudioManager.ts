/** Procedural domino tap using Web Audio API. */
export class AudioManager {
  private ctx: AudioContext | null = null;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  /**
   * Short wooden/plastic tap scaled by impact strength (0–1).
   * `delay` (seconds) schedules the click slightly in the future so a burst
   * of simultaneous topples becomes a rapid rattle instead of one loud pop.
   */
  playTap(impact = 0.5, panX = 0, delay = 0): void {
    const ctx = this.ensureContext();
    const t = ctx.currentTime + Math.max(0, delay);
    const strength = Math.min(1, Math.max(0.05, impact));

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(180 + strength * 320, t);
    osc.frequency.exponentialRampToValueAtTime(80, t + 0.04);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(600 + strength * 400, t);
    filter.Q.setValueAtTime(2.5, t);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.18 * strength, t + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);

    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-1, Math.min(1, panX)), t);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(panner);
    panner.connect(ctx.destination);

    osc.start(t);
    osc.stop(t + 0.07);

    // Noise burst for crisp contact
    const bufferSize = ctx.sampleRate * 0.03;
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.0001, t);
    noiseGain.gain.exponentialRampToValueAtTime(0.08 * strength, t + 0.001);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.025);
    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'highpass';
    noiseFilter.frequency.setValueAtTime(800, t);
    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(panner);
    noise.start(t);
    noise.stop(t + 0.04);
  }

  /** Initial push sound when chain starts. */
  playPush(): void {
    this.playTap(0.85, 0);
  }

  /** Low boom + crackle when the last domino falls. */
  playExplosion(panX = 0): void {
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    const pan = Math.max(-1, Math.min(1, panX));

    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(pan, t);
    panner.connect(ctx.destination);

    // Deep boom
    const boom = ctx.createOscillator();
    const boomGain = ctx.createGain();
    const boomFilter = ctx.createBiquadFilter();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(90, t);
    boom.frequency.exponentialRampToValueAtTime(28, t + 0.55);
    boomFilter.type = 'lowpass';
    boomFilter.frequency.setValueAtTime(180, t);
    boomGain.gain.setValueAtTime(0.0001, t);
    boomGain.gain.exponentialRampToValueAtTime(0.55, t + 0.01);
    boomGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    boom.connect(boomFilter);
    boomFilter.connect(boomGain);
    boomGain.connect(panner);
    boom.start(t);
    boom.stop(t + 0.75);

    // Mid thump body
    const body = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(140, t);
    body.frequency.exponentialRampToValueAtTime(45, t + 0.28);
    bodyGain.gain.setValueAtTime(0.0001, t);
    bodyGain.gain.exponentialRampToValueAtTime(0.28, t + 0.008);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    body.connect(bodyGain);
    bodyGain.connect(panner);
    body.start(t);
    body.stop(t + 0.4);

    // Noise blast / crackle
    const dur = 0.55;
    const bufferSize = Math.floor(ctx.sampleRate * dur);
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const env = Math.pow(1 - i / bufferSize, 1.6);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.setValueAtTime(900, t);
    noiseFilter.frequency.exponentialRampToValueAtTime(220, t + 0.45);
    noiseFilter.Q.setValueAtTime(0.7, t);
    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.0001, t);
    noiseGain.gain.exponentialRampToValueAtTime(0.42, t + 0.012);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(panner);
    noise.start(t);
    noise.stop(t + dur);
  }

  /** Cyclical whoosh when a spin-effect domino tips. */
  playSpin(panX = 0): void {
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    const pan = Math.max(-1, Math.min(1, panX));
    const dur = 3.8 + Math.random() * 1.2;
    const spinRate = 3.5 + Math.random() * 4;

    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(pan, t);
    panner.connect(ctx.destination);

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, t);
    master.gain.exponentialRampToValueAtTime(0.42, t + 0.02);
    master.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    master.connect(panner);

    // Rotor hum with cyclic pitch
    const hum = ctx.createOscillator();
    const humGain = ctx.createGain();
    hum.type = 'triangle';
    hum.frequency.setValueAtTime(90 + Math.random() * 40, t);
    hum.frequency.exponentialRampToValueAtTime(280 + Math.random() * 120, t + dur * 0.7);
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.setValueAtTime(spinRate, t);
    lfoGain.gain.setValueAtTime(35 + Math.random() * 25, t);
    lfo.connect(lfoGain);
    lfoGain.connect(hum.frequency);
    const humFilter = ctx.createBiquadFilter();
    humFilter.type = 'bandpass';
    humFilter.frequency.setValueAtTime(220, t);
    humFilter.Q.setValueAtTime(3.5, t);
    humGain.gain.setValueAtTime(0.0001, t);
    humGain.gain.exponentialRampToValueAtTime(0.3, t + 0.03);
    humGain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    hum.connect(humFilter);
    humFilter.connect(humGain);
    humGain.connect(master);
    hum.start(t);
    hum.stop(t + dur + 0.05);
    lfo.start(t);
    lfo.stop(t + dur + 0.05);

    // Airy whoosh with amplitude flutter
    const bufferSize = Math.floor(ctx.sampleRate * dur);
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const p = i / bufferSize;
      const env = Math.pow(1 - p * 0.75, 1.3);
      const flutter = 0.55 + 0.45 * Math.sin(i * 0.08 * spinRate);
      data[i] = (Math.random() * 2 - 1) * env * flutter;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'highpass';
    noiseFilter.frequency.setValueAtTime(400 + Math.random() * 200, t);
    noiseFilter.frequency.exponentialRampToValueAtTime(1200, t + dur * 0.6);
    noiseFilter.Q.setValueAtTime(0.8, t);
    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.0001, t);
    noiseGain.gain.exponentialRampToValueAtTime(0.28, t + 0.025);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(master);
    noise.start(t);
    noise.stop(t + dur + 0.05);
  }

  /** Soft random melodic plink when a note-effect domino tips. */
  playNote(panX = 0): void {
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    const pan = Math.max(-1, Math.min(1, panX));

    // Pentatonic-ish set across two octaves so cascades stay musical
    const freqs = [
      261.63, 293.66, 329.63, 392.0, 440.0, // C4 D4 E4 G4 A4
      523.25, 587.33, 659.25, 783.99, 880.0, // C5 D5 E5 G5 A5
    ];
    const freq = freqs[Math.floor(Math.random() * freqs.length)];

    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(pan, t);
    panner.connect(ctx.destination);

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, t);
    master.gain.exponentialRampToValueAtTime(0.28, t + 0.01);
    master.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
    master.connect(panner);

    // Fundamental
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t);
    oscGain.gain.setValueAtTime(1, t);
    osc.connect(oscGain);
    oscGain.connect(master);
    osc.start(t);
    osc.stop(t + 0.6);

    // Soft overtone for a chime-like color
    const harm = ctx.createOscillator();
    const harmGain = ctx.createGain();
    harm.type = 'triangle';
    harm.frequency.setValueAtTime(freq * 2, t);
    harmGain.gain.setValueAtTime(0.22, t);
    harmGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    harm.connect(harmGain);
    harmGain.connect(master);
    harm.start(t);
    harm.stop(t + 0.4);
  }

  /** Splashing water spray when a fountain-effect domino tips. */
  playFountain(panX = 0): void {
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    const pan = Math.max(-1, Math.min(1, panX));
    const dur = 2.6 + Math.random() * 1.0;
    const burbleRate = 5 + Math.random() * 7;

    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(pan, t);
    panner.connect(ctx.destination);

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, t);
    master.gain.exponentialRampToValueAtTime(0.48, t + 0.04);
    master.gain.setValueAtTime(0.36, t + dur * 0.55);
    master.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    master.connect(panner);

    // Initial splash burst
    const splashSize = Math.floor(ctx.sampleRate * 0.2);
    const splashBuf = ctx.createBuffer(1, splashSize, ctx.sampleRate);
    const splashData = splashBuf.getChannelData(0);
    for (let i = 0; i < splashSize; i++) {
      const env = Math.pow(1 - i / splashSize, 1.6);
      splashData[i] = (Math.random() * 2 - 1) * env;
    }
    const splash = ctx.createBufferSource();
    splash.buffer = splashBuf;
    const splashFilter = ctx.createBiquadFilter();
    splashFilter.type = 'bandpass';
    splashFilter.frequency.setValueAtTime(900 + Math.random() * 400, t);
    splashFilter.Q.setValueAtTime(1.2, t);
    const splashGain = ctx.createGain();
    splashGain.gain.setValueAtTime(0.0001, t);
    splashGain.gain.exponentialRampToValueAtTime(0.55, t + 0.012);
    splashGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    splash.connect(splashFilter);
    splashFilter.connect(splashGain);
    splashGain.connect(master);
    splash.start(t);
    splash.stop(t + 0.25);

    // Sustained spray — filtered noise with burbling amplitude
    const bufferSize = Math.floor(ctx.sampleRate * dur);
    const sprayBuf = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const sprayData = sprayBuf.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const p = i / bufferSize;
      const env = p < 0.08 ? p / 0.08 : Math.pow(1 - (p - 0.08) / 0.92, 0.85);
      const burble = 0.5 + 0.5 * Math.sin(i * 0.035 * burbleRate);
      const splat = Math.random() > 0.92 ? 1.4 : 1;
      sprayData[i] = (Math.random() * 2 - 1) * env * burble * splat;
    }
    const spray = ctx.createBufferSource();
    spray.buffer = sprayBuf;
    const sprayFilter = ctx.createBiquadFilter();
    sprayFilter.type = 'bandpass';
    sprayFilter.frequency.setValueAtTime(500 + Math.random() * 200, t);
    sprayFilter.frequency.exponentialRampToValueAtTime(1800 + Math.random() * 600, t + dur * 0.5);
    sprayFilter.frequency.exponentialRampToValueAtTime(700, t + dur);
    sprayFilter.Q.setValueAtTime(0.9, t);
    const sprayGain = ctx.createGain();
    sprayGain.gain.setValueAtTime(0.0001, t);
    sprayGain.gain.exponentialRampToValueAtTime(0.42, t + 0.05);
    sprayGain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    spray.connect(sprayFilter);
    sprayFilter.connect(sprayGain);
    sprayGain.connect(master);
    spray.start(t);
    spray.stop(t + dur + 0.05);

    // High dribble / droplet hiss
    const hissSize = Math.floor(ctx.sampleRate * dur);
    const hissBuf = ctx.createBuffer(1, hissSize, ctx.sampleRate);
    const hissData = hissBuf.getChannelData(0);
    for (let i = 0; i < hissSize; i++) {
      const p = i / hissSize;
      const env = Math.pow(1 - p * 0.9, 1.1);
      hissData[i] = (Math.random() * 2 - 1) * env * (Math.random() > 0.88 ? 1.3 : 0.7);
    }
    const hiss = ctx.createBufferSource();
    hiss.buffer = hissBuf;
    const hissFilter = ctx.createBiquadFilter();
    hissFilter.type = 'highpass';
    hissFilter.frequency.setValueAtTime(2200 + Math.random() * 800, t);
    hissFilter.Q.setValueAtTime(0.6, t);
    const hissGain = ctx.createGain();
    hissGain.gain.setValueAtTime(0.0001, t);
    hissGain.gain.exponentialRampToValueAtTime(0.18, t + 0.06);
    hissGain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    hiss.connect(hissFilter);
    hissFilter.connect(hissGain);
    hissGain.connect(master);
    hiss.start(t);
    hiss.stop(t + dur + 0.05);

    // Low gurgle undertone
    const gurgle = ctx.createOscillator();
    const gurgleGain = ctx.createGain();
    const gurgleLfo = ctx.createOscillator();
    const gurgleLfoGain = ctx.createGain();
    gurgle.type = 'sine';
    gurgle.frequency.setValueAtTime(110 + Math.random() * 40, t);
    gurgleLfo.frequency.setValueAtTime(burbleRate * 0.7, t);
    gurgleLfoGain.gain.setValueAtTime(25 + Math.random() * 20, t);
    gurgleLfo.connect(gurgleLfoGain);
    gurgleLfoGain.connect(gurgle.frequency);
    const gurgleFilter = ctx.createBiquadFilter();
    gurgleFilter.type = 'lowpass';
    gurgleFilter.frequency.setValueAtTime(280, t);
    gurgleGain.gain.setValueAtTime(0.0001, t);
    gurgleGain.gain.exponentialRampToValueAtTime(0.22, t + 0.08);
    gurgleGain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    gurgle.connect(gurgleFilter);
    gurgleFilter.connect(gurgleGain);
    gurgleGain.connect(master);
    gurgle.start(t);
    gurgle.stop(t + dur + 0.05);
    gurgleLfo.start(t);
    gurgleLfo.stop(t + dur + 0.05);
  }

  /** Missile-style whoosh when a rocket domino launches. */
  playRocketLaunch(panX = 0): void {
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    const pan = Math.max(-1, Math.min(1, panX));
    const dur = 0.65 + Math.random() * 0.25;

    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(pan, t);
    panner.connect(ctx.destination);

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, t);
    master.gain.exponentialRampToValueAtTime(0.55, t + 0.025);
    master.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    master.connect(panner);

    // Ignition thump
    const thump = ctx.createOscillator();
    const thumpGain = ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(55 + Math.random() * 25, t);
    thump.frequency.exponentialRampToValueAtTime(28, t + 0.12);
    thumpGain.gain.setValueAtTime(0.0001, t);
    thumpGain.gain.exponentialRampToValueAtTime(0.45, t + 0.008);
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    thump.connect(thumpGain);
    thumpGain.connect(master);
    thump.start(t);
    thump.stop(t + 0.16);

    // Rising rumble
    const rumble = ctx.createOscillator();
    const rumbleGain = ctx.createGain();
    rumble.type = 'sawtooth';
    rumble.frequency.setValueAtTime(80 + Math.random() * 40, t);
    rumble.frequency.exponentialRampToValueAtTime(420 + Math.random() * 180, t + dur * 0.85);
    const rumbleFilter = ctx.createBiquadFilter();
    rumbleFilter.type = 'lowpass';
    rumbleFilter.frequency.setValueAtTime(120, t);
    rumbleFilter.frequency.exponentialRampToValueAtTime(900, t + dur);
    rumbleFilter.Q.setValueAtTime(2, t);
    rumbleGain.gain.setValueAtTime(0.0001, t);
    rumbleGain.gain.exponentialRampToValueAtTime(0.22, t + 0.04);
    rumbleGain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    rumble.connect(rumbleFilter);
    rumbleFilter.connect(rumbleGain);
    rumbleGain.connect(master);
    rumble.start(t);
    rumble.stop(t + dur + 0.05);

    // Exhaust whoosh
    const bufferSize = Math.floor(ctx.sampleRate * dur);
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const p = i / bufferSize;
      const env = Math.pow(1 - p * 0.85, 1.4);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.setValueAtTime(200 + Math.random() * 80, t);
    noiseFilter.frequency.exponentialRampToValueAtTime(2200 + Math.random() * 600, t + dur);
    noiseFilter.Q.setValueAtTime(0.8, t);
    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.0001, t);
    noiseGain.gain.exponentialRampToValueAtTime(0.38, t + 0.03);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(master);
    noise.start(t);
    noise.stop(t + dur + 0.05);
  }
}
