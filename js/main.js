// 게임 진행, 카메라, 이펙트, HUD, 메뉴
{
  const $ = id => document.getElementById(id), clamp = G.clamp, lerp = G.lerp, still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const touch = matchMedia('(pointer:coarse)').matches || (navigator.maxTouchPoints > 1 && innerWidth < 900); document.body.classList.toggle('touch', touch);

  // ---------- 저장 ----------
  const KEY = 'fullthrottle-v1';
  const store = Object.assign({ car: 0, color: {}, track: 0, mode: 'race', laps: 3, level: 1, best: {}, ghost: {} }, (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } })());
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { } };
  if ((store.v || 1) < 2) { // 차량 목록이 바뀌기 전 저장분의 차 번호를 옮긴다
    const old = 'gt f1 rally muscle mini ev coupe sedan wagon suv pickup offroad buggy taxi jtaxi police kei van military ambulance'.split(' '), to = i => Math.max(0, G.CARS.findIndex(c => c.id === old[i])), color = {};
    for (const i in store.color) if (G.CARS.some(c => c.id === old[i])) color[to(i)] = store.color[i];
    store.color = color; store.car = to(store.car); for (const o of [store.best, store.ghost]) for (const k in o) o[k].car = to(o[k].car); store.v = 2;
  }
  store.car = clamp(store.car | 0, 0, G.CARS.length - 1); store.track = clamp(store.track | 0, 0, G.TRACKS.length - 1);

  // ---------- 렌더러 ----------
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' }); }
  catch (e) { $('fail').hidden = false; $('load').hidden = true; throw e; }
  renderer.outputEncoding = THREE.sRGBEncoding; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .78;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  let ratio = Math.min(devicePixelRatio || 1, touch ? 1.5 : 1.75);
  const cam = new THREE.PerspectiveCamera(60, 1, .3, 4000);
  const resize = () => { renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); };
  addEventListener('resize', resize);

  // ---------- 상태 ----------
  let world, state = 'menu', cars = [], me = null, ghost = null, rec = [], clock = 0, race = 0, count = 0, camMode = 0, camH = 0, shake = 0, order = [], menuA = .7, best0 = null, finishT = 0, msgT = 0, wrongT = 0, lampN = -1;
  const inp = { l: 0, r: 0, u: 0, d: 0, hand: 0, boost: 0 };
  G.debug = { auto: false };

  // ---------- 이펙트 ----------
  const FX = (() => {
    const N = 420, pos = new Float32Array(N * 3), col = new Float32Array(N * 4), size = new Float32Array(N), P = Array.from({ length: N }, () => ({ life: 0 })); let n = 0;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('col', new THREE.BufferAttribute(col, 4)); g.setAttribute('size', new THREE.BufferAttribute(size, 1));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { k: { value: 600 } },
      vertexShader: 'attribute vec4 col;attribute float size;varying vec4 c;uniform float k;void main(){c=col;vec4 p=modelViewMatrix*vec4(position,1.);gl_PointSize=min(size*k/max(-p.z,.5),260.);gl_Position=projectionMatrix*p;}',
      fragmentShader: 'varying vec4 c;void main(){float d=length(gl_PointCoord-.5)*2.;float a=c.a*smoothstep(1.,.15,d);if(a<.004)discard;gl_FragColor=vec4(c.rgb,a);}',
    });
    const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 5;
    // 타이어 자국
    const K = 900, sp = new Float32Array(K * 12), sg = new THREE.BufferGeometry(), idx = []; for (let i = 0; i < K; i++) idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2);
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); sg.setIndex(idx); let kk = 0;
    const skid = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: 0x08080a, transparent: true, opacity: .26, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -5 })); skid.frustumCulled = false;
    return {
      add(sc) { sc.add(pts, skid); }, clear() { P.forEach(p => p.life = 0); sp.fill(0); sg.attributes.position.needsUpdate = true; },
      emit(x, y, z, vx, vy, vz, life, s0, s1, c, a, grav = 0) { Object.assign(P[n = (n + 1) % N], { x, y, z, vx, vy, vz, life, max: life, s0, s1, c, a, grav }); },
      mark(a, b) { const o = kk * 12; kk = (kk + 1) % K; sp.set([...a, ...b], o); sg.attributes.position.needsUpdate = true; },
      update(dt) {
        m.uniforms.k.value = innerHeight * ratio * .9;
        P.forEach((p, i) => { if (p.life <= 0) { size[i] = 0; col[i * 4 + 3] = 0; return; } p.life -= dt; p.vy -= p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const t = 1 - Math.max(0, p.life) / p.max; pos.set([p.x, p.y, p.z], i * 3); size[i] = lerp(p.s0, p.s1, t); col.set([...p.c, p.a * (1 - t)], i * 4); });
        for (const a of ['position', 'col', 'size']) g.attributes[a].needsUpdate = true;
      },
    };
  })();
  const rnd = a => (Math.random() - .5) * a;

  // ---------- 차량 배치 ----------
  const colorOf = i => G.CARS[i].colors[store.color[i] || 0];
  const dropCars = () => { for (const c of cars) { world && world.scene.remove(c.model); c.model.userData.dispose(); } cars = []; if (ghost) { world && world.scene.remove(ghost.model); ghost.model.userData.dispose(); ghost = null; } };
  const addCar = (carI, slot, color, spec) => { const c = new G.Car(spec || G.CARS[carI], world.P, G.gridSlot(world.P, slot), world.def.grip); c.model = G.makeCar(G.CARS[carI].id, color, { env: world.env, hi: !spec }); c.carI = carI; c.color = color; world.scene.add(c.model); cars.push(c); return c; };
  const loadWorld = () => {
    const def = G.TRACKS[store.track]; if (world && world.def === def) return;
    dropCars(); if (world) world.dispose(); world = G.buildWorld(def, renderer); FX.add(world.scene); FX.clear(); drawMap();
  };
  const showroom = () => {
    const id = G.CARS[store.car].id, ok = G.hasModel(id + '-0'); dropCars(); me = addCar(store.car, 0, colorOf(store.car)); me.model.visible = ok; $('carload').hidden = ok;
    if (!ok) G.loadModel(id + '-0').then(() => { if (state === 'menu' && !busy && G.CARS[store.car].id === id) { showroom(); me.model.visible = true; $('carload').hidden = true; } });
    if (world.def.night) me.model.userData.tail.emissiveIntensity = 1; place(me, 0);
  };
  let busy = false;

  const place = (c, dt) => { // 물리 상태 → 모델
    const m = c.model, u = m.userData; m.position.set(c.x, c.y, c.z); m.rotation.set(0, c.h, 0); m.rotateX(-Math.atan(c.slope));
    const lat = clamp(c.yaw * c.vf / 26, -1.2, 1.2); u.body.rotation.z = lerp(u.body.rotation.z, -lat * .045, .15); u.body.rotation.x = lerp(u.body.rotation.x, clamp(-c.ax * .0022, -.035, .045), .15);
    u.body.position.y = c.off ? Math.sin(c.spin * 1.7) * .03 * Math.min(1, Math.abs(c.vf) / 15) : 0;
    for (const w of u.wheels) { w.m.rotation.x = c.spin / w.r; if (w.front) w.st.rotation.y = -c.steer * .42; }
    if (u.tail) u.tail.emissiveIntensity = c.inp.brake > 0 ? 2.6 : world.def.night ? 1 : .3;
  };

  // ---------- 레이스 진행 ----------
  const show = (id, on) => { $(id).hidden = !on; };
  const setState = s => { state = s; document.body.dataset.state = s; show('menu', s === 'menu'); show('hud', s !== 'menu' && s !== 'result'); show('pause', s === 'pause'); show('result', s === 'result'); if (s === 'menu' || s === 'pause' || s === 'result') G.audio.quiet(); };

  const start = async () => {
    if (busy) return; busy = true; save();
    const solo = store.mode === 'time', mine = G.CARS[store.car], slot = solo ? 0 : 7, gc = solo && store.ghost[G.TRACKS[store.track].id];
    const gap = c => Math.abs(c.top - mine.top) / 10 + Math.abs(c.grip - mine.grip) / 3 + Math.random() * 1.6; // 성능이 비슷한 차 위주로 상대를 고른다
    const pool = solo ? [] : G.CARS.map((c, i) => [gap(c), i]).filter(a => a[1] !== store.car).sort((a, b) => a[0] - b[0]).slice(0, 7).map(a => a[1]).sort(() => Math.random() - .5);
    const need = [mine.id + '-0', ...pool.map(i => G.CARS[i].id + '-1')]; if (gc) need.push((G.CARS[gc.car] || G.CARS[0]).id + '-1');
    const wait = need.filter(k => !G.hasModel(k)).map(G.loadModel); if (wait.length) { $('load').textContent = '차량을 불러오는 중'; $('load').hidden = false; await Promise.race([Promise.all(wait), new Promise(r => setTimeout(r, 12000))]); $('load').hidden = true; $('load').textContent = '서킷을 준비하는 중'; }
    busy = false; $('carload').hidden = true; loadWorld(); dropCars(); FX.clear(); clock = 0; race = 0;

    if (!solo) {
      const names = G.DRIVERS.slice().sort(() => Math.random() - .5);
      pool.forEach((ci, k) => { // 상대 차의 성능은 플레이어 차급에 맞춰 조금 섞는다
        const a = G.CARS[ci], sp = { ...a }; for (const q of ['top', 'acc', 'grip', 'brake', 'off']) sp[q] = lerp(a[q], mine[q], .6);
        const c = addCar(ci, k, a.colors[(k + ci) % 5], sp); c.name = names[k]; c.plan = G.speedPlan(world.P, sp, world.def.grip); c.bias = rnd(1.6); c.skill = G.LEVELS[store.level].skill * (1.015 - k * .006);
      });
    }
    me = addCar(store.car, slot, colorOf(store.car)); me.name = '나'; me.me = true; me.plan = G.speedPlan(world.P, mine, world.def.grip);
    if (world.def.night) { const s = new THREE.SpotLight(0xfff0d0, 3.2, 95, .5, .7, 1.2); s.position.set(0, 1, 1.6); s.target.position.set(0, -.6, 26); me.model.add(s, s.target); }
    best0 = store.best[world.def.id] || null; rec = [];
    const gd = solo && store.ghost[world.def.id]; if (gd) { ghost = { d: gd.d, model: G.makeCar((G.CARS[gd.car] || G.CARS[0]).id, 0xffffff, { ghost: true }) }; ghost.model.visible = false; world.scene.add(ghost.model); }
    camH = me.h; shake = 0; count = 3.9; lampN = -1; order = cars.slice(); $('msg').textContent = ''; $('lamps').hidden = false; $('lamps').className = '';
    $('totlap').textContent = solo ? '' : '/' + store.laps; $('posbox').hidden = solo; $('tower').hidden = solo; finishT = 0; lastTower = '';
    setState('count'); resetCam = true; $('view').focus();
  };
  let resetCam = true, lastTower = '';

  const say = (t, sec = 1.8) => { $('msg').textContent = t; msgT = sec; };
  const lapDone = c => {
    const t = race - c.lapStart; c.laps.push(t); c.lapStart = race;
    if (!c.me) return;
    const id = world.def.id, b = store.best[id]; let isBest = !b || t < b.t;
    if (isBest) { store.best[id] = { t, car: store.car }; if (store.mode === 'time') { store.ghost[id] = { car: store.car, d: rec }; if (ghost) ghost.d = rec; } save(); }
    rec = [];
    if (store.mode === 'race' && c.laps.length === store.laps - 1) say('마지막 랩'); else say(G.time(t) + (isBest ? ' 최고 기록' : ''), 2.6);
    G.audio.beep(isBest ? 1050 : 780, .3, .2, 'triangle');
  };

  const steer = dt => { // 키보드·터치·게임패드 입력을 차에 전달
    const q = me.inp; let s = inp.r - inp.l, gas = inp.u, br = inp.d, hand = inp.hand, bo = inp.boost;
    const gp = navigator.getGamepads ? [...navigator.getGamepads()].find(p => p && p.connected && p.mapping === 'standard') : null;
    if (gp) { const b = i => gp.buttons[i] ? gp.buttons[i].value : 0, ax = gp.axes[0]; if (Math.abs(ax) > .12) s = Math.sign(ax) * ((Math.abs(ax) - .12) / .88) ** 1.4; gas = Math.max(gas, b(7)); br = Math.max(br, b(6)); hand = hand || b(0) > .5; bo = bo || b(2) > .5 || b(5) > .5; }
    if (touch && !br) gas = 1;
    q.steer = clamp(s, -1, 1); q.gas = br && me.vf > 1 ? 0 : gas; q.brake = br; q.hand = !!hand; q.boost = !!bo;
  };

  const sim = dt => { // 고정에 가까운 작은 스텝
    race += dt;
    const lead = me.dist;
    for (const c of cars) {
      if (c === me && !me.finish && !G.debug.auto) steer(dt);
      else { const rub = c.me ? .97 : c.finish ? .7 : c.skill + clamp((lead - c.dist) / 350, -1, 1) * (c.dist > lead ? .035 : .05); G.drive(c, cars, c === me && !me.finish ? .97 : me.finish && c.me ? .75 : rub, dt); if (c === me) c.inp.boost = false; }
      const before = Math.floor(c.dist / world.P.len); c.step(dt); const now = Math.floor(c.dist / world.P.len);
      if (now > before && now > c.laps.length && !c.finish) { lapDone(c); if (store.mode === 'race' && c.laps.length >= store.laps) { c.finish = race; if (c.me) finish(); } }
    }
    const b = G.collide(cars); if (b > 2 && me.bump) { G.audio.hit(b / 14); shake = Math.min(1, shake + b * .04); } me.bump = 0;
    if (store.mode === 'time' && !me.finish) { const t = race - me.lapStart; if (me.laps.length || me.dist > 0) while (rec.length / 3 <= t * 10) rec.push(+me.x.toFixed(2), +me.z.toFixed(2), +me.h.toFixed(3)); }
    order.sort((a, c) => (a.finish || 1e9) - (c.finish || 1e9) || c.dist - a.dist);
  };
  const finish = () => { finishT = 3.2; const p = cars.filter(c => c.finish).length; say(p === 1 ? '우승!' : p + '위로 완주', 4); G.audio.fanfare(); };

  const results = () => {
    const L = store.laps * world.P.len, est = c => c.finish || race + (L - c.dist) / Math.max(25, c.dist / race);
    const rows = cars.map(c => ({ c, t: est(c) })).sort((a, b) => a.t - b.t), pos = rows.findIndex(r => r.c.me) + 1, bl = Math.min(...me.laps);
    $('rtitle').textContent = pos === 1 ? '우승했습니다' : pos <= 3 ? `${pos}위, 시상대에 올랐습니다` : `${pos}위로 완주했습니다`;
    $('rsub').textContent = `${world.def.name}, 내 최고 랩 ${G.time(bl)}` + (!best0 || bl < best0.t ? ' (서킷 신기록)' : '');
    $('rtable').innerHTML = rows.map(({ c, t }, i) => `<tr class="${c.me ? 'me' : ''}"><td>${i + 1}</td><td><i style="background:#${c.color.toString(16).padStart(6, '0')}"></i>${c.name}</td><td class="cn">${G.CARS[c.carI].name}</td><td>${i ? '+' + (t - rows[0].t).toFixed(2) : G.time(t)}</td></tr>`).join('');
    setState('result'); $('again').focus();
  };

  // ---------- 화면 효과 ----------
  const v3 = new THREE.Vector3(), look = new THREE.Vector3();
  const effects = (c, dt) => {
    const sn = Math.sin(c.h), cs = Math.cos(c.h), W = c.model.userData.W, rear = c.model.userData.rear || 2.35, v = Math.abs(c.vf), mine = c === me; if (!mine && (c.x - me.x) ** 2 + (c.z - me.z) ** 2 > 8000) { c.sk = null; c.hit = 0; return; }
    const wheel = k => [c.x + sn * W.zr + cs * k * W.x, c.y, c.z + cs * W.zr - sn * k * W.x], skidding = !c.off && (Math.abs(c.slip) > 3.7 && v > 8 || (c.inp.brake > .9 && v > 25 && mine));
    if (skidding) { const now = [-1, 1].map(k => { const p = wheel(k); return [[p[0] - cs * .13, p[1] + .025, p[2] + sn * .13], [p[0] + cs * .13, p[1] + .025, p[2] - sn * .13]]; }); if (c.sk) { if (Math.hypot(now[0][0][0] - c.sk[0][0][0], now[0][0][2] - c.sk[0][0][2]) > .55) { [0, 1].forEach(k => FX.mark([...c.sk[k][0], ...c.sk[k][1]], [...now[k][0], ...now[k][1]])); c.sk = now; } } else c.sk = now; } else c.sk = null;
    const p = dt * 60;
    if (Math.abs(c.slip) > 4.2 && !c.off && Math.random() < .7 * p) { const q = wheel(Math.random() < .5 ? 1 : -1), s = world.def.snow ? [.93, .96, 1] : [.86, .86, .88]; FX.emit(q[0], q[1] + .25, q[2], c.vx * .25 + rnd(2), 1 + Math.random(), c.vz * .25 + rnd(2), .9, .8, 4, s, .3); }
    if ((c.off || world.def.snow) && v > 8 && Math.random() < (c.off ? .8 : .35) * p) { const q = wheel(Math.random() < .5 ? 1 : -1), k = new THREE.Color(world.def.verge1); FX.emit(q[0], q[1] + .2, q[2], c.vx * .3 + rnd(3), 1.5 + Math.random() * 2, c.vz * .3 + rnd(3), .7, .6, 3, [k.r, k.g, k.b], c.off ? .5 : .22, 3); }
    if (c.boosting) for (let i = 0; i < 2; i++) FX.emit(c.x - sn * rear + rnd(.5), c.y + .38, c.z - cs * rear + rnd(.5), c.vx * .82 + rnd(1), .3, c.vz * .82 + rnd(1), .16, .75, .15, i ? [1, .55, .15] : [.45, .75, 1], .8);
    if (c.hit > 1.5) { const s = Math.sign(c.lat); if (mine) { if (c.hit > 3) G.audio.hit(c.hit / 16); shake = Math.min(1, shake + c.hit * .035); } for (let i = 0; i < Math.min(14, c.hit * 1.5); i++) FX.emit(c.x - cs * s * 1, c.y + .5, c.z + sn * s * 1, c.vx * .5 + rnd(9), 1 + Math.random() * 4, c.vz * .5 + rnd(9), .45, .16, .05, [1, .8, .35], 1, 12); } c.hit = 0;
  };

  const camera = dt => {
    if (state === 'menu') {
      if (!still) menuA += dt * .13; const nar = innerWidth < 900, big = me.spec.cam || [0, 0], r = (innerWidth < 600 ? 11.5 : nar ? 8.6 : 7.4) + big[0] * 2.4 + big[1] * .8, a = me.h + menuA; cam.fov = 42;
      cam.position.set(me.x + Math.sin(a) * r, me.y + 1.75 + Math.sin(menuA * .7) * .35, me.z + Math.cos(a) * r); cam.lookAt(me.x, me.y + .75 + big[1] * .35, me.z);
      const h = innerHeight; nar ? cam.setViewOffset(innerWidth, h, 0, h * .24, innerWidth, h) : cam.setViewOffset(innerWidth, h, 0, h * .03, innerWidth, h); cam.updateProjectionMatrix(); return;
    }
    cam.clearViewOffset();
    const v = Math.abs(me.vf), k = clamp(v / 85, 0, 1.2), slipA = clamp(Math.atan2(me.slip, Math.max(8, v)), -.6, .6), want = me.h - slipA * .55; if (resetCam) { camH = want; resetCam = false; }
    camH += G.wrapPi(want - camH) * (1 - Math.exp(-dt * 6.5)); let back = [6.1, 9.4, 0][camMode], up = [2.25, 3.9, 0][camMode], hh = camH; const big = me.spec.cam || [0, 0]; if (camMode < 2) { back += big[0]; up += big[1]; }
    if (me.finish) { finishA += dt * .5; hh = camH + finishA; back = 7.5 + big[0]; up = 2 + big[1]; }
    const sk = still ? 0 : shake * .35 + (me.boosting ? .035 : 0) + (me.off ? Math.min(v, 30) * .0016 : 0); shake *= Math.exp(-dt * 5);
    if (camMode === 2 && !me.finish) { const s = Math.sin(me.h), c = Math.cos(me.h); cam.position.set(me.x + s * .75, me.y + 1.12, me.z + c * .75); look.set(me.x + s * 20, me.y + 1 + me.slope * 19, me.z + c * 20); me.model.userData.body.visible = false; }
    else { const s = Math.sin(hh), c = Math.cos(hh); back += k * .9 + clamp(me.ax * .03, -.5, .7); me.model.userData.body.visible = true; cam.position.set(me.x - s * back, me.y + up - me.slope * back * .8, me.z - c * back); look.set(me.x + s * 7, me.y + 1.05 + me.slope * 6, me.z + c * 7); if (me.finish) look.set(me.x, me.y + .8, me.z); }
    cam.position.x += rnd(sk); cam.position.y += rnd(sk); cam.lookAt(look); if (!still) cam.rotateZ(clamp(me.yaw * v * .0006, -.025, .025));
    const portrait = innerWidth < innerHeight ? 12 : 0; const f = 60 + portrait + (still ? 0 : k * 14 + (me.boosting ? 9 : 0)); cam.fov += (f - cam.fov) * Math.min(1, dt * 5); cam.updateProjectionMatrix();
  };
  let finishA = 0;

  // ---------- HUD ----------
  let mapT = null; const mc = $('map'), mx = mc.getContext('2d');
  const fit = (P, w, h, pad) => { const a = Math.min(...P.x), b = Math.max(...P.x), c = Math.min(...P.z), d = Math.max(...P.z), s = Math.min((w - pad * 2) / (b - a), (h - pad * 2) / (d - c)); return (x, z) => [w / 2 - (x - (a + b) / 2) * s, h / 2 - (z - (c + d) / 2) * s]; };
  const drawMap = () => { const P = world.P, f = mapT = fit(P, 300, 300, 26); const c = drawMap.c = document.createElement('canvas'); c.width = c.height = 300; const x = c.getContext('2d'); x.lineJoin = 'round'; const path = () => { x.beginPath(); for (let i = 0; i < P.n; i += 2) x.lineTo(...f(P.x[i], P.z[i])); x.closePath(); }; path(); x.lineWidth = 17; x.strokeStyle = 'rgba(15,17,20,.75)'; x.stroke(); path(); x.lineWidth = 9; x.strokeStyle = '#fff'; x.stroke(); const [a, b] = f(P.x[0], P.z[0]), [p, q] = [-P.tz[0], P.tx[0]]; x.beginPath(); x.moveTo(a - p * 13, b - q * 13); x.lineTo(a + p * 13, b + q * 13); x.lineWidth = 6; x.strokeStyle = '#e1251b'; x.stroke(); };
  const txt = (id, s) => { const e = $(id); if (e.textContent !== s) e.textContent = s; };
  let hudT = 0;
  const hud = dt => {
    const kmh = Math.round(Math.abs(me.vf) * 3.6); txt('kmh', String(kmh)); txt('gear', String(me.gear)); $('rpm').style.transform = `scaleX(${me.rpm.toFixed(3)})`; $('rpm').className = me.rpm > .93 ? 'hot' : ''; $('nitro').style.transform = `scaleX(${me.nitro.toFixed(3)})`; $('nbar').classList.toggle('on', me.boosting);
    $('speed').style.opacity = still ? 0 : clamp((Math.abs(me.vf) - 62) / 40, 0, .5) + (me.boosting ? .35 : 0);
    if ((hudT -= dt) > 0) return; hudT = .06;
    const lap = clamp(Math.floor(me.dist / world.P.len) + 1, 1, store.mode === 'race' ? store.laps : 999); txt('lap', String(lap)); txt('ltime', G.time(me.finish ? me.laps[me.laps.length - 1] : race - me.lapStart)); const b = store.best[world.def.id]; txt('lbest', b ? G.time(b.t) : '기록 없음');
    if (store.mode === 'race') {
      txt('pos', String(order.indexOf(me) + 1)); const f = order[0], html = order.map((c, i) => `<li class="${c.me ? 'me' : ''}"><b>${i + 1}</b><span>${c.name}</span><em>${i ? c.finish && f.finish ? '+' + (c.finish - f.finish).toFixed(1) : '+' + (Math.max(0, f.dist - c.dist) / Math.max(18, Math.abs(c.vf))).toFixed(1) : store.laps - Math.min(store.laps, Math.max(0, Math.floor(f.dist / world.P.len))) + '랩'}</em></li>`).join(''); if (html !== lastTower) $('tower').innerHTML = lastTower = html;
    }
    mx.clearRect(0, 0, 300, 300); mx.drawImage(drawMap.c, 0, 0); for (const c of cars.slice().sort((a, b) => !!a.me - !!b.me)) { const [x, y] = mapT(c.x, c.z); mx.beginPath(); mx.arc(x, y, c.me ? 12 : 8, 0, 7); mx.fillStyle = c.me ? '#e1251b' : '#' + c.color.toString(16).padStart(6, '0'); mx.fill(); mx.lineWidth = 3; mx.strokeStyle = c.me ? '#fff' : '#111'; mx.stroke(); }
    const P = world.P, dir = Math.sin(me.h) * P.tx[me.i] + Math.cos(me.h) * P.tz[me.i]; wrongT = dir < -.3 && !me.finish ? wrongT + .06 : 0; show('wrong', wrongT > .7);
  };

  // ---------- 메뉴 ----------
  const mini = def => {
    if (def._mini) return def._mini; const P = G.trackPath(def), f = fit(P, 100, 70, 6); let d = ''; for (let i = 0; i < P.n; i += 5) d += (i ? 'L' : 'M') + f(P.x[i], P.z[i]).map(v => v.toFixed(1)).join(' '); return def._mini = `<svg viewBox="0 0 100 70" aria-hidden="true"><path d="${d}Z"/></svg>`; };
  const maxOf = k => Math.max(...G.CARS.map(c => c[k])), minOf = k => Math.min(...G.CARS.map(c => c[k])), pct = (c, k) => 38 + 62 * (c[k] - minOf(k)) / (maxOf(k) - minOf(k));
  const menu = () => {
    const sc = $('tracks').scrollTop, sl = $('tracks').scrollLeft, cl = $('cars').scrollLeft;
    $('tracks').innerHTML = G.TRACKS.map((t, i) => { const b = store.best[t.id]; return `<button id="t-${t.id}" data-t="${i}" aria-pressed="${i === store.track}">${mini(t)}<span><b>${t.name}</b><small>${t.desc}</small><small>${(G.trackPath(t).len / 1000).toFixed(2)}km, ${['', '쉬움', '보통', '어려움'][t.level]}${b ? `, 최고 ${G.time(b.t)}` : ''}</small></span></button>`; }).join('');
    const c = G.CARS[store.car]; $('cname').textContent = c.name; $('ckind').textContent = c.kind; $('cdesc').textContent = c.desc;
    $('cars').innerHTML = G.CARS.map((k, i) => `<button id="c-${k.id}" data-c="${i}" aria-pressed="${i === store.car}">${k.name}</button>`).join('');
    $('stats').innerHTML = [['최고 속도', 'top', Math.round(c.top * 3.6) + 'km/h'], ['가속', 'acc'], ['코너링', 'grip'], ['제동', 'brake'], ['험로', 'off']].map(([n, k, v]) => `<div><dt>${n}</dt><dd><i style="width:${pct(c, k)}%"></i></dd><dd class="v">${v || ''}</dd></div>`).join('');
    $('paint').innerHTML = c.colors.map((k, i) => `<button id="p-${i}" data-p="${i}" aria-label="색상 ${i + 1}" aria-pressed="${i === (store.color[store.car] || 0)}"><i style="background:#${k.toString(16).padStart(6, '0')}"></i></button>`).join('');
    for (const k of ['mode', 'laps', 'level']) document.querySelectorAll(`[data-${k}]`).forEach(e => e.setAttribute('aria-pressed', String(store[k]) === e.dataset[k]));
    $('raceopt').classList.toggle('dim', store.mode === 'time'); $('raceopt').querySelectorAll('button').forEach(b => b.disabled = store.mode === 'time');
    $('tracks').scrollTop = sc; $('tracks').scrollLeft = sl; $('cars').scrollLeft = cl; $('ccount').textContent = `${store.car + 1}/${G.CARS.length}`;
  };
  const reveal = (box, id) => { const b = $(box), e = $(id); if (!e) return; const p = b.getBoundingClientRect(), q = e.getBoundingClientRect(); b.scrollLeft += q.left + q.width / 2 - p.left - p.width / 2; b.scrollTop += q.top + q.height / 2 - p.top - p.height / 2; };
  const refocus = id => { const e = $(id); if (e) e.focus({ preventScroll: true }); };
  const toMenu = () => { setState('menu'); loadWorld(); showroom(); menu(); reveal('cars', 'c-' + G.CARS[store.car].id); reveal('tracks', 't-' + G.TRACKS[store.track].id); };
  const pickCar = i => { store.car = (i + G.CARS.length) % G.CARS.length; save(); showroom(); menu(); reveal('cars', 'c-' + G.CARS[store.car].id); };
  $('menu').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || busy) return; const d = b.dataset;
    if (d.t) { store.track = +d.t; save(); menu(); refocus(b.id); $('load').hidden = false; setTimeout(() => { loadWorld(); showroom(); $('load').hidden = true; }, 30); }
    else if (d.c) { pickCar(+d.c); refocus(b.id); } else if (d.p) { store.color[store.car] = +d.p; save(); showroom(); menu(); refocus(b.id); }
    else if (d.step) pickCar(store.car + +d.step); else if (d.mode) { store.mode = d.mode; save(); menu(); } else if (d.laps) { store.laps = +d.laps; save(); menu(); } else if (d.level) { store.level = +d.level; save(); menu(); }
    else if (b.id === 'go') { G.audio.init(); start(); }
  });
  let before = 'race';
  const pause = on => { if (on && (state === 'race' || state === 'count')) { before = state; setState('pause'); $('resume').focus(); } else if (!on && state === 'pause') { setState(before); $('view').focus(); } };
  $('resume').onclick = () => pause(false); $('restart').onclick = $('again').onclick = () => { G.audio.init(); finishA = 0; start(); }; $('quit').onclick = $('tomenu').onclick = () => { finishA = 0; toMenu(); };
  $('bpause').onclick = () => pause(true); const mute = () => { const m = G.audio.toggle(); $('bmute').textContent = m ? '소리 켜기' : '소리 끄기'; }; $('bmute').onclick = mute;
  $('bcam').onclick = () => { camMode = (camMode + 1) % 3; $('view').focus(); };

  // ---------- 입력 ----------
  const KEYS = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd', Space: 'hand', ShiftLeft: 'boost', ShiftRight: 'boost' };
  addEventListener('keydown', e => {
    if (e.code === 'Escape' || e.code === 'KeyP') { if (state === 'pause') pause(false); else pause(true); return; }
    if (e.code === 'KeyM' && !e.repeat) mute(); if (state !== 'race' && state !== 'count') return;
    const k = KEYS[e.code]; if (k) { inp[k] = 1; e.preventDefault(); } else if (e.code === 'KeyC' && !e.repeat) camMode = (camMode + 1) % 3; else if (e.code === 'KeyR' && !e.repeat && state === 'race' && !me.finish) { me.reset(); resetCam = true; }
  });
  addEventListener('keyup', e => { const k = KEYS[e.code]; if (k) inp[k] = 0; });
  const release = () => { for (const k in inp) inp[k] = 0; };
  addEventListener('blur', () => { release(); pause(true); }); document.addEventListener('visibilitychange', () => { if (document.hidden) { release(); pause(true); } });
  document.querySelectorAll('[data-key]').forEach(b => { const k = b.dataset.key, set = v => e => { e.preventDefault(); inp[k] = v; b.classList.toggle('dn', !!v); if (v) try { b.setPointerCapture(e.pointerId); } catch (x) { } }; b.addEventListener('pointerdown', set(1)); for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, set(0)); b.addEventListener('contextmenu', e => e.preventDefault()); });

  // ---------- 루프 ----------
  const tick = dt => {
    clock += dt;
    if (state === 'count') {
      count -= dt; const k = Math.ceil(count - .9); if (k !== lampN) { lampN = k; const on = 3 - k; $('lamps').className = 'n' + clamp(on, 0, 3); if (on >= 1 && on <= 3) G.audio.beep(440, .2); }
      me.rpm = .3 + inp.u * .5 + (inp.u ? Math.sin(clock * 30) * .05 : 0); if (count <= 0) { setState('race'); $('lamps').className = 'go'; say('출발!', 1); G.audio.beep(880, .6); setTimeout(() => $('lamps').hidden = true, 900); }
    } else if (state === 'race') { const n = Math.ceil(dt * 90); for (let i = 0; i < n; i++) sim(dt / n); if (finishT > 0 && (finishT -= dt) <= 0) results(); }
    else if (state === 'result') { const n = Math.ceil(dt * 90); for (let i = 0; i < n; i++) sim(dt / n); }
    if (msgT > 0 && (msgT -= dt) <= 0) $('msg').textContent = '';
  };
  const frame = dt => {
    if (state !== 'pause') {
      tick(dt); for (const c of cars) { place(c, dt); if (state === 'race') effects(c, dt); }
      if (ghost) { const t = (race - me.lapStart) * 10, i = Math.floor(t), d = ghost.d, ok = state === 'race' && (me.laps.length || me.dist > 0) && d.length > i * 3 + 5; ghost.model.visible = !!ok; if (ok) { const f = t - i, a = i * 3, x = lerp(d[a], d[a + 3], f), z = lerp(d[a + 1], d[a + 4], f); let y = me.y, bd = 1e9; const P = world.P; for (let q = 0; q < P.n; q += 2) { const e = (P.x[q] - x) ** 2 + (P.z[q] - z) ** 2; if (e < bd) { bd = e; y = P.y[q]; } } ghost.model.position.set(x, y, z); if (camMode === 2 && Math.hypot(x - me.x, z - me.z) < 4) ghost.model.visible = false; ghost.model.rotation.y = d[a + 2] + G.wrapPi(d[a + 5] - d[a + 2]) * f; } }
      camera(dt); FX.update(dt); if (state === 'race' || state === 'count') { hud(dt); G.audio.update(me, true); }
      world.update(clock, dt, v3.set(me.x, me.y, me.z), cam.position);
    }
    renderer.render(world.scene, cam);
  };
  let last = 0, slow = 0, seen = 0;
  const loop = t => {
    requestAnimationFrame(loop); const raw = (t - last) / 1000; last = t; if (raw <= 0) return; frame(Math.min(raw, .05));
    if (raw < .2 && ++seen > 40) { slow = lerp(slow, raw, .03); if (slow > 1 / 42 && ratio > .8) { ratio = Math.max(.8, ratio * .82); resize(); slow = 1 / 60; seen = 0; } } // 느린 기기에서는 해상도를 낮춘다
  };
  // 콘솔 점검용
  Object.defineProperties(G.debug, Object.getOwnPropertyDescriptors({ frame, start, toMenu, store, menu, get me() { return me; }, get cars() { return cars; }, get state() { return state; }, get race() { return race; }, get world() { return world; }, info: () => renderer.info.render, cam }));

  const boot = () => { resize(); toMenu(); $('load').hidden = true; slow = 1 / 60; requestAnimationFrame(t => { last = t; loop(t + .01); }); };
  const fonts = document.fonts ? Promise.race([document.fonts.load('40px "Black Han Sans"', '풀스로틀치킨').catch(() => 0), new Promise(r => setTimeout(r, 1800))]) : Promise.resolve();
  fonts.then(() => setTimeout(boot, 20));
}
