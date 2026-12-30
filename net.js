// Связь: экран и телефоны обмениваются сообщениями через публичный MQTT-сервер.
// Первая цифра кода комнаты — номер сервера, поэтому все попадают на один и тот же.
const QS = new URLSearchParams(location.search);
const BROKERS = QS.get('b') ? [QS.get('b')] : [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
];
const topic = (code, x) => `igraem-vmeste/v1/${code}/${x}`;
const rnd = n => Math.floor(Math.random() * n);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), b => b.toString(16).padStart(2, '0')).join('');
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem('iv-' + k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('iv-' + k, JSON.stringify(v)); } catch {} },
};
const parse = b => { try { return JSON.parse(b.toString()); } catch { return null; } };
const plural = (n, a, b, c) => { const d = n % 10, h = n % 100; return n + ' ' + (d === 1 && h !== 11 ? a : d > 1 && d < 5 && (h < 12 || h > 14) ? b : c); };
function toast(t) { const e = document.getElementById('toast'); e.textContent = t; e.className = 'on'; clearTimeout(toast.t); toast.t = setTimeout(() => e.className = '', 3500); }
// Перерисовывает блок, только если его содержимое изменилось: иначе терялись бы нажатия.
function put(el, html) { if (el && el._h !== html) { el._h = html; el.innerHTML = html; } }

function link(url, subs, onMsg, onUp, onDown, will) {
  const c = mqtt.connect(url, { clientId: 'iv' + uid(), clean: true, keepalive: 20, reconnectPeriod: 1500, connectTimeout: 7000, will });
  c.on('connect', () => c.subscribe(subs, { qos: 1 }, e => e ? c.reconnect() : onUp()));
  c.on('message', (t, b) => { const m = parse(b); if (m && typeof m === 'object') onMsg(m, t); });
  c.on('close', onDown); c.on('error', () => {});
  return { send: (t, m, qos = 1) => c.publish(t, JSON.stringify(m), { qos }), end: () => c.end(true) };
}
// Находит сервер, который действительно возвращает сообщения.
async function findBroker() {
  for (let i = 0; i < BROKERS.length; i++) {
    const ok = await new Promise(res => {
      const t = topic('test', uid()); let l;
      const done = v => { clearTimeout(tm); l.end(); res(v); };
      const tm = setTimeout(() => done(false), 8000);
      l = link(BROKERS[i], [t], () => done(true), () => l.send(t, { ok: 1 }), () => {});
    });
    if (ok) return i;
  }
  return -1;
}
async function stayAwake() {
  const f = async () => { try { if (document.visibilityState === 'visible') await navigator.wakeLock?.request('screen'); } catch {} };
  f(); document.addEventListener('visibilitychange', f);
}
