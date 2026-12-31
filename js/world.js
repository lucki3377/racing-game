// 서킷 계산(중심선·레이싱 라인)과 풍경 생성
{
  const roundPoly = v => { // 다각형의 모서리를 원호로 깎아 점 목록으로
    const out = [[v[0][0], v[0][1], 3]], n = v.length;
    for (let i = 1; i < n; i++) {
      const [x, z, r] = v[i], p = v[i - 1], q = v[(i + 1) % n];
      let ax = p[0] - x, az = p[1] - z, bx = q[0] - x, bz = q[1] - z; const la = Math.hypot(ax, az), lb = Math.hypot(bx, bz);
      ax /= la; az /= la; bx /= lb; bz /= lb;
      const half = Math.acos(G.clamp(ax * bx + az * bz, -1, 1)) / 2, t = r / Math.tan(half), h = r / Math.sin(half);
      let mx = ax + bx, mz = az + bz; const lm = Math.hypot(mx, mz); mx /= lm; mz /= lm;
      const cx = x + mx * h, cz = z + mz * h, a0 = Math.atan2(z + az * t - cz, x + ax * t - cx), da = G.wrapPi(Math.atan2(z + bz * t - cz, x + bx * t - cx) - a0), k = Math.max(3, Math.ceil(Math.abs(da) * r / 9));
      const last = out[out.length - 1], sx = x + ax * t, sz = z + az * t, d = Math.hypot(sx - last[0], sz - last[1]);
      for (let j = 1, m = Math.floor(d / 25); j < m; j++) out.push([G.lerp(last[0], sx, j / m), G.lerp(last[1], sz, j / m), 3]);
      for (let j = 0; j <= k; j++) out.push([cx + Math.cos(a0 + da * j / k) * r, cz + Math.sin(a0 + da * j / k) * r, 3]);
    }
    const l = out[out.length - 1], d = Math.hypot(l[0] - v[0][0], l[1] - v[0][1]);
    for (let j = 1, m = Math.floor(d / 25); j < m; j++) out.push([G.lerp(l[0], v[0][0], j / m), G.lerp(l[1], v[0][1], j / m), 3]);
    return out;
  };

  // 주행에 필요한 배열: x,z,y 중심선 / tx,tz 진행방향 / slope / k 곡률(+우회전) / line 레이싱 라인 / lk 라인 곡률
  G.trackPath = def => {
    if (def._path) return def._path;
    const src = def.poly ? roundPoly(def.poly) : def.pts;
    const c = new THREE.CatmullRomCurve3(src.map(p => new THREE.Vector3(p[0], p[2], p[1])), true, 'centripetal'); c.arcLengthDivisions = 4000;
    const n = Math.round(c.getLength() / 3), pts = c.getSpacedPoints(n).slice(0, n), I = i => (i % n + n) % n;
    const blur = (a, w, times) => { for (let t = 0; t < times; t++) { const b = a.slice(); for (let i = 0; i < n; i++) { let s = 0; for (let k = -w; k <= w; k++) s += b[I(i + k)]; a[i] = s / (2 * w + 1); } } return a; };
    const x = pts.map(p => p.x), z = pts.map(p => p.z), hl = def.hill, wave = (i, c) => Math.sin(i / n * Math.PI * 2 * c + hl[3] * c), y = blur(hl ? pts.map((p, i) => hl[0] + hl[1] * (wave(i, hl[2]) * .7 + wave(i, hl[2] + 1) * .3)) : pts.map(p => p.y), 7, 3);
    const tx = [], tz = [], S = [0], slope = [];
    for (let i = 0; i < n; i++) {
      const dx = x[I(i + 1)] - x[I(i - 1)], dz = z[I(i + 1)] - z[I(i - 1)], l = Math.hypot(dx, dz);
      tx.push(dx / l); tz.push(dz / l); slope.push((y[I(i + 1)] - y[I(i - 1)]) / l); S.push(S[i] + Math.hypot(x[I(i + 1)] - x[i], z[I(i + 1)] - z[i]));
    }
    const curv = (X, Z, w) => {
      const h = X.map((_, i) => Math.atan2(X[I(i + 1)] - X[i], Z[I(i + 1)] - Z[i]));
      return blur(h.map((a, i) => -G.wrapPi(a - h[I(i - 1)]) / Math.hypot(X[I(i + 1)] - X[i], Z[I(i + 1)] - Z[i])), w, 2);
    };
    const k = curv(x, z, 2), lim = def.hw - 2, o = new Array(n).fill(0);
    for (const m of [20, 12, 6, 3]) for (let it = 0; it < 70; it++) for (let i = 0; i < n; i++) {
      const a = I(i - m), b = I(i + m);
      const px = (x[a] - tz[a] * o[a] + x[b] - tz[b] * o[b]) / 2 - x[i], pz = (z[a] + tx[a] * o[a] + z[b] + tx[b] * o[b]) / 2 - z[i];
      o[i] = G.clamp(o[i] + ((-tz[i] * px + tx[i] * pz) - o[i]) * .5, -lim, lim);
    }
    const line = blur(o, 3, 2), lk = curv(x.map((v, i) => v - tz[i] * line[i]), z.map((v, i) => v + tx[i] * line[i]), 3);
    return def._path = { n, x, z, y, tx, tz, slope, S, len: S[n], k, line, lk, I, hw: def.hw, wall: def.hw + def.verge };
  };

  // 어느 점에서 가장 가까운 중심선 표본 [번호, 거리]
  const nearest = (P, x, z) => { let b = 0, d = 1e12; for (let i = 0; i < P.n; i += 2) { const e = (P.x[i] - x) ** 2 + (P.z[i] - z) ** 2; if (e < d) { d = e; b = i; } } return [b, Math.sqrt(d)]; };

  G.buildWorld = (def, renderer) => {
    const P = G.trackPath(def), { n, I } = P, R = G.rng(def.seed), scene = new THREE.Scene(), trash = [], anim = [];
    const keep = o => (trash.push(o), o), id = def.theme || def.id, night = !!def.night;
    const mat = o => keep(new THREE.MeshStandardMaterial({ roughness: .9, ...o }));
    const mesh = (g, m, shadow) => { const e = new THREE.Mesh(keep(g), m); e.receiveShadow = true; e.castShadow = !!shadow; scene.add(e); return e; };
    const at = (i, off) => [P.x[i] - P.tz[i] * off, P.z[i] + P.tx[i] * off];
    const rand = (a, b) => a + R() * (b - a), pick = a => a[Math.floor(R() * a.length)];

    // 하늘
    const sd = new THREE.Vector3(...def.sky.dir).normalize();
    const skyMat = keep(new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { top: { value: new THREE.Color(def.sky.top) }, hor: { value: new THREE.Color(def.sky.hor) }, sun: { value: new THREE.Color(def.sky.sun) }, dir: { value: sd }, cl: { value: def.sky.cloud }, t: { value: 0 }, ni: { value: night ? 1 : 0 }, low: { value: new THREE.Color(night ? 0x14141c : 0x4c4d50) } },
      vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec3 d;uniform vec3 top,hor,sun,dir;uniform vec3 low;uniform float cl,t,ni;
        float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
        float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
        void main(){vec3 v=normalize(d);float y=max(v.y,0.);vec3 c=mix(hor,top,pow(y,.55));
        float s=max(dot(v,dir),0.);c+=sun*(pow(s,6.)*.16+pow(s,60.)*.25)*(1.-ni*.7);
        vec2 q=v.xz/(y+.12)*1.3+t*.004;float f=n(q)*.5+n(q*2.1+3.)*.28+n(q*4.3)*.15+n(q*9.)*.07;
        float k=smoothstep(1.-cl*.85,1.12-cl*.5,f+.12)*smoothstep(.02,.22,y);
        c=mix(c,mix(hor,vec3(1.),.65-ni*.6),k*.85);
        c=mix(c,sun,smoothstep(.9988,.9993,s));
        if(ni>.5){vec2 g=floor(v.xz/(y+.3)*170.);c+=step(.9975,h(g))*y*(1.-k);}
        
        #ifdef ENV
        if(v.y<0.)c=mix(c,low,smoothstep(0.,-.12,v.y));gl_FragColor=vec4(pow(c,vec3(2.2)),1.);
        #include <encodings_fragment>
        #else
        gl_FragColor=vec4(c,1.);
        #endif
        }`,
    }));
    const sky = new THREE.Mesh(keep(new THREE.SphereGeometry(3000, 32, 20)), skyMat); sky.frustumCulled = false; sky.renderOrder = -10;
    const envScene = new THREE.Scene(), envMat = skyMat.clone(); envMat.defines = { ENV: 1 }; envScene.add(new THREE.Mesh(sky.geometry, envMat));
    const pm = new THREE.PMREMGenerator(renderer), env = pm.fromScene(envScene, 0, 1, 5000); pm.dispose(); envMat.dispose(); keep(env);
    scene.add(sky); scene.env = env.texture;
    scene.fog = new THREE.Fog(def.sky.hor, ...def.fog);

    // 빛
    const sun = new THREE.DirectionalLight(G.col(def.light[0]), def.light[1]); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -55, right: 55, top: 55, bottom: -55, near: 1, far: 400 });
    sun.shadow.bias = -.0006; sun.shadow.normalBias = .05; scene.add(sun, sun.target, new THREE.HemisphereLight(G.col(def.hemi[0]), G.col(def.hemi[1]), def.hemi[2]));

    // 먼 능선 두 겹
    [[2500, 330, 0], [2000, 190, 1]].forEach(([rad, hgt, l]) => {
      const pos = [], idx = [], m = 140;
      for (let i = 0; i <= m; i++) {
        const a = i % m / m * Math.PI * 2; let h = 20 + hgt * def.ridge * Math.pow(G.noise(Math.cos(a) * 5 + 20 + l * 9, Math.sin(a) * 5 + 20), 1.6);
        if (id === 'desert') h = Math.round(h / 45) * 45 + 10;
        if (id === 'coast') h *= G.smooth(-.35, .15, Math.sin(a));
        pos.push(Math.cos(a) * rad, -60, Math.sin(a) * rad, Math.cos(a) * rad, h, Math.sin(a) * rad); if (i < m) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
      const e = new THREE.Mesh(keep(g), keep(new THREE.MeshBasicMaterial({ color: def.hills[l], fog: false, side: THREE.DoubleSide, toneMapped: false }))); e.material.color.convertSRGBToLinear(); e.frustumCulled = false; e.renderOrder = -9 + l; e.material.depthWrite = false; scene.add(e);
    });

    // 지형 높이격자: 도로 옆은 도로 높이에 맞추고 멀어질수록 노이즈 지형으로
    const minX = Math.min(...P.x) - 520, maxX = Math.max(...P.x) + 520, minZ = Math.min(...P.z) - 520, maxZ = Math.max(...P.z) + 520, C = 190;
    const wild = (x, z, hr) => {
      const v = G.noise(x / 170 + 50, z / 170 + 50), f = G.noise(x / 45 + 9, z / 45 + 3);
      if (id === 'coast') return z < -20 ? G.lerp(4, -14, G.smooth(-28, -95, z)) : 3 + v * 34 * G.smooth(0, 260, z) + f * 3;
      if (id === 'maple') return hr * .7 - 14 + v * 78 + f * 6;
      if (id === 'desert') return v * 24 + f * 3 - 4;
      if (id === 'snow') return hr * .6 - 10 + v * 60 + f * 5;
      return 1.6;
    };
    const H = new Float32Array((C + 1) * (C + 1)), D = new Float32Array(H.length), sx = (maxX - minX) / C, sz = (maxZ - minZ) / C;
    { const pos = [], col = [], uv = [], idx = [], [a, b, c] = def.ground.map(G.col), q = new THREE.Color();
      for (let j = 0; j <= C; j++) for (let i = 0; i <= C; i++) {
        const x = minX + i * sx, z = minZ + j * sz, [k, d] = nearest(P, x, z), e = j * (C + 1) + i;
        const h = G.lerp(P.y[k] - 1.3, wild(x, z, P.y[k]), G.smooth(P.wall + 14, P.wall + 90, d)), edge = Math.min(i, j, C - i, C - j) / 22;
        H[e] = edge < 1 && id !== 'coast' ? G.lerp(0, h, G.smooth(0, 1, edge)) : h; D[e] = d;
        q.copy(a).lerp(b, G.smooth(.35, .65, G.noise(x / 60, z / 60)));
        if (id === 'coast') q.lerp(c, G.smooth(6, 2.5, H[e])); else q.lerp(c, G.smooth(.5, .75, G.noise(x / 25 + 40, z / 25)));
        pos.push(x, H[e], z); col.push(q.r, q.g, q.b); uv.push(x / 14, z / 14);
        if (i < C && j < C) idx.push(e, e + C + 1, e + 1, e + 1, e + C + 1, e + C + 2);
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
      const noise = keep(G.canvas(256, 256, (x, w, h) => { x.fillStyle = '#e6e6e6'; x.fillRect(0, 0, w, h); for (let i = 0; i < 5000; i++) { const v = 195 + R() * 60 | 0; x.fillStyle = `rgba(${v},${v},${v},.5)`; x.fillRect(R() * w, R() * h, 1 + R() * 3, 1 + R() * 3); } }));
      scene.noiseTex = noise; mesh(g, mat({ vertexColors: true, map: noise, roughness: 1 }));
    }
    const ground = (x, z) => { // 지형 메시와 같은 삼각형으로 높이 보간
      const u = G.clamp((x - minX) / sx, 0, C - .001), v = G.clamp((z - minZ) / sz, 0, C - .001), i = u | 0, j = v | 0, a = u - i, b = v - j, e = j * (C + 1) + i;
      return a + b < 1 ? H[e] + (H[e + 1] - H[e]) * a + (H[e + C + 1] - H[e]) * b : H[e + C + 2] + (H[e + C + 1] - H[e + C + 2]) * (1 - a) + (H[e + 1] - H[e + C + 2]) * (1 - b);
    };
    const far = mesh(new THREE.CircleGeometry(3000, 48), id === 'coast' ? mat({ color: G.col(def.sea || 0x1b86b0), roughness: .16, metalness: .35, envMap: env.texture, envMapIntensity: .8 }) : mat({ color: G.col(def.ground[0]) }));
    far.rotation.x = -Math.PI / 2; far.position.y = id === 'coast' ? 0 : -.5;

    // 중심선을 따라가는 띠
    const strip = (a, b, ya, yb, m, rep, from = 0, to = n) => {
      const pos = [], uv = [], idx = [], rr = P.len / Math.round(P.len / rep);
      for (let j = from; j <= to; j++) {
        const i = I(j), [x0, z0] = at(i, a), [x1, z1] = at(i, b), v = (P.S[i] + (j >= n ? P.len : 0)) / rr;
        pos.push(x0, P.y[i] + ya, z0, x1, P.y[i] + yb, z1); uv.push(0, v, 1, v);
        if (j < to) { const o = (j - from) * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
      const e = mesh(g, m); e.frustumCulled = false; return e;
    };
    const roadTex = keep(G.canvas(512, 1024, (x, w, h) => {
      const base = def.snow ? [104, 122, 144] : night ? [52, 54, 64] : id === 'city' ? [92, 94, 100] : id === 'desert' ? [104, 92, 88] : [82, 84, 90];
      x.fillStyle = `rgb(${base})`; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 26000; i++) { const v = (R() - .5) * 34; x.fillStyle = `rgba(${base.map(b => b + v | 0)},.55)`; x.fillRect(R() * w, R() * h, 1 + R() * 2, 1 + R() * 3); }
      const g = x.createLinearGradient(0, 0, w, 0); [[0, 0], [.25, .16], [.4, .04], [.6, .04], [.75, .16], [1, 0]].forEach(([p, a]) => g.addColorStop(p, def.snow ? `rgba(240,247,255,${.26 - a * 1.6})` : `rgba(0,0,0,${a})`)); x.fillStyle = g; x.fillRect(0, 0, w, h);
      x.fillStyle = def.snow ? '#e8483a' : '#f2f2ee'; x.fillRect(12, 0, 9, h); x.fillRect(w - 21, 0, 9, h);
      if (night || id === 'maple') { x.fillStyle = '#f0b429'; for (let k = 0; k < 4; k++) x.fillRect(w / 2 - 3, k * h / 4, 6, h / 8); }
    }));
    strip(-P.hw, P.hw, 0, 0, mat({ map: roadTex, roughness: night ? .38 : def.snow ? .45 : .82, metalness: night ? .25 : 0, envMap: env.texture, envMapIntensity: night ? .7 : .35 }), 32);
    const vm = mat({ color: G.col(def.verge1), map: scene.noiseTex, roughness: 1 }), rw = P.wall;
    strip(-rw - .6, -P.hw, 0, 0, vm, 8); strip(P.hw, rw + .6, 0, 0, vm, 8);
    strip(-rw - 16, -rw - .6, -5, 0, vm, 8); strip(rw + .6, rw + 16, 0, -5, vm, 8);

    // 연석: 코너 양쪽에 두 색 블록
    { const parts = [], cc = [], cs = def.kerb.map(G.col);
      for (let i = 0; i < n; i++) if (Math.abs(P.k[i]) > 1 / 170 || Math.abs(P.k[I(i + 6)]) > 1 / 170) for (const s of [-1, 1]) {
        const j = I(i + 1), a = s < 0 ? -P.hw - .9 : P.hw - .25, b = a + 1.15, c = cs[i & 1], p = [[i, a], [i, b], [j, a], [j, b]].map(([q, o]) => { const [x, z] = at(q, o); return [x, P.y[q] + (Math.abs(o) > P.hw + .3 ? .09 : .03), z]; });
        parts.push(...p[0], ...p[1], ...p[2], ...p[1], ...p[3], ...p[2]); for (let q = 0; q < 6; q++) cc.push(c.r, c.g, c.b);
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(parts, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3)); g.computeVertexNormals();
      mesh(g, mat({ vertexColors: true, roughness: .6, polygonOffset: true, polygonOffsetFactor: -2 })); }

    // 방호벽
    { const wt = keep(G.canvas(1024, 64, (x, w, h) => {
        x.fillStyle = def.wall[0]; x.fillRect(0, 0, w, h); x.fillStyle = def.wall[1];
        for (let i = 0; i < 4; i++) x.fillRect(i * 64, 0, 32, h);
        x.font = '900 40px "Black Han Sans","Malgun Gothic",sans-serif'; x.textBaseline = 'middle'; x.fillText('풀스로틀 그랑프리', 330, 34); x.fillText('안전운전', 790, 34);
        x.fillStyle = 'rgba(0,0,0,.16)'; x.fillRect(0, h - 10, w, 10);
      }));
      wt.rotation = Math.PI / 2; wt.center.set(.5, .5);
      const wm = mat({ map: wt, side: THREE.DoubleSide, roughness: .6 }), hgt = night ? 1.15 : .95;
      const wm2 = wm.clone(); wm2.map = keep(wt.clone()); wm2.map.needsUpdate = true; keep(wm2); wt.repeat.set(1, 1); wm2.map.repeat.set(-1, 1);
      strip(-rw, -rw - .02, hgt, 0, wm, 26); strip(rw, rw + .02, hgt, 0, wm2, 26);
      const cap = mat({ color: G.col(night ? 0xd5202c : 0xd8dade), roughness: .4 }); strip(-rw - .3, -rw + .04, hgt, hgt, cap, 10); strip(rw - .04, rw + .3, hgt, hgt, cap, 10); }

    // 출발선, 그리드, 아치
    { const chk = keep(G.canvas(256, 32, (x, w, h) => { for (let i = 0; i < 32; i++) for (let j = 0; j < 4; j++) { x.fillStyle = (i + j) & 1 ? '#111' : '#fff'; x.fillRect(i * 8, j * 8, 8, 8); } }));
      const place = (g, m, i, off, y) => { const e = mesh(g, m), [x, z] = at(I(i), off); e.position.set(x, P.y[I(i)] + y, z); e.rotation.y = Math.atan2(P.tx[I(i)], P.tz[I(i)]); return e; };
      const flat = (w, d) => new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2);
      place(flat(P.hw * 2 - 1, 2.2), mat({ map: chk, polygonOffset: true, polygonOffsetFactor: -3 }), 0, 0, .02);
      const gm = mat({ color: 0xffffff, polygonOffset: true, polygonOffsetFactor: -3 });
      for (let i = 0; i < 8; i++) { const s = G.gridSlot(P, i); const e = mesh(flat(2.6, .18), gm); e.position.set(s.x + Math.sin(s.h) * 2.7, s.y + .02, s.z + Math.cos(s.h) * 2.7); e.rotation.y = s.h; }
      const w = rw + 1.2, sign = keep(G.canvas(1024, 128, (x, W, h) => { x.fillStyle = '#d5202c'; x.fillRect(0, 0, W, h); x.fillStyle = '#fff'; x.font = '84px "Black Han Sans","Malgun Gothic",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(def.name, W / 2, h / 2 + 4); for (let i = 0; i < 6; i++) for (let j = 0; j < 8; j++) { x.fillStyle = (i + j) & 1 ? '#111' : '#fff'; x.fillRect(i * 16, j * 16, 16, 16); x.fillRect(W - 96 + i * 16, j * 16, 16, 16); } }));
      const bx = new THREE.BoxGeometry(1, 1, 1);
      place(G.merge([-1, 1].map(s => ({ g: bx, c: 0x2a2d33, p: [s * w, 3.6, 0], s: [.7, 7.2, .7] })).concat({ g: bx, c: 0x2a2d33, p: [0, 7.2, 0], s: [w * 2 + .7, 2.3, .5] })), mat({ vertexColors: true, roughness: .5 }), 0, 0, 0).castShadow = true;
      const face = place(new THREE.PlaneGeometry(w * 2, 2), mat({ map: sign, emissive: 0xffffff, emissiveMap: sign, emissiveIntensity: night ? .7 : .15 }), 0, 0, 7.2); face.rotation.y += Math.PI; const [fx, fz] = [P.tx[0] * -.3, P.tz[0] * -.3]; face.position.x += fx; face.position.z += fz;
    }

    // 관중석
    { const side = id === 'coast' ? 1 : -1, bx = new THREE.BoxGeometry(1, 1, 1), parts = [], ppl = [];
      for (const c of [-14, 6]) {
        const i = I(c), off = side * (rw + 11), [x, z] = at(i, off), h = Math.atan2(P.tx[i], P.tz[i]), y = P.y[i], cs = Math.cos(h), sn = Math.sin(h);
        const put = (lx, ly, lz) => [x + lx * cs + lz * sn, y + ly, z - lx * sn + lz * cs]; // 로컬 +x = 왼쪽
        for (let r = 0; r < 6; r++) {
          parts.push({ g: bx, c: r & 1 ? 0xc9ccd2 : 0xb5b9c0, p: put(-side * (r * 1.3 - 2), r * .4 - 1.4, 0), s: [1.3, 3 + r * .8, 44], r: [0, h, 0] });
          for (let k = 0; k < 40; k++) if (R() < .82) ppl.push(put(-side * (r * 1.3 - 2), r * .8 + .5, -21 + k * 1.07 + R() * .3));
        }
        parts.push({ g: bx, c: 0xf4f4f2, p: put(-side * 2.6, 8.6, 0), s: [10.5, .25, 46], r: [0, h, 0] }, ...[-20, 0, 20].map(k => ({ g: bx, c: 0x5a5e66, p: put(-side * 6.4, 3.6, k), s: [.35, 10, .35], r: [0, h, 0] })));
      }
      mesh(G.merge(parts), mat({ vertexColors: true }), true);
      const pg = keep(G.merge([{ g: bx, p: [0, .3, 0], s: [.46, .65, .34] }, { g: new THREE.SphereGeometry(.17, 8, 6), c: 0xe8b48c, p: [0, .8, 0] }]));
      const im = new THREE.InstancedMesh(pg, mat({ vertexColors: true }), ppl.length), m4 = new THREE.Matrix4(), cl = [0xe23b2e, 0xf2c200, 0x2a6fd6, 0xffffff, 0x2f9e62, 0xf08a00, 0xd64a8c].map(G.col);
      ppl.forEach((p, k) => { im.setMatrixAt(k, m4.makeTranslation(...p)); im.setColorAt(k, pick(cl)); }); im.frustumCulled = false; scene.add(im);
      anim.push(t => { im.position.y = Math.abs(Math.sin(t * 5)) * .07; }); }

    // 코너 방향 표지판
    { const ct = keep(G.canvas(256, 128, (x, w, h) => { x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.strokeStyle = '#d5202c'; x.lineWidth = 26; for (const o of [50, 125, 200]) { x.beginPath(); x.moveTo(o - 24, 12); x.lineTo(o + 24, 64); x.lineTo(o - 24, 116); x.stroke(); } }));
      const g = new THREE.PlaneGeometry(3.4, 1.7), m = mat({ map: ct, emissive: 0xffffff, emissiveMap: ct, emissiveIntensity: night ? .6 : .1, side: THREE.DoubleSide }), spots = [];
      for (let i = 0; i < n; i += 5) if (Math.abs(P.k[i]) > 1 / 95) spots.push(i);
      keep(g); for (const i of spots) {
        const s = Math.sign(P.k[i]), [x, z] = at(i, -s * (rw + .9)), e = new THREE.Mesh(g, m); // 바깥쪽, 달려오는 차를 향해
        e.position.set(x, P.y[i] + 1.95, z); e.rotation.y = Math.atan2(-P.tx[i] - P.tz[i] * s * .9, -P.tz[i] + P.tx[i] * s * .9); if (s < 0) e.scale.x = -1; scene.add(e);
      } }

    // 소품 흩뿌리기
    const scatter = (geo, count, { near = 6, spread = 150, scale = [.8, 1.3], cols, ok, material, shadow = true, sink = .25 }) => {
      const list = []; for (let t = 0; t < count * 8 && list.length < count; t++) {
        const i = Math.floor(R() * n), off = (R() < .5 ? -1 : 1) * (rw + near + Math.pow(R(), 1.7) * spread), [x, z] = at(i, off);
        if (nearest(P, x, z)[1] < rw + near) continue; if (Math.abs(P.S[i] - P.len / 2) > P.len / 2 - 85 && Math.abs(off) < rw + 26) continue;
        const y = ground(x, z); if (ok && !ok(x, y, z)) continue; list.push([x, y, z]);
      }
      const im = new THREE.InstancedMesh(keep(geo), material || mat({ vertexColors: true }), Math.max(1, list.length)), o = new THREE.Object3D(), cc = (cols || [0xffffff]).map(G.col); im.count = list.length;
      list.forEach((p, k) => { const s = rand(...scale); o.position.set(p[0], p[1] - sink, p[2]); o.rotation.y = R() * 6.28; o.scale.set(s, s * rand(.9, 1.15), s); o.updateMatrix(); im.setMatrixAt(k, o.matrix); im.setColorAt(k, pick(cc)); });
      im.castShadow = shadow; im.receiveShadow = true; im.frustumCulled = false; scene.add(im); return im;
    };
    const cone = (r, h, y, c, seg = 9) => ({ g: new THREE.ConeGeometry(r, h, seg), c, p: [0, y, 0] }), trunk = (r, h, c = 0x6b4a30) => ({ g: new THREE.CylinderGeometry(r * .7, r, h, 7), c, p: [0, h / 2, 0] });
    const blob = (r, x, y, z, c = 0xffffff) => ({ g: new THREE.IcosahedronGeometry(r, 1), c, p: [x, y, z], s: [1, .85, 1] });
    const bx = new THREE.BoxGeometry(1, 1, 1);

    if (id === 'coast') {
      const palm = [], bark = 0xa8875c; for (let k = 0; k < 6; k++) palm.push({ g: new THREE.CylinderGeometry(.17, .22, 1.35, 7), c: bark, p: [k * k * .045, k * 1.25 + .6, 0], r: [0, 0, -k * .07] });
      for (let k = 0; k < 9; k++) { const a = k / 9 * 6.28; for (let q = 0; q < 3; q++) { const d = .55 + q * 1.05, y = 7.65 + [.18, .1, -.5][q]; palm.push({ g: bx, c: k & 1 ? 0x4f9a3c : 0x3c8437, p: [1.25 + Math.cos(a) * d, y, Math.sin(a) * d], s: [1.2, .07, [.4, .62, .34][q]], r: [0, -a, [.2, -.25, -.75][q]] }); } }
      scatter(G.merge(palm), 170, { near: 3, spread: 70, scale: [.85, 1.3], ok: (x, y) => y > 1.2 });
      scatter(G.merge([trunk(.3, 2), blob(2, 0, 3.4, 0, 0x5b9e45), blob(1.5, 1.2, 2.8, .4, 0x4b8c3c), blob(1.4, -1.1, 3, -.5, 0x6bae50)]), 320, { near: 14, spread: 260, ok: (x, y, z) => y > 4 && z > 20 });
      const house = [{ g: bx, c: 0xffffff, p: [0, 2.5, 0], s: [9, 7, 7] }, { g: bx, c: 0xffffff, p: [5, 1.2, 1], s: [5, 5, 6] }, { g: new THREE.SphereGeometry(2.6, 16, 8, 0, 6.29, 0, 1.57), c: 0x2a78c8, p: [0, 6, 0] }, { g: bx, c: 0x2a78c8, p: [0, 1.4, 3.55], s: [1.4, 2.8, .1] }, ...[-3, 3].flatMap(x => [3.6].map(y => ({ g: bx, c: 0x3a5a78, p: [x, y, 3.55], s: [1.3, 1.5, .1] })))];
      scatter(G.merge(house), 46, { near: 24, spread: 130, scale: [.8, 1.25], cols: [0xffffff, 0xfff1dc, 0xffe3d2], ok: (x, y, z) => y > 4 && z > 25, sink: 1 });
      const para = G.merge([{ g: new THREE.CylinderGeometry(.05, .05, 2.2, 6), c: 0xffffff, p: [0, 1.1, 0] }, { g: new THREE.ConeGeometry(1.6, .6, 10), c: 0xffffff, p: [0, 2.3, 0] }, { g: bx, c: 0xf4f4f0, p: [1.4, .3, 0], s: [.7, .12, 1.8] }]);
      scatter(para, 90, { near: 13, spread: 45, cols: [0xe8483a, 0xf6c533, 0x2a9ac8, 0xffffff], ok: (x, y, z) => z < -25 && y > .3 && y < 3.2, sink: 0 });
      const boat = keep(G.merge([{ g: new THREE.CylinderGeometry(1.4, .7, 9, 8), c: 0xffffff, p: [0, .6, 0], r: [Math.PI / 2, 0, 0], s: [1, 1, .7] }, { g: bx, c: 0x8b6a48, p: [0, 6, 0], s: [.15, 11, .15] }, { g: new THREE.ConeGeometry(3, 9.5, 3), c: 0xfffaf0, p: [0, 6.6, -1.6], s: [.05, 1, 1] }])), bm = mat({ vertexColors: true });
      for (let k = 0; k < 16; k++) { const b = new THREE.Mesh(boat, bm), s = rand(1, 2.2), ph = R() * 6; b.scale.setScalar(s); b.position.set(rand(-600, 900), 0, rand(-620, -170)); b.rotation.y = R() * 6; scene.add(b); anim.push(t => { b.rotation.z = Math.sin(t + ph) * .06; b.position.y = Math.sin(t * .8 + ph) * .25; }); }
      const lh = mesh(G.merge([{ g: new THREE.CylinderGeometry(24, 34, 14, 12), c: 0x8d8570, p: [0, 0, 0] }, ...[0, 1, 2, 3, 4].map(k => ({ g: new THREE.CylinderGeometry(4 - k * .4, 4.4 - k * .4, 7, 16), c: k & 1 ? 0xd8362a : 0xffffff, p: [0, 10 + k * 7, 0] })), { g: new THREE.CylinderGeometry(2, 2, 4, 12), c: 0xffe9a0, p: [0, 43.5, 0] }, { g: new THREE.ConeGeometry(3, 3.4, 12), c: 0xd8362a, p: [0, 47, 0] }]), bm); lh.position.set(560, 0, -170);
    }
    if (id === 'maple') {
      const tree = G.merge([trunk(.28, 2.6), blob(1.9, 0, 4, 0), blob(1.45, 1.2, 3.3, .5, 0xe6e6e6), blob(1.4, -1, 3.4, -.7, 0xf2f2f2), blob(1.1, .2, 5.4, 0)]), tints = def.tints || [0xe0541c, 0xf0901e, 0xd8341c, 0xf2b62c, 0xb8461e];
      scatter(tree, 1000, { near: 5, spread: 190, scale: [.9, 1.9], cols: tints });
      scatter(G.merge([trunk(.25, 2), cone(2, 3.6, 3.4, 0x4a6b3a), cone(1.5, 3, 5.4, 0x55783f)]), 260, { near: 12, spread: 220, scale: [1, 1.8] });
      const roof = (w, d, y, c) => ({ g: new THREE.CylinderGeometry(.62, 1, 1, 4, 1).rotateY(Math.PI / 4), c, p: [0, y, 0], s: [w * .72, 1.7, d * .72] });
      scatter(G.merge([{ g: bx, c: 0xb9b2a4, p: [0, .2, 0], s: [9, 1.8, 7] }, { g: bx, c: 0xf0e8d6, p: [0, 2.4, 0], s: [6.4, 2.8, 4.6] }, ...[-3.6, -1.2, 1.2, 3.6].flatMap(x => [-2.6, 2.6].map(z => ({ g: bx, c: 0x8a3a22, p: [x, 2.4, z], s: [.35, 3, .35] }))), roof(11, 9, 4.6, 0x3a3f47), { g: bx, c: 0x2b2f36, p: [0, 5.5, 0], s: [5.6, .4, .5] }]), 22, { near: 16, spread: 90, scale: [1, 1.4], sink: .4 });
    }
    if (id === 'desert') {
      const mesa = []; let y = 0; [[1, .3, 0xb8674a], [.9, .16, 0xcd8158], [.86, .22, 0xbd6c4c], [.76, .12, 0xd98a56], [.72, .2, 0xb8674a]].forEach(([r, h, c]) => { mesa.push({ g: new THREE.CylinderGeometry(r * .95, r, h, 11), c, p: [0, y + h / 2, 0] }); y += h; });
      const mg = G.merge(mesa); mg.scale(34, 60, 34); scatter(mg, 42, { near: 55, spread: 420, scale: [.6, 1.7], sink: 8, shadow: false });
      const cact = G.merge([{ g: new THREE.CylinderGeometry(.32, .36, 4, 9), c: 0x4d7d45, p: [0, 2, 0] }, { g: new THREE.SphereGeometry(.32, 9, 6), c: 0x4d7d45, p: [0, 4, 0] }, ...[[1, 1.9], [-1, 2.5]].flatMap(([s, h]) => [{ g: new THREE.CylinderGeometry(.2, .2, 1, 7), c: 0x44733e, p: [s * .6, h, 0], r: [0, 0, 1.57] }, { g: new THREE.CylinderGeometry(.2, .22, 1.4, 7), c: 0x4d7d45, p: [s * 1.05, h + .6, 0] }, { g: new THREE.SphereGeometry(.2, 7, 5), c: 0x4d7d45, p: [s * 1.05, h + 1.3, 0] }])]);
      scatter(cact, 260, { near: 4, spread: 150, scale: [.8, 1.6] });
      scatter(new THREE.DodecahedronGeometry(1.2, 0), 420, { near: 3, spread: 170, scale: [.4, 2.4], cols: [0xb5613a, 0xc8764a, 0x96492c], material: mat({ flatShading: true }) });
    }
    if (id === 'snow') {
      const pine = G.merge([trunk(.25, 1.6), cone(2.1, 2.8, 2.4, 0x3d6a5c), cone(1.75, 1.6, 3.15, 0xf4f8fc), cone(1.6, 2.4, 4.1, 0x3d6a5c), cone(1.3, 1.4, 4.75, 0xf4f8fc), cone(1.05, 2, 5.6, 0x437263), cone(.85, 1.3, 6.1, 0xffffff)]);
      scatter(pine, 950, { near: 4, spread: 200, scale: [.9, 2.1] });
      scatter(G.merge([{ g: bx, c: 0x7a5236, p: [0, 1.6, 0], s: [7, 4, 5.6] }, { g: new THREE.CylinderGeometry(3.4, 3.4, 8.4, 3).rotateZ(Math.PI / 2).rotateX(Math.PI / 2 * 3), c: 0xf6fafd, p: [0, 4.6, 0], s: [1, .8, 1.15] }, { g: bx, c: 0xffd27a, p: [-1.8, 2, 2.84], s: [1.3, 1.2, .1] }, { g: bx, c: 0xffd27a, p: [1.8, 2, 2.84], s: [1.3, 1.2, .1] }]), 20, { near: 14, spread: 80, scale: [1, 1.4], sink: .3 });
      const cnt = 1500, a = new Float32Array(cnt * 3).map((_, i) => (R() - .5) * (i % 3 === 1 ? 40 : 90)), g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(a, 3));
      const pt = new THREE.Points(g, keep(new THREE.PointsMaterial({ color: 0xffffff, size: .2, transparent: true, opacity: .85, fog: false }))); pt.frustumCulled = false; scene.add(pt);
      anim.push((t, dt, cam) => { for (let i = 0; i < cnt; i++) { a[i * 3 + 1] -= dt * (3 + i % 3); a[i * 3] += dt * Math.sin(t + i); for (let q = 0; q < 3; q++) { const s = q === 1 ? 40 : 90, c = cam.getComponent(q); a[i * 3 + q] -= Math.round((a[i * 3 + q] - c) / s) * s; } } g.attributes.position.needsUpdate = true; });
    }
    if (id === 'city') {
      // 건물: 창문 텍스처 UV를 실제 크기에 맞춘 상자들을 한 메시로
      const W = 8, win = k => (x, w, h) => { const q = G.rng(5); x.fillStyle = k ? '#000' : night ? '#4a4d5e' : '#b9b6ae'; x.fillRect(0, 0, w, h); for (let i = 0; i < W; i++) for (let j = 0; j < W; j++) { const on = q() < .42, c = ['#ffd98a', '#ffe9bd', '#a8d4ff', '#ffc46b'][q() * 4 | 0]; x.fillStyle = on ? c : k ? '#000' : night ? '#1c1f2c' : '#5f7a90'; if (!night && !k) x.fillStyle = '#5f7a90'; x.fillRect(i * 64 + 11, j * 64 + 14, 42, 34); } };
      const map = keep(G.canvas(512, 512, win(0))), em = keep(G.canvas(512, 512, win(1))), pos = [], nor = [], uv = [], roofs = [];
      const quad = (p, nn, u, v, ou, ov) => { for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...p[k]); nor.push(...nn); uv.push(ou + [0, u, u, 0][k], ov + [0, 0, v, v][k]); } };
      const signs = ['치킨', '노래방', '국밥', '만화방', '약국', '분식', '당구장', '커피', '떡볶이'], sc = ['#ff3b5c', '#19c5b4', '#ffb21e', '#4d7dff', '#38c95c', '#ff6a2a', '#c44dff', '#ff8fb0', '#ff4030'];
      for (let gx = minX + 330; gx < maxX - 330; gx += 33) for (let gz = minZ + 330; gz < maxZ - 330; gz += 33) {
        const x = gx + rand(-3, 3), z = gz + rand(-3, 3), d = nearest(P, x, z)[1], w = rand(18, 27), l = rand(18, 27); if (d < rw + 19 || R() < .08) continue;
        if (Math.abs(x) < 80 && Math.abs(z) < 50) continue;
        const h = rand(12, 30) + (R() < .3 ? rand(20, 60) : 0) * G.smooth(20, 80, d), a = w / 2, b = l / 2, y = -1, ou = R() * 8 | 0, ov = R() * 8 | 0, U = w / (W * 3.4), L = l / (W * 3.4), V = h / (W * 3.6);
        quad([[x - a, y, z + b], [x + a, y, z + b], [x + a, h, z + b], [x - a, h, z + b]], [0, 0, 1], U, V, ou / 8, ov / 8); quad([[x + a, y, z - b], [x - a, y, z - b], [x - a, h, z - b], [x + a, h, z - b]], [0, 0, -1], U, V, ov / 8, ou / 8);
        quad([[x + a, y, z + b], [x + a, y, z - b], [x + a, h, z - b], [x + a, h, z + b]], [1, 0, 0], L, V, ou / 8, 0); quad([[x - a, y, z - b], [x - a, y, z + b], [x - a, h, z + b], [x - a, h, z - b]], [-1, 0, 0], L, V, 0, ov / 8);
        roofs.push({ g: bx, c: 0x2a2d3a, p: [x, h + .3, z], s: [w + .6, .9, l + .6] }); if (R() < .5) roofs.push({ g: bx, c: 0x3a3e4e, p: [x + a * .3, h + 2, z - b * .3], s: [5, 3.4, 5] });
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      mesh(g, mat({ map, emissive: 0xffffff, emissiveMap: em, emissiveIntensity: night ? .85 : .12, roughness: night ? .7 : .35, envMap: env.texture, envMapIntensity: night ? 0 : .5 })); mesh(G.merge(roofs), mat({ vertexColors: true }));
      // 세로 간판
      const tx = signs.map((s, k) => keep(G.canvas(128, 384, (x, w, h) => { x.fillStyle = sc[k]; x.fillRect(0, 0, w, h); x.strokeStyle = '#fff'; x.lineWidth = 6; x.strokeRect(9, 9, w - 18, h - 18); x.fillStyle = '#fff'; x.font = '88px "Black Han Sans","Malgun Gothic",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; [...s].forEach((c, i) => x.fillText(c, w / 2, h / 2 + (i - (s.length - 1) / 2) * 106 + 4)); })));
      const sm = tx.map(t => mat({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: night ? .95 : .15 })), sg = keep(new THREE.BoxGeometry(1.9, 5.6, .4)), pg = keep(new THREE.CylinderGeometry(.13, .13, 5, 6)), pm2 = mat({ color: G.col(0x3a3e4e) });
      for (let i = 14, k = 0; i < n - 10; i += 11, k++) { const s = k & 1 ? 1 : -1, [x, z] = at(i, s * (rw + 3.4)); if (nearest(P, x, z)[1] < rw + 2.6) continue; const e = new THREE.Mesh(sg, sm[k % sm.length]); e.position.set(x, P.y[i] + 6.6, z); e.rotation.y = Math.atan2(-P.tx[i], -P.tz[i]); const q = new THREE.Mesh(pg, pm2); q.position.set(x, P.y[i] + 2, z); scene.add(e, q); }
    }
    if (night) { // 가로등 + 노면 빛웅덩이
      const lamps = []; for (let i = 4, k = 0; i < n; i += 10, k++) lamps.push([i, k & 1 ? 1 : -1]);
      const lg = keep(G.merge([{ g: new THREE.CylinderGeometry(.1, .16, 9, 7), c: 0x4a4e5c, p: [0, 4.5, 0] }, { g: bx, c: 0x4a4e5c, p: [1.5, 9, 0], s: [3.2, .14, .14] }])), hg = keep(new THREE.BoxGeometry(1.3, .14, .4)), glow = keep(G.canvas(128, 128, (x, w) => { const q = x.createRadialGradient(64, 64, 0, 64, 64, 64); q.addColorStop(0, 'rgba(255,205,130,1)'); q.addColorStop(.35, 'rgba(255,180,95,.42)'); q.addColorStop(1, 'rgba(255,160,70,0)'); x.fillStyle = q; x.fillRect(0, 0, w, w); }));
      const il = new THREE.InstancedMesh(lg, mat({ vertexColors: true }), lamps.length), ih = new THREE.InstancedMesh(hg, keep(new THREE.MeshBasicMaterial({ color: 0xffe2ae })), lamps.length);
      const add = { map: glow, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }, ip = new THREE.InstancedMesh(keep(new THREE.PlaneGeometry(21, 27).rotateX(-Math.PI / 2)), keep(new THREE.MeshBasicMaterial({ ...add, opacity: .34, polygonOffset: true, polygonOffsetFactor: -2 })), lamps.length), o = new THREE.Object3D(), gp = [];
      lamps.forEach(([i, s], k) => { const [x, z] = at(i, s * (rw + .7)), [x2, z2] = at(i, s * (rw - 2)), [x3, z3] = at(i, s * (P.hw - 5)), h = Math.atan2(P.tx[i], P.tz[i]); o.position.set(x, P.y[i], z); o.rotation.y = s > 0 ? h : h + Math.PI; o.updateMatrix(); il.setMatrixAt(k, o.matrix); o.position.set(x2, P.y[i] + 8.9, z2); o.updateMatrix(); ih.setMatrixAt(k, o.matrix); o.position.set(x3, P.y[i] + .05, z3); o.updateMatrix(); ip.setMatrixAt(k, o.matrix); gp.push(x2, P.y[i] + 8.8, z2); });
      for (const e of [il, ih, ip]) { e.frustumCulled = false; scene.add(e); }
      const gg = keep(new THREE.BufferGeometry()); gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3)); const pts = new THREE.Points(gg, keep(new THREE.PointsMaterial({ ...add, size: 6, opacity: .75 }))); pts.frustumCulled = false; scene.add(pts);
    }

    return {
      def, P, scene, env: env.texture, sun,
      update(t, dt, focus, cam) {
        sky.position.copy(cam); skyMat.uniforms.t.value = t;
        sun.position.copy(focus).addScaledVector(sd, 200); sun.target.position.copy(focus); for (const f of anim) f(t, dt, cam);
      },
      dispose() { trash.forEach(o => o.dispose && o.dispose()); sun.shadow.map && sun.shadow.map.dispose(); },
    };
  };

  // 출발 그리드 위치 (0번이 맨 앞)
  G.gridSlot = (P, i) => {
    const back = 6 + i * 6.5; let k = P.n - 1; while (P.S[k] > P.len - back) k--;
    const off = (i & 1 ? 1 : -1) * 3.2, a = P.len - back - P.S[k];
    return { i: k, s: -back, off, x: P.x[k] + P.tx[k] * a - P.tz[k] * off, z: P.z[k] + P.tz[k] * a + P.tx[k] * off, y: P.y[k], h: Math.atan2(P.tx[k], P.tz[k]) };
  };
}
