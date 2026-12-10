// ============================================================
// particles.js — 天气粒子（雨/雪/沙尘）与火焰烟雾
// 粒子只在相机附近生成，数量受强度控制。
// ============================================================
import * as THREE from 'three';
import { clamp } from '../core/noise.js';

const RAIN_N = 1300;
const SNOW_N = 900;
const FIRE_N = 260;
const BURST_N = 220;

export class Particles {
  constructor(scene) {
    this.scene = scene;
    this.intensity = 0;         // 当前混合强度
    this.targetI = 0;
    this.mode = 'none';         // none | rain | snow | dust

    // ---------- 降水/沙尘 ----------
    this._makeField('rain', RAIN_N, 0x7fa8d8, 0.09, 0.5);
    this._makeField('snow', SNOW_N, 0xffffff, 0.11, 0.75);
    this._makeField('dust', 500, 0xc8b088, 0.13, 0.55);
    this._active = null;

    // ---------- 火焰（加色） ----------
    const fgeo = new THREE.BufferGeometry();
    this._firePos = new Float32Array(FIRE_N * 3);
    this._fireSeed = new Float32Array(FIRE_N);
    for (let i = 0; i < FIRE_N; i++) { this._firePos[i * 3 + 1] = -999; this._fireSeed[i] = Math.random(); }
    fgeo.setAttribute('position', new THREE.BufferAttribute(this._firePos, 3));
    const fmat = new THREE.PointsMaterial({
      color: 0xff7a2a, size: 0.55, transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
    });
    this.fire = new THREE.Points(fgeo, fmat);
    this.fire.frustumCulled = false;
    this.fire.visible = false;
    scene.add(this.fire);

    // ---------- 爆发粒子（陨石冲击 / 时代启迪） ----------
    const bgeo = new THREE.BufferGeometry();
    this._burstPos = new Float32Array(BURST_N * 3);
    this._burstCol = new Float32Array(BURST_N * 3);
    this._burstVel = new Float32Array(BURST_N * 3);
    this._burstLife = new Float32Array(BURST_N);
    this._burstGrav = new Float32Array(BURST_N);
    this._burstCursor = 0;
    for (let i = 0; i < BURST_N; i++) this._burstPos[i * 3 + 1] = -999;
    bgeo.setAttribute('position', new THREE.BufferAttribute(this._burstPos, 3));
    bgeo.setAttribute('color', new THREE.BufferAttribute(this._burstCol, 3));
    const bmat = new THREE.PointsMaterial({
      size: 0.78, vertexColors: true, transparent: true, opacity: 0.95,
      blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
    });
    this.burst = new THREE.Points(bgeo, bmat);
    this.burst.frustumCulled = false;
    this.burst.visible = false;
    scene.add(this.burst);

    this._t = 0;
  }

  _makeField(name, n, color, size, opacity) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3);
    const vel = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 90;
      pos[i * 3 + 1] = Math.random() * 50;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color, size, transparent: true, opacity, depthWrite: false, sizeAttenuation: true });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.visible = false;
    pts.userData = { pos, vel, n };
    this.scene.add(pts);
    this[name] = pts;
  }

  // 由 main 每帧调用：weatherState → 粒子模式
  setWeather(state, intensity) {
    // state: 'clear'|'cloud'|'rain'|'storm'|'snow'|'blizzard'|'fog'|'sandstorm'
    let mode = 'none';
    if (state === 'rain' || state === 'storm') mode = 'rain';
    else if (state === 'snow' || state === 'blizzard') mode = 'snow';
    else if (state === 'sandstorm') mode = 'dust';
    this.mode = mode;
    this.targetI = mode === 'none' ? 0 : (state === 'storm' || state === 'blizzard' ? 1 : 0.65) * intensity;
  }

  update(dt, camPos, fireCells, windX) {
    this._t += dt;
    this.intensity += clamp(this.targetI - this.intensity, -dt * 0.7, dt * 0.7);

    // 切换活动场
    for (const name of ['rain', 'snow', 'dust']) {
      const pts = this[name];
      pts.visible = (name === this.mode && this.intensity > 0.02);
      if (pts.visible) {
        pts.material.opacity = (name === 'rain' ? 0.5 : name === 'snow' ? 0.75 : 0.55) * this.intensity;
        this._stepField(pts, dt, camPos, name);
      }
    }

    // 火焰
    this._stepFire(dt, fireCells || []);
    // 爆发粒子
    this._stepBurst(dt);
  }

  // 在指定世界坐标触发粒子爆发（'meteor' | 'enlighten'）
  spawnBurst(x, y, z, kind = 'enlighten') {
    const isMeteor = kind === 'meteor';
    const count = isMeteor ? 110 : 96;
    for (let k = 0; k < count; k++) {
      const i = this._burstCursor;
      this._burstCursor = (this._burstCursor + 1) % BURST_N;
      const a = Math.random() * Math.PI * 2;
      if (isMeteor) {
        const sp = 4 + Math.random() * 14;
        this._burstPos[i * 3] = x + (Math.random() - 0.5) * 2.5;
        this._burstPos[i * 3 + 1] = y + Math.random() * 1.6;
        this._burstPos[i * 3 + 2] = z + (Math.random() - 0.5) * 2.5;
        this._burstVel[i * 3] = Math.cos(a) * sp;
        this._burstVel[i * 3 + 1] = 6 + Math.random() * 14;
        this._burstVel[i * 3 + 2] = Math.sin(a) * sp;
        this._burstLife[i] = 0.8 + Math.random() * 1.1;
        this._burstGrav[i] = -14;
        const hot = Math.random();
        this._burstCol[i * 3] = 1.0;
        this._burstCol[i * 3 + 1] = 0.28 + hot * 0.65;
        this._burstCol[i * 3 + 2] = hot * 0.22;
      } else {
        const r = Math.random() * 8;
        this._burstPos[i * 3] = x + Math.cos(a) * r;
        this._burstPos[i * 3 + 1] = y + Math.random() * 2.5;
        this._burstPos[i * 3 + 2] = z + Math.sin(a) * r;
        this._burstVel[i * 3] = Math.cos(a) * (0.8 + Math.random() * 1.8);
        this._burstVel[i * 3 + 1] = 2.6 + Math.random() * 5.2;
        this._burstVel[i * 3 + 2] = Math.sin(a) * (0.8 + Math.random() * 1.8);
        this._burstLife[i] = 1.1 + Math.random() * 1.3;
        this._burstGrav[i] = 0.6;
        const gold = Math.random();
        this._burstCol[i * 3] = 0.85 + gold * 0.15;
        this._burstCol[i * 3 + 1] = 0.78 + gold * 0.2;
        this._burstCol[i * 3 + 2] = gold < 0.35 ? 0.95 : 0.42;
      }
    }
    this.burst.visible = true;
    this.burst.geometry.attributes.position.needsUpdate = true;
    this.burst.geometry.attributes.color.needsUpdate = true;
  }

  _stepBurst(dt) {
    if (!this.burst.visible) return;
    let alive = 0;
    for (let i = 0; i < BURST_N; i++) {
      const l = this._burstLife[i];
      if (l <= 0) continue;
      const next = l - dt;
      this._burstLife[i] = next;
      if (next <= 0) {
        this._burstPos[i * 3 + 1] = -999;
        continue;
      }
      alive++;
      this._burstVel[i * 3 + 1] += this._burstGrav[i] * dt;
      this._burstPos[i * 3] += this._burstVel[i * 3] * dt;
      this._burstPos[i * 3 + 1] += this._burstVel[i * 3 + 1] * dt;
      this._burstPos[i * 3 + 2] += this._burstVel[i * 3 + 2] * dt;
    }
    this.burst.geometry.attributes.position.needsUpdate = true;
    if (!alive) this.burst.visible = false;
  }

  _stepField(pts, dt, camPos, kind) {
    const { pos, vel, n } = pts.userData;
    const speed = kind === 'rain' ? 24 : kind === 'snow' ? 2.2 : 1.2;
    const wind = kind === 'rain' ? 4 : kind === 'snow' ? 2.2 : 14;
    for (let i = 0; i < n; i++) {
      let x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
      y -= speed * dt * (0.75 + (i % 7) * 0.08);
      x += Math.sin(this._t * (kind === 'snow' ? 1.1 : 3) + i) * wind * dt;
      z += Math.cos(this._t * 0.9 + i * 1.7) * wind * dt * (kind === 'dust' ? 2 : 0.4);
      // 回收：出界或落地
      const dx = x - camPos.x, dz = z - camPos.z;
      if (y < camPos.y - 14 || Math.abs(dx) > 48 || Math.abs(dz) > 48) {
        x = camPos.x + (Math.random() - 0.5) * 88;
        z = camPos.z + (Math.random() - 0.5) * 88;
        y = camPos.y + 18 + Math.random() * 26;
      }
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    }
    pts.geometry.attributes.position.needsUpdate = true;
  }

  _stepFire(dt, cells) {
    const vis = cells.length > 0;
    this.fire.visible = vis;
    if (!vis) return;
    const n = FIRE_N;
    for (let i = 0; i < n; i++) {
      const cell = cells[i % cells.length];
      const s = this._fireSeed[i];
      let y = this._firePos[i * 3 + 1];
      if (y < -500 || y > cell.y + 2.5) {
        this._firePos[i * 3] = cell.x + (s - 0.5) * 1.6;
        this._firePos[i * 3 + 1] = cell.y - 1 + Math.random() * 0.5;
        this._firePos[i * 3 + 2] = cell.z + (((s * 7) % 1) - 0.5) * 1.6;
      } else {
        this._firePos[i * 3 + 1] += dt * (2.2 + s * 2);
        this._firePos[i * 3] += Math.sin(this._t * 3 + i) * dt * 0.6;
      }
    }
    this.fire.geometry.attributes.position.needsUpdate = true;
  }
}
