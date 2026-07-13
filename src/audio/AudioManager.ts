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
}
