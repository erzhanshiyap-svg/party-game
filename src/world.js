// 3D-зал на общем экране. Сам решает, что показать, по состоянию игры: World.sync(S).
// Если WebGL или three.js недоступны, игра идёт дальше на обычном фоне.
const World = { sync() {}, ready: false, async start(canvas, sound) {
  const T = await import('three');
  const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { ShaderPass }, { OutputPass }, { RoomEnvironment }] = await Promise.all([
    import('three/addons/postprocessing/EffectComposer.js'), import('three/addons/postprocessing/RenderPass.js'), import('three/addons/postprocessing/UnrealBloomPass.js'),
    import('three/addons/postprocessing/ShaderPass.js'), import('three/addons/postprocessing/OutputPass.js'), import('three/addons/environments/RoomEnvironment.js')]);
  const R = Math.random, V3 = T.Vector3, TAU = Math.PI * 2, rr = (a, b) => a + R() * (b - a), clamp = T.MathUtils.clamp;
  const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));           // плавное затухание, не зависит от FPS

  const renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  const scene = new T.Scene(); scene.background = new T.Color(0x0a1024); scene.fog = new T.FogExp2(0x101a38, .034);
  const pm = new T.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .28; pm.dispose();
  const cam = new T.PerspectiveCamera(42, 1, .1, 90);

  /* ---------- процедурные текстуры ---------- */
  const SZ = 512;
  function noise(cells, seed) {                   // бесшовный плавный шум
    const g = new Float32Array(cells * cells); let s = seed; for (let i = 0; i < g.length; i++) { s = (s * 16807) % 2147483647; g[i] = s / 2147483647; }
    return (x, y) => { x *= cells; y *= cells; const xi = Math.floor(x), yi = Math.floor(y); let u = x - xi, v = y - yi; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
      const q = (a, b) => g[((b % cells + cells) % cells) * cells + (a % cells + cells) % cells];
      return (q(xi, yi) * (1 - u) + q(xi + 1, yi) * u) * (1 - v) + (q(xi, yi + 1) * (1 - u) + q(xi + 1, yi + 1) * u) * v; };
  }
  const fbm = seed => { const o = [4, 9, 19, 41, 83].map((c, i) => noise(c, seed + i * 97)); return (x, y) => o.reduce((s, f, i) => s + f(x, y) * [.42, .26, .16, .1, .06][i], 0); };
  function canvasTex(draw, repeat, color) {
    const c = document.createElement('canvas'); c.width = c.height = SZ; draw(c.getContext('2d')); const t = new T.CanvasTexture(c);
    t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(...repeat); t.anisotropy = 4; if (color) t.colorSpace = T.SRGBColorSpace; return t;
  }
  const pixels = (g, f) => { const d = g.createImageData(SZ, SZ); for (let y = 0, i = 0; y < SZ; y++) for (let x = 0; x < SZ; x++, i += 4) { const c = f(x / SZ, y / SZ); d.data[i] = c[0]; d.data[i + 1] = c[1]; d.data[i + 2] = c[2]; d.data[i + 3] = 255; } g.putImageData(d, 0, 0); };
  function scratches(g, n, a) { for (let i = 0; i < n; i++) { g.strokeStyle = `rgba(${R() < .5 ? '255,255,255' : '0,0,0'},${R() * a})`; g.lineWidth = rr(.4, 1.6); const x = R() * SZ, y = R() * SZ, k = R() * TAU, l = rr(10, 90); g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(k) * l / 2 + rr(-6, 6), y + Math.sin(k) * l / 2, x + Math.cos(k) * l, y + Math.sin(k) * l); g.stroke(); } }
  // Материал: цвет, рельеф и шероховатость берутся из одного рисунка шума.
  function surface({ a, b, seed, repeat = [1, 1], rough = [.6, .95], metal = 0, bump = 1, grain, marks = 60, lines, ...rest }) {
    const f = fbm(seed), h = (x, y) => clamp(grain ? f(x * grain[0] % 1, y * grain[1] % 1) : f(x, y), 0, 1), A = new T.Color(a).convertLinearToSRGB(), B = new T.Color(b).convertLinearToSRGB();
    const stone = (g, w, col) => { if (!lines) return; g.strokeStyle = col; g.lineWidth = w; const n = lines, s = SZ / n; for (let r = 0; r < n; r++) { g.beginPath(); g.moveTo(0, r * s); g.lineTo(SZ, r * s); g.stroke(); for (let c = 0; c < n / 2; c++) { const x = (c * 2 + r % 2) * s; g.beginPath(); g.moveTo(x, r * s); g.lineTo(x, (r + 1) * s); g.stroke(); } } };
    return new T.MeshStandardMaterial({ metalness: metal, bumpScale: bump, roughness: 1, ...rest,
      map: canvasTex(g => { pixels(g, (x, y) => { const k = h(x, y); return [(A.r + (B.r - A.r) * k) * 255, (A.g + (B.g - A.g) * k) * 255, (A.b + (B.b - A.b) * k) * 255]; }); scratches(g, marks, .12); stone(g, 7, 'rgba(0,0,0,.55)'); }, repeat, true),
      bumpMap: canvasTex(g => { pixels(g, (x, y) => { const k = h(x, y) * 255; return [k, k, k]; }); scratches(g, marks * 2, .4); stone(g, 9, '#000'); }, repeat),
      roughnessMap: canvasTex(g => { pixels(g, (x, y) => { const k = (rough[0] + (rough[1] - rough[0]) * h(y, x)) * 255; return [0, k, 0]; }); }, repeat) });
  }
  const M = {
    floor: surface({ a: '#23262f', b: '#5b5f6c', seed: 11, repeat: [7, 14], rough: [.28, .8], lines: 4, bump: 2.2, marks: 120 }),
    wall: surface({ a: '#2a2d38', b: '#565a68', seed: 23, repeat: [6, 2.4], rough: [.75, 1], lines: 8, bump: 3 }),
    wood: surface({ a: '#2c170b', b: '#7a4a25', seed: 37, repeat: [1, 6], rough: [.35, .75], grain: [4, 1], bump: 1.4 }),
    leather: surface({ a: '#3d2414', b: '#7a4d2c', seed: 51, repeat: [3, 2], rough: [.62, .95], bump: 4, marks: 160, side: T.DoubleSide }),
    iron: surface({ a: '#15161a', b: '#43454d', seed: 67, repeat: [2, 1], rough: [.35, .8], metal: .85, bump: 2.4, marks: 200 }),
    gold: surface({ a: '#b57a1c', b: '#ffd77a', seed: 79, repeat: [2, 1], rough: [.16, .42], metal: 1, bump: .5, marks: 90 }),
    needle: surface({ a: '#0b2414', b: '#2c6b3c', seed: 91, repeat: [5, 3], rough: [.7, 1], bump: 5, marks: 500 }),
    wax: surface({ a: '#d8c6a0', b: '#fff3d6', seed: 13, rough: [.45, .7], bump: .6, marks: 10 }),
  };

  /* ---------- зал ---------- */
  const add = (geo, mat, x, y, z, cast = true, parent = scene) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m; };
  add(new T.PlaneGeometry(26, 60), M.floor, 0, 0, -18, false).rotation.x = -Math.PI / 2;
  for (const s of [-1, 1]) { const w = add(new T.PlaneGeometry(60, 15), M.wall, s * 10.5, 7.5, -18, false); w.rotation.y = -s * Math.PI / 2; }
  add(new T.PlaneGeometry(22, 15), M.wall, 0, 7.5, -36, false);
  const arch = (w, h) => { const s = new T.Shape(); s.moveTo(-w / 2, 0); s.lineTo(-w / 2, h * .62); s.quadraticCurveTo(-w / 2, h * .86, 0, h); s.quadraticCurveTo(w / 2, h * .86, w / 2, h * .62); s.lineTo(w / 2, 0); return new T.ShapeGeometry(s, 8); };
  const glassTex = canvasTex(g => { const l = g.createLinearGradient(0, 0, 0, SZ); l.addColorStop(0, '#d9e8ff'); l.addColorStop(1, '#3d62b8'); g.fillStyle = l; g.fillRect(0, 0, SZ, SZ); g.strokeStyle = '#05070f'; g.lineWidth = 14; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 128, 0); g.lineTo(i * 128, SZ); g.moveTo(0, i * 128); g.lineTo(SZ, i * 128); g.stroke(); } }, [.62, .32], true);
  const glass = new T.MeshStandardMaterial({ color: 0x0a1024, emissive: 0x9fc0ff, emissiveMap: glassTex, emissiveIntensity: .9, roughness: .15, metalness: .1 });
  const shaftTex = canvasTex(g => { const l = g.createLinearGradient(0, 0, 0, SZ); l.addColorStop(0, '#fff'); l.addColorStop(1, '#000'); g.fillStyle = l; g.fillRect(0, 0, SZ, SZ); const e = g.createLinearGradient(0, 0, SZ, 0); e.addColorStop(0, '#000'); e.addColorStop(.3, 'rgba(0,0,0,0)'); e.addColorStop(.7, 'rgba(0,0,0,0)'); e.addColorStop(1, '#000'); g.fillStyle = e; g.fillRect(0, 0, SZ, SZ); }, [1, 1]);
  const shaft = new T.MeshBasicMaterial({ map: shaftTex, color: 0x5f86d8, transparent: true, opacity: .1, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false });
  const pil = new T.InstancedMesh(new T.CylinderGeometry(.42, .55, 13, 14), M.wall, 14), mx = new T.Matrix4(); pil.castShadow = pil.receiveShadow = true; scene.add(pil);
  for (let i = 0; i < 7; i++) for (const s of [0, 1]) {
    const x = s ? 9.6 : -9.6, z = 4 - i * 6.4; pil.setMatrixAt(i * 2 + s, mx.makeTranslation(x, 6.5, z));
    if (i < 6) { const w = add(arch(2.2, 6.6), glass, s ? 10.42 : -10.42, 3.4, z - 3.2, false); w.rotation.y = s ? -Math.PI / 2 : Math.PI / 2; if (!s && i < 5) { const b = add(new T.PlaneGeometry(2.2, 13), shaft, -6.4, 4, z - 3.2, false); b.castShadow = b.receiveShadow = false; b.rotation.set(0, Math.PI / 2, 0); b.rotateX(.72); } }
  }
  { const w = add(arch(6, 10), glass, 0, 2.4, -35.9, false); w.castShadow = false; }
  for (const x of [-7, -3.9, 3.9, 7]) { add(new T.BoxGeometry(1.5, .16, 26), M.wood, x, 1.05, -17); add(new T.BoxGeometry(.9, 1, 25), M.wood, x, .5, -17); }
  // ёлки с шарами и огоньками
  const lamps = []; const ball = new T.InstancedMesh(new T.SphereGeometry(.13, 12, 10), new T.MeshStandardMaterial({ metalness: .9, roughness: .18, bumpMap: M.gold.bumpMap, bumpScale: .4 }), 120); let bi = 0; scene.add(ball);
  for (const [x, z, k] of [[-6.6, -3.2, 1], [6.9, -4.4, 1.15], [-7.4, -13, 1.3], [7.4, -15, 1.3], [0, -30, 1.9]]) {
    const t = new T.Group(); t.position.set(x, 0, z); t.scale.setScalar(k); scene.add(t); add(new T.CylinderGeometry(.16, .22, .8, 8), M.wood, 0, .4, 0, true, t);
    for (let l = 0; l < 5; l++) { const g = new T.ConeGeometry(1.5 - l * .26, 1.5, 26, 5, false), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const n = 1 + (Math.sin(Math.atan2(p.getZ(i), p.getX(i)) * 11 + l) * .09 + rr(-.05, .05)) * (.8 - p.getY(i)); p.setXYZ(i, p.getX(i) * n, p.getY(i) - (n - 1) * .8, p.getZ(i) * n); } g.computeVertexNormals(); add(g, M.needle, 0, 1.35 + l * .72, 0, true, t); }
    for (let i = 0; i < 24; i++) { const h = R(), a = i * 2.4, r = (1.36 - h * 1.12); const v = new V3(Math.cos(a) * r, .95 + h * 3.5, Math.sin(a) * r).multiplyScalar(k); v.x += x; v.z += z; ball.setMatrixAt(bi, mx.makeTranslation(v.x, v.y, v.z)); ball.setColorAt(bi++, new T.Color([0xc22a35, 0xe5b13a, 0x2f64c8, 0x2f9e63][i % 4])); lamps.push(v.clone().add(new V3(Math.cos(a + .5) * .16, .2, Math.sin(a + .5) * .16))); }
  }
  // парящие свечи
  const NC = 110, candles = new T.InstancedMesh(new T.CylinderGeometry(.045, .055, .5, 8), M.wax, NC), cpos = []; scene.add(candles);
  for (let i = 0; i < NC; i++) cpos.push({ p: new V3(rr(-8.4, 8.4), rr(4.4, 9), rr(-32, 1)), s: rr(.5, 1.2), f: R() * TAU });
  // факультетские знамёна из ткани, которую колышет сквозняк
  const flags = TEAMS.map((t, i) => { const g = new T.PlaneGeometry(1.7, 4.2, 8, 14); g.translate(0, -2.1, 0); const m = new T.Mesh(g, new T.MeshStandardMaterial({ color: new T.Color(t.c).multiplyScalar(.55), roughness: .85, bumpMap: M.leather.bumpMap, bumpScale: 1.4, side: T.DoubleSide, emissive: t.c, emissiveIntensity: .05 })); m.position.set([-5.2, -1.9, 1.9, 5.2][i], 9.3, -11); m.castShadow = true; scene.add(m); return { m, base: g.attributes.position.array.slice(), glow: .05 }; });

  /* ---------- свет ---------- */
  scene.add(new T.HemisphereLight(0x86a5ea, 0x3a2413, .75));
  const sun = new T.DirectionalLight(0xbfd2ff, 2.1); sun.position.set(-8, 13, 7); sun.target.position.set(0, 0, -2); sun.castShadow = true; sun.shadow.mapSize.set(1536, 1536); sun.shadow.radius = 5; sun.shadow.bias = -.0006; sun.shadow.normalBias = .03;
  Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -8, near: 1, far: 34 }); scene.add(sun, sun.target);
  const warm = new T.PointLight(0xffb060, 42, 20, 1.8); warm.position.set(3.2, 5.4, 3.6); const key = new T.PointLight(0xffc27a, 26, 14, 1.8); key.position.set(-3, 3.2, 4.2); const magic = new T.PointLight(0x7dff9a, 0, 12, 1.7); scene.add(warm, key, magic);

  /* ---------- частицы ---------- */
  function pool(n, blending, scale) {
    const g = new T.BufferGeometry(), pos = new Float32Array(n * 3), col = new Float32Array(n * 4), size = new Float32Array(n), P = Array.from({ length: n }, () => ({ life: 0, v: new V3() })); let next = 0;
    g.setAttribute('position', new T.BufferAttribute(pos, 3).setUsage(T.DynamicDrawUsage)); g.setAttribute('tint', new T.BufferAttribute(col, 4).setUsage(T.DynamicDrawUsage)); g.setAttribute('size', new T.BufferAttribute(size, 1).setUsage(T.DynamicDrawUsage));
    const mat = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending, uniforms: { h: { value: 900 } }, vertexShader: 'attribute vec4 tint;attribute float size;uniform float h;varying vec4 c;void main(){c=tint;vec4 m=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;gl_PointSize=min(size*h/-m.z,420.);}', fragmentShader: `varying vec4 c;void main(){float d=length(gl_PointCoord-.5)*2.;if(d>1.)discard;gl_FragColor=vec4(c.rgb,c.a*pow(1.-d,${scale}));}` });
    const o = new T.Points(g, mat); o.frustumCulled = false; scene.add(o); const c = new T.Color();
    return { mat, emit(x, y, z, vx, vy, vz, color, life, sz, o = {}) { const p = P[next]; next = (next + 1) % n; p.x = x; p.y = y; p.z = z; p.v.set(vx, vy, vz); c.set(color); p.r = c.r * (o.hot || 1); p.g = c.g * (o.hot || 1); p.b = c.b * (o.hot || 1); p.life = p.max = life; p.size = sz; p.grav = o.grav ?? 0; p.drag = o.drag ?? 1; p.grow = o.grow || 0; p.a = o.a ?? 1; p.bounce = o.bounce; },
      step(dt) { let any = false; for (let i = 0; i < n; i++) { const p = P[i]; if (p.life <= 0) { if (size[i]) { size[i] = 0; any = true; } continue; } any = true; p.life -= dt; const k = Math.exp(-p.drag * dt); p.v.multiplyScalar(k); p.v.y -= p.grav * dt; p.x += p.v.x * dt; p.y += p.v.y * dt; p.z += p.v.z * dt; if (p.y < .03 && p.grav > 0) { p.y = .03; if (p.bounce) { p.v.y *= -p.bounce; p.v.x *= .7; p.v.z *= .7; } else p.v.set(0, 0, 0); } p.size += p.grow * dt; const f = Math.max(0, p.life / p.max); pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z; col[i * 4] = p.r; col[i * 4 + 1] = p.g; col[i * 4 + 2] = p.b; col[i * 4 + 3] = p.a * Math.min(1, f * 2.2) * Math.min(1, (p.max - p.life) * 12); size[i] = p.size; } if (any) for (const a of ['position', 'tint', 'size']) g.attributes[a].needsUpdate = true; } };
  }
  const spark = pool(1600, T.AdditiveBlending, '1.7'), smoke = pool(260, T.NormalBlending, '1.1');
  const burst = (p, n, color, sp = 5, o = {}) => { for (let i = 0; i < n; i++) { const a = R() * TAU, e = Math.acos(rr(-.4, 1)), v = sp * rr(.25, 1); spark.emit(p.x, p.y, p.z, Math.cos(a) * Math.sin(e) * v, Math.cos(e) * v + (o.up || 0), Math.sin(a) * Math.sin(e) * v, Array.isArray(color) ? color[i % color.length] : color, rr(.5, 1.6) * (o.life || 1), rr(.05, .15) * (o.size || 1), { grav: 6, drag: .9, bounce: .45, hot: 2.4, ...o }); } };
  const puff = (p, n, color, sp = 1, sz = .8, a = .35) => { for (let i = 0; i < n; i++) smoke.emit(p.x + rr(-.3, .3), p.y + rr(-.1, .3), p.z + rr(-.3, .3), rr(-sp, sp), rr(.3, 1.4) * sp, rr(-sp, sp), color, rr(1.2, 2.8), sz * rr(.6, 1.2), { drag: 1.3, grow: .9, a }); };
  const dust = p => { for (let i = 0; i < 26; i++) { const a = R() * TAU; smoke.emit(p.x + Math.cos(a), .12, p.z + Math.sin(a), Math.cos(a) * rr(.6, 2), rr(.1, .5), Math.sin(a) * rr(.6, 2), 0x8a7f74, rr(.8, 1.8), rr(.3, .7), { drag: 2.4, grow: .7, a: .22 }); } };
  // снег и пламя: одна сетка точек с движением в шейдере, без работы для процессора
  const cloud = (pts, color, size, vs) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pts.flatMap(v => [v.x, v.y, v.z]), 3)); const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { t: { value: 0 }, h: { value: 900 }, c: { value: new T.Color(color) } }, vertexShader: `uniform float t,h;varying float a;void main(){vec3 p=position;float s=fract(sin(dot(position.xz,vec2(12.9,78.2)))*43758.5);a=1.;${vs} vec4 m=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;gl_PointSize=${size}*h/-m.z;a*=exp(m.z*.035);}`, fragmentShader: 'uniform vec3 c;varying float a;void main(){float d=length(gl_PointCoord-.5)*2.;if(d>1.)discard;gl_FragColor=vec4(c*(1.+pow(1.-d,5.)*3.),a*pow(1.-d,2.2));}' }); const o = new T.Points(g, m); o.frustumCulled = false; scene.add(o); m.userData.g = g; return m; };
  const snow = cloud(Array.from({ length: 900 }, () => new V3(rr(-10, 10), rr(0, 12), rr(-30, 7))), 0xcfdcff, '.05', 'p.y=mod(p.y-t*(.35+s*.5),12.);p.x+=sin(t*.6+s*40.)*.4;p.z+=cos(t*.4+s*20.)*.3;a=.75*smoothstep(0.,1.5,p.y)*smoothstep(12.,9.,p.y);');
  const flame = cloud(cpos.map(c => c.p.clone().add(new V3(0, .34, 0))), 0xff9d3c, '(.3+.05*sin(t*13.+s*60.))', 'a=.85+.15*sin(t*17.+s*90.);'); const flameGeo = flame.userData.g;
  const lampM = cloud(lamps, 0xffd58a, '.13', 'a=.55+.45*sin(t*(1.5+s*2.)+s*50.);');

  /* ---------- предметы в центре ---------- */
  const lathe = (pts, mat, seg = 56) => { const m = new T.Mesh(new T.LatheGeometry(pts.map(p => new T.Vector2(...p)), seg), mat); m.castShadow = m.receiveShadow = true; return m; };
  const stage = new T.Group(); scene.add(stage);
  const ped = lathe([[0, 0], [1.5, 0], [1.5, .16], [1.25, .24], [1.02, .34], [.95, .9], [1.08, 1.02], [1.3, 1.08], [1.3, 1.2], [0, 1.2]], M.wall, 40); stage.add(ped); const TOP = 1.2;
  const items = {}; const item = (name, y = TOP) => { const g = new T.Group(); g.position.y = y; g.visible = false; g.userData.show = 0; stage.add(g); items[name] = g; return g; };
  // шляпа: выточенный конус, который гнём, мнём и продавливаем складками лица
  const hat = item('hat'); { const m = lathe([[.02, 0], [1.05, .02], [1.55, .05], [1.92, .12], [1.95, .17], [1.55, .16], [1.12, .2], [1.02, .32], [.97, .6], [.9, .95], [.8, 1.3], [.68, 1.65], [.55, 2], [.42, 2.35], [.28, 2.7], [.14, 3], [.02, 3.15]].flatMap((p, i, a) => i < a.length - 1 ? [0, .25, .5, .75].map(k => [p[0] + (a[i + 1][0] - p[0]) * k, p[1] + (a[i + 1][1] - p[1]) * k]) : [p]), M.leather, 110);
    const g = m.geometry, p = g.attributes.position, f = fbm(7), col = new Float32Array(p.count * 3);
    const dent = (x, y, cx, cy, w, h, tilt = 0) => { const dx = x - cx, dy = y - cy - dx * tilt; return Math.exp(-(dx * dx) / (w * w) - (dy * dy) / (h * h)); };
    for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const r = Math.hypot(x, z), a = Math.atan2(x, z); let shade = 1;
      if (y > .24) { const front = Math.max(0, Math.cos(a)); const d = front * (dent(a, y, -.38, 1.28, .3, .085, -.35) + dent(a, y, .38, 1.28, .3, .085, .35) + dent(a, y, 0, .72, .62, .09, 0) * 1.25); const fold = Math.sin(y * 7.5 + Math.sin(a * 2) * 1.4) * .035 * Math.min(1, y); const k = 1 - d * .22 + fold + (f(a / TAU + .5, y / 3.2) - .5) * .2; x *= k; z *= k; shade = 1 - clamp(d, 0, 1) * .75; const b = Math.max(0, y - 1.25); x += b * b * .34; y -= b * b * .13; z += Math.sin(y * 2.4) * .06; }
      else { y += Math.sin(a * 3 + .6) * .09 * Math.max(0, r - 1) + Math.sin(a * 5) * .04 * Math.max(0, r - 1); }
      p.setXYZ(i, x, y, z); col.fill(shade, i * 3, i * 3 + 3); }
    g.setAttribute('color', new T.BufferAttribute(col, 3)); g.computeVertexNormals(); m.material = M.leather.clone(); m.material.vertexColors = true; hat.add(m); hat.scale.setScalar(.92);
    const band = new T.Mesh(new T.TorusGeometry(1.05, .07, 10, 60), M.wood); band.rotation.x = Math.PI / 2; band.position.y = .3; band.castShadow = true; hat.add(band); }
  // котёл
  const pot = item('potion'); const brew = new T.MeshStandardMaterial({ color: 0x1c5a22, emissive: 0x3dff5a, emissiveIntensity: .9, roughness: .12, metalness: 0, bumpMap: M.floor.bumpMap, bumpScale: 1 });
  pot.add(lathe([[0, .1], [.6, .12], [1.05, .4], [1.28, .85], [1.22, 1.3], [1.02, 1.58], [1.06, 1.68], [1.2, 1.74], [1.18, 1.82], [1.04, 1.8], [.96, 1.66], [1.1, 1.3], [1.14, .9], [.9, .5]], M.iron)); for (let i = 0; i < 3; i++) { const l = add(new T.CylinderGeometry(.09, .05, .4, 8), M.iron, Math.cos(i * TAU / 3) * .75, .1, Math.sin(i * TAU / 3) * .75, true, pot); l.rotation.z = Math.cos(i * TAU / 3) * .3; }
  for (const s of [-1, 1]) { const h = add(new T.TorusGeometry(.24, .05, 8, 20), M.iron, s * 1.3, 1.25, 0, true, pot); h.rotation.y = Math.PI / 2; }
  const liquid = new T.Mesh(new T.CircleGeometry(1.02, 40, 0, TAU), brew); { const g = new T.RingGeometry(.001, 1.02, 40, 9); liquid.geometry.dispose(); liquid.geometry = g; } liquid.rotation.x = -Math.PI / 2; liquid.position.y = 1.56; pot.add(liquid);
  const bub = new T.InstancedMesh(new T.SphereGeometry(1, 12, 10), new T.MeshStandardMaterial({ color: 0x2c7a30, emissive: 0x49ff66, emissiveIntensity: .6, roughness: .08, bumpMap: M.floor.bumpMap, bumpScale: .3 }), 16); pot.add(bub); const bubs = Array.from({ length: 16 }, () => ({ a: R() * TAU, r: R() * .85, k: R(), s: rr(.5, 1.4) }));
  // снитч и бладжер
  const sn = item('snitch', 2.9), ballS = add(new T.SphereGeometry(.42, 40, 28), M.gold, 0, 0, 0, true, sn); for (const r of [0, 1.1, 2.1]) { const t = add(new T.TorusGeometry(.424, .012, 6, 48), M.iron, 0, 0, 0, false, sn); t.rotation.set(r, r * .7, 0); }
  const wing = s => { const sh = new T.Shape(); sh.moveTo(0, 0); sh.quadraticCurveTo(.7, .75, 2, .72); sh.quadraticCurveTo(1.5, .5, 1.62, .34); sh.quadraticCurveTo(1.1, .28, 1.15, .1); sh.quadraticCurveTo(.6, .1, 0, -.08); const m = new T.Mesh(new T.ShapeGeometry(sh, 10), M.gold.clone()); m.material.side = T.DoubleSide; m.material.metalness = .55; m.castShadow = true; const g = new T.Group(); g.add(m); g.scale.set(s * .95, .95, .95); g.position.set(s * .32, .14, 0); sn.add(g); return g; }; const wl = wing(-1), wr = wing(1);
  const blud = item('bludger', 2); add(new T.IcosahedronGeometry(.5, 5), M.iron, 0, 0, 0, true, blud);
  const fly = [{ o: sn, p: new V3(), v: new V3(), to: new V3(), t: 0, a: 26, d: 1.9 }, { o: blud, p: new V3(-2, -1, 0), v: new V3(), to: new V3(), t: 0, a: 15, d: 1.1 }];
  // дуэль: две палочки и столкновение лучей; ею же показываем перетягивание
  const duel = item('duel', 2.7); const wands = [-1, 1].map(s => { const g = new T.Group(), m = new T.Mesh(new T.CylinderGeometry(.035, .1, 1.7, 14, 6), M.wood), h = new T.Mesh(new T.SphereGeometry(.13, 16, 12), M.gold); m.castShadow = true; h.position.y = -.85; g.add(m, h); g.position.set(s * 3.5, -.15, 0); g.rotation.z = s * 1.25; duel.add(g); return g; });
  const bolts = Array.from({ length: 6 }, (_, i) => { const n = 22, g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 6), 3).setUsage(T.DynamicDrawUsage)); const ix = []; for (let k = 0; k < n - 1; k++) { const q = k * 2; ix.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } g.setIndex(ix); const m = new T.Mesh(g, new T.MeshBasicMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false })); m.frustumCulled = false; duel.add(m); return { m, n, side: i % 2, w: [.075, .075, .035, .035, .02, .02][i] }; });
  const clash = new T.Mesh(new T.IcosahedronGeometry(.3, 4), new T.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 3, roughness: .3, bumpMap: M.floor.bumpMap })); duel.add(clash);
  const colL = new T.Color(TEAMS[0].c), colR = new T.Color(TEAMS[1].c), toL = colL.clone(), toR = colR.clone(); let clashX = 0, clashTo = 0, power = .4, powerTo = .4;
  // кубок
  const cup = item('cup'); cup.add(lathe([[0, 0], [.75, 0], [.78, .1], [.5, .2], [.2, .36], [.15, .75], [.26, .86], [.16, .98], [.35, 1.2], [.8, 1.6], [.98, 2.2], [1.08, 2.75], [1.02, 2.75], [.9, 2.2], [.7, 1.65], [0, 1.4]], M.gold, 64)); for (const s of [-1, 1]) { const h = add(new T.TorusGeometry(.46, .065, 12, 32, Math.PI * 1.25), M.gold, s * .98, 2, 0, true, cup); h.rotation.z = s > 0 ? -Math.PI * .62 : Math.PI * .38; } cup.scale.setScalar(.95);
  // хрустальный шар
  const orb = item('orb'); const orbM = new T.MeshPhysicalMaterial({ color: 0x331015, emissive: 0xff2a3c, emissiveIntensity: .9, roughness: .08, metalness: 0, clearcoat: 1, clearcoatRoughness: .05, bumpMap: M.floor.bumpMap, bumpScale: .25 }); add(new T.SphereGeometry(1.15, 56, 40), orbM, 0, 1.35, 0, true, orb); orb.add(lathe([[.3, 0], [.85, 0], [.88, .12], [.6, .22], [.62, .36], [.74, .46], [.7, .5]], M.gold)); const orbCol = new T.Color(0xff2a3c);

  /* ---------- постановка по состоянию игры ---------- */
  let mode = '', prev = {}, view = { x: .5, y: .5, z: 9 }, to = { ...view }, trauma = 0, kick = new V3(), think = 0, spinV = 0, quiet = 0, W = 1, H = 1;
  const shake = a => { trauma = Math.min(1, trauma + a); };
  const at = y => new V3(0, y, 0);
  const spring = { x: 0, v: 0, t: 0 }, hop = { y: 0, v: 0, r: 0, rv: 0 };
  const show = name => { if (mode === name) return; mode = name; if (items[name]) { hop.y = .7; hop.v = 0; } if (name !== 'snitch') quiet = 0; };
  World.sync = (S, team) => {
    const g = S.g, k = g?.k, st = g?.st, key = [S.phase, k, st, g?.n].join(), nw = key !== prev.key;
    const name = S.phase === 'final' || S.phase === 'result' ? 'cup' : S.phase !== 'play' ? 'hat' : k === 'potion' ? 'potion' : k === 'snitch' ? 'snitch' : k === 'duel' || k === 'tug' ? 'duel' : k === 'react' ? 'orb' : '';
    show(name);
    // доля экрана, где стоит предмет: рядом с текстом, а не под ним
    to = S.phase === 'sort' ? { x: .125, y: .33, z: 13 } : S.phase === 'lobby' ? { x: .6, y: .52, z: 13.5 } : S.phase === 'result' ? { x: .64, y: .3, z: 15 } : S.phase === 'final' ? { x: .67, y: .3, z: 15 } : k === 'tug' ? { x: .52, y: .24, z: 12 } : k === 'duel' ? { x: .5, y: .62, z: 11.5 } : k === 'snitch' ? { x: .42, y: .7, z: 12.5 } : k === 'react' ? { x: .56, y: .46, z: 9.5 } : name ? { x: .6, y: .5, z: 9.5 } : { x: .5, y: .5, z: 10 };
    if (st === 'intro') to = { x: .62, y: .66, z: 12.5 };
    if (S.phase === 'sort') { const n = S.order.filter(i => S.players[i]?.h === 1).length; if (n > (prev.busy || 0)) { spring.v += 2.2; sound('creak'); dust(at(0)); } think = n ? 1 : 0; prev.busy = n; } else { think = 0; prev.busy = 0; }
    if (S.said && S.said !== prev.said && S.players[S.said]?.t >= 0) { const t = S.players[S.said].t, c = TEAMS[t].c; burst(at(3.4), 170, [c, '#ffe7a8'], 6, { up: 2.5 }); puff(at(2.6), 8, 0x6a5a48, .7, .6, .2); shake(.28); hop.v += 3.4; spring.v += 3; flags[t].glow = 1.6; magic.color.set(c); magic.intensity = 60; sound('spell'); }
    prev.said = S.said;
    if (k === 'potion') { if (g.pass !== prev.pass && st === 'hold') { hop.v += 3; hop.rv += rr(-4, 4); burst(at(TOP + 1.7), 60, ['#5dff7a', '#c8ffb0'], 4, { up: 2 }); sound('splash'); } prev.pass = g.pass; if (st === 'boom' && nw) boom(); }
    if (k === 'duel') { powerTo = st === 'pick' ? .45 : 1.6; clashTo = st === 'show' ? (g.fell?.length ? -2 : 2) : 0; toL.set('#6fb7ff'); toR.set('#6dff7f'); if (st === 'show' && nw) { shake(.6); burst(new V3(clashX, 2.7, 0), 260, ['#bfe0ff', '#9dffb0', '#ffffff'], 9); puff(new V3(clashX, 2.7, 0), 14, 0x8894b0, 1.2, .8, .25); sound('zap'); magic.color.set('#a8ffd0'); magic.intensity = 90; } }
    if (k === 'tug' && g.taps) { powerTo = st === 'go' ? 1.2 : .4; let tot = [0, 0], i = 0; const rows = team(g); rows.slice(0, 2).forEach((r, j) => { tot[j] = r.v; (j ? toR : toL).set(r.c); }); clashTo = st === 'ready' ? 0 : clamp((tot[0] - tot[1]) / Math.max(4, tot[0] + tot[1]) * 6, -2.6, 2.6); const sum = tot[0] + tot[1]; if (sum > (prev.sum || 0) + .4 && st === 'go') { shake(.05); burst(new V3(clashX, 2.7, 0), 14, [rows[0]?.c || '#fff', '#fff'], 5); } prev.sum = st === 'ready' ? 0 : sum; if (st === 'stop' && nw) { shake(.7); burst(new V3(clashX, 2.7, 0), 300, ['#fff', '#ffd98a'], 10); sound('zap'); } }
    if (k === 'react') { const go = st === 'go'; orbCol.set(go ? '#2dff62' : st === 'show' ? '#ffb43c' : '#ff2a3c'); if (go && nw) { shake(.45); hop.v += 2.6; burst(at(2.6), 220, ['#6dff8f', '#e6ffe9'], 8); magic.color.set('#5dff88'); magic.intensity = 80; sound('spell'); } }
    if (k === 'snitch' && st === 'go') { const s = Object.values(g.taps || {}).reduce((a, b) => a + b, 0); if (s > (prev.catch || 0)) { burst(fly[0].p.clone().add(new V3(0, 2.9, 0)), 26, ['#ffe08a', '#fff6d0'], 4); fly[0].t = 0; } prev.catch = s; } else prev.catch = 0;
    if (S.phase === 'play' && st === 'show' && nw && g.ok) { burst(new V3(rr(-3, 3), 4, -2), g.ok.length ? 140 : 0, ['#ffd98a', '#fff'], 5); if (!g.ok.length) puff(new V3(2, 2, -1), 16, 0x5a6078, 1, 1, .3); }
    if (g?.out && g.out.length > (prev.out || 0) && k !== 'potion') { shake(.35); puff(new V3(rr(-2, 2), 1, 1), 14, 0x777f96, 1, .7, .25); sound('thud'); } prev.out = g?.out?.length || 0;
    if (nw && (S.phase === 'result' || S.phase === 'final')) { confetti = S.phase === 'final' ? 5 : 2; hop.v += 2; magic.color.set('#ffd27a'); magic.intensity = 50; }
    prev.key = key;
  };
  let confetti = 0;
  function boom() { shake(1); const p = at(TOP + 1.6); burst(p, 420, ['#eaffb0', '#5dff7a', '#ffb13c', '#ffffff'], 12, { up: 3, life: 1.3, size: 1.3 }); puff(p, 60, 0x2f3b30, 2.6, 1.5, .5); puff(p, 24, 0x7dff8f, 1.8, 1, .18); dust(at(0)); hop.v += 9; hop.rv += rr(5, 8) * (R() < .5 ? -1 : 1); magic.color.set('#c8ff9a'); magic.intensity = 260; sound('boom'); }

  /* ---------- кадр ---------- */
  const composer = new EffectComposer(renderer), bloom = new UnrealBloomPass(new T.Vector2(2, 2), .42, .55, .82);
  const lens = new ShaderPass({ uniforms: { tDiffuse: { value: null }, t: { value: 0 }, hit: { value: 0 } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform sampler2D tDiffuse;uniform float t,hit;varying vec2 u;void main(){vec2 d=u-.5;float r=dot(d,d);vec2 o=d*r*(.01+hit*.022);vec3 c=vec3(texture2D(tDiffuse,u+o).r,texture2D(tDiffuse,u).g,texture2D(tDiffuse,u-o).b);c*=1.-r*1.15;c+=(fract(sin(dot(u+t,vec2(12.98,78.23)))*43758.5)-.5)*.018;gl_FragColor=vec4(c,1.);}' });
  composer.addPass(new RenderPass(scene, cam)); composer.addPass(bloom); composer.addPass(lens); composer.addPass(new OutputPass());
  let ratio = Math.min(devicePixelRatio || 1, 1.5), slow = 0, frames = 0, level = 0;
  function size() { W = innerWidth; H = innerHeight; renderer.setPixelRatio(ratio); renderer.setSize(W, H, false); composer.setPixelRatio(ratio); composer.setSize(W, H); cam.aspect = W / H; for (const m of [spark.mat, smoke.mat, snow, flame, lampM]) m.uniforms.h.value = H * ratio * 1.3; }
  addEventListener('resize', size); size();
  // Если кадры не успевают, снижаем качество ступенями, а не роняем плавность.
  function tune(dt) { if (World.fixed) return; slow = slow * .97 + dt * .03; if (++frames < (slow > .06 ? 25 : 90) || slow < .0225) return;
    if (slow > .12) return quit();                       // меньше 4 кадров в секунду: видеоускорения нет
    if (level > 5) { if (slow > .07) quit(); return; } /* видеокарта не тянет: возвращаемся к лёгкому фону */ frames = 0; level++; if (level === 3) bloom.enabled = false; else if (level === 5) { renderer.shadowMap.autoUpdate = false; } else ratio = Math.max(.55, ratio * .78); size(); World.level = level; }

  const quit = () => { cancelAnimationFrame(raf); raf = -1; document.body.classList.remove('gl'); World.ready = false; World.sync = () => {}; renderer.dispose(); };
  const q = new T.Quaternion(), e = new T.Euler(), sc = new V3(), v = new V3(), up = new V3(0, 1, 0); let last = performance.now(), time = 0, raf = 0, shadowTick = 0;
  function frame(now) {
    if (raf === -1) return; raf = requestAnimationFrame(frame); const real = (now - last) / 1000; last = now; const dt = Math.min(.05, Math.max(.001, real)); time += dt; if (real < 5 && !document.hidden) tune(Math.min(real, .3));
    trauma = Math.max(0, trauma - dt * 1.1); const sh = trauma * trauma;
    // камера: инерция, дыхание и тряска
    for (const a of ['x', 'y', 'z']) view[a] = damp(view[a], to[a], 2.4, dt);
    cam.position.set(Math.sin(time * .23) * .5 + sh * .5 * Math.sin(time * 61), 3.1 + Math.sin(time * .31) * .16 + sh * .45 * Math.sin(time * 73 + 1), view.z + Math.sin(time * .17) * .25);
    cam.lookAt(0, 2.45, 0); cam.rotation.z += Math.sin(time * .19) * .008 + sh * .05 * Math.sin(time * 57 + 2);
    cam.setViewOffset(W, H, (.5 - view.x) * W, (.5 - view.y) * H, W, H);
    // пружины: предмет приземляется, подпрыгивает и успокаивается
    hop.v -= 22 * dt; hop.y += hop.v * dt; if (hop.y < 0) { hop.y = 0; if (hop.v < -2.2) { shake(Math.min(.3, -hop.v * .03)); if (mode !== 'snitch' && mode !== 'duel' && mode) { dust(at(0)); sound('thud'); } hop.v *= -.34; } else hop.v = 0; } hop.rv = damp(hop.rv, -hop.r * 9, 5, dt); hop.r += hop.rv * dt; hop.r = damp(hop.r, 0, hop.y ? .2 : 3, dt);
    spring.v += (-spring.x * 60 - spring.v * 4) * dt; spring.x += spring.v * dt;
    for (const n in items) { const o = items[n], on = n === mode || (n === 'bludger' && mode === 'snitch'); o.userData.show = damp(o.userData.show, on ? 1 : 0, on ? 7 : 12, dt); o.visible = o.userData.show > .02; if (n !== 'snitch' && n !== 'bludger' && n !== 'duel') { o.scale.setScalar(Math.max(.001, o.userData.show * (n === 'hat' ? .92 : .97))); o.position.y = TOP + hop.y; } else o.scale.setScalar(Math.max(.001, o.userData.show)); }
    const flat = mode === 'snitch' || mode === 'duel' || !mode; ped.position.y = damp(ped.position.y, flat ? -1.6 : 0, 5, dt);
    if (hat.visible) { const talk = think * Math.sin(time * 15) * .035; hat.rotation.set(Math.sin(time * .9) * .03 + think * Math.sin(time * 6.1) * .07, Math.sin(time * .5) * .28 + think * Math.sin(time * 3.3) * .3, Math.sin(time * 1.3) * .025 + spring.x * .12 + think * Math.sin(time * 7.7) * .06); hat.scale.y *= 1 + talk + spring.x * .06 - Math.min(.12, Math.max(0, -hop.v) * .01); if (think && R() < dt * 26) spark.emit(rr(-1.4, 1.4), TOP + rr(.4, 3.2), rr(-.8, .8), rr(-.4, .4), rr(.4, 1.2), rr(-.4, .4), '#ffd98a', rr(.6, 1.4), rr(.04, .1), { hot: 2 }); }
    if (pot.visible) { pot.rotation.set(hop.r * .22, Math.sin(time * .4) * .2, hop.r * .3 + Math.sin(time * 19) * .012 * (mode === 'potion' ? 1 : 0)); const g = liquid.geometry.attributes.position, am = .025 + Math.min(.12, Math.abs(hop.rv) * .03 + trauma * .1); for (let i = 0; i < g.count; i++) { const x = g.getX(i), y = g.getY(i); g.setZ(i, Math.sin(x * 6 + time * 4.2) * am + Math.cos(y * 7 - time * 3.7) * am + (x * hop.r) * .2); } g.needsUpdate = true; liquid.geometry.computeVertexNormals(); brew.emissiveIntensity = .8 + Math.sin(time * 3) * .2;
      bubs.forEach((b, i) => { b.k += dt * b.s; if (b.k > 1) { const x = Math.cos(b.a) * b.r, z = Math.sin(b.a) * b.r; if (R() < .5) for (let j = 0; j < 4; j++) spark.emit(x, TOP + 1.62 + hop.y, z, rr(-.8, .8), rr(1, 2.4), rr(-.8, .8), '#66ff80', .5, .05, { grav: 7, hot: 1.6 }); b.k = 0; b.a = R() * TAU; b.r = R() * .82; b.s = rr(.5, 1.6); if (R() < .25) sound('bubble'); } const s = Math.sin(b.k * Math.PI * .5) * .13; bub.setMatrixAt(i, mx.compose(v.set(Math.cos(b.a) * b.r, 1.55, Math.sin(b.a) * b.r), q.identity(), sc.setScalar(s + .001))); }); bub.instanceMatrix.needsUpdate = true;
      if (R() < dt * 7) smoke.emit(rr(-.6, .6), TOP + 1.8 + hop.y, rr(-.5, .5), rr(-.15, .15), rr(.5, 1), rr(-.15, .15), 0x7fdc8d, rr(2, 3.4), .7, { drag: .3, grow: .55, a: .13 }); }
    if (sn.visible) { for (const b of fly) { b.t -= dt; if (b.t <= 0) { b.t = rr(.35, 1.3); b.to.set(rr(-3.6, 3.6), rr(-1.5, 1.9), rr(-2.4, 1.6)); } v.copy(b.to).sub(b.p).clampLength(0, 2.4).multiplyScalar(b.a * dt / 1.4); b.v.add(v).multiplyScalar(Math.exp(-b.d * dt)); b.p.addScaledVector(b.v, dt); b.o.position.set(b.p.x, 2.9 + b.p.y, b.p.z); b.o.rotation.z = damp(b.o.rotation.z, clamp(-b.v.x * .09, -.7, .7), 7, dt); b.o.rotation.x = damp(b.o.rotation.x, clamp(b.v.z * .07, -.5, .5), 7, dt); }
      blud.children[0].rotation.y += dt * 4; blud.children[0].rotation.x += dt * 3; const flap = Math.sin(time * 46) * .55; wl.rotation.z = -flap; wr.rotation.z = flap; wl.rotation.y = Math.sin(time * 23) * .3; wr.rotation.y = -Math.sin(time * 23) * .3;
      const [a, b] = fly; v.copy(a.p).sub(b.p); const d = v.length(); if (d < .95 && mode === 'snitch') { v.divideScalar(d || 1); a.v.addScaledVector(v, 9); b.v.addScaledVector(v, -4); burst(a.p.clone().lerp(b.p, .5).add(new V3(0, 2.9, 0)), 50, ['#ffd98a', '#fff'], 6); shake(.3); sound('clank'); }
      if (mode === 'snitch') { spark.emit(a.p.x, 2.9 + a.p.y, a.p.z, rr(-.3, .3), rr(-.3, .3), rr(-.3, .3), '#ffcf5c', rr(.5, 1), rr(.05, .12), { grav: .6, hot: 1.8 }); if (R() < dt * 20) smoke.emit(b.p.x, 2.9 + b.p.y, b.p.z, 0, .1, 0, 0x20222c, 1, .5, { a: .25, grow: .5 }); quiet -= dt; if (quiet < 0) { quiet = .09; sound('flutter'); } } }
    if (duel.visible) { clashX = damp(clashX, clashTo, 3.2, dt); power = damp(power, powerTo, 4, dt); colL.lerp(toL, Math.min(1, dt * 5)); colR.lerp(toR, Math.min(1, dt * 5)); const wob = Math.sin(time * 9) * .06 * power; clash.position.set(clashX, wob, 0); clash.scale.setScalar((.6 + power * .7) * (1 + Math.sin(time * 31) * .12)); clash.rotation.y += dt * 5;
      wands.forEach((w, i) => { const s = i ? 1 : -1; w.rotation.z = s * 1.25 + Math.sin(time * 27 + i) * .02 * power; w.position.x = s * (3.5 + Math.sin(time * 41 + i * 2) * .03 * power); });
      for (const b of bolts) { const s = b.side ? 1 : -1, x0 = s * 2.72, p = b.m.geometry.attributes.position, w = b.w * (.6 + power * .8); for (let i = 0; i < b.n; i++) { const k = i / (b.n - 1), en = Math.sin(k * Math.PI), x = x0 + (clashX - x0) * k, y = .12 * (1 - k) + wob * k + en * (R() - .5) * .34 * power, z = en * (R() - .5) * .3; p.setXYZ(i * 2, x, y - w, z); p.setXYZ(i * 2 + 1, x, y + w, z); } p.needsUpdate = true; b.m.material.color.copy(b.side ? colR : colL).multiplyScalar(b.w > .05 ? 1.7 : 4); }
      if (mode === 'duel') { if (R() < dt * 60 * power) burst(new V3(clashX, 2.7, 0), 1, R() < .5 ? '#' + colL.getHexString() : '#' + colR.getHexString(), 6); quiet -= dt * power; if (quiet < 0) { quiet = .16; sound('crackle'); } } magic.position.set(clashX, 2.9, 1.2); if (mode === 'duel') { magic.intensity = Math.max(magic.intensity, 14 * power); } } else magic.position.set(0, 3.2, 2);
    if (cup.visible) { cup.rotation.y += dt * .5; if (confetti > 0) { confetti -= dt; for (let i = 0; i < 5; i++) spark.emit(rr(-5, 5), 8.5, rr(-3, 3), rr(-.7, .7), rr(-1, 0), rr(-.5, .5), TEAMS[i % 4].c, rr(3, 5), rr(.07, .13), { grav: 1.6, drag: .7, bounce: .1, hot: 1.3 }); } }
    if (orb.visible) { orbM.emissive.lerp(orbCol, Math.min(1, dt * 14)); orbM.emissiveIntensity = .4 + Math.sin(time * 4) * .16 + trauma * 2; orbM.color.copy(orbM.emissive).multiplyScalar(.2); orb.rotation.y += dt * .3; }
    magic.intensity = damp(magic.intensity, mode === 'potion' ? 16 : mode === 'orb' ? 12 : 0, 3.4, dt); if (mode === 'potion') magic.color.lerp(brew.emissive, .03); if (mode === 'orb') magic.color.copy(orbM.emissive);
    // зал живёт: свечи парят, пламя дрожит, знамёна колышутся
    { const fp = flameGeo.attributes.position; cpos.forEach((c, i) => { const y = c.p.y + Math.sin(time * c.s + c.f) * .13; candles.setMatrixAt(i, mx.makeTranslation(c.p.x, y, c.p.z)); fp.setY(i, y + .34); }); candles.instanceMatrix.needsUpdate = fp.needsUpdate = true; }
    warm.intensity = 42 + Math.sin(time * 11) * 3 + Math.sin(time * 23.7) * 2.4; key.intensity = 26 + Math.sin(time * 9.3 + 2) * 2.6;
    flags.forEach((f, n) => { const p = f.m.geometry.attributes.position, b = f.base; for (let i = 0; i < p.count; i++) { const y = -b[i * 3 + 1]; p.setZ(i, Math.sin(time * 1.5 + y * 1.4 + n + b[i * 3] * .9) * .075 * y + trauma * Math.sin(time * 20 + y * 3) * .12); } p.needsUpdate = true; if (frames % 3 === n % 3) f.m.geometry.computeVertexNormals(); f.glow = damp(f.glow, .05, 1.1, dt); f.m.material.emissiveIntensity = f.glow; });
    snow.uniforms.t.value = flame.uniforms.t.value = lampM.uniforms.t.value = time; lens.uniforms.t.value = time % 7; lens.uniforms.hit.value = sh;
    spark.step(dt); smoke.step(dt); composer.render(dt); World.frames = (World.frames || 0) + 1;
  }
  canvas.addEventListener('webglcontextlost', ev => { ev.preventDefault(); quit(); });
  await renderer.compileAsync(scene, cam); World.info = () => ({ ...renderer.info.memory, calls: renderer.info.render.calls, level, ratio });
  World.ready = true; document.body.classList.add('gl'); raf = requestAnimationFrame(t => { last = t; frame(t); });
} };
