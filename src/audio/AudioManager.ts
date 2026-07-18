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

  /** Springy boing when a bounce-effect domino tips. */
  playBounce(panX = 0): void {
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    const pan = Math.max(-1, Math.min(1, panX));
    const base = 180 + Math.random() * 90;

    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(pan, t);
    panner.connect(ctx.destination);

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, t);
    master.gain.exponentialRampToValueAtTime(0.42, t + 0.008);
    master.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    master.connect(panner);

    const boing = ctx.createOscillator();
    const boingGain = ctx.createGain();
    boing.type = 'sine';
    boing.frequency.setValueAtTime(base, t);
    boing.frequency.exponentialRampToValueAtTime(base * 2.8, t + 0.06);
    boing.frequency.exponentialRampToValueAtTime(base * 0.55, t + 0.28);
    boingGain.gain.setValueAtTime(0.0001, t);
    boingGain.gain.exponentialRampToValueAtTime(0.5, t + 0.006);
    boingGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
    boing.connect(boingGain);
    boingGain.connect(master);
    boing.start(t);
    boing.stop(t + 0.45);

    const thumpSize = Math.floor(ctx.sampleRate * 0.1);
    const thumpBuf = ctx.createBuffer(1, thumpSize, ctx.sampleRate);
    const thumpData = thumpBuf.getChannelData(0);
    for (let i = 0; i < thumpSize; i++) {
      const env = Math.pow(1 - i / thumpSize, 1.6);
      thumpData[i] = (Math.random() * 2 - 1) * env;
    }
    const thump = ctx.createBufferSource();
    thump.buffer = thumpBuf;
    const thumpFilter = ctx.createBiquadFilter();
    thumpFilter.type = 'lowpass';
    thumpFilter.frequency.setValueAtTime(320, t);
    const thumpGain = ctx.createGain();
    thumpGain.gain.setValueAtTime(0.0001, t);
    thumpGain.gain.exponentialRampToValueAtTime(0.28, t + 0.004);
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    thump.connect(thumpFilter);
    thumpFilter.connect(thumpGain);
    thumpGain.connect(master);
    thump.start(t);
    thump.stop(t + 0.13);
  }

  /** Airy rising tone when a float-effect domino tips. */
  playFloat(panX = 0): void {
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    const pan = Math.max(-1, Math.min(1, panX));
    const dur = 1.4 + Math.random() * 0.8;

    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(pan, t);
    panner.connect(ctx.destination);

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, t);
    master.gain.exponentialRampToValueAtTime(0.32, t + 0.04);
    master.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    master.connect(panner);

    const rise = ctx.createOscillator();
    const riseGain = ctx.createGain();
    rise.type = 'sine';
    rise.frequency.setValueAtTime(140 + Math.random() * 60, t);
    rise.frequency.exponentialRampToValueAtTime(520 + Math.random() * 180, t + dur * 0.85);
    riseGain.gain.setValueAtTime(0.0001, t);
    riseGain.gain.exponentialRampToValueAtTime(0.28, t + 0.05);
    riseGain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    rise.connect(riseGain);
    riseGain.connect(master);
    rise.start(t);
    rise.stop(t + dur + 0.05);

    const whooshSize = Math.floor(ctx.sampleRate * dur);
    const whooshBuf = ctx.createBuffer(1, whooshSize, ctx.sampleRate);
    const whooshData = whooshBuf.getChannelData(0);
    for (let i = 0; i < whooshSize; i++) {
      const p = i / whooshSize;
      const env = p < 0.15 ? p / 0.15 : Math.pow(1 - (p - 0.15) / 0.85, 1.1);
      whooshData[i] = (Math.random() * 2 - 1) * env * 0.7;
    }
    const whoosh = ctx.createBufferSource();
    whoosh.buffer = whooshBuf;
    const whooshFilter = ctx.createBiquadFilter();
    whooshFilter.type = 'bandpass';
    whooshFilter.frequency.setValueAtTime(500 + Math.random() * 200, t);
    whooshFilter.frequency.exponentialRampToValueAtTime(2200, t + dur);
    whooshFilter.Q.setValueAtTime(0.6, t);
    const whooshGain = ctx.createGain();
    whooshGain.gain.setValueAtTime(0.0001, t);
    whooshGain.gain.exponentialRampToValueAtTime(0.18, t + 0.06);
    whooshGain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    whoosh.connect(whooshFilter);
    whooshFilter.connect(whooshGain);
    whooshGain.connect(master);
    whoosh.start(t);
    whoosh.stop(t + dur + 0.05);
  }

  /** Low hiss and rumble when a smoke-effect domino tips. */
  playSmoke(panX = 0): void {
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    const pan = Math.max(-1, Math.min(1, panX));
    const dur = 2.2 + Math.random() * 1.4;

    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(pan, t);
    panner.connect(ctx.destination);

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, t);
    master.gain.exponentialRampToValueAtTime(0.34, t + 0.08);
    master.gain.setValueAtTime(0.22, t + dur * 0.45);
    master.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    master.connect(panner);

    const hissSize = Math.floor(ctx.sampleRate * dur);
    const hissBuf = ctx.createBuffer(1, hissSize, ctx.sampleRate);
    const hissData = hissBuf.getChannelData(0);
    for (let i = 0; i < hissSize; i++) {
      const p = i / hissSize;
      const env = p < 0.12 ? p / 0.12 : Math.pow(1 - (p - 0.12) / 0.88, 0.95);
      hissData[i] = (Math.random() * 2 - 1) * env * (0.6 + Math.random() * 0.25);
    }
    const hiss = ctx.createBufferSource();
    hiss.buffer = hissBuf;
    const hissFilter = ctx.createBiquadFilter();
    hissFilter.type = 'bandpass';
    hissFilter.frequency.setValueAtTime(280 + Math.random() * 120, t);
    hissFilter.frequency.exponentialRampToValueAtTime(900, t + dur * 0.5);
    hissFilter.Q.setValueAtTime(0.5, t);
    const hissGain = ctx.createGain();
    hissGain.gain.setValueAtTime(0.0001, t);
    hissGain.gain.exponentialRampToValueAtTime(0.38, t + 0.1);
    hissGain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    hiss.connect(hissFilter);
    hissFilter.connect(hissGain);
    hissGain.connect(master);
    hiss.start(t);
    hiss.stop(t + dur + 0.05);

    const rumble = ctx.createOscillator();
    const rumbleGain = ctx.createGain();
    rumble.type = 'sine';
    rumble.frequency.setValueAtTime(55 + Math.random() * 20, t);
    rumbleGain.gain.setValueAtTime(0.0001, t);
    rumbleGain.gain.exponentialRampToValueAtTime(0.16, t + 0.12);
    rumbleGain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    rumble.connect(rumbleGain);
    rumbleGain.connect(master);
    rumble.start(t);
    rumble.stop(t + dur + 0.05);
  }

  /** Rising-falling wail when a siren-effect domino tips. */
  playSiren(panX = 0): void {
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    const pan = Math.max(-1, Math.min(1, panX));
    const dur = 1.35 + Math.random() * 0.65;
    const cycles = 2 + Math.floor(Math.random() * 2);
    const low = 380 + Math.random() * 80;
    const high = low + 420 + Math.random() * 180;

    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(pan, t);
    panner.connect(ctx.destination);

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, t);
    master.gain.exponentialRampToValueAtTime(0.42, t + 0.04);
    master.gain.setValueAtTime(0.34, t + dur * 0.7);
    master.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    master.connect(panner);

    const siren = ctx.createOscillator();
    const sirenGain = ctx.createGain();
    siren.type = 'sawtooth';
    siren.frequency.setValueAtTime(low, t);

    const segment = dur / (cycles * 2);
    for (let i = 0; i < cycles * 2; i++) {
      const segT = t + i * segment;
      const up = i % 2 === 0;
      siren.frequency.linearRampToValueAtTime(up ? high : low, segT + segment);
    }

    const sirenFilter = ctx.createBiquadFilter();
    sirenFilter.type = 'bandpass';
    sirenFilter.frequency.setValueAtTime(900, t);
    sirenFilter.Q.setValueAtTime(1.2, t);
    sirenGain.gain.setValueAtTime(0.0001, t);
    sirenGain.gain.exponentialRampToValueAtTime(0.38, t + 0.03);
    sirenGain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    siren.connect(sirenFilter);
    sirenFilter.connect(sirenGain);
    sirenGain.connect(master);
    siren.start(t);
    siren.stop(t + dur + 0.05);

    const alarm = ctx.createOscillator();
    const alarmGain = ctx.createGain();
    alarm.type = 'square';
    alarm.frequency.setValueAtTime(low * 0.55, t);
    for (let i = 0; i < cycles * 2; i++) {
      const segT = t + i * segment;
      const up = i % 2 === 0;
      alarm.frequency.linearRampToValueAtTime(up ? high * 0.55 : low * 0.55, segT + segment);
    }
    const alarmFilter = ctx.createBiquadFilter();
    alarmFilter.type = 'lowpass';
    alarmFilter.frequency.setValueAtTime(1200, t);
    alarmGain.gain.setValueAtTime(0.0001, t);
    alarmGain.gain.exponentialRampToValueAtTime(0.1, t + 0.04);
    alarmGain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    alarm.connect(alarmFilter);
    alarmFilter.connect(alarmGain);
    alarmGain.connect(master);
    alarm.start(t);
    alarm.stop(t + dur + 0.05);
  }

  /** Deep eruption rumble when a volcano-effect domino tips. */
  playVolcano(panX = 0): void {
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    const pan = Math.max(-1, Math.min(1, panX));
    const dur = 1.8 + Math.random() * 1.0;

    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(pan, t);
    panner.connect(ctx.destination);

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, t);
    master.gain.exponentialRampToValueAtTime(0.58, t + 0.02);
    master.gain.setValueAtTime(0.42, t + dur * 0.35);
    master.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    master.connect(panner);

    const boom = ctx.createOscillator();
    const boomGain = ctx.createGain();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(70 + Math.random() * 25, t);
    boom.frequency.exponentialRampToValueAtTime(24, t + dur * 0.75);
    const boomFilter = ctx.createBiquadFilter();
    boomFilter.type = 'lowpass';
    boomFilter.frequency.setValueAtTime(160, t);
    boomGain.gain.setValueAtTime(0.0001, t);
    boomGain.gain.exponentialRampToValueAtTime(0.62, t + 0.015);
    boomGain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    boom.connect(boomFilter);
    boomFilter.connect(boomGain);
    boomGain.connect(master);
    boom.start(t);
    boom.stop(t + dur + 0.05);

    const roarSize = Math.floor(ctx.sampleRate * dur);
    const roarBuf = ctx.createBuffer(1, roarSize, ctx.sampleRate);
    const roarData = roarBuf.getChannelData(0);
    for (let i = 0; i < roarSize; i++) {
      const p = i / roarSize;
      const env = p < 0.08 ? p / 0.08 : Math.pow(1 - (p - 0.08) / 0.92, 0.85);
      roarData[i] = (Math.random() * 2 - 1) * env * (Math.random() > 0.9 ? 1.35 : 1);
    }
    const roar = ctx.createBufferSource();
    roar.buffer = roarBuf;
    const roarFilter = ctx.createBiquadFilter();
    roarFilter.type = 'bandpass';
    roarFilter.frequency.setValueAtTime(180 + Math.random() * 80, t);
    roarFilter.frequency.exponentialRampToValueAtTime(520, t + dur * 0.4);
    roarFilter.Q.setValueAtTime(0.6, t);
    const roarGain = ctx.createGain();
    roarGain.gain.setValueAtTime(0.0001, t);
    roarGain.gain.exponentialRampToValueAtTime(0.45, t + 0.05);
    roarGain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    roar.connect(roarFilter);
    roarFilter.connect(roarGain);
    roarGain.connect(master);
    roar.start(t);
    roar.stop(t + dur + 0.05);
  }

  /** Sharp zap when a laser-effect domino fires. */
  playLaser(panX = 0): void {
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    const pan = Math.max(-1, Math.min(1, panX));
    const dur = 0.18 + Math.random() * 0.1;

    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(pan, t);
    panner.connect(ctx.destination);

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, t);
    master.gain.exponentialRampToValueAtTime(0.46, t + 0.004);
    master.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    master.connect(panner);

    const zap = ctx.createOscillator();
    const zapGain = ctx.createGain();
    zap.type = 'sawtooth';
    zap.frequency.setValueAtTime(1800 + Math.random() * 900, t);
    zap.frequency.exponentialRampToValueAtTime(220, t + dur);
    const zapFilter = ctx.createBiquadFilter();
    zapFilter.type = 'bandpass';
    zapFilter.frequency.setValueAtTime(2400, t);
    zapFilter.Q.setValueAtTime(2.5, t);
    zapGain.gain.setValueAtTime(0.0001, t);
    zapGain.gain.exponentialRampToValueAtTime(0.42, t + 0.003);
    zapGain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    zap.connect(zapFilter);
    zapFilter.connect(zapGain);
    zapGain.connect(master);
    zap.start(t);
    zap.stop(t + dur + 0.02);

    const snapSize = Math.floor(ctx.sampleRate * 0.06);
    const snapBuf = ctx.createBuffer(1, snapSize, ctx.sampleRate);
    const snapData = snapBuf.getChannelData(0);
    for (let i = 0; i < snapSize; i++) {
      const env = Math.pow(1 - i / snapSize, 2);
      snapData[i] = (Math.random() * 2 - 1) * env;
    }
    const snap = ctx.createBufferSource();
    snap.buffer = snapBuf;
    const snapFilter = ctx.createBiquadFilter();
    snapFilter.type = 'highpass';
    snapFilter.frequency.setValueAtTime(3000, t);
    const snapGain = ctx.createGain();
    snapGain.gain.setValueAtTime(0.0001, t);
    snapGain.gain.exponentialRampToValueAtTime(0.28, t + 0.001);
    snapGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    snap.connect(snapFilter);
    snapFilter.connect(snapGain);
    snapGain.connect(master);
    snap.start(t);
    snap.stop(t + 0.06);
  }

  /** Gentle winter wind when a snow-effect domino tips. */
  playSnow(panX = 0): void {
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    const pan = Math.max(-1, Math.min(1, panX));
    const dur = 2.4 + Math.random() * 1.2;

    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(pan, t);
    panner.connect(ctx.destination);

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, t);
    master.gain.exponentialRampToValueAtTime(0.26, t + 0.2);
    master.gain.setValueAtTime(0.18, t + dur * 0.5);
    master.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    master.connect(panner);

    const windSize = Math.floor(ctx.sampleRate * dur);
    const windBuf = ctx.createBuffer(1, windSize, ctx.sampleRate);
    const windData = windBuf.getChannelData(0);
    for (let i = 0; i < windSize; i++) {
      const p = i / windSize;
      const env = p < 0.15 ? p / 0.15 : Math.pow(1 - (p - 0.15) / 0.85, 0.9);
      windData[i] = (Math.random() * 2 - 1) * env * 0.55;
    }
    const wind = ctx.createBufferSource();
    wind.buffer = windBuf;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.setValueAtTime(900 + Math.random() * 400, t);
    windFilter.Q.setValueAtTime(0.4, t);
    const windGain = ctx.createGain();
    windGain.gain.setValueAtTime(0.0001, t);
    windGain.gain.exponentialRampToValueAtTime(0.32, t + 0.25);
    windGain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    wind.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);
    wind.start(t);
    wind.stop(t + dur + 0.05);

    const tinkle = ctx.createOscillator();
    const tinkleGain = ctx.createGain();
    tinkle.type = 'sine';
    tinkle.frequency.setValueAtTime(2200 + Math.random() * 800, t + 0.1);
    tinkleGain.gain.setValueAtTime(0.0001, t + 0.1);
    tinkleGain.gain.exponentialRampToValueAtTime(0.06, t + 0.12);
    tinkleGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    tinkle.connect(tinkleGain);
    tinkleGain.connect(master);
    tinkle.start(t + 0.1);
    tinkle.stop(t + 0.4);
  }

  /** Magnetic hum and pull when a magnet-effect domino tips. */
  playMagnet(panX = 0): void {
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    const pan = Math.max(-1, Math.min(1, panX));
    const dur = 1.6 + Math.random() * 0.8;

    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(pan, t);
    panner.connect(ctx.destination);

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, t);
    master.gain.exponentialRampToValueAtTime(0.34, t + 0.05);
    master.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    master.connect(panner);

    const hum = ctx.createOscillator();
    const humGain = ctx.createGain();
    const humLfo = ctx.createOscillator();
    const humLfoGain = ctx.createGain();
    hum.type = 'sine';
    hum.frequency.setValueAtTime(95 + Math.random() * 30, t);
    humLfo.frequency.setValueAtTime(5 + Math.random() * 3, t);
    humLfoGain.gain.setValueAtTime(18 + Math.random() * 12, t);
    humLfo.connect(humLfoGain);
    humLfoGain.connect(hum.frequency);
    humGain.gain.setValueAtTime(0.0001, t);
    humGain.gain.exponentialRampToValueAtTime(0.22, t + 0.08);
    humGain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    hum.connect(humGain);
    humGain.connect(master);
    hum.start(t);
    hum.stop(t + dur + 0.05);
    humLfo.start(t);
    humLfo.stop(t + dur + 0.05);

    const zap = ctx.createOscillator();
    const zapGain = ctx.createGain();
    zap.type = 'triangle';
    zap.frequency.setValueAtTime(420 + Math.random() * 120, t);
    zap.frequency.exponentialRampToValueAtTime(180, t + 0.35);
    zapGain.gain.setValueAtTime(0.0001, t);
    zapGain.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
    zapGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
    zap.connect(zapGain);
    zapGain.connect(master);
    zap.start(t);
    zap.stop(t + 0.42);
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

  /** Long, shimmering bell tone when a chime-effect domino tips. */
  playChime(panX = 0): void {
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    const pan = Math.max(-1, Math.min(1, panX));
    const dur = 1.8 + Math.random() * 1.1;

    const freqs = [
      523.25, 587.33, 659.25, 698.46, 783.99, 880.0, 987.77,
      1046.5, 1174.66, 1318.51, 1567.98, 1760.0,
    ];
    const freq = freqs[Math.floor(Math.random() * freqs.length)] * (0.995 + Math.random() * 0.01);

    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(pan, t);
    panner.connect(ctx.destination);

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, t);
    master.gain.exponentialRampToValueAtTime(0.34, t + 0.018);
    master.gain.setValueAtTime(0.22, t + dur * 0.25);
    master.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    master.connect(panner);

    const partials: Array<{ ratio: number; level: number; type: OscillatorType }> = [
      { ratio: 1, level: 1, type: 'sine' },
      { ratio: 2.4, level: 0.38, type: 'sine' },
      { ratio: 3.5, level: 0.16, type: 'triangle' },
      { ratio: 5.2, level: 0.07, type: 'sine' },
    ];

    for (const partial of partials) {
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = partial.type;
      osc.frequency.setValueAtTime(freq * partial.ratio, t);
      oscGain.gain.setValueAtTime(partial.level, t);
      oscGain.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.92);
      osc.connect(oscGain);
      oscGain.connect(master);
      osc.start(t);
      osc.stop(t + dur + 0.05);
    }

    // Soft strike transient
    const strikeSize = Math.floor(ctx.sampleRate * 0.06);
    const strikeBuf = ctx.createBuffer(1, strikeSize, ctx.sampleRate);
    const strikeData = strikeBuf.getChannelData(0);
    for (let i = 0; i < strikeSize; i++) {
      const env = Math.pow(1 - i / strikeSize, 2.5);
      strikeData[i] = (Math.random() * 2 - 1) * env;
    }
    const strike = ctx.createBufferSource();
    strike.buffer = strikeBuf;
    const strikeFilter = ctx.createBiquadFilter();
    strikeFilter.type = 'bandpass';
    strikeFilter.frequency.setValueAtTime(1800 + Math.random() * 1200, t);
    strikeFilter.Q.setValueAtTime(2.2, t);
    const strikeGain = ctx.createGain();
    strikeGain.gain.setValueAtTime(0.0001, t);
    strikeGain.gain.exponentialRampToValueAtTime(0.2, t + 0.003);
    strikeGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    strike.connect(strikeFilter);
    strikeFilter.connect(strikeGain);
    strikeGain.connect(master);
    strike.start(t);
    strike.stop(t + 0.06);
  }

  /** Percussive kick, snare, or hi-hat when a drum-effect domino tips. */
  playDrum(panX = 0): void {
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    const pan = Math.max(-1, Math.min(1, panX));
    const roll = Math.random();
    const kind: 'kick' | 'snare' | 'hat' =
      roll < 0.38 ? 'kick' : roll < 0.72 ? 'snare' : 'hat';

    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(pan, t);
    panner.connect(ctx.destination);

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, t);
    master.gain.exponentialRampToValueAtTime(0.52, t + 0.006);
    master.gain.exponentialRampToValueAtTime(0.0001, t + (kind === 'hat' ? 0.14 : 0.42));
    master.connect(panner);

    if (kind === 'kick') {
      const kick = ctx.createOscillator();
      const kickGain = ctx.createGain();
      kick.type = 'sine';
      kick.frequency.setValueAtTime(145 + Math.random() * 35, t);
      kick.frequency.exponentialRampToValueAtTime(48, t + 0.16);
      kickGain.gain.setValueAtTime(0.0001, t);
      kickGain.gain.exponentialRampToValueAtTime(0.9, t + 0.004);
      kickGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
      kick.connect(kickGain);
      kickGain.connect(master);
      kick.start(t);
      kick.stop(t + 0.36);

      const thumpSize = Math.floor(ctx.sampleRate * 0.08);
      const thumpBuf = ctx.createBuffer(1, thumpSize, ctx.sampleRate);
      const thumpData = thumpBuf.getChannelData(0);
      for (let i = 0; i < thumpSize; i++) {
        const env = Math.pow(1 - i / thumpSize, 1.8);
        thumpData[i] = (Math.random() * 2 - 1) * env;
      }
      const thump = ctx.createBufferSource();
      thump.buffer = thumpBuf;
      const thumpFilter = ctx.createBiquadFilter();
      thumpFilter.type = 'lowpass';
      thumpFilter.frequency.setValueAtTime(220, t);
      const thumpGain = ctx.createGain();
      thumpGain.gain.setValueAtTime(0.0001, t);
      thumpGain.gain.exponentialRampToValueAtTime(0.35, t + 0.003);
      thumpGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
      thump.connect(thumpFilter);
      thumpFilter.connect(thumpGain);
      thumpGain.connect(master);
      thump.start(t);
      thump.stop(t + 0.11);
      return;
    }

    if (kind === 'snare') {
      const body = ctx.createOscillator();
      const bodyGain = ctx.createGain();
      body.type = 'triangle';
      body.frequency.setValueAtTime(185 + Math.random() * 40, t);
      body.frequency.exponentialRampToValueAtTime(120, t + 0.08);
      bodyGain.gain.setValueAtTime(0.0001, t);
      bodyGain.gain.exponentialRampToValueAtTime(0.32, t + 0.004);
      bodyGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      body.connect(bodyGain);
      bodyGain.connect(master);
      body.start(t);
      body.stop(t + 0.18);

      const snapSize = Math.floor(ctx.sampleRate * 0.18);
      const snapBuf = ctx.createBuffer(1, snapSize, ctx.sampleRate);
      const snapData = snapBuf.getChannelData(0);
      for (let i = 0; i < snapSize; i++) {
        const env = Math.pow(1 - i / snapSize, 1.4);
        snapData[i] = (Math.random() * 2 - 1) * env;
      }
      const snap = ctx.createBufferSource();
      snap.buffer = snapBuf;
      const snapFilter = ctx.createBiquadFilter();
      snapFilter.type = 'bandpass';
      snapFilter.frequency.setValueAtTime(900 + Math.random() * 500, t);
      snapFilter.Q.setValueAtTime(0.7, t);
      const snapGain = ctx.createGain();
      snapGain.gain.setValueAtTime(0.0001, t);
      snapGain.gain.exponentialRampToValueAtTime(0.55, t + 0.003);
      snapGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      snap.connect(snapFilter);
      snapFilter.connect(snapGain);
      snapGain.connect(master);
      snap.start(t);
      snap.stop(t + 0.22);
      return;
    }

    const hatSize = Math.floor(ctx.sampleRate * 0.12);
    const hatBuf = ctx.createBuffer(1, hatSize, ctx.sampleRate);
    const hatData = hatBuf.getChannelData(0);
    for (let i = 0; i < hatSize; i++) {
      const env = Math.pow(1 - i / hatSize, 2.2);
      hatData[i] = (Math.random() * 2 - 1) * env * (Math.random() > 0.9 ? 1.25 : 1);
    }
    const hat = ctx.createBufferSource();
    hat.buffer = hatBuf;
    const hatFilter = ctx.createBiquadFilter();
    hatFilter.type = 'highpass';
    hatFilter.frequency.setValueAtTime(5200 + Math.random() * 2200, t);
    hatFilter.Q.setValueAtTime(0.5, t);
    const hatGain = ctx.createGain();
    hatGain.gain.setValueAtTime(0.0001, t);
    hatGain.gain.exponentialRampToValueAtTime(0.42, t + 0.002);
    hatGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    hat.connect(hatFilter);
    hatFilter.connect(hatGain);
    hatGain.connect(master);
    hat.start(t);
    hat.stop(t + 0.13);
  }

  /** Bright metallic steel-pan ping when a steel-drums domino tips. */
  playSteelDrums(panX = 0): void {
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    const pan = Math.max(-1, Math.min(1, panX));
    const dur = 0.55 + Math.random() * 0.45;

    const panFreqs = [
      523.25, 587.33, 659.25, 698.46, 783.99, 880.0, 987.77,
      1046.5, 1174.66, 1318.51, 1396.91, 1567.98,
    ];
    const freq = panFreqs[Math.floor(Math.random() * panFreqs.length)];

    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(pan, t);
    panner.connect(ctx.destination);

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, t);
    master.gain.exponentialRampToValueAtTime(0.38, t + 0.004);
    master.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    master.connect(panner);

    const strikeSize = Math.floor(ctx.sampleRate * 0.04);
    const strikeBuf = ctx.createBuffer(1, strikeSize, ctx.sampleRate);
    const strikeData = strikeBuf.getChannelData(0);
    for (let i = 0; i < strikeSize; i++) {
      const env = Math.pow(1 - i / strikeSize, 2.8);
      strikeData[i] = (Math.random() * 2 - 1) * env;
    }
    const strike = ctx.createBufferSource();
    strike.buffer = strikeBuf;
    const strikeFilter = ctx.createBiquadFilter();
    strikeFilter.type = 'bandpass';
    strikeFilter.frequency.setValueAtTime(2200 + Math.random() * 1200, t);
    strikeFilter.Q.setValueAtTime(2.5, t);
    const strikeGain = ctx.createGain();
    strikeGain.gain.setValueAtTime(0.0001, t);
    strikeGain.gain.exponentialRampToValueAtTime(0.35, t + 0.001);
    strikeGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
    strike.connect(strikeFilter);
    strikeFilter.connect(strikeGain);
    strikeGain.connect(master);
    strike.start(t);
    strike.stop(t + 0.05);

    const partials: Array<{ ratio: number; level: number; type: OscillatorType }> = [
      { ratio: 1, level: 1, type: 'sine' },
      { ratio: 2.15, level: 0.42, type: 'sine' },
      { ratio: 3.4, level: 0.18, type: 'triangle' },
      { ratio: 4.8, level: 0.08, type: 'sine' },
    ];

    for (const partial of partials) {
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = partial.type;
      osc.frequency.setValueAtTime(freq * partial.ratio, t);
      oscGain.gain.setValueAtTime(partial.level, t);
      oscGain.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.92);
      const partialFilter = ctx.createBiquadFilter();
      partialFilter.type = 'highpass';
      partialFilter.frequency.setValueAtTime(280, t);
      osc.connect(partialFilter);
      partialFilter.connect(oscGain);
      oscGain.connect(master);
      osc.start(t);
      osc.stop(t + dur + 0.05);
    }

    if (Math.random() < 0.28) {
      const echoT = t + 0.07 + Math.random() * 0.05;
      const echoFreq = panFreqs[Math.floor(Math.random() * panFreqs.length)];
      const echo = ctx.createOscillator();
      const echoGain = ctx.createGain();
      echo.type = 'sine';
      echo.frequency.setValueAtTime(echoFreq, echoT);
      echoGain.gain.setValueAtTime(0.0001, echoT);
      echoGain.gain.exponentialRampToValueAtTime(0.14, echoT + 0.003);
      echoGain.gain.exponentialRampToValueAtTime(0.0001, echoT + 0.35);
      echo.connect(echoGain);
      echoGain.connect(master);
      echo.start(echoT);
      echo.stop(echoT + 0.38);
    }
  }

  /** Soft click and warm hum when a light-effect domino ignites. */
  playLight(panX = 0): void {
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    const pan = Math.max(-1, Math.min(1, panX));
    const dur = 0.35 + Math.random() * 0.25;

    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(pan, t);
    panner.connect(ctx.destination);

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, t);
    master.gain.exponentialRampToValueAtTime(0.3, t + 0.015);
    master.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    master.connect(panner);

    const click = ctx.createOscillator();
    const clickGain = ctx.createGain();
    click.type = 'sine';
    click.frequency.setValueAtTime(1200 + Math.random() * 400, t);
    click.frequency.exponentialRampToValueAtTime(420, t + 0.05);
    clickGain.gain.setValueAtTime(0.0001, t);
    clickGain.gain.exponentialRampToValueAtTime(0.22, t + 0.003);
    clickGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    click.connect(clickGain);
    clickGain.connect(master);
    click.start(t);
    click.stop(t + 0.08);

    const hum = ctx.createOscillator();
    const humGain = ctx.createGain();
    hum.type = 'triangle';
    hum.frequency.setValueAtTime(180 + Math.random() * 40, t);
    humGain.gain.setValueAtTime(0.0001, t);
    humGain.gain.exponentialRampToValueAtTime(0.12, t + 0.04);
    humGain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    hum.connect(humGain);
    humGain.connect(master);
    hum.start(t);
    hum.stop(t + dur + 0.05);
  }

  /** Gentle bloops when a bubbles-effect domino tips. */
  playBubbles(panX = 0): void {
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    const pan = Math.max(-1, Math.min(1, panX));
    const count = 3 + Math.floor(Math.random() * 3);

    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(pan, t);
    panner.connect(ctx.destination);

    for (let i = 0; i < count; i++) {
      const start = t + i * (0.08 + Math.random() * 0.06);
      const bloop = ctx.createOscillator();
      const bloopGain = ctx.createGain();
      bloop.type = 'sine';
      bloop.frequency.setValueAtTime(280 + Math.random() * 220, start);
      bloop.frequency.exponentialRampToValueAtTime(120 + Math.random() * 80, start + 0.12);
      bloopGain.gain.setValueAtTime(0.0001, start);
      bloopGain.gain.exponentialRampToValueAtTime(0.16, start + 0.008);
      bloopGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
      bloop.connect(bloopGain);
      bloopGain.connect(panner);
      bloop.start(start);
      bloop.stop(start + 0.18);
    }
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

  /** Party popper swoosh when a confetti domino tips. */
  playConfetti(panX = 0): void {
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    const pan = Math.max(-1, Math.min(1, panX));
    const dur = 0.55 + Math.random() * 0.35;

    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(pan, t);
    panner.connect(ctx.destination);

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, t);
    master.gain.exponentialRampToValueAtTime(0.5, t + 0.02);
    master.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    master.connect(panner);

    const popSize = Math.floor(ctx.sampleRate * 0.12);
    const popBuf = ctx.createBuffer(1, popSize, ctx.sampleRate);
    const popData = popBuf.getChannelData(0);
    for (let i = 0; i < popSize; i++) {
      const env = Math.pow(1 - i / popSize, 2.2);
      popData[i] = (Math.random() * 2 - 1) * env;
    }
    const pop = ctx.createBufferSource();
    pop.buffer = popBuf;
    const popFilter = ctx.createBiquadFilter();
    popFilter.type = 'bandpass';
    popFilter.frequency.setValueAtTime(700 + Math.random() * 500, t);
    popFilter.Q.setValueAtTime(1.4, t);
    const popGain = ctx.createGain();
    popGain.gain.setValueAtTime(0.0001, t);
    popGain.gain.exponentialRampToValueAtTime(0.62, t + 0.008);
    popGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    pop.connect(popFilter);
    popFilter.connect(popGain);
    popGain.connect(master);
    pop.start(t);
    pop.stop(t + 0.16);

    const rustleSize = Math.floor(ctx.sampleRate * dur);
    const rustleBuf = ctx.createBuffer(1, rustleSize, ctx.sampleRate);
    const rustleData = rustleBuf.getChannelData(0);
    for (let i = 0; i < rustleSize; i++) {
      const p = i / rustleSize;
      const env = p < 0.1 ? p / 0.1 : Math.pow(1 - (p - 0.1) / 0.9, 0.9);
      rustleData[i] = (Math.random() * 2 - 1) * env * (Math.random() > 0.9 ? 1.35 : 1);
    }
    const rustle = ctx.createBufferSource();
    rustle.buffer = rustleBuf;
    const rustleFilter = ctx.createBiquadFilter();
    rustleFilter.type = 'highpass';
    rustleFilter.frequency.setValueAtTime(1400 + Math.random() * 800, t);
    rustleFilter.Q.setValueAtTime(0.5, t);
    const rustleGain = ctx.createGain();
    rustleGain.gain.setValueAtTime(0.0001, t);
    rustleGain.gain.exponentialRampToValueAtTime(0.28, t + 0.04);
    rustleGain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    rustle.connect(rustleFilter);
    rustleFilter.connect(rustleGain);
    rustleGain.connect(master);
    rustle.start(t);
    rustle.stop(t + dur + 0.05);
  }

  /** Launch whoosh plus delayed crackle when a fireworks domino tips. */
  playFirework(panX = 0): void {
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    const pan = Math.max(-1, Math.min(1, panX));
    const launchDur = 0.55 + Math.random() * 0.35;
    const burstDelay = 0.62 + Math.random() * 0.55;

    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(pan, t);
    panner.connect(ctx.destination);

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, t);
    master.gain.exponentialRampToValueAtTime(0.48, t + 0.03);
    master.gain.exponentialRampToValueAtTime(0.0001, t + launchDur + burstDelay + 0.5);
    master.connect(panner);

    const whooshSize = Math.floor(ctx.sampleRate * launchDur);
    const whooshBuf = ctx.createBuffer(1, whooshSize, ctx.sampleRate);
    const whooshData = whooshBuf.getChannelData(0);
    for (let i = 0; i < whooshSize; i++) {
      const p = i / whooshSize;
      const env = Math.pow(1 - p * 0.75, 1.3);
      whooshData[i] = (Math.random() * 2 - 1) * env;
    }
    const whoosh = ctx.createBufferSource();
    whoosh.buffer = whooshBuf;
    const whooshFilter = ctx.createBiquadFilter();
    whooshFilter.type = 'bandpass';
    whooshFilter.frequency.setValueAtTime(180 + Math.random() * 80, t);
    whooshFilter.frequency.exponentialRampToValueAtTime(1800 + Math.random() * 700, t + launchDur);
    whooshFilter.Q.setValueAtTime(0.9, t);
    const whooshGain = ctx.createGain();
    whooshGain.gain.setValueAtTime(0.0001, t);
    whooshGain.gain.exponentialRampToValueAtTime(0.42, t + 0.025);
    whooshGain.gain.exponentialRampToValueAtTime(0.0001, t + launchDur);
    whoosh.connect(whooshFilter);
    whooshFilter.connect(whooshGain);
    whooshGain.connect(master);
    whoosh.start(t);
    whoosh.stop(t + launchDur + 0.05);

    const burstT = t + burstDelay;
    const crackleSize = Math.floor(ctx.sampleRate * 0.45);
    const crackleBuf = ctx.createBuffer(1, crackleSize, ctx.sampleRate);
    const crackleData = crackleBuf.getChannelData(0);
    for (let i = 0; i < crackleSize; i++) {
      const env = Math.pow(1 - i / crackleSize, 1.5);
      crackleData[i] = (Math.random() * 2 - 1) * env * (Math.random() > 0.88 ? 1.4 : 1);
    }
    const crackle = ctx.createBufferSource();
    crackle.buffer = crackleBuf;
    const crackleFilter = ctx.createBiquadFilter();
    crackleFilter.type = 'bandpass';
    crackleFilter.frequency.setValueAtTime(500 + Math.random() * 400, burstT);
    crackleFilter.frequency.exponentialRampToValueAtTime(2200, burstT + 0.2);
    crackleFilter.Q.setValueAtTime(0.8, burstT);
    const crackleGain = ctx.createGain();
    crackleGain.gain.setValueAtTime(0.0001, burstT);
    crackleGain.gain.exponentialRampToValueAtTime(0.55, burstT + 0.01);
    crackleGain.gain.exponentialRampToValueAtTime(0.0001, burstT + 0.42);
    crackle.connect(crackleFilter);
    crackleFilter.connect(crackleGain);
    crackleGain.connect(master);
    crackle.start(burstT);
    crackle.stop(burstT + 0.45);

    const sparkle = ctx.createOscillator();
    const sparkleGain = ctx.createGain();
    sparkle.type = 'triangle';
    sparkle.frequency.setValueAtTime(900 + Math.random() * 500, burstT);
    sparkle.frequency.exponentialRampToValueAtTime(180 + Math.random() * 120, burstT + 0.35);
    sparkleGain.gain.setValueAtTime(0.0001, burstT);
    sparkleGain.gain.exponentialRampToValueAtTime(0.18, burstT + 0.008);
    sparkleGain.gain.exponentialRampToValueAtTime(0.0001, burstT + 0.38);
    sparkle.connect(sparkleGain);
    sparkleGain.connect(master);
    sparkle.start(burstT);
    sparkle.stop(burstT + 0.4);
  }
}
