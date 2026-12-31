// Лёгкая 2D-графика для телефонов: многослойный снег, искры, снитч с инерцией и кипящий котёл.
const Juice = (() => {
  const TAU = Math.PI * 2, R = Math.random, rr = (a, b) => a + R() * (b - a), damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const fit = c => { const d = Math.min(devicePixelRatio || 1, 2), w = c.clientWidth, h = c.clientHeight; if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); } const g = c.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); return [g, w, h]; };
  // Готовые пятна света: рисовать картинку в разы дешевле, чем градиент на каждую искру.
  const glows = {}; const glow = col => glows[col] ||= (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), l = g.createRadialGradient(32, 32, 0, 32, 32, 32); l.addColorStop(0, '#fff'); l.addColorStop(.2, col); l.addColorStop(1, 'transparent'); g.fillStyle = l; g.globalAlpha = .95; g.fillRect(0, 0, 64, 64); return c; })();
  const loop = f => { let last = performance.now(); const t = now => { const dt = Math.min(.05, (now - last) / 1000); last = now; if (f(dt, now / 1000) !== false) requestAnimationFrame(t); }; requestAnimationFrame(t); };

  /* искры поверх всего и тряска */
  let fx, ps = [], running = false, trauma = 0;
  function run() { if (running) return; running = true; loop((dt, t) => {
    const [g, w, h] = fit(fx); g.clearRect(0, 0, w, h); g.globalCompositeOperation = 'lighter';
    for (let i = ps.length; i--;) { const p = ps[i]; if ((p.life -= dt) <= 0) { ps.splice(i, 1); continue; } const k = Math.exp(-p.drag * dt); p.vx *= k; p.vy = p.vy * k + p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.y > h - 4 && p.g > 0) { p.y = h - 4; p.vy *= -.45; } const f = p.life / p.max, s = p.s * (.4 + f * .8); g.globalAlpha = Math.min(1, f * 1.8); g.drawImage(glow(p.c), p.x - s, p.y - s, s * 2, s * 2); }
    trauma = Math.max(0, trauma - dt * 1.5); const q = trauma * trauma, app = document.getElementById('app'); app.style.transform = q > .001 ? `translate(${Math.sin(t * 67) * q * 22}px,${Math.sin(t * 79 + 1) * q * 22}px) rotate(${Math.sin(t * 59) * q * 1.6}deg)` : '';
    if (!ps.length && !q) { g.clearRect(0, 0, w, h); app.style.transform = ''; running = false; return false; } }); }
  function burst(x, y, cols, n = 30, v = 320, o = {}) { if (calm) return; for (let i = 0; i < n && ps.length < 420; i++) { const a = R() * TAU, s = v * rr(.2, 1), l = rr(.35, 1) * (o.life || 1); ps.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - v * .25, g: o.g ?? 620, drag: 1.4, life: l, max: l, s: rr(5, 14) * (o.size || 1), c: cols[i % cols.length] }); } run(); }
  const shake = a => { if (!calm) { trauma = Math.min(1, trauma + a); run(); } };

  /* небо: три слоя снега с параллаксом от наклона взгляда и касаний */
  function sky(c) { let px = 0, tx = 0; const L = [[46, .5, 9, .3], [30, 1.1, 22, .5], [14, 2.2, 46, .75]].map(([n, s, v, a]) => ({ s, v, a, f: Array.from({ length: n }, () => [R(), R(), rr(.6, 1.4), R() * TAU]) }));
    addEventListener('pointermove', e => tx = e.clientX / innerWidth - .5, { passive: true });
    loop((dt, t) => { if (document.body.classList.contains('gl')) { c.getContext('2d').clearRect(0, 0, c.width, c.height); return; } const [g, w, h] = fit(c); px = damp(px, tx, 2, dt); g.clearRect(0, 0, w, h); g.fillStyle = '#e9f0ff';
      for (const l of L) { g.globalAlpha = l.a; for (const f of l.f) { if (!calm) f[1] += dt * l.v * f[2] / h * 2; if (f[1] > 1.02) { f[1] = -.02; f[0] = R(); } const x = ((f[0] * w + Math.sin(t * .7 + f[3]) * 14 - px * l.v * 1.6) % w + w) % w; g.beginPath(); g.arc(x, f[1] * h, l.s * f[2], 0, TAU); g.fill(); } } g.globalAlpha = 1; const k = document.getElementById('castle'); if (k) k.style.transform = `translateX(${-px * 14}px)`; }); }

  /* снитч: ускорение к цели, трение, наклон, шлейф */
  const scenes = {
    snitch(c, hit) {
      const sn = { x: 120, y: 120, vx: 0, vy: 0, tx: 0, ty: 0, t: 0, r: 0 }, bl = { x: 240, y: 300, vx: 0, vy: 0, tx: 0, ty: 0, t: 0, r: 0 }, trail = []; let stun = 0; Juice.field = { sn, bl };
      const step = (b, dt, w, h, acc, drag) => { b.t -= dt; if (b.t <= 0) { b.t = rr(.45, 1.1); b.tx = rr(46, w - 46); b.ty = rr(60, h - 46); } const dx = b.tx - b.x, dy = b.ty - b.y, d = Math.hypot(dx, dy) || 1, f = Math.min(1, d / 70) * acc; b.vx += dx / d * f * dt; b.vy += dy / d * f * dt; const k = Math.exp(-drag * dt); b.vx *= k; b.vy *= k; b.x += b.vx * dt; b.y += b.vy * dt; if (b.x < 30 || b.x > w - 30) { b.vx *= -.7; b.x = Math.max(30, Math.min(w - 30, b.x)); } if (b.y < 30 || b.y > h - 30) { b.vy *= -.7; b.y = Math.max(30, Math.min(h - 30, b.y)); } b.r = damp(b.r, b.vx * .0011, 8, dt); };
      c.addEventListener('pointerdown', e => { const q = c.getBoundingClientRect(), x = e.clientX - q.left, y = e.clientY - q.top; if (stun > 0) return; const d1 = Math.hypot(x - sn.x, y - sn.y), d2 = Math.hypot(x - bl.x, y - bl.y);
        if (d1 < 58 && d1 <= d2) { burst(e.clientX, e.clientY, ['#ffd36b', '#fff3c4'], 34, 380); shake(.22); Sound.play('catch'); const a = R() * TAU; sn.vx = Math.cos(a) * 1500; sn.vy = Math.sin(a) * 1500; sn.t = 0; hit('snitch'); }
        else if (d2 < 48) { stun = 1.5; burst(e.clientX, e.clientY, ['#ff5a5a', '#9aa0b4'], 26, 420); shake(.6); Sound.play('thud'); navigator.vibrate?.(300); hit('bludger'); }
        else { burst(e.clientX, e.clientY, ['#8fb4ff'], 6, 120); sn.vx += (sn.x - x) * 2; sn.vy += (sn.y - y) * 2; } });
      loop((dt, t) => { if (!c.isConnected) return false; const [g, w, h] = fit(c); if (!w) return; stun = Math.max(0, stun - dt); step(sn, dt, w, h, 2300, 3.1); step(bl, dt, w, h, 900, 1.8);
        const bg = g.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#142252'); bg.addColorStop(1, stun ? '#5a1a26' : '#2a3a78'); g.globalCompositeOperation = 'source-over'; g.fillStyle = bg; g.fillRect(0, 0, w, h);
        for (let l = 0; l < 3; l++) { g.fillStyle = `rgba(150,175,255,${.05 + l * .03})`; for (let i = 0; i < 4; i++) { const x = ((i * 190 + t * (8 + l * 16) - sn.x * (.05 + l * .05)) % (w + 240)) - 120; g.beginPath(); g.ellipse(x, h * (.25 + l * .24) + i * 17, 100 - l * 14, 20, 0, 0, TAU); g.fill(); } }
        const sh = (b, r) => { g.fillStyle = 'rgba(0,0,10,.28)'; g.beginPath(); g.ellipse(b.x + 16, b.y + 42, r, r * .42, 0, 0, TAU); g.fill(); }; sh(sn, 18); sh(bl, 26);
        trail.push([sn.x, sn.y]); if (trail.length > 22) trail.shift(); g.globalCompositeOperation = 'lighter'; trail.forEach((p, i) => { g.globalAlpha = i / 50; const s = 4 + i * .8; g.drawImage(glow('#ffc44d'), p[0] - s, p[1] - s, s * 2, s * 2); }); g.globalAlpha = .75; g.drawImage(glow('#ffc44d'), sn.x - 56, sn.y - 56, 112, 112); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
        g.save(); g.translate(sn.x, sn.y); g.rotate(sn.r); const fl = Math.sin(t * 52); for (const s of [-1, 1]) { g.save(); g.scale(s, .55 + fl * .5); const l = g.createLinearGradient(16, 0, 66, -26); l.addColorStop(0, '#f6d489'); l.addColorStop(1, '#ffffff'); g.fillStyle = l; g.beginPath(); g.moveTo(14, 0); g.quadraticCurveTo(34, -32, 68, -30); g.quadraticCurveTo(54, -18, 56, -12); g.quadraticCurveTo(38, -12, 38, -3); g.quadraticCurveTo(26, -2, 14, 6); g.fill(); g.restore(); }
        let l = g.createRadialGradient(-7, -9, 2, 0, 0, 22); l.addColorStop(0, '#fffbe0'); l.addColorStop(.35, '#ffcf55'); l.addColorStop(.8, '#a86c12'); l.addColorStop(1, '#5e3a08'); g.fillStyle = l; g.beginPath(); g.arc(0, 0, 21, 0, TAU); g.fill(); g.strokeStyle = '#7a4c0c'; g.lineWidth = 1.3; g.beginPath(); g.ellipse(0, 0, 21, 7, .5, 0, TAU); g.ellipse(0, 0, 7, 21, .5, 0, TAU); g.stroke(); g.restore();
        l = g.createRadialGradient(bl.x - 11, bl.y - 13, 2, bl.x, bl.y, 33); l.addColorStop(0, '#9aa0b2'); l.addColorStop(.35, '#4a4e5c'); l.addColorStop(1, '#0c0d13'); g.fillStyle = l; g.beginPath(); g.arc(bl.x, bl.y, 32, 0, TAU); g.fill(); g.save(); g.translate(bl.x, bl.y); g.rotate(t * 3); g.strokeStyle = 'rgba(255,255,255,.13)'; g.lineWidth = 2; for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(rr(-1, 1) + Math.cos(i * 2) * 10, Math.sin(i * 2) * 10, 12, i, i + 1.6); g.stroke(); } g.restore();
        if (stun) { g.fillStyle = `rgba(200,30,50,${stun * .22})`; g.fillRect(0, 0, w, h); } });
    },
    brew(c, hit, left) {
      let tilt = 0, tv = 0, y = 0, v = 0, heat = .3; const bub = Array.from({ length: 22 }, () => ({ x: rr(-1, 1), k: R(), s: rr(.4, 1.3), r: rr(4, 13) }));
      c.addEventListener('pointerdown', e => { tv += rr(.8, 1.4) * (R() < .5 ? -1 : 1) * 5; v -= 260; heat = Math.min(1, heat + .13); const q = c.getBoundingClientRect(); burst(q.left + q.width / 2 + rr(-60, 60), q.top + q.height * .46, ['#7dff8f', '#d8ffc4'], 16, 360); shake(.16); Sound.play('splash'); hit('stir'); });
      loop((dt, t) => { if (!c.isConnected) return false; const [g, w, h] = fit(c); if (!w) return; tv += (-tilt * 90 - tv * 5) * dt; tilt += tv * dt; v += (-y * 220 - v * 9) * dt; y += v * dt; heat = damp(heat, .3, .25, dt);
        const s = Math.min(w / 330, h / 470), cx = w / 2, cy = h * .56 + y * .25; g.fillStyle = '#101a34'; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'lighter'; g.globalAlpha = .4 + heat * .5; const G = 420 * s; g.drawImage(glow('#2fbf4c'), cx - G, cy - G * 1.1, G * 2, G * 2);
        g.globalAlpha = .3; for (let i = 0; i < 6; i++) { const k = (t * .3 + i / 6) % 1, z = (60 + k * 120) * s; g.globalAlpha = (1 - k) * .22; g.drawImage(glow('#57d873'), cx + Math.sin(i * 2.3 + t) * 60 * s - z, cy - (90 + k * 230) * s - z, z * 2, z * 2); } g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
        g.save(); g.translate(cx + Math.sin(t * 47) * heat * 2.5, cy); g.rotate(tilt * .05); g.scale(s, s); g.fillStyle = 'rgba(0,0,0,.45)'; g.beginPath(); g.ellipse(0, 142, 118, 18, 0, 0, TAU); g.fill();
        g.fillStyle = '#191b22'; for (const q of [-70, 70]) { g.beginPath(); g.moveTo(q - 12, 108); g.lineTo(q + 12, 108); g.lineTo(q * 1.15 + 4, 146); g.lineTo(q * 1.15 - 6, 146); g.fill(); }
        let l = g.createRadialGradient(-52, -12, 8, 0, 30, 165); l.addColorStop(0, '#8a90a2'); l.addColorStop(.25, '#4b4f5e'); l.addColorStop(.7, '#1b1d26'); l.addColorStop(1, '#08090d'); g.fillStyle = l; g.beginPath(); g.moveTo(-104, -62); g.bezierCurveTo(-170, 20, -120, 128, 0, 130); g.bezierCurveTo(120, 128, 170, 20, 104, -62); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.05)'; g.lineWidth = 2; for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(-60 + i * 17, 20 + (i * 37 % 60), 14 + i, i, i + 1); g.stroke(); }
        g.fillStyle = '#0a0b10'; g.beginPath(); g.ellipse(0, -62, 118, 34, 0, 0, TAU); g.fill(); g.save(); g.beginPath(); g.ellipse(0, -60, 106, 27, 0, 0, TAU); g.clip(); l = g.createLinearGradient(0, -90, 0, -30); l.addColorStop(0, '#d2ff9c'); l.addColorStop(1, '#1f9a3c'); g.fillStyle = l; g.beginPath(); g.moveTo(-120, 0); for (let x = -120; x <= 120; x += 8) g.lineTo(x, -76 + x * tilt * .09 + Math.sin(x * .06 + t * 7) * (2 + heat * 4)); g.lineTo(120, 0); g.fill();
        g.globalCompositeOperation = 'lighter'; for (const b of bub) { b.k += dt * b.s * (.5 + heat * 1.5); if (b.k > 1) { b.k = 0; b.x = rr(-1, 1); b.r = rr(4, 13); } g.globalAlpha = .6 * (1 - b.k * .6); g.drawImage(glow('#6dff80'), b.x * 92 - b.r * b.k * 1.6, -60 + Math.sin(b.x * 9) * 12 - b.r * b.k * 1.6, b.r * b.k * 3.2, b.r * b.k * 3.2); } g.restore(); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
        l = g.createLinearGradient(-118, 0, 118, 0); l.addColorStop(0, '#31343f'); l.addColorStop(.3, '#a4aabd'); l.addColorStop(1, '#24262f'); g.strokeStyle = l; g.lineWidth = 9; g.beginPath(); g.ellipse(0, -62, 114, 32, 0, 0, TAU); g.stroke(); g.restore();
        const n = left(); for (let i = 0; i < 7; i++) { g.fillStyle = i < 7 - n ? '#8dff7a' : 'rgba(255,255,255,.2)'; g.beginPath(); g.arc(cx + (i - 3) * 26, h - 34, 8, 0, TAU); g.fill(); } });
    },
  };
  return { burst, shake, scenes, start() { fx = document.getElementById('fx'); sky(document.getElementById('sky')); }, mount(hit, left) { document.querySelectorAll('canvas[data-scene]:not([data-on])').forEach(c => { c.dataset.on = 1; scenes[c.dataset.scene](c, hit, left); }); } };
})();
