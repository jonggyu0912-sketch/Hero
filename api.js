import { GOD_TIERS, WORLD_GENRES, MASTER_SYSTEM_PROMPT } from './data.js';

const KEY_CFG  = 'pantheon_api_config_v1';
const KEY_SAVE = 'pantheon_save_v1';
const KEY_BAK  = 'pantheon_backup_prev_v1';
const KEY_SFX  = 'pantheon_sfx_v1';

const BT3 = String.fromCharCode(96).repeat(3);
const RE_FENCE_START = new RegExp('^' + BT3 + '(?:json)?\\s*', 'i');
const RE_FENCE_END   = new RegExp('\\s*' + BT3 + '$');

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const godCfg = tier => GOD_TIERS[clamp((Number(tier) || 1) - 1, 0, GOD_TIERS.length - 1)];

/* =========================================================
 * 1. API Configuration
 * ========================================================= */
export function defaultConfig() {
  return {
    key: '',
    model: 'gemini-3.5-flash-lite',
    customModel: '',
    thinkingLevel: 'low',
    splitHi: false,
    hiModel: 'gemini-helium'
  };
}

export function loadConfig() {
  try {
    return Object.assign(defaultConfig(), JSON.parse(localStorage.getItem(KEY_CFG) || '{}'));
  } catch {
    return defaultConfig();
  }
}

export function saveConfig(cfg) {
  const clean = Object.assign(defaultConfig(), cfg || {});
  try { localStorage.setItem(KEY_CFG, JSON.stringify(clean)); } catch {}
  return clean;
}

export function getActiveModel(cfg, isHigh = false) {
  if (isHigh && cfg.splitHi && cfg.hiModel) return cfg.hiModel;
  return cfg.model === 'custom'
    ? ((cfg.customModel || '').trim() || 'gemini-3.5-flash-lite')
    : (cfg.model || 'gemini-3.5-flash-lite');
}

/* =========================================================
 * 2. Game State Persistence & Legacy Save Migration
 * ========================================================= */
export function createDefaultState() {
  const now = new Date().toISOString();
  return {
    schemaVersion: '4.0.1',
    meta: { createdAt: now, updatedAt: now, totalRuns: 0, apiCallCount: 0 },
    god: {
      tier: 1, xp: 0, dp: 120, maxDp: 300,
      unlockedDimTier: 1, defeatedRivals: 0,
      statsLog: { idle: 0, help: 0, smite: 0, miracle: 0 },
      stolenPowers: [], freeReroll: 0, finalBossCleared: false
    },
    activeRun: createEmptyRun(),
    pantheon: [],
    relics: [],
    holyWar: { phase: 'SCOUTING', selectedRivalId: null, availableRivals: [], currentWar: null },
    dimensionArchive: [],
    rivalGrudges: [],
    pendingTransaction: null
  };
}

export function createEmptyRun() {
  return {
    phase: 'IDLE',
    dimension: null,
    candidates: [],
    selectedCandidateIdx: null,
    blessingOptions: [],
    blessing: null,
    hiddenVessel: null,
    heroLedger: null,
    metrics: null,
    availableLegacies: [],
    worldMentor: null,
    spiritMentorId: null,
    spiritSchismId: null,
    activeBait: null,
    activeTrial: null,
    turnLogs: [],
    currentChoices: [],
    pendingDeathChoice: null,
    pendingFinalization: null,
    prevSnapshot: null,
    possessUsed: false
  };
}

function normalizeArtifact(item, idx = 0) {
  if (!item) return null;
  if (typeof item === 'string') {
    const clean = item.trim();
    if (!clean) return null;
    const isRelic = clean.startsWith('[이계]');
    return {
      id: `art_m_${idx}_${clean.slice(0, 6)}`,
      name: clean,
      type: isRelic ? 'RELIC' : 'WEAPON',
      effectDesc: isRelic ? '타 차원의 이질적 힘' : '전투력 및 위기 돌파 보정',
      costNote: '',
      used: false
    };
  }
  return Object.assign({
    id: `art_${Date.now().toString(36)}_${idx}`,
    name: '미상의 기연',
    type: 'WEAPON',
    effectDesc: '실전 전투력 보정',
    costNote: '',
    used: false
  }, item);
}

function normalizeFinalization(pf, ar) {
  if (!pf || typeof pf !== 'object' || pf.ready) return pf;
  const m = pf.meta || {};
  const h = ar.heroLedger;
  const dm = ar.dimension;
  const met = ar.metrics;

  const meta = {
    heroName:    m.heroName ?? m.hName ?? h?.name ?? '무명 용사',
    dimName:     m.dimName ?? dm?.name ?? '미상 차원',
    age:         Number(m.age ?? pf.deathRecord?.deathAge ?? h?.age ?? 50),
    year:        Number(m.year ?? m.yr ?? pf.deathRecord?.deathYear ?? dm?.currentYear ?? 1000),
    lScore:      Number(m.lScore ?? m.lSc ?? 500),
    grade:       m.grade ?? m.g ?? 'C',
    gradeTitle:  m.gradeTitle ?? m.gT ?? m.gt ?? '호걸',
    authCount:   Number(m.authCount ?? m.auC ?? m.auCnt ?? (pf.authorities?.length || 1)),
    dpReward:    Number(m.dpReward ?? m.dpR ?? 110),
    combatStyle: m.combatStyle ?? m.st ?? m.cSt ?? '불굴',
    loyalty:     m.loyalty ?? m.loy ?? m.loyaltyTier ?? '계약',
    histImpact:  Number(m.histImpact ?? m.imp ?? met?.histImpact ?? 300),
    mDim:        Number(m.mDim ?? 1.0),
    effPure:     Number(m.effPure ?? m.effP ?? m.pureScore ?? m.pure ?? met?.pureScore ?? 1.0),
    bEnd:        Number(m.bEnd ?? 60),
    realmName:   m.realmName ?? m.rN ?? m.rNm ?? dm?.realmStages?.[h?.realmIdx || 0] ?? '-',
    worldRank:   m.worldRank ?? '일국의 강자',
    triggers:    Array.isArray(m.triggers) && m.triggers.length ? m.triggers : ['OPEN', 'DYING', 'INHERIT', 'LAST_STAND']
  };

  return {
    ...pf,
    meta,
    epithet: pf.epithet || `${meta.dimName}의 영웅`,
    deathRecord: Object.assign({ deathAge: meta.age, deathYear: meta.year, deathScene: '', lastWords: '' }, pf.deathRecord || {}),
    dimensionAftermath: Object.assign({ aftermathYear: meta.year + 100, historicalVerdict: '' }, pf.dimensionAftermath || {}),
    pantheonArrival: Object.assign({ primeAppearance: '', firstMonologueToGod: '' }, pf.pantheonArrival || {}),
    valueTags: Array.isArray(pf.valueTags) ? pf.valueTags : [],
    authorities: Array.isArray(pf.authorities) ? pf.authorities : []
  };
}

export function sanitizeState(raw) {
  const base = createDefaultState();
  if (!raw || typeof raw !== 'object') return base;

  const s = Object.assign(base, raw);
  s.meta = Object.assign(base.meta, raw.meta || {});
  s.god  = Object.assign(base.god, raw.god || {});
  s.god.tier = clamp(Number(s.god.tier) || 1, 1, 6);
  s.god.maxDp = godCfg(s.god.tier).maxDp;
  s.god.dp = clamp(Math.round(Number(s.god.dp) || 0), 0, s.god.maxDp);
  s.god.unlockedDimTier = clamp(Number(s.god.unlockedDimTier) || s.god.tier, 1, 5);
  s.god.statsLog = Object.assign({ idle: 0, help: 0, smite: 0, miracle: 0 }, s.god.statsLog || {});
  if (!Array.isArray(s.god.stolenPowers)) s.god.stolenPowers = [];

  s.activeRun = Object.assign(createEmptyRun(), raw.activeRun || {});
  if (!Array.isArray(s.activeRun.availableLegacies)) s.activeRun.availableLegacies = [];

  s.activeRun.turnLogs = (Array.isArray(s.activeRun.turnLogs) ? s.activeRun.turnLogs : []).map(l => {
    const out = {
      ...l,
      nar: l.nar ?? l.narrative ?? '',
      mono: l.mono ?? l.monologue ?? '',
      year: Number(l.year ?? l.yr ?? 1000),
      dpGain: Number(l.dpGain ?? l.dpG ?? 0),
      dec: l.dec ?? l.decision ?? l.choice ?? ''
    };
    if (out.intvRep && !out.intvRep.name) {
      out.intvRep = { ...out.intvRep, name: out.intvRep.n || out.intvRep.typeName || '신적 개입' };
    }
    return out;
  });

  if (s.activeRun.metrics) {
    const m = s.activeRun.metrics;
    m.pureScore = Number(m.pureScore ?? 1.0);
    m.histImpact = Number(m.histImpact ?? 0);
    m.turnCount = Number(m.turnCount ?? 0);
    m.miracleCount = Number(m.miracleCount ?? 0);
    m.consecutiveIdleTurns = Number(m.consecutiveIdleTurns ?? 0);
    m.breakPity = Number(m.breakPity ?? 0);
    if (!m.styleScores) m.styleScores = { 패왕: 0, 책사: 0, 불굴: 0, 기습: 0, 이단: 0 };
  }

  if (s.activeRun.dimension) {
    const dm = s.activeRun.dimension;
    const gMatch = WORLD_GENRES.find(g => g.name === dm.worldGenre) || WORLD_GENRES[0];
    if (!Array.isArray(dm.realmStages) || dm.realmStages.length < 4) dm.realmStages = [...gMatch.realms];
    if (!Array.isArray(dm.realmFeats)  || dm.realmFeats.length < 4)  dm.realmFeats  = [...gMatch.feats];
    if (!dm.worldCrisis) {
      dm.worldCrisis = { name: '심연의 대재앙', desc: '세계를 잠식하는 거대 위협', progress: 0, erosion: 0, resolved: false, ruined: false, resolvedBy: '' };
    }
    if (dm.worldCrisis.erosion == null) dm.worldCrisis.erosion = 0;
    if (!dm.fate) dm.fate = dm.worldCrisis.resolved ? 'GOLDEN' : dm.worldCrisis.ruined ? 'RUINED' : 'ACTIVE';
    if (!Array.isArray(dm.orgs)) dm.orgs = [];
  }

  if (s.activeRun.heroLedger) {
    const h = s.activeRun.heroLedger;
    h.artifacts = (Array.isArray(h.artifacts) ? h.artifacts : []).map((a, i) => normalizeArtifact(a, i)).filter(Boolean);
    if (!Array.isArray(h.inheritedLegacies)) h.inheritedLegacies = [];
    if (!Array.isArray(h.physicalState)) h.physicalState = [];
    if (!Array.isArray(h.relationships)) h.relationships = [];
    if (!Array.isArray(h.keyHistorySummary)) h.keyHistorySummary = [];
    if (h.realmIdx == null) h.realmIdx = 0;
    if (!h.signatureMove) h.signatureMove = { name: '기초 실전술', tier: 1, desc: '살아남기 위해 익힌 기본기' };
    if (!h.personality) {
      h.personality = { temp: '쾌락주의 한량', tempDesc: '', desire: '자유', speech: '짧은 단문', quirk: '고집', godAtt: '거래형', godAttDesc: '', arc: ['쾌락주의 한량'] };
    }
    if (!Array.isArray(h.personality.arc)) h.personality.arc = [h.personality.temp || '미상'];
  }

  if (s.activeRun.phase === 'FINALIZING' && s.activeRun.pendingFinalization) {
    s.activeRun.pendingFinalization = normalizeFinalization(s.activeRun.pendingFinalization, s.activeRun);
  }

  if (s.activeRun.phase === 'OBSERVING' && !s.activeRun.pendingDeathChoice && !s.activeRun.pendingFinalization && (!s.activeRun.currentChoices || !s.activeRun.currentChoices.length)) {
    s.activeRun.pendingFinalization = { ready: true };
  }

  const triggers = ['OPEN', 'DYING', 'INHERIT', 'LAST_STAND'];
  s.pantheon = Array.isArray(raw.pantheon) ? raw.pantheon.map((h, idx) => {
    const out = Object.assign({
      injuryTurns: 0, valueTags: [], authorities: [], artifacts: [], inheritedLegacies: [],
      chronicleSummary: [], record: { wins: 0, losses: 0 }, realmName: '-',
      signatureMove: null, mentorId: null, schismId: null, crossMentor: false, equippedRelicId: null
    }, h);
    out.pureScore = Number(out.pureScore ?? 1.0);
    out.lScore = Number(out.lScore ?? 0);
    out.artifacts = (out.artifacts || []).map((a, i) => normalizeArtifact(a, i)).filter(Boolean);
    out.authorities = (out.authorities || []).map((au, i) => Object.assign({ trigger: triggers[(idx + i) % 4] }, au));
    return out;
  }) : [];

  s.relics = Array.isArray(raw.relics) ? raw.relics : [];
  s.holyWar = Object.assign(base.holyWar, raw.holyWar || {});
  if (!Array.isArray(s.holyWar.availableRivals)) s.holyWar.availableRivals = [];

  s.dimensionArchive = Array.isArray(raw.dimensionArchive) ? raw.dimensionArchive.map(a => {
    const gMatch = WORLD_GENRES.find(g => g.name === a.worldGenre) || WORLD_GENRES[0];
    return Object.assign({
      worldGenre: gMatch.name, powerSystem: gMatch.power, calendarName: '역년', culturalTone: '연대기',
      latestYear: 1000, realmStages: [...gMatch.realms], realmFeats: [...gMatch.feats],
      worldCrisis: null, fate: 'ACTIVE', orgs: [], factions: [], heroes: [], legacies: []
    }, a);
  }) : [];

  s.rivalGrudges = Array.isArray(raw.rivalGrudges) ? raw.rivalGrudges : [];
  return s;
}

export function loadState() {
  try {
    const raw = localStorage.getItem(KEY_SAVE);
    return raw ? sanitizeState(JSON.parse(raw)) : createDefaultState();
  } catch {
    return createDefaultState();
  }
}

export function saveState(state) {
  try {
    const prev = localStorage.getItem(KEY_SAVE);
    if (prev) localStorage.setItem(KEY_BAK, prev);
    state.meta.updatedAt = new Date().toISOString();
    localStorage.setItem(KEY_SAVE, JSON.stringify(state));
  } catch (e) {
    console.error('saveState failed:', e);
  }
}

export function loadBackupState() {
  const raw = localStorage.getItem(KEY_BAK);
  if (!raw) return null;
  return sanitizeState(JSON.parse(raw));
}

export function parseImportText(text) {
  const parsed = JSON.parse(text);
  if (!parsed || !parsed.schemaVersion || !parsed.god || !Array.isArray(parsed.pantheon)) {
    throw new Error('올바른 만신전 연대기 세이브 JSON 형식이 아닙니다.');
  }
  return sanitizeState(parsed);
}

/* =========================================================
 * 3. Gemini API Communication (Robust + 400 Thinking Fallback)
 * ========================================================= */
export function extractJson(raw) {
  let txt = String(raw || '').trim().replace(RE_FENCE_START, '').replace(RE_FENCE_END, '').trim();
  const s = txt.indexOf('{');
  const e = txt.lastIndexOf('}');
  if (s >= 0 && e > s) txt = txt.slice(s, e + 1);
  return JSON.parse(txt.replace(/,\s*([}\]])/g, '$1'));
}

async function callGeminiOnce(cfg, prompt, isHigh, extraHint = '', disableThink = false) {
  const apiKey = (cfg.key || '').trim();
  if (!apiKey) throw { code: 'NO_KEY', msg: 'API 키가 설정되지 않았습니다.' };

  const model = getActiveModel(cfg, isHigh);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const generationConfig = { responseMimeType: 'application/json', maxOutputTokens: 8192 };

  if (!disableThink && cfg.thinkingLevel && cfg.thinkingLevel !== 'off') {
    generationConfig.thinkingConfig = { thinkingLevel: cfg.thinkingLevel };
  }

  const body = {
    systemInstruction: { parts: [{ text: MASTER_SYSTEM_PROMPT + (extraHint ? '\n' + extraHint : '') }] },
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig
  };

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 28000);

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal
    });
    clearTimeout(timer);
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      const msg = data?.error?.message || `HTTP ${res.status}`;
      if (res.status === 400 && !disableThink && /thinking/i.test(msg)) {
        return callGeminiOnce(cfg, prompt, isHigh, extraHint, true);
      }
      throw { code: res.status, msg };
    }

    const cand = data.candidates?.[0];
    if (!cand) throw { code: 'SAFETY', msg: '응답 후보가 비어있습니다.' };
    if (cand.finishReason === 'SAFETY' || cand.finishReason === 'RECITATION') {
      throw { code: 'SAFETY', msg: `안전 필터 차단 (${cand.finishReason})` };
    }

    const text = (cand.content?.parts || []).filter(p => !p.thought && p.text).map(p => p.text).join('');
    try {
      return extractJson(text);
    } catch {
      throw { code: 'PARSE', msg: 'JSON 파싱 실패' };
    }
  } catch (err) {
    clearTimeout(timer);
    if (err.name === 'AbortError') throw { code: 'TIMEOUT', msg: '응답 시간 초과 (28초)' };
    if (err.code) throw err;
    throw { code: 'NET', msg: err.message || '네트워크 오류' };
  }
}

export async function callGeminiRobust(cfg, prompt, { isHigh = false, validator = null, onStatus = null, onCallCount = null } = {}) {
  let lastErr = null;
  for (let i = 0; i < 4; i++) {
    try {
      onStatus?.(`통신중 (${i + 1})`, 'busy');
      const hint = lastErr?.code === 'SAFETY'
        ? '[우회 지시] 잔혹·선정 묘사를 배제하고 건조한 연대기 사서 문체로 결과만 기록하십시오.'
        : lastErr?.code === 'PARSE'
          ? `[자가 교정] 이전 응답의 JSON 구문이 깨졌습니다(${lastErr.msg}). 반드시 유효한 단일 JSON 객체만 출력하십시오.`
          : '';
      const obj = await callGeminiOnce(cfg, prompt, isHigh, hint);
      onCallCount?.();
      if (validator && !validator(obj)) throw { code: 'PARSE', msg: '필수 스키마 필드 누락' };
      onStatus?.('대기', 'ok');
      return obj;
    } catch (e) {
      lastErr = e;
      if (['NO_KEY', 400, 401, 403, 404].includes(e.code)) break;
      if (e.code === 429 && i < 3) {
        const ms = 2000 * Math.pow(2, i) + Math.random() * 400;
        onStatus?.(`한도대기 (${Math.round(ms / 1000)}s)`, 'busy');
        await new Promise(r => setTimeout(r, ms));
        continue;
      }
      if (([500, 503, 'NET', 'TIMEOUT', 'PARSE', 'SAFETY'].includes(e.code)) && i < 1) {
        onStatus?.('재시도 중...', 'busy');
        await new Promise(r => setTimeout(r, 1800));
        continue;
      }
      break;
    }
  }
  onStatus?.('오류', 'err');
  throw lastErr;
}

/* =========================================================
 * 4. Procedural Web Audio SFX Engine
 * ========================================================= */
export const SFX = {
  _ctx: null,
  enabled: (() => {
    try { return localStorage.getItem(KEY_SFX) !== 'off'; } catch { return true; }
  })(),

  toggle() {
    this.enabled = !this.enabled;
    try { localStorage.setItem(KEY_SFX, this.enabled ? 'on' : 'off'); } catch {}
    if (this.enabled) this.play('click');
    return this.enabled;
  },

  _ensure() {
    if (!this.enabled) return null;
    try {
      if (!this._ctx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return null;
        this._ctx = new Ctx();
      }
      if (this._ctx.state === 'suspended') this._ctx.resume();
      return this._ctx;
    } catch {
      return null;
    }
  },

  _tone(ctx, freq, endFreq, dur, type = 'triangle', gainVal = 0.08, delay = 0) {
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gainVal, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  },

  play(kind) {
    const ctx = this._ensure();
    if (!ctx) return;
    if (kind === 'click') {
      this._tone(ctx, 210, 95, 0.055, 'triangle', 0.07);
    } else if (kind === 'turn') {
      this._tone(ctx, 180, 260, 0.09, 'sine', 0.05);
      this._tone(ctx, 270, 220, 0.11, 'triangle', 0.04, 0.05);
    } else if (kind === 'break_ok') {
      this._tone(ctx, 330, 330, 0.35, 'triangle', 0.09, 0);
      this._tone(ctx, 495, 495, 0.45, 'triangle', 0.08, 0.09);
      this._tone(ctx, 660, 660, 0.65, 'sine', 0.09, 0.18);
    } else if (kind === 'break_fail' || kind === 'danger') {
      this._tone(ctx, 150, 62, 0.28, 'sawtooth', 0.07, 0);
      this._tone(ctx, 110, 48, 0.35, 'sawtooth', 0.06, 0.12);
    } else if (kind === 'miracle' || kind === 'stamp') {
      this._tone(ctx, 440, 440, 0.4, 'sine', 0.08, 0);
      this._tone(ctx, 554, 554, 0.45, 'sine', 0.07, 0.08);
      this._tone(ctx, 659, 659, 0.6, 'triangle', 0.09, 0.16);
    } else if (kind === 'clash') {
      this._tone(ctx, 280, 75, 0.14, 'sawtooth', 0.09, 0);
      this._tone(ctx, 520, 140, 0.12, 'square', 0.05, 0.04);
    } else if (kind === 'win') {
      [392, 494, 587, 784].forEach((f, i) => this._tone(ctx, f, f, 0.38, 'triangle', 0.08, i * 0.09));
    } else if (kind === 'lose') {
      [262, 233, 196, 147].forEach((f, i) => this._tone(ctx, f, f * 0.96, 0.35, 'sawtooth', 0.05, i * 0.11));
    }
  }
};
