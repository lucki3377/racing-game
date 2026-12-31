// 공용 함수 + 차량/서킷 데이터
// 새 차량은 G.CARS, 새 서킷은 G.TRACKS 에 항목을 추가하면 메뉴에 자동으로 나타난다.
const G = {};

G.clamp = (v, a, b) => v < a ? a : v > b ? b : v;
G.lerp = (a, b, t) => a + (b - a) * t;
G.smooth = (a, b, v) => { const t = G.clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
G.wrapPi = a => { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; };
G.rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
G.col = hex => new THREE.Color(hex).convertSRGBToLinear();
G.time = t => {
  if (t == null || !isFinite(t)) return '--:--.---';
  const ms = Math.round(t * 1000);
  return Math.floor(ms / 60000) + ':' + String(Math.floor(ms / 1000) % 60).padStart(2, '0') + '.' + String(ms % 1000).padStart(3, '0');
};

{ // 2D 값 노이즈
  const h = (x, y) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967296; };
  const n2 = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y); let u = x - xi, v = y - yi;
    u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    return G.lerp(G.lerp(h(xi, yi), h(xi + 1, yi), u), G.lerp(h(xi, yi + 1), h(xi + 1, yi + 1), u), v);
  };
  G.noise = (x, y) => n2(x, y) * .55 + n2(x * 2.1 + 9, y * 2.1 + 4) * .29 + n2(x * 4.3 + 1, y * 4.3 + 7) * .16;
}

// 여러 지오메트리를 정점 색상과 함께 하나로 합친다 (드로콜 절약)
G.merge = parts => {
  const pos = [], nor = [], col = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  for (const { g, c = 0xffffff, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1] } of parts) {
    const n = g.index ? g.toNonIndexed() : g.clone();
    n.applyMatrix4(m.compose(new THREE.Vector3(...p), q.setFromEuler(e.set(...r)), new THREE.Vector3(...s)));
    const k = G.col(c), P = n.attributes.position.array, N = n.attributes.normal.array;
    for (let i = 0; i < P.length; i++) { pos.push(P[i]); nor.push(N[i]); }
    for (let i = 0; i < P.length; i += 3) col.push(k.r, k.g, k.b);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
};

G.canvas = (w, h, draw) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 8;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
};

// top: 최고속(m/s) acc: 가속 grip: 횡그립(m/s²) off: 비포장 적응(0~1) brake: 제동
G.CARS = [
  { id: 'gt', name: '맹호 GT', kind: '미드십 슈퍼카', desc: '모난 데 없이 고르게 잘 달립니다. 처음이라면 이 차로 시작하세요.', top: 82, acc: 13.2, grip: 26.6, off: .35, brake: 27, sound: 62, colors: [0xd81e2c, 0xf4f4f0, 0x1c4fd6, 0xf2b705, 0x23262b] },
  { id: 'f1', name: '질풍 F', kind: '포뮬러', desc: '코너에서 압도적이지만, 코스를 벗어나면 가장 크게 느려집니다.', top: 82, acc: 13.6, grip: 28.8, off: .05, brake: 32, sound: 96, colors: [0xff5a1f, 0x0f8f8a, 0xf4f4f0, 0x1f3fae, 0xe0186c] },
  { id: 'rally', name: '산토끼 R', kind: '랠리 해치백', desc: '잔디와 눈밭에서도 속도를 잃지 않는 사륜구동입니다.', top: 73, acc: 13.8, grip: 26.5, off: .85, brake: 27, sound: 70, colors: [0x1d62d1, 0xf4f4f0, 0xe03a1e, 0x2f8f4e, 0xf2c200] },
  { id: 'muscle', name: '황소 V8', kind: '머슬카', desc: '직선에서 밀어붙이는 힘이 강합니다. 코너 전에 미리 감속하세요.', top: 93, acc: 14.6, grip: 24, off: .3, brake: 24, sound: 46, colors: [0xf08a00, 0x1b1d20, 0x7a1420, 0x2c5e3a, 0xe9e4d6] },
  { id: 'mini', name: '콩콩이', kind: '해치백', desc: '작고 가벼워 좁은 코너를 파고듭니다. 긴 직선에서는 불리합니다.', top: 70, acc: 13.8, grip: 28.6, off: .45, brake: 29, sound: 82, colors: [0x7cc4b4, 0xf6d04d, 0xd8362a, 0xf5efe0, 0x33538f] },
  { id: 'ev', name: '번개 EV', kind: '전기 GT', desc: '출발과 코너 탈출이 폭발적입니다. 무거워서 제동 거리가 깁니다.', top: 82, acc: 16.5, grip: 24.8, off: .2, brake: 23, sound: 0, colors: [0xe8ecee, 0x5a2bd0, 0x12a5c9, 0xc7e02a, 0x202327] },
  // base: 모양을 빌려 올 모델. 부품과 데칼은 racekit.js의 G.KITS
  { id: 'gt3', base: 'gt', name: '맹호 GT3', kind: 'GT 레이스카', desc: '맹호를 경주용으로 개조했습니다. 큰 뒷날개가 고속 코너를 눌러 줍니다.', top: 84, acc: 13.8, grip: 28, off: .15, brake: 31, sound: 68, colors: [0xd81e2c, 0xf4f4f0, 0x1c4fd6, 0x1b1d20, 0xf2b705] },
  { id: 'ecup', base: 'ev', name: '번개 E컵', kind: '전기 레이스카', desc: '전기 원메이크 경기용입니다. 코너를 빠져나올 때 가장 빠릅니다.', top: 83, acc: 16.2, grip: 26.4, off: .1, brake: 27, sound: 0, colors: [0x15204a, 0xe8ecee, 0x5a2bd0, 0x202327, 0xc7e02a] },
  { id: 'stock', base: 'muscle', name: '황소 스톡카', kind: '스톡카', desc: '20대 중 최고 속도가 가장 높습니다. 직선이 긴 서킷에서 무섭습니다.', top: 96, acc: 14.6, grip: 24.6, off: .15, brake: 25, sound: 42, colors: [0x1747b0, 0xf1f2f2, 0xc9281e, 0x1b1d20, 0xf08a00] },
  { id: 'touring', base: 'mini', name: '콩콩이 투어링', kind: '투어링카', desc: '넓은 펜더와 지붕 날개를 단 해치백. 브레이크를 늦게 밟아도 됩니다.', top: 76, acc: 14, grip: 28.4, off: .3, brake: 31, sound: 86, colors: [0x1f5fc4, 0xf5f5f0, 0x1b1d20, 0x1f8a5a, 0xf6c52d] },
  { id: 'classic', base: 'coupe', name: '은하 클래식컵', kind: '클래식 레이스카', desc: '두 줄 무늬와 옆구리 배기관의 옛날 경주차입니다. 뒤가 잘 흐릅니다.', top: 80, acc: 13.6, grip: 26, off: .3, brake: 26, sound: 54, colors: [0x14532f, 0x8a1c1c, 0x1d3a6e, 0xe9dfc6, 0x23262b] },
  { id: 'drift', base: 'sedan', name: '비단 드리프트', kind: '드리프트카', desc: '커다란 펜더에 화려한 데칼. 미끄러지며 부스터를 모으기 좋습니다.', top: 82, acc: 15, grip: 24.4, off: .25, brake: 27, sound: 64, colors: [0x1b1d24, 0xf1f2f2, 0x5b1fd0, 0x12a5c9, 0xf2b705] },
  { id: 'coupe', name: '은하 쿠페', kind: '클래식 쿠페', desc: '가벼운 뒷바퀴굴림이라 미끄러뜨리며 도는 맛이 있습니다.', top: 78, acc: 13, grip: 25.2, off: .3, brake: 25, sound: 56, colors: [0x14532f, 0xc9ccd0, 0x8a1c1c, 0x1d3a6e, 0xe9dfc6] },
  { id: 'sedan', name: '비단 세단', kind: '패밀리 세단', desc: '묵직하고 안정적이라 고속 코너에서 흔들림이 적습니다.', top: 77, acc: 12.4, grip: 25.8, off: .35, brake: 26, sound: 58, colors: [0x24406f, 0xf1f2f2, 0x1b1d20, 0x7d1f26, 0x8b9299] },
  { id: 'wagon', name: '나들이 왜건', kind: '스포츠 왜건', desc: '짐칸은 넓고 코너링은 얌전합니다. 잔디에서도 잘 버팁니다.', top: 75, acc: 12.6, grip: 25.6, off: .5, brake: 26, sound: 60, colors: [0x6f8296, 0x2d5a48, 0xf1f2f2, 0x9c2a22, 0x25282c] },
  { id: 'suv', name: '너구리 SUV', kind: '도심형 SUV', desc: '키가 커서 시야가 좋고, 코스를 벗어나도 여유가 있습니다.', top: 72, acc: 12.6, grip: 24.6, off: .7, brake: 25, sound: 54, colors: [0x8c1d28, 0xf1f2f2, 0x2c4a3a, 0x30343a, 0xc98a2b] },
  { id: 'pickup', name: '불곰 픽업', kind: '픽업트럭', desc: '힘으로 흙길을 밀고 나갑니다. 코너에서는 넓게 도세요.', top: 72, acc: 13.4, grip: 23.6, off: .8, brake: 23, sound: 44, cam: [.5, .35], colors: [0xf1f1ee, 0xb3261e, 0x23457c, 0x2b2e32, 0xc7a15a] },
  { id: 'offroad', name: '바위산양', kind: '오프로더', desc: '포장도로보다 험로가 편한 차입니다. 지름길을 노려 보세요.', top: 67, acc: 13.6, grip: 24, off: .95, brake: 24, sound: 48, cam: [.2, .6], colors: [0xffffff, 0xffd9a0, 0xb8e0b0, 0xa8cdf5, 0xf5a89c] },
  { id: 'buggy', name: '모래벼룩', kind: '듄 버기', desc: '뼈대만 남긴 가벼운 차체로 모래와 눈 위를 뛰어다닙니다.', top: 69, acc: 15, grip: 25.6, off: .95, brake: 26, sound: 78, colors: [0xffffff, 0xffe08a, 0xaee6c0, 0xa8d4ff, 0xff9d8c] },
  { id: 'police', name: '번쩍 순찰차', kind: '순찰차', desc: '추격용으로 손본 엔진 덕에 최고 속도가 높습니다.', top: 85, acc: 13.6, grip: 24.8, off: .4, brake: 26, sound: 52, colors: [0xf1f2f2, 0x1b1d20, 0x20458c, 0x7f8790, 0x2d5a48] },
];

// theme: 풍경 종류(coast/maple/city/desert/snow). 없으면 id와 같다 / hill: [기준 높이, 높낮이, 굽이 수, 위상] poly 서킷용
// pts: [x, z, 높이] 닫힌 곡선 / poly: [x, z, 모서리 반경] 직선+원호
G.TRACKS = [
  {
    id: 'coast', name: '청해 해안도로', desc: '바다를 끼고 도는 완만한 코스', level: 1, hw: 8.5, verge: 6, grip: 1, seed: 11,
    pts: [[0, 0, 5], [120, 0, 5], [260, 8, 5], [380, 60, 7], [430, 170, 10], [360, 260, 13], [250, 255, 15], [180, 320, 17], [180, 430, 19], [90, 510, 20], [-40, 480, 19], [-80, 370, 17], [-150, 290, 14], [-270, 275, 11], [-345, 185, 8], [-300, 70, 6], [-190, 8, 5], [-90, 0, 5]],
    sky: { top: '#1f7fd1', hor: '#cfeaf2', sun: '#fff6d8', dir: [.5, .55, -.6], cloud: .5 },
    fog: [250, 1700], light: [0xfff2d8, 2.5], hemi: [0xbfe3ff, 0xb9a77c, 1.1],
    ground: [0x6fa845, 0xa9b85a, 0xe9d7a4], verge1: 0x79b04b, wall: ['#f7f7f2', '#1784c4'], kerb: [0xe23b2e, 0xffffff], hills: ['#8fbfcb', '#6fa7a0'], ridge: .5,
  },
  {
    id: 'maple', name: '단풍령 고갯길', desc: '오르내림이 심한 가을 산길', level: 3, hw: 7.5, verge: 5, grip: 1, seed: 23,
    pts: [[0, 0, 10], [0, 130, 13], [12, 260, 20], [80, 345, 28], [185, 330, 35], [225, 240, 39], [185, 150, 36], [215, 50, 30], [310, 15, 27], [390, 85, 30], [385, 205, 38], [355, 320, 47], [400, 430, 55], [330, 520, 60], [185, 495, 57], [60, 470, 50], [-60, 505, 44], [-165, 435, 38], [-140, 310, 33], [-200, 205, 28], [-165, 85, 22], [-130, -40, 16], [-88, -135, 11], [-24, -150, 10], [0, -85, 10]],
    sky: { top: '#4f8fc0', hor: '#f6e3c4', sun: '#ffe2a6', dir: [-.6, .42, .4], cloud: .35 },
    fog: [160, 1250], light: [0xffe0ae, 2.6], hemi: [0xdfe6f0, 0xa88460, 1.15],
    ground: [0xa8873c, 0xc06a2a, 0x7c7a3a], verge1: 0xb59a48, wall: ['#e9e4da', '#a8321f'], kerb: [0xf2b01e, 0x2b2b2b], hills: ['#d9b48a', '#b9784f'], ridge: 1.5,
  },
  {
    id: 'city', name: '한밤 시가지', desc: '벽이 가까운 직각 코너의 도심', level: 2, hw: 8.5, verge: 2, grip: 1.02, seed: 37, night: true,
    poly: [[0, 0, 0], [260, 0, 46], [260, 165, 36], [115, 165, 36], [115, 305, 42], [335, 305, 46], [335, 475, 52], [130, 435, 90], [-60, 475, 50], [-60, 335, 38], [-205, 335, 48], [-205, 0, 52]],
    sky: { top: '#0b1030', hor: '#4a2d5c', sun: '#cfd8ff', dir: [-.4, .5, -.5], cloud: .3 },
    fog: [120, 1100], light: [0xb4c2ff, 1.3], hemi: [0x98a2e0, 0x6a5878, 1.7],
    ground: [0x2d2f38, 0x34363f, 0x2a2c34], verge1: 0x5b5d66, wall: ['#e8e8ec', '#d5202c'], kerb: [0xe23b2e, 0xffffff], hills: ['#33264c', '#241d3b'], ridge: .35,
  },
  {
    id: 'desert', name: '붉은 협곡', desc: '길게 휘는 초고속 노을 코스', level: 2, hw: 9.5, verge: 7, grip: .97, seed: 41,
    pts: [[0, 0, 4], [150, -10, 4], [320, -55, 7], [490, -60, 11], [620, 30, 14], [605, 175, 13], [480, 240, 9], [345, 205, 6], [230, 250, 6], [205, 365, 10], [290, 465, 15], [270, 585, 17], [135, 625, 14], [-20, 565, 10], [-85, 425, 8], [-65, 295, 10], [-145, 200, 12], [-290, 185, 10], [-365, 90, 6], [-295, 5, 4], [-150, 0, 4]],
    sky: { top: '#6a4a86', hor: '#ffc08a', sun: '#fff0c0', dir: [.75, .2, .35], cloud: .45 },
    fog: [250, 1900], light: [0xffd3a4, 2.9], hemi: [0xe4cbdc, 0xb58468, 1.5],
    ground: [0xcc8a5c, 0xdca273, 0xb87048], verge1: 0xd49c6c, wall: ['#f3e6d2', '#b8371c'], kerb: [0xffffff, 0xc4321d], hills: ['#d98a72', '#b05a48'], ridge: .8,
  },
  {
    id: 'snow', name: '백설 고원', desc: '미끄러운 노면, 부드러운 조작이 열쇠', level: 3, hw: 8, verge: 5, grip: .8, seed: 59, snow: true,
    pts: [[0, 0, 8], [0, -120, 9], [-25, -250, 14], [-115, -330, 20], [-235, -310, 25], [-275, -205, 24], [-215, -105, 20], [-240, 5, 17], [-335, 70, 18], [-355, 185, 21], [-260, 265, 23], [-160, 235, 20], [-100, 320, 15], [-15, 355, 11], [30, 270, 8], [6, 140, 7]],
    sky: { top: '#5b9bd0', hor: '#e9f1f7', sun: '#ffffff', dir: [.4, .38, .6], cloud: .7 },
    fog: [120, 1000], light: [0xfff0dc, 1.7], hemi: [0xc4daf4, 0xa8bcd4, .6],
    ground: [0xe8eff6, 0xd6e2ee, 0xf4f8fb], verge1: 0xe4ecf4, wall: ['#1f5fae', '#f5f7fa'], kerb: [0x1f5fae, 0xffffff], hills: ['#c3d5e6', '#9fb9d2'], ridge: 1.7,
  },
];
{ // 다섯 풍경을 시간대·계절·지형만 바꿔 쓰는 서킷들
  const T = Object.fromEntries(G.TRACKS.map(t => [t.id, t])), add = (theme, o) => { const { id, pts, poly, _path, ...base } = T[theme]; G.TRACKS.push({ ...base, theme, night: false, ...o }); };
  const dusk = { top: '#3f4f8f', hor: '#ffb48a', sun: '#ffe3b0', dir: [.7, .2, -.5], cloud: .5 }, moon = { top: '#0a1230', hor: '#33456e', sun: '#dfe8ff', dir: [-.4, .5, -.5], cloud: .25 };
  add('coast', { id: 'sunset', name: '노을 방파제', desc: '긴 직선과 직각 코너, 해 질 녘 바다', level: 1, hw: 9, seed: 101, hill: [6, 2, 2, 0], poly: [[0, 0, 0], [420, 0, 70], [420, 180, 60], [240, 180, 45], [240, 330, 60], [60, 420, 70], [-160, 330, 70], [-160, 150, 40], [-330, 150, 60], [-330, 0, 60]], sky: dusk, light: [0xffc48e, 2.7], hemi: [0xd8c4dc, 0xb08a70, 1.2], sea: 0x4a5f8c, hills: ['#a9889c', '#7a6480'], wall: ['#f7f7f2', '#d8552a'], fog: [220, 1700] });
  add('coast', { id: 'lagoon', name: '산호 석호', desc: '에메랄드빛 물가의 잔코너 연속', level: 2, hw: 8, seed: 113, hill: [7, 3, 3, 1], poly: [[0, 0, 0], [200, 0, 40], [260, 110, 40], [400, 110, 50], [480, 260, 60], [380, 400, 60], [220, 330, 40], [100, 420, 50], [-60, 330, 45], [60, 200, 35], [-120, 110, 40], [-260, 180, 45], [-340, 90, 45], [-260, 0, 45]], sky: { top: '#1597d6', hor: '#d9f6f2', sun: '#ffffff', dir: [-.4, .7, -.5], cloud: .3 }, sea: 0x18b5ac, ground: [0x79b552, 0xb9c566, 0xf4e6bd], wall: ['#ffffff', '#12a594'], kerb: [0xff7a59, 0xffffff] });
  add('coast', { id: 'harbor', name: '안개 포구', desc: '앞이 흐린 바닷길, 코너를 외워 두세요', level: 3, hw: 8.5, seed: 127, hill: [10, 5, 2, 2], poly: [[0, 0, 0], [300, 0, 80], [300, 200, 80], [120, 240, 50], [120, 420, 70], [-100, 500, 80], [-320, 420, 80], [-250, 250, 60], [-380, 120, 60], [-300, 0, 50]], sky: { top: '#93a8b3', hor: '#d3dcdf', sun: '#ffffff', dir: [.5, .5, -.6], cloud: .8 }, fog: [40, 480], light: [0xf0f4f4, 1.5], hemi: [0xd4e0e4, 0x9a9c90, 1.3], sea: 0x5a7d88, hills: ['#c5d0d4', '#b2c0c5'], wall: ['#f2f4f4', '#2b6a80'] });
  add('maple', { id: 'blossom', name: '벚꽃 언덕', desc: '꽃길 사이로 오르내리는 봄 코스', level: 2, hw: 8, seed: 131, hill: [18, 9, 3, 0], poly: [[0, 0, 0], [0, 200, 50], [130, 260, 45], [130, 420, 50], [300, 470, 60], [400, 340, 50], [290, 220, 45], [400, 110, 50], [330, -60, 55], [160, 10, 40], [110, -130, 45], [0, -130, 45]], sky: { top: '#5ba7dc', hor: '#fde8ec', sun: '#fff6e8', dir: [-.5, .6, .4], cloud: .45 }, light: [0xfff0e2, 2.4], hemi: [0xe4e8f6, 0xa9a884, 1.15], ground: [0x86b356, 0xa3c467, 0xe3b9bd], verge1: 0x93bd62, tints: [0xf7b4c8, 0xfbd0dc, 0xf49ab6, 0xffe6ec, 0xf3a9c4], hills: ['#c4cfd0', '#93b39a'], wall: ['#ffffff', '#e0668c'], kerb: [0xe8799b, 0xffffff], ridge: 1 });
  add('maple', { id: 'forest', name: '한여름 숲길', desc: '나무 그늘을 가르는 빠른 중속 코너', level: 2, hw: 8.5, seed: 137, hill: [16, 8, 2, 1], poly: [[0, 0, 0], [0, 260, 90], [180, 420, 80], [400, 360, 80], [460, 160, 70], [340, 20, 60], [420, -140, 60], [280, -270, 70], [110, -180, 45], [0, -290, 30]], sky: { top: '#2f86cf', hor: '#dcefe6', sun: '#fffbe0', dir: [.4, .7, .4], cloud: .5 }, light: [0xfff6da, 2.5], hemi: [0xc8e2f0, 0x7e9a5c, 1.1], ground: [0x4f8a3a, 0x6b9c45, 0x3f7434], verge1: 0x639a45, tints: [0x3f8a36, 0x56a044, 0x2f7a34, 0x74b04a, 0x4a9440], hills: ['#9cc0b4', '#5f9378'], wall: ['#f2f4ee', '#2f7a43'], kerb: [0xf2c21e, 0x23502e], ridge: 1.2 });
  add('maple', { id: 'temple', name: '달밤 산사', desc: '가로등 불빛에 기대는 좁은 산길', level: 3, hw: 7.5, seed: 149, night: true, hill: [20, 10, 3, 2], poly: [[0, 0, 0], [0, 150, 40], [-120, 200, 40], [-120, 340, 45], [40, 400, 45], [180, 330, 45], [120, 210, 35], [240, 130, 40], [160, 20, 40], [260, -90, 45], [170, -210, 50], [0, -180, 50]], sky: moon, fog: [90, 900], light: [0xa9bcf0, 1.3], hemi: [0x8094cc, 0x5a5048, 1.4], hills: ['#26355a', '#1b2744'] });
  add('city', { id: 'office', name: '아침 업무지구', desc: '빌딩 숲을 직각으로 꺾는 도심 코스', level: 2, hw: 8.5, seed: 151, poly: [[0, 0, 0], [230, 0, 40], [230, 130, 35], [380, 130, 40], [380, 330, 50], [180, 330, 45], [180, 470, 45], [-40, 470, 50], [-40, 270, 40], [-210, 270, 45], [-210, 0, 45]], sky: { top: '#4a94d4', hor: '#e6eef2', sun: '#fff4d6', dir: [-.5, .55, -.4], cloud: .45 }, fog: [180, 1300], light: [0xfff0d6, 2.3], hemi: [0xd2e2f2, 0x8c8a88, 1.1], ground: [0x8b8d92, 0x96989c, 0x7f8287], verge1: 0xa9abb0, hills: ['#b7c6d2', '#9aaebd'] });
  add('city', { id: 'neon', name: '네온 항만로', desc: '간판 불빛 아래 이어지는 S자', level: 3, hw: 8, seed: 163, night: true, poly: [[0, 0, 0], [320, 0, 50], [400, 140, 50], [280, 240, 40], [400, 360, 45], [280, 480, 50], [80, 400, 50], [80, 200, 45], [-90, 200, 45], [-90, 400, 45], [-260, 400, 50], [-260, 0, 60]], sky: { top: '#12082e', hor: '#7a2d6a', sun: '#ffd0f0', dir: [.4, .5, .5], cloud: .5 }, light: [0xe0a8ff, 1.2], hemi: [0xb088e0, 0x503c70, 1.7], hills: ['#40204f', '#2a1638'], wall: ['#f0eef6', '#a01ec0'] });
  add('city', { id: 'ring', name: '도심 순환로', desc: '차선이 넓은 초고속 외곽 도로', level: 1, hw: 10, seed: 167, poly: [[0, 0, 0], [380, 0, 110], [480, 200, 100], [380, 420, 110], [100, 380, 120], [-120, 460, 90], [-340, 380, 100], [-340, 0, 110]], sky: dusk, fog: [180, 1400], light: [0xffc79c, 2.4], hemi: [0xd4c6e0, 0x8a7c80, 1.2], ground: [0x77757c, 0x827f86, 0x6c6a72], verge1: 0x96939a, hills: ['#a88aa0', '#836a86'] });
  add('desert', { id: 'sandstone', name: '한낮 사암길', desc: '햇볕 아래 바위 사이를 감아 도는 길', level: 2, hw: 9, seed: 173, hill: [10, 5, 3, 0], poly: [[0, 0, 0], [400, 0, 60], [460, 160, 60], [300, 260, 55], [420, 400, 60], [300, 560, 80], [60, 500, 70], [0, 320, 60], [-160, 380, 60], [-340, 280, 70], [-280, 110, 60], [-360, 0, 35]], sky: { top: '#2f83cc', hor: '#f3e6cf', sun: '#fffbe8', dir: [.4, .75, .35], cloud: .15 }, light: [0xfff2dc, 2.7], hemi: [0xd4e2f0, 0xc49a74, 1.2], hills: ['#d9b494', '#c08e6c'] });
  add('desert', { id: 'dune', name: '황금 사구', desc: '브레이크가 거의 필요 없는 큰 곡선', level: 1, hw: 10.5, seed: 179, hill: [12, 7, 3, 1], poly: [[0, 0, 0], [520, 0, 120], [640, 220, 110], [480, 420, 120], [200, 340, 100], [40, 520, 110], [-220, 520, 120], [-380, 320, 120], [-260, 150, 80], [-380, 0, 40]], sky: { top: '#5b93bf', hor: '#ffe6b0', sun: '#fff3c8', dir: [-.6, .35, .4], cloud: .25 }, light: [0xffe2ae, 2.7], hemi: [0xe6dcc8, 0xc9a266, 1.3], ground: [0xe0b56a, 0xebc885, 0xd2a257], verge1: 0xe2bd78, hills: ['#e6c692', '#cfa568'], wall: ['#fff6e2', '#c97a12'] });
  add('desert', { id: 'moonrock', name: '달빛 협곡', desc: '차가운 밤공기 속 중속 코너 모음', level: 3, hw: 8.5, seed: 181, night: true, hill: [10, 6, 3, 2], poly: [[0, 0, 0], [180, 0, 50], [300, 120, 50], [460, 80, 55], [540, 240, 60], [400, 340, 60], [240, 280, 50], [120, 400, 60], [-80, 400, 60], [-120, 240, 50], [-300, 200, 60], [-300, 0, 70]], sky: moon, fog: [120, 1200], light: [0xb4c6ff, 1.4], hemi: [0x8a9ad4, 0x6a4c48, 1.4], hills: ['#38406a', '#282c4c'] });
  add('snow', { id: 'aurora', name: '오로라 빙원', desc: '초록 밤하늘 아래 미끄러운 큰 코너', level: 2, hw: 9, seed: 191, night: true, hill: [10, 4, 2, 0], poly: [[0, 0, 0], [0, -220, 60], [140, -320, 60], [320, -260, 60], [320, -80, 55], [180, 0, 50], [260, 160, 55], [180, 300, 60], [0, 300, 70]], sky: { top: '#0b2a4a', hor: '#2f8f7c', sun: '#d8fff0', dir: [.4, .5, .6], cloud: .7 }, fog: [110, 1000], light: [0xb0e0ea, 1.1], hemi: [0x86c0cc, 0x6a7c98, 1], hills: ['#1f5a66', '#173f54'] });
  add('snow', { id: 'glacier', name: '빙하 골짜기', desc: '쉴 틈 없이 방향을 바꾸는 눈길', level: 3, hw: 8, seed: 193, hill: [20, 9, 3, 1], poly: [[0, 0, 0], [0, -160, 45], [-130, -210, 45], [-130, -370, 50], [-320, -400, 55], [-400, -250, 55], [-270, -150, 45], [-380, -20, 50], [-250, 90, 50], [-300, 240, 50], [-140, 320, 55], [0, 230, 55]], sky: { top: '#3f7fc0', hor: '#dff0f8', sun: '#ffffff', dir: [-.5, .45, .5], cloud: .4 }, ground: [0xdceaf4, 0xc2dcec, 0xeef6fb], hills: ['#b4d2e6', '#86b0d0'] });
  add('snow', { id: 'ski', name: '설산 활강', desc: '석양을 보며 내려오는 빠른 눈길', level: 2, hw: 9, seed: 197, grip: .84, hill: [30, 17, 1, 1], poly: [[0, 0, 0], [0, -300, 80], [200, -380, 80], [330, -220, 70], [230, -60, 60], [360, 80, 70], [300, 260, 80], [120, 200, 60], [0, 300, 32]], sky: { top: '#5b74b4', hor: '#ffd2c0', sun: '#ffeccc', dir: [.6, .25, .5], cloud: .5 }, light: [0xffd2b0, 1.8], hemi: [0xc8cdf0, 0xb0a8c4, .7], hills: ['#cbb4cc', '#a48fb6'] });
}

G.DRIVERS = ['산길도사', '새벽배송', '급커브', '역전왕', '노브레이크', '기름도둑', '번개손'];
G.LEVELS = [{ name: '쉬움', skill: .86 }, { name: '보통', skill: .95 }, { name: '어려움', skill: 1.03 }];
