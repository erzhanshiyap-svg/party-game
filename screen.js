// Большой экран: хранит всю игру, считает очки и рассылает состояние телефонам.
const Screen = (() => {
  const SPEED = +QS.get('speed') || 1;           // только для проверки: ускоряет таймеры
  let S, net, up = false, timers = [], pubT, seq = 0, until = 0, total = 0, muted = false, dialog = '';
  const sess = uid();
  const $ = q => document.querySelector(q);
  const P = id => S.players[id];
  const ids = () => S.order.filter(id => P(id));
  const pick = (kind, arr) => {                   // без повторов, пока список не кончится
    let u = S.used[kind] ||= []; if (u.length >= arr.length) u = S.used[kind] = u.slice(-1);
    let i; do i = rnd(arr.length); while (u.includes(i)); u.push(i); return arr[i];
  };
  const shuffle = a => { a = [...a]; for (let i = a.length; i > 1;) { const j = rnd(i--); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  /* ---------- время и звук ---------- */
  const later = (ms, fn) => timers.push(setTimeout(fn, ms / SPEED));
  const stop = () => { timers.forEach(clearTimeout); timers = []; until = 0; music(false); speechSynthesis?.cancel(); };
  const clock = ms => { total = ms / SPEED; until = Date.now() + total; };
  let ac, mus;
  const audio = () => { try { ac ||= new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch {} };
  function note(f, t, d, type = 'triangle', v = .18, slide) {
    if (!ac || muted) return; const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + d);
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + d);
    o.connect(g).connect(mus && type !== 'sine' ? mus : ac.destination); o.start(t); o.stop(t + d);
  }
  const sfx = {
    good: () => ac && [523, 659, 784].forEach((f, i) => note(f, ac.currentTime + i * .09, .25)),
    bad: () => ac && note(220, ac.currentTime, .4, 'sawtooth', .1, 90),
    tick: () => ac && note(880, ac.currentTime, .08, 'triangle', .1),
    win: () => ac && [523, 523, 659, 784, 659, 784, 1046].forEach((f, i) => note(f, ac.currentTime + i * .13, .3)),
  };
  // «Jingle Bells» (народное достояние): высота в полутонах от до, длительность в долях
  const TUNE = [[4,1],[4,1],[4,2],[4,1],[4,1],[4,2],[4,1],[7,1],[0,1.5],[2,.5],[4,4],[5,1],[5,1],[5,1.5],[5,.5],[5,1],[4,1],[4,1],[4,.5],[4,.5],[4,1],[2,1],[2,1],[4,1],[2,2],[7,2]];
  let musT;
  function music(on) {
    clearTimeout(musT); if (mus) { try { mus.disconnect(); } catch {} mus = null; }
    if (!on || !ac) return;
    mus = ac.createGain(); mus.connect(ac.destination);
    const b = .26; let t = ac.currentTime + .05, i = 0, beat = t, n = 0;
    const loop = () => {
      while (t < ac.currentTime + .4) { const [p, d] = TUNE[i++ % TUNE.length]; note(523 * 2 ** (p / 12), t, d * b * .95, 'square', .07); t += d * b; }
      while (beat < ac.currentTime + .4) { note(n % 2 ? 196 : 131, beat, b * .8, 'triangle', .22); if (n % 2 === 0) note(150, beat, .13, 'triangle', .4, 45); beat += b; n++; }
      musT = setTimeout(loop, 120);
    }; loop();
  }
  function say(text, then) {
    const max = Math.max(1400, text.length * 95); let done = false;
    const end = () => { if (!done) { done = true; then && then(); } };
    if (!then) then = null;
    if (muted || !window.speechSynthesis || SPEED > 1) { if (then) later(muted ? 900 : max, end); return; }
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text); u.lang = 'ru-RU'; u.rate = 1.02;
    const v = speechSynthesis.getVoices().find(v => v.lang.startsWith('ru')); if (v) u.voice = v;
    // Пауза или пропуск отменяют таймеры, поэтому конец фразы проверяем по той же метке.
    const mark = timers; u.onend = () => { if (mark === timers) end(); };
    speechSynthesis.speak(u); if (then) later(max * 1.8, end);
  }

  /* ---------- рассылка ---------- */
  function pub() {
    const g = S.g && Object.fromEntries(Object.entries(S.g).filter(([k]) => k[0] !== '_'));
    return { sess, seq: ++seq, teamsN: S.teamsN, players: S.players, order: ids(), bonus: S.bonus, phase: S.phase, g, last: S.last, live: S.live, muted,
      left: until ? Math.max(0, until - Date.now()) : 0, total };
  }
  function change() {
    bots(); render();
    if (!pubT) pubT = setTimeout(() => { pubT = 0; net?.send(topic(S.code, 's'), pub()); store.set('screen', { at: Date.now(), S: { ...S, g: null, phase: S.phase === 'play' ? 'lobby' : S.phase } }); }, 100);
  }
  const whisper = (id, m) => net?.send(topic(S.code, 'p/' + id), m);

  /* ---------- игроки и очки ---------- */
  const teamOf = id => S.teamsN ? P(id).t : -1;
  const members = t => ids().filter(id => P(id).t === t);
  const teamScore = t => { const m = members(t); return Math.round((m.length ? m.reduce((s, id) => s + P(id).s, 0) / m.length : 0) + S.bonus[t]); };
  const smallest = () => { let b = 0; for (let t = 1; t < S.teamsN; t++) if (members(t).length < members(b).length) b = t; return b; };
  function setTeams(n) { S.teamsN = n; if (n) shuffle(ids()).forEach((id, i) => P(id).t = i % n); }
  const gain = {};                                // очки, набранные в текущей игре
  const give = (id, n) => { if (P(id) && n) { P(id).s += n; gain[id] = (gain[id] || 0) + n; } };

  /* ---------- ход игры ---------- */
  function begin(k) {
    if (ids().length < 2) return toast('Нужно хотя бы два игрока. Можно добавить бота');
    if (S.phase === 'play') return;
    stop(); for (const x in gain) delete gain[x];
    S.phase = 'play'; S.last = null; dialog = '';
    S.g = { k, st: 'intro', n: 0 };
    if (GAMES[k].out) { S.g.alive = ids(); S.g.out = []; }
    clock(12000); say(GAMES[k].n + '. ' + GAMES[k].how, () => later(1200, run)); change();
  }
  const run = () => { stop(); ({ simon: simon, flies: flies, freeze: freeze, quiz: quiz, react: react, tug: tugCount, croc: crocNext, who: who })[S.g.k](); };
  function finish() {
    stop(); const g = S.g; if (!g) return;
    if (g.alive) {
      const steps = g.out.map(o => o.step), N = g.alive.length + g.out.length;
      // Если ошиблись все разом, побеждают вылетевшие последними.
      const winners = g.alive.length ? g.alive : g.out.filter(o => o.step === Math.max(...steps)).map(o => o.id);
      winners.forEach(id => { if (P(id)) { P(id).w++; give(id, 100); } });
      g.out.filter(o => !winners.includes(o.id)).forEach(o => give(o.id, Math.round(80 * steps.filter(s => s < o.step).length / Math.max(1, N - 1))));
      g.winners = winners;
    }
    const top = Object.entries(gain).sort((a, b) => b[1] - a[1]).filter(([id]) => P(id));
    S.last = { k: g.k, gain: top, win: g.winners?.filter(id => P(id)) || top.filter(x => x[1] === top[0][1]).map(x => x[0]) };
    S.g = null; S.phase = 'result'; sfx.win(); change();
  }

  // Игры на вылет
  const interval = () => Math.max(2600, 5200 - S.g.n * 220);
  function simon() {
    const g = S.g; g.n++; g.st = 'cmd'; g._trap = g.n > 1 && Math.random() < .35; delete g.trap; until = 0;
    g.text = (g._trap ? '' : 'Ведущий говорит: ') + pick('simon', COMMANDS); g.text = g.text[0].toUpperCase() + g.text.slice(1);
    if (!S.live) say(g.text, () => { clock(interval()); later(interval(), check); change(); }); change();
  }
  function flies() {
    const g = S.g, [w, f] = pick('flies', FLIES); g.n++; g.st = 'cmd'; g._trap = !f; delete g.trap; until = 0; g.text = 'Летает… ' + w + '!';
    if (!S.live) say(g.text, () => { clock(interval() * .6); later(interval() * .6, check); change(); }); change();
  }
  function check() { stop(); const g = S.g; g.st = 'check'; g.trap = g._trap; if (!S.live) { clock(4500); later(4500, run); } change(); }
  function freeze() {
    const g = S.g; g.n++; g.st = 'music'; music(true); later(6000 + rnd(12000), stillness); change();
  }
  function stillness() { stop(); S.g.st = 'still'; say('Замри!'); clock(6000); later(6000, freeze); change(); }
  function knock(id) {
    const g = S.g; if (!g?.alive || g.st === 'intro' || !g.alive.includes(id)) return;
    g.alive = g.alive.filter(x => x !== id); g.out.push({ id, step: g.n }); P(id).o++; sfx.bad(); watchEnd(); change();
  }
  function revive(id) {
    const g = S.g; if (!g?.out?.some(o => o.id === id)) return;
    g.out = g.out.filter(o => o.id !== id); g.alive.push(id); P(id).o--; change();
  }
  // Пять секунд на то, чтобы отменить случайное нажатие, прежде чем объявить победителя.
  let endT; function watchEnd() { clearTimeout(endT); const g = S.g; endT = setTimeout(() => { if (S.g === g && g.alive.length <= 1) finish(); }, 5000 / SPEED); }

  function quiz() {
    const g = S.g; if (g.n >= 7) return finish();
    const [q, right, ...bad] = pick('quiz', QUIZ); g.n++; g.st = 'ask'; g.q = q; g.opts = shuffle([right, ...bad]); g._r = g.opts.indexOf(right); delete g.r; delete g.counts; g.done = []; g._a = {};
    clock(18000); later(18000, reveal); say(q); change();
  }
  function reveal() {
    stop(); const g = S.g; g.st = 'show'; g.r = g._r; g.counts = [0, 0, 0, 0]; g.ok = [];
    for (const id in g._a) if (P(id)) { const a = g._a[id]; g.counts[a.i]++; P(id).qa++; if (a.i === g.r) { P(id).q++; g.ok.push(id); give(id, 50 + Math.round(50 * a.f)); } }
    g.ok.length ? sfx.good() : sfx.bad(); clock(7000); later(7000, quiz); change();
  }

  function react() {
    const g = S.g; if (g.n >= 3) return finish(); g.n++; g.st = 'wait'; g.done = []; g._a = {}; delete g.list; until = 0;
    later(2500 + rnd(4500), () => { g.st = 'go'; sfx.tick(); later(3500 * Math.min(SPEED, 3), reactShow); change(); }); change();
  }
  function reactShow() {
    stop(); const g = S.g; g.st = 'show'; g.list = Object.entries(g._a).filter(([id]) => P(id)).sort((a, b) => (a[1] ?? 1e9) - (b[1] ?? 1e9));
    let place = 0; g.list.forEach(([id, ms]) => { if (ms === null) return; give(id, [60, 40, 25][place++] || 10); if (!P(id).r || ms < P(id).r) P(id).r = ms; });
    clock(6000); later(6000, react); change();
  }

  function tugCount() { const g = S.g; g.st = 'ready'; g.taps = {}; clock(3000); [0, 1000, 2000].forEach(t => later(t, sfx.tick)); later(3000, tug); change(); }
  function tug() { S.g.st = 'go'; sfx.good(); clock(12000); later(12000, () => { S.g.st = 'stop'; until = 0; later(1500, tugEnd); change(); }); change(); }
  const tugRows = g => S.teamsN ? [...Array(S.teamsN).keys()].map(t => { const m = members(t); return { t, v: m.length ? m.reduce((s, id) => s + (g.taps[id] || 0), 0) / m.length : 0 }; })
    : ids().map(id => ({ id, v: g.taps[id] || 0 })).sort((a, b) => b.v - a.v).slice(0, 8);
  function tugEnd() {
    const rows = tugRows(S.g), mx = Math.max(...rows.map(r => r.v));
    if (mx > 0) rows.filter(r => r.v === mx).forEach(r => (r.id ? [r.id] : members(r.t)).forEach(id => give(id, 60)));
    const best = ids().sort((a, b) => (S.g.taps[b] || 0) - (S.g.taps[a] || 0))[0]; if (S.g.taps[best]) give(best, 30);
    finish();
  }

  function crocNext() {
    const g = S.g; g._q ||= S.teamsN ? shuffle([...Array(S.teamsN).keys()].filter(t => members(t).length)).map(t => shuffle(members(t)).sort((a, b) => P(b).on - P(a).on)[0]) : shuffle(ids().filter(id => P(id).on)).slice(0, 3);
    let who; do { if (!g._q.length) return finish(); who = g._q.shift(); } while (!P(who));
    g.n++; g.st = 'ready'; g.who = who; g.words = []; until = 0; change();
  }
  function crocGo() { const g = S.g; stop(); g.st = 'go'; clock(60000); later(60000, crocEnd); later(50000, sfx.tick); word(); change(); }
  const word = () => { S.g._w = pick('croc', WORDS); whisper(S.g.who, { w: S.g._w }); };
  function crocEnd() { stop(); S.g.st = 'show'; whisper(S.g.who, { w: '' }); sfx.win(); clock(5000); later(5000, crocNext); change(); }
  function crocWord(ok) {
    const g = S.g; if (g?.k !== 'croc' || g.st !== 'go') return;
    if (ok) { g.words.push(g._w); sfx.good(); P(g.who).c++; if (S.teamsN) { S.bonus[P(g.who).t] += 20; gain[g.who] = (gain[g.who] || 0) + 20; } else give(g.who, 20); }
    word(); change();
  }

  function who() {
    const g = S.g; if (g.n >= 5) return finish(); g.n++; g.st = 'ask'; g.q = pick('who', WHO); g.done = []; g._a = {}; delete g.list;
    clock(20000); later(20000, whoShow); say(g.q); change();
  }
  function whoShow() {
    stop(); const g = S.g, c = {}; g.st = 'show'; Object.values(g._a).forEach(x => { if (P(x)) c[x] = (c[x] || 0) + 1; });
    g.list = Object.entries(c).sort((a, b) => b[1] - a[1]); const mx = g.list[0]?.[1];
    g.list.forEach(([id, n]) => P(id).v += n);
    for (const id in g._a) if (mx && c[g._a[id]] === mx) give(id, 30);
    sfx.good(); clock(7000); later(7000, who); change();
  }

  /* ---------- тестовые игроки ---------- */
  const BOTS = ['Бот Вася', 'Бот Маша', 'Бот Петя'];
  const botIds = () => ids().filter(id => P(id).bot);
  function addBot() {
    const n = BOTS.find(n => !botIds().some(id => P(id).n === n)); if (!n || S.phase === 'play') return;
    const id = uid(); onMsg({ t: 'join', id, n }); if (P(id)) { P(id).a = '🤖'; P(id).bot = 1; change(); }
  }
  // На каждом новом шаге игры бот решает, что сделать, и отвечает так же, как телефон.
  let botStep = '';
  function bots() {
    const g = S.g, key = g ? [g.k, g.n, g.st, !!g.paused].join() : ''; if (key === botStep) return; botStep = key;
    if (!g || g.paused) return;
    const act = (ms, m) => setTimeout(() => { if (S.g === g && botStep === key) onMsg(m()); }, ms / SPEED);
    botIds().forEach(id => {
      const soon = 1500 + rnd(3500);
      if (['check', 'still'].includes(g.st) && g.n > 1 && Math.random() < .25) act(soon * .6, () => ({ t: 'out', id }));
      if (g.st === 'ask' && g.k === 'quiz') act(soon, () => ({ t: 'ans', id, n: g.n, x: Math.random() < .5 ? g._r : rnd(4) }));
      if (g.st === 'ask' && g.k === 'who') act(soon, () => ({ t: 'ans', id, n: g.n, x: ids()[rnd(ids().length)] }));
      if (g.st === 'go' && g.k === 'react') { const ms = 300 + rnd(500); act(ms * SPEED, () => ({ t: 'react', id, n: g.n, x: ms })); }
      if (g.st === 'go' && g.k === 'tug') for (let i = 1; i <= 23; i++) act(i * 500, () => ({ t: 'tap', id, x: i * 3 }));
      if (g.k === 'croc' && g.who === id && g.st === 'ready') act(2500, () => ({ t: 'cgo', id }));
      if (g.k === 'croc' && g.who === id && g.st === 'go') for (let i = 1; i <= 5; i++) act(i * 9000, () => ({ t: 'cok', id }));
    });
  }

  // Кнопка «Дальше» ведущего: переходит к следующему шагу в любой игре.
  function next() {
    const g = S.g; if (!g) return; if (g.paused) return pause();
    const m = { cmd: check, music: stillness, ask: g.k === 'quiz' ? reveal : whoShow };
    if (g.st === 'ready' && g.k === 'croc') return crocGo();
    if (g.st === 'go' && g.k === 'croc') return crocEnd();
    if (['ready', 'go', 'stop', 'wait'].includes(g.st)) return;
    (m[g.st] || run)();
  }
  function pause() {
    const g = S.g; if (!g?.alive || g.st === 'intro') return;
    if (g.paused) { g.paused = false; g.n--; run(); g.n = Math.max(1, g.n); } else { stop(); g.paused = true; change(); }
  }

  /* ---------- сообщения с телефонов ---------- */
  function onMsg(m) {
    const id = m.id, g = S.g;
    if (m.t === 'cmd') { if (m.key === S.key) command(m.c, m.x); return; }
    if (typeof id !== 'string' || !/^[0-9a-f]{12}$/.test(id)) return;
    if (m.t === 'join') {
      if (!P(id)) {
        if (ids().length >= 60) return;
        S.players[id] = { s: 0, w: 0, o: 0, q: 0, qa: 0, r: 0, v: 0, c: 0, t: S.teamsN ? smallest() : 0 }; S.order.push(id); sfx.good();
      }
      Object.assign(P(id), { n: String(m.n || 'Гость').trim().slice(0, 14) || 'Гость', a: AVATARS.includes(m.a) ? m.a : AVATARS[0], on: 1 }); return change();
    }
    if (m.t === 'hello' && !P(id)) return change();
    const p = P(id); if (!p) return;
    if (m.t === 'bye') { p.on = 0; return change(); }
    p.on = 1;
    if (m.t === 'hello') { if (g?.k === 'croc' && g.who === id && g.st === 'go') whisper(id, { w: g._w }); return change(); }
    if (m.t === 'team' && S.phase !== 'play' && Number.isInteger(m.x) && m.x >= 0 && m.x < S.teamsN) { p.t = m.x; return change(); }
    if (!g) return;
    if (m.t === 'out') return knock(id);
    if (m.t === 'undo') { const o = g.out?.find(o => o.id === id); if (o && o.step >= g.n - 1) revive(id); return; }
    const answered = () => { g.done.push(id); const need = ids().filter(x => P(x).on); return need.every(x => g.done.includes(x)); };
    if (m.t === 'ans' && g.st === 'ask' && m.n === g.n && !(id in g._a)) {
      if (g.k === 'quiz' && [0, 1, 2, 3].includes(m.x)) { g._a[id] = { i: m.x, f: Math.max(0, (until - Date.now()) / total) }; if (answered()) return reveal(); }
      else if (g.k === 'who' && P(m.x)) { g._a[id] = m.x; if (answered()) return whoShow(); }
      return change();
    }
    if (m.t === 'react' && g.k === 'react' && m.n === g.n && ['wait', 'go'].includes(g.st) && !(id in g._a)) {
      g._a[id] = m.x === null || g.st === 'wait' ? null : Math.max(80, Math.min(3000, Math.round(+m.x || 3000)));
      if (answered()) return reactShow(); return change();
    }
    if (m.t === 'tap' && g.k === 'tug' && ['go', 'stop'].includes(g.st)) { g.taps[id] = Math.max(g.taps[id] || 0, Math.min(260, Math.floor(+m.x) || 0)); return change(); }
    if (g.k === 'croc' && g.who === id) { if (m.t === 'cgo' && g.st === 'ready') crocGo(); if (m.t === 'cok') crocWord(true); if (m.t === 'cskip') crocWord(false); }
  }

  /* ---------- управление ---------- */
  function command(c, x) {
    if (c === 'start' && GAMES[x]) begin(x);
    else if (c === 'next') next();
    else if (c === 'pause') pause();
    else if (c === 'end') { if (S.g) S.g.st === 'intro' ? (stop(), S.g = null, S.phase = 'lobby', change()) : finish(); }
    else if (c === 'lobby') { if (S.phase !== 'play') { S.phase = 'lobby'; change(); } }
    else if (c === 'final') { if (S.phase !== 'play') { stop(); S.phase = 'final'; sfx.win(); change(); } }
    else if (c === 'teams') { if (S.phase !== 'play' && [0, 2, 3, 4].includes(+x)) { setTeams(+x); change(); } }
    else if (c === 'mix') { if (S.phase !== 'play') { setTeams(S.teamsN); change(); } }
    else if (c === 'bot') addBot();
    else if (c === 'nobot') { if (S.phase !== 'play') { const b = botIds(); b.forEach(id => delete S.players[id]); S.order = ids(); change(); } }
    else if (c === 'live') { S.live = !S.live; change(); }
    else if (c === 'mute') { muted = !muted; if (muted) { speechSynthesis?.cancel(); } if (S.g?.st === 'music' && !S.g.paused) music(!muted); change(); }
    else if (c === 'flip') { S.g?.alive?.includes(x) ? knock(x) : revive(x); }
    else if (c === 'kick') { if (S.phase !== 'play' && P(x)) { delete S.players[x]; S.order = ids(); change(); } }
    else if (c === 'qr' || c === 'host') { dialog = dialog === c ? '' : c; render(); }
    else if (c === 'zero') { if (S.phase !== 'play') { ids().forEach(id => Object.assign(P(id), { s: 0, w: 0, o: 0, q: 0, qa: 0, r: 0, v: 0, c: 0 })); S.bonus = [0, 0, 0, 0]; S.last = null; S.phase = 'lobby'; change(); } }
    else if (c === 'full') { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => {}); }
  }

  /* ---------- рисование ---------- */
  const base = () => location.href.split('#')[0].replace(/([?&])speed=[^&]*&?/, '$1').replace(/[?&]$/, '');
  const qrs = {}; const qr = u => { if (!qrs[u]) { const q = qrcode(0, 'M'); q.addData(u); q.make(); qrs[u] = q.createSvgTag({ cellSize: 4, margin: 8, scalable: true }); } return qrs[u]; };
  const joinUrl = () => base() + '#' + S.code, hostUrl = () => joinUrl() + '-' + S.key;
  const color = id => S.teamsN ? TEAMS[P(id).t].c : '#fff1d6';
  const chip = (id, cls = '', extra = '') => P(id) ? `<span class="chip ${cls}" style="--c:${color(id)}"><b>${P(id).a}</b><i>${esc(P(id).n)}</i>${extra}</span>` : '';
  const chips = (list, cls) => `<div class="chips">${list.map(id => chip(id, cls)).join('')}</div>`;
  const btn = (c, t, x = '', cls = '') => `<button data-c="${c}" data-x="${x}" class="${cls}">${t}</button>`;
  const bar = () => `<div class="bar" data-bar><i></i></div>`;

  function board() {
    const rank = ids().sort((a, b) => P(b).s - P(a).s);
    const teams = S.teamsN ? [...Array(S.teamsN).keys()].sort((a, b) => teamScore(b) - teamScore(a)).map(t => `<li style="--c:${TEAMS[t].c}"><span>${TEAMS[t].n}</span><b>${teamScore(t)}</b></li>`).join('') : '';
    return `${teams ? `<h2>Команды</h2><ol class="teams">${teams}</ol>` : ''}<h2>Игроки</h2>
      <ol class="rank">${rank.slice(0, 14).map(id => `<li class="${P(id).on ? '' : 'off'}" style="--c:${color(id)}"><b>${P(id).a}</b><span>${esc(P(id).n)}</span><em>${P(id).s}</em></li>`).join('') || '<li>Пока никого</li>'}</ol>${rank.length > 14 ? `<p>и ещё ${rank.length - 14}</p>` : ''}`;
  }
  function table() {
    const rank = ids().sort((a, b) => P(b).s - P(a).s);
    return `<div class="tbl"><table><thead><tr><th>Игрок</th><th>Очки</th><th>Победы</th><th>Вылеты</th><th>Верные ответы</th><th>Реакция</th><th>Слова</th><th>Голоса</th></tr></thead><tbody>${rank.map(id => { const p = P(id); return `<tr><td>${chip(id)}</td><td><b>${p.s}</b></td><td>${p.w}</td><td>${p.o}</td><td>${p.qa ? p.q + ' из ' + p.qa : '–'}</td><td>${p.r ? p.r + ' мс' : '–'}</td><td>${p.c || '–'}</td><td>${p.v || '–'}</td></tr>`; }).join('')}</tbody></table></div>`;
  }
  const best = (f, min = 1) => { const l = ids().filter(id => f(P(id)) >= min).sort((a, b) => f(P(b)) - f(P(a))); return l[0]; };
  function final() {
    const r = ids().sort((a, b) => P(b).s - P(a).s), pod = [r[1], r[0], r[2]];
    const wt = S.teamsN && [...Array(S.teamsN).keys()].sort((a, b) => teamScore(b) - teamScore(a))[0];
    const aw = [['Самый стойкий', best(p => p.w)], ['Знаток', best(p => p.q)], ['Молния', best(p => p.r ? 5000 - p.r : 0)], ['Актёр вечера', best(p => p.c)], ['Любимец публики', best(p => p.v)]].filter(a => a[1]);
    const tie = S.teamsN && [...Array(S.teamsN).keys()].filter(t => teamScore(t) === teamScore(wt)).length > 1;
    return `<h1>${tie ? 'Ничья, победила дружба!' : S.teamsN ? `Победили ${TEAMS[wt].n}!` : r[0] ? `${esc(P(r[0]).n)} побеждает!` : 'Итоги'}</h1><div class="podium">${pod.map((id, i) => id ? `<div class="p${[2, 1, 3][i]}" style="--c:${color(id)}"><b>${P(id).a}</b><span>${esc(P(id).n)}</span><em>${P(id).s}</em></div>` : '').join('')}</div>
      <div class="awards">${aw.map(([t, id]) => `<div><small>${t}</small>${chip(id)}</div>`).join('')}</div>${table()}`;
  }
  function lobby() {
    const local = /^(file:|https?:\/\/(localhost|127\.))/.test(location.href);
    const groups = S.teamsN ? `<div class="cols">${[...Array(S.teamsN).keys()].map(t => `<section style="--c:${TEAMS[t].c}"><h3>${TEAMS[t].n}</h3>${chips(members(t))}</section>`).join('')}</div>` : chips(ids());
    return `<div class="lobby"><div class="join"><div class="qr">${qr(joinUrl())}</div><p>Наведите камеру телефона</p><strong>${S.code}</strong>${local ? '<p class="warn">Страница открыта с этого компьютера. Чтобы гости вошли, откройте её по адресу в интернете.</p>' : ''}</div>
      <div class="who"><h1>${ids().length ? 'С нами ' + plural(ids().length, 'игрок', 'игрока', 'игроков') : 'Ждём гостей'}</h1>${groups}</div></div>
      ${ids().some(id => P(id).s) ? table() : ''}`;
  }
  function play() {
    const g = S.g, G = GAMES[g.k], head = `<h2 class="gname">${G.i} ${G.n}</h2>`;
    if (g.st === 'intro') return `${head}<p class="huge">${G.how}</p>${bar()}`;
    if (g.alive) {
      const mid = g.paused ? '<p class="huge">Пауза</p>' : g.k === 'freeze' ? (g.st === 'music' ? '<p class="mega">Танцуем!</p>' : '<p class="mega ice">Замри!</p>')
        : g.st === 'cmd' ? `<p class="huge">${S.live ? 'Слушайте ведущего' : esc(g.text)}</p>`
        : `<p class="huge">${esc(g.text)}</p><p class="verdict ${g.trap ? 'trap' : ''}">${g.k === 'flies' ? (g.trap ? 'Не летает! Кто поднял руки, вылетает' : 'Летает! Кто не поднял руки, вылетает') : g.trap ? 'Ловушка! Кто выполнил, вылетает' : 'Кто не выполнил, вылетает'}</p>`;
      return `${head}<div class="mid">${mid}</div>${bar()}<div class="alive"><h3>В игре ${g.alive.length} из ${g.alive.length + g.out.length}</h3>${chips(g.alive)}${g.out.length ? `<h3>Вылетели</h3>${chips([...g.out].reverse().map(o => o.id), 'gone')}` : ''}</div>`;
    }
    if (g.k === 'quiz') return `${head}<small class="step">Вопрос ${g.n} из 7</small><p class="huge q">${esc(g.q)}</p><div class="opts">${g.opts.map((o, i) => `<div class="o${i} ${g.st === 'show' ? (i === g.r ? 'yes' : 'no') : ''}"><span>${esc(o)}</span>${g.counts ? `<b>${g.counts[i]}</b>` : ''}</div>`).join('')}</div>${bar()}<div class="alive">${g.st === 'ask' ? `<h3>Ответили ${g.done.length} из ${ids().length}</h3>` : g.ok.length ? `<h3>Ответили верно</h3>${chips(g.ok)}` : '<h3>Никто не угадал</h3>'}</div>`;
    if (g.k === 'react') return `${head}<small class="step">Попытка ${g.n} из 3</small>` + (g.st === 'show' ? `<ol class="big-list">${g.list.slice(0, 10).map(([id, ms]) => `<li>${chip(id)}<b>${ms === null ? 'фальстарт' : ms + ' мс'}</b></li>`).join('') || '<li>Никто не нажал</li>'}</ol>` : `<p class="mega ${g.st}">${g.st === 'go' ? 'Жми!' : 'Ждём…'}</p>`);
    if (g.k === 'tug') { const rows = tugRows(g), mx = Math.max(1, ...rows.map(r => r.v)); return `${head}<p class="mega">${g.st === 'ready' ? 'Приготовились' : g.st === 'go' ? 'Стучите!' : 'Стоп!'}</p>${bar()}<div class="tug">${rows.map(r => `<div style="--c:${r.id ? color(r.id) : TEAMS[r.t].c};--w:${r.v / mx * 100}%"><i></i><span>${r.id ? P(r.id).a + ' ' + esc(P(r.id).n) : TEAMS[r.t].n}</span><b>${Math.round(r.v)}</b></div>`).join('')}</div>`; }
    if (g.k === 'croc') return `${head}<div class="mid"><p class="huge">${P(g.who) ? P(g.who).a + ' ' + esc(P(g.who).n) : ''}${g.st === 'ready' ? ', ваш выход!' : g.st === 'go' ? ' показывает' : ': ' + plural(g.words.length, 'слово', 'слова', 'слов')}</p><p>${S.teamsN && P(g.who) ? `Отгадывает команда «${TEAMS[P(g.who).t].n}»` : 'Отгадывают все'}</p></div>${bar()}<div class="alive"><h3>Отгадано: ${g.words.length}</h3><div class="chips">${g.words.map(w => `<span class="chip">${esc(w)}</span>`).join('')}</div></div>`;
    if (g.k === 'who') return `${head}<small class="step">Раунд ${g.n} из 5</small><p class="huge q">${esc(g.q)}</p>${bar()}` + (g.st === 'ask' ? `<div class="alive"><h3>Проголосовали ${g.done.length} из ${ids().length}</h3></div>` : `<ol class="big-list">${g.list.slice(0, 6).map(([id, n]) => `<li>${chip(id)}<b>${plural(n, 'голос', 'голоса', 'голосов')}</b></li>`).join('') || '<li>Никто не проголосовал</li>'}</ol>`);
    return head;
  }
  function result() {
    const l = S.last; if (!l) return lobby();
    return `<h2 class="gname">${GAMES[l.k].i} ${GAMES[l.k].n}</h2><h1>${l.win.length ? (l.win.length > 1 ? 'Победители' : 'Победитель') : 'Игра окончена'}</h1>${chips(l.win.filter(P), 'xl')}<p class="gains">${l.gain.filter(x => P(x[0])).slice(0, 12).map(([id, n]) => `<span>${esc(P(id).n)} <b>+${n}</b></span>`).join('')}</p>${table()}`;
  }
  function controls() {
    if (S.phase === 'play') return btn('next', S.g.paused ? 'Продолжить' : 'Дальше', '', 'go') + (S.g.alive && S.g.st !== 'intro' && !S.g.paused ? btn('pause', 'Пауза') : '') + btn('end', 'Закончить игру') + tools();
    return `<div class="games">${Object.entries(GAMES).map(([k, G]) => btn('start', `<b>${G.i}</b>${G.n}`, k)).join('')}</div>
      <span class="seg">${[0, 2, 3, 4].map(n => btn('teams', n ? n + ' команды' : 'Без команд', n, S.teamsN === n ? 'on' : '')).join('')}</span>${S.teamsN ? btn('mix', 'Перемешать') : ''}${S.phase !== 'lobby' ? btn('lobby', 'Показать QR') : ''}${ids().some(id => P(id).s) ? btn('final', 'Подвести итоги') : ''}${S.phase === 'final' ? btn('zero', 'Обнулить очки') : ''}` + (botIds().length < BOTS.length ? btn('bot', 'Добавить бота') : '') + (botIds().length ? btn('nobot', 'Убрать ботов') : '') + tools();
  }
  const tools = () => btn('live', S.live ? 'Задания читает ведущий' : 'Задания читает приложение') + btn('mute', muted ? 'Включить звук' : 'Выключить звук') + btn('host', 'Пульт на телефон') + btn('full', 'Во весь экран');

  function render() {
    if (!$('.screen')) $('#app').innerHTML = `<div class="screen"><header><h1>Играем вместе</h1><span id="net"></span><button data-c="qr" id="mini"></button></header><main id="stage"></main><aside id="board"></aside><footer id="ctl"></footer><div id="dlg"></div></div>`;
    $('.screen').dataset.st = S.phase + '-' + (S.g?.k || '') + '-' + (S.g?.st || '');
    put($('#net'), up ? '' : 'Связь пропала, переподключаемся…');
    put($('#mini'), S.phase === 'lobby' ? '' : `<span>Войти в игру<b>${S.code}</b></span>${qr(joinUrl())}`);
    put($('#stage'), S.phase === 'play' ? play() : S.phase === 'result' ? result() : S.phase === 'final' ? final() : lobby());
    put($('#board'), board()); put($('#ctl'), controls());
    put($('#dlg'), dialog ? `<div class="dlg" data-c="${dialog}"><div><h2>${dialog === 'host' ? 'Пульт ведущего' : 'Вход для гостей'}</h2><div class="qr">${qr(dialog === 'host' ? hostUrl() : joinUrl())}</div><p>${dialog === 'host' ? 'Отсканируйте телефоном ведущего. Гостям этот код не показывайте: с него управляют игрой.' : 'Код комнаты ' + S.code}</p><button data-c="${dialog}">Закрыть</button></div></div>` : '');
    tick();
  }
  const tick = () => { const i = $('#stage [data-bar] i'); if (i) i.style.width = (until ? Math.max(0, (until - Date.now()) / total * 100) : 0) + '%'; };

  /* ---------- запуск ---------- */
  function connect() {
    const b = BROKERS[+S.code[0]] || BROKERS[0];
    net = link(b, [topic(S.code, 'a')], onMsg, () => { up = true; change(); }, () => { if (up) { up = false; render(); } });
    setInterval(() => { if (up) net.send(topic(S.code, 's'), pub(), 0); }, 4000);
    setInterval(tick, 100);
    document.addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (b && !(b.classList.contains('dlg') && e.target !== b)) command(b.dataset.c, b.dataset.x); });
    addEventListener('beforeunload', e => { if (S.phase === 'play') e.preventDefault(); });
    stayAwake(); speechSynthesis?.getVoices(); render();
  }
  return {
    async create() {
      audio(); document.getElementById('app').innerHTML = '<p class="wait">Ищем сервер для связи с телефонами…</p>';
      const b = await findBroker();
      if (b < 0) { document.getElementById('app').innerHTML = '<main class="home"><h1>Нет связи</h1><p>Не получилось соединиться с сервером. Проверьте интернет. Рабочая сеть, VPN или антивирус могут блокировать связь: попробуйте раздать интернет с телефона.</p><button class="big" onclick="location.reload()">Попробовать снова</button></main>'; return; }
      S = { code: b + String(rnd(1e5)).padStart(5, '0'), key: uid(), teamsN: 2, players: {}, order: [], bonus: [0, 0, 0, 0], phase: 'lobby', g: null, last: null, live: false, used: {} };
      connect();
    },
    resume(s) { audio(); S = s; ids().forEach(id => P(id).on = P(id).bot ? 1 : 0); connect(); },
  };
})();
