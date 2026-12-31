{
  const start = () => {
    const m = location.hash.match(/^#(\d{6})(?:-([0-9a-f]+))?$/);
    if (m) { m[2] ? Phone.host(m[1], m[2]) : Phone.join(m[1]); return; }
    const saved = store.get('screen');
    const fresh = saved && saved.at > Date.now() - 12 * 3600e3 && Object.keys(saved.S.players).length;
    document.getElementById('app').innerHTML = `<main class="home"><div class="moon"></div><h1>Новый год в Хогвартсе</h1>
      <p>Откройте эту страницу на ноутбуке или телевизоре. Гости подключатся с телефонов по QR-коду.</p>
      <button class="big" id="new">Создать игру</button>
      ${fresh ? `<button class="big alt" id="old">Продолжить игру ${esc(saved.S.code)}</button>` : ''}
      <form id="code"><label for="c">Вы гость? Введите код с экрана</label><div><input id="c" inputmode="numeric" maxlength="6" placeholder="000000" autocomplete="off"><button>Войти</button></div></form></main>`;
    document.getElementById('new').onclick = () => Screen.create();
    if (fresh) document.getElementById('old').onclick = () => Screen.resume(saved.S);
    document.getElementById('code').onsubmit = e => {
      e.preventDefault(); const v = document.getElementById('c').value.trim();
      /^\d{6}$/.test(v) ? location.hash = v : toast('В коде 6 цифр');
    };
  };
  // Снег рисуем один раз, поверх страницы он не мешает нажатиям.
  document.getElementById('snow').innerHTML = Array.from({ length: 26 }, () => `<i style="left:${rnd(100)}%;--s:${3 + rnd(5)}px;animation-duration:${9 + rnd(12)}s;animation-delay:-${rnd(20)}s"></i>`).join('');
  addEventListener('hashchange', () => location.reload());
  // Если на сайте есть версия новее, открываем сразу её, минуя сохранённую копию.
  fetch('version.json?' + Date.now(), { cache: 'no-store' }).then(r => r.json()).then(v => {
    if (v.v > VERSION && QS.get('v') !== String(v.v)) { QS.set('v', v.v); location.search = QS; } else start();
  }).catch(start);
}
