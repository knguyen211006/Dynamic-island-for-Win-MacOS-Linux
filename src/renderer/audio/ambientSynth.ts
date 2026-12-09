export type AmbientChannel = 'rain' | 'fire' | 'brown' | 'cafe';

interface ChannelNodes {
  gain: GainNode;
  source: AudioBufferSourceNode;
}

class AmbientSoundEngine {
  private ctx: AudioContext | null = null;
  private channels = new Map<AmbientChannel, ChannelNodes>();
  private levels: Record<AmbientChannel, number> = {
    rain: 0,
    fire: 0,
    brown: 0,
    cafe: 0,
  };

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext, type: AmbientChannel): AudioBuffer {
    const length = ctx.sampleRate * 4;
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);

    for (let ch = 0; ch < 2; ch++) {
      const out = buffer.getChannelData(ch);
      let lastOut = 0;
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        if (type === 'brown') {
          lastOut = (lastOut + 0.02 * white) / 1.02;
          out[i] = lastOut * 3.1;
        } else if (type === 'rain') {
          b0 = 0.997 * b0 + white * 0.029;
          b1 = 0.985 * b1 + white * 0.032;
          b2 = 0.95 * b2 + white * 0.048;
          const drop = Math.random() > 0.9994 ? (Math.random() - 0.5) * 0.65 : 0;
          out[i] = (b0 + b1 + b2 + white * 0.08) * 0.55 + drop;
        } else if (type === 'fire') {
          lastOut = (lastOut + 0.035 * white) / 1.035;
          const crackle = Math.random() > 0.9988 ? (Math.random() * 2 - 1) * 0.85 : 0;
          out[i] = lastOut * 2.4 + crackle * 0.45;
        } else {
          // Warm cafe murmur envelope
          b0 = 0.992 * b0 + white * 0.04;
          const swell = 0.72 + 0.28 * Math.sin((i / ctx.sampleRate) * (1.2 + ch * 0.35));
          out[i] = b0 * 2.1 * swell;
        }
      }
    }
    return buffer;
  }

  public setLevel(channel: AmbientChannel, volume0to100: number): void {
    const clamped = Math.max(0, Math.min(100, Math.round(volume0to100)));
    this.levels[channel] = clamped;

    if (clamped === 0) {
      const existing = this.channels.get(channel);
      if (existing && this.ctx) {
        existing.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
        setTimeout(() => {
          if (this.levels[channel] === 0) {
            try {
              existing.source.stop();
              existing.source.disconnect();
            } catch {
              // Ignore already stopped
            }
            this.channels.delete(channel);
          }
        }, 260);
      }
      return;
    }

    const ctx = this.ensureContext();
    let node = this.channels.get(channel);
    if (!node) {
      const source = ctx.createBufferSource();
      source.buffer = this.createNoiseBuffer(ctx, channel);
      source.loop = true;

      const filter = ctx.createBiquadFilter();
      if (channel === 'rain') {
        filter.type = 'bandpass';
        filter.frequency.value = 1450;
        filter.Q.value = 0.55;
      } else if (channel === 'fire') {
        filter.type = 'lowpass';
        filter.frequency.value = 620;
      } else if (channel === 'brown') {
        filter.type = 'lowpass';
        filter.frequency.value = 340;
      } else {
        filter.type = 'bandpass';
        filter.frequency.value = 520;
        filter.Q.value = 0.9;
      }

      const gain = ctx.createGain();
      gain.gain.value = 0.001;
      source.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      source.start();

      node = { gain, source };
      this.channels.set(channel, node);
    }

    const targetGain = (clamped / 100) * 0.32;
    node.gain.gain.setTargetAtTime(targetGain, ctx.currentTime, 0.08);
  }

  public getLevels(): Record<AmbientChannel, number> {
    return { ...this.levels };
  }

  public stopAll(): void {
    (['rain', 'fire', 'brown', 'cafe'] as AmbientChannel[]).forEach((ch) => this.setLevel(ch, 0));
  }

  public playClickTone(enabled: boolean): void {
    if (!enabled) return;
    try {
      const ctx = this.ensureContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(640, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(420, ctx.currentTime + 0.04);
      gain.gain.setValueAtTime(0.035, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.045);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.05);
    } catch {
      // Ignore audio gesture restrictions
    }
  }

  public playChime(): void {
    try {
      const ctx = this.ensureContext();
      const notes = [587.33, 880, 1174.66]; // D5 -> A5 -> D6 soft harmonic chime
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = ctx.currentTime + idx * 0.14;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(0.09, start + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.55);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.58);
      });
    } catch {
      // Ignore audio errors
    }
  }
}

export const ambientSynth = new AmbientSoundEngine();
