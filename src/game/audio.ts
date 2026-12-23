export type ClubAudio = {
  unlock: () => void;
  setVolume: (v: number) => void;
  cue: (power: number) => void;
  collide: (speed: number) => void;
  rail: (speed: number) => void;
  pocket: () => void;
  win: () => void;
  lose: () => void;
};

export function createAudio(): ClubAudio {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let noiseBuf: AudioBuffer | null = null;
  let volume = 0.8;

  function ensure(): AudioContext | null {
    try {
      if (!ctx || !master) {
        const host = window as Window & { webkitAudioContext?: typeof AudioContext };
        const AC = window.AudioContext || host.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC({ latencyHint: "interactive" });
        master = ctx.createGain();
        master.gain.value = volume * volume;
        const soften = ctx.createBiquadFilter();
        soften.type = "lowpass";
        soften.frequency.value = 4600;
        soften.Q.value = 0.5;
        master.connect(soften);
        soften.connect(ctx.destination);
      }
      if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
      return ctx;
    } catch {
      return null;
    }
  }

  function env(attack: number, dur: number, peak: number, when = 0) {
    const c = ensure();
    if (!c || !master) return null;
    const g = c.createGain();
    g.connect(master);
    const t = c.currentTime + Math.max(0, when);
    const a = Math.max(0.0015, attack);
    const d = Math.max(a + 0.008, dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, Math.min(0.3, peak)), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    return { c, g, t, d };
  }

  function burst(
    dur: number,
    peak: number,
    freq: number,
    q: number,
    kind: BiquadFilterType,
    when = 0,
    attack = 0.002,
    slide = 0,
  ) {
    try {
      const e = env(attack, dur, peak, when);
      if (!e) return;
      const { c, g, t, d } = e;
      if (!noiseBuf || noiseBuf.sampleRate !== c.sampleRate) {
        noiseBuf = c.createBuffer(1, Math.floor(c.sampleRate * 0.25), c.sampleRate);
        const data = noiseBuf.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      }
      const src = c.createBufferSource();
      src.buffer = noiseBuf;
      const f = c.createBiquadFilter();
      f.type = kind;
      const f0 = Math.max(50, freq);
      f.frequency.setValueAtTime(f0, t);
      if (slide) f.frequency.exponentialRampToValueAtTime(Math.max(50, f0 + slide), t + d * 0.9);
      f.Q.value = q;
      src.connect(f);
      f.connect(g);
      const span = Math.max(0, noiseBuf.duration - d - 0.01);
      src.start(t, span > 0 ? Math.random() * span : 0);
      src.stop(t + d);
    } catch {
      /* missing context or node */
    }
  }

  function tone(freq: number, dur: number, peak: number, slide = 0, when = 0, attack = 0.008) {
    try {
      const e = env(attack, dur, peak, when);
      if (!e) return;
      const { c, g, t, d } = e;
      const o = c.createOscillator();
      o.type = "sine";
      const f0 = Math.max(48, freq);
      o.frequency.setValueAtTime(f0, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(48, f0 + slide), t + d * 0.85);
      o.connect(g);
      o.start(t);
      o.stop(t + d);
    } catch {
      /* missing context or node */
    }
  }

  return {
    unlock() {
      ensure();
    },
    setVolume(v: number) {
      volume = Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
      try {
        if (master && ctx) master.gain.setTargetAtTime(volume * volume, ctx.currentTime, 0.03);
      } catch {
        /* ignore */
      }
    },
    cue(power: number) {
      const p = Math.max(0, Math.min(1, Number.isFinite(power) ? power : 0));
      const f = 206 - p * 40;
      burst(0.02, 0.045 + p * 0.07, 880 + p * 260, 1.05, "bandpass");
      tone(f, 0.05 + p * 0.04, 0.03 + p * 0.14, -26 - p * 12, 0, 0.004);
      tone(f * 2, 0.032 + p * 0.016, 0.016 + p * 0.04, -18, 0, 0.003);
    },
    collide(speed: number) {
      const s = Math.max(0, Number.isFinite(speed) ? speed : 0);
      const amp = Math.min(0.24, 0.038 + s * 0.038);
      burst(0.034, amp, 2400 + Math.min(500, s * 70), 0.6, "bandpass", 0, 0.0015);
    },
    rail(speed: number) {
      const s = Math.max(0, Number.isFinite(speed) ? speed : 0);
      const amp = Math.min(0.14, 0.026 + s * 0.018);
      burst(0.015, amp * 0.85, 190, 0.4, "lowpass");
      tone(124, 0.02, amp * 0.65, -18, 0, 0.003);
    },
    pocket() {
      burst(0.07, 0.05, 380, 0.45, "lowpass", 0, 0.008, -230);
      tone(148, 0.11, 0.08, -12, 0.062, 0.014);
    },
    win() {
      tone(392, 0.15, 0.07, 0, 0, 0.018);
      tone(523.25, 0.19, 0.08, 0, 0.12, 0.02);
    },
    lose() {
      tone(220, 0.3, 0.05, -64, 0, 0.024);
    },
  };
}
