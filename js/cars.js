// 차량 3D 모델. 앞쪽이 +z, 왼쪽이 +x. 단위는 미터.
// 차체 오른쪽 절반은 만들지 않고 왼쪽 절반(x>=0)을 만든 뒤 거울 복사한다.
// 유리·램프·그릴·문 틈은 차체 곡면에 다각형을 투영해 잘라 붙인다(decal).
{
  const LOW = matchMedia('(pointer:coarse)').matches, CZ = LOW ? 26 : 36, CA = LOW ? 11 : 15; // 휴대폰은 격자를 성기게
  const PI = Math.PI, DK = 0x101114, V = (x, y) => new THREE.Vector2(x, y);
  const curve = pts => z => { // [z, 값] 점을 지나는 매끈한 곡선(오버슈트 없음)
    const n = pts.length; if (z <= pts[0][0]) return pts[0][1]; if (z >= pts[n - 1][0]) return pts[n - 1][1];
    let i = 0; while (z > pts[i + 1][0]) i++;
    const sl = k => (pts[k + 1][1] - pts[k][1]) / (pts[k + 1][0] - pts[k][0]);
    const m = k => { if (k === 0) return sl(0); if (k === n - 1) return sl(n - 2); const a = sl(k - 1), b = sl(k); return a * b <= 0 ? 0 : 2 * a * b / (a + b); };
    const h = pts[i + 1][0] - pts[i][0], t = (z - pts[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * pts[i][1] + (t3 - 2 * t2 + t) * h * m(i) + (3 * t2 - 2 * t3) * pts[i + 1][1] + (t3 - t2) * h * m(i + 1);
  };
  const round = (p, r = .02, k = 4) => p.flatMap((c, i) => { // 다각형 모서리 둥글리기
    const a = p[(i + p.length - 1) % p.length], b = p[(i + 1) % p.length], la = Math.hypot(a[0] - c[0], a[1] - c[1]), lb = Math.hypot(b[0] - c[0], b[1] - c[1]), ra = Math.min(r, la * .45) / la, rb = Math.min(r, lb * .45) / lb;
    const A = [c[0] + (a[0] - c[0]) * ra, c[1] + (a[1] - c[1]) * ra], B = [c[0] + (b[0] - c[0]) * rb, c[1] + (b[1] - c[1]) * rb];
    return Array.from({ length: k + 1 }, (_, j) => { const t = j / k, u = 1 - t; return [0, 1].map(q => u * u * A[q] + 2 * u * t * c[q] + t * t * B[q]); });
  });
  const oval = (x, y, rx, ry = rx, n = 20) => Array.from({ length: n }, (_, i) => [x + Math.cos(i / n * 2 * PI) * rx, y + Math.sin(i / n * 2 * PI) * ry]);

  // 재질별로 삼각형을 모으는 통
  class Bag {
    constructor() { this.b = {}; }
    get(n) { return this.b[n] = this.b[n] || { p: [], n: [], c: [] }; }
    tri(name, vs, col, mirror = true) {
      const b = this.get(name), k = G.col(col);
      for (const s of mirror ? [1, -1] : [1]) for (const i of s > 0 ? [0, 1, 2] : [0, 2, 1]) { const v = vs[i]; b.p.push(v[0] * s, v[1], v[2]); b.n.push(v[3] * s, v[4], v[5]); b.c.push(k.r, k.g, k.b); }
    }
    add(name, parts) { const g = G.merge(parts), b = this.get(name); for (const [k, a] of [['p', 'position'], ['n', 'normal'], ['c', 'color']]) for (const v of g.attributes[a].array) b[k].push(v); }
    geos() { return Object.fromEntries(Object.entries(this.b).map(([k, b]) => { const g = new THREE.BufferGeometry(); for (const [a, q] of [['position', b.p], ['normal', b.n], ['color', b.c]]) g.setAttribute(a, new THREE.Float32BufferAttribute(q, 3)); return [k, g]; })); }
  }

  // 격자 → [x,y,z,nx,ny,nz] 삼각형. rows[i][j]
  const gridTris = rows => {
    const m = rows[0].length, pos = [], idx = []; rows.forEach(r => r.forEach(p => pos.push(...p)));
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < m - 1; j++) { const a = i * m + j, b = a + 1, c = a + m, d = c + 1; idx.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); const N = g.attributes.normal.array, out = [];
    // 겹친 점(휠 아치 경계)과 중심선의 법선 정리
    const key = new Map(); for (let i = 0; i < pos.length; i += 3) { const k = [pos[i], pos[i + 1], pos[i + 2]].map(v => Math.round(v * 5000)).join(), s = key.get(k) || [0, 0, 0]; s[0] += N[i]; s[1] += N[i + 1]; s[2] += N[i + 2]; key.set(k, s); }
    const v = i => { i *= 3; const s = key.get([pos[i], pos[i + 1], pos[i + 2]].map(v => Math.round(v * 5000)).join()); let [a, b, c] = s; if (Math.abs(pos[i]) < .001) a = 0; const l = Math.hypot(a, b, c) || 1; return [pos[i], pos[i + 1], pos[i + 2], a / l, b / l, c / l]; };
    for (let i = 0; i < idx.length; i += 3) { const t = [v(idx[i]), v(idx[i + 1]), v(idx[i + 2])], e = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); if (e(t[0], t[1]) > 1e-5 && e(t[1], t[2]) > 1e-5 && e(t[0], t[2]) > 1e-5) out.push(t); }
    return out;
  };

  const VIEW = { side: [2, 1, n => n[3] > .25], front: [0, 1, n => n[5] > .1], rear: [0, 1, n => n[5] < -.1], top: [0, 2, n => n[4] > .3] };
  // 곡면 삼각형들을 다각형으로 잘라 살짝 띄워 붙인다
  const decal = (bag, src, view, poly, name, col, off = .003) => {
    const [ia, ib, face] = VIEW[view], c = poly.map(p => V(...p)); if (THREE.ShapeUtils.isClockWise(c)) c.reverse();
    const xs = c.map(p => p.x), ys = c.map(p => p.y), bx0 = Math.min(...xs), bx1 = Math.max(...xs), by0 = Math.min(...ys), by1 = Math.max(...ys);
    const cand = src.filter(t => face(t[0]) + face(t[1]) + face(t[2]) > 1 && Math.max(t[0][ia], t[1][ia], t[2][ia]) >= bx0 && Math.min(t[0][ia], t[1][ia], t[2][ia]) <= bx1 && Math.max(t[0][ib], t[1][ib], t[2][ib]) >= by0 && Math.min(t[0][ib], t[1][ib], t[2][ib]) <= by1);
    for (const f of THREE.ShapeUtils.triangulateShape(c, [])) {
      const q = f.map(i => c[i]); if ((q[1].x - q[0].x) * (q[2].y - q[0].y) - (q[1].y - q[0].y) * (q[2].x - q[0].x) < 0) q.reverse();
      for (const t of cand) {
        let p = t;
        for (let e = 0; e < 3 && p.length; e++) {
          const A = q[e], B = q[(e + 1) % 3], d = v => (B.x - A.x) * (v[ib] - A.y) - (B.y - A.y) * (v[ia] - A.x), o = [];
          for (let i = 0; i < p.length; i++) { const u = p[i], w = p[(i + 1) % p.length], du = d(u), dw = d(w); if (du >= 0) o.push(u); if (du * dw < 0) { const k = du / (du - dw); o.push(u.map((x, j) => x + (w[j] - x) * k)); } }
          p = o;
        }
        for (let i = 1; i < p.length - 1; i++) bag.tri(name, [p[0], p[i], p[i + 1]].map(v => [v[0] + v[3] * off, v[1] + v[4] * off, v[2] + v[5] * off, v[3], v[4], v[5]]), col);
      }
    }
  };
  const seam = (bag, src, view, pts, w = .006, name = 'dark', col = 0x050506, off = .002) => {
    for (let i = 0; i < pts.length - 1; i++) { const [a, b] = [pts[i], pts[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l * w / 2, ny = (b[0] - a[0]) / l * w / 2, ex = (b[0] - a[0]) / l * w / 3, ey = (b[1] - a[1]) / l * w / 3; decal(bag, src, view, [[a[0] + nx - ex, a[1] + ny - ey], [b[0] + nx + ex, b[1] + ny + ey], [b[0] - nx + ex, b[1] - ny + ey], [a[0] - nx - ex, a[1] - ny - ey]], name, col, off); }
  };

  // ---------- 차체 ----------
  const shell = (s, bag) => {
    const [zR, zF] = s.z, half = curve(s.half), hood = curve(s.hood), belt = curve(s.belt), bot = curve(s.bot), W = s.wheels, R = W.r + (s.gap || .045), wh = [W.zr, W.zf], rho = s.rho || .09, fl = s.flare ?? .02;
    const shr = z => { const d = z > zF - rho ? (z - zF + rho) / rho : z < zR + rho ? (zR + rho - z) / rho : 0; return rho * (1 - Math.sqrt(Math.max(0, 1 - d * d))); };
    const at = z => { const e = shr(z); return { w: half(z) - e, h: hood(z) - e, b: Math.min(belt(z), hood(z) - .03) - e, o: bot(z) + e * .6 }; };
    const xs = (z, y, q) => { // 옆면 반폭: 아래로 말려들고 어깨에서 좁아지며 휠 주변은 부푼다
      const v = (y - q.o) / (q.b - q.o), mid = G.smooth(W.zr + R, W.zr + R + .35, z) * G.smooth(W.zf - R, W.zf - R - .35, z);
      let x = q.w * (1 - (s.tuck ?? .07) * Math.max(0, (.45 - v) / .45) ** 2 - (s.shoulder ?? .05) * Math.max(0, (v - .6) / .4) ** 2);
      x -= mid * (s.scoop ?? .022) * Math.exp(-(((v - .42) / .2) ** 2));
      for (const c of wh) { const d = Math.hypot(z - c, y - W.r); x += fl * Math.exp(-(((d - R) / .11) ** 2)); }
      return x;
    };
    const P1 = s.crown || .55, topY = (z, x) => { const q = at(z), X = xs(z, q.b, q), c = Math.min(1, Math.max(0, x / X)) ** (1 / P1); return q.b + (q.h - q.b) * Math.sqrt(1 - c * c) ** .9; };
    const NS = LOW ? 8 : 11, NT = LOW ? 7 : 10, NZ = LOW ? 28 : 40, stations = [];
    for (let i = 0; i <= NZ; i++) { const z = G.lerp(zR + rho, zF - rho, i / NZ); if (!wh.some(c => Math.abs(z - c) <= R + .01)) stations.push([z, 0]); }
    for (let i = 0; i <= 6; i++) { const a = i / 6 * PI / 2; stations.push([zF - rho + Math.sin(a) * rho, 0], [zR + rho - Math.sin(a) * rho, 0]); }
    for (const c of wh) { stations.push([c - R, 0], [c + R, 0]); for (let i = 0; i <= 18; i++) stations.push([c - Math.cos(i / 18 * PI) * R, 1]); }
    stations.sort((a, b) => a[0] - b[0] || (a[1] - b[1]) * (wh.some(c => Math.abs(a[0] - c + R) < 1e-6) ? 1 : -1));
    const warp = p => { // 앞뒤 범퍼를 위에서 볼 때 둥글게
      const [x, y, z] = p, f = z > 0, e = f ? zF : zR, s0 = f ? W.zf + R : W.zr - R, k = G.smooth(s0, e, z); if (k <= 0) return p;
      const S = f ? s.sweep[0] : s.sweep[1], q = at(e), ym = (q.o + q.b) / 2, kk = G.smooth(e - (f ? .35 : -.35), e, z);
      return [x, y, z - (f ? 1 : -1) * (S * k * (x / half(e)) ** 2.3 + kk * (s.belly ?? .05) * ((y - ym) / .3) ** 2)];
    };
    const sec = (z, arch, sc = 1) => {
      const q = at(z), c = wh.find(c => Math.abs(z - c) <= R + 1e-6), yl = arch ? Math.max(q.o, W.r + Math.sqrt(Math.max(0, R * R - (z - c) ** 2))) : q.o, x0 = xs(z, yl, q), xi = Math.min(x0 - .02, half(c ?? z) - W.w - .1), ym = (q.o + q.h) / 2;
      const F = [[0, q.o], [xi, q.o], [xi, yl], [x0, yl]], S = [];
      for (let i = 0; i <= NS; i++) { const y = G.lerp(yl, q.b, i / NS); S.push([xs(z, y, q), y]); }
      const X = xs(z, q.b, q); for (let i = 1; i <= NT; i++) { const a = i / NT * PI / 2; S.push([i === NT ? 0 : X * Math.cos(a) ** P1, q.b + (q.h - q.b) * Math.sin(a) ** .9]); }
      return [F, S].map(l => l.map(([x, y]) => warp([x * sc, G.lerp(ym, y, sc), z])));
    };
    const list = [...[0, .15, .35, .6, .82].map(k => sec(zR, 0, k)), ...stations.map(([z, a]) => sec(z, a)), ...[.82, .6, .35, .15, 0].map(k => sec(zF, 0, k))];
    const body = gridTris(list.map(l => l[1])); body.forEach(t => bag.tri('paint', t, 0xffffff)); gridTris(list.map(l => l[0])).forEach(t => bag.tri('dark', t, 0x08090a));

    // 지붕과 창
    const C = s.cabin, roof = curve(C.roof), z0 = C.roof[0][0], z1 = C.roof[C.roof.length - 1][0], xb = curve(C.xb), Q = C.q || .42, lean = C.lean, pk = C.roof.reduce((a, b) => b[1] > a[1] ? b : a)[0];
    const yb = z => topY(z, xb(z)) - .035, cp = (z, a) => {
      const b = yb(z), h = Math.max(.004, roof(z) - b), y = b + h * Math.sin(a) ** Q, x = a > PI / 2 - 1e-6 ? 0 : (xb(z) - lean * (y - b)) * Math.cos(a) ** Q, k = z > pk ? G.smooth(pk, z1, z) * C.bow : -G.smooth(pk, z0, z) * C.bow * .8;
      return [x, y, z - k * (x / .7) ** 2];
    };
    const cab = gridTris(Array.from({ length: CZ + 1 }, (_, i) => { const z = G.lerp(z0, z1, i / CZ); return Array.from({ length: CA + 1 }, (_, j) => cp(z, (j / CA) ** 1.15 * PI / 2)); }));
    cab.forEach(t => bag.tri('paint', t, 0xffffff));
    const aX = f => Math.acos(f ** (1 / Q)), aY = f => Math.asin(f ** (1 / Q)), D = (v, p, n, c, o) => decal(bag, cab, v, p, n, c, o);
    const screen = (za, zb, f) => { const a0 = aX(f), o = [], ax = v => v[0], pts = []; for (let i = 0; i <= 6; i++) pts.push(cp(za, G.lerp(PI / 2, a0, i / 6))); for (let i = 1; i <= 12; i++) pts.push(cp(G.lerp(za, zb, i / 12), a0)); for (let i = 1; i <= 6; i++) pts.push(cp(zb, G.lerp(a0, PI / 2, i / 6))); return pts.map(p => [p[0], p[1]]); };
    const [wa, wb] = C.wind, [ra, rb] = C.back;
    D('front', screen(wa, wb, .84), 'gloss', DK, .002); D('front', screen(wa - .035, wb + .03, .8), 'glass', 0x0b1014, .004);
    D('rear', screen(ra, rb, .84), 'gloss', DK, .002); D('rear', screen(ra + .035, rb - .03, .79), 'glass', 0x0b1014, .004);
    const dlo = (g, f) => { const a = aY(f), up = [], lo = []; for (let i = 0; i <= 30; i++) { const z = G.lerp(C.side[0] + g, C.side[1] - g, i / 30), t = cp(z, a)[1], b = topY(z, xb(z)) + .022 + g * .6; if (t - g * .4 > b + .004) { up.push([z, t - g * .5]); lo.push([z, b]); } } const last = lo[lo.length - 1]; if (C.kick) up[0][0] += C.kick; return round([...lo, ...up.reverse()], .012, 2); };
    D('side', dlo(0, .84), C.trim ? 'chrome' : 'gloss', C.trim ? 0xd5d8dc : DK, .002); if (C.trim) D('side', dlo(.012, .83), 'gloss', DK, .0035); D('side', dlo(.024, .81), 'glass', 0x0b1014, .005);
    for (const [z, w, l = 0] of C.pillars) D('side', [[z - w, .5], [z + w, .5], [z + w + l, 1.6], [z - w + l, 1.6]].map(([a, b]) => [a, b]).reduce((p, c) => (p.push(c), p), []), 'gloss', DK, .0055 * (C.side[0] < z && z < C.side[1] ? 1 : 0) + .0005);
    if (s.stripe) for (const src of [body, cab]) for (const [a, b] of s.stripe) decal(bag, src, 'top', [[a, zR], [b, zR], [b, zF], [a, zF]], 'stripe', 0xffffff, .0016);
    return { body, cab, topY, at, xs, yb, half, D: (v, p, n, c, o) => decal(bag, body, v, p, n, c, o), S: (v, p, w, n, c, o) => seam(bag, body, v, p, w, n, c, o), cp };
  };

  // ---------- 부품 ----------
  const BX = new THREE.BoxGeometry(1, 1, 1), CY = new THREE.CylinderGeometry(1, 1, 1, 28), SP = new THREE.SphereGeometry(1, 16, 10);
  const box = (w, h, d, x, y, z, c = 0xffffff, r) => ({ g: BX, c, p: [x, y, z], s: [w, h, d], r });
  const cylX = (r, w, x, y, z, c = 0xffffff) => ({ g: CY, c, p: [x, y, z], s: [r, w, r], r: [0, 0, PI / 2] }), cylZ = (r, l, x, y, z, c = 0xffffff) => ({ g: CY, c, p: [x, y, z], s: [r, l, r], r: [PI / 2, 0, 0] });
  const ball = (rx, ry, rz, x, y, z, c = 0xffffff, r) => ({ g: SP, c, p: [x, y, z], s: [rx, ry, rz], r });
  const two = f => [f(1), f(-1)].flat();
  const pipe = (r, l, x, y, z) => [{ g: new THREE.CylinderGeometry(r, r, l, 24, 1, true), c: 0xb9bcc0, p: [x, y, z], r: [PI / 2, 0, 0] }, { g: new THREE.TorusGeometry(r, .006, 8, 24), c: 0xe2e4e6, p: [x, y, z - l / 2] }];
  const rod = (a, b, r, c = DK) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())); return { g: new THREE.CylinderGeometry(r, r, d.length(), 8), c, p: A.add(B).multiplyScalar(.5).toArray(), r: [e.x, e.y, e.z] }; };
  const wing = (span, chord, th, x, y, z, tilt = 0, c = 0xffffff) => { // 날개 단면
    const sh = new THREE.Shape(); sh.moveTo(chord / 2, 0); sh.quadraticCurveTo(chord * .3, th, -chord * .1, th * .7); sh.lineTo(-chord / 2, th * .15); sh.lineTo(-chord / 2, 0); sh.quadraticCurveTo(0, -th * .3, chord / 2, 0);
    return { g: new THREE.ExtrudeGeometry(sh, { depth: span, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -span / 2).rotateY(-PI / 2), c, p: [x, y, z], r: [tilt, 0, 0] };
  };
  const mirrors = (bag, x, y, z, k = 1) => { for (const s of [1, -1]) { bag.add('paint', [ball(.105 * k, .062 * k, .075 * k, s * (x + .13), y + .07, z)]); bag.add('dark', [rod([s * (x - .02), y, z], [s * (x + .08), y + .05, z], .014)]); bag.add('glass', [{ g: CY, c: 0x59636c, p: [s * (x + .13), y + .07, z - .048 * k], s: [.088 * k, .06, .047 * k], r: [PI / 2, 0, 0] }]); } };

  // 휠: 바깥쪽이 +x. 타이어 단면을 회전시키고 살을 붙인다
  const wheelGeo = (r, w, o) => {
    const rr = r * (o.rim || .745), h = w / 2, tyre = [[rr - .006, h * .78], [rr + .012, h * .93], [G.lerp(rr, r, .45), h], [G.lerp(rr, r, .85), h * .95], [r - .006, h * .84], [r, h * .7]];
    const prof = [...tyre, ...(o.slick ? [] : [.42, .02, -.38].flatMap(k => [[r, h * (k + .06)], [r - .009, h * (k + .05)], [r - .009, h * (k - .05)], [r, h * (k - .06)]])), ...tyre.slice().reverse().map(([a, b]) => [a, -b])];
    const lathe = (p, seg = 44) => new THREE.LatheGeometry(p.map(([a, b]) => V(a, b)), seg).rotateZ(-PI / 2);
    const fix = g => { const q = g.toNonIndexed(), P = q.attributes.position, N = q.attributes.normal; return q; };
    const parts = [{ g: fix(lathe(prof.slice().reverse())), c: 0x141416 }], met = [], c = o.c;
    if (o.band) parts.push({ g: fix(lathe([[G.lerp(rr, r, .62), h * .985 + .003], [G.lerp(rr, r, .4), h + .003]])), c: o.band });
    met.push({ g: fix(lathe([[rr - .02, h * .5], [rr - .012, h * .8], [rr + .008, h * .92], [rr + .014, h * .86]].reverse())), c: o.lip || c }, { g: fix(lathe([[rr - .02, h * .5], [rr - .035, -h * .8]])), c: 0x2b2d31 });
    const spoke = (ang, w0, w1, skew = 0) => { const g = new THREE.BoxGeometry(1, 1, 1, 1, 5, 1), a = g.attributes.position; for (let i = 0; i < a.count; i++) { const t = a.getY(i) + .5, rad = G.lerp(r * .1, rr - .008, t), ww = G.lerp(w0, w1, t), dx = h * (.52 + .28 * t * t); a.setXYZ(i, dx + a.getX(i) * .035 - (a.getX(i) > 0 ? Math.abs(a.getZ(i)) * .008 : 0), rad, a.getZ(i) * ww + skew * t); } g.computeVertexNormals(); return { g, c, r: [ang, 0, 0] }; };
    if (o.disc) met.push(cylX(rr - .03, .02, h * .62, 0, 0, c), cylX(rr * .5, .03, h * .66, 0, 0, 0x3a3c40)); else for (let i = 0; i < o.n; i++) { const a = i / o.n * 2 * PI; if (o.twin) met.push(spoke(a, .03, .026, o.twin), spoke(a, .03, .026, -o.twin)); else met.push(spoke(a, o.w[0], o.w[1])); }
    met.push(cylX(r * .17, .05, h * .56, 0, 0, c), cylX(r * .085, .06, h * .6, 0, 0, 0x222428), ...[0, 1, 2, 3, 4].map(i => { const a = (i + .5) / 5 * 2 * PI; return cylX(.009, .055, h * .57, Math.cos(a) * r * .13, Math.sin(a) * r * .13, 0x77797d); }));
    met.push(cylX(rr * .8, .024, -h * .05, 0, 0, 0x8d9095), cylX(rr * .42, .05, 0, 0, 0, 0x3a3c40));
    return [G.merge(parts), G.merge(met)];
  };
  // 문 손잡이·와이퍼·문 틈 같은 공통 디테일
  const common = (s, b, bag) => {
    const { S, at, xs, D } = b, W = s.wheels, R = W.r + (s.gap || .045), [d0, d1, d2] = s.doors, low = z => at(z).o + .075, hi = z => at(z).b + .09;
    const door = (z, dz) => [[z + dz, hi(z) + .02], [z + dz * .4, at(z).b - .06], [z, (at(z).b + low(z)) / 2], [z, low(z) + .05]];
    S('side', [...door(d0, .02), [d0 - .05, low(d0)], ...(d2 ? [] : [[d1 + .1, low(d1)]]), ...(d2 ? [[d1, low(d1)]] : [])].concat(d2 ? [] : door(d1, -.05).reverse())); if (d2) { S('side', door(d1, 0)); S('side', [[d1, low(d1)], [d2 + .14, low(d2)], [d2 + .02, low(d2) + .1], ...door(d2, -.08).reverse().slice(1)]); }
    for (const z of d2 ? [d1 + .13, d2 + .13] : [d1 + .14]) { const q = at(z), y = q.b - .035, x = xs(z, y, q); for (const k of [1, -1]) bag.add(s.handle || 'paint', [ball(.014, .014, .085, k * (x + .014), y, z)]); D('side', oval(z, y - .004, .07, .024), 'dark', 0x0b0b0c, .0015); }
    const [h0, h1] = s.hoodline, xh = z => b.half(z) * (s.hoodw || .8), pts = []; for (let i = 0; i <= 10; i++) { const z = G.lerp(h0, h1, i / 10); pts.push([xh(z) * (1 - .1 * i / 10), z]); } S('top', [...pts, [xh(h1) * .6, h1 + .05], [0, h1 + .07]]);
    if (s.trunk) { const [t0, t1] = s.trunk; S('top', [[0, t0 - .02], [b.half(t0) * .66, t0], [b.half(t0) * .74, t0 - .06], [b.half(t1) * .74, t1]]); }
    D('side', [[W.zr + R + .02, at(0).o + .01], [W.zf - R - .02, at(0).o + .01], [W.zf - R - .02, at(0).o + .055], [W.zr + R + .02, at(0).o + .055]], 'dark', DK, .003);
    if (s.wiper !== 0) { const c = s.cabin, a = b.cp(c.wind[1] - .06, PI / 2), z = c.wind[1]; for (const [x0, x1] of [[.42, -.12], [-.06, -.56]]) { const p = (x, zz) => { const k = Math.acos(Math.min(1, Math.abs(x) / .72) ** (1 / (c.q || .42))), v = b.cp(zz, k); return [x, v[1] + .012, v[2] + .012]; }; bag.add('dark', [rod(p(x0, z - .03), p(x1, z - .11), .007)]); } }
  };
  const plateTex = () => G._pl = G._pl || G.canvas(512, 112, (x, w, h) => { x.fillStyle = '#f7f7f4'; x.fillRect(0, 0, w, h); x.strokeStyle = '#222'; x.lineWidth = 5; x.strokeRect(6, 6, w - 12, h - 12); x.fillStyle = '#15171a'; x.font = '700 84px "IBM Plex Sans KR","Malgun Gothic",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('26서 1231', w / 2, h / 2 + 5); });

  // ---------- 차종 ----------
  const CARS = {
    gt: {
      z: [-2.24, 2.22], sweep: [.34, .24], rho: .1, flare: .025,
      half: [[-2.24, .83], [-1.85, .92], [-1.3, .955], [-.5, .9], [.4, .885], [1.33, .93], [1.8, .89], [2.22, .77]],
      hood: [[-2.24, .89], [-2, .95], [-1.3, .965], [-.5, .93], [.6, .92], [1, .885], [1.45, .82], [1.9, .715], [2.22, .58]],
      belt: [[-2.24, .72], [-1.7, .82], [-1.3, .845], [-.5, .79], [.5, .775], [1.3, .775], [1.75, .65], [2.22, .47]],
      bot: [[-2.24, .33], [-1.8, .2], [-1, .14], [1, .14], [1.8, .15], [2.22, .19]],
      wheels: { r: .345, w: .27, zf: 1.33, zr: -1.3 }, rim: { n: 5, twin: .034, c: 0xb9bdc3, lip: 0xdadde0 }, caliper: 0xe8b40c,
      cabin: { roof: [[-2.02, .88], [-1.5, 1.09], [-.9, 1.235], [-.25, 1.29], [.12, 1.265], [.5, 1.12], [1.02, .84]], xb: [[-2, .6], [-1.2, .71], [-.3, .765], [.6, .76], [1, .72]], lean: .42, bow: .16, wind: [.16, .97], back: [-1.8, -.82], side: [-1.42, .84], pillars: [[-.62, .022, -.04]] },
      doors: [.62, -.62], hoodline: [.98, 1.92], hoodw: .74, trunk: [-1.72, -2.12], stripe: [[.09, .3]],
      more(b, g) {
        const { D, S } = b;
        D('front', round([[.42, .565], [.5, .635], [.72, .72], [.87, .73], [.86, .66], [.7, .575]], .03), 'glass', 0x0c0e11, .003); D('front', round([[.47, .57], [.7, .585], [.85, .665], [.85, .683], [.69, .604], [.46, .586]], .005), 'lamp', 0xffffff, .005);
        for (const [x, y] of [[.63, .635], [.75, .675]]) { D('front', oval(x, y, .036, .028), 'chrome', 0xc7ccd2, .0045); D('front', oval(x, y, .022, .017), 'lamp', 0xffffff, .006); }
        D('front', round([[-.01, .235], [.42, .235], [.52, .4], [.4, .45], [-.01, .45]], .035), 'dark', 0x060607, .003); for (let i = 0; i < 5; i++) S('front', [[0, .27 + i * .036], [.42 + i * .012, .27 + i * .036]], .007, 'gloss', 0x2c2f34, .006);
        D('front', round([[.58, .24], [.8, .26], [.8, .4], [.6, .36]], .03), 'dark', 0x060607, .003); S('front', [[.6, .305], [.8, .325]], .012, 'paint', 0xffffff, .008);
        D('rear', round([[-.01, .74], [.5, .745], [.88, .78], [.88, .7], [.55, .655], [-.01, .668]], .02), 'gloss', DK, .003); D('rear', round([[-.01, .712], [.55, .718], [.86, .755], [.86, .738], [.55, .697], [-.01, .694]], .004), 'tail', 0xffffff, .006); D('rear', round([[.56, .69], [.84, .728], [.84, .712], [.56, .674]], .004), 'tail', 0xffffff, .006);
        D('rear', round([[-.01, .33], [.72, .33], [.8, .46], [.3, .47], [.26, .5], [-.01, .5]], .025), 'dark', 0x0a0a0b, .003); for (let i = 0; i < 4; i++) g.add('dark', two(k => box(.014, .12, .3, k * (.08 + i * .13), .27, -2.08 + i * i * .01, 0x141518)));
        g.add('chrome', two(k => [.44, .56].flatMap(x => pipe(.045, .14, k * x, .39, -2.2)))); g.add('dark', [wing(1.6, .36, .012, 0, .165, 2.06, 0, 0x0c0d0f)]);
        D('side', round([[.73, .5], [.9, .53], [.9, .66], [.8, .67]], .02), 'dark', 0x070708, .003); S('side', [[.78, .58], [.9, .6]], .008, 'chrome', 0xb0b4b9, .006);
        g.add('paint', [wing(1.62, .27, .03, 0, 1.17, -2.02, -.08)]); g.add('dark', two(k => box(.022, .27, .13, k * .55, 1.045, -1.99, DK, [.15, 0, 0]))); g.add('paint', two(k => box(.018, .13, .3, k * .815, 1.17, -2.02)));
        mirrors(g, .8, .92, .52);
      },
    },
    rally: {
      z: [-1.93, 2.0], sweep: [.26, .14], rho: .1, flare: .06, tuck: .05, crown: .45,
      half: [[-1.93, .8], [-1.55, .86], [-1.25, .88], [-.4, .85], [.5, .85], [1.28, .88], [1.7, .85], [2, .76]],
      hood: [[-1.93, 1.0], [-1.2, 1.02], [0, 1.0], [.7, .99], [1.1, .96], [1.6, .89], [2, .77]],
      belt: [[-1.93, .86], [-1.2, .9], [0, .87], [.8, .84], [1.3, .83], [1.7, .76], [2, .62]],
      bot: [[-1.93, .38], [-1.6, .28], [-.9, .22], [.9, .22], [1.7, .23], [2, .27]],
      wheels: { r: .345, w: .245, zf: 1.28, zr: -1.25 }, rim: { n: 7, w: [.045, .04], c: 0xefece2 }, caliper: 0xc8202c,
      cabin: { roof: [[-1.95, .95], [-1.82, 1.2], [-1.62, 1.43], [-1.2, 1.485], [-.5, 1.5], [.02, 1.465], [.4, 1.31], [1.08, .92]], xb: [[-1.9, .72], [-1, .77], [.4, .775], [1.05, .74]], lean: .24, bow: .13, q: .34, wind: [.08, 1.02], back: [-1.92, -1.66], side: [-1.62, .88], pillars: [[-.32, .035], [-1.12, .035, -.05]] },
      doors: [.74, -.32, -1.12], hoodline: [1.05, 1.86], hoodw: .82, stripe: 0,
      more(b, g) {
        const { D, S } = b;
        D('front', round([[.42, .69], [.5, .8], [.86, .84], [.86, .73], [.6, .665]], .03), 'glass', 0x0c0e11, .003); for (const [x, y] of [[.56, .735], [.7, .76]]) { D('front', oval(x, y, .046, .042), 'chrome', 0xcfd4d9, .0045); D('front', oval(x, y, .028, .026), 'lamp', 0xffffff, .006); } S('front', [[.46, .69], [.6, .678], [.84, .737]], .012, 'lamp', 0xffffff, .006);
        D('front', round([[-.01, .67], [.38, .67], [.4, .76], [-.01, .76]], .02), 'dark', 0x060607, .003); D('front', round([[-.01, .33], [.5, .33], [.55, .5], [.46, .6], [-.01, .6]], .04), 'dark', 0x060607, .003);
        for (let i = 0; i < 6; i++) S('front', [[0, .37 + i * .04], [.47, .37 + i * .04]], .007, 'gloss', 0x2c2f34, .006); D('front', round([[.6, .34], [.8, .36], [.78, .52], [.62, .5]], .03), 'dark', 0x060607, .003); D('front', oval(.7, .43, .055, .055), 'chrome', 0xd8dce0, .006); D('front', oval(.7, .43, .036, .036), 'lamp', 0xffffff, .008);
        for (const x of [-.36, -.125, .125, .36]) { g.add('dark', [cylZ(.098, .11, x, .8, 2.03, 0x17181b)]); g.add('chrome', [cylZ(.088, .012, x, .8, 2.09, 0xc9ced3)]); g.add('lamp', [cylZ(.05, .014, x, .8, 2.094)]); } g.add('dark', [rod([-.55, .72, 1.98], [.55, .72, 1.98], .016)]);
        D('rear', round([[.6, .72], [.84, .72], [.84, .98], [.66, .98]], .03), 'gloss', 0x240508, .003); D('rear', round([[.65, .86], [.82, .86], [.82, .95], [.69, .95]], .02), 'tail', 0xffffff, .006); S('rear', [[.64, .77], [.82, .77]], .03, 'tail', 0xffffff, .006);
        S('rear', [[0, .56], [.6, .56], [.64, .7], [.62, .98]]); D('rear', round([[-.01, .38], [.6, .38], [.68, .5], [-.01, .5]], .03), 'dark', 0x0a0a0b, .003); g.add('chrome', two(k => pipe(.05, .16, k * .5, .4, -1.91)));
        D('top', round([[-.01, 1.28], [.2, 1.28], [.24, 1.5], [-.01, 1.52]], .04), 'dark', 0x060607, .003); g.add('paint', [wing(.44, .3, .06, 0, 1.0, 1.36, .28)]);
        g.add('paint', [wing(1.42, .32, .035, 0, 1.565, -1.7, -.1), ...two(k => box(.02, .2, .3, k * .71, 1.54, -1.7)), ...two(k => box(.03, .14, .18, k * .4, 1.5, -1.66))]); g.add('dark', [wing(1.6, .3, .012, 0, .235, 1.9, 0, 0x0c0d0f), rod([.2, 1.48, -1.2], [.16, 1.85, -1.42], .006), ...two(k => box(.25, .24, .014, k * .77, .23, -1.67, 0x9c1a20, [.12, 0, 0])), ...two(k => box(.25, .2, .014, k * .77, .21, .85, 0x9c1a20, [.12, 0, 0]))]);
        D('side', [[-1.85, .82], [.2, .64], [1.88, .7], [1.88, .66], [.2, .57], [-1.85, .7]], 'stripe', 0xffffff, .0016); D('side', oval(.2, .62, .2, .2, 28), 'gloss', 0xf5f5f2, .003); S('side', [[.2, .74], [.2, .5]], .04, 'dark', 0x111, .005); S('side', [[.2, .74], [.25, .69]], .035, 'dark', 0x111, .005);
        mirrors(g, .82, .99, .66, 1.1);
      },
    },
    muscle: {
      z: [-2.42, 2.42], sweep: [.13, .1], rho: .055, belly: .02, flare: .018, tuck: .09, shoulder: .035, crown: .4, scoop: .03,
      half: [[-2.42, .88], [-1.9, .945], [-1.4, .97], [-.4, .93], [.6, .93], [1.45, .955], [2, .94], [2.42, .89]],
      hood: [[-2.42, .94], [-1.9, 1.0], [-1.2, 1.015], [-.4, .97], [.7, .965], [1.4, .95], [2.1, .915], [2.42, .86]],
      belt: [[-2.42, .85], [-1.5, .91], [-1.2, .9], [-.4, .84], [.6, .85], [1.5, .85], [2.42, .79]],
      bot: [[-2.42, .42], [-2, .3], [-1, .19], [1, .19], [2, .24], [2.42, .33]],
      wheels: { r: .36, w: .28, zf: 1.45, zr: -1.42 }, gap: .055, rim: { n: 5, w: [.085, .06], c: 0x8f9399, lip: 0xe3e5e8, rim: .66 }, caliper: 0x55585d,
      cabin: { roof: [[-2.1, .97], [-1.6, 1.15], [-1, 1.3], [-.5, 1.345], [0, 1.33], [.3, 1.22], [.86, .92]], xb: [[-2, .62], [-1.2, .75], [0, .79], [.8, .76]], lean: .34, bow: .13, wind: [.03, .8], back: [-1.9, -1.02], side: [-1.4, .7], pillars: [[-.72, .012, -.03]], trim: 1 },
      doors: [.55, -.78], hoodline: [.84, 2.3], hoodw: .84, trunk: [-1.88, -2.34], stripe: [[.07, .27]], handle: 'chrome',
      more(b, g) {
        const { D, S } = b;
        D('front', round([[-.01, .53], [.84, .53], [.84, .79], [-.01, .79]], .05), 'chrome', 0xc4c8cd, .002); D('front', round([[-.01, .545], [.825, .545], [.825, .775], [-.01, .775]], .045), 'dark', 0x050506, .004); for (let i = 0; i < 7; i++) S('front', [[0, .565 + i * .032], [.41, .565 + i * .032]], .006, 'gloss', 0x33363b, .007);
        for (const x of [.52, .72]) { D('front', oval(x, .66, .092, .092, 28), 'chrome', 0xd5d9dd, .007); D('front', oval(x, .66, .078, .078, 28), 'glass', 0x8f9aa3, .009); g.add('lamp', two(k => ball(.045, .045, .02, k * x, .66, b.body ? 2.42 - .13 * (x / .89) ** 2.3 : 2.4))); }
        g.add('chrome', two(k => [ball(.32, .05, .05, k * .22, .45, 2.43), ball(.3, .05, .05, k * .6, .45, 2.385, 0xffffff, [0, k * .13, 0])])); g.add('chrome', two(k => [ball(.32, .05, .05, k * .22, .5, -2.43), ball(.3, .05, .05, k * .6, .5, -2.39, 0xffffff, [0, -k * .12, 0])]));
        for (const x of [.5, .73]) D('front', round([[x - .06, .355], [x + .06, .355], [x + .06, .395], [x - .06, .395]], .01), 'lamp', 0xffa640, .005);
        D('rear', round([[-.01, .63], [.84, .63], [.84, .82], [-.01, .82]], .02), 'gloss', DK, .003); for (const x of [.34, .53, .72]) { D('rear', round([[x - .085, .655], [x + .085, .655], [x + .085, .795], [x - .085, .795]], .02), 'chrome', 0xb9bdc2, .005); D('rear', round([[x - .076, .664], [x + .076, .664], [x + .076, .786], [x - .076, .786]], .015), 'tail', 0xffffff, .007); }
        g.add('chrome', two(k => pipe(.045, .2, k * .55, .31, -2.36)));
        D('top', round([[-.01, 1.15], [.27, 1.15], [.24, 1.9], [-.01, 1.92]], .05), 'paint', 0xffffff, .022); g.add('dark', two(k => box(.15, .05, .05, k * .13, .975, 1.88, 0x050506)));
        g.add('paint', [wing(1.6, .2, .035, 0, 1.05, -2.28, -.18)]); g.add('dark', two(k => box(.03, .1, .12, k * .6, 1.0, -2.26, DK))); S('side', [[-2.3, .7], [-1.95, .715]], .018, 'tail', 0xffffff, .005); S('side', [[2.1, .68], [2.28, .68]], .03, 'lamp', 0xffa640, .005);
        S('side', [[-.98, .5], [.98, .5]], .012, 'chrome', 0xc4c8cd, .005); mirrors(g, .84, .95, .46, .9);
      },
    },
    mini: {
      z: [-1.52, 1.54], sweep: [.2, .15], rho: .11, belly: .07, flare: .03, tuck: .06, crown: .6, scoop: .008,
      half: [[-1.52, .63], [-1.2, .69], [-.9, .705], [0, .7], [.95, .705], [1.25, .69], [1.54, .62]],
      hood: [[-1.52, .84], [-1.1, .89], [0, .88], [.55, .87], [.9, .855], [1.25, .82], [1.54, .74]],
      belt: [[-1.52, .7], [-.9, .75], [0, .77], [.95, .72], [1.3, .66], [1.54, .58]],
      bot: [[-1.52, .32], [-1.2, .23], [-.8, .18], [.8, .18], [1.2, .22], [1.54, .29]],
      wheels: { r: .28, w: .19, zf: 1.0, zr: -.98 }, gap: .035, rim: { n: 8, w: [.035, .032], c: 0xdfe1e4, rim: .68 }, caliper: 0x55585d,
      cabin: { roof: [[-1.4, .84], [-1.26, 1.12], [-1.08, 1.33], [-.7, 1.4], [-.2, 1.405], [.12, 1.35], [.32, 1.2], [.64, .85]], xb: [[-1.4, .57], [-.8, .625], [.2, .635], [.6, .6]], lean: .17, bow: .12, q: .38, wind: [.13, .61], back: [-1.36, -1.12], side: [-1.16, .5], pillars: [[-.4, .02]], trim: 1 },
      doors: [.5, -.42], hoodline: [.62, 1.42], hoodw: .74, stripe: [[.12, .26]], handle: 'chrome',
      more(b, g) {
        const { D, S } = b, zc = x => 1.54 - .2 * (x / .62) ** 2.3;
        D('front', round([[-.01, .43], [.29, .43], [.38, .55], [.33, .68], [-.01, .7]], .06), 'chrome', 0xd5d9dd, .004); D('front', round([[-.01, .45], [.275, .45], [.355, .55], [.31, .66], [-.01, .68]], .05), 'dark', 0x070708, .007); for (let i = 0; i < 6; i++) S('front', [[0, .475 + i * .037], [.3, .475 + i * .037]], .012, 'chrome', 0xc9cdd2, .01);
        g.add('chrome', two(k => [cylZ(.105, .06, k * .5, .63, 1.43), cylZ(.055, .03, k * .28, .4, 1.55)])); g.add('glass', two(k => ball(.092, .092, .035, k * .5, .63, 1.455, 0xaab6bf))); g.add('lamp', two(k => [ball(.05, .05, .02, k * .5, .63, 1.478), ball(.042, .042, .012, k * .28, .4, 1.565), ball(.03, .03, .015, k * .5, .49, 1.46, 0xffa640)]));
        g.add('chrome', two(k => [ball(.27, .032, .03, k * .2, .335, 1.57), ball(.22, .032, .03, k * .46, .335, 1.5, 0xffffff, [0, k * .3, 0]), ball(.27, .032, .03, k * .2, .37, -1.55), ball(.22, .032, .03, k * .46, .37, -1.49, 0xffffff, [0, -k * .25, 0])]));
        D('rear', round([[.45, .52], [.57, .52], [.57, .76], [.47, .76]], .035), 'chrome', 0xc9cdd2, .004); D('rear', round([[.46, .53], [.56, .53], [.56, .64], [.465, .64]], .02), 'tail', 0xffffff, .008); D('rear', round([[.465, .65], [.56, .65], [.56, .75], [.475, .75]], .02), 'gloss', 0xb8650c, .008);
        S('rear', [[0, .46], [.36, .46], [.4, .52], [.4, .8], [0, .8]]); S('rear', [[0, .73], [.1, .73]], .02, 'chrome', 0xd5d9dd, .012); g.add('chrome', two(k => pipe(.03, .12, k * .1, .27, -1.5)));
        S('side', [[-.6, .235], [.6, .235]], .03, 'chrome', 0xb8bcc1, .007); mirrors(g, .66, .86, .36, .8);
      }, roofPaint: 0xf4f1e6,
    },
    ev: {
      z: [-2.2, 2.26], sweep: [.42, .22], rho: .08, belly: .06, flare: .025, tuck: .1, shoulder: .06, crown: .62, scoop: .05,
      half: [[-2.2, .86], [-1.8, .95], [-1.36, .985], [-.5, .93], [.4, .9], [1.4, .955], [1.85, .92], [2.26, .8]],
      hood: [[-2.2, .87], [-1.8, .93], [-1.2, .95], [-.4, .86], [.6, .8], [1, .77], [1.4, .74], [1.8, .65], [2.26, .46]],
      belt: [[-2.2, .72], [-1.7, .82], [-1.36, .83], [-.5, .73], [.6, .7], [1.4, .775], [1.8, .6], [2.26, .37]],
      bot: [[-2.2, .36], [-1.8, .19], [-1, .11], [1, .11], [1.8, .12], [2.26, .15]],
      wheels: { r: .355, w: .29, zf: 1.4, zr: -1.36 }, gap: .04, rim: { n: 10, w: [.028, .03], c: 0x4c5057, lip: 0x9da2a9 }, caliper: 0x1aa6d8,
      cabin: { roof: [[-1.95, .87], [-1.3, 1.03], [-.6, 1.145], [-.05, 1.18], [.35, 1.13], [.8, .97], [1.3, .7]], xb: [[-1.9, .42], [-1.2, .6], [-.3, .73], [.6, .74], [1.25, .66]], lean: .5, bow: .22, q: .48, wind: [.22, 1.22], back: [-1.75, -.72], side: [-.98, 1.02], pillars: [[-.46, .02, -.08]] },
      doors: [.86, -.5], hoodline: [1.3, 2.0], hoodw: .64, stripe: 0,
      more(b, g) {
        const { D, S } = b;
        D('front', round([[.46, .47], [.58, .6], [.84, .71], [.88, .69], [.86, .6], [.68, .48]], .02), 'gloss', DK, .003); S('front', [[.48, .485], [.6, .6], [.85, .7]], .013, 'lamp', 0xffffff, .006); S('front', [[.6, .515], [.72, .555], [.84, .625]], .02, 'lamp', 0xffffff, .006); S('front', [[0, .43], [.44, .435]], .008, 'lamp', 0xffffff, .005);
        D('front', round([[-.01, .185], [.46, .185], [.52, .27], [-.01, .29]], .02), 'dark', 0x060607, .003); D('front', round([[.58, .19], [.82, .21], [.84, .4], [.7, .37]], .03), 'dark', 0x060607, .003);
        D('rear', round([[-.01, .67], [.86, .67], [.9, .8], [-.01, .79]], .03), 'gloss', DK, .003); S('rear', [[0, .755], [.6, .755], [.86, .772]], .018, 'tail', 0xffffff, .006); S('rear', [[.6, .755], [.7, .7], [.86, .7]], .014, 'tail', 0xffffff, .006); D('rear', round([[-.01, .3], [.78, .3], [.82, .5], [-.01, .47]], .03), 'dark', 0x0a0a0b, .003);
        for (let i = 0; i < 5; i++) g.add('dark', two(k => box(.012, .13, .36, k * (.07 + i * .13), .26, -1.99 + i * i * .008, 0x141518)));
        D('side', round([[-.88, .3], [-.5, .42], [-.36, .66], [-.5, .74], [-.86, .7]], .06), 'dark', 0x060607, .003); D('side', round([[-.94, .13], [.98, .13], [.98, .2], [.3, .22], [-.94, .3]], .02), 'gloss', 0x0c0d0f, .003);
        g.add('dark', [wing(1.72, .42, .012, 0, .125, 2.06, 0, 0x0c0d0f)]); g.add('gloss', [wing(1.6, .3, .035, 0, 1.08, -2.06, -.14, DK)]); g.add('dark', two(k => box(.02, .2, .12, k * .5, .96, -2.02, DK, [.3, 0, 0])));
        D('top', [[.0, -1.7], [.34, -1.65], [.26, -1.98], [0, -2.0]], 'gloss', DK, .003); mirrors(g, .76, .82, .72, .85);
      },
    },
  };

  // ---------- 포뮬러 (휠이 밖으로 나온 형태라 따로 만든다) ----------
  const loft = (st, sq = 3, seg = 32, sub = 7) => {
    const cs = [1, 2, 3, 4, 5].map(k => curve(st.map(r => [r[0], r[k] ?? 0]))), rows = [], ring = (z, sc = 1) => { const [w, a, b, tp, tk] = cs.map(c => c(z)); return Array.from({ length: seg + 1 }, (_, k) => { const t = (k % seg) / seg * 2 * PI - PI / 2, c = Math.cos(t), s = Math.sin(t), y = Math.sign(s) * Math.abs(s) ** (2 / sq); return [w * sc * Math.sign(c) * Math.abs(c) ** (2 / sq) * (1 - tp * Math.max(0, (y + 1) / 2) - tk * Math.max(0, (1 - y) / 2)), (a + b) / 2 + (b - a) / 2 * y * sc, z]; }); };
    rows.push(ring(st[0][0], 0)); for (let i = 0; i < st.length - 1; i++) for (let j = 0; j < sub; j++) rows.push(ring(G.lerp(st[i][0], st[i + 1][0], j / sub))); const e = st[st.length - 1][0]; rows.push(ring(e), ring(e, 0)); return gridTris(rows);
  };
  const formula = bag => {
    const put = (n, st, sq, c = 0xffffff, dx = 0) => { const t = loft(st, sq); for (const k of dx ? [1, -1] : [1]) t.forEach(v => bag.tri(n, (k > 0 ? v : [v[0], v[2], v[1]]).map(p => [k * (p[0] + dx), p[1], p[2], k * p[3], p[4], p[5]]), c, false)); return t; };
    const main = put('paint', [[-2.25, .09, .32, .5], [-1.6, .17, .2, .66, .5], [-1, .27, .13, .86, .62], [-.5, .33, .1, .95, .66], [-.28, .35, .1, .78, .35], [.05, .36, .1, .66, .2], [.6, .33, .12, .63, .2], [1.2, .25, .2, .57, .15], [1.9, .17, .27, .46, .1], [2.4, .11, .25, .35], [2.52, .07, .25, .32]], 3.2);
    put('paint', [[-1.75, .06, .14, .24], [-1.2, .16, .11, .38, .1], [-.5, .3, .1, .53, .12], [.1, .32, .12, .59, .08], [.42, .31, .2, .6, .05], [.5, .29, .23, .58, .05]], 4.5, 0xffffff, .5);
    put('dark', [[.44, .26, .27, .55], [.515, .255, .28, .54]], 4.5, 0x050506, .5); put('dark', [[-.52, .1, .82, .97], [-.27, .1, .83, .965]], 3, 0x050506); bag.add('paint', [ball(.13, .115, .3, 0, .89, -.52)]); bag.add('dark', [cylZ(.09, .03, 0, .9, -.235, 0x050506)]);
    decal(bag, main, 'top', [[0, -.24], [.2, -.24], [.23, .1], [.17, .52], [0, .56]], 'dark', 0x070708, .004); decal(bag, main, 'top', [[.0, .62], [.06, .62], [.045, 2.5], [0, 2.5]], 'stripe', 0xffffff, .003);
    bag.add('stripe', [ball(.135, .15, .16, 0, .78, -.02)]); bag.add('glass', [ball(.126, .05, .13, 0, .785, .035, 0x11161c)]); bag.add('dark', [box(.24, .03, .04, 0, .67, .36, 0x18191c)]);
    // 헤일로
    const halo = new THREE.CatmullRomCurve3([[.3, .74, -.42], [.31, .86, -.12], [.24, .92, .22], [0, .93, .42], [-.24, .92, .22], [-.31, .86, -.12], [-.3, .74, -.42]].map(p => new THREE.Vector3(...p))); bag.add('dark', [{ g: new THREE.TubeGeometry(halo, 40, .027, 10), c: DK }, rod([0, .93, .42], [0, .6, .62], .02)]);
    bag.add('dark', [box(1.36, .025, 2.7, 0, .075, -.35, 0x0b0c0e), box(.5, .025, .7, 0, .08, 1.2, 0x0b0c0e), ...two(k => [box(.02, .22, .5, k * .68, .2, .72, DK), box(.02, .3, .34, k * .5, .26, .95, DK, [0, k * .15, 0])]), ...[-.36, -.18, 0, .18, .36].map(x => box(.012, .2, .5, x, .2, -2.0, DK))]);
    // 앞뒤 날개
    bag.add('paint', [wing(1.9, .22, .022, 0, .13, 2.62, .04), wing(1.8, .13, .016, 0, .235, 2.36, -.42)]); bag.add('stripe', [wing(1.84, .15, .018, 0, .18, 2.47, -.24), ...two(k => box(.016, .2, .5, k * .95, .2, 2.5))]); bag.add('dark', two(k => box(.02, .1, .12, k * .07, .21, 2.5, DK)));
    bag.add('paint', [wing(1.0, .3, .03, 0, .88, -2.28, -.16)]); bag.add('stripe', [wing(1.0, .17, .02, 0, 1.0, -2.46, -.6)]); bag.add('dark', [wing(1.0, .16, .02, 0, .5, -2.3, -.1, DK), box(.02, .55, .14, 0, .66, -2.26, DK)]); bag.add('paint', two(k => box(.016, .66, .5, k * .505, .76, -2.32)));
    bag.add('tail', [box(.09, .13, .03, 0, .42, -2.3)]); bag.add('lamp', two(k => box(.012, .04, .03, k * .95, .32, 2.25, 0xffffff)));
    for (const k of [1, -1]) { // 더블 위시본
      const A = (z, xi, yi, h) => [rod([k * xi, yi, z + .2], [k * .72, h, z], .012), rod([k * xi, yi, z - .25], [k * .72, h, z], .012)]; bag.add('dark', [...A(1.72, .15, .42, .46), ...A(1.72, .15, .28, .22), rod([k * .14, .45, 1.6], [k * .7, .25, 1.72], .011), ...A(-1.5, .16, .42, .46), ...A(-1.5, .16, .22, .22), rod([k * .1, .35, -1.5], [k * .7, .35, -1.5], .024)]);
      bag.add('paint', [ball(.075, .04, .05, k * .5, .76, .42)]); bag.add('dark', [rod([k * .32, .64, .4], [k * .48, .75, .42], .008)]);
    }
    return { wheels: { r: .345, w: .34, x: .84, zf: 1.72, zr: -1.5, open: 1 }, rim: { n: 9, w: [.03, .035], c: 0x33363b, lip: 0x8c9198, slick: 1, band: 0xf2c200, rim: .7 }, caliper: 0x222428 };
  };

  const cache = {}, shape = id => cache[id] || (cache[id] = (() => {
    const bag = new Bag(); let s = CARS[id], W, x = {};
    if (id === 'f1') { s = formula(bag); W = s.wheels; x = { [W.zf]: W.x, [W.zr]: W.x }; }
    else { const b = shell(s, bag); common(s, b, bag); s.more(b, bag); W = s.wheels; for (const z of [W.zf, W.zr]) x[z] = b.half(z) + (s.flare ?? .02) * .55 - W.w / 2 - .012; W.x = x[W.zr];
      if (s.roofPaint) for (const t of b.cab) if ((t[0][1] + t[1][1] + t[2][1]) / 3 > 1.335) bag.tri('gloss', t.map(v => [v[0] + v[3] * .0015, v[1] + v[4] * .0015, v[2] + v[5] * .0015, ...v.slice(3)]), s.roofPaint); }
    const [ty, me] = wheelGeo(W.r, W.w, s.rim), flip = g => g.clone().rotateY(PI);
    const cal = G.merge([{ g: new THREE.CylinderGeometry(W.r * .62, W.r * .62, .07, 14, 1, false, -.5, 1).rotateZ(PI / 2), c: s.caliper }]);
    return { s, W, x, geos: bag.geos(), tyre: [ty, flip(ty)], metal: [me, flip(me)], cal, plate: id === 'f1' ? null : s.z };
  })());
  G.carShape = shape;

  const shadowTex = () => G._sh = G._sh || G.canvas(64, 128, (x, w, h) => { x.filter = 'blur(7px)'; x.fillStyle = '#000'; x.fillRect(13, 14, w - 26, h - 28); });

  G.carShadow = keep => { const sm = keep(new THREE.MeshBasicMaterial({ map: shadowTex(), transparent: true, opacity: .55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 })), sh = new THREE.Mesh(G._sg = G._sg || new THREE.PlaneGeometry(2.6, 5.6), sm); sh.rotation.x = -PI / 2; sh.position.y = .04; return sh; };

  G.makeCar = (id, color, { env = null, ghost = false } = {}) => {
    const S = shape(id), W = S.W, g = new THREE.Group(), body = new THREE.Group(), mats = []; g.add(body);
    const keep = m => (mats.push(m), m), std = o => keep(new THREE.MeshStandardMaterial({ vertexColors: true, envMap: env, ...o })), phy = o => keep(new THREE.MeshPhysicalMaterial({ vertexColors: true, envMap: env, clearcoat: 1, clearcoatRoughness: .03, ...o }));
    const c = new THREE.Color(color), light = c.r * .3 + c.g * .6 + c.b * .1 > .6, off = k => ({ polygonOffset: true, polygonOffsetFactor: -k, polygonOffsetUnits: -k });
    let tail = null, M;
    if (ghost) { const m = keep(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .2, depthWrite: false })); M = new Proxy({}, { get: () => m }); }
    else {
      const neutral = Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b) < .12;
      M = { paint: phy({ color: G.col(color).multiplyScalar(neutral ? .8 : .62), metalness: neutral ? .15 : .3, roughness: .36, envMapIntensity: .75 }), stripe: phy({ color: G.col(light ? 0x1b1d21 : 0xf3f3ef), roughness: .4, envMapIntensity: .7, ...off(1) }), gloss: phy({ roughness: .3, envMapIntensity: .7, ...off(1) }), glass: phy({ roughness: .04, metalness: .1, envMapIntensity: 1.25, ...off(2) }), dark: std({ roughness: .72, metalness: .1, envMapIntensity: .4, ...off(1) }), chrome: std({ roughness: .16, metalness: .95, envMapIntensity: 1.3, ...off(1) }), lamp: std({ emissive: 0xfff4dc, emissiveIntensity: 1.1, roughness: .2, ...off(3) }), tail: std({ color: 0xa00c12, emissive: 0xff1712, emissiveIntensity: .35, roughness: .15, ...off(3) }) };
      tail = M.tail;
    }
    for (const [k, geo] of Object.entries(S.geos)) { const m = new THREE.Mesh(geo, M[k]); m.castShadow = !ghost && (k === 'paint' || k === 'dark'); body.add(m); }
    const tm = ghost ? M.x : std({ roughness: .85, envMapIntensity: .3 }), mm = ghost ? M.x : std({ roughness: .3, metalness: .75, envMapIntensity: 1.2 }), cm = ghost ? M.x : std({ roughness: .4 }), wheels = [];
    for (const [z, front] of [[W.zf, 1], [W.zr, 0]]) for (const k of [0, 1]) {
      const st = new THREE.Group(), m = new THREE.Group(), t = new THREE.Mesh(S.tyre[k], tm); t.castShadow = !ghost; m.add(t, new THREE.Mesh(S.metal[k], mm)); const ca = new THREE.Mesh(S.cal, cm); ca.position.x = (k ? 1 : -1) * .012; st.add(m, ca); st.position.set((k ? -1 : 1) * S.x[z], W.r, z); g.add(st); wheels.push({ st, m, front, r: W.r });
    }
    if (!ghost) {
      if (S.plate) { const pm = keep(new THREE.MeshStandardMaterial({ map: plateTex(), roughness: .5, side: THREE.DoubleSide })), pg = G._pg = G._pg || new THREE.PlaneGeometry(.5, .11), y = { gt: [.5, .58], rally: [.635, .62], muscle: [.38, .57], mini: [.39, .55], ev: [.34, .59] }[id]; for (const f of [0, 1]) { const p = new THREE.Mesh(pg, pm); p.position.set(0, y[f], f ? S.plate[0] - .012 : S.plate[1] + .014); if (id === 'mini') { p.scale.setScalar(.72); p.position.z += f ? 0 : .05; } if (id === 'muscle' && !f) p.position.z += .03; p.rotation.y = f ? PI : 0; body.add(p); } }
      g.add(G.carShadow(keep));
    }
    g.userData = { body, wheels, tail, W, dispose: () => mats.forEach(m => m.dispose()) }; // 지오메트리는 차종별로 공유하므로 재질만 해제
    return g;
  };
}
