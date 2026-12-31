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
const HAT = '<svg class="hat" viewBox="0 0 220 200" aria-hidden="true"><defs><linearGradient id="hatA" x1="0" x2="1"><stop offset="0" stop-color="#8a5c39"/><stop offset=".45" stop-color="#6b452a"/><stop offset="1" stop-color="#33200f"/></linearGradient><linearGradient id="hatB" x1="0" x2="1" y2="1"><stop offset="0" stop-color="#7a5033"/><stop offset="1" stop-color="#2a190c"/></linearGradient></defs><path class="brim" d="M8 168c30-20 60-26 102-26s74 8 102 26c-20 20-60 26-102 26S28 188 8 168z"/><path class="cone" d="M48 158c14-40 20-74 34-104 10-22 34-44 62-42 14 1 22 12 14 18-10 8-26 4-30 18 20 34 32 68 44 110-40 14-84 14-124 0z"/><path class="fold" d="M70 104c14 8 24 6 34-2m18 0c10 8 22 8 32 0M66 138c30 12 60 12 92-2"/><path class="band" d="M50 150c40 14 82 14 121 0l3 12c-42 14-86 14-128 0z"/></svg>';
