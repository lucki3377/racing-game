// GLB 차량 모델 불러오기. models/<차>-0.js 는 고해상도(내 차), -1.js 는 경량판(상대 차).
// GLB를 gzip+base64로 .js에 담아 두어 파일을 더블클릭해 열어도(file://) 읽을 수 있다.
{
  const ready = {}, wait = {}, base = id => (G.CARS.find(c => c.id === id) || {}).base || id, real = name => base(name.slice(0, -2)) + name.slice(-2); // 레이싱카는 base 모델을 쓴다
  const parse = async buf => { // 압축·텍스처가 없는 단순 GLB 전용 판독기
    const d = new DataView(buf), jl = d.getUint32(12, true), js = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl))), bin = 28 + jl, out = {};
    const TY = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }, N = { SCALAR: 1, VEC2: 2, VEC3: 3 };
    const read = i => { const a = js.accessors[i], v = js.bufferViews[a.bufferView], T = TY[a.componentType], n = N[a.type], st = v.byteStride ? v.byteStride / T.BYTES_PER_ELEMENT : n; return { arr: new T(buf, bin + v.byteOffset, v.byteLength / T.BYTES_PER_ELEMENT), n, st, count: a.count }; };
    for (const nd of js.nodes) {
      const pr = js.meshes[nd.mesh].primitives[0], g = new THREE.BufferGeometry(), s = nd.scale[0];
      const attr = (sem, name, f) => { const r = read(pr.attributes[sem]), o = new Float32Array(r.count * r.n); for (let i = 0; i < r.count; i++) for (let k = 0; k < r.n; k++) o[i * r.n + k] = f(r.arr[i * r.st + k]); g.setAttribute(name, new THREE.BufferAttribute(o, r.n)); };
      attr('POSITION', 'position', v => v / 32767 * s); attr('NORMAL', 'normal', v => v / 127); attr('_COL', 'color', v => (v / 255) ** 2); attr('_RM', 'rm', v => v / 255); if ('TEXCOORD_0' in pr.attributes) attr('TEXCOORD_0', 'uv', v => v);
      g.setIndex(new THREE.BufferAttribute(read(pr.indices).arr, 1)); out[nd.name] = { g, t: nd.translation };
    }
    for (const im of js.images || []) { // 본체 텍스처가 있는 차
      const v = js.bufferViews[im.bufferView], url = URL.createObjectURL(new Blob([new Uint8Array(buf, bin + v.byteOffset, v.byteLength)], { type: im.mimeType })), e = new Image(); e.src = url; await e.decode(); URL.revokeObjectURL(url);
      const t = new THREE.Texture(e); t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; if (im.name === 'color') t.encoding = THREE.sRGBEncoding; t.needsUpdate = true; (out.tex = out.tex || {})[im.name] = t;
    }
    return out;
  };
  G.modelData = async (name, b64) => {
    try { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); ready[name] = await parse(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); }
    catch (e) { console.warn('차량 모델을 읽지 못해 기본 모델을 씁니다:', name, e); }
    wait[name] && wait[name].done();
  };
  G.loadModel = name => {
    name = real(name);
    if (wait[name]) return wait[name].p; let done; const p = new Promise(r => done = r); wait[name] = { p, done };
    const s = document.createElement('script'); s.src = `models/${name}.js`; s.onerror = () => { console.warn('차량 모델 파일이 없습니다:', name); done(); }; document.head.append(s); return p;
  };
  G.hasModel = name => !!ready[real(name)];
  G.model = (id, hi) => (id = base(id), 0) || ready[id + (hi ? '-0' : '-1')] || ready[id + (hi ? '-1' : '-0')];

  const accent = { rally: [0xf2f3f1, 0x123f9c], muscle: [0xe9e7de, 0x17191d], f1: [0xeef0f0, 0x1b1e24] }; // 어두운 도장용, 밝은 도장용 무늬색
  const base0 = env => ({ vertexColors: true, envMap: env, side: THREE.DoubleSide });
  const simple = G.makeCar; // 코드로 만든 예비 모델
  G.makeCar = (id, color, opt = {}) => {
    const D = G.model(id, opt.hi); const kit = G.KITS[id]; if (!D) id = base(id); if (!D) return simple(/^(gt|f1|rally|muscle|mini|ev)$/.test(id) ? id : { coupe: 'muscle', police: 'muscle', sedan: 'muscle', buggy: 'rally' }[id] || 'mini', color, opt);
    const { env = null, ghost = false } = opt, g = new THREE.Group(), body = new THREE.Group(), mats = [], keep = m => (mats.push(m), m); let pre = null; g.add(body);
    const c = new THREE.Color(color), light = c.r * .3 + c.g * .6 + c.b * .1 > .6; let M;
    if (ghost) { const m = keep(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .3 })); pre = keep(new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true })); M = new Proxy({}, { get: () => m }); }
    else {
      const base = { vertexColors: true, envMap: env, side: THREE.DoubleSide }, coat = o => keep(new THREE.MeshPhysicalMaterial({ ...base, metalness: .25, roughness: .34, clearcoat: 1, clearcoatRoughness: .03, envMapIntensity: .8, ...o }));
      const misc = keep(new THREE.MeshStandardMaterial({ ...base, envMapIntensity: .9 })); // 거칠기·금속성을 정점마다 다르게
      const vary = s => {
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 rm;varying vec2 vRM;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRM=rm;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vRM;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vRM.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vRM.y;');
      };
      misc.onBeforeCompile = vary; let skin = null;
      if (D.tex) { skin = keep(new THREE.MeshStandardMaterial({ ...base, color: G.col(color), map: D.tex.color, normalMap: D.tex.normal || null, envMapIntensity: .8 })); skin.onBeforeCompile = vary; }
      const ac = accent[id] || accent.rally;
      M = { skin, paint: coat({ color: G.col(color).multiplyScalar(light ? .85 : .7) }), accent: coat({ color: G.col(ac[light ? 1 : 0]).multiplyScalar(.9), metalness: 0 }), misc, glass: keep(new THREE.MeshPhysicalMaterial({ color: 0x07090b, envMap: env, transparent: true, opacity: .6, roughness: .03, metalness: 0, clearcoat: 1, clearcoatRoughness: 0, envMapIntensity: 1.5, depthWrite: false })), lamp: keep(new THREE.MeshStandardMaterial({ ...base, emissive: 0xfff4dc, emissiveIntensity: .9, roughness: .2 })), tail: keep(new THREE.MeshStandardMaterial({ ...base, emissive: 0xff1712, emissiveIntensity: .3, roughness: .12 })) };
    }
    const mesh = (n, to, m, sh) => put(D[n].g, to, m, sh), put = (geo, to, m, sh) => { const e = new THREE.Mesh(geo, m); e.castShadow = !ghost && !!sh; to.add(e); if (ghost) { const p = new THREE.Mesh(geo, pre); p.renderOrder = 1; e.renderOrder = 2; to.add(p); } return e; };
    for (const n of ['misc', 'skin', 'paint', 'accent', 'lamp', 'tail', 'glass']) if (D[n]) mesh(n, body, M[n], n === 'paint' || n === 'misc' || n === 'skin');
    if (kit && !ghost) { G.liveryShader(M.paint, G.livery(id, kit, light, opt.hi)); M.accent = M.paint; M.dark = keep(new THREE.MeshStandardMaterial({ ...base0(env), roughness: .32, metalness: .2 })); }
    const parts = kit && G.kitParts(id, D, kit); if (parts) { if (!ghost) for (const n of ['paint', 'accent']) body.children.forEach(e => { if (D[n] && e.geometry === D[n].g) e.material = M.paint; }); put(parts.dark, body, M.dark, 1); if (parts.paint) put(parts.paint, body, M.paint, 1); }
    const wheels = [], F = D.wheel_F.t, Rr = D.wheel_R.t;
    for (const [ax, t, front] of [['F', F, 1], ['R', Rr, 0]]) for (const k of [1, -1]) {
      const st = new THREE.Group(), m = new THREE.Group(); st.position.set(k * (t[0] + (kit ? kit.flare * .6 : 0)), t[1], t[2]); st.scale.x = k; mesh('wheel_' + ax, m, M.misc, 1); if (parts && !ghost) put(parts.ring[front ? 0 : 1], m, M.dark); st.add(m); if (D['cal_' + ax]) mesh('cal_' + ax, st, M.misc); g.add(st); wheels.push({ st, m, front, r: t[1] });
    }
    const bb = new THREE.Box3(); for (const n of ['paint', 'skin', 'misc']) if (D[n]) { D[n].g.boundingBox || D[n].g.computeBoundingBox(); bb.union(D[n].g.boundingBox); }
    if (!ghost) { const s = G.carShadow(keep); s.scale.set((bb.max.x - bb.min.x) / 2, (bb.max.z - bb.min.z) / 4.6, 1); s.position.z = (bb.max.z + bb.min.z) / 2; g.add(s); }
    g.userData = { body, wheels, tail: ghost ? null : M.tail, W: { x: Rr[0], zr: Rr[2], zf: F[2] }, glb: true, rear: -bb.min.z, dispose: () => mats.forEach(m => m.dispose()) };
    return g;
  };
}
