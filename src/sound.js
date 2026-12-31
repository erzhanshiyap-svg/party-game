// Процедурный звук: всё синтезируется на лету через Web Audio, без файлов.
const Sound = (() => {
  let ac, out, wet, buf, wind, off = false; const lastAt = {};
  function init() {
    try { if (!ac) {
      ac = new (window.AudioContext || window.webkitAudioContext)(); out = ac.createGain(); out.gain.value = .8; out.connect(ac.destination);
      buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const n = ac.sampleRate * 1.8, ir = ac.createBuffer(2, n, ac.sampleRate); for (let c = 0; c < 2; c++) { const x = ir.getChannelData(c); for (let i = 0; i < n; i++) x[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3; }
      const cv = ac.createConvolver(); cv.buffer = ir; wet = ac.createGain(); wet.gain.value = .35; wet.connect(cv).connect(out);
    } ac.resume(); } catch {} return ac;
  }
  const env = (g, t, v, a, d) => { g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); };
  function noise(t, d, v, type, f0, f1, q = 1, a = .005) { const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = buf; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + d); env(g, t, v, a, d); s.connect(f).connect(g); g.connect(out); g.connect(wet); s.start(t, Math.random()); s.stop(t + d + a + .05); }
  function tone(t, d, v, type, f0, f1, a = .004) { const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + d); env(g, t, v, a, d); o.connect(g); g.connect(out); g.connect(wet); o.start(t); o.stop(t + d + a + .05); }
  const r = (a, b) => a + Math.random() * (b - a);
  const lib = {
    boom: t => { noise(t, 1.5, .9, 'lowpass', 2600, 60, .7); noise(t, .12, .6, 'highpass', 1800, 900); tone(t, .9, .9, 'sine', 120, 28); for (let i = 0; i < 7; i++) noise(t + r(.25, 1.3), .08, .12, 'bandpass', r(900, 3200), 500, 3); },
    splash: t => { noise(t, .35, .3, 'bandpass', 1500, 380, 1.2); for (let i = 0; i < 4; i++) tone(t + i * .05, .1, .1, 'sine', r(300, 500), r(700, 1100)); },
    bubble: t => tone(t, r(.05, .1), .07, 'sine', r(220, 420), r(600, 1000)),
    creak: t => { for (let i = 0; i < 9; i++) noise(t + i * r(.035, .07), .05, .16, 'bandpass', r(260, 520), r(200, 420), 9); },
    spell: t => { noise(t, .7, .16, 'bandpass', 700, 6500, 1.5, .1); [0, 4, 7, 12, 16].forEach((s, i) => tone(t + i * .055, .7, .09, 'sine', 523 * 2 ** (s / 12), 524 * 2 ** (s / 12))); },
    thud: t => { tone(t, .22, .4, 'sine', 110, 42); noise(t, .12, .2, 'lowpass', 700, 120); },
    zap: t => { noise(t, .9, .45, 'bandpass', 5200, 260, .8); tone(t, .5, .16, 'sawtooth', 900, 60); tone(t, .7, .6, 'sine', 90, 32); },
    crackle: t => noise(t, r(.03, .09), .05, 'highpass', r(2500, 6000), 2000, 1),
    clank: t => [1, 2.76, 5.4, 8.9].forEach((m, i) => tone(t, .7 / (i + 1), .15 / (i + 1), 'sine', 430 * m, 428 * m)),
    flutter: t => noise(t, .05, .035, 'bandpass', 2600, 1700, 2),
    catch: t => { tone(t, .16, .2, 'triangle', 880, 1760); tone(t + .05, .3, .12, 'sine', 1760, 1770); },
    pop: t => tone(t, .07, .2, 'triangle', r(280, 380), 720),
  };
  function ambient() { // ветер за окнами: шум через медленно плывущий фильтр
    if (!ac || wind) return; const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), l = ac.createOscillator(), lg = ac.createGain(); wind = g;
    s.buffer = buf; s.loop = true; f.type = 'bandpass'; f.frequency.value = 340; f.Q.value = 1.4; l.frequency.value = .09; lg.gain.value = 190; l.connect(lg).connect(f.frequency); g.gain.value = .045; s.connect(f).connect(g).connect(out); s.start(); l.start();
  }
  return { init, ambient, mute(v) { off = v; if (out) out.gain.setTargetAtTime(v ? 0 : .8, ac.currentTime, .05); },
    play(n) { if (!ac || off || ac.state !== 'running') return; const t = ac.currentTime; if (t - (lastAt[n] || -1) < (n === 'bubble' ? .05 : .03)) return; lastAt[n] = t; lib[n]?.(t); } };
})();
