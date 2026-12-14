// "Hydrophone": a generative underwater score, no audio files.
// Pressure rumble that darkens with depth, whale song in the twilight zone,
// sonar pings (also on click), and a slow heartbeat when the Leviathan wakes.
export class Hydrophone {
  constructor() {
    this.on = false;
    this.ctx = null;
    this.nextWhale = 0;
    this.nextPing = 0;
    this.nextBeat = 0;
  }

  init() {
    const ctx = (this.ctx = new (window.AudioContext || window.webkitAudioContext)());
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(ctx.destination);

    // long, dark reverb
    const len = ctx.sampleRate * 6;
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
    }
    this.verb = ctx.createConvolver();
    this.verb.buffer = ir;
    const wet = ctx.createGain();
    wet.gain.value = 0.9;
    this.verb.connect(wet).connect(this.master);
    this.dry = ctx.createGain();
    this.dry.gain.value = 0.6;
    this.dry.connect(this.master);

    // rumble: looping brown noise through a lowpass that closes with depth
    const nb = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const nd = nb.getChannelData(0);
    let last = 0;
    for (let i = 0; i < nd.length; i++) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      nd[i] = last * 3.5;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = nb;
    noise.loop = true;
    this.lp = ctx.createBiquadFilter();
    this.lp.type = 'lowpass';
    this.lp.frequency.value = 900;
    this.rumble = ctx.createGain();
    this.rumble.gain.value = 0.5;
    noise.connect(this.lp).connect(this.rumble);
    this.rumble.connect(this.dry);
    this.rumble.connect(this.verb);
    noise.start();

    // surface fizz (bubbles): highpassed noise
    const fizz = ctx.createBufferSource();
    const fb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const fd = fb.getChannelData(0);
    for (let i = 0; i < fd.length; i++) fd[i] = Math.random() < 0.002 ? (Math.random() * 2 - 1) : fd[i - 1] * 0.96 || 0;
    fizz.buffer = fb;
    fizz.loop = true;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1800;
    this.fizz = ctx.createGain();
    this.fizz.gain.value = 0;
    fizz.connect(hp).connect(this.fizz).connect(this.dry);
    fizz.start();

    // drone
    this.droneF = ctx.createBiquadFilter();
    this.droneF.type = 'lowpass';
    this.droneF.frequency.value = 300;
    this.drone = ctx.createGain();
    this.drone.gain.value = 0.0;
    this.droneF.connect(this.drone);
    this.drone.connect(this.dry);
    this.drone.connect(this.verb);
    this.oscs = [55, 65.4, 82.4, 110.0].map((f, i) => {
      const o = ctx.createOscillator();
      o.type = i % 2 ? 'sine' : 'triangle';
      o.frequency.value = f;
      o.detune.value = (i - 1.5) * 7;
      o.connect(this.droneF);
      o.start();
      return o;
    });
  }

  toggle() {
    if (!this.ctx) this.init();
    this.on = !this.on;
    const t = this.ctx.currentTime;
    if (this.on) this.ctx.resume();
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(this.on ? 0.85 : 0, t, this.on ? 1.5 : 0.4);
    return this.on;
  }

  whale() {
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator();
    const vib = ctx.createOscillator();
    const vg = ctx.createGain();
    const g = ctx.createGain();
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 400;
    f.Q.value = 1.2;
    o.type = 'sawtooth';
    const base = 140 + Math.random() * 120;
    o.frequency.setValueAtTime(base, t);
    o.frequency.exponentialRampToValueAtTime(base * (0.55 + Math.random() * 0.9), t + 2.6);
    o.frequency.exponentialRampToValueAtTime(base * 0.7, t + 4.2);
    vib.frequency.value = 5 + Math.random() * 2;
    vg.gain.value = 6;
    vib.connect(vg).connect(o.frequency);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.09, t + 0.9);
    g.gain.setValueAtTime(0.09, t + 3.0);
    g.gain.linearRampToValueAtTime(0, t + 4.4);
    o.connect(f).connect(g);
    g.connect(this.verb);
    g.connect(this.dry);
    o.start(t);
    vib.start(t);
    o.stop(t + 4.6);
    vib.stop(t + 4.6);
  }

  ping(gain = 0.16) {
    if (!this.ctx || !this.on) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(1480, t);
    o.frequency.exponentialRampToValueAtTime(1420, t + 1.2);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
    o.connect(g);
    g.connect(this.verb);
    g.connect(this.dry);
    o.start(t);
    o.stop(t + 1.5);
  }

  beat(gain) {
    const ctx = this.ctx, t = ctx.currentTime;
    for (const [dt, amp] of [[0, 1], [0.28, 0.7]]) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(62, t + dt);
      o.frequency.exponentialRampToValueAtTime(34, t + dt + 0.35);
      g.gain.setValueAtTime(0, t + dt);
      g.gain.linearRampToValueAtTime(gain * amp, t + dt + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.5);
      o.connect(g).connect(this.dry);
      o.start(t + dt);
      o.stop(t + dt + 0.6);
    }
  }

  update(c, vel, eye) {
    if (!this.ctx || !this.on) return;
    const t = this.ctx.currentTime;
    const av = Math.min(Math.abs(vel), 1);
    this.lp.frequency.setTargetAtTime(Math.max(900 * Math.exp(-c * 0.75), 70) + av * 600, t, 0.4);
    this.rumble.gain.setTargetAtTime(0.35 + c * 0.08 + av * 0.3, t, 0.4);
    this.fizz.gain.setTargetAtTime(Math.max(0, 1 - c * 1.2) * 0.25 + av * 0.25 * Math.max(0, 1 - c * 0.5), t, 0.3);
    this.drone.gain.setTargetAtTime(0.03 + Math.min(c / 5, 1) * 0.09, t, 1);
    this.droneF.frequency.setTargetAtTime(380 - c * 50 + eye * 300, t, 0.8);
    const pitch = Math.pow(2, -Math.min(c, 5) * 2 / 12); // sinks a whole tone per zone
    this.oscs.forEach((o, i) => o.frequency.setTargetAtTime([55, 65.4, 82.4, 110.0][i] * pitch, t, 2));

    if (c > 0.7 && c < 2.0 && t > this.nextWhale) {
      this.whale();
      this.nextWhale = t + 7 + Math.random() * 6;
    }
    if (c > 1.8 && c < 4.2 && t > this.nextPing) {
      this.ping(0.07);
      this.nextPing = t + 9 + Math.random() * 4;
    }
    if (c > 3.95 && t > this.nextBeat) {
      const w = Math.min((c - 3.95) / 0.8, 1);
      this.beat(0.18 + w * 0.35);
      this.nextBeat = t + 1.9 - w * 0.6;
    }
  }
}
