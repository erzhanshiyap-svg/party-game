// Большой экран: хранит всю игру, считает очки и рассылает состояние телефонам.
const Screen = (() => {
  const SPEED = +QS.get('speed') || 1;           // только для проверки: ускоряет таймеры
  let S, net, up = false, timers = [], pubT, seq = 0, until = 0, total = 0, muted = false, dialog = '';
  const sess = uid();
  const BANK = { quiz: () => QUIZ, hp: () => HP, joke: () => JOKES, truth: () => TRUTH };
  const isQuiz = g => !!g && g.k in BANK, isTalk = g => !!g && (g.k === 'croc' || g.k === 'taboo'), isTap = g => !!g && (g.k === 'tug' || g.k === 'snitch');
  let more = false;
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
  const audio = () => { ac = Sound.init(); Sound.ambient(); };
  function note(f, t, d, type = 'triangle', v = .18, slide) {
    if (!ac || muted) return; const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + d);
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + d);
    o.connect(g).connect(mus && type !== 'sine' ? mus : ac.destination); o.start(t); o.stop(t + d);
  }
  const sfx = {
    good: () => ac && [523, 659, 784].forEach((f, i) => note(f, ac.currentTime + i * .09, .25)),
    bad: () => ac && !S.g?.boom && note(220, ac.currentTime, .4, 'sawtooth', .1, 90),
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
    return { ver: VERSION, sess, seq: ++seq, teamsN: S.teamsN, players: S.players, order: ids(), bonus: S.bonus, phase: S.phase, g, last: S.last, live: S.live, muted,
      left: until ? Math.max(0, until - Date.now()) : 0, total };
  }
  function change() {
    bots(); if (S.phase === 'sort' || S.sorted) botIds().filter(id => !P(id).h && !P(id).wait).forEach(id => { P(id).wait = 1; setTimeout(() => { if (P(id)) { P(id).wait = 0; hat(id); } }, (900 + rnd(3500)) / SPEED); }); render();
    if (!pubT) pubT = setTimeout(() => { pubT = 0; net?.send(topic(S.code, 's'), pub()); store.set('screen', { at: Date.now(), S: { ...S, g: null, phase: S.phase === 'play' ? 'lobby' : S.phase } }); }, 100);
  }
  const whisper = (id, m) => net?.send(topic(S.code, 'p/' + id), m);

  /* ---------- игроки и очки ---------- */
  const teamOf = id => S.teamsN ? P(id).t : -1;
  const members = t => ids().filter(id => P(id).t === t);
  const teamScore = t => { const m = members(t); return Math.round((m.length ? m.reduce((s, id) => s + P(id).s, 0) / m.length : 0) + S.bonus[t]); };
  // h: 0 ждёт шляпу, 1 шляпа думает, 2 факультет назван
  function setTeams(n) { S.teamsN = n; S.sorted = false; S.said = null; ids().forEach(id => { P(id).t = -1; P(id).h = 0; }); }
  function house(id) {                            // случайный факультет из тех, где меньше всего людей
    const n = [...Array(S.teamsN).keys()].map(t => members(t).length), min = Math.min(...n); P(id).t = shuffle(n.map((x, t) => t).filter(t => n[t] === min))[0]; P(id).h = 2;
  }
  const houseAll = () => { if (S.teamsN) ids().filter(id => P(id).t < 0).forEach(house); };
  const hatOpen = () => S.teamsN && (S.phase === 'sort' || (S.sorted && S.phase !== 'play'));
  function hat(id) {
    const p = P(id); if (!hatOpen() || p.h) return; p.h = 1; sfx.tick(); change();
    setTimeout(() => {
      if (P(id) !== p || p.h !== 1 || !S.teamsN) return; house(id); S.said = id; sfx.good(); announce(TEAMS[p.t].n + '!'); change();
    }, 2600 / SPEED);
  }
  function announce(t) { if (muted || !window.speechSynthesis || SPEED > 1) return; const u = new SpeechSynthesisUtterance(t); u.lang = 'ru-RU'; const v = speechSynthesis.getVoices().find(v => v.lang.startsWith('ru')); if (v) u.voice = v; speechSynthesis.speak(u); }
  function ceremony() { if (!S.teamsN) S.teamsN = 2; setTeams(S.teamsN); S.sorted = true; S.phase = 'sort'; say('Подойдите к шляпе. Каждый нажимает на неё на своём телефоне.'); change(); }
  const gain = {};                                // очки, набранные в текущей игре
  const give = (id, n) => { if (P(id) && n) { P(id).s += n; gain[id] = (gain[id] || 0) + n; } };

  /* ---------- ход игры ---------- */
  function begin(k) {
    if (ids().length < 2) return toast('Нужно хотя бы два игрока. Можно добавить бота');
    if (S.phase === 'play') return;
    houseAll(); stop(); for (const x in gain) delete gain[x];
    S.phase = 'play'; S.last = null; dialog = '';
    S.g = { k, st: 'intro', n: 0 };
    if (GAMES[k].out) { S.g.alive = ids(); S.g.out = []; }
    clock(12000); say(GAMES[k].n + '. ' + GAMES[k].how, () => later(1200, run)); change();
  }
  const run = () => { stop(); ({ simon, flies, freeze, quiz, hp: quiz, joke: quiz, truth: quiz, react, tug: tugCount, snitch: tugCount, croc: crocNext, taboo: crocNext, who, wit, potion, duel })[S.g.k](); };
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
    const g = S.g; if (g?.holder === id && g.st === 'hold') return boom();
    if (!g?.alive || g.st === 'intro' || !g.alive.includes(id)) return;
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
    const row = pick(g.k, BANK[g.k]()); g.n++; g.st = 'ask'; g.q = row[0];
    if (g.k === 'truth') { g.opts = ['Правда', 'Бред']; g._r = row[1] ? 0 : 1; g._note = row[2]; }
    else { g.opts = shuffle(row.slice(1, 5)); g._r = g.opts.indexOf(row[1]); g._note = row[5]; }
    delete g.r; delete g.note; delete g.counts; g.done = []; g._a = {};
    const ms = g.k === 'hp' ? 25000 : 18000; clock(ms); later(ms, reveal); say(g.q); change();
  }
  function reveal() {
    stop(); const g = S.g; g.st = 'show'; g.r = g._r; g.note = g._note; g.counts = g.opts.map(() => 0); g.ok = [];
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
  function tug() { const ms = S.g.k === 'snitch' ? 20000 : 12000; S.g.st = 'go'; sfx.good(); clock(ms); later(ms, () => { S.g.st = 'stop'; until = 0; later(1500, tugEnd); change(); }); change(); }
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
  const rivals = g => S.teamsN && P(g.who) ? ids().filter(id => P(id).t !== P(g.who).t) : [];
  function word() {
    const g = S.g; if (g.k === 'croc') { g._w = pick('croc', WORDS); g._ban = null; } else [g._w, ...g._ban] = pick('taboo', TABOO);
    tell(g.who); if (g._ban) rivals(g).forEach(tell);
  }
  const tell = id => { const g = S.g; whisper(id, { w: g._w, ban: g._ban, spy: id !== g.who }); };
  function crocEnd() { stop(); const g = S.g; g.st = 'show'; [g.who, ...(g._ban ? rivals(g) : [])].forEach(id => whisper(id, { w: '' })); sfx.win(); clock(5000); later(5000, crocNext); change(); }
  function crocWord(ok) {
    const g = S.g; if (!isTalk(g) || g.st !== 'go') return;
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
    const g = S.g, key = g ? [g.k, g.n, g.st, g.holder, !!g.paused].join() : ''; if (key === botStep) return; botStep = key;
    if (!g || g.paused) return;
    const act = (ms, m) => setTimeout(() => { if (S.g === g && botStep === key) onMsg(m()); }, ms / SPEED);
    botIds().forEach(id => {
      const soon = 1500 + rnd(3500);
      if (g.st === 'hold' && g.holder === id) act(1500 + rnd(3000), () => ({ t: 'pass', id }));
      if (g.st === 'pick') act(soon, () => ({ t: 'ans', id, n: g.n, x: rnd(3) }));
      if (g.st === 'write') act(soon, () => ({ t: 'text', id, n: g.n, x: BOT_WIT[rnd(BOT_WIT.length)] }));
      if (g.st === 'vote') act(soon, () => ({ t: 'ans', id, n: g.n, x: shuffle(g._own.map((_, i) => i).filter(i => g._own[i] !== id))[0] ?? 0 }));
      if (['check', 'still'].includes(g.st) && g.n > 1 && Math.random() < .25) act(soon * .6, () => ({ t: 'out', id }));
      if (g.st === 'ask' && isQuiz(g)) act(soon, () => ({ t: 'ans', id, n: g.n, x: Math.random() < .5 ? g._r : rnd(g.opts.length) }));
      if (g.st === 'ask' && g.k === 'who') act(soon, () => ({ t: 'ans', id, n: g.n, x: ids()[rnd(ids().length)] }));
      if (g.st === 'go' && g.k === 'react') { const ms = 300 + rnd(500); act(ms * SPEED, () => ({ t: 'react', id, n: g.n, x: ms })); }
      if (g.st === 'go' && g.k === 'snitch') for (let i = 1; i <= 18; i++) act(i * 1000, () => ({ t: 'tap', id, x: Math.ceil(i * .8) }));
      if (g.st === 'go' && g.k === 'tug') for (let i = 1; i <= 23; i++) act(i * 500, () => ({ t: 'tap', id, x: i * 3 }));
      if (isTalk(g) && g.who === id && g.st === 'ready') act(2500, () => ({ t: 'cgo', id }));
      if (isTalk(g) && g.who === id && g.st === 'go') for (let i = 1; i <= 5; i++) act(i * 9000, () => ({ t: 'cok', id }));
    });
  }

  // Острослов: все пишут шутку, потом голосуют без имён
  function wit() { const g = S.g; if (g.n >= 3) return finish(); g.n++; g.st = 'write'; g.q = pick('wit', WIT); g.done = []; g._a = {}; g._text = {}; delete g.list; delete g.texts; clock(60000); later(60000, witVote); say(g.q); change(); }
  function witVote() {
    stop(); const g = S.g; g._own = shuffle(Object.keys(g._text).filter(P)); g.texts = g._own.map(id => g._text[id]); g.done = []; g._a = {};
    if (g._own.length < 2) return witShow(); g.st = 'vote'; clock(30000); later(30000, witShow); change();
  }
  function witShow() {
    stop(); const g = S.g, c = g._own.map(() => 0); g.st = 'show'; Object.values(g._a).forEach(i => c[i]++);
    g.list = g._own.map((id, i) => [id, c[i], g.texts[i]]).filter(x => P(x[0])).sort((a, b) => b[1] - a[1]);
    g.list.forEach(([id, n]) => { P(id).j = (P(id).j || 0) + n; give(id, n * 40); }); sfx.good(); clock(12000); later(12000, wit); change();
  }

  // Взрывное зелье: котёл летает между телефонами, пока не рванёт
  const alive = () => S.g.alive.filter(id => P(id));
  function toss(from) { const all = alive().filter(id => id !== from), on = all.filter(id => P(id).on); const l = on.length ? on : all; S.g.holder = l[rnd(l.length)]; S.g.pass = (S.g.pass || 0) + 1; }
  function potion() {
    const g = S.g; if (alive().length < 2) return finish(); g.n++; g.st = 'hold'; until = 0; toss(g.holder);
    const ms = (alive().length > 6 ? 8000 : 11000) + rnd(9000); for (let t = 900; t < ms; t += Math.max(260, 1000 - t / 16)) later(t, sfx.tick);
    later(ms, boom); change();
  }
  function boom() { stop(); const g = S.g, id = g.holder; g.st = 'boom'; g.boom = id; if (g.alive.includes(id)) { g.alive = g.alive.filter(x => x !== id); g.out.push({ id, step: g.n }); P(id).o++; } sfx.bad(); say('Бабах!'); clock(4500); later(4500, potion); change(); }

  // Дуэль: заклинание i бьёт заклинание i+1
  function duel() { const g = S.g; if (alive().length < 2 || g.n >= 10) return finish(); g.n++; g.st = 'pick'; g.done = []; g._a = {}; delete g.lord; delete g.fell; clock(10000); later(10000, duelShow); change(); }
  function duelShow() {
    stop(); const g = S.g; g.st = 'show'; g.lord = rnd(3); const lost = alive().filter(id => !(id in g._a) || (g.lord + 1) % 3 === g._a[id]);
    g.mercy = lost.length === alive().length; g.fell = g.mercy ? [] : lost;
    g.fell.forEach(id => { g.out.push({ id, step: g.n }); P(id).o++; }); g.alive = g.alive.filter(id => !g.fell.includes(id));
    g.fell.length ? sfx.bad() : sfx.good(); say(SPELLS[g.lord][1] + '!'); clock(5500); later(5500, duel); change();
  }

  // Кнопка «Дальше» ведущего: переходит к следующему шагу в любой игре.
  function next() {
    const g = S.g; if (!g) return; if (g.paused) return pause();
    const m = { cmd: check, music: stillness, ask: isQuiz(g) ? reveal : whoShow, write: witVote, vote: witShow, pick: duelShow, hold: boom };
    if (g.st === 'ready' && isTalk(g)) return crocGo();
    if (g.st === 'go' && isTalk(g)) return crocEnd();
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
        S.players[id] = { s: 0, w: 0, o: 0, q: 0, qa: 0, r: 0, v: 0, c: 0, j: 0, t: -1, h: 0 }; S.order.push(id); if (S.phase === 'play' && S.teamsN) house(id); sfx.good();
      }
      Object.assign(P(id), { n: String(m.n || 'Гость').trim().slice(0, 14) || 'Гость', a: AVATARS.includes(m.a) ? m.a : AVATARS[0], on: 1 }); return change();
    }
    if (m.t === 'hello' && !P(id)) return change();
    const p = P(id); if (!p) return;
    if (m.t === 'bye') { p.on = 0; return change(); }
    p.on = 1;
    if (m.t === 'hello') { if (isTalk(g) && g.st === 'go' && (g.who === id || (g._ban && rivals(g).includes(id)))) tell(id); return change(); }
    if (m.t === 'hat') return hat(id);
    if (!g) return;
    if (m.t === 'out') return GAMES[g.k].auto ? null : knock(id);
    if (m.t === 'pass') { if (g.st === 'hold' && g.holder === id && !g.paused) { toss(id); change(); } return; }
    if (m.t === 'text' && g.st === 'write' && m.n === g.n && !(id in g._text)) {
      const x = String(m.x || '').replace(/\s+/g, ' ').trim().slice(0, 80); if (!x) return; g._text[id] = x;
      g.done.push(id); if (ids().filter(x => P(x).on).every(x => g.done.includes(x))) return witVote(); return change();
    }
    if (m.t === 'ans' && g.st === 'vote' && m.n === g.n && !(id in g._a) && g._own[m.x] && g._own[m.x] !== id) {
      g._a[id] = m.x; g.done.push(id); if (ids().filter(x => P(x).on).every(x => g.done.includes(x))) return witShow(); return change();
    }
    if (m.t === 'ans' && g.st === 'pick' && m.n === g.n && !(id in g._a) && g.alive.includes(id) && [0, 1, 2].includes(m.x)) {
      g._a[id] = m.x; g.done.push(id); if (alive().filter(x => P(x).on).every(x => g.done.includes(x))) return duelShow(); return change();
    }
    if (m.t === 'undo') { if (GAMES[g.k].auto) return; const o = g.out?.find(o => o.id === id); if (o && o.step >= g.n - 1) revive(id); return; }
    if (m.t === 'ans' && g.st !== 'ask') return;
    const answered = () => { g.done.push(id); const need = ids().filter(x => P(x).on); return need.every(x => g.done.includes(x)); };
    if (m.t === 'ans' && g.st === 'ask' && m.n === g.n && !(id in g._a)) {
      if (isQuiz(g) && Number.isInteger(m.x) && m.x >= 0 && m.x < g.opts.length) { g._a[id] = { i: m.x, f: Math.max(0, (until - Date.now()) / total) }; if (answered()) return reveal(); }
      else if (g.k === 'who' && P(m.x)) { g._a[id] = m.x; if (answered()) return whoShow(); }
      return change();
    }
    if (m.t === 'react' && g.k === 'react' && m.n === g.n && ['wait', 'go'].includes(g.st) && !(id in g._a)) {
      g._a[id] = m.x === null || g.st === 'wait' ? null : Math.max(80, Math.min(3000, Math.round(+m.x || 3000)));
      if (answered()) return reactShow(); return change();
    }
    if (m.t === 'tap' && isTap(g) && ['go', 'stop'].includes(g.st)) { g.taps[id] = Math.max(g.taps[id] || 0, Math.min(g.k === 'snitch' ? 60 : 260, Math.floor(+m.x) || 0)); return change(); }
    if (isTalk(g) && g.who === id) { if (m.t === 'cgo' && g.st === 'ready') crocGo(); if (m.t === 'cok') crocWord(true); if (m.t === 'cskip') crocWord(false); }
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
    else if (c === 'mix') { if (S.phase !== 'play') ceremony(); }
    else if (c === 'rest') { if (S.phase === 'sort') { houseAll(); change(); } }
    else if (c === 'more') { more = !more; render(); }
    else if (c === 'bot') addBot();
    else if (c === 'nobot') { if (S.phase !== 'play') { const b = botIds(); b.forEach(id => delete S.players[id]); S.order = ids(); change(); } }
    else if (c === 'live') { S.live = !S.live; change(); }
    else if (c === 'mute') { muted = !muted; Sound.mute(muted); if (muted) { speechSynthesis?.cancel(); } if (S.g?.st === 'music' && !S.g.paused) music(!muted); change(); }
    else if (c === 'flip') { S.g?.alive?.includes(x) ? knock(x) : revive(x); }
    else if (c === 'kick') { if (S.phase !== 'play' && P(x)) { delete S.players[x]; S.order = ids(); change(); } }
    else if (c === 'qr' || c === 'host') { dialog = dialog === c ? '' : c; render(); }
    else if (c === 'zero') { if (S.phase !== 'play') { ids().forEach(id => Object.assign(P(id), { s: 0, w: 0, o: 0, q: 0, qa: 0, r: 0, v: 0, c: 0, j: 0 })); S.bonus = [0, 0, 0, 0]; S.last = null; S.phase = 'lobby'; change(); } }
    else if (c === 'full') { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => {}); }
  }

  /* ---------- рисование ---------- */
  const base = () => location.href.split('#')[0].replace(/([?&])speed=[^&]*&?/, '$1').replace(/[?&]$/, '');
  const qrs = {}; const qr = u => { if (!qrs[u]) { const q = qrcode(0, 'M'); q.addData(u); q.make(); qrs[u] = q.createSvgTag({ cellSize: 4, margin: 8, scalable: true }); } return qrs[u]; };
  const joinUrl = () => base() + '#' + S.code, hostUrl = () => joinUrl() + '-' + S.key;
  const color = id => S.teamsN && P(id).t >= 0 ? TEAMS[P(id).t].c : '#fff1d6';
  const chip = (id, cls = '', extra = '') => P(id) ? `<span class="chip ${cls}" style="--c:${color(id)}"><b>${P(id).a}</b><i>${esc(P(id).n)}</i>${extra}</span>` : '';
  const chips = (list, cls) => `<div class="chips">${list.map(id => chip(id, cls)).join('')}</div>`;
  const btn = (c, t, x = '', cls = '') => `<button data-c="${c}" data-x="${x}" class="${cls}">${t}</button>`;
  const bar = () => `<div class="bar" data-bar><i></i></div>`;

  function board() {
    const rank = ids().sort((a, b) => P(b).s - P(a).s);
    const teams = S.teamsN ? [...Array(S.teamsN).keys()].sort((a, b) => teamScore(b) - teamScore(a)).map(t => `<li style="--c:${TEAMS[t].c}"><span>${TEAMS[t].n}</span><b>${teamScore(t)}</b></li>`).join('') : '';
    return `${teams ? `<h2>Кубок школы</h2><ol class="teams">${teams}</ol>` : ''}<h2>Игроки</h2>
      <ol class="rank">${rank.slice(0, 14).map(id => `<li class="${P(id).on ? '' : 'off'}" style="--c:${color(id)}"><b>${P(id).a}</b><span>${esc(P(id).n)}</span><em>${P(id).s}</em></li>`).join('') || '<li>Пока никого</li>'}</ol>${rank.length > 14 ? `<p>и ещё ${rank.length - 14}</p>` : ''}`;
  }
  function table() {
    const rank = ids().sort((a, b) => P(b).s - P(a).s);
    return `<div class="tbl"><table><thead><tr><th>Игрок</th><th>Очки</th><th>Победы</th><th>Вылеты</th><th>Верные ответы</th><th>Реакция</th><th>Слова</th><th>Голоса</th><th>Шутки</th></tr></thead><tbody>${rank.map(id => { const p = P(id); return `<tr><td>${chip(id)}</td><td><b>${p.s}</b></td><td>${p.w}</td><td>${p.o}</td><td>${p.qa ? p.q + ' из ' + p.qa : '–'}</td><td>${p.r ? p.r + ' мс' : '–'}</td><td>${p.c || '–'}</td><td>${p.v || '–'}</td><td>${p.j || '–'}</td></tr>`; }).join('')}</tbody></table></div>`;
  }
  const best = (f, min = 1) => { const l = ids().filter(id => f(P(id)) >= min).sort((a, b) => f(P(b)) - f(P(a))); return l[0]; };
  function final() {
    const r = ids().sort((a, b) => P(b).s - P(a).s), pod = [r[1], r[0], r[2]];
    const wt = S.teamsN && [...Array(S.teamsN).keys()].sort((a, b) => teamScore(b) - teamScore(a))[0];
    const aw = [['Самый стойкий', best(p => p.w)], ['Знаток', best(p => p.q)], ['Молния', best(p => p.r ? 5000 - p.r : 0)], ['Актёр вечера', best(p => p.c)], ['Любимец публики', best(p => p.v)], ['Главный шутник', best(p => p.j || 0)]].filter(a => a[1]);
    const tie = S.teamsN && [...Array(S.teamsN).keys()].filter(t => teamScore(t) === teamScore(wt)).length > 1;
    return `<h1>${tie ? 'Ничья, победила дружба!' : S.teamsN ? `Кубок школы у ${TEAMS[wt].g}!` : r[0] ? `${esc(P(r[0]).n)} побеждает!` : 'Итоги'}</h1><div class="podium">${pod.map((id, i) => id ? `<div class="p${[2, 1, 3][i]}" style="--c:${color(id)}"><b>${P(id).a}</b><span>${esc(P(id).n)}</span><em>${P(id).s}</em></div>` : '').join('')}</div>
      <div class="awards">${aw.map(([t, id]) => `<div><small>${t}</small>${chip(id)}</div>`).join('')}</div>${table()}`;
  }
  function lobby() {
    const local = /^(file:|https?:\/\/(localhost|127\.))/.test(location.href);
    const none = ids().filter(id => P(id).t < 0);
    const groups = S.teamsN ? (none.length ? `<div class="wait-hat"><h3>${S.sorted ? 'Нажмите на шляпу на телефоне' : 'Ещё без факультета'}</h3>${chips(none)}</div>` : '') + (none.length && !S.sorted ? '<p>Когда все войдут, запустите «Распределяющую шляпу».</p>' : houses()) : chips(ids());
    return `<div class="lobby"><div class="join"><div class="qr">${qr(joinUrl())}</div><p>Наведите камеру телефона</p><strong>${S.code}</strong>${local ? '<p class="warn">Страница открыта с этого компьютера. Чтобы гости вошли, откройте её по адресу в интернете.</p>' : ''}</div>
      <div class="who"><h1>${ids().length ? 'С нами ' + plural(ids().length, 'волшебник', 'волшебника', 'волшебников') : 'Ждём волшебников'}</h1>${groups}</div></div>
      ${ids().some(id => P(id).s) ? table() : ''}`;
  }
  function sorting() {
    const wait = ids().filter(id => P(id).t < 0), last = P(S.said) && P(S.said).t >= 0 ? S.said : null, busy = wait.some(id => P(id).h === 1);
    return `<div class="sorting"><div class="hatbox flat ${busy ? 'busy' : ''}">${HAT}</div><div><h1>${busy ? 'Хм-м, посмотрим…' : last ? `<span style="color:${color(last)}">${TEAMS[P(last).t].n}!</span>` : 'Нажмите на шляпу'}</h1><p class="said">${busy ? 'Шляпа думает' : last ? P(last).a + ' ' + esc(P(last).n) : 'Она на ваших телефонах. Факультет выберет сама'}</p>
      ${wait.length ? `<h3>Ждут решения: ${wait.length}</h3>${chips(wait)}${btn('rest', 'Распределить остальных')}` : ids().length ? '<h3>Все распределены. Выбирайте первую игру!</h3>' : '<h3>Сначала пусть гости войдут по QR</h3>'}</div></div>${houses()}`;
  }
  const houses = () => `<div class="cols">${[...Array(S.teamsN).keys()].map(t => `<section style="--c:${TEAMS[t].c}"><h3>${TEAMS[t].n}</h3>${chips(members(t))}</section>`).join('')}</div>`;
  function play() {
    const g = S.g, G = GAMES[g.k], head = `<h2 class="gname">${G.i} ${G.n}</h2>`;
    if (g.st === 'intro') return `${head}<p class="huge">${G.how}</p>${bar()}`;
    if (g.alive) {
      const mid = g.paused ? '<p class="huge">Пауза</p>' : g.k === 'freeze' ? (g.st === 'music' ? '<p class="mega">Танцуем!</p>' : '<p class="mega ice">Замри!</p>')
        : g.k === 'potion' ? (g.st === 'boom' ? `<p class="mega boom">Бабах!</p><p>${P(g.boom) ? esc(P(g.boom).n) : 'Кто-то'} весь в зелье</p>` : `<p class="huge">Котёл у игрока</p>${chips([g.holder], 'xl')}<p>Передач: ${g.pass}</p>`)
        : g.k === 'duel' ? (g.st === 'pick' ? `<p class="huge">Выбирайте заклинание!</p><p>Готовы ${g.done.length} из ${g.alive.length}</p>` : `<p>Тёмный Лорд применил</p><p class="huge">${SPELLS[g.lord].join(' ')}!</p><p class="verdict ${g.fell.length ? 'trap' : ''}">${g.mercy ? 'Проиграли все разом, Тёмный Лорд даёт ещё шанс' : g.fell.length ? 'Повержены: ' + g.fell.filter(P).map(id => esc(P(id).n)).join(', ') : 'Все устояли!'}</p>`)
        : g.st === 'cmd' ? `<p class="huge">${S.live ? 'Слушайте ведущего' : esc(g.text)}</p>`
        : `<p class="huge">${esc(g.text)}</p><p class="verdict ${g.trap ? 'trap' : ''}">${g.k === 'flies' ? (g.trap ? 'Не летает! Кто поднял руки, вылетает' : 'Летает! Кто не поднял руки, вылетает') : g.trap ? 'Ловушка! Кто выполнил, вылетает' : 'Кто не выполнил, вылетает'}</p>`;
      return `${head}<div class="mid">${mid}</div>${bar()}<div class="alive"><h3>В игре ${g.alive.length} из ${g.alive.length + g.out.length}</h3>${chips(g.alive)}${g.out.length ? `<h3>Вылетели</h3>${chips([...g.out].reverse().map(o => o.id), 'gone')}` : ''}</div>`;
    }
    if (isQuiz(g)) return `${head}<small class="step">Вопрос ${g.n} из 7</small><p class="huge q">${esc(g.q)}</p><div class="opts">${g.opts.map((o, i) => `<div class="o${i} ${g.st === 'show' ? (i === g.r ? 'yes' : 'no') : ''}"><span>${esc(o)}</span>${g.counts ? `<b>${g.counts[i]}</b>` : ''}</div>`).join('')}</div>${bar()}${g.note ? `<p class="note">${esc(g.note)}</p>` : ''}<div class="alive">${g.st === 'ask' ? `<h3>Ответили ${g.done.length} из ${ids().length}</h3>` : g.ok.length ? `<h3>Ответили верно</h3>${chips(g.ok)}` : '<h3>Никто не угадал</h3>'}</div>`;
    if (g.k === 'react') return `${head}<small class="step">Попытка ${g.n} из 3</small>` + (g.st === 'show' ? `<ol class="big-list">${g.list.slice(0, 10).map(([id, ms]) => `<li>${chip(id)}<b>${ms === null ? 'фальстарт' : ms + ' мс'}</b></li>`).join('') || '<li>Никто не нажал</li>'}</ol>` : `<p class="mega ${g.st}">${g.st === 'go' ? 'Жми!' : 'Ждём…'}</p>`);
    if (isTap(g)) { const rows = tugRows(g), mx = Math.max(1, ...rows.map(r => r.v)); return `${head}<p class="mega">${g.st === 'ready' ? 'Приготовились' : g.st === 'go' ? (g.k === 'snitch' ? 'Ловите!' : 'Стучите!') : 'Стоп!'}</p>${bar()}<div class="tug">${rows.map(r => `<div style="--c:${r.id ? color(r.id) : TEAMS[r.t].c};--w:${r.v / mx * 100}%"><i></i><span>${r.id ? P(r.id).a + ' ' + esc(P(r.id).n) : TEAMS[r.t].n}</span><b>${Math.round(r.v)}</b></div>`).join('')}</div>`; }
    if (isTalk(g)) return `${head}<div class="mid"><p class="huge">${P(g.who) ? P(g.who).a + ' ' + esc(P(g.who).n) : ''}${g.st === 'ready' ? ', ваш выход!' : g.st === 'go' ? (g.k === 'croc' ? ' показывает' : ' объясняет') : ': ' + plural(g.words.length, 'слово', 'слова', 'слов')}</p><p>${S.teamsN && P(g.who) ? `Отгадывает факультет «${TEAMS[P(g.who).t].n}»` : 'Отгадывают все'}</p></div>${bar()}<div class="alive"><h3>Отгадано: ${g.words.length}</h3><div class="chips">${g.words.map(w => `<span class="chip">${esc(w)}</span>`).join('')}</div></div>`;
    if (g.k === 'wit') return `${head}<small class="step">Раунд ${g.n} из 3</small><p class="huge q">${esc(g.q)}</p>${bar()}` + (g.st === 'write' ? `<div class="alive"><h3>Придумали ${g.done.length} из ${ids().length}</h3><p>Пишите на телефонах</p></div>`
      : g.st === 'vote' ? `<div class="jokes">${g.texts.map(t => `<p>${esc(t)}</p>`).join('')}</div><h3>Проголосовали ${g.done.length} из ${ids().length}</h3>`
      : `<div class="jokes">${g.list.map(([id, n, t]) => `<p>${esc(t)}<span>${chip(id)}<b>${plural(n, 'голос', 'голоса', 'голосов')}</b></span></p>`).join('') || '<p>Все слишком серьёзные</p>'}</div>`);
    if (g.k === 'who') return `${head}<small class="step">Раунд ${g.n} из 5</small><p class="huge q">${esc(g.q)}</p>${bar()}` + (g.st === 'ask' ? `<div class="alive"><h3>Проголосовали ${g.done.length} из ${ids().length}</h3></div>` : `<ol class="big-list">${g.list.slice(0, 6).map(([id, n]) => `<li>${chip(id)}<b>${plural(n, 'голос', 'голоса', 'голосов')}</b></li>`).join('') || '<li>Никто не проголосовал</li>'}</ol>`);
    return head;
  }
  function result() {
    const l = S.last; if (!l) return lobby();
    return `<h2 class="gname">${GAMES[l.k].i} ${GAMES[l.k].n}</h2><h1>${l.win.length ? (l.win.length > 1 ? 'Победители' : 'Победитель') : 'Игра окончена'}</h1>${chips(l.win.filter(P), 'xl')}<p class="gains">${l.gain.filter(x => P(x[0])).slice(0, 12).map(([id, n]) => `<span>${esc(P(id).n)} <b>+${n}</b></span>`).join('')}</p>${table()}`;
  }
  function controls() {
    if (S.phase === 'play') return btn('next', S.g.paused ? 'Продолжить' : 'Дальше', '', 'go') + (S.g.alive && S.g.st !== 'intro' && !S.g.paused ? btn('pause', 'Пауза') : '') + btn('end', 'Закончить игру') + tools();
    return `<div class="games">${Object.entries(GAMES).filter(([, G]) => more || !G.more).map(([k, G]) => btn('start', `<b>${G.i}</b>${G.n}`, k)).join('')}</div>
      <span class="seg">${[0, 2, 3, 4].map(n => btn('teams', n ? n + ' факультета' : 'Без факультетов', n, S.teamsN === n ? 'on' : '')).join('')}</span>${ids().length && S.teamsN ? btn('mix', S.sorted ? 'Распределить заново' : 'Распределяющая шляпа', '', S.sorted ? '' : 'go') : ''}${S.phase !== 'lobby' ? btn('lobby', 'Показать QR') : ''}${ids().some(id => P(id).s) ? btn('final', 'Подвести итоги') : ''}${S.phase === 'final' ? btn('zero', 'Обнулить очки') : ''}` + btn('more', more ? 'Скрыть старые игры' : 'Ещё игры') + (botIds().length < BOTS.length ? btn('bot', 'Добавить бота') : '') + (botIds().length ? btn('nobot', 'Убрать ботов') : '') + tools();
  }
  const tools = () => btn('live', S.live ? 'Задания читает ведущий' : 'Задания читает приложение') + btn('mute', muted ? 'Включить звук' : 'Выключить звук') + btn('host', 'Пульт на телефон') + btn('full', 'Во весь экран');

  function render() {
    if (!$('.screen')) $('#app').innerHTML = `<div class="screen"><header><h1>Новый год в Хогвартсе</h1><span id="net"></span><button data-c="qr" id="mini"></button></header><main id="stage"></main><aside id="board"></aside><footer id="ctl"></footer><div id="dlg"></div></div>`;
    $('.screen').dataset.st = S.phase + '-' + (S.g?.k || '') + '-' + (S.g?.st || '');
    put($('#net'), up ? '' : 'Связь пропала, переподключаемся…');
    put($('#mini'), S.phase === 'lobby' ? '' : `<span>Войти в игру<b>${S.code}</b></span>${qr(joinUrl())}`);
    put($('#stage'), S.phase === 'play' ? play() : S.phase === 'result' ? result() : S.phase === 'final' ? final() : S.phase === 'sort' ? sorting() : lobby());
    put($('#board'), board()); put($('#ctl'), controls());
    put($('#dlg'), dialog ? `<div class="dlg" data-c="${dialog}"><div><h2>${dialog === 'host' ? 'Пульт ведущего' : 'Вход для гостей'}</h2><div class="qr">${qr(dialog === 'host' ? hostUrl() : joinUrl())}</div><p>${dialog === 'host' ? 'Отсканируйте телефоном ведущего. Гостям этот код не показывайте: с него управляют игрой.' : 'Код комнаты ' + S.code}</p><button data-c="${dialog}">Закрыть</button></div></div>` : '');
    World.sync(S, tugRows3d); tick();
  }
  const tugRows3d = g => S.teamsN ? tugRows(g).map(r => ({ v: r.v, c: TEAMS[r.t].c })) : tugRows(g).map(r => ({ v: r.v, c: '#ffd98a' }));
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
    if (QS.get('gfx') !== '0') World.start(document.getElementById('world'), Sound.play).then(() => World.sync(S, tugRows3d)).catch(e => console.warn('3D недоступно, играем без него:', e.message));
  }
  return {
    async create() {
      audio(); document.getElementById('app').innerHTML = '<p class="wait">Ищем сервер для связи с телефонами…</p>';
      const b = await findBroker();
      if (b < 0) { document.getElementById('app').innerHTML = '<main class="home"><h1>Нет связи</h1><p>Не получилось соединиться с сервером. Проверьте интернет. Рабочая сеть, VPN или антивирус могут блокировать связь: попробуйте раздать интернет с телефона.</p><button class="big" onclick="location.reload()">Попробовать снова</button></main>'; return; }
      S = { code: b + String(rnd(1e5)).padStart(5, '0'), key: uid(), teamsN: 2, players: {}, order: [], bonus: [0, 0, 0, 0], phase: 'lobby', g: null, last: null, live: false, used: {} };
      connect();
    },
    resume(s) { audio(); S = s; ids().forEach(id => { P(id).on = P(id).bot ? 1 : 0; P(id).h = P(id).h === 1 || P(id).t < 0 ? 0 : P(id).h ?? 2; P(id).wait = 0; }); connect(); },
  };
})();
