// 차량 물리와 AI 운전. 화면과 무관하게 계산만 한다.
G.Car = class {
  constructor(spec, P, slot, grip) {
    Object.assign(this, { spec, P, grip, x: slot.x, z: slot.z, y: slot.y, h: slot.h, i: slot.i, lat: slot.off, dist: slot.s, s: P.len + slot.s });
    Object.assign(this, { vx: 0, vz: 0, vf: 0, slip: 0, steer: 0, yaw: 0, rpm: .2, gear: 1, nitro: .5, boosting: false, drift: false, off: false, hit: 0, lane: 0, stuck: 0, laps: [], lapStart: 0, finish: null, spin: 0, slope: 0, ax: 0 });
    this.inp = { gas: 0, brake: 0, steer: 0, hand: false, boost: false };
  }
  // 중심선 기준 위치 갱신. 이번 스텝에 앞으로 간 거리를 dist에 누적한다
  locate() {
    const P = this.P; let b = this.i, bd = 1e12;
    for (let k = -7; k <= 7; k++) { const j = P.I(this.i + k), d = (P.x[j] - this.x) ** 2 + (P.z[j] - this.z) ** 2; if (d < bd) { bd = d; b = j; } }
    const dx = this.x - P.x[b], dz = this.z - P.z[b], a = dx * P.tx[b] + dz * P.tz[b], s = P.S[b] + a;
    let ds = s - this.s; if (ds > P.len / 2) ds -= P.len; else if (ds < -P.len / 2) ds += P.len;
    this.dist += ds; this.s = s; this.i = b; this.lat = -dx * P.tz[b] + dz * P.tx[b]; this.y = P.y[b] + a * P.slope[b];
    this.slope = P.slope[b] * (Math.sin(this.h) * P.tx[b] + Math.cos(this.h) * P.tz[b]);
  }
  step(dt) {
    const c = this.spec, P = this.P, q = this.inp, sn = Math.sin(this.h), cs = Math.cos(this.h);
    let vf = this.vx * sn + this.vz * cs, vl = -this.vx * cs + this.vz * sn; // 전진 / 오른쪽 속도
    this.off = Math.abs(this.lat) > P.hw + .7;
    const g = c.grip * this.grip * (this.off ? .5 + c.off * .4 : 1);

    this.boosting = q.boost && this.nitro > 0 && vf > 5 && !this.off;
    if (this.boosting) this.nitro = Math.max(0, this.nitro - dt * .34); else this.nitro = Math.min(1, this.nitro + dt * .018);
    const top = c.top * (this.boosting ? 1.2 : 1), v0 = vf;
    if (q.gas > 0) { const r = Math.max(0, vf) / top; vf += q.gas * dt * (r < 1 ? c.acc * (this.boosting ? 1.7 : 1) * (1 - r ** 2.3) : -(r - 1) * 30) * (this.grip < .9 ? .88 : 1); }
    else vf -= Math.sign(vf) * Math.min(Math.abs(vf), dt * (1.5 + Math.abs(vf) * .06));
    if (q.brake > 0) vf = vf > .5 ? Math.max(0, vf - q.brake * c.brake * Math.min(1, this.grip * 1.05) * dt) : Math.max(-11, vf - q.brake * 9 * dt);
    vf -= this.slope * 9.8 * dt * .8;
    if (this.off) { const lim = 17 + c.off * 34; if (vf > lim) vf -= (vf - lim) * dt * (2.1 - c.off * 1.4); }

    this.steer += G.clamp(q.steer - this.steer, -dt * (q.steer * this.steer <= 0 ? 7.5 : 5), dt * (q.steer * this.steer <= 0 ? 7.5 : 5));
    const av = Math.abs(vf);
    if (q.hand && av > 13 && Math.abs(q.steer) > .25 && !this.off) this.drift = true;
    if (this.drift && (av < 9 || (!q.hand && Math.abs(vl) < 1.8))) this.drift = false;
    let w = this.steer * Math.min(av / 8.5, g / Math.max(av, 1)) * Math.sign(vf || 1);
    if (this.drift) { w *= 1.42; vf -= dt * (3 + av * .035); if (Math.abs(vl) > 3) this.nitro = Math.min(1, this.nitro + dt * .2); }
    else if (q.hand && av > 1) vf -= Math.sign(vf) * dt * 9;
    vf -= Math.abs(this.steer) * av * dt * .035;
    this.yaw = w; this.h = G.wrapPi(this.h - w * dt);

    // 회전으로 생긴 옆미끄러짐을 타이어 그립 한도 안에서만 줄인다
    vl -= G.clamp(vl * (this.drift ? 2.2 : 9) * dt, -g * (this.drift ? .82 : 1.5) * dt, g * (this.drift ? .82 : 1.5) * dt);
    this.slip = vl; this.vf = vf; this.ax = G.lerp(this.ax, (vf - v0) / dt, .12);
    // vf/vl은 회전 전 축 기준 → 새 방향으로 추진력을 옮기되 관성은 남긴다
    const s0 = sn, c0 = cs, s1 = Math.sin(this.h), c1 = Math.cos(this.h);
    const wx = s0 * vf - c0 * vl, wz = c0 * vf + s0 * vl, f1 = wx * s1 + wz * c1, l1 = -wx * c1 + wz * s1;
    const sp = Math.hypot(wx, wz), keepF = Math.sign(f1 || 1) * Math.sqrt(Math.max(0, sp * sp - l1 * l1));
    this.vx = s1 * keepF - c1 * l1; this.vz = c1 * keepF + s1 * l1;
    this.x += this.vx * dt; this.z += this.vz * dt; this.locate();

    // 방호벽
    const lim = P.wall - 1.05;
    if (Math.abs(this.lat) > lim) {
      const s = Math.sign(this.lat), i = this.i, nx = -P.tz[i] * s, nz = P.tx[i] * s, over = Math.abs(this.lat) - lim, out = this.vx * nx + this.vz * nz;
      this.x -= nx * over; this.z -= nz * over; this.lat = s * lim;
      if (out > 0) {
        this.vx -= nx * out * 1.25; this.vz -= nz * out * 1.25; const loss = 1 - Math.min(.35, out * .016) - dt * .5; this.vx *= loss; this.vz *= loss; this.hit = Math.max(this.hit, out);
        const th = Math.atan2(P.tx[i], P.tz[i]), d = G.wrapPi(th - this.h); if (Math.abs(d) < 1.6) this.h += d * Math.min(1, dt * 5 + out * .012);
      }
    }
    const r = Math.abs(vf) / c.top, gr = r < .13 ? 1 : r < .27 ? 2 : r < .43 ? 3 : r < .6 ? 4 : r < .79 ? 5 : 6, lo = [0, 0, .08, .17, .28, .4, .54][gr], hi = [0, .13, .27, .43, .6, .79, 1.05][gr];
    this.gear = vf < -.5 ? 'R' : gr; this.rpm += (G.clamp(.25 + .75 * (r - lo) / (hi - lo), .2, 1) - this.rpm) * Math.min(1, dt * 14); this.spin += vf * dt;
  }
  reset() {
    const P = this.P, i = this.i; this.x = P.x[i] - P.tz[i] * P.line[i]; this.z = P.z[i] + P.tx[i] * P.line[i]; this.h = Math.atan2(P.tx[i], P.tz[i]);
    this.vx = P.tx[i] * 8; this.vz = P.tz[i] * 8; this.steer = 0; this.drift = false; this.stuck = 0; this.locate();
  }
};

// 차량 성능으로 달릴 수 있는 지점별 목표 속도 (뒤에서 앞으로 제동 거리 반영)
G.speedPlan = (P, spec, grip) => {
  const v = P.lk.map(k => Math.min(spec.top * 1.2, Math.sqrt(spec.grip * grip * .9 / Math.max(Math.abs(k), 1e-4)))), b = spec.brake * Math.min(1, grip * 1.05) * .72;
  for (let t = 0; t < 2; t++) for (let i = P.n - 1; i >= 0; i--) { const j = P.I(i + 1); v[i] = Math.min(v[i], Math.sqrt(v[j] * v[j] + 2 * (b + P.slope[i] * 8) * 3)); }
  return v;
};

G.drive = (c, cars, skill, dt) => {
  const P = c.P, v = Math.max(0, c.vf), q = c.inp; let want = c.bias || 0;
  for (const o of cars) if (o !== c) { // 앞차 피하기
    let d = o.s - c.s; if (d < -P.len / 2) d += P.len; else if (d > P.len / 2) d -= P.len;
    if (d > 0 && d < 9 + v * .25 && o.vf < c.vf + 2 && Math.abs(o.lat - c.lat) < 2.5) want = (o.lat > 0 ? o.lat - 3.4 : o.lat + 3.4) - P.line[P.I(c.i + 5)];
  }
  c.lane += G.clamp(want - c.lane, -dt * 4, dt * 4);
  const k = P.I(c.i + Math.round((7 + v * .33) / 3)), off = G.clamp(P.line[k] + c.lane, 1.5 - P.hw, P.hw - 1.5);
  const a = G.wrapPi(Math.atan2(P.x[k] - P.tz[k] * off - c.x, P.z[k] + P.tx[k] * off - c.z) - c.h);
  q.steer = G.clamp(-a * 4.2, -1, 1);
  const vt = c.plan[P.I(c.i + 1 + Math.round(v * .035))] * skill;
  q.gas = v < vt ? 1 : 0; q.brake = v > vt + 1.2 ? G.clamp((v - vt) / 5, .25, 1) : 0; q.hand = false;
  const wide = Math.abs(a) * 4.2; if (v > 24 && wide > .9 && c.lat * a > 0) { q.gas = 0; q.brake = Math.max(q.brake, G.clamp((wide - .9) * .9, 0, .6)); } // 바깥으로 밀리면 속도를 줄인다
  c.stuck = v < 3 ? c.stuck + dt : 0; if (c.stuck > 2.5) c.reset();
};

// 차끼리 충돌: 차마다 앞뒤 원 두 개
G.collide = cars => {
  let big = 0;
  for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
    const a = cars[i], b = cars[j]; if ((a.x - b.x) ** 2 + (a.z - b.z) ** 2 > 26) continue;
    for (const p of [1.15, -1.15]) for (const r of [1.15, -1.15]) {
      const dx = b.x + Math.sin(b.h) * r - a.x - Math.sin(a.h) * p, dz = b.z + Math.cos(b.h) * r - a.z - Math.cos(a.h) * p, d = Math.hypot(dx, dz) || .01; if (d > 2.05) continue;
      const nx = dx / d, nz = dz / d, o = (2.05 - d) / 2; a.x -= nx * o; a.z -= nz * o; b.x += nx * o; b.z += nz * o;
      const rel = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz; if (rel > 0) { const m = rel * .62; a.vx -= nx * m; a.vz -= nz * m; b.vx += nx * m; b.vz += nz * m; a.bump = b.bump = rel; big = Math.max(big, rel); }
    }
  }
  return big;
};
