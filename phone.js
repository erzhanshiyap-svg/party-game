// Телефон гостя и пульт ведущего.
const Phone = (() => {
  let code, net, S, up = false, deadline = 0, mine = {}, word = '', me = store.get('me') || { id: uid(), n: '', a: AVATARS[rnd(AVATARS.length)] }, joined = false, taps = 0, goAt = 0, key = '', lastOut = 0, helloAt = 0;
  const $ = q => document.querySelector(q);
  const send = (t, x = {}, qos) => net.send(topic(code, 'a'), { t, id: me.id, ...x }, qos);
  const G = () => S.g, P = () => S.players[me.id];
  const live = () => { stayAwake(); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && up) send('hello'); }); };

  function connect(will) {
    const b = BROKERS[+code[0]];
    if (!b) { $('#app').innerHTML = '<main class="home"><h1>Код не подходит</h1><p>Проверьте цифры на большом экране.</p></main>'; return false; }
    net = link(b, [topic(code, 's'), topic(code, 'p/' + me.id)], (m, t) => {
      if (t.endsWith('/s')) { if (S && S.sess === m.sess && m.seq <= S.seq) return; onState(m); }
      else { word = m.w || ''; draw(); }
    }, () => { up = true; if (joined) send('join', { n: me.n, a: me.a }); send('hello'); draw(); }, () => { up = false; draw(); }, will);
    return true;
  }
  function onState(m) {
    const was = S; S = m; deadline = m.left ? performance.now() + m.left : 0;
    const g = m.g, o = was?.g;
    if (g && (!o || o.k !== g.k || o.n !== g.n)) { mine = {}; if (g.k !== 'tug' || !o || o.k !== 'tug') taps = 0; word = g.k === 'croc' && o?.who === g.who ? word : ''; }
    if (g?.k === 'react' && g.st === 'go' && o?.st !== 'go') goAt = 0;
    if (g && g.st !== o?.st && ['cmd', 'still', 'ask', 'go'].includes(g.st)) navigator.vibrate?.(60);
    // Если вход потерялся по дороге, повторяем.
    if (!key && joined && !P()) send('join', { n: me.n, a: me.a });
    else if (!key && P() && !P().on && Date.now() - helloAt > 1500) { helloAt = Date.now(); send('hello'); }
    draw();
    if (g?.k === 'react' && g.st === 'go' && !goAt) requestAnimationFrame(() => { goAt = performance.now(); });
  }

  const btn = (a, t, x = '', cls = '') => `<button data-a="${a}" data-x="${esc(x)}" class="${cls}">${t}</button>`;
  const color = p => S.teamsN ? TEAMS[p.t].c : '#fff1d6';
  const score = t => { const m = S.order.filter(i => S.players[i].t === t); return Math.round((m.length ? m.reduce((s, i) => s + S.players[i].s, 0) / m.length : 0) + S.bonus[t]); };

  function main() {
    if (!S) return `<p class="lead">Ищем игру ${code}…</p><p>Большой экран должен быть включён.</p>`;
    const p = P(); if (!p) return '<p class="lead">Входим…</p>';
    const g = G();
    if (S.phase === 'play' && g) {
      const how = `<p class="lead">${GAMES[g.k].i} ${GAMES[g.k].n}</p>`;
      if (g.st === 'intro') return how + `<p>${GAMES[g.k].how}</p>`;
      if (g.alive) {
        const o = g.out.find(o => o.id === me.id);
        if (o) return `<p class="lead">Вы вылетели</p><p>Следите, чтобы остальные не жульничали.</p>` + (g.n - o.step <= 1 && mine.out ? btn('undo', 'Нажал случайно, вернуть') : '');
        if (!g.alive.includes(me.id)) return how + '<p>Эта игра уже идёт. Вы войдёте в следующую.</p>';
        return `<p class="lead">Вы в игре!</p>${btn('out', 'Я вылетел', '', 'outbtn')}<p>Ошиблись? Жмите честно.</p>`;
      }
      if (g.k === 'quiz' || g.k === 'who') {
        const sent = 'ans' in mine || g.done.includes(me.id);
        if (g.st === 'ask') return `<p class="lead">${esc(g.q)}</p>` + (sent ? `<p>Ответ принят${g.k === 'quiz' && 'ans' in mine ? ': ' + esc(g.opts[mine.ans]) : ''}. Смотрите на экран.</p>` : g.k === 'quiz' ? `<div class="opts">${g.opts.map((t, i) => btn('ans', esc(t), i, 'o' + i)).join('')}</div>` : `<div class="people">${S.order.map(i => btn('vote', `<b>${S.players[i].a}</b>${esc(S.players[i].n)}`, i)).join('')}</div>`);
        if (g.k === 'quiz') return `<p class="lead">${g.ok.includes(me.id) ? 'Верно!' : sent ? 'Мимо' : 'Не успели'}</p><p>Правильный ответ: ${esc(g.opts[g.r])}</p>`;
        const w = S.players[g.list[0]?.[0]]; return `<p class="lead">${w ? w.a + ' ' + esc(w.n) : 'Никто не проголосовал'}</p>`;
      }
      if (g.k === 'react') {
        if (g.st === 'show') { const r = g.list.findIndex(x => x[0] === me.id); return r < 0 ? '<p class="lead">Не успели</p>' : `<p class="lead">${g.list[r][1] === null ? 'Фальстарт' : g.list[r][1] + ' мс'}</p>${g.list[r][1] === null ? '' : `<p>Место: ${r + 1}</p>`}`; }
        if ('react' in mine) return `<p class="lead">${mine.react === null ? 'Рано! Фальстарт' : Math.round(mine.react) + ' мс'}</p>`;
        return btn('react', g.st === 'go' ? 'Жми!' : 'Жди зелёный', '', 'full ' + g.st);
      }
      if (g.k === 'tug') return g.st === 'go' ? btn('tap', '<span id="taps">Стучи!</span>', '', 'full go') : `<p class="lead">${g.st === 'ready' ? 'Приготовьтесь стучать' : 'Стоп! Ваших ударов: ' + taps}</p>`;
      if (g.k === 'croc') {
        const w = S.players[g.who], team = S.teamsN && w ? w.t === p.t : true;
        if (g.who !== me.id) return `<p class="lead">${w ? w.a + ' ' + esc(w.n) + (g.st === 'show' ? ' закончил ход' : ' показывает') : ''}</p><p>${team ? 'Отгадывайте вслух!' : 'Сейчас играет другая команда. Молчите и смейтесь.'}</p>`;
        return g.st === 'ready' ? `<p class="lead">Ваш выход!</p><p>Покажите слова без звуков и подсказок губами.</p>${btn('cgo', 'Начать', '', 'big')}` : g.st === 'go' ? `<p class="word">${esc(word || '…')}</p>${btn('cok', 'Угадали', '', 'big')}${btn('cskip', 'Пропустить', '', 'big alt')}` : `<p class="lead">Отгадано: ${g.words.length}</p>`;
      }
    }
    const rank = [...S.order].sort((a, b) => S.players[b].s - S.players[a].s).indexOf(me.id) + 1;
    const got = S.last?.gain.find(x => x[0] === me.id)?.[1];
    const top = S.phase === 'result' ? `<p class="lead">${S.last.win.includes(me.id) ? 'Вы победили!' : 'Игра окончена'}</p><p>Вы получили очков: ${got || 0}</p>` : S.phase === 'final' ? `<p class="lead">Ваше место: ${rank}</p><p>Спасибо за игру!</p>` : '<p class="lead">Вы в игре!</p><p>Ведущий скоро начнёт.</p>';
    const pickT = S.teamsN && S.phase !== 'final' ? `<h2>Ваша команда</h2><div class="pick">${TEAMS.slice(0, S.teamsN).map((t, i) => btn('team', `${t.n}<small>${S.order.filter(x => S.players[x].t === i).length}</small>`, i, p.t === i ? 'on' : '').replace('<button', `<button style="--c:${t.c}"`)).join('')}</div>` : '';
    return top + pickT + `<dl><div><dt>Очки</dt><dd>${p.s}</dd></div><div><dt>Место</dt><dd>${rank}</dd></div><div><dt>Победы</dt><dd>${p.w}</dd></div><div><dt>Вылеты</dt><dd>${p.o}</dd></div></dl>`;
  }
  function draw() { if (key) return drawHost(); if (!joined || !$('#pm')) return; const p = S && P();
    put($('#ph'), p ? `<b>${p.a}</b><span>${esc(p.n)}</span><em>${p.s}</em>` : ''); $('.phone').style.setProperty('--c', p ? color(p) : '#fff1d6');
    put($('#pn'), up ? '' : 'Связь пропала, переподключаемся…'); put($('#pm'), main()); }

  function act(a, x) {
    const g = S?.g;
    if (a === 'out') { mine.out = 1; lastOut = Date.now(); send('out'); navigator.vibrate?.(200); }
    if (a === 'undo' && Date.now() - lastOut > 700) { delete mine.out; send('undo'); }
    if (a === 'team') send('team', { x: +x });
    if (a === 'ans' && !('ans' in mine)) { mine.ans = +x; send('ans', { n: g.n, x: +x }); draw(); }
    if (a === 'vote' && !('ans' in mine)) { mine.ans = x; send('ans', { n: g.n, x }); draw(); }
    if (a === 'react' && !('react' in mine)) { mine.react = g.st === 'go' && goAt ? performance.now() - goAt : g.st === 'go' ? 80 : null; send('react', { n: g.n, x: mine.react }); draw(); }
    if (a === 'tap') { taps++; const e = $('#taps'); if (e) e.textContent = taps; }
    if (a === 'cgo' || a === 'cok' || a === 'cskip') send(a);
  }

  /* ---------- пульт ведущего ---------- */
  const cmd = (c, x) => net.send(topic(code, 'a'), { t: 'cmd', key, c, x });
  function drawHost() {
    if (!$('#pm')) return; put($('#pn'), up ? '' : 'Связь пропала, переподключаемся…');
    if (!S) return put($('#pm'), '<p class="lead">Ищем большой экран…</p>');
    const g = G(), b = (c, t, x = '', cls = '') => `<button data-h="${c}" data-x="${esc(x)}" class="${cls}">${t}</button>`;
    const person = (i, extra) => `<span>${S.players[i].a} ${esc(S.players[i].n)}</span>${extra}`;
    let h;
    if (S.phase === 'play' && g) {
      h = `<p class="lead">${GAMES[g.k].i} ${GAMES[g.k].n}</p>`;
      if (g.text && g.st !== 'intro') h += `<p class="word">${esc(g.text)}</p>` + (g.st === 'check' ? `<p>${g.trap ? (g.k === 'flies' ? 'Не летает. Вылетают поднявшие руки.' : 'Это была ловушка.') : 'Отметьте, кто ошибся.'}</p>` : S.live ? '<p>Прочитайте вслух слово в слово, затем нажмите «Дальше».</p>' : '');
      if (g.q) h += `<p>${esc(g.q)}</p>`;
      h += b('next', g.paused ? 'Продолжить' : 'Дальше', '', 'big') + `<div class="row">${g.alive && g.st !== 'intro' && !g.paused ? b('pause', 'Пауза') : ''}${b('end', 'Закончить игру')}</div>`;
      if (g.alive) h += `<h2>В игре ${g.alive.length}</h2><ul>${g.alive.filter(i => S.players[i]).map(i => `<li>${person(i, b('flip', 'Вылетел', i))}</li>`).join('')}</ul>${g.out.length ? `<h2>Вылетели</h2><ul>${g.out.filter(o => S.players[o.id]).map(o => `<li>${person(o.id, b('flip', 'Вернуть', o.id))}</li>`).join('')}</ul>` : ''}`;
    } else h = `<p class="lead">Выберите игру</p><div class="people">${Object.entries(GAMES).map(([k, x]) => b('start', `<b>${x.i}</b>${x.n}`, k)).join('')}</div>
      <h2>Команды</h2><div class="row">${[0, 2, 3, 4].map(n => b('teams', n || 'Нет', n, S.teamsN === n ? 'on' : '')).join('')}${S.teamsN ? b('mix', 'Перемешать') : ''}</div>
      <div class="row">${b('lobby', 'Показать QR')}${b('final', 'Подвести итоги')}</div>
      <div class="row">${b('bot', 'Добавить бота')}${S.order.some(i => S.players[i].bot) ? b('nobot', 'Убрать ботов') : ''}</div>
      <h2>Игроки: ${S.order.length}</h2><ul>${S.order.map(i => `<li>${person(i, b('kick', 'Убрать', i))}</li>`).join('')}</ul>`;
    put($('#pm'), h + `<div class="row">${b('live', S.live ? 'Задания читаю я' : 'Задания читает приложение')}${b('mute', S.muted ? 'Включить звук' : 'Выключить звук')}</div>`);
  }

  const shell = cls => { $('#app').innerHTML = `<div class="phone ${cls}"><header id="ph"></header><p id="pn"></p><main id="pm"></main></div>`; };
  function enter() {
    joined = true; store.set('me', me); store.set('room', code); shell('');
    if (!connect({ topic: topic(code, 'a'), payload: JSON.stringify({ t: 'bye', id: me.id }), qos: 1 })) return;
    live(); setInterval(() => { if (taps && S?.g?.k === 'tug' && up) send('tap', { x: taps }, 0); }, 300);
    // Скорость важна только здесь, остальное срабатывает по обычному нажатию.
    const fast = e => { const b = e.target.closest('[data-a=tap],[data-a=react]'); if (b) act(b.dataset.a); };
    document.addEventListener('pointerdown', fast);
    document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && !['tap', 'react'].includes(b.dataset.a)) act(b.dataset.a, b.dataset.x); });
    draw();
  }
  return {
    join(c) {
      code = c; if (me.n && store.get('room') === c) return enter();
      const form = () => {
        $('#app').innerHTML = `<main class="home phone-join"><h1>Как вас зовут?</h1><form id="f"><input id="nm" maxlength="14" placeholder="Имя" autocomplete="off" aria-label="Имя"><p>Выберите, кем быть</p><div class="ava">${AVATARS.map(a => `<button type="button" class="${a === me.a ? 'on' : ''}">${a}</button>`).join('')}</div><button class="big">Войти в игру</button></form></main>`;
        $('#nm').value = me.n;
        document.querySelectorAll('.ava button').forEach(b => b.onclick = () => { me.a = b.textContent; $('.ava .on')?.classList.remove('on'); b.classList.add('on'); });
        $('#f').onsubmit = e => { e.preventDefault(); me.n = $('#nm').value.trim(); me.n ? enter() : toast('Напишите имя'); };
      }; form();
    },
    host(c, k) { code = c; key = k; shell('host'); if (connect()) live();
      document.addEventListener('click', e => { const b = e.target.closest('[data-h]'); if (b) cmd(b.dataset.h, b.dataset.x); }); drawHost(); },
  };
})();
