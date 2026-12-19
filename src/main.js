// ============================================================
// main.js — 应用编排：启动 / 主循环 / UI / 交互 / 存档
// ============================================================
import * as THREE from 'three';
import { buildAtlas, buildWaterTexture } from './world/atlas.js';
import { ChunkManager } from './world/chunkManager.js';
import { Scene3D } from './render/scene.js';
import { Characters } from './render/characters.js';
import { Particles } from './render/particles.js';
import { Minimap } from './render/minimap.js';
import { Sim } from './sim/sim.js';
import { AUTOSAVE_MS, SEA } from './core/config.js';
import { saveWorld as writeStoredWorld, loadWorld as readStoredWorld, deleteWorld as deleteStoredWorld, listWorlds as listStoredWorlds,
  MANUAL_SLOTS, serializeJournal, deserializeJournal, decodeWorldSave } from './save.js';
import { t, getLang, toggleLang, applyStatic, onLangChange, evText } from './i18n.js';
import { campaignReadiness, isSpaceSave, launchCampaign, playMode, restoreSpaceSave, SAVE_SLOTS, worldSlot, worldURL } from './space/modes.js';
import { installLobby } from './space/lobby.js';
import { phrase } from './space/strings.js';
import { sfx } from './audio.js';

const $ = (id) => document.getElementById(id);
const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

// 每帧复用对象（避免主循环分配）
const _selV = new THREE.Vector3();
const _envClock = { hour: 0, season: 0, dayOfYear: 0 };
// WSTATE 枚举 → 粒子系统字符串（原实现每帧新建数组字面量再按下标取值）
const WSTATE_STR = ['clear', 'cloud', 'rain', 'storm', 'snow', 'blizzard', 'fog', 'sandstorm'];

// ---------- 参数 ----------
const qs = new URLSearchParams(location.search);
const mode = playMode(qs.get('mode'));
const saveWorld = (slot, data, mayWrite) => writeStoredWorld(worldSlot(mode, slot), data, mayWrite);
const loadWorld = slot => readStoredWorld(worldSlot(mode, slot));
const deleteWorld = slot => deleteStoredWorld(worldSlot(mode, slot));
const listWorlds = async () => {
  const records = new Map((await listStoredWorlds()).map(record => [record.slot, record]));
  return SAVE_SLOTS.flatMap(slot => {
    const record = records.get(worldSlot(mode, slot));
    return record ? [{ ...record, slot }] : [];
  });
};

function decodeModeSave(data) {
  if (mode === 'campaign' && isSpaceSave(data) && data.mode === mode) {
    restoreSpaceSave(data);
    return data;
  }
  return decodeWorldSave(data);
}

let seedStr = qs.get('seed') || String((Math.random() * 1e9) | 0);
// Keep a generated world's identity through reloads so its autosave can be found.
if (!qs.get('seed')) {
  const url = new URL(location.href);
  url.searchParams.set('seed', seedStr);
  history.replaceState(null, '', url);
}
document.title = `Tiny Civilization · ${seedStr}`;

// ---------- 三件套 ----------
const canvas = $('scene');
const atlasTex = buildAtlas('tiny-civ-v1');
const waterTex = buildWaterTexture('tc-water-v1');
let lite = false;
try { lite = localStorage.getItem('tc-lite') === '1'; } catch { /* 浏览器未开放本地存储 */ }
const scene3d = new Scene3D(canvas, atlasTex, waterTex, lite);
const cm = new ChunkManager(scene3d.scene, scene3d.solidMat, scene3d.waterMat, seedStr);

const characters = new Characters(scene3d.scene);
const particles = new Particles(scene3d.scene);
const minimap = new Minimap($('minimap'), cm);

let sim = null;
let selected = null;        // {type:'agent'|'settle', id}
let selectedAgent = null;
let followAgentId = null;   // 跟随中的村民/士兵 ID
let castMode = null;        // {act, labelKey} | null
let historyTab = 'chronicle'; // 'chronicle' | 'nations'
let autoSaveProtection = null;
let consumeManualLoad = false;
const AUTOSAVE_INTENT = 'tiny-civ.autosave-intent';

const FEATURED_WORLDS = [
  { id: 'emerald', seed: 'emerald-isles-42' },
  { id: 'twin', seed: 'twin-continents-77' },
  { id: 'fjords', seed: 'frozen-fjords-19' },
  { id: 'steppe', seed: 'golden-steppe-88' },
  { id: 'volcanic', seed: 'volcanic-ring-303' },
];

const CAST_POWERS = {
  'd-drought': 'd.drought',
  'd-flood': 'd.flood',
  'd-fire': 'd.fire',
  'd-blizzard': 'd.blizzard',
  'd-plague': 'd.plague',
  'd-meteor': 'd.meteor',
  'b-settle': 'b.settle',
  'b-forest': 'b.forest',
  'b-food': 'b.food',
  'b-enlighten': 'b.enlighten',
};

const SPEED_KEYS = { Digit1: 1, Digit2: 4, Digit3: 16, Digit4: 64, Digit5: 256 };
const _castPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(SEA + 4));
const _castHit = new THREE.Vector3();

function takeAutosaveIntent(seed, slot) {
  try {
    const intent = sessionStorage.getItem(AUTOSAVE_INTENT);
    sessionStorage.removeItem(AUTOSAVE_INTENT);
    return intent === JSON.stringify([seed, slot]);
  } catch {
    return false;
  }
}

function openWorldWithAutosave(seed, slot = null) {
  try { sessionStorage.setItem(AUTOSAVE_INTENT, JSON.stringify([seed, slot])); } catch { /* Save Now remains available. */ }
  // Navigation must not checkpoint the world being left over the requested slot.
  autoSaveProtection = 'navigating';
  location.href = worldURL(mode, seed, slot);
}

// ---------- 工具 ----------
let toastTimer = 0;
function toast(msg, ms = 2600) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), ms);
}

function setProgress(text, pct) {
  $('ovText').textContent = text;
  $('ovBar').style.width = `${Math.round(pct * 100)}%`;
}

const WORLD_PRE = ['苍翠', '晨雾', '远山', '碧波', '金穗', '星落', '松涛', '云影', '湖光', '赤霞'];
const WORLD_SUF = ['之野', '大陆', '群山', '星海', '沃土', '纪元', '之地', '河湾'];
function worldName(seed) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (Math.imul(h ^ seed.charCodeAt(i), 16777619)) >>> 0;
  return WORLD_PRE[h % WORLD_PRE.length] + WORLD_SUF[Math.floor(h / 256) % WORLD_SUF.length];
}

// ---------- 新闻横幅 ----------
// 重大事件（good 类）：升格 / 建村 / 新国家 / 时代启迪
const IMPORTANT_GOOD_KEYS = new Set([
  'ev.devGrow.0', 'ev.devGrow.1', 'ev.devGrow.2', 'ev.devGrow.3',
  'ev.foundJoin', 'ev.foundNew',
  'ev.enlighten', 'ev.enlightenEra.1', 'ev.enlightenEra.2', 'ev.enlightenEra.3',
]);
let tickerTimer = 0;
function pushTicker(ev) {
  // 音频事件提示（时间跳跃期间静默，避免刷屏）
  if (!sim?.jumping) {
    if (ev.type === 'war') sfx.playWar();
    else if (ev.key === 'ev.meteor' || ev.key === 'ev.meteorNear') sfx.playMeteor();
    else if (ev.type === 'bad') sfx.playDisaster();
    else if (ev.key && ev.key.startsWith('ev.enlighten')) sfx.playBless();
    else if (ev.key === 'ev.foundJoin' || ev.key === 'ev.foundNew' || (ev.key && ev.key.startsWith('ev.devGrow'))) sfx.playSettle();
  }
  const important = ev.type === 'war' || ev.type === 'bad'
    || (ev.type === 'good' && (ev.key ? IMPORTANT_GOOD_KEYS.has(ev.key)
      : (ev.text.includes('成长为') || ev.text.includes('建立'))));
  if (!important) return;
  const el = $('ticker');
  $('tickerText').textContent = t('hud.ticker', { year: ev.year, text: evText(ev) });
  el.classList.remove('hidden');
  el.classList.toggle('war', ev.type === 'war' || ev.type === 'bad');
  requestAnimationFrame(() => el.classList.add('show'));
  clearTimeout(tickerTimer);
  tickerTimer = setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => el.classList.add('hidden'), 400);
  }, 6500);
}
$('ticker').addEventListener('click', () => { setHistoryTab('chronicle'); $('historyPanel').classList.remove('hidden'); });

// ---------- 动态面板布局：强制 10px 分隔 ----------
function layoutPanels() {
  const wi = $('worldInfo'), tp = $('toolPanel');
  if (wi && tp) tp.style.top = `${Math.round(wi.getBoundingClientRect().bottom + 10)}px`;
  const pf = $('perfPanel'), ip = $('infoPanel');
  if (pf && ip) {
    const top = Math.round(pf.getBoundingClientRect().bottom + 10);
    const mapTop = $('mapWrap').getBoundingClientRect().top;
    ip.style.top = `${top}px`;
    ip.style.maxHeight = mapTop ? `${Math.max(120, mapTop - top - 10)}px` : '';
  }
}
window.addEventListener('resize', layoutPanels);
const panelObserver = new ResizeObserver(layoutPanels);
panelObserver.observe($('worldInfo'));
panelObserver.observe($('perfPanel'));
panelObserver.observe($('mapWrap'));
$('toolPanel').addEventListener('toggle', layoutPanels);

// ---------- 语言切换 & 桌面默认展开工具栏 ----------
applyStatic();
if (window.innerWidth > 900) $('toolPanel').open = true;
$('langLabel').textContent = getLang() === 'zh' ? 'EN' : '中';
$('btnLang').addEventListener('click', () => toggleLang());
const btnLite = $('btnLite');
function syncLiteUi() {
  btnLite.classList.toggle('active', scene3d.lite);
  btnLite.setAttribute('aria-pressed', String(scene3d.lite));
}
syncLiteUi();
btnLite.addEventListener('click', () => {
  scene3d.setLite(!scene3d.lite);
  try { localStorage.setItem('tc-lite', scene3d.lite ? '1' : '0'); } catch { /* 仍可在本次游戏中切换 */ }
  syncLiteUi();
  toast(t(scene3d.lite ? 'toast.liteOn' : 'toast.liteOff'));
});

// 首次用户交互时懒激活 WebAudio
const _unlockAudio = () => sfx.unlock();
window.addEventListener('pointerdown', _unlockAudio, { once: true, passive: true });
window.addEventListener('keydown', _unlockAudio, { once: true, passive: true });

// 语言切换后重绘所有动态面板（静态 DOM 由 i18n.applyStatic 处理）
onLangChange(() => {
  $('langLabel').textContent = getLang() === 'zh' ? 'EN' : '中';
  syncAudioUi();
  if (castMode) $('castText').textContent = t('cast.prompt', { power: t(castMode.labelKey) });
  if ($('worldModal')?.open) renderWorldModal();
  if (!sim) return;
  updateHUD();
  refreshSettleList();
  refreshHistory();
  refreshNations();
  syncMapModeUi();
  if (selected?.type === 'settle') selectSettle(selected.id);
  else if (selected?.type === 'agent') selectAgent(selected.id);
  if (!$('savePanel').classList.contains('hidden')) renderSavePanel();
});

// ---------- 启动 ----------
async function boot() {
  $('worldName').textContent = worldName(seedStr);
  $('seedLabel').textContent = seedStr;
  setProgress(t('boot.mountains'), 0.1);
  await cm.whenReady();

  // 读取存档：?load=<slot> 指定槽位（存档管理面板"读取"跳转），
  // 缺省读自动存档。槽位白名单校验，避免任意键注入。
  const loadParam = qs.get('load');
  const loadSlot = [ 'autosave', ...MANUAL_SLOTS ].includes(loadParam) ? loadParam : 'autosave';
  const mayReplaceAutosave = takeAutosaveIntent(seedStr, loadParam);
  let loaded = false;
  let saveData = null;
  try {
    const [record, separateAutosave] = await Promise.all([
      loadWorld(loadSlot), loadSlot === 'autosave' ? null : loadWorld('autosave'),
    ]);
    const autosave = loadSlot === 'autosave' ? record : separateAutosave;
    if (autosave && autosave.seed !== seedStr && !mayReplaceAutosave) {
      decodeModeSave(autosave);
      autoSaveProtection = 'otherSeed';
    }
    if (record && record.seed === seedStr) {
      const save = decodeWorldSave(record);
      setProgress(t('boot.restoring'), 0.3);
      const journal = deserializeJournal(save.journal);
      sim = Sim.deserialize(save.sim, seedStr, cm);
      cm.journal = journal;
      saveData = save;
      loaded = true;
      consumeManualLoad = !!loadParam;
      setTimeout(() => toast(loadSlot === 'autosave' ? t('boot.restoredAuto') : t('boot.restoredSlot', { slot: slotLabel(loadSlot) })), 1200);
    } else if (loadParam) {
      throw new Error(t('slot.invalid'));
    }
    if (autoSaveProtection === 'otherSeed') setTimeout(() => toast(t('boot.otherSeed'), 6000), 1200);
  } catch (e) {
    autoSaveProtection = 'unreadable';
    setTimeout(() => toast(t('boot.restoreFailed'), 6000), 1200);
    console.warn('World save could not be restored', e);
  }

  if (!sim) {
    sim = new Sim(seedStr, cm);
    await sim.init(setProgress);
    sim.clock.paused = false;
  }
  sim.history.onEvent = pushTicker;   // 新闻横幅
  // 聚落领地（禁止长树）同步到 Worker
  cm.syncClaimsToWorker();

  scene3d.setGroundHint((x, z) => Math.max(cm.surfaceY(Math.round(x), Math.round(z)), SEA) + 4);

  // 相机初始位置
  if (saveData && saveData.cam && loaded) {
    scene3d.cam.target.set(saveData.cam.x, saveData.cam.y, saveData.cam.z);
    scene3d.camGoal.target.copy(scene3d.cam.target);
    scene3d.cam.dist = saveData.cam.dist; scene3d.camGoal.dist = saveData.cam.dist;
    scene3d.cam.yaw = saveData.cam.yaw; scene3d.cam.pitch = saveData.cam.pitch;
  } else {
    const first = sim.settlements[0];
    const fx = first ? first.x : 0, fz = first ? first.z : 0;
    scene3d.cam.target.set(fx, cm.groundAt(Math.round(fx), Math.round(fz)) + 6, fz);
    scene3d.camGoal.target.copy(scene3d.cam.target);
    scene3d.cam.dist = 70; scene3d.camGoal.dist = 70;
  }

  minimap.loadTerrain().then(() => { /* 地图就绪 */ });
  cm.onChunkReady = (cx, cz) => { if (sim) sim.onChunkReady(cx, cz); };
  minimap.onClick = () => toggleBigMap(true);   // 点小地图 → 展开全景大地图

  setProgress(t('boot.welcome'), 1);
  $('overlay').classList.add('done');
  setTimeout(() => { $('overlay').style.display = 'none'; }, 800);
  updateHUD();
  refreshSettleList();
  refreshHistory();
  refreshNations();
  layoutPanels();
  if (consumeManualLoad || mayReplaceAutosave) checkpoint(true, mayReplaceAutosave);
}

// ---------- 主循环 ----------
let _simMs = 0;
scene3d._renderCb = (dt, realDt) => {
  if (!sim) return;
  const t = scene3d._clock.elapsedTime;
  const camX = scene3d.cam.target.x, camZ = scene3d.cam.target.z;

  // 文明演化按真实时间推进（不被帧率钳制）；动画用渲染 dt
  _simMs = sim.update(realDt, camX, camZ);
  cm.update(camX, camZ);
  characters.sync(sim.agents.agents, t);
  characters.syncAnimals(sim.wildlife.animals);

  // 天气
  const wEnum = sim.weather.stateAt(camX, camZ, sim.clock.day);
  const wStr = WSTATE_STR[wEnum];
  particles.setWeather(wStr, sim.weather.intensity(wEnum));
  particles.update(dt, scene3d.camera.position, sim.disasters.fireCells);
  // 日照锁定：高速时用停驻的视觉时刻，季节仍走真实日历
  // （setEnvironment 只读 hour/season/dayOfYear，复用对象避免每帧分配）
  let envClock = sim.clock;
  if (isSunLocked()) {
    envClock = _envClock;
    _envClock.hour = lockedHour;
    _envClock.season = sim.clock.season;
    _envClock.dayOfYear = sim.clock.dayOfYear;
  }
  scene3d.setEnvironment(envClock, wStr, sim.weather.intensity(wEnum));

  // 相机跟踪已选村民/士兵（平滑追随，平移拖动或另选目标时自动解除）
  if (followAgentId !== null) {
    const fa = sim.agents.agents.get(followAgentId);
    if (!fa) {
      setFollowAgent(null, false);
    } else {
      const fy = Math.max(fa.y, cm.groundAt(Math.round(fa.x), Math.round(fa.z))) + 1.5;
      scene3d.camGoal.target.set(fa.x, fy, fa.z);
    }
  }

  updateSelRing();
  minimap.render(camX, camZ, sim.settlements, sim.nations, sim.nations.wars, performance.now());
};

setInterval(() => {
  if (!sim) return;
  updateHUD();
  refreshSettleList();
  refreshSelectedSettlement();
  refreshSelectedAgentStats();
  if (!$('historyPanel').classList.contains('hidden') && historyTab === 'nations') refreshNations();
}, 400);

setInterval(() => {
  checkpoint(false);
}, AUTOSAVE_MS);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) checkpoint(false);
});

scene3d.onStats = ({ fps, calls, tris }) => {
  $('pFps').textContent = fps;
  $('pCalls').textContent = calls;
  $('pTris').textContent = tris >= 1000 ? (tris / 1000).toFixed(0) + 'k' : tris;
};

// ---------- HUD ----------
const SPD_BTNS = document.querySelectorAll('.spd');   // 静态 NodeList，缓存避免每 400ms 重查
const SEL_RING = $('selRing');                        // 选择环元素（每帧使用，缓存避免重复 getElementById）
function updateHUD() {
  const c = sim.clock;
  $('dateLabel').textContent = c.dateLabel();
  $('seasonLabel').textContent = t(`season.${c.season}`);
  $('clockLabel').textContent = (c.isNight ? t('hud.night') : t('hud.day')) + c.clockLabel();
  const wEnum = sim.weather.stateAt(scene3d.cam.target.x, scene3d.cam.target.z, c.day);
  $('weatherLabel').textContent = t(`weather.${wEnum}`);
  $('pChunks').textContent = cm.stats.chunks + (cm.stats.queued ? `(+${
    cm.stats.queued})` : '');
  if (cm.stats.genMs !== undefined) $('pGenMs').textContent = cm.stats.genMs.toFixed(1);
  $('pAgents').textContent = sim.agents.count();
  $('pSim').textContent = _simMs.toFixed(1);
  if (performance.memory) {
    $('pMem').textContent = (performance.memory.usedJSHeapSize / 1048576).toFixed(0) + 'MB';
  }
  // 速度按钮态
  SPD_BTNS.forEach(b => {
    b.classList.toggle('active', !c.paused && parseInt(b.dataset.spd) === c.speed);
  });
  $('btnPause').classList.toggle('active', c.paused);
  updateCampaignPill();
  refreshLobby();
}

function updateCampaignPill() {
  const pill = $('campaignPill');
  if (!pill) return;
  if (mode !== 'campaign' || !sim) {
    pill.classList.add('hidden');
    return;
  }
  const readiness = campaignReadiness(sim);
  const [age, pop, ind] = readiness.goals;
  pill.classList.remove('hidden');
  pill.classList.toggle('ready', readiness.ready);
  const nextText = readiness.ready
    ? t('campaign.ready')
    : t('campaign.pill', {
      age: age.progress, ageT: age.target,
      pop: Math.floor(pop.progress), popT: pop.target,
      ind: ind.progress, indT: ind.target,
    });
  if (pill.textContent !== nextText) pill.textContent = nextText;
}
$('campaignPill')?.addEventListener('click', () => $('btnModes').click());

function refreshSettleList() {
  const el = $('settleList');
  if (!sim) return;
  if (el.children.length !== sim.settlements.length) {
    el.innerHTML = '';
    for (const s of sim.settlements) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'srow';
      const n = sim.nations.get(s.nationId);
      const col = n ? `#${n.color.toString(16).padStart(6, '0')}` : '#999';
      row.innerHTML = `<span class="dot" style="background:${col}"></span><span class="sname"></span><span class="cnt">${t('settle.popUnit', { n: Math.round(s.pop) })}</span>`;
      row.querySelector('.sname').textContent = s.name;
      row.addEventListener('click', () => {
        setFollowAgent(null, false);
        scene3d.flyTo(s.x, s.z, 60);
        selectSettle(s.id);
      });
      el.appendChild(row);
    }
  }
  let i = 0;
  for (const row of el.children) {
    const s = sim.settlements[i++];
    row.classList.toggle('low-food', s.lowFood);
    row.classList.toggle('current', selected?.type === 'settle' && selected.id === s.id);
    const population = (s.lowFood ? t('settle.shortage') + '\n' : '') + t('settle.popUnit', { n: Math.round(s.pop) });
    if (row.children[2].textContent !== population) row.children[2].textContent = population;
  }
}

// ---------- 选择 ----------
function selectSettle(id) {
  const s = sim.settleById(id);
  if (!s) return;
  setFollowAgent(null, false);
  selected = { type: 'settle', id };
  $('infoBody').innerHTML = `
    <h3>${escapeHtml(s.name)}</h3>
    <button type="button" id="foodRelief" class="tbtn hidden">${t('settle.relief')}</button>
    <div id="settleStats"></div>
    <h4>${t('project.title')}</h4><div id="civicProjects"></div>`;
  $('foodRelief').addEventListener('click', () => {
    if (jumping || !executePowerAt('b-food', s.x, s.z)) return;
    refreshSelectedSettlement();
    refreshSettleList();
    refreshHistory();
    checkpoint(false);
  });
  $('infoPanel').classList.remove('hidden');
  refreshSelectedSettlement();
  refreshSettleList();
}

function refreshSelectedSettlement() {
  if (selected?.type !== 'settle' || $('infoPanel').classList.contains('hidden')) return;
  const s = sim.settleById(selected.id);
  if (!s) return;
  $('foodRelief').classList.toggle('hidden', !s.lowFood);
  $('foodRelief').disabled = jumping;
  const nat = sim.nations.get(s.nationId);
  const rows = [
    ['row.pop', t('row.popVal', { a: Math.round(s.pop), b: s.houseCap })],
    ['row.dev', t(`dev.${s.devLevel}`)],
    ['row.food', Math.floor(s.food)],
    ['row.wood', Math.floor(s.wood)],
    ['row.stone', Math.floor(s.stone)],
    ['row.wealth', Math.floor(s.wealth)],
    ['row.morale', Math.round(s.morale)],
    ['row.nation', nat ? nat.name + ' · ' + t(`tech.${nat.tech}`) : t('row.none')],
  ];
  const builds = [];
  if (s.houses.length) builds.push(`${t('build.house')}×${s.houses.length}`);
  if (s.farms.length) builds.push(`${t('build.farm')}×${s.farms.length}`);
  if (s.storage) builds.push(t('build.storage'));
  if (s.lumber) builds.push(t('build.lumber'));
  if (s.quarry) builds.push(t('build.quarry'));
  if (s.market) builds.push(t('build.market'));
  if (s.townhall) builds.push(t('build.townhall'));
  if (s.windmill) builds.push(t('build.windmill'));
  if (s.granary) builds.push(t('build.granary'));
  if (s.wallsBuilt) builds.push(t('build.walls'));
  if (s.watchtowers.length) builds.push(`${t('build.watchtower')}×${s.watchtowers.length}`);
  const q = s.buildQueue[0];
  const progress = q ? Math.round(q.progress / q.need * 100) : 0;
  const fx = q ? `<div class="row"><span>${t('panel.building')}</span><b>${escapeHtml(t(`build.${q.type}`))} ${progress}%</b></div>
    <progress max="100" value="${progress}" aria-label="${t('panel.building')}"></progress>` : '';
  const KNOWN_EFFECTS = { drought: 1, flood: 1, blizzard: 1, plague: 1 };
  const effects = s.effects.length ? `<div class="note">${escapeHtml(t('panel.effects', { list: s.effects.map(e => KNOWN_EFFECTS[e.kind] ? t(`effect.${e.kind}`) : e.kind).join(getLang() === 'zh' ? '、' : ', ') }))}</div>` : '';
  const cultureKey = ({ wood: 'culture.wood', stone: 'culture.stone', adobe: 'culture.adobe', nordic: 'culture.nordic' })[s.cultureKey];
  const cultureLabel = cultureKey ? t('tag.culture', { v: t(cultureKey) }) : '';
  const markup = `
    <span class="tag">${t(`tag.${Math.min(3, s.devLevel)}`)} · ${t('tag.founded', { y: s.foundedDay <= 48 ? 1 : Math.floor((s.foundedDay - 1) / 48) + 1 })} · ${cultureLabel}</span>
    ${rows.map(r => `<div class="row"><span>${t(r[0])}</span><b>${escapeHtml(r[1])}</b></div>`).join('')}
    ${fx}
    <h4>${t('panel.builds')}</h4><div class="note">${builds.join(' · ') || t('panel.none')}</div>
    ${effects}`;
  if (selected.markup !== markup) {
    $('settleStats').innerHTML = markup;
    selected.markup = markup;
  }
  refreshCivicProjects(s);
}

function refreshCivicProjects(settlement) {
  const container = $('civicProjects');
  const id = settlement.id;
  for (const project of settlement.civicProjects()) {
    let button = container.querySelector(`[data-project="${project.type}"]`);
    if (!button) {
      const row = document.createElement('div');
      row.className = 'row civic-project';
      const label = document.createElement('span');
      label.textContent = t('build.' + project.type);
      label.title = t('project.' + project.type);
      button = document.createElement('button');
      button.type = 'button';
      button.className = 'tbtn';
      button.dataset.project = project.type;
      button.addEventListener('click', () => {
        const result = sim.sponsorProject(id, project.type);
        toast(result.msg);
        if (result.ok) {
          refreshSelectedSettlement();
          checkpoint(false);
        }
      });
      row.append(label, button);
      container.appendChild(row);
    }
    const action = t('project.' + project.status, project);
    if (button.textContent !== action) button.textContent = action;
    button.disabled = jumping || (project.status !== 'ready' && project.status !== 'queued');
  }
}

function setFollowAgent(id, notify = false) {
  const prev = followAgentId;
  followAgentId = id;
  if (id !== null) {
    const a = sim?.agents?.agents?.get(id);
    if (!a) { followAgentId = null; return; }
    scene3d.camGoal.dist = Math.min(scene3d.camGoal.dist, 30);
    if (notify) toast(t('toast.followOn', { name: a.name }));
  } else if (prev !== null && notify) {
    toast(t('toast.followOff'));
  }
  const btn = $('btnFollowAgent');
  if (btn && selected?.type === 'agent') {
    const active = followAgentId === selected.id;
    btn.classList.toggle('active', active);
    btn.textContent = t(active ? 'agent.following' : 'agent.follow');
  }
}

function selectAgent(id) {
  const a = sim.agents.agents.get(id);
  if (!a) return;
  if (followAgentId !== null && followAgentId !== id) setFollowAgent(null, false);
  selected = { type: 'agent', id };
  selectedAgent = a;
  const s = sim.settleById(a.settleId);
  const jobDef = t(`job.${a.job}`) || a.job;
  const stateName = a.state === 'work'
    ? t(`st.work.${a.job}`) || t('st.work')
    : t(`st.${a.state}`) || a.state;
  const armyName = a.data && a.data.army ? ' · ' + t('agent.army', { name: sim.nations.get(a.data.army.nationId)?.name || '' }) : '';
  const desc = a.job === 'soldier' ? t('agent.desc.soldier')
    : a.job === 'trader' ? t('agent.desc.trader')
    : a.job === 'child' ? t('agent.desc.child')
    : t('agent.desc.default');
  const isFollowing = followAgentId === id;
  $('infoBody').innerHTML = `
    <h3>${escapeHtml(a.name)}</h3>
    <span class="tag">${escapeHtml(jobDef)}${s ? ' · ' + escapeHtml(s.name) : ''}${escapeHtml(armyName)}</span>
    <div class="row"><span>${t('panel.status')}</span><b id="agState">${escapeHtml(stateName)}</b></div>
    <div class="row"><span>${t('panel.pos')}</span><b id="agPos">${Math.round(a.x)}, ${Math.round(a.z)}</b></div>
    <div class="row"><span>${t('panel.hp')}</span><b id="agHp">${Math.max(0, Math.round(a.hp * 10))}%</b></div>
    <div class="note">${desc}</div>
    <div class="agent-actions"><button id="btnFollowAgent" type="button" class="tbtn agent-follow${isFollowing ? ' active' : ''}">${t(isFollowing ? 'agent.following' : 'agent.follow')}</button></div>`;
  $('btnFollowAgent').addEventListener('click', () => {
    setFollowAgent(followAgentId === id ? null : id, true);
  });
  $('infoPanel').classList.remove('hidden');
}

function refreshSelectedAgentStats() {
  if (selected?.type !== 'agent' || $('infoPanel').classList.contains('hidden')) return;
  const a = sim.agents.agents.get(selected.id);
  if (!a) return;
  const stateName = a.state === 'work'
    ? t(`st.work.${a.job}`) || t('st.work')
    : t(`st.${a.state}`) || a.state;
  const stEl = $('agState'), posEl = $('agPos'), hpEl = $('agHp');
  if (stEl && stEl.textContent !== stateName) stEl.textContent = stateName;
  const posText = `${Math.round(a.x)}, ${Math.round(a.z)}`;
  if (posEl && posEl.textContent !== posText) posEl.textContent = posText;
  const hpText = `${Math.max(0, Math.round(a.hp * 10))}%`;
  if (hpEl && hpEl.textContent !== hpText) hpEl.textContent = hpText;
}

function deselect() {
  setFollowAgent(null, false);
  selected = null;
  selectedAgent = null;
  $('infoPanel').classList.add('hidden');
  SEL_RING.classList.add('hidden');
}

function updateSelRing() {
  if (!selected) return;
  const v = _selV;
  if (selected.type === 'agent') {
    const a = sim.agents.agents.get(selected.id);
    if (!a) { deselect(); return; }
    v.set(a.x, a.y + 1.1, a.z);
  } else {
    const s = sim.settleById(selected.id);
    if (!s) { deselect(); return; }
    v.set(s.x, s.g + 3, s.z);
  }
  v.project(scene3d.camera);
  if (v.z > 1) { SEL_RING.classList.add('hidden'); return; }
  const el = SEL_RING;
  el.classList.remove('hidden');
  const size = selected.type === 'settle' ? 42 : 26;
  el.style.width = el.style.height = size + 'px';
  el.style.left = `${(v.x * 0.5 + 0.5) * window.innerWidth - size / 2}px`;
  el.style.top = `${(-v.y * 0.5 + 0.5) * window.innerHeight - size / 2}px`;
}

// ---------- 点击拾取 & 施法落地 ----------
const _ray = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
scene3d.onUserPan = () => {
  if (followAgentId !== null) setFollowAgent(null, false);
};
scene3d.onRightClick = () => {
  if (castMode) setCastMode(null);
};
scene3d.onClick = (px, py, ev) => {
  if (!sim) return;
  _ndc.set((px / window.innerWidth) * 2 - 1, -(py / window.innerHeight) * 2 + 1);
  _ray.setFromCamera(_ndc, scene3d.camera);

  // 施法模式：精准点击地形位置施放神力
  if (castMode) {
    const hits = _ray.intersectObject(cm.group, true);
    let pt = hits.length ? hits[0].point : null;
    if (!pt && _ray.ray.intersectPlane(_castPlane, _castHit)) pt = _castHit;
    if (pt) {
      const ok = executePowerAt(castMode.act, pt.x, pt.z);
      refreshHistory();
      refreshNations();
      if (ok && !ev?.shiftKey) setCastMode(null);
    }
    return;
  }

  // 1) 村民
  const aid = characters.pick(_ray);
  if (aid !== null && aid !== undefined) {
    selectAgent(aid);
    return;
  }
  // 2) 地面 → 最近聚落
  const hits = _ray.intersectObject(cm.group, true);
  if (hits.length) {
    const p = hits[0].point;
    let best = null, bd = 30;
    for (const s of sim.settlements) {
      const d = Math.hypot(s.x - p.x, s.z - p.z);
      if (d < bd) { bd = d; best = s; }
    }
    if (best) { selectSettle(best.id); return; }
  }
  deselect();
};

// ---------- 历史 / 诸国总览 ----------
// E2：编年史类型过滤（'all' + history.add 实际使用的类型：war/build/trade/good/bad）
let histFilter = 'all';
function refreshHistory() {
  if (!sim) return;
  const el = $('histBody');
  const evs = [...sim.history.events].reverse();
  const shown = histFilter === 'all' ? evs : evs.filter(e => e.type === histFilter);
  if (historyTab === 'chronicle') {
    $('histCount').textContent = histFilter === 'all'
      ? t('hist.count', { n: shown.length })
      : t('hist.countFiltered', { a: shown.length, b: evs.length });
  }
  el.innerHTML = shown.slice(0, 120).map(e => {
    const cls = e.type === 'war' ? 'war' : e.type === 'good' ? 'good' : e.type === 'bad' ? 'bad'
      : e.type === 'build' ? 'build' : e.type === 'trade' ? 'trade' : '';
    return `<div class="hev ${cls}"><span class="y">${escapeHtml(t('hist.year', { y: e.year }))}</span><span class="t">${escapeHtml(evText(e))}</span></div>`;
  }).join('') || `<div class="hev"><span class="t dim-note">${t('hist.empty')}</span></div>`;
}

function refreshNations() {
  if (!sim) return;
  const body = $('nationsBody');
  if (!body) return;
  const byNation = new Map();
  for (const s of sim.settlements) {
    if (s.nationId < 0) continue;
    let list = byNation.get(s.nationId);
    if (!list) { list = []; byNation.set(s.nationId, list); }
    list.push(s);
  }
  const ranked = [];
  for (const n of sim.nations.list) {
    const members = byNation.get(n.id);
    if (!members || !members.length) continue;
    const pop = members.reduce((sum, s) => sum + s.pop, 0);
    const capital = sim.settleById(n.capitalId) || members.reduce((a, b) => (b.pop > a.pop ? b : a), members[0]);
    const enemies = [];
    for (const w of sim.nations.wars) {
      if (w.a === n.id || w.b === n.id) {
        const other = sim.nations.get(w.a === n.id ? w.b : w.a);
        if (other) enemies.push(other.name);
      }
    }
    ranked.push({ nation: n, members, pop, capital, enemies });
  }
  ranked.sort((a, b) => b.pop - a.pop || b.nation.techPoints - a.nation.techPoints || b.members.length - a.members.length);
  if (historyTab === 'nations') {
    $('histCount').textContent = t('nations.count', { n: ranked.length });
  }
  body.innerHTML = '';
  if (!ranked.length) {
    body.innerHTML = `<div class="hev"><span class="t dim-note">${t('nations.empty')}</span></div>`;
    return;
  }
  ranked.forEach((item, idx) => {
    const { nation, members, pop, capital, enemies } = item;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'nation-row';
    btn.title = t('nations.flyHint');
    const col = `#${nation.color.toString(16).padStart(6, '0')}`;
    const warHtml = enemies.length
      ? `<span class="nation-war">⚔ ${escapeHtml(t('nations.atWar', { enemies: enemies.join(', ') }))}</span>`
      : `<span class="nation-peace">${escapeHtml(t('nations.peace'))}</span>`;
    btn.innerHTML = `
      <div class="nation-top">
        <span class="nation-rank">#${idx + 1}</span>
        <span class="nation-swatch" style="background:${col}"></span>
        <span class="nation-name">${escapeHtml(nation.name)}</span>
        <span class="nation-era">${escapeHtml(t(`tech.${nation.tech}`))}</span>
      </div>
      <div class="nation-meta">
        <span>${escapeHtml(t('nations.pop', { n: Math.round(pop) }))}</span>
        <span>${escapeHtml(t('nations.settles', { n: members.length }))}</span>
        <span>${escapeHtml(t('nations.capital', { name: capital ? capital.name : t('row.none') }))}</span>
        ${warHtml}
      </div>`;
    btn.addEventListener('click', () => {
      if (!capital) return;
      setFollowAgent(null, false);
      scene3d.flyTo(capital.x, capital.z, 72);
      selectSettle(capital.id);
      $('historyPanel').classList.add('hidden');
    });
    body.appendChild(btn);
  });
}

function setHistoryTab(tab) {
  historyTab = tab === 'nations' ? 'nations' : 'chronicle';
  document.querySelectorAll('.hp-tab').forEach(btn => {
    const active = btn.dataset.tab === historyTab;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  $('chronicleView').classList.toggle('hidden', historyTab !== 'chronicle');
  $('nationsView').classList.toggle('hidden', historyTab !== 'nations');
  if (historyTab === 'chronicle') refreshHistory();
  else refreshNations();
}

document.querySelectorAll('.hp-tab').forEach(btn => {
  btn.addEventListener('click', () => setHistoryTab(btn.dataset.tab));
});

document.querySelectorAll('#histFilters button').forEach(b => {
  b.addEventListener('click', () => {
    histFilter = b.dataset.f;
    document.querySelectorAll('#histFilters button').forEach(x => x.classList.toggle('active', x === b));
    refreshHistory();
  });
});

$('btnHistory').addEventListener('click', () => {
  const panel = $('historyPanel');
  const open = panel.classList.contains('hidden') || historyTab !== 'chronicle';
  setHistoryTab('chronicle');
  panel.classList.toggle('hidden', !open);
});
$('btnNations').addEventListener('click', () => {
  const panel = $('historyPanel');
  const open = panel.classList.contains('hidden') || historyTab !== 'nations';
  setHistoryTab('nations');
  panel.classList.toggle('hidden', !open);
});
$('histClose').addEventListener('click', () => $('historyPanel').classList.add('hidden'));
$('btnHelp').addEventListener('click', () => $('helpPanel').classList.toggle('hidden'));
$('helpClose').addEventListener('click', () => $('helpPanel').classList.add('hidden'));
$('infoClose').addEventListener('click', deselect);

// ---------- 全屏宏观地图 ----------
let bigMapOpen = false;
let bigMapTimer = null;

function toggleBigMap(force) {
  const open = force !== undefined ? force : !bigMapOpen;
  if (open === bigMapOpen) return;
  bigMapOpen = open;
  $('bigMap').classList.toggle('hidden', !open);
  if (open) {
    // 首次打开：高清采样（1024²，后台进行，先以 512 渲染）
    if (!minimap._terrainBig) {
      $('bmSampling').classList.remove('hidden');
      minimap.ensureBigTerrain().then(() => $('bmSampling').classList.add('hidden'));
    }
    const cv = $('bigMapCanvas');
    const rect = cv.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(rect.width * dpr);
    cv.height = Math.round(rect.height * dpr);
    bigMapTimer = setInterval(() => {
      if (!sim) return;
      const cv2 = $('bigMapCanvas');
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      // 硬上限防反馈循环（clientWidth 异常时画布会指数膨胀直至 GPU 崩溃）
      const w = Math.min(1600, Math.max(300, Math.round((cv2.clientWidth || 800) * dpr)));
      if (cv2.width !== w && w <= 1600) { cv2.width = w; cv2.height = w; }
      $('bmDate').textContent = `${sim.clock.dateLabel()} · ${t(`weather.${sim.weather.stateAt(scene3d.cam.target.x, scene3d.cam.target.z, sim.clock.day)}`)}`;
      minimap.renderBig(cv2, sim, scene3d.cam.target.x, scene3d.cam.target.z);
    }, 400);
  } else if (bigMapTimer) {
    clearInterval(bigMapTimer);
    bigMapTimer = null;
  }
}
$('bmClose').addEventListener('click', () => toggleBigMap(false));
// E4：小地图 地形/政治 模式切换（阻止冒泡，避免触发 mapWrap 的展开大图）
function syncMapModeUi() {
  const btn = $('btnMapMode');
  const political = minimap.political;
  btn.classList.toggle('active', political);
  btn.title = t(political ? 'map.modePolitical' : 'map.modeTerrain');
  btn.textContent = t('map.politicalBtn');
  const hint = document.querySelector('.map-hint');
  if (hint) hint.textContent = t(political ? 'map.hintPolitical' : 'map.hint');
}
$('btnMapMode').addEventListener('click', (e) => {
  e.stopPropagation();
  minimap.toggleMode();
  syncMapModeUi();
  minimap.render(scene3d.cam.target.x, scene3d.cam.target.z, sim.settlements, sim.nations, sim.nations.wars, 0);
});
$('bigMapCanvas').addEventListener('click', (e) => {
  const rect = e.target.getBoundingClientRect();
  const fx = (e.clientX - rect.left) / rect.width;
  const fy = (e.clientY - rect.top) / rect.height;
  const wx = (fx - 0.5) * 10000, wz = (fy - 0.5) * 10000;
  scene3d.flyTo(wx, wz, Math.min(scene3d.camGoal.dist, 130));
  deselect();
});
$('btnMap').addEventListener('click', () => toggleBigMap());
$('mapWrap').addEventListener('click', (e) => {
  // 点小地图标题区域展开大图（画布本身已有跳转逻辑）
  if (e.target.tagName !== 'CANVAS') toggleBigMap();
});

// ---------- 时间控制 ----------
// 日照锁定：加速时太阳停驻（默认开，避免昼夜疯狂闪烁）
let sunLock = localStorage.getItem('tc-sunlock') !== '0';
let lockedHour = 10;

function isSunLocked() { return sunLock && sim && (sim.clock.speed > 4 || sim.jumping); }

function chooseSunHour() {
  const h = sim.clock.hour;
  lockedHour = (h >= 6.5 && h <= 18.5) ? h : 10;   // 夜间加速则停在上午
}

function setSpeed(v) {
  if (!sim) return;
  const wasLocked = isSunLocked();
  sim.clock.paused = false;
  sim.clock.speed = v;
  if (sunLock) {
    if (v > 4 && !wasLocked) chooseSunHour();
    if (v <= 4 && wasLocked) sim.clock.min = lockedHour * 60;  // 解锁时衔接真实时刻
  }
}

function togglePause() {
  if (!sim || jumping) return;
  sim.clock.paused = !sim.clock.paused;
  updateHUD();
  if (sim.clock.paused) checkpoint(false);
}

$('btnPause').addEventListener('click', togglePause);
document.querySelectorAll('.spd').forEach(b => {
  b.addEventListener('click', () => setSpeed(parseInt(b.dataset.spd)));
});

// 日照锁定开关
const btnSun = $('btnSun');
btnSun.classList.toggle('active', sunLock);
btnSun.addEventListener('click', () => {
  sunLock = !sunLock;
  localStorage.setItem('tc-sunlock', sunLock ? '1' : '0');
  btnSun.classList.toggle('active', sunLock);
  if (!sunLock && sim) sim.clock.min = lockedHour * 60;        // 解锁 → 衔接
  else if (sunLock && sim && sim.clock.speed > 4) chooseSunHour();
  toast(t(sunLock ? 'toast.sunlock' : 'toast.sunfree'));
});

// 时间跳跃
let jumping = false;
document.querySelectorAll('.jump').forEach(b => {
  b.addEventListener('click', async () => {
    if (!sim || jumping) return;
    const years = parseInt(b.dataset.jump);
    if (sunLock && sim.clock.speed > 4) { /* 已锁定则保持 */ }
    jumping = true;
    document.querySelectorAll('.jump').forEach(x => { x.disabled = true; x.classList.add('busy'); });
    toast(t('toast.evolve', { n: years }), 60000);
    const t0 = performance.now();
    let lastY = -1;
    await sim.jumpYears(years, (year, frac) => {
      if (year !== lastY) {
        lastY = year;
        $('toast').textContent = t('toast.evolveProgress', { n: years, y: year, p: Math.round(frac * 100) });
        $('toast').classList.remove('hidden');
      }
    });
    jumping = false;
    document.querySelectorAll('.jump').forEach(x => { x.disabled = false; x.classList.remove('busy'); });
    toast(t('toast.evolved', { date: sim.clock.dateLabel(), s: ((performance.now() - t0) / 1000).toFixed(1) }));
    refreshHistory();
    refreshSettleList();
  });
});
// ---------- 音频与拍照模式 ----------
function syncAudioUi() {
  const btn = $('btnAudio');
  if (!btn) return;
  const muted = sfx.muted;
  btn.classList.toggle('active', !muted);
  const label = t(muted ? 'tooltip.audioOff' : 'tooltip.audioOn');
  btn.title = label;
  btn.setAttribute('aria-label', label);
  const use = btn.querySelector('use');
  if (use) use.setAttribute('href', muted ? '#i-mute' : '#i-sound');
}
syncAudioUi();
$('btnAudio')?.addEventListener('click', () => {
  const muted = sfx.toggle();
  syncAudioUi();
  toast(t(muted ? 'toast.audioOff' : 'toast.audioOn'));
});

function toggleHudHidden(force) {
  const hidden = force !== undefined ? !!force : !document.body.classList.contains('hud-hidden');
  document.body.classList.toggle('hud-hidden', hidden);
  $('hudRestore').classList.toggle('hidden', !hidden);
  if (hidden && castMode) setCastMode(null);
}

function takeSnapshot() {
  sfx.unlock();
  sfx.playShutter();
  const flash = $('shutterFlash');
  if (flash) {
    flash.classList.remove('hidden');
    flash.style.animation = 'none';
    void flash.offsetWidth;
    flash.style.animation = '';
    setTimeout(() => flash.classList.add('hidden'), 280);
  }
  const url = scene3d.capturePNG();
  const a = document.createElement('a');
  a.href = url;
  a.download = `tiny-civ-${seedStr}-y${sim ? sim.clock.year : 1}.png`;
  a.click();
  toast(t('toast.snapshotSaved'));
}
$('btnPhoto')?.addEventListener('click', takeSnapshot);
$('btnHudRestore')?.addEventListener('click', () => toggleHudHidden(false));
$('btnHudSnap')?.addEventListener('click', takeSnapshot);

window.addEventListener('keydown', (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'Escape') {
    if (castMode) { setCastMode(null); return; }
    if (document.body.classList.contains('hud-hidden')) { toggleHudHidden(false); return; }
    if (bigMapOpen) toggleBigMap(false);
    for (const id of ['helpPanel', 'historyPanel', 'savePanel']) $(id).classList.add('hidden');
    return;
  }
  if (e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
  if ($('modePanel')?.open || $('worldModal')?.open) return;
  if ((e.code === 'Space' || e.code === 'Enter') && e.target.closest('button, summary')) return;
  if (e.code === 'F3') { e.preventDefault(); $('perfPanel').classList.toggle('is-visible'); layoutPanels(); }
  if (e.code === 'Space' && sim) {
    e.preventDefault();
    togglePause();
  }
  if (e.code in SPEED_KEYS && sim && !jumping) {
    setSpeed(SPEED_KEYS[e.code]);
    updateHUD();
  }
  if (e.code === 'KeyM') toggleBigMap();
  if (e.code === 'KeyH') toggleHudHidden();
  if (e.code === 'KeyP') takeSnapshot();
  if (e.code === 'KeyL') btnLite.click();
});

// ---------- 上帝工具 & 点击施法 ----------
function setCastMode(act) {
  if (!act || castMode?.act === act || !CAST_POWERS[act]) {
    castMode = null;
    document.body.classList.remove('cast-mode');
    $('castBanner').classList.add('hidden');
    document.querySelectorAll('.tp-sub button.casting').forEach(b => b.classList.remove('casting'));
    return;
  }
  castMode = { act, labelKey: CAST_POWERS[act] };
  document.body.classList.add('cast-mode');
  $('castText').textContent = t('cast.prompt', { power: t(castMode.labelKey) });
  $('castBanner').classList.remove('hidden');
  document.querySelectorAll('.tp-sub button').forEach(b => b.classList.toggle('casting', b.dataset.act === act));
}
$('castCancel')?.addEventListener('click', () => setCastMode(null));

function executePowerAt(act, tx, tz) {
  if (!sim) return false;
  switch (act) {
    case 'd-drought': {
      const ok = sim.godDisaster('drought', tx, tz);
      toast(ok ? t('toast.drought') : t('toast.noTarget'));
      return ok;
    }
    case 'd-flood': {
      const ok = sim.godDisaster('flood', tx, tz);
      toast(ok ? t('toast.flood') : t('toast.noTargetShort'));
      return ok;
    }
    case 'd-fire': {
      const ok = sim.godDisaster('fire', tx, tz);
      toast(ok ? t('toast.fire') : t('toast.noTargetShort'));
      return ok;
    }
    case 'd-blizzard': {
      const ok = sim.godDisaster('blizzard', tx, tz);
      toast(ok ? t('toast.blizzard') : t('toast.noTargetShort'));
      return ok;
    }
    case 'd-plague': {
      const ok = sim.godDisaster('plague', tx, tz);
      toast(ok ? t('toast.plague') : t('toast.noTargetShort'));
      return ok;
    }
    case 'd-meteor': {
      const r = sim.godMeteorStrike(tx, tz);
      toast(r.msg);
      if (r.ok) particles.spawnBurst(r.x, r.y + 1.5, r.z, 'meteor');
      return r.ok;
    }
    case 'b-settle': {
      const r = sim.godFoundSettlement(Math.round(tx), Math.round(tz));
      toast(r.msg);
      if (r.ok) refreshSettleList();
      return r.ok;
    }
    case 'b-forest': {
      const r = sim.godPlantForest(tx, tz);
      toast(r.msg);
      if (r.ok) sfx.playBless();
      return r.ok;
    }
    case 'b-food': {
      const r = sim.godBlessFood(tx, tz);
      toast(r.msg);
      if (r.ok) {
        particles.spawnBurst(tx, cm.groundAt(Math.round(tx), Math.round(tz)) + 2, tz, 'enlighten');
        sfx.playBless();
      }
      return r.ok;
    }
    case 'b-enlighten': {
      const r = sim.godEnlighten(tx, tz);
      toast(r.msg);
      if (r.ok) {
        particles.spawnBurst(r.x, r.y + 1, r.z, 'enlighten');
        if (selected?.type === 'settle' && selected.id === r.settle?.id) selectSettle(r.settle.id);
      }
      return r.ok;
    }
  }
  return false;
}

document.querySelectorAll('.tool').forEach(btn => {
  btn.addEventListener('click', () => {
    const sub = btn.nextElementSibling;
    document.querySelectorAll('.tp-sub').forEach(s => { if (s !== sub) s.classList.remove('open'); });
    sub.classList.toggle('open');
  });
});
document.querySelectorAll('.tp-sub button').forEach(btn => {
  btn.addEventListener('click', () => {
    if (!sim) return;
    const act = btn.dataset.act;
    if (CAST_POWERS[act]) {
      setCastMode(act);
      return;
    }
    setCastMode(null);
    switch (act) {
      case 'w-clear': sim.godWeather('clear', 3); toast(t('toast.clear')); break;
      case 'w-rain': sim.godWeather('rain', 2); toast(t('toast.rain')); break;
      case 'w-storm': sim.godWeather('storm', 1); toast(t('toast.storm')); sfx.playDisaster(); break;
      case 'w-snow': sim.godWeather('snow', 2); toast(t('toast.snow')); break;
      case 'w-fog': sim.godWeather('fog', 1); toast(t('toast.fog')); break;
      case 'b-rain-fert': {
        const r = sim.godFertile();
        toast(r.msg);
        sfx.playBless();
        break;
      }
    }
    refreshHistory();
  });
});

// ---------- 世界与种子弹窗 / 分享链接 ----------
async function copyWorldLink() {
  const shareUrl = new URL(worldURL(mode, seedStr), location.href).href;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(shareUrl);
      toast(t('toast.linkCopied'));
      return;
    }
  } catch { /* fallback below */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = shareUrl;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    toast(t(ok ? 'toast.linkCopied' : 'toast.linkCopyFail'));
  } catch {
    toast(t('toast.linkCopyFail'));
  }
}

function renderWorldModal() {
  const dialog = $('worldModal');
  if (!dialog) return;
  dialog.innerHTML = `
    <header class="mode-head">
      <h2 id="worldModalTitle">${escapeHtml(t('world.modalTitle'))}</h2>
      <button type="button" class="tbtn" id="wmClose">${escapeHtml(t('ui.close'))}</button>
    </header>
    <div class="wm-current">
      <div>
        <b>${escapeHtml(worldName(seedStr))}</b>
        <span>${escapeHtml(t('world.current'))} · Seed ${escapeHtml(seedStr)}</span>
      </div>
      <button type="button" class="tbtn" id="wmCopyLink">${escapeHtml(t('world.copyLink'))}</button>
    </div>
    <div class="wm-section">${escapeHtml(t('world.featured'))}</div>
    <div class="wm-presets">
      ${FEATURED_WORLDS.map(w => `
        <button type="button" class="wm-preset${seedStr === w.seed ? ' active' : ''}" data-seed="${escapeHtml(w.seed)}">
          <div>
            <b>${escapeHtml(t(`world.preset.${w.id}.name`))}</b>
            <small>${escapeHtml(t(`world.preset.${w.id}.desc`))}</small>
          </div>
          <span class="wm-seed">${escapeHtml(w.seed)}</span>
        </button>`).join('')}
    </div>
    <div class="wm-section">${escapeHtml(t('world.custom'))}</div>
    <form id="wmForm" class="wm-form">
      <input id="wmSeedInput" type="text" maxlength="64" placeholder="${escapeHtml(t('world.customPlaceholder'))}" value="" autocomplete="off" />
      <button type="button" class="tbtn" id="wmRandom">${escapeHtml(t('world.random'))}</button>
      <button type="submit" class="tbtn active">${escapeHtml(t('world.enter'))}</button>
    </form>
    <p class="wm-note">${escapeHtml(t('world.note'))}</p>`;

  dialog.querySelector('#wmClose').addEventListener('click', () => dialog.close());
  dialog.querySelector('#wmCopyLink').addEventListener('click', () => copyWorldLink());
  dialog.querySelectorAll('.wm-preset').forEach(btn => {
    btn.addEventListener('click', () => {
      const nextSeed = btn.dataset.seed;
      dialog.close();
      openWorldWithAutosave(nextSeed);
    });
  });
  const input = dialog.querySelector('#wmSeedInput');
  dialog.querySelector('#wmRandom').addEventListener('click', () => {
    input.value = String((Math.random() * 1e9) | 0);
    input.focus();
  });
  dialog.querySelector('#wmForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const cleaned = input.value.trim() || String((Math.random() * 1e9) | 0);
    dialog.close();
    openWorldWithAutosave(cleaned);
  });
}

function openWorldModal() {
  const dialog = $('worldModal');
  if (!dialog) return;
  renderWorldModal();
  if (!dialog.open) dialog.showModal();
  dialog.querySelector('#wmSeedInput')?.focus();
}

$('btnRename').addEventListener('click', openWorldModal);
$('btnShare')?.addEventListener('click', copyWorldLink);

const refreshLobby = installLobby(mode, () => sim, async () => {
  if (jumping) return 'liftWait';
  const slot = worldSlot('campaign', 'autosave');
  if (!await writeStoredWorld(slot, groundSnapshot(), saved => !saved)) return 'campaignExists';
  location.href = worldURL('campaign', seedStr);
}, async () => {
  if (jumping) return 'liftWait';
  if (!confirm(phrase('liftCheck'))) return '';
  if (autoSaveProtection && !confirm(phrase('replaceAuto'))) return '';
  const previousProtection = autoSaveProtection;
  autoSaveProtection = 'navigating';
  try {
    const written = await saveWorld('autosave', launchCampaign(groundSnapshot()), previousProtection ? undefined : matchesGroundCampaign);
    if (!written) { autoSaveProtection = 'otherSeed'; return 'campaignExists'; }
  }
  catch (error) { autoSaveProtection = previousProtection; throw error; }
  location.href = worldURL('campaign', seedStr);
});

// ---------- 存档（E1：多槽位存档管理） ----------
function slotLabel(slot) {
  if (slot === 'autosave') return t('slot.autosave');
  const i = MANUAL_SLOTS.indexOf(slot);
  return i >= 0 ? t('slot.named', { n: i + 1 }) : slot;
}

function groundSnapshot() {
  if (!sim || jumping) throw new Error(t('slot.wait'));
  return {
    v: 3,
    seed: seedStr,
    sim: sim.serialize(),
    journal: serializeJournal(cm.journal),
    cam: {
      x: scene3d.cam.target.x, y: scene3d.cam.target.y, z: scene3d.cam.target.z,
      dist: scene3d.cam.dist, yaw: scene3d.cam.yaw, pitch: scene3d.cam.pitch,
    },
    savedAt: Date.now(),
  };
}

function matchesGroundCampaign(record) {
  return !record || (record.seed === seedStr && !isSpaceSave(record));
}

async function doSave(slot, allowOverwrite = false) {
  if (autoSaveProtection === 'navigating') throw new Error(t('slot.wait'));
  const guard = slot === 'autosave' && mode === 'campaign' && !allowOverwrite ? matchesGroundCampaign : undefined;
  if (!await saveWorld(slot, groundSnapshot(), guard)) {
    autoSaveProtection = 'otherSeed';
    throw new Error(phrase('campaignExists'));
  }
  if (slot === 'autosave') {
    if (consumeManualLoad) {
      const url = new URL(location.href);
      url.searchParams.delete('load');
      history.replaceState(null, '', url);
      consumeManualLoad = false;
    }
  }
  if (slot !== 'autosave') toast(t('slot.saved', { slot: slotLabel(slot) }));
}

function checkpoint(notify, allowOverwrite = false) {
  if (!sim || jumping || autoSaveProtection) return;
  doSave('autosave', allowOverwrite).catch(error => {
    if (notify) toast(t('slot.saveFailed') + error.message);
  });
}

function mkSlotBtn(label, onClick) {
  const b = document.createElement('button');
  b.textContent = label;
  b.addEventListener('click', onClick);
  return b;
}

// 从槽位读取：整页跳转到 ?seed=<seed>&load=<slot>，启动流程会从该槽位恢复
async function loadFromSlot(slot) {
  try {
    const data = decodeModeSave(await loadWorld(slot));
    let message = data.seed === seedStr
      ? t('slot.confirmLoad', { slot: slotLabel(slot) })
      : t('slot.otherWorld', { name: worldName(data.seed), seed: data.seed });
    if (slot !== 'autosave') message += '\n' + t('slot.loadReplacesAuto');
    if (confirm(message)) openWorldWithAutosave(data.seed, slot);
  } catch (error) {
    toast(t('slot.loadFailed') + error.message);
  }
}

async function renderSavePanel() {
  const body = $('saveBody');
  body.textContent = t('slot.loading');
  let rows;
  try { rows = await listWorlds(); } catch (e) { body.textContent = t('slot.listFailed') + e.message; return; }
  const bySlot = new Map(rows.map(r => [r.slot, r]));
  body.innerHTML = '';
  for (const slot of ['autosave', ...MANUAL_SLOTS]) {
    const rec = bySlot.get(slot);
    const has = !!(rec && rec.seed !== null && rec.seed !== undefined);
    const row = document.createElement('div');
    row.className = 'save-slot' + (has ? '' : ' empty');
    const info = document.createElement('div');
    info.className = 'si';
    if (has) {
      const d = rec.savedAt ? new Date(rec.savedAt) : null;
      info.innerHTML = `<b>${slotLabel(slot)}${slot === 'autosave' ? t('slot.every3') : ''}</b>`
        + `<span>${rec.v === 4 ? phrase('title') : worldName(String(rec.seed))} · Seed ${escapeHtml(rec.seed)}</span>`
        + `<span>${d ? d.toLocaleString() : ''}</span>`;
    } else {
      info.innerHTML = `<b>${slotLabel(slot)}</b><span>${t('slot.empty')}</span>`;
    }
    row.appendChild(info);
    if (slot === 'autosave') {
      row.appendChild(mkSlotBtn(t('slot.saveNow'), () => {
        if (autoSaveProtection === 'navigating') return;
        if (autoSaveProtection && !confirm(t(autoSaveProtection === 'otherSeed' ? 'slot.overwriteOther' : 'slot.overwriteInvalid'))) return;
        doSave(slot, !!autoSaveProtection).then(() => {
          if (autoSaveProtection !== 'navigating') autoSaveProtection = null;
          toast(t('slot.saved', { slot: slotLabel(slot) }));
          return renderSavePanel();
        }).catch(e => toast(t('slot.saveFailed') + e.message));
      }));
    } else {
      row.appendChild(mkSlotBtn(t('btn.save'), () => { doSave(slot).then(renderSavePanel).catch(e => toast(t('slot.saveFailed') + e.message)); }));
    }
    if (has) {
      row.appendChild(mkSlotBtn(t('btn.load'), () => loadFromSlot(slot)));
      // E5：文件备份 —— 导出为 .json（可跨浏览器迁移 / 分享世界）
      row.appendChild(mkSlotBtn(t('btn.export'), () => { doExport(slot).catch(e => toast(t('slot.exportFailed') + e.message)); }));
      // E5：删除槽位（自动存档保留作为安全网，不提供删除）
      if (slot !== 'autosave') {
        row.appendChild(mkSlotBtn(t('btn.delete'), () => {
          if (!confirm(t('slot.deleteConfirm', { slot: slotLabel(slot) }))) return;
          deleteWorld(slot)
            .then(() => { toast(t('slot.deleted', { slot: slotLabel(slot) })); return renderSavePanel(); })
            .catch(e => toast(t('slot.deleteFailed') + e.message));
        }));
      }
    }
    body.appendChild(row);
  }
  // E5：从 .json 文件导入存档（优先落入第一个空槽位）
  const importRow = document.createElement('div');
  importRow.className = 'save-slot empty';
  const hint = document.createElement('div');
  hint.className = 'si';
  hint.innerHTML = `<b>${t('slot.importTitle')}</b><span>${t('slot.importHint')}</span>`;
  importRow.appendChild(hint);
  importRow.appendChild(mkSlotBtn(t('slot.importBtn'), importSaveFile));
  body.appendChild(importRow);
}

// E5：把槽位内容下载为 .json 文件
async function doExport(slot) {
  const data = await loadWorld(slot);
  if (!data) { toast(t('slot.isEmpty')); return; }
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const d = data.savedAt ? new Date(data.savedAt) : new Date();
  const ts = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  a.href = url;
  a.download = `tiny-civ-${slot}-${data.seed ?? 'unknown'}-${ts}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
  toast(t('slot.exported', { slot: slotLabel(slot), file: a.download }));
}

// E5：导入 .json 存档文件，校验后写入第一个空槽位（全满时询问覆盖存档槽 1）
function importSaveFile() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.onchange = async () => {
    const file = input.files && input.files[0];
    if (!file) return;
    let data;
    try { data = JSON.parse(await file.text()); }
    catch (e) { toast(t('slot.importBadJson')); return; }
    try { decodeModeSave(data); }
    catch (error) { toast(t('slot.importFailed') + error.message); return; }
    let target = null;
    try {
      const rows = await listWorlds();
      const bySlot = new Map(rows.map(r => [r.slot, r]));
      target = MANUAL_SLOTS.find(s => {
        const r = bySlot.get(s);
        return !r || r.seed === null || r.seed === undefined;
      }) || null;
    } catch (e) { /* 列表读取失败则走覆盖确认 */ }
    if (!target && !confirm(t('slot.slotsFull'))) return;
    if (!target) target = MANUAL_SLOTS[0];
    try {
      await saveWorld(target, data);
      toast(t('slot.imported', { slot: slotLabel(target), name: worldName(data.seed), seed: data.seed }));
      renderSavePanel();
    } catch (e) { toast(t('slot.importFailed') + e.message); }
  };
  input.click();
}

function toggleSavePanel(force) {
  const panel = $('savePanel');
  const open = force !== undefined ? force : panel.classList.contains('hidden');
  panel.classList.toggle('hidden', !open);
  if (open) renderSavePanel();
}
$('btnSave').addEventListener('click', () => toggleSavePanel());
$('saveClose').addEventListener('click', () => toggleSavePanel(false));

// ---------- 启动 ----------
boot().catch((e) => {
  console.error(e);
  setProgress(t('boot.failed') + e.message, 1);
});

// 调试句柄
window.__app = {
  get sim() { return sim; },
  get cm() { return cm; },
  scene3d, characters,
  selectSettle, seedStr,
};
