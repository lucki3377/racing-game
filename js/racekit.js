// 레이싱카: 기본 모델(base)에 윙·스플리터·펜더를 붙이고, 데칼을 차체에 투영한다.
{
  const PI = Math.PI, bx = new THREE.BoxGeometry(1, 1, 1), DARK = 0x15171a, METAL = 0x8d9299;
  const cache = {}, tex = {};

  // ---------- 부품 ----------
  G.kitParts = (id, D, k) => {
    if (cache[id]) return cache[id];
    const m2 = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), solid = [D.paint, D.misc].map(d => new THREE.Mesh(d.g, m2)), paintOnly = [solid[0]], rc = new THREE.Raycaster();
    const ray = (o, d, set = solid) => { rc.set(new THREE.Vector3(...o), new THREE.Vector3(...d)); const h = rc.intersectObjects(set); return h[0] && h[0].point; };
    const sideX = (z, y) => { const p = ray([3, y, z], [-1, 0, 0]); return p ? p.x : .9; }, topY = (x, z) => { const p = ray([x, 4, z], [0, -1, 0], paintOnly) || ray([x, 4, z], [0, -1, 0]); return p ? p.y : .8; };
    const endZ = (x, s) => Math.max(...[.2, .28, .36, .46].map(y => { const p = ray([x, y, s * 5], [0, 0, -s]); return p ? s * p.z : -9; }));
    const F = D.wheel_F.t, R = D.wheel_R.t, dark = [], paint = [];
    const under = (x, z) => { const p = ray([x, -1, z], [0, 1, 0]); return p ? Math.min(p.y, .4) : .2; };
    const plate = (s, y, out, deep, dam) => { // 앞(s=1)·뒤(s=-1) 범퍼 윤곽을 따라가는 바닥판
      const w = sideX(s > 0 ? F[2] : R[2], .5) - .05, mid = endZ(0, s), pts = []; for (let i = -10; i <= 10; i++) pts.push([w * i / 10, Math.max(endZ(w * i / 10 * .97, s), mid - deep + .1) + out]);
      const sh = new THREE.Shape(); sh.moveTo(-w, s * (mid - deep)); pts.forEach(p => sh.lineTo(p[0], s * p[1])); sh.lineTo(w, s * (mid - deep));
      dark.push({ g: new THREE.ExtrudeGeometry(sh, { depth: .022, bevelEnabled: false }).rotateX(PI / 2), c: DARK, p: [0, y, 0] });
      if (dam) { const sh2 = new THREE.Shape(); sh2.moveTo(-w * .96, s * (mid - deep)); pts.forEach(p => sh2.lineTo(p[0] * .96, s * (p[1] - out - .05))); sh2.lineTo(w * .96, s * (mid - deep)); const top = Math.max(y + .03, dam + .05); dark.push({ g: new THREE.ExtrudeGeometry(sh2, { depth: top - y, bevelEnabled: false }).rotateX(PI / 2), c: 0x1d2024, p: [0, top, 0] }); }
      return { w, mid };
    };
    const fb = under(0, endZ(0, 1) - .12), f = plate(1, Math.max(.1, fb - .1), k.split, .42, fb), fy = Math.max(.1, fb - .1);
    for (const s of [-1, 1]) dark.push({ g: bx, c: DARK, p: [s * (f.w - .01), fy + .05, f.mid - .3], s: [.018, .11, .3] });
    const rb = under(0, -(endZ(0, -1) - .12)), ry = Math.max(.12, rb - .08), r = plate(-1, ry, -.02, .5, rb); for (let i = -2; i <= 2; i++) dark.push({ g: bx, c: DARK, p: [i * .2, (ry + rb) / 2, -(r.mid - .08)], s: [.016, rb - ry + .03, .22] });
    for (const s of [-1, 1]) {
      const a = R[2] + R[1] + .16, b = F[2] - F[1] - .16, mz = (a + b) / 2, sill = [.1, .13, .16, .19, .22, .25, .28].find(y => sideX(mz, y) > sideX(mz, .4) - .14 && ray([3, y, mz], [-1, 0, 0])) || .2, x = sideX(mz, sill + .04);
      dark.push({ g: bx, c: DARK, p: [s * (x - .06), sill - .005, mz], s: [.24, .05, b - a] }, { g: bx, c: k.trim, p: [s * (x + .062), sill + .01, mz], s: [.014, .055, b - a] });
      for (const [wh, v] of [[F, k.flare], [R, k.flare * 1.25]]) { // 덧댄 펜더
        if (!v) continue; const r0 = wh[1] + .045, r1 = r0 + .085, x0 = sideX(wh[2], wh[1] + r0 + .05), sh = new THREE.Shape();
        sh.absarc(0, 0, r1, -.12, PI + .12, false); sh.absarc(0, 0, r0, PI + .12, -.12, true);
        paint.push({ g: new THREE.ExtrudeGeometry(sh, { depth: .07 + v, bevelEnabled: true, bevelSize: .018, bevelThickness: .02, bevelSegments: 3, curveSegments: 28 }), p: [s * (x0 - .09), wh[1], wh[2]], r: [0, s * PI / 2, 0] });
        for (let i = 0; i < 7; i++) { const t = .25 + i * (PI - .5) / 6; dark.push({ g: new THREE.CylinderGeometry(.009, .009, .012, 6), c: METAL, p: [s * (x0 + v), wh[1] + Math.sin(t) * (r0 + .045), wh[2] + Math.cos(t) * (r0 + .045)], r: [0, 0, PI / 2] }); }
      }
      if (k.canard) for (const y of [.36, .47]) { const z = f.mid - .3, xx = sideX(z, y); dark.push({ g: bx, c: DARK, p: [s * (xx + .03), y, z], s: [.13, .012, .24], r: [-.28, 0, 0] }); }
      if (k.pipe) dark.push({ g: new THREE.CylinderGeometry(.045, .045, 1.1, 12), c: METAL, p: [s * (x + .045), sill + .085, R[2] + R[1] + .75], r: [PI / 2, 0, 0] });
    }
    const foil = (w, c) => { const sh = new THREE.Shape([[0, 0], [.25, .06], [.6, .09], [1, .24], [1, .215], [.6, .015], [.25, -.08], [.06, -.06]].map(p => new THREE.Vector2(p[0] * c, p[1] * c))); return new THREE.ExtrudeGeometry(sh, { depth: w, bevelEnabled: false }).translate(0, 0, -w / 2).rotateY(PI / 2); };
    const W = k.wing;
    if (W) { // W: 폭, 받침 위치 z, 받침 위 높이, 익현
      const z = -bbz(D) + W.z, base = topY(W.w * .28, z), y = base + W.h, zt = z + W.c * .45 - W.back; (W.paint ? paint : dark).push({ g: foil(W.w, W.c), c: W.paint ? 0xffffff : DARK, p: [0, y, zt] });
      if (W.two) dark.push({ g: foil(W.w, W.c * .42), c: k.trim, p: [0, y + W.c * .27, zt - W.c * .93] });
      for (const s of [-1, 1]) {
        dark.push({ g: bx, c: k.trim, p: [s * W.w / 2, y + .02, zt - W.c * .6], s: [.014, .17, W.c * 1.25] });
        const p0 = [base - .04, z], p1 = [y + .01, zt - W.c * .4], dy = p1[0] - p0[0], dz = p1[1] - p0[1]; dark.push({ g: bx, c: 0x2a2d31, p: [s * W.w * .28, (p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2], s: [.022, Math.hypot(dy, dz) + .03, .13], r: [Math.atan2(dz, dy), 0, 0] });
      }
    }
    if (k.lip) { const z = -bbz(D) + k.lip.z; for (let i = 0; i < 12; i++) { const x = (i - 5.5) / 6 * k.lip.w / 2; paint.push({ g: bx, p: [x, topY(x, z) + k.lip.h / 2 - .02, z], s: [k.lip.w / 12 + .002, k.lip.h, .025], r: [-.5, 0, 0] }); } }
    if (k.scoop) { const y = topY(0, k.scoop); dark.push({ g: bx, c: DARK, p: [0, y + .045, k.scoop], s: [.34, .09, .3], r: [.14, 0, 0] }); }
    dark.push({ g: new THREE.TorusGeometry(.05, .012, 8, 18), c: 0xe02020, p: [.5, .3, endZ(.5, 1) + .03], r: [0, PI / 2, 0] });
    dark.push({ g: new THREE.CylinderGeometry(.004, .007, .34, 5), c: DARK, p: [.2, topY(.2, k.ant) + .15, k.ant], r: [-.25, 0, 0] });
    const ring = ['F', 'R'].map(a => { const g = D['wheel_' + a].g; g.boundingBox || g.computeBoundingBox(); const q = D['wheel_' + a].t[1]; return G.merge([{ g: new THREE.TorusGeometry(q * .855, .009, 6, 44), c: k.tyre, p: [g.boundingBox.max.x * .97, 0, 0], r: [0, PI / 2, 0] }]); });
    return cache[id] = { dark: G.merge(dark), paint: paint.length ? G.merge(paint) : null, ring };
  };
  const bbz = D => { D.paint.g.boundingBox || D.paint.g.computeBoundingBox(); return -D.paint.g.boundingBox.min.z; };

  // ---------- 데칼: 왼쪽 / 오른쪽 / 위에서 본 그림을 한 장에 ----------
  const L = 5.5, ROW = 1.52, TOP = 2.3, TOT = ROW * 2 + TOP;
  G.livery = (id, k, light, hi) => {
    const key = id + light + !!hi; if (tex[key]) return tex[key];
    const N = hi ? 2048 : 1024, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d'), S = N / L, V = N / TOT, col = k.cols[light ? 1 : 0];
    const css = h => '#' + h.toString(16).padStart(6, '0');
    const view = v => { // v: 1 왼쪽, -1 오른쪽, 0 위. 좌표는 미터(z 앞쪽 +, 옆면은 y, 윗면은 x)
      const px = z => v === 1 ? L / 2 - z : z + L / 2, py = q => v ? (v === 1 ? 0 : ROW) + ROW - q : ROW * 2 + q + TOP / 2, P = (z, q) => [px(z) * S, py(q) * V];
      const poly = (pts, color) => { x.beginPath(); pts.forEach(p => x.lineTo(...P(...p))); x.closePath(); x.fillStyle = css(color); x.fill(); };
      const text = (t, z, q, h, color, font = 'italic 900', rot = 0) => { x.save(); x.translate(...P(z, q)); v ? x.scale(S, V) : x.transform(0, -V, -S, 0, 0, 0); if (rot) x.rotate(rot); x.scale(h / 100, h / 100); x.font = `${font} 100px "Barlow Condensed","Black Han Sans","Malgun Gothic",sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = css(color); x.fillText(t, 0, 4); x.restore(); };
      const disc = (z, q, r, color) => { x.beginPath(); x.ellipse(...P(z, q), r * S, r * V, 0, 0, 7); x.fillStyle = css(color); x.fill(); };
      return { v, poly, text, disc, col, a: col[0], b: col[1], n: k.no };
    };
    for (const v of [1, -1, 0]) { x.save(); x.beginPath(); x.rect(0, (v === 1 ? 0 : v ? ROW : ROW * 2) * V, N, (v ? ROW : TOP) * V); x.clip(); k.draw(view(v)); x.restore(); }
    const t = new THREE.CanvasTexture(c); t.flipY = false; t.premultiplyAlpha = true; t.anisotropy = 8; return tex[key] = t;
  };
  G.liveryShader = (mat, t) => {
    mat.onBeforeCompile = s => {
      s.uniforms.liv = { value: t };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 lP,lN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nlP=position;lN=normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 lP,lN;uniform sampler2D liv;').replace('#include <color_fragment>', `#include <color_fragment>
        { vec3 an=abs(normalize(lN));float z=lP.z/${L.toFixed(2)},q;vec2 u;
          if(an.x>max(an.y,an.z*.8)){q=${ROW.toFixed(2)}-clamp(lP.y,.02,${(ROW - .02).toFixed(2)});u=lP.x>0.?vec2(.5-z,q):vec2(.5+z,q+${ROW.toFixed(2)});}
          else u=vec2(.5+z,${(ROW * 2 + TOP / 2).toFixed(2)}+clamp(lP.x,-1.1,1.1));
          vec4 k=texture2D(liv,vec2(u.x,u.y/${TOT.toFixed(2)}));
          if(k.a>.01)diffuseColor.rgb=mix(diffuseColor.rgb,pow(k.rgb/k.a,vec3(2.2))*.85*vColor,k.a); }`);
    };
    mat.customProgramCacheKey = () => 'livery';
  };

  // ---------- 차종별 구성 ----------
  const plate = (d, z, y, s) => { d.poly([[z - s, y - s * .72], [z + s, y - s * .72], [z + s, y + s * .72], [z - s, y + s * .72]], 0xffffff); d.text(d.n, z, y, s * 1.35, 0x111316); };
  const W = 0xffffff, K = 0x14161a;
  G.KITS = {
    gt3: { no: '27', trim: 0xe8e8e4, tyre: 0xffd21e, split: .1, flare: .045, canard: 1, ant: -.35, wing: { w: 1.72, z: .42, h: .3, c: .34, back: .22, two: 1 }, cols: [[W, K], [0xd81e2c, K]],
      draw(d) { if (d.v) { d.poly([[2.6, .2], [2.6, .42], [.1, .56], [-2.6, 1.1], [-2.6, .62], [.1, .3]], d.a); d.poly([[2.6, .12], [2.6, .19], [.1, .27], [-2.6, .56], [-2.6, .42], [.1, .18]], d.b); plate(d, .1, .56, .25); }
        else { for (const s of [-1, 1]) { d.poly([[2.6, s * .12], [2.6, s * .42], [-2.6, s * .62], [-2.6, s * .2]], d.a); d.poly([[2.6, s * .46], [2.6, s * .52], [-2.6, s * .74], [-2.6, s * .66]], d.b); } d.text(d.n, 1.45, 0, .4, d.a); } } },
    ecup: { no: '88', trim: 0x19d3e6, tyre: 0x19d3e6, split: .08, flare: .03, canard: 1, ant: -.5, wing: { w: 1.6, z: .36, h: .24, c: .3, back: .1 }, cols: [[0x19d3e6, W], [0x1739c9, 0x12b5d8]],
      draw(d) { if (d.v) { for (let i = 0; i < 9; i++) d.poly([[-.55 - i * .24, .05], [-.42 - i * .24, .05], [.05 - i * .24, 1.4], [-.12 - i * .24, 1.4]], i & 1 ? d.b : d.a); d.poly([[2.6, .22], [2.6, .3], [-.4, .34], [-.4, .26]], d.a); plate(d, .35, .62, .24); }
        else { d.poly([[2.6, -.5], [.9, 0], [2.6, .5], [2.6, .38], [1.3, 0], [2.6, -.38]], d.a); for (let i = 0; i < 6; i++) d.poly([[-.7 - i * .3, -1.2], [-.84 - i * .3, -1.2], [-.54 - i * .3, 0], [-.84 - i * .3, 1.2], [-.7 - i * .3, 1.2], [-.38 - i * .3, 0]], i & 1 ? d.b : d.a); d.text(d.n, -.25, 0, .5, d.a); } } },
    stock: { no: '43', trim: 0xd8281e, tyre: 0xffffff, split: .05, flare: .03, pipe: 1, ant: -.7, lip: { w: 1.5, z: .1, h: .2 }, cols: [[0xffd21e, W], [0xd8281e, 0x1f49b8]],
      draw(d) { if (d.v) { d.poly([[2.6, .1], [2.6, .5], [1.0, .5], [.5, .1]], d.a); d.poly([[-2.6, .1], [-2.6, 1], [-1.6, 1], [-1.1, .1]], d.a); d.poly([[-1.02, .1], [-1.52, 1], [-1.44, 1], [-.94, .1]], d.b); d.text(d.n, -.05, .58, .66, d.b, 'italic 900'); for (const [i, t] of ['번개유', '황소타이어'].entries()) d.text(t, .74, .78 - i * .11, .085, light(d) ? K : W, '400'); }
        else { d.poly([[2.6, -1.2], [2.6, 1.2], [1.95, 1.2], [2.2, 0], [1.95, -1.2]], d.a); d.text(d.n, -.45, 0, .95, d.b); d.text('풀스로틀', 1.35, 0, .24, d.b, '400'); } } },
    touring: { no: '5', trim: 0xe03a1e, tyre: 0xff3b2e, split: .08, flare: .05, canard: 1, scoop: .2, ant: -.6, wing: { w: 1.34, z: .42, h: .2, c: .28, back: .18, paint: 1 }, cols: [[W, 0xe03a1e], [0xe03a1e, K]],
      draw(d) { if (d.v) { d.poly([[2.2, .1], [2.2, .36], [-2.2, .36], [-2.2, .1]], d.a); d.poly([[2.2, .39], [2.2, .44], [-2.2, .44], [-2.2, .39]], d.b); d.poly([[-.9, .44], [-1.3, 1.5], [-1.75, 1.5], [-1.35, .44]], d.a); d.poly([[-1.43, .44], [-1.83, 1.5], [-1.95, 1.5], [-1.55, .44]], d.b); d.disc(.2, .66, .27, W); d.disc(.2, .66, .245, K); d.disc(.2, .66, .23, W); d.text(d.n, .2, .66, .38, K); }
        else { for (let i = 0; i < 14; i++) for (let j = 0; j < 8; j++) if (i + j & 1) d.poly([[.55 - i * .15, -.6 + j * .15], [.4 - i * .15, -.6 + j * .15], [.4 - i * .15, -.45 + j * .15], [.55 - i * .15, -.45 + j * .15]], d.a); d.poly([[2.2, .2], [2.2, .55], [.9, .55], [.9, .2]], d.a); d.poly([[2.2, .6], [2.2, .66], [.9, .66], [.9, .6]], d.b); } } },
    classic: { no: '61', trim: 0xd9b45a, tyre: 0xf0ede4, split: .03, flare: .035, pipe: 1, ant: -.8, lip: { w: 1.3, z: .08, h: .15 }, cols: [[0xf4efdf, 0xd9b45a], [0x16315f, 0xb3261e]],
      draw(d) { if (d.v) { d.poly([[2.5, .22], [2.5, .3], [-2.5, .3], [-2.5, .22]], d.a); d.disc(-.1, .56, .29, 0xf4efdf); d.text(d.n, -.1, .56, .38, K, '900'); }
        else { for (const s of [-1, 1]) d.poly([[2.5, s * .07], [2.5, s * .3], [-2.5, s * .3], [-2.5, s * .07]], d.a); d.disc(1.55, .0, .3, 0xf4efdf); d.text(d.n, 1.55, 0, .38, K, '900'); } } },
    drift: { no: '86', trim: 0xff2f7e, tyre: 0xff2f7e, split: .11, flare: .085, canard: 1, ant: -.7, wing: { w: 1.66, z: .22, h: .34, c: .32, back: .16, two: 1 }, cols: [[0xff2f7e, 0x20d9d2], [0x5b1fd0, 0xff2f7e]],
      draw(d) { const zig = (o, w, c) => { const p = [], q = [], y = [.2, .75, .35, .95, .45, 1.25]; y.forEach((v, i) => { const z = 1.7 - i * .85 - (i & 1 ? .25 : 0); p.push([z, v + o]); q.unshift([z - .05, v + o - w]); }); d.poly(p.concat(q), c); };
        if (d.v) { zig(.06, .34, d.a); zig(-.24, .1, d.b); d.text('드리프트', -.1, .36, .2, W, '400'); d.text(d.n, .55, .68, .34, W); }
        else { d.poly([[2.5, -.7], [2.5, .1], [.8, .75], [1.5, .1], [.6, -.1]], d.a); d.poly([[2.5, .2], [2.5, .34], [.9, .95], [.8, .85]], d.b); d.poly([[-.2, .8], [-1.1, -.8], [-2.6, -.8], [-2.6, .8]], d.a); d.text(d.n, -.35, -.1, .5, W); } } },
  };
  const light = d => d.a === 0xd8281e;
}
