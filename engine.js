import {
  GRADES, DIM_TIERS, REALM_REQ, REALM_BASE, REALM_FAIL_PEN,
  WORLD_GENRES, getWorldRank, VESSELS, BLESSINGS,
  TEMPERAMENTS, DESIRES, SPEECH_STYLES, QUIRKS, GOD_ATTITUDES, ARC_SHIFTS,
  EVENT_THEMES, ARTIFACT_TYPES, BAITS, TRIALS, INTERVENTIONS, STOLEN_POWERS,
  GOD_TIERS, STYLES, STYLE_WIN, LOYALTY_MULT, LOYALTY_ORDER,
  AUTHORITY_TRIGGERS, WAR_TACTICS, AI_TYPES, BATTLEFIELD_LAWS, getMentorTier
} from './data.js';
import { createEmptyRun } from './api.js';

/* =========================================================
 * 1. Core Helpers & Lookups
 * ========================================================= */
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const uid = (p = 'id') => `${p}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
export const pick = arr => arr[Math.floor(Math.random() * arr.length)];
export const shuffle = arr => [...arr].sort(() => Math.random() - 0.5);

export const gradeInfo = g => GRADES.find(x => x.g === g) || GRADES[0];
export const gradeByScore = sc => { let r = GRADES[0]; for (const x of GRADES) if (sc >= x.min) r = x; return r; };
export const godCfg = tier => GOD_TIERS[clamp((Number(tier) || 1) - 1, 0, GOD_TIERS.length - 1)];
export const dimCfg = tier => DIM_TIERS[clamp((Number(tier) || 1) - 1, 0, DIM_TIERS.length - 1)];
export const lawInfo = id => BATTLEFIELD_LAWS.find(l => l.id === id);
export const hasPower = (S, id) => (S.god.stolenPowers || []).some(p => p.id === id);
export const isSpiritBusy = (S, hId) => S.activeRun.phase === 'OBSERVING' && S.activeRun.spiritMentorId === hId;
export const getHealCost = turns => [0, 20, 40, 60, 90, 120][clamp(turns, 0, 5)] || turns * 25;

export function applyDp(S, delta) {
  const before = S.god.dp;
  S.god.dp = clamp(Math.round(S.god.dp + delta), 0, S.god.maxDp);
  return S.god.dp - before;
}

export function calcDoctrine(S) {
  const l = S.god.statsLog || { idle: 0, help: 0, smite: 0, miracle: 0 };
  const tot = l.idle + l.help + l.smite + l.miracle;
  if (tot < 4) return { id: 'BAL', name: '균형의 관측자', desc: '스탯 성장 +5%' };
  if (l.smite >= 3 && l.smite / tot >= 0.25) return { id: 'TYR', name: '광기의 폭군', desc: '성전 패왕/기습 CP +6%' };
  if (l.miracle >= 3 && l.miracle / tot >= 0.22) return { id: 'SAV', name: '기적의 구세주', desc: '기적 비용 완화(1.3x), 신앙공명 +25%' };
  if (l.idle / tot >= 0.65) return { id: 'OBS', name: '냉혹한 방관자', desc: '방치 DP +20%, 정산 순도 +0.05' };
  if (l.help / tot >= 0.45) return { id: 'GUI', name: '자애로운 인도자', desc: '신적 개입 비용 -15%' };
  return { id: 'BAL', name: '균형의 관측자', desc: '스탯 성장 +5%' };
}

export function getInterventionCost(S, intvId) {
  const doc = calcDoctrine(S);
  const m = S.activeRun.metrics;
  const bl = S.activeRun.blessing;
  let c = intvId === 'MIRACLE'
    ? Math.round(150 * Math.pow(doc.id === 'SAV' ? 1.3 : 1.5, m?.miracleCount || 0))
    : (INTERVENTIONS.find(x => x.id === intvId)?.cost || 0);
  if (doc.id === 'GUI' && c > 0) c = Math.round(c * 0.85);
  if (bl?.eff?.costMul && c > 0) c = Math.round(c * bl.eff.costMul);
  return c;
}

export function getCrossoverPool(S, curDimId) {
  const out = [];
  S.pantheon.forEach(h => {
    if (h.originDimId === curDimId) return;
    (h.artifacts || []).forEach(a => out.push({
      name: a.name.replace(/^\[이계\]\s*/, ''),
      type: a.type || 'RELIC',
      from: `${h.originDimName} · ${h.name}(${h.grade})`
    }));
    if (h.authorities?.[0]) {
      out.push({
        name: `${h.authorities[0].name}의 비급`,
        type: 'MANUAL',
        from: `${h.originDimName} · ${h.name}(${h.grade})`
      });
    }
  });
  S.dimensionArchive.forEach(d => {
    if (d.dimId === curDimId) return;
    (d.legacies || []).forEach(l => {
      if (!out.some(x => x.name === l.name)) {
        out.push({ name: l.name, type: l.artType || 'RELIC', from: `${d.name} · ${l.fromHeroName}` });
      }
    });
  });
  return out.slice(0, 24);
}

/* =========================================================
 * 2. Transparency: Power, Threat, Lethality, Artifacts
 * ========================================================= */
export function getActiveArtifactSummary(hero) {
  const arts = (hero?.artifacts || []).filter(a => !a.used);
  const weapons = arts.filter(a => a.type === 'WEAPON');
  const manuals = arts.filter(a => a.type === 'MANUAL');
  const elixirs = arts.filter(a => a.type === 'ELIXIR');
  const relics  = arts.filter(a => a.type === 'RELIC');
  return {
    weapons, manuals, elixirs, relics,
    combatBonus: Math.min(24, weapons.length * 7 + relics.length * 6),
    breakBonus: Math.min(32, manuals.length * 16 + relics.length * 6),
    hasElixir: elixirs.length > 0
  };
}

export function getHeroPower(S) {
  const ar = S.activeRun, h = ar.heroLedger;
  if (!h) return 0;
  const sm = ar.spiritMentorId ? S.pantheon.find(x => x.id === ar.spiritMentorId) : null;
  const mentorB = (ar.worldMentor ? 8 : 0) + (sm ? getMentorTier(sm.grade).hp : 0);
  const artB = getActiveArtifactSummary(h).combatBonus;
  const moveB = ((h.signatureMove?.tier || 1) - 1) * 5;
  return Math.round((0.4 * h.stats.POW + 0.3 * h.stats.INT + 0.3 * h.stats.WIL) + (h.realmIdx * 14) + artB + moveB + mentorB);
}

export function getCrisisStageInfo(dim) {
  const wc = dim?.worldCrisis;
  const p = wc?.progress || 0;
  const stage = p < 35 ? 1 : (p < 70 ? 2 : 3);
  const tMul = [0, 0.65, 0.90, 1.25][stage];
  const eroMul = (wc?.erosion || 0) >= 80 ? 1.10 : 1.0;
  const names = ['', '1단계 · 전조 거점', '2단계 · 간부 전위', '3단계 · 본체 결전'];
  const recRealms = [0, Math.min(5, dim.tier), Math.min(5, dim.tier + 1), Math.min(5, dim.tier + 2)];
  return {
    stage,
    name: names[stage],
    threat: Math.round(dimCfg(dim.tier).tBase * tMul * eroMul),
    recRealmName: dim.realmStages?.[recRealms[stage]] || ''
  };
}

export function calcBreakthroughInfo(S, themeId = '', intvId = 'IDLE') {
  const ar = S.activeRun, h = ar.heroLedger, dm = ar.dimension;
  if (!h || !dm) return { can: false, max: false, prob: 0, req: 0, avg: 0 };
  const next = h.realmIdx + 1;
  if (next >= dm.realmStages.length) {
    return { can: false, max: true, prob: 0, req: 100, avg: 100, curFeat: dm.realmFeats?.[h.realmIdx] || '' };
  }
  const req = REALM_REQ[next];
  const avg = (h.stats.POW + h.stats.INT + h.stats.WIL) / 3;
  const curFeat = dm.realmFeats?.[h.realmIdx] || '';
  const nextFeat = dm.realmFeats?.[next] || '';
  const dt = dimCfg(dm.tier);
  const dimPen = dt.realmPen[next] || 0;
  if (dimPen >= 99) {
    return { can: false, blocked: true, prob: 0, req, avg: Math.round(avg), nextName: dm.realmStages[next], curFeat, nextFeat };
  }
  if (avg < req) {
    return { can: false, prob: 0, req, avg: Math.round(avg), nextName: dm.realmStages[next], curFeat, nextFeat };
  }

  const vObj = VESSELS.find(x => x.id === ar.hiddenVessel) || VESSELS[0];
  const tObj = TEMPERAMENTS.find(x => x.name === h.personality?.temp);
  const sm = ar.spiritMentorId ? S.pantheon.find(x => x.id === ar.spiritMentorId) : null;
  const artB = getActiveArtifactSummary(h).breakBonus;
  const statExcess = Math.min(20, Math.round((avg - req) * 1.5));
  const evB = (themeId === 'EPIPHANY' ? 15 : 0) + ((intvId === 'ORACLE' || intvId === 'DROP_ART') ? 18 : 0) + (ar.activeTrial === 'TRIAL_CURSE' ? 20 : 0);
  const mB = (ar.worldMentor ? 12 : 0) + (sm ? getMentorTier(sm.grade).brk : 0);
  const blB = ar.blessing?.eff?.brkAdd || 0;
  const pityB = (ar.metrics?.breakPity || 0) * 8;
  const base = REALM_BASE[next];
  const prob = clamp(Math.round(base + statExcess + vObj.brk + (tObj?.eff?.brk || 0) + artB + evB + mB + blB + pityB - dimPen), 5, 95);

  return {
    can: true, prob, req, avg: Math.round(avg),
    nextName: dm.realmStages[next], curFeat, nextFeat,
    breakdown: `기본 ${base}% + 초과스탯 ${statExcess}% + 비급/멘토 ${artB + mB}% + 천장 ${pityB}%${dimPen ? ` - 차원한계 ${dimPen}%` : ''}`
  };
}

export function calcDeathRiskBreakdown(S, { intvId = 'IDLE', choice = null, isLeap = false, isCrisis = false } = {}) {
  const ar = S.activeRun, h = ar.heroLedger, dm = ar.dimension, m = ar.metrics;
  if (!h || !dm) return { totalPct: 0, parts: [], elixirSave: false, autoPossess: false };

  const dt = dimCfg(dm.tier);
  const wc = dm.worldCrisis;
  const vObj = VESSELS.find(x => x.id === ar.hiddenVessel) || VESSELS[0];
  const tObj = TEMPERAMENTS.find(x => x.name === h.personality?.temp);
  const bl = ar.blessing;
  const artSum = getActiveArtifactSummary(h);

  const parts = [];
  const add = (label, val) => { if (val !== 0) parts.push({ label, val: Math.round(val * 100) }); };

  let total = dt.risk;
  add(`${dm.tier}위계 기본`, dt.risk);

  if (isLeap) { total += 0.05; add('10년 도약', 0.05); }
  if (intvId === 'WHISPER' && choice) {
    const cr = { 안정: -0.03, 모험: 0.04, 비정: 0.03, 파격: 0.08 }[choice.riskTag] || 0;
    total += cr; add(`선택(${choice.riskTag})`, cr);
  }
  if (tObj?.eff?.risk) { total += tObj.eff.risk; add(`기질(${tObj.name})`, tObj.eff.risk); }
  if (tObj?.eff?.surv) { total -= tObj.eff.surv; add(`생존(${tObj.name})`, -tObj.eff.surv); }
  if (vObj.surv) { total -= vObj.surv * 0.5; }
  if (bl?.eff?.riskAdd) { total += bl.eff.riskAdd; add(`서약(${bl.name})`, bl.eff.riskAdd); }

  const nextAge = h.age + (isLeap ? 10 : 3);
  const ageThresh = bl?.eff?.earlyAge || 58;
  if (nextAge >= ageThresh) {
    const aRisk = (nextAge - (ageThresh - 4)) * (bl?.eff?.earlyAge ? 0.045 : 0.025);
    total += aRisk; add(`노화(${nextAge}세)`, aRisk);
  }
  if ((m?.turnCount || 0) >= 13) { total += 0.18; add('수명 한계', 0.18); }

  const eroR = wc?.ruined ? 0.12 : (wc?.erosion >= 80 ? 0.09 : (wc?.erosion >= 50 ? 0.04 : 0));
  if (eroR) { total += eroR; add(`침식(${wc.erosion}%)`, eroR); }

  const injCount = (h.physicalState || []).length;
  if (injCount > 0) { const ir = Math.min(0.12, injCount * 0.03); total += ir; add(`내상/흉터(${injCount})`, ir); }

  if (ar.activeTrial) {
    const tr = TRIALS.find(x => x.id === ar.activeTrial);
    if (tr) { total += tr.risk; add(tr.name, tr.risk); }
  }
  if (intvId === 'FATE' || intvId === 'DROP_ART') { total -= 0.10; add('기연/유물 가호', -0.10); }
  if (intvId === 'ORACLE') { total -= 0.07; add('신탁 가호', -0.07); }
  if (intvId === 'MIRACLE') { total = 0; parts.push({ label: '기적(사망 무효)', val: -100 }); }

  if (isCrisis && wc && !wc.resolved && !wc.ruined && intvId !== 'MIRACLE') {
    const ci = getCrisisStageInfo(dm);
    const hp = getHeroPower(S);
    const winP = clamp(Math.pow(hp, 3) / (Math.pow(hp, 3) + Math.pow(ci.threat, 3)) + (intvId === 'ORACLE' ? 0.12 : 0), 0.03, 0.92);
    const failDeath = (1 - winP) * 0.52;
    total = Math.max(total, failDeath);
    add(`위기 결전 패배 위험`, failDeath);
  }

  return {
    totalPct: intvId === 'MIRACLE' ? 0 : Math.round(clamp(total, 0.02, 0.92) * 100),
    parts,
    elixirSave: artSum.hasElixir,
    autoPossess: hasPower(S, 'POSSESS') && !ar.possessUsed
  };
}

export function getPredictedThreat(S, isCrisis = false) {
  const ar = S.activeRun, dm = ar.dimension;
  if (!ar.heroLedger || !dm) return null;
  const heroVal = getHeroPower(S);
  if (isCrisis && dm.worldCrisis && !dm.worldCrisis.resolved) {
    const ci = getCrisisStageInfo(dm);
    const winPct = Math.round(clamp(Math.pow(heroVal, 3) / (Math.pow(heroVal, 3) + Math.pow(ci.threat, 3)), 0.03, 0.92) * 100);
    return {
      label: `${dm.worldCrisis.name} (${ci.name})`,
      threatVal: ci.threat, heroVal, winPct,
      verdict: winPct >= 65 ? '우세' : winPct >= 42 ? '박빙' : '열세'
    };
  }
  const dt = dimCfg(dm.tier);
  const trialAdd = ar.activeTrial ? 18 : 0;
  const eroAdd = Math.round((dm.worldCrisis?.erosion || 0) * 0.18);
  const threatVal = Math.round((dt.tBase * 0.45) + (ar.heroLedger.realmIdx * 10) + trialAdd + eroAdd);
  const winPct = Math.round(clamp(Math.pow(heroVal, 3) / (Math.pow(heroVal, 3) + Math.pow(threatVal, 3)), 0.08, 0.94) * 100);
  return {
    label: ar.activeTrial ? '투하된 극한 시련' : `${dm.tier}위계 현세 시련`,
    threatVal, heroVal, winPct,
    verdict: winPct >= 65 ? '우세' : winPct >= 42 ? '호각' : '위험'
  };
}

/* =========================================================
 * 3. Exploration, Re-entry, Candidate & Blessing
 * ========================================================= */
function rollGenre(S, tier, sel) {
  if (sel && sel !== 'RANDOM') {
    const found = WORLD_GENRES.find(g => g.name === sel);
    if (found) return found;
  }
  const rec = S.dimensionArchive.slice(0, 2).map(a => a.worldGenre);
  let pool = WORLD_GENRES.filter(g => g.tiers.includes(tier) && !rec.includes(g.name));
  if (!pool.length) pool = WORLD_GENRES.filter(g => g.tiers.includes(tier));
  return pick(pool.length ? pool : WORLD_GENRES);
}

function rollVessel(S) {
  const fw = hasPower(S, 'FATE_WEAVE');
  const list = VESSELS.map(v => ({ ...v, p: (fw && (v.id === '천명' || v.id === '이레귤러')) ? v.p * 2 : v.p }));
  let r = Math.random() * list.reduce((a, b) => a + b.p, 0);
  for (const v of list) { r -= v.p; if (r <= 0) return v; }
  return list[0];
}

function rollPersonalities() {
  const t = shuffle(TEMPERAMENTS).slice(0, 3);
  const d = shuffle(DESIRES).slice(0, 3);
  const sp = shuffle(SPEECH_STYLES).slice(0, 3);
  const q = shuffle(QUIRKS).slice(0, 3);
  const ga = shuffle(GOD_ATTITUDES).slice(0, 3);
  return [0, 1, 2].map(i => ({
    temp: t[i].name, tempDesc: t[i].note, desire: d[i], speech: sp[i],
    quirk: q[i], godAtt: ga[i].name, godAttDesc: ga[i].desc, arc: [t[i].name]
  }));
}

export function buildExploreTx(S, { tier, genre = 'RANDOM', keyword = '', useFree = false }) {
  const t = clamp(tier, 1, S.god.unlockedDimTier);
  const dt = dimCfg(t);
  const gObj = rollGenre(S, t, genre);
  const vessels = [rollVessel(S), rollVessel(S), rollVessel(S)];
  const pers = rollPersonalities();
  const kw = (keyword || '').trim();

  const prompt = `[거대 차원 및 3인 후보 생성]
- 위계: ${dt.name} (${t}위계) / 장르: ${gObj.name} / 힘의 체계: ${gObj.power}${kw ? ` / 필수 키워드: "${kw}"` : ''}
- 6단계 경지 기준: ${JSON.stringify(gObj.realms)}
- 차원 전체를 위협하는 최종 위기(worldCrisis) 1개를 반드시 창작하라. 백작령·변경 영지 같은 소규모 지역명을 차원명으로 쓰지 마라.
- 후보 3인 필수 4축 인격·감각 단서(그릇 등급명 노출 절대 금지):
${[0, 1, 2].map(i => `${i}번: 기질[${pers[i].temp}]/욕망[${pers[i].desire}]/화법[${pers[i].speech}]/기벽[${pers[i].quirk}]/대신태도[${pers[i].godAtt}] / 감각[${vessels[i].clue}]`).join('\n')}
출력 JSON: {"dimension":{"name":"","tier":${t},"worldGenre":"${gObj.name}","powerSystem":"","realmStages":["","","","","",""],"worldCrisis":{"name":"","desc":""},"startYear":1000,"calendarName":"","eraAndLaw":"","culturalTone":"","dominantFactions":["","",""]},"candidates":[{"slotIndex":0,"name":"","age":18,"gender":"남|여","socialStatus":"","currentPredicament":"","flaw":"","signatureMoveName":"초기 대표 무공/기술명","sensoryClue":{"scent":"","color":"","omen":""},"firstLine":"","initialStats":{"POW":15,"INT":15,"WIL":15}}]}`;

  return { id: uid('tx'), type: 'EXPLORE', isHigh: false, validatorKey: 'EXPLORE', directive: { tier: t, gObj, vessels, pers, reDim: null, useFree }, prompt };
}

export function buildReenterTx(S, dimId) {
  const a = S.dimensionArchive.find(x => x.dimId === dimId);
  if (!a) return null;
  const gap = 80 + Math.floor(Math.random() * 90);
  const startYear = (Number(a.latestYear) || 950) + gap;
  const vessels = [rollVessel(S), rollVessel(S), rollVessel(S)];
  const pers = rollPersonalities();
  const unclaimed = (a.legacies || []).filter(l => !l.claimedBy);
  const wc = a.worldCrisis;

  const prompt = `[기존 차원 후대 재진입] ${a.name}(${a.tier}위계·${a.worldGenre}, 상태:${a.fate})의 ${gap}년 뒤(${a.calendarName} ${startYear}년) 변화된 세계와 새 후보 3명을 생성하라.
- 선대 영웅들: ${JSON.stringify(a.heroes.map(h => `${h.name}(${h.grade}·${h.epithet})`))}
- [중요] 선대 영웅의 실제 성격과 다르게 후대 역사에 과장되거나 누명 쓴 '왜곡된 전설(folkloreDistortion)'을 eraAndLaw에 1문장 녹여라.
- 존속/변질된 선대 문파·조직: ${JSON.stringify(a.orgs || [])}
- 미계승 선대 유산: ${JSON.stringify(unclaimed.map(l => `${l.name}(${l.fromHeroName})`))}
- 최종 위기: ${wc ? `${wc.name}(${wc.resolved ? '해결·황금기' : wc.ruined ? '멸망·심연화' : `진척 ${wc.progress}% / 침식 ${wc.erosion}%`})` : '없음'}
- 후보 3인 4축 인격·감각:
${[0, 1, 2].map(i => `${i}번: 기질[${pers[i].temp}]/욕망[${pers[i].desire}]/화법[${pers[i].speech}]/기벽[${pers[i].quirk}]/대신태도[${pers[i].godAtt}] / 감각[${vessels[i].clue}]`).join('\n')}
출력 JSON: {"dimension":{"name":"${a.name}","tier":${a.tier},"worldGenre":"${a.worldGenre}","powerSystem":"${a.powerSystem}","realmStages":${JSON.stringify(a.realmStages)},"startYear":${startYear},"calendarName":"${a.calendarName}","eraAndLaw":"","culturalTone":"${a.culturalTone}","dominantFactions":["","",""]},"candidates":[{"slotIndex":0,"name":"","age":18,"gender":"남|여","socialStatus":"","currentPredicament":"","flaw":"","signatureMoveName":"초기 대표 무공/기술명","sensoryClue":{"scent":"","color":"","omen":""},"firstLine":"","initialStats":{"POW":15,"INT":15,"WIL":15}}]}`;

  return { id: uid('tx'), type: 'EXPLORE', isHigh: false, validatorKey: 'EXPLORE', directive: { tier: a.tier, gObj: null, vessels, pers, reDim: JSON.parse(JSON.stringify(a)), startYear }, prompt };
}

export function selectCandidateForBlessing(S, idx) {
  const c = S.activeRun.candidates[idx];
  if (!c) return false;
  S.activeRun.selectedCandidateIdx = idx;
  S.activeRun.blessingOptions = shuffle(BLESSINGS).slice(0, 3);
  S.activeRun.phase = 'BLESSING';
  return true;
}

export function confirmBlessingAndStart(S, blessingId) {
  const ar = S.activeRun;
  const c = ar.candidates[ar.selectedCandidateIdx];
  if (!c) return false;
  const bl = BLESSINGS.find(b => b.id === blessingId) || ar.blessingOptions[0] || null;

  ar.phase = 'OBSERVING';
  ar.blessing = bl;
  ar.hiddenVessel = c.hiddenVessel.id;
  ar.possessUsed = false;
  ar.prevSnapshot = null;
  ar.activeBait = null;
  ar.activeTrial = null;
  ar.pendingDeathChoice = null;

  ar.heroLedger = {
    name: c.name,
    age: Number(c.age) || 18,
    origin: c.socialStatus,
    flaw: c.flaw || c.personality?.quirk || '고집',
    personality: c.personality || rollPersonalities()[0],
    realmIdx: 0,
    signatureMove: { name: c.signatureMoveName || '기초 실전술', tier: 1, desc: ar.dimension.realmFeats?.[0] || '기초 실전 기술' },
    artifacts: [],
    inheritedLegacies: [],
    rivalNemesis: null,
    foundedOrg: null,
    physicalState: [],
    relationships: [],
    keyHistorySummary: [`${c.age}세: ${c.currentPredicament.slice(0, 48)}`],
    stats: {
      POW: clamp(Number(c.initialStats?.POW) || 15, 8, 26),
      INT: clamp(Number(c.initialStats?.INT) || 15, 8, 26),
      WIL: clamp(Number(c.initialStats?.WIL) || 15, 8, 26),
      influence: 5
    },
    relationToGod: { faith: 10, autonomy: 55, dependency: 5, fear: 5, attitudeSummary: '자신을 내려다보는 시선의 존재를 알지 못한다.' }
  };

  ar.metrics = {
    turnCount: 0, histImpact: 15, pureScore: 1.00,
    consecutiveIdleTurns: 0, miracleCount: 0, breakPity: 0,
    limitBreakTriggered: false, lastThemeId: '',
    styleScores: { 패왕: 0, 책사: 0, 불굴: 0, 기습: 0, 이단: 0 }
  };

  ar.turnLogs = [{
    turn: 0, age: ar.heroLedger.age, year: ar.dimension.currentYear,
    theme: '간택', title: '운명의 발화점',
    nar: c.currentPredicament, mono: c.firstLine,
    intv: bl ? `서약: ${bl.name}` : '간택',
    dec: `${ar.dimension.worldGenre} 진입`,
    receipt: [
      { txt: `${ar.heroLedger.age}세 시작`, cls: 'gold' },
      { txt: `경지: ${ar.dimension.realmStages[0]}`, cls: 'indi' },
      ...(bl ? [{ txt: `서약: ${bl.name}`, cls: 'gold' }] : [])
    ],
    statDiffs: {}, stamp: null, dpGain: 0,
    crisis: { dangerLevel: '낮음', dangerContext: '첫 시련의 기척이 다가온다.' }
  }];

  ar.currentChoices = defaultChoices();
  if (hasPower(S, 'FATE_WEAVE')) S.god.freeReroll = 1;
  S.meta.totalRuns = (S.meta.totalRuns || 0) + 1;
  return true;
}

function defaultChoices() {
  return [
    { choiceId: 'A', label: '미지의 단서·유적 추적', description: '소문을 쫓아 기연이나 단서를 찾는다.', riskTag: '모험', tendencyHint: '기습' },
    { choiceId: 'B', label: '강적·시련과 정면 격돌', description: '정면으로 부딪쳐 경지와 명성을 높인다.', riskTag: '파격', tendencyHint: '패왕' },
    { choiceId: 'C', label: '수련과 인연 다지기', description: '주력기를 연마하고 기반을 쌓는다.', riskTag: '안정', tendencyHint: '불굴' }
  ];
}

/* =========================================================
 * 4. Observing Actions: Mentors, Baits, Trials, Elixirs, Turn
 * ========================================================= */
export function assignSpiritMentor(S, heroId) {
  const ar = S.activeRun;
  if (ar.phase !== 'OBSERVING') return { ok: false, msg: '관측 중이 아닙니다.' };
  if (ar.blessing?.eff?.noMentor) return { ok: false, msg: '[고독한 천재] 서약으로 멘토를 배정할 수 없습니다.' };
  if (ar.spiritMentorId || ar.spiritSchismId) return { ok: false, msg: '이미 수호령 이력이 존재합니다.' };
  const h = S.pantheon.find(x => x.id === heroId);
  if (!h || h.injuryTurns) return { ok: false, msg: '파견 가능한 영령이 아닙니다.' };
  const mt = getMentorTier(h.grade);
  if (S.god.dp < mt.cost) return { ok: false, msg: `신력이 부족합니다 (${mt.cost} DP 필요).` };

  applyDp(S, -mt.cost);
  ar.spiritMentorId = h.id;
  ar.metrics.pureScore = clamp(Math.round((ar.metrics.pureScore - 0.08) * 100) / 100, 0.5, ar.blessing?.eff?.pureCap || 1.5);
  return { ok: true, hero: h, cost: mt.cost };
}

export function activateBait(S, baitId) {
  const ar = S.activeRun;
  if (ar.activeBait) return { ok: false, msg: '이미 이번 턴 미끼가 배치되어 있습니다.' };
  const b = BAITS.find(x => x.id === baitId);
  if (!b) return { ok: false, msg: '잘못된 미끼' };
  if (S.god.dp < b.cost) return { ok: false, msg: `신력 부족 (${b.cost} DP 필요)` };
  applyDp(S, -b.cost);
  ar.activeBait = b.id;
  return { ok: true, bait: b };
}

export function activateTrial(S, trialId) {
  const ar = S.activeRun;
  if (ar.activeTrial) return { ok: false, msg: '이미 이번 턴 시련이 예약되어 있습니다.' };
  const t = TRIALS.find(x => x.id === trialId);
  if (!t) return { ok: false, msg: '잘못된 시련' };
  if (S.god.dp < t.cost) return { ok: false, msg: `신력 부족 (${t.cost} DP 필요)` };
  applyDp(S, -t.cost);
  ar.activeTrial = t.id;
  return { ok: true, trial: t };
}

export function useElixirNow(S, artId) {
  const h = S.activeRun.heroLedger;
  if (!h) return { ok: false, msg: '용사 없음' };
  const a = (h.artifacts || []).find(x => x.id === artId && x.type === 'ELIXIR' && !x.used);
  if (!a) return { ok: false, msg: '사용 가능한 영약이 없습니다.' };
  a.used = true;
  const cured = h.physicalState.length;
  h.physicalState = [];
  h.age = Math.max(16, h.age - 6);
  h.stats.POW = clamp(h.stats.POW + 4, 1, 100);
  h.stats.WIL = clamp(h.stats.WIL + 4, 1, 100);
  return { ok: true, msg: `${a.name} 복용 완료! (내상 ${cured}건 치유, 체력 회복·수명 +6년, POW/WIL +4)` };
}

export function rewindLastTurn(S) {
  if (!hasPower(S, 'REWIND') || !S.activeRun.prevSnapshot) return false;
  const snap = S.activeRun.prevSnapshot;
  S.god.dp = snap.dp;
  S.god.statsLog = snap.statsLog;
  S.activeRun = snap.activeRun;
  S.activeRun.prevSnapshot = null;
  S.activeRun.pendingDeathChoice = null;
  return true;
}

function rollTheme(lastId, intvId, tempObj, baitId, blessing) {
  if (intvId === 'DROP_ART') return EVENT_THEMES[0];
  if (baitId === 'BAIT_DUEL') return EVENT_THEMES.find(t => t.id === 'HUNT');
  if (baitId === 'BAIT_RUIN' && Math.random() < 0.45) return EVENT_THEMES[0];
  const serMul = (intvId === 'FATE' ? 2.4 : 1) * (tempObj?.eff?.ser || 1) * (blessing?.eff?.serMul || 1) * (baitId === 'BAIT_RUIN' ? 2.0 : 1);
  const pool = EVENT_THEMES.filter(t => t.id !== lastId).map(t => ({ ...t, w: t.id === 'SERENDIPITY' ? t.w * serMul : t.w }));
  let r = Math.random() * pool.reduce((a, b) => a + b.w, 0);
  for (const t of pool) { r -= t.w; if (r <= 0) return t; }
  return pool[0];
}

export function prepareTurnOrCrossroads(S, opts) {
  const ar = S.activeRun, h = ar.heroLedger, m = ar.metrics, dm = ar.dimension, wc = dm.worldCrisis;
  const { intvId = 'IDLE', choiceIdx = 0, intvNote = '', dropArtIdx = 0, isLeap = false, isCrisis = false, reqOrg = false } = opts;

  const isW = intvId === 'WHISPER';
  const ch = isW ? (ar.currentChoices[choiceIdx] || null) : null;
  let dropArt = null;
  if (intvId === 'DROP_ART') {
    const pool = getCrossoverPool(S, dm.id);
    if (!pool.length) return { error: '투하할 타 차원 유물이 없습니다.' };
    dropArt = pool[dropArtIdx] || pool[0];
  }
  const cost = getInterventionCost(S, intvId);
  if (S.god.dp < cost) return { error: `신력이 부족합니다 (${cost} DP 필요).` };

  const actualLeap = isLeap && intvId === 'IDLE' && !isCrisis && !reqOrg;
  const yrEl = actualLeap ? (8 + Math.floor(Math.random() * 5)) : (2 + Math.floor(Math.random() * 4));
  const newAge = h.age + yrEl;
  const newYear = dm.currentYear + yrEl;

  const tObj = TEMPERAMENTS.find(x => x.name === h.personality?.temp);
  const theme = isCrisis
    ? { id: 'WORLD_CRISIS', name: '최종 위기 결전', hint: `차원 최종 위기 [${wc.name}]와 정면 격돌한다.` }
    : rollTheme(m.lastThemeId, intvId, tObj, ar.activeBait, ar.blessing);

  // 1. Stat Check & Crit Roll (Life in Adventure style)
  const threat = getPredictedThreat(S, isCrisis);
  const checkRoll = Math.random() * 100;
  const checkGrade = checkRoll < 6 ? 'CRIT_OK' : checkRoll > 94 ? 'CRIT_FAIL' : (checkRoll < (threat?.winPct || 55) ? 'OK' : 'FAIL');

  // 2. Active Artifact Trigger Selection
  const artSum = getActiveArtifactSummary(h);
  let usedWeapon = null, usedManual = null, autoElixir = null;
  if (artSum.weapons.length && (isCrisis || theme.id === 'HUNT' || theme.id === 'BATTLEFIELD' || Math.random() < 0.45)) {
    usedWeapon = artSum.weapons[0];
  } else if (artSum.relics.length && Math.random() < 0.4) {
    usedWeapon = artSum.relics[0];
  }

  // 3. Breakthrough Roll
  const bkInfo = calcBreakthroughInfo(S, theme.id, intvId);
  let bkRes = '', bkRollVal = 0;
  if (bkInfo.can) {
    bkRollVal = Math.round(Math.random() * 100);
    bkRes = bkRollVal < bkInfo.prob ? 'OK' : 'FAIL';
    if (artSum.manuals.length) usedManual = artSum.manuals[0];
  }

  // 4. 3-Stage Crisis Roll
  let criRes = '', criStage = 0, criStageName = '', criWinP = 0, criRollVal = 0, criDeathP = 0;
  if (isCrisis && wc && !wc.resolved && !wc.ruined) {
    const ci = getCrisisStageInfo(dm);
    const hp = getHeroPower(S);
    const bInt = intvId === 'ORACLE' ? 0.12 : (intvId === 'MIRACLE' ? 0.25 : 0);
    criWinP = clamp(Math.pow(hp, 3) / (Math.pow(hp, 3) + Math.pow(ci.threat, 3)) + bInt, 0.03, 0.92);
    criRollVal = Math.random();
    const mg = criWinP - criRollVal;
    criStage = ci.stage; criStageName = ci.name;
    if (mg >= 0) criRes = 'WIN';
    else if (mg >= -0.20) { criRes = 'PARTIAL'; criDeathP = 0.35; }
    else { criRes = 'FAIL'; criDeathP = 0.70; }
  }

  // 5. Lethality Check & Elixir Auto-Save / Crossroads Interception
  const riskInfo = calcDeathRiskBreakdown(S, { intvId, choice: ch, isLeap: actualLeap, isCrisis });
  const bkDeathAdd = bkRes === 'FAIL' ? (REALM_FAIL_PEN[h.realmIdx + 1]?.deathAdd || 0) : 0;
  const effDeathP = clamp((riskInfo.totalPct / 100) + bkDeathAdd, 0.02, 0.94);

  let wouldDie = (intvId !== 'MIRACLE') && (
    newAge >= 82 ||
    (criDeathP > 0 && Math.random() < criDeathP) ||
    (m.turnCount >= 2 && Math.random() < effDeathP)
  );

  // Auto-consume Elixir to survive fatal blow (unless natural old age >= 82)
  if (wouldDie && newAge < 82 && artSum.elixirs.length) {
    autoElixir = artSum.elixirs[0];
    wouldDie = false;
  }

  // Build Judge Preview for UI animation during API wait
  let judgePreview = null;
  if (criRes) {
    judgePreview = { title: `최종 위기 ${criStageName}`, chance: Math.round(criWinP * 100), rolled: Math.round(criRollVal * 100), success: criRes === 'WIN', tag: criRes === 'WIN' ? '단계 돌파' : criRes === 'PARTIAL' ? '분전 패퇴' : '압도적 완패' };
  } else if (bkRes) {
    judgePreview = { title: `${bkInfo.nextName} 경지 돌파`, chance: bkInfo.prob, rolled: bkRollVal, success: bkRes === 'OK', tag: bkRes === 'OK' ? '경지 돌파 성공' : '돌파 실패 · 반동' };
  } else if (checkGrade === 'CRIT_OK' || checkGrade === 'CRIT_FAIL') {
    judgePreview = { title: `${theme.name} 극한 판정`, chance: threat?.winPct || 55, rolled: Math.round(checkRoll), success: checkGrade === 'CRIT_OK', tag: checkGrade === 'CRIT_OK' ? '대성공!' : '대실패!' };
  }

  const draft = {
    yrEl, newAge, newYear, heroName: h.name, chLbl: ch?.label || '자율 선택', tHint: ch?.tendencyHint || '',
    intvId, intvName: INTERVENTIONS.find(x => x.id === intvId)?.name || '완전 방치',
    intvNote: (intvNote || '').trim(), dropArt, dpCost: cost, isLeap: actualLeap,
    theme, threat, checkGrade, usedWeapon, usedManual, autoElixir,
    bkRes, bkProb: bkInfo.prob, nextRealm: bkInfo.nextName || '', nextFeat: bkInfo.nextFeat || '', curFeat: bkInfo.curFeat || '',
    criRes, criStage, criStageName, reqOrg,
    baitId: ar.activeBait, trialId: ar.activeTrial,
    riskPct: riskInfo.totalPct, judgePreview, isFatal: false, usedPossess: false, usedCrossroadsMiracle: false
  };

  // Trigger '생사의 기로' Crossroads Popup if fatal and not forced natural death at 82+
  if (wouldDie && newAge < 82) {
    const mirCost = getInterventionCost(S, 'MIRACLE');
    const cause = criRes ? `${criStageName} 격전 중 치명상` : bkRes === 'FAIL' ? `${bkInfo.nextName} 돌파 반동(주화입마)` : `${theme.name} 도중 절체절명의 위기`;
    ar.pendingDeathChoice = {
      draft,
      cause,
      age: newAge,
      pureScore: m.pureScore,
      miracleCost: mirCost,
      canMiracle: S.god.dp >= mirCost,
      canPossess: hasPower(S, 'POSSESS') && !ar.possessUsed
    };
    return { needDeathDecision: true };
  }

  draft.isFatal = wouldDie;
  return { tx: finalizeTurnTxFromDraft(S, draft), judgePreview };
}

export function resolveCrossroadsDecision(S, action) {
  const dc = S.activeRun.pendingDeathChoice;
  if (!dc) return null;
  const draft = dc.draft;
  S.activeRun.pendingDeathChoice = null;

  if (action === 'MIRACLE') {
    draft.intvId = 'MIRACLE';
    draft.intvName = '기적 행사 (생사의 기로)';
    draft.dpCost = dc.miracleCost;
    draft.isFatal = false;
    draft.usedCrossroadsMiracle = true;
  } else if (action === 'POSSESS') {
    draft.isFatal = false;
    draft.usedPossess = true;
  } else {
    draft.isFatal = true;
  }
  return { tx: finalizeTurnTxFromDraft(S, draft), judgePreview: draft.judgePreview };
}

function finalizeTurnTxFromDraft(S, d) {
  const ar = S.activeRun, h = ar.heroLedger, m = ar.metrics, dm = ar.dimension;
  const sm = ar.spiritMentorId ? S.pantheon.find(x => x.id === ar.spiritMentorId) : null;
  const bl = ar.blessing;

  // Mentor, Schism, Limit Break, Legacy, Artifact, Rival, Arc, Org rolls
  const spawnMentor = !d.isFatal && !bl?.eff?.noMentor && !ar.worldMentor && m.turnCount >= 1 && m.turnCount <= 6 && h.realmIdx <= 3 && Math.random() < (d.intvId === 'FATE' ? 0.45 : 0.15);
  const gradMentor = !d.isFatal && Boolean(ar.worldMentor && ar.worldMentor.turnsLeft <= 1);
  const gradType = gradMentor ? pick(['노환 별세', '원수 복수', '스승 타락 · 청출어람']) : '';

  const smClash = sm && (['적대', '불신'].includes(sm.loyaltyTier) || (sm.valueTags?.includes('수호자') && ['피에 굶주린 전투광', '냉혹한 야심가'].includes(h.personality?.temp)));
  const schism = !d.isFatal && smClash && Math.random() < 0.18;

  // Limit Break (Fear or Dependency >= 80 -> 70% Darken / 30% Awaken)
  let limitBreak = '';
  if (!d.isFatal && !m.limitBreakTriggered && (h.relationToGod.fear >= 80 || h.relationToGod.dependency >= 80)) {
    const awakenP = bl?.eff?.awakenP || 0.30;
    limitBreak = Math.random() < awakenP ? 'AWAKEN' : 'DARKEN';
  }

  let tLeg = null;
  if (!d.isFatal && ar.availableLegacies.length && (d.intvId === 'FATE' || d.theme.id === 'SERENDIPITY' || d.baitId === 'BAIT_RUIN' || Math.random() < 0.25)) {
    tLeg = ar.availableLegacies[0];
  }

  const allowArt = !d.isFatal && (
    d.theme.id === 'SERENDIPITY' ||
    d.checkGrade === 'CRIT_OK' ||
    (d.theme.id === 'HUNT' && Math.random() < 0.20) ||
    (d.intvId === 'FATE' && Math.random() < 0.32)
  );
  const artRisk = allowArt && Math.random() < 0.35;
  const artTypeRoll = allowArt ? pick(['WEAPON', 'MANUAL', 'ELIXIR', 'RELIC']) : '';

  const trigRiv = !d.isFatal && !d.criRes && m.turnCount >= 2 && !h.rivalNemesis && Math.random() < 0.16;
  const newArc = !d.isFatal && (h.personality?.arc?.length || 1) < 3 && (gradMentor || d.bkRes === 'FAIL' || d.criRes === 'PARTIAL' || m.miracleCount >= 2 || (d.newAge >= 55 && h.age < 55)) && Math.random() < 0.45
    ? pick(ARC_SHIFTS.filter(x => x !== h.personality?.temp))
    : '';
  const foundOrg = Boolean(d.reqOrg && !d.isFatal && !h.foundedOrg && !bl?.eff?.noOrg && h.age >= 35 && h.stats.influence >= 45);
  const evolveMove = !d.isFatal && (d.bkRes === 'OK' || d.checkGrade === 'CRIT_OK') && (h.signatureMove?.tier || 1) < 4;
  const refused = d.intvId === 'WHISPER' && h.relationToGod.autonomy >= 70 && Math.random() < 0.20;

  const fullD = {
    ...d, spawnMentor, gradMentor, gradType, schism, hasMentor: Boolean(ar.worldMentor || sm),
    limitBreak, tLeg, allowArt, artRisk, artTypeRoll, trigRiv, newArc, foundOrg, evolveMove, refused
  };

  const baitObj = d.baitId ? BAITS.find(x => x.id === d.baitId) : null;
  const trialObj = d.trialId ? TRIALS.find(x => x.id === d.trialId) : null;

  const rules = [
    d.usedPossess
      ? `[강림 빙의] 죽음의 순간 신이 직접 육체에 빙의해 위기를 분쇄했다. interventionReport 작성.`
      : d.usedCrossroadsMiracle
        ? `[생사의 기로 · 기적 구명] 확정 사망 직전 신이 기적을 내려 목숨을 건졌다! interventionReport(방식·결과) 작성.`
        : d.intvId === 'IDLE'
          ? `[방치${d.isLeap ? ' · 10년 도약' : ''}] 신 미개입. 갈림길(${JSON.stringify(ar.currentChoices.map(x => x.label))}) 중 용사가 4축 인격대로 자율 결정.`
          : d.intvId === 'DROP_ART'
            ? `[이계 유물 투하] 타 차원 '${d.dropArt.name}'(${d.dropArt.from}) 투하! 이질적 힘의 융합과 interventionReport 작성.`
            : `[신적 개입: ${d.intvName}]${d.intvId === 'WHISPER' ? ` 유도:${d.chLbl}, 거부:${refused}.` : ''}${d.intvNote ? ` 지시:"${d.intvNote}".` : ''} interventionReport(howGodIntervened, interventionResult) 구체 작성.`,
    baitObj ? `[미끼 투하: ${baitObj.name}] 신이 흘린 소문에 용사의 기질(${h.personality.temp})답게 어떻게 반응했는지 서술.` : '',
    trialObj ? `[시련 투하: ${trialObj.name}] 신이 일부러 떨어뜨린 극한 시련을 뚫고 살아남는 장면 서술.` : '',
    d.autoElixir ? `[영약 자동 복용] 치명상 직전 보유 영약 '${d.autoElixir.name}'을 삼켜 구사일생으로 살아남은 장면을 반드시 묘사하라!` : '',
    d.usedWeapon ? `[무구 실사용] 보유 무구 '${d.usedWeapon.name}'을 실제로 꺼내 휘둘러 위력을 발휘한 장면을 넣어라.` : '',
    d.usedManual ? `[비급 활용] 보유 비급 '${d.usedManual.name}'의 구결을 떠올려 경지 돌파에 활용했다.` : '',
    d.bkRes ? `[경지 돌파 판정: ${d.bkRes === 'OK' ? `성공! '${d.nextRealm}' 도달 (위력 척도: ${d.nextFeat})` : `실패! '${d.nextRealm}'의 벽에 막혀 반동/내상`}] breakthroughStory에 전/후 위력 차이를 구체 묘사.` : '',
    evolveMove ? `[주력기 진화] 기존 주력기 '${h.signatureMove.name}'가 한 단계 진화한다. evolvedMoveName 작성.` : '',
    d.criRes ? `[최종 위기 ${d.criStageName} 판정: ${d.criRes}] crisisResultStory 작성.` : '',
    d.checkGrade === 'CRIT_OK' ? `[대성공] 예상 밖의 기막힌 묘수로 완승.` : d.checkGrade === 'CRIT_FAIL' ? `[대실패] 치명적인 실수로 큰 대가를 치름.` : '',
    sm ? `[수호령 멘토] 신전 영령 ${sm.name}(${sm.originGenre}·${sm.grade})의 머릿속 훈수를 mentorBeat에 1~2문장 작성.${schism ? ' 이번 턴 가치관 충돌로 결별(spiritSchismStory 작성)!' : ''}` : '',
    ar.worldMentor ? `[현세 스승] ${ar.worldMentor.name} 동행.${gradMentor ? ` [${gradType}] 졸업(mentorGradStory 작성)!` : ' mentorBeat 작성.'}` : '',
    spawnMentor ? `[현세 스승 조우] 이 세계의 스승을 새로 만나 newWorldMentor 작성.` : '',
    limitBreak ? `[한계 판정: ${limitBreak === 'AWAKEN' ? '초극 각성! 트라우마를 깨부수고 불굴의 의지로 각성' : '흑화 타락! 공포/의존에 잠식되어 이단화'}] limitBreakStory 작성.` : '',
    tLeg ? `[선대 유산 계승] '${tLeg.fromHeroName}'의 '${tLeg.name}' 계승(inheritedLegacyStory 작성).` : '',
    allowArt ? `[기연 획득] 분류 '${ARTIFACT_TYPES[artTypeRoll].label}(${artTypeRoll})'에 맞는 구체적 아이템(newArtifact: {name, type:"${artTypeRoll}", effectDesc, costNote}) 창작.${artRisk ? ' 반드시 costNote에 저주·추격자·대가 명시!' : ''}` : 'newArtifact는 null.',
    newArc ? `[인격 변이] 기질이 '${newArc}'(으)로 변이(arcShiftStory 작성).` : '',
    foundOrg ? `[문파·조직 창설] orgFounded({name, desc}) 작성.` : '',
    trigRiv ? `[타 신 용사 난입] 경쟁 신의 용사 난입 및 격퇴(rivalEncounter 작성).` : 'rivalEncounter는 null.',
    d.isFatal ? `[임종 확정] 이번 턴 반드시 사망(isHeroDead:true, nextChoices:[]).` : `[생존 보장] mustSurvive=true(isHeroDead:false). nextChoices 3개 필수.`
  ].filter(Boolean).join('\n- ');

  const prompt = `[Ledger] ${JSON.stringify({
    dim: { name: dm.name, genre: dm.worldGenre, power: dm.powerSystem, year: dm.currentYear, realm: dm.realmStages[h.realmIdx], realmFeat: dm.realmFeats?.[h.realmIdx] || '', crisis: dm.worldCrisis },
    hero: { name: h.name, age: h.age, origin: h.origin, personality: h.personality, signatureMove: h.signatureMove, stats: h.stats, physicalState: h.physicalState, artifacts: h.artifacts.filter(a => !a.used).map(a => `${a.name}(${a.type})`), relationToGod: h.relationToGod }
  })}
[테마: ${d.theme.name}] ${d.theme.hint}
[engineDirective] 경과:${d.yrEl}년, 새나이:${d.newAge}세, mustSurvive:${!d.isFatal}, isFatalTurn:${d.isFatal}
- ${rules}
출력 JSON: {"yearElapsed":${d.yrEl},"newAge":${d.newAge},"isHeroDead":${d.isFatal},"heroAutoDecision":"","chosenStyle":"패왕|책사|불굴|기습|이단","interventionReport":{"didIntervene":${d.intvId !== 'IDLE' || d.usedPossess || Boolean(baitObj) || Boolean(trialObj)},"howGodIntervened":"","interventionResult":""},"mentorBeat":"","newWorldMentor":null,"mentorGradStory":"","spiritSchismStory":"","breakthroughStory":"","evolvedMoveName":"","limitBreakStory":"","arcShiftStory":"","inheritedLegacyStory":"","rivalEncounter":null,"crisisResultStory":"","orgFounded":null,"newArtifact":null,"turnTitle":"","chronicleNarrative":"","heroMonologue":"","godPerceptionUpdate":"","stateMutations":{"statDeltas":{"POW":0,"INT":0,"WIL":0,"influence":0},"histImpactGain":45,"addedPhysicalTraits":[],"updatedRelationships":[{"name":"","role":"","status":""}],"ledgerOneLineSummary":""},"crisisAlert":{"isDeathImminent":false,"dangerLevel":"낮음|보통|높음|치명","dangerContext":""},"nextChoices":[{"choiceId":"A","label":"","description":"","riskTag":"안정|모험|비정|파격","tendencyHint":"패왕|책사|불굴|기습|이단"}]}`;

  return { id: uid('tx'), type: 'TURN', isHigh: false, validatorKey: 'TURN', directive: fullD, prompt };
}

/* =========================================================
 * 5. Finalization & Pantheon Enrollment
 * ========================================================= */
export function buildFinalizeTx(S) {
  const ar = S.activeRun, h = ar.heroLedger, m = ar.metrics, dm = ar.dimension, dt = dimCfg(dm.tier), doc = calcDoc(S);
  const pureCap = ar.blessing?.eff?.pureCap || 1.55;
  const effPure = clamp(Math.round((m.pureScore + (doc.id === 'OBS' ? 0.05 : 0)) * 100) / 100, 0.50, pureCap);
  const mDim = dt.m + (dm.fate === 'RUINED' ? 0.3 : 0);
  const bEnd = m.turnCount <= 2 ? 0 : Math.round(clamp(m.histImpact * 0.22 + (h.age >= 50 ? 65 : 30) + (dm.worldCrisis?.resolvedBy === h.name ? 120 : 0) + Math.random() * 45, 40, 300));
  const lScore = Math.round((m.histImpact * mDim) * effPure + bEnd);
  const gr = gradeByScore(lScore);
  const combatStyle = Object.entries(m.styleScores).sort((a, b) => b[1] - a[1])[0]?.[0] || '불굴';
  const loyalty = loyaltyFromLedger(h.relationToGod, m.miracleCount, h.personality?.godAtt);
  const realmName = dm.realmStages[h.realmIdx] || '-';
  const worldRank = getWorldRank(h);
  const triggers = shuffle(['OPEN', 'DYING', 'INHERIT', 'LAST_STAND']).slice(0, gr.au);

  const d = {
    heroName: h.name, dimName: dm.name, age: h.age, year: dm.currentYear,
    lScore, grade: gr.g, gradeTitle: gr.t, authCount: gr.au, dpReward: gr.dp,
    combatStyle, loyalty, histImpact: m.histImpact, mDim: Math.round(mDim * 10) / 10,
    effPure, bEnd, realmName, worldRank, triggers
  };

  const prompt = `[전설화 정산] ${JSON.stringify({ dim: { name: dm.name, genre: dm.worldGenre, crisis: dm.worldCrisis }, hero: h })}
[engineDirective] 등급:${gr.g}(${gr.t}), 도달경지:${realmName}(${worldRank}), 주력기:${h.signatureMove?.name}, L_score:${lScore}, 성향:${combatStyle}, 충성:${loyalty}, 권능개수:${gr.au}
권능 배열(authorities)은 정확히 ${gr.au}개를 생성하며, 각 권능의 발동 타이밍은 순서대로 ${JSON.stringify(triggers)}로 지정하라.
신전 첫 독백은 용사의 화법(${h.personality?.speech})·대신태도(${h.personality?.godAtt})·인격궤적(${(h.personality?.arc || []).join('→')})을 극명히 살려라.
출력 JSON: {"epithet":"","deathRecord":{"deathAge":${h.age},"deathYear":${dm.currentYear},"deathScene":"","lastWords":""},"dimensionAftermath":{"aftermathYear":${dm.currentYear + 100},"historicalVerdict":""},"valueTags":["현실주의|이상주의|수호자|학살자|광신|반역자|염세 중 2개"],"authorities":[{"name":"","trigger":"OPEN|DYING|INHERIT|LAST_STAND","originEvent":"","effectDescription":"","synergyCondition":""}],"pantheonArrival":{"primeAppearance":"","firstMonologueToGod":""}}`;

  return { id: uid('tx'), type: 'FINALIZE', isHigh: true, validatorKey: 'FINALIZE', directive: d, prompt };
}

function loyaltyFromLedger(rel, miracles, att) {
  if (att === '무심형' && rel.autonomy >= 70 && rel.fear < 40) return rel.faith >= 40 ? '헌신' : '경외';
  if (rel.fear >= 50 && rel.faith < 35) return '적대';
  if (rel.faith < 20 && rel.autonomy >= 75) return '불신';
  if (rel.faith >= 75 || (miracles >= 2 && rel.faith >= 55)) return '헌신';
  if (rel.faith >= 45) return '경외';
  return '계약';
}

export function acceptHeroToPantheon(S) {
  const ar = S.activeRun, pf = ar.pendingFinalization, d = pf.meta, h = ar.heroLedger, dm = ar.dimension;
  const maxS = godCfg(S.god.tier).slots;
  if (S.pantheon.length >= maxS) return { ok: false, msg: `신전 슬롯(${maxS})이 가득 찼습니다. 신전에서 영령을 용광로에 바치거나 제명하세요.` };

  const sm = ar.spiritMentorId ? S.pantheon.find(x => x.id === ar.spiritMentorId) : null;
  const tObj = TEMPERAMENTS.find(x => x.name === h.personality?.temp);
  const legMul = tObj?.eff?.leg || 1;
  const validTrigs = Object.keys(AUTHORITY_TRIGGERS);
  const authorities = (pf.authorities || []).slice(0, d.authCount).map((au, i) => ({
    ...au,
    trigger: validTrigs.includes(au.trigger) ? au.trigger : (d.triggers[i] || 'OPEN')
  }));

  const hero = {
    id: uid('hero'), name: h.name, epithet: pf.epithet, grade: d.grade, lScore: d.lScore,
    combatStyle: d.combatStyle, realmName: d.realmName, worldRank: d.worldRank,
    signatureMove: h.signatureMove,
    stats: { POW: h.stats.POW, INT: h.stats.INT, WIL: h.stats.WIL, LEG: clamp(Math.round((d.lScore / 32) * legMul), 15, 100) },
    pureScore: d.effPure, loyaltyTier: d.loyalty, valueTags: (pf.valueTags || []).slice(0, 2),
    originDimId: dm.id, originDimName: dm.name, originGenre: dm.worldGenre,
    authorities, artifacts: (h.artifacts || []).filter(a => !a.used),
    inheritedLegacies: (h.inheritedLegacies || []).slice(),
    personality: h.personality,
    mentorId: sm?.id || null, schismId: ar.spiritSchismId || null,
    crossMentor: Boolean(sm && sm.originGenre !== dm.worldGenre),
    equippedRelicId: null, injuryTurns: 0, record: { wins: 0, losses: 0 },
    primeAppearance: pf.pantheonArrival.primeAppearance,
    firstMonologue: pf.pantheonArrival.firstMonologueToGod,
    chronicleSummary: h.keyHistorySummary.slice(-6)
  };

  S.pantheon.unshift(hero);
  let arch = S.dimensionArchive.find(x => x.dimId === dm.id);
  if (!arch) {
    arch = {
      dimId: dm.id, name: dm.name, tier: dm.tier, worldGenre: dm.worldGenre, powerSystem: dm.powerSystem,
      realmStages: dm.realmStages, realmFeats: dm.realmFeats || [], worldCrisis: dm.worldCrisis,
      fate: dm.fate || 'ACTIVE', orgs: dm.orgs || [], calendarName: dm.calendarName || '역년',
      culturalTone: dm.culturalTone || '', eraAndLaw: dm.eraAndLaw, factions: dm.dominantFactions || [],
      latestYear: pf.deathRecord.deathYear || dm.currentYear, heroes: [], legacies: []
    };
    S.dimensionArchive.unshift(arch);
  } else {
    arch.eraAndLaw = dm.eraAndLaw; arch.worldCrisis = dm.worldCrisis; arch.fate = dm.fate || arch.fate;
    arch.tier = dm.tier; arch.orgs = dm.orgs || arch.orgs;
    arch.latestYear = Math.max(Number(arch.latestYear) || 0, Number(pf.deathRecord.deathYear) || dm.currentYear);
  }

  arch.heroes.push({
    heroId: hero.id, name: hero.name, epithet: hero.epithet, grade: hero.grade, realmName: hero.realmName,
    deathAge: pf.deathRecord.deathAge, deathYear: pf.deathRecord.deathYear,
    aftermath: pf.dimensionAftermath.historicalVerdict, summary: hero.chronicleSummary, inherited: hero.inheritedLegacies
  });

  const newLegs = [];
  hero.artifacts.slice(0, 2).forEach(a => {
    const clean = a.name.replace(/^\[이계\]\s*/, '');
    if (!arch.legacies.some(l => l.name === clean)) {
      newLegs.push({ id: uid('leg'), name: clean, artType: a.type, type: ARTIFACT_TYPES[a.type]?.label || '유물', fromHeroName: hero.name, fromHeroGrade: hero.grade, originDesc: a.effectDesc || `${hero.name}의 유물`, claimedBy: null });
    }
  });
  if (authorities[0]) {
    const ln = `${authorities[0].name}의 전승`;
    if (!arch.legacies.some(l => l.name === ln)) {
      newLegs.push({ id: uid('leg'), name: ln, artType: 'MANUAL', type: '비기', fromHeroName: hero.name, fromHeroGrade: hero.grade, originDesc: authorities[0].effectDescription, claimedBy: null });
    }
  }
  arch.legacies = [...newLegs, ...(arch.legacies || [])].slice(0, 8);

  applyDp(S, d.dpReward);
  S.activeRun = createEmptyRun();
  return { ok: true, hero };
}

/* =========================================================
 * 6. Pantheon Soul Forge, Healing, Chat & Spar
 * ========================================================= */
export function forgeAbsorbHero(S, sacrificeId, targetId, statKey = 'POW') {
  if (sacrificeId === targetId) return { ok: false, msg: '같은 영령을 선택할 수 없습니다.' };
  if (isSpiritBusy(S, sacrificeId)) return { ok: false, msg: '수호령 파견 중인 영령은 바칠 수 없습니다.' };
  const sac = S.pantheon.find(x => x.id === sacrificeId);
  const tgt = S.pantheon.find(x => x.id === targetId);
  if (!sac || !tgt) return { ok: false, msg: '영령을 찾을 수 없습니다.' };

  const boost = ['S', 'SS', 'SSS'].includes(sac.grade) ? 5 : ['A', 'B'].includes(sac.grade) ? 4 : 3;
  tgt.stats[statKey] = clamp((tgt.stats[statKey] || 10) + boost, 1, 100);
  const li = LOYALTY_ORDER.indexOf(tgt.loyaltyTier);
  if (li >= 0 && li < LOYALTY_ORDER.length - 1) tgt.loyaltyTier = LOYALTY_ORDER[li + 1];
  S.pantheon = S.pantheon.filter(x => x.id !== sacrificeId);
  return { ok: true, msg: `${sac.name}의 영혼을 주입해 ${tgt.name}의 ${statKey} +${boost}, 충성도 [${tgt.loyaltyTier}] 강화!` };
}

export function forgeExtractRelic(S, sacrificeId) {
  if (isSpiritBusy(S, sacrificeId)) return { ok: false, msg: '수호령 파견 중인 영령은 추출할 수 없습니다.' };
  const sac = S.pantheon.find(x => x.id === sacrificeId);
  if (!sac) return { ok: false, msg: '영령을 찾을 수 없습니다.' };
  const au = sac.authorities?.[0] || { name: `${sac.name}의 잔영`, trigger: 'OPEN', effectDescription: '생전의 의지를 전장에 투사한다.' };
  const relic = {
    id: uid('rel'),
    name: `${au.name} (성물)`,
    trigger: au.trigger || 'OPEN',
    fromHero: `${sac.name}(${sac.grade})`,
    effectDesc: au.effectDescription || '고유 권능 효과 추가 발동'
  };
  S.relics.unshift(relic);
  S.pantheon = S.pantheon.filter(x => x.id !== sacrificeId);
  return { ok: true, relic, msg: `${sac.name}에게서 공용 성물 [${relic.name}] 추출 완료!` };
}

export function equipRelic(S, heroId, relicId) {
  const h = S.pantheon.find(x => x.id === heroId);
  if (!h) return false;
  if (!relicId) { h.equippedRelicId = null; return true; }
  S.pantheon.forEach(p => { if (p.equippedRelicId === relicId) p.equippedRelicId = null; });
  h.equippedRelicId = relicId;
  return true;
}

export function healHero(S, heroId) {
  const h = S.pantheon.find(x => x.id === heroId);
  if (!h || !h.injuryTurns) return { ok: false, msg: '치료할 부상이 없습니다.' };
  const c = getHealCost(h.injuryTurns);
  if (S.god.dp < c) return { ok: false, msg: `신력 부족 (${c} DP 필요)` };
  applyDp(S, -c);
  h.injuryTurns = 0;
  return { ok: true };
}

export function banishHero(S, heroId) {
  if (isSpiritBusy(S, heroId)) return { ok: false, msg: '수호령 파견 중인 영령은 제명할 수 없습니다.' };
  S.pantheon = S.pantheon.filter(x => x.id !== heroId);
  return { ok: true };
}

export function buildPantheonChatTx(S, idA, idB) {
  const a = S.pantheon.find(x => x.id === idA) || S.pantheon[0];
  const b = S.pantheon.find(x => x.id === idB && x.id !== a?.id) || S.pantheon.find(x => x.id !== a?.id);
  if (!a || !b) return null;
  const prompt = `[신전 회랑 회화] 서로 다른(또는 사제·선후대) 영령 둘의 생생한 대화 5줄. 각자의 화법(${a.personality?.speech || ''} vs ${b.personality?.speech || ''})과 기벽을 극명히 살려라.
영령A: ${JSON.stringify({ name: a.name, epithet: a.epithet, dim: a.originDimName, genre: a.originGenre, realm: a.realmName, personality: a.personality, loyalty: a.loyaltyTier })}
영령B: ${JSON.stringify({ name: b.name, epithet: b.epithet, dim: b.originDimName, genre: b.originGenre, realm: b.realmName, personality: b.personality, loyalty: b.loyaltyTier })}
출력 JSON: {"mood":"","lines":[{"speaker":"","beat":"","text":""}]}`;
  return { id: uid('tx'), type: 'PAN_CHAT', isHigh: true, validatorKey: 'PAN_CHAT', directive: { a, b }, prompt };
}

export function buildPantheonSparTx(S, idA, idB) {
  const a = S.pantheon.find(x => x.id === idA) || S.pantheon[0];
  const b = S.pantheon.find(x => x.id === idB && x.id !== a?.id) || S.pantheon.find(x => x.id !== a?.id);
  if (!a || !b) return null;
  const syn = { type: '계약', mult: 1, crit: 0 };
  const cA = calcFighterCp(S, { ...a, hp: 1 }, b, 0, 2, syn, [], 0, { isAlly: false });
  const cB = calcFighterCp(S, { ...b, hp: 1 }, a, 0, 2, syn, [], 0, { isAlly: false });
  const win = Math.random() < Math.pow(cA.cp, 3) / (Math.pow(cA.cp, 3) + Math.pow(cB.cp, 3)) ? a : b;
  const prompt = `[신전 모의 대련] 부상 없는 전력 대련(220자). 승자: ${win.name}. A:${a.name}(${a.originGenre}, 주력기:${a.signatureMove?.name || '-'}, CP ${cA.cp}) vs B:${b.name}(${b.originGenre}, 주력기:${b.signatureMove?.name || '-'}, CP ${cB.cp}).
출력 JSON: {"narrative":"","aftermathLine":""}`;
  return { id: uid('tx'), type: 'PAN_SPAR', isHigh: false, validatorKey: 'PAN_SPAR', directive: { a, b, win, cA: cA.cp, cB: cB.cp }, prompt };
}

/* =========================================================
 * 7. Holy War: Combat Math, 4-Triggers, 3-Tactics, AI
 * ========================================================= */
export function heroBaseCp(h, w = [0.35, 0.25, 0.20, 0.20]) {
  const k = gradeInfo(h.grade).k, s = h.stats;
  return (w[0] * s.POW + w[1] * s.INT + w[2] * s.WIL + w[3] * s.LEG) * k;
}

export function calcTeamSynergy(allies, laws = []) {
  const col = laws.includes('LAW_COLOSSEUM');
  const CLASH = [['수호자', '학살자'], ['광신', '반역자'], ['이상주의', '염세'], ['질서', '혼돈']];
  let type = '사무적 계약', mult = 1.0, note = '서로 다른 차원의 개인 기량 승부.', noLegacy = false, crit = 0;
  let mentorPair = false, schismPair = false, sameDim = false, clash = false, shared = false;

  for (let i = 0; i < allies.length; i++) {
    for (let j = i + 1; j < allies.length; j++) {
      const a = allies[i], b = allies[j];
      if (a.mentorId === b.id || b.mentorId === a.id) mentorPair = true;
      if (a.schismId === b.id || b.schismId === a.id) schismPair = true;
      if (a.originDimId && a.originDimId === b.originDimId) sameDim = true;
      const ta = a.valueTags || [], tb = b.valueTags || [];
      if (ta.some(x => tb.includes(x))) shared = true;
      if (CLASH.some(([x, y]) => (ta.includes(x) && tb.includes(y)) || (ta.includes(y) && tb.includes(x)))) clash = true;
      if ((a.loyaltyTier === '헌신' && b.loyaltyTier === '적대') || (b.loyaltyTier === '헌신' && a.loyaltyTier === '적대')) clash = true;
    }
  }

  if (mentorPair) { type = '사제지간(신전 전승)'; mult = 1.14; note = '수호령 멘토와 제자 합동 출진! 유산 전승 50% 할인.'; }
  else if (schismPair || (sameDim && clash)) { type = '역사적 인연(숙적)'; mult = 0.94; note = '결별한 사제 또는 같은 세계 숙적. 치명 마진 +0.04.'; crit = 0.04; }
  else if (sameDim) { type = '역사적 인연(우호)'; mult = 1.12; note = '동일 세계 선·후대 유대. 유산 전승 50% 할인.'; }
  else if (clash) { type = '심각한 불화'; mult = 0.92; noLegacy = true; note = '가치관 충돌. 유산 전승 불가.'; }
  else if (shared) { type = '신념 공명'; mult = 1.08; note = '가치관 공명.'; }

  if (col) {
    if (mult > 1) mult = 1 + (mult - 1) * 0.5;
    if (type === '심각한 불화') { mult = 1.0; crit += 0.06; note = '[배신의 원형극장] 불화 페널티 삭제·1.05배·마진 +0.06.'; }
  }
  return { type, mult, note, noLegacy, crit };
}

function fighterTriggers(S, fighter) {
  const list = (fighter.authorities || []).map(a => a.trigger).filter(Boolean);
  if (fighter.equippedRelicId) {
    const rel = (S.relics || []).find(r => r.id === fighter.equippedRelicId);
    if (rel?.trigger) list.push(rel.trigger);
  }
  return list;
}

export function calcFighterCp(S, f, opp, posIdx, teamLen, syn, laws, dpBet, opts = {}) {
  const { hasCounter = false, hasLegacy = false, isLast = false, isAlly = false, enemyAiId = '', tactic = '', oppTactic = '', prevAllyLost = false } = opts;
  let w = [0.35, 0.25, 0.20, 0.20];
  if (f.combatStyle === '패왕') w[0] += 0.05;
  else if (f.combatStyle === '책사') w[1] += 0.05;
  else if (f.combatStyle === '불굴') w[2] += 0.05;
  if (laws.includes('LAW_BLOOD'))   { w[0] += 0.10; w[1] -= 0.10; }
  if (laws.includes('LAW_FOG'))     { w[1] += 0.10; w[0] -= 0.10; }
  if (laws.includes('LAW_MADNESS')) { w[1] -= 0.06; w[2] += 0.12; w[3] -= 0.06; }
  if (laws.includes('LAW_HISTORY')) { w[0] -= 0.05; w[1] -= 0.05; w[2] -= 0.05; w[3] += 0.15; }
  w = w.map(x => clamp(x, 0.10, 0.50));
  const wSum = w.reduce((a, b) => a + b, 0);
  w = w.map(x => x / wSum);

  const sBase = heroBaseCp(f, w);
  const mLoy = LOYALTY_MULT[f.loyaltyTier] || 1.0;

  let mType = 1.0;
  const winM = (laws.includes('LAW_MIRROR') ? 1.25 : 1.15) + (!isAlly && enemyAiId === '모사형' ? 0.08 : 0);
  const loseM = laws.includes('LAW_MIRROR') ? 0.78 : 0.88;
  if (STYLE_WIN[f.combatStyle] === opp.combatStyle) mType = winM;
  else if (STYLE_WIN[opp.combatStyle] === f.combatStyle) mType = loseM;

  const posName = posIdx === 0 ? '선봉' : (posIdx === teamLen - 1 ? '대장' : '중견');
  let mPos = posName === '선봉' ? 1.04 : (posName === '대장' ? 1.06 : 1.00);
  if (posName === '선봉' && (f.combatStyle === '패왕' || f.combatStyle === '기습')) mPos += 0.05;
  if (posName === '중견' && f.combatStyle === '책사') mPos += 0.08;
  if (posName === '대장' && f.combatStyle === '불굴') mPos += 0.08;

  const hasRelic = Boolean(f.equippedRelicId);
  let bAuth = clamp(((f.authorities?.length || 1) + (hasRelic ? 1 : 0)) * 0.06 + 0.04 + (f.crossMentor ? 0.05 : 0), 0.05, 0.44);
  if (laws.includes('LAW_HISTORY')) bAuth *= 1.3;

  const divCap = laws.includes('LAW_NO_DIVINITY') ? 0.18 : (laws.includes('LAW_MIRROR') ? 0.50 : 0.40);
  let divB = Math.min(divCap, 0.015 * Math.sqrt(Math.max(0, dpBet)));
  if (isLast && posName === '대장') divB *= 1.2;
  if (isAlly && hasPower(S, 'OVERCLOCK')) divB *= 1.15;
  if (!isAlly && oppTactic === 'COUNTER') divB *= 0.50; // Ally Counter tactic halves enemy divine blessing!

  let mLaw = 1.0;
  if (laws.includes('LAW_BLOOD'))       { if (f.combatStyle === '패왕') mLaw *= 1.08; if (f.combatStyle === '책사') mLaw *= 0.94; }
  if (laws.includes('LAW_FOG'))         { if (f.combatStyle === '책사' || f.combatStyle === '기습') mLaw *= 1.07; if (f.combatStyle === '패왕') mLaw *= 0.95; }
  if (laws.includes('LAW_NO_DIVINITY')) { if ((f.pureScore || 1) >= 1.15) mLaw *= 1.12; if ((f.pureScore || 1) <= 0.85) mLaw *= 0.90; }
  if (laws.includes('LAW_MADNESS'))     { if (f.combatStyle === '이단') mLaw *= 1.10; if (['적대', '불신'].includes(f.loyaltyTier)) mLaw *= 0.92; }
  if (laws.includes('LAW_HISTORY'))     { if (['A', 'S', 'SS', 'SSS'].includes(f.grade)) mLaw *= 1.06; if (['E', 'D', 'C'].includes(f.grade)) mLaw *= 0.94; }
  if (laws.includes('LAW_SUN') && f.combatStyle === '불굴') mLaw *= 1.08;
  if (laws.includes('LAW_COLOSSEUM') && syn.type === '심각한 불화') mLaw *= 1.05;
  mLaw = clamp(mLaw, 0.80, 1.25);

  // 4-Timing Authority Triggers
  const myTrigs = fighterTriggers(S, f);
  const oppTrigs = fighterTriggers(S, opp);
  const trigNotes = [];
  let mTrig = 1.0;
  let marginAdd = 0;

  if (oppTrigs.includes('OPEN')) { mTrig *= 0.93; trigNotes.push('적 [개전] 약화(-7%)'); }
  if (myTrigs.includes('INHERIT') && prevAllyLost) { mTrig *= 1.12; trigNotes.push('[계승] 발동(+12%)'); }
  if (myTrigs.includes('LAST_STAND') && (f.hp ?? 1) <= 0.50) { marginAdd += 0.10; trigNotes.push('[배수진] 마진+0.10'); }

  const passiveMul = (!isAlly && enemyAiId === '폭군형' && posIdx === 0 ? 1.10 : 1)
    * (isAlly && calcDoctrine(S).id === 'TYR' && ['패왕', '기습'].includes(f.combatStyle) ? 1.06 : 1)
    * (isAlly && tactic === 'COUNTER' ? 1.06 : 1);

  const extra = (hasCounter ? 1.07 : 1) * (hasLegacy ? (laws.includes('LAW_HISTORY') ? 1.18 : 1.12) : 1) * passiveMul * mTrig;
  const cp = Math.round(sBase * mLoy * mType * (1 + bAuth) * (1 + divB) * mPos * syn.mult * (f.hp ?? 1) * mLaw * extra * 10) / 10;

  return {
    cp, mType: Math.round(mType * 100) / 100, mDiv: Math.round((1 + divB) * 100) / 100,
    mLaw: Math.round(mLaw * 100) / 100, trigNotes, marginAdd, hasDying: myTrigs.includes('DYING')
  };
}

function decideEnemyAI(war, allyFighter) {
  const ai = war.rival.aiArchetype, laws = war.laws, cm = laws.includes('LAW_NO_DIVINITY') ? 1.5 : 1;
  const rc = Math.round(40 * cm), lc = Math.round(50 * cm), sc = Math.round((laws.includes('LAW_FOG') ? 15 : 30) * cm);
  const cap = godCfg(war.rival.tier).eCap;
  const acts = []; let eLeg = false, eBet = 0;
  const ef = war.enemies[war.ei];
  const eLost = war.round > 1 && war.lastWinner === 'ALLY';
  const eWon  = war.round > 1 && war.lastWinner === 'ENEMY';
  const canSw = war.enemies.length >= 3 && !war.eSwapped && war.ei === 1 && eLost && war.enemyDp >= sc;

  if (ai === '폭군형') {
    if (war.round === 1) eBet = Math.min(cap, Math.round(war.enemyDp * 0.5));
    else if (eWon && ef.hp <= 0.75 && !ef.repaired && war.enemyDp >= rc) { war.enemyDp -= rc; ef.hp = Math.min(1, ef.hp + (laws.includes('LAW_SUN') ? 0.12 : 0.20)); ef.repaired = true; acts.push('응급 수복'); }
    else if (eLost && war.ei === 1) eBet = Math.min(cap, war.enemyDp);
  } else if (ai === '거머리형') {
    if (eLost && war.enemyDp >= lc) { war.enemyDp -= lc; eLeg = true; acts.push('유산 전승'); }
    eBet = Math.min(cap, Math.round(war.enemyDp * 0.35));
  } else if (ai === '모사형') {
    if (war.round > 1) {
      if (canSw && STYLE_WIN[allyFighter.combatStyle] === ef.combatStyle) { war.enemyDp -= sc; [war.enemies[1], war.enemies[2]] = [war.enemies[2], war.enemies[1]]; war.eSwapped = true; acts.push('순번 교체'); }
      if (STYLE_WIN[war.enemies[war.ei].combatStyle] === allyFighter.combatStyle) eBet = Math.min(cap, Math.round(war.enemyDp * 0.6));
    }
  } else if (ai === '수호신형') {
    if (war.ei === war.enemies.length - 1) {
      if (eLost && war.enemyDp >= lc) { war.enemyDp -= lc; eLeg = true; acts.push('유산 전승'); }
      eBet = Math.min(cap, war.enemyDp);
    } else eBet = Math.min(cap, Math.round(war.enemyDp * 0.12));
  } else if (ai === '광신교주형') {
    eBet = Math.min(cap, Math.round(war.enemyDp * pick([0, 0.35, 0.7])));
  } else {
    const p = Math.pow(heroBaseCp(ef) * ef.hp, 3) / (Math.pow(heroBaseCp(allyFighter) * allyFighter.hp, 3) + Math.pow(heroBaseCp(ef) * ef.hp, 3));
    if (p >= 0.40 && p <= 0.65) eBet = Math.min(cap, Math.round(war.enemyDp * 0.35));
    else if (eLost && war.enemyDp >= lc) { war.enemyDp -= lc; eLeg = true; acts.push('유산 전승'); }
  }

  eBet = clamp(Math.round(eBet / 10) * 10, 0, Math.min(cap, war.enemyDp));
  if (eBet > 0) { war.enemyDp -= eBet; acts.push(`신력 가호(${eBet}DP)`); }
  return { eLeg, eBet, text: acts.length ? acts.join(' + ') : '관망' };
}

export function buildScoutTx(S, mode = 'normal') {
  const isFinal = mode === 'final';
  const tier = isFinal ? 6 : S.god.tier;
  const gc = godCfg(tier);
  const aiObj = isFinal ? AI_TYPES[5] : pick(AI_TYPES);
  const tLen = isFinal ? 5 : (tier === 1 ? 2 : 3);
  const grudge = mode === 'grudge' && S.rivalGrudges.length ? S.rivalGrudges[0] : null;
  const laws = [];
  if (tier === 2 || tier === 3) laws.push(pick(BATTLEFIELD_LAWS.slice(0, 7)).id);
  else if (tier === 4 || tier === 5) { const p = shuffle(BATTLEFIELD_LAWS.slice(0, 7)); laws.push(p[0].id, p[1].id); }
  else if (tier === 6) laws.push('LAW_MIRROR', pick(BATTLEFIELD_LAWS.slice(0, 7)).id);

  // Dynamic Floor Scaling
  const topN = S.pantheon.slice().sort((a, b) => heroBaseCp(b) - heroBaseCp(a)).slice(0, tLen);
  const pTop = topN.length ? topN.reduce((s, h) => s + heroBaseCp(h), 0) / topN.length : 0;
  const dynAdd = pTop > gc.eCp[1] * 1.10 ? Math.min(gc.eCp[1] * 0.45, (pTop - gc.eCp[1]) * 0.55) : 0;
  const baseOne = (gc.eCp[0] + Math.random() * (gc.eCp[1] - gc.eCp[0]) + dynAdd) * (isFinal ? 1.15 : 1);

  const splits = tLen === 2 ? [aiObj.split[0] + aiObj.split[1] * 0.5, aiObj.split[2] + aiObj.split[1] * 0.5] : tLen === 5 ? [0.18, 0.19, 0.20, 0.20, 0.23] : aiObj.split;
  const pos = tLen === 2 ? ['선봉', '대장'] : tLen === 5 ? ['선봉', '차봉', '중견', '부장', '대장'] : ['선봉', '중견', '대장'];
  const trigs = Object.keys(AUTHORITY_TRIGGERS);

  const spec = splits.map((sp, i) => {
    const tgt = baseOne * tLen * sp;
    const gIdx = clamp(Math.floor(tier - 1 + (sp > 1 / tLen + 0.05 ? 1 : (sp < 1 / tLen - 0.05 ? -1 : 0)) + (Math.random() < 0.35 ? 1 : 0)), 0, 7);
    const gr = GRADES[gIdx];
    const avg = clamp(Math.round(tgt / gr.k), 25, 99);
    const st = pick(aiObj.prefs);
    return {
      position: pos[i], grade: gr.g, combatStyle: st, auN: gc.eAu,
      trigger: trigs[(i + tier) % 4],
      pureScore: aiObj.id === '광신교주형' ? 0.82 : 1.12,
      loyaltyTier: aiObj.id === '광신교주형' ? '헌신' : '경외',
      stats: { POW: clamp(avg + (st === '패왕' ? 8 : 0), 18, 100), INT: clamp(avg + (st === '책사' ? 8 : 0), 18, 100), WIL: clamp(avg + (st === '불굴' ? 8 : 0), 18, 100), LEG: clamp(avg, 18, 100) }
    };
  });

  const gNote = isFinal
    ? '[최종 보스전: 태초의 관측자] 플레이어조차 장기말로 두었던 최상위 신과 5인 초월 영령단!'
    : (grudge ? `[숙적 재회 · 정찰 첩보 확보] 적 신:'${grudge.godName}', 선봉:'${grudge.heroName}'(${grudge.dimName} 악연).` : '');

  const prompt = `[적대 신 생성] 위계:${tier}, AI:${aiObj.id}(${aiObj.hint}), 인원:${tLen}명. ${gNote}
전장 법칙: ${laws.map(id => lawInfo(id)?.name).join(', ') || '표준'}
명세: ${JSON.stringify(spec.map(r => ({ position: r.position, grade: r.grade, combatStyle: r.combatStyle, auN: r.auN })))}
출력 JSON: {"rivalGod":{"name":"","aiArchetype":"${aiObj.id}","philosophy":"","tacticalSignature":"","tauntBeforeWar":""},"battlefield":{"name":"","activeLawIds":${JSON.stringify(laws)},"sensoryAtmosphere":""},"enemyRoster":[{"position":"","name":"","epithet":"","originDimensionBrief":"","lifeSummary":"","combatStyle":"","authorities":[{"name":"","effectDescription":""}],"scoutIntelSnippet":""}]}`;

  return { id: uid('tx'), type: 'SCOUT', isHigh: false, validatorKey: 'SCOUT', directive: { tier, ai: aiObj.id, laws, spec, grudge, isFinal, intelRevealed: Boolean(grudge) }, prompt };
}

export function buildPrebattleTx(S, rivalId, teamIds, lawOverride = 'KEEP') {
  const riv = S.holyWar.availableRivals.find(x => x.id === rivalId);
  if (!riv || teamIds.length !== riv.roster.length) return null;
  let laws = [...riv.laws];
  if (hasPower(S, 'LOCK_LAW') && lawOverride !== 'KEEP') {
    laws = lawOverride === 'NULLIFY' ? laws.slice(1) : [lawOverride, ...laws.slice(1)];
  }
  const mx = riv.roster.length;
  const pos = mx === 2 ? ['선봉', '대장'] : mx === 5 ? ['선봉', '차봉', '중견', '부장', '대장'] : ['선봉', '중견', '대장'];
  const allies = teamIds.map((id, i) => ({ ...JSON.parse(JSON.stringify(S.pantheon.find(x => x.id === id))), pos: pos[i], hp: 1, repaired: false, defeated: false, wins: 0, injury: 0 }));
  const enemies = riv.roster.map(e => ({ ...JSON.parse(JSON.stringify(e)), hp: 1, repaired: false, defeated: false }));
  const synergy = calcTeamSynergy(allies, laws);

  S.holyWar.currentWar = {
    rival: riv, laws, allies, enemies, synergy,
    ai: 0, ei: 0, round: 1, enemyDp: godCfg(riv.tier).eDp * (riv.isFinal ? 1.5 : 1),
    swapped: false, eSwapped: false, lastWinner: null,
    logs: [], preDialogue: null, finished: false, won: false, conclusion: null
  };

  const prompt = `[성전 대기실 회화] 아군 ${mx}인의 짧은 대화(4~5줄). 사제지간/동일세계/결별 숙적과 각자 화법을 살려라.
적 신: ${riv.name} — ${riv.tauntBeforeWar} / 팀 관계: ${synergy.type}
아군: ${JSON.stringify(allies.map(a => ({ pos: a.pos, name: a.name, epithet: a.epithet, speech: a.personality?.speech, loyalty: a.loyaltyTier })))}
출력 JSON: {"tensionMood":"","dialogues":[{"speakerName":"","actionBeat":"","line":""}],"synergyFlavorNote":""}`;

  return { id: uid('tx'), type: 'PREBATTLE', isHigh: true, validatorKey: 'PREBATTLE', directive: { allies, synergy }, prompt };
}

export function buildRoundTx(S, { bet = 0, useRep = false, useLeg = false, useSwp = false, tacticId = 'ASSAULT' }) {
  const w = S.holyWar.currentWar, laws = w.laws, cm = laws.includes('LAW_NO_DIVINITY') ? 1.5 : 1;
  const rc = Math.round(40 * cm);
  const lc = Math.round((['역사적 인연(우호)', '사제지간(신전 전승)'].includes(w.synergy.type) ? 25 : 50) * cm);
  const sc = Math.round((laws.includes('LAW_FOG') ? 15 : 30) * cm);
  const spent = (useRep ? rc : 0) + (useLeg ? lc : 0) + (useSwp ? sc : 0) + bet;
  if (spent > S.god.dp) return { error: `신력이 부족합니다 (${spent} DP 필요).` };

  const ws = JSON.parse(JSON.stringify(w));
  if (useSwp) { [ws.allies[1], ws.allies[2]] = [ws.allies[2], ws.allies[1]]; ws.swapped = true; }
  const af = ws.allies[ws.ai];
  if (useRep) { af.hp = Math.min(1, af.hp + (laws.includes('LAW_SUN') ? 0.12 : 0.20)); af.repaired = true; }
  const eAi = decideEnemyAI(ws, af);
  const ef = ws.enemies[ws.ei];
  const aiId = ws.rival.aiArchetype;

  const aCnt = ws.round > 1 && ws.lastWinner === 'ENEMY' && ws.ai === 1 && ws.allies.length >= 3;
  const eCnt = ws.round > 1 && ws.lastWinner === 'ALLY' && ws.ei === 1 && ws.enemies.length >= 3;

  const aC = calcFighterCp(S, af, ef, ws.ai, ws.allies.length, ws.synergy, laws, bet, {
    hasCounter: aCnt, hasLegacy: useLeg, isLast: ws.ai === ws.allies.length - 1,
    isAlly: true, tactic: tacticId, prevAllyLost: ws.round > 1 && ws.lastWinner === 'ENEMY'
  });
  const eSyn = { type: aiId === '정석 패자형' ? '정석 패자' : '계약', mult: aiId === '정석 패자형' ? 1.12 : 1 };
  const eC = calcFighterCp(S, ef, af, ws.ei, ws.enemies.length, eSyn, laws, eAi.eBet, {
    hasCounter: eCnt, hasLegacy: eAi.eLeg, isLast: ws.ei === ws.enemies.length - 1,
    isAlly: false, enemyAiId: aiId, oppTactic: tacticId, prevAllyLost: ws.round > 1 && ws.lastWinner === 'ALLY'
  });

  let pWin = Math.pow(aC.cp, 3) / (Math.pow(aC.cp, 3) + Math.pow(eC.cp, 3));
  const jit = (af.combatStyle === '이단' || ef.combatStyle === '이단' ? 0.08 : 0) + (laws.includes('LAW_MADNESS') ? 0.05 : 0);
  if (jit) pWin = clamp(pWin + (Math.random() * 2 - 1) * jit, 0.03, 0.97);

  let rawMargin = pWin - Math.random() + (ws.synergy.crit || 0) + aC.marginAdd - eC.marginAdd;
  if (rawMargin >= 0 && tacticId === 'ASSAULT') rawMargin += 0.08;
  const margin = Math.round(rawMargin * 1000) / 1000;
  const allyWon = margin >= 0;
  const outcome = margin >= 0.35 ? '압승' : (margin >= 0.10 ? '승리' : (margin >= 0 ? '신승' : (margin >= -0.25 ? '석패' : '완패')));

  let loss = Math.abs(margin) >= 0.35 ? 0.10 : (Math.abs(margin) >= 0.10 ? 0.28 : 0.50);
  if (laws.includes('LAW_BLOOD')) loss += 0.08;
  const wF = allyWon ? af : ef, lF = allyWon ? ef : af, lPos = allyWon ? ws.ei : ws.ai;
  if (laws.includes('LAW_SUN') && wF.combatStyle !== '불굴') loss += 0.10;
  if (lPos === 0) loss += (lF.combatStyle === '기습' ? 0.12 : 0.08);

  const notes = [...aC.trigNotes];
  if (allyWon && eC.hasDying) { loss += 0.14; notes.push('적 [유언] 반격(-14%)'); }
  if (!allyWon && aC.hasDying) { loss += 0.14; notes.push('아군 [유언] 폭탄(-14%)'); }
  if (!allyWon && tacticId === 'ATTRITION') { loss += 0.12; notes.push('[지구전] 적 추가 소모(-12%)'); }
  if (allyWon && aiId === '거머리형') { loss += 0.06; notes.push('적 거머리 패시브(-6%)'); }
  if (allyWon && aiId === '광신교주형') { loss += 0.10; notes.push('적 광신 자폭(-10%)'); }
  if (!allyWon && aiId === '수호신형' && ws.ei === ws.enemies.length - 1) { loss *= 0.80; notes.push('적 수호신 패시브'); }

  const wHp = Math.max(0.25, Math.round((wF.hp - loss) * 100) / 100);
  let allyInjury = outcome === '압승' ? 0 : (outcome === '승리' ? 1 : (outcome === '완패' ? 5 : 3));
  if (!allyWon && tacticId === 'ASSAULT') allyInjury++;

  let siphonDp = 0;
  if (allyWon && hasPower(S, 'SOUL_SIPHON') && ws.enemyDp > 0) {
    siphonDp = Math.round(ws.enemyDp * 0.25);
    ws.enemyDp -= siphonDp;
  }

  const tacName = WAR_TACTICS.find(t => t.id === tacticId)?.name || '강공';
  const d = {
    rd: ws.round, aN: af.name, eN: ef.name, aWon: allyWon, out: outcome,
    aDp: spent, aSw: useSwp, aRep: useRep, aLeg: useLeg, tacticName: tacName,
    eDpA: ws.enemyDp, eSwA: ws.eSwapped, eRep: ef.repaired && !w.enemies[w.ei].repaired,
    aHp: allyWon ? wHp : 0, eHp: allyWon ? 0 : wHp, wHp, aInj: allyInjury, siphonDp,
    eAi: eAi.text, notes,
    math: { aCp: aC.cp, eCp: eC.cp, aT: aC.mType, eT: eC.mType, aD: aC.mDiv, eD: eC.mDiv, aL: aC.mLaw, eL: eC.mLaw, pW: Math.round(pWin * 100), mg: margin, aB: bet, eB: eAi.eBet }
  };

  const prompt = `[성전 제${d.rd}라운드] 전장:${w.rival.battlefield.name} / 법칙:${laws.map(id => lawInfo(id)?.name).join(', ') || '표준'}
아군: ${af.name}(${af.epithet}, ${af.grade}, ${af.combatStyle}, 전술:${tacName}, 내구도 ${Math.round(af.hp * 100)}%, 권능:${af.authorities.map(x => x.name).join('/')})
적군: ${ef.name}(${ef.epithet}, ${ef.grade}, ${ef.combatStyle}, 내구도 ${Math.round(ef.hp * 100)}%, 권능:${ef.authorities.map(x => x.name).join('/')})
[engineDirective] 결과:${outcome}, 아군승리:${allyWon}, 적AI:${aiId}-${eAi.text}, 특수효과:${notes.join(' / ') || '없음'}, 승자잔존내구도:${Math.round(wHp * 100)}%
도입 1문장에 적 신 AI 개입과 아군 전술(${tacName})을 녹이고, 확정결과(${outcome})대로 240~320자 서술하라.
출력 JSON: {"roundNumber":${d.rd},"legacyTransferBeat":"","clashNarrative":"","decisiveExchange":{"winnerLine":"","loserLine":""},"aftermathCondition":""}`;

  return {
    tx: { id: uid('tx'), type: 'ROUND', isHigh: false, validatorKey: 'ROUND', directive: d, prompt },
    arenaPreview: { aName: af.name, eName: ef.name, allyWon, out: outcome, aHpAfter: d.aHp, eHpAfter: d.eHp, notes }
  };
}

export function buildConcludeWarTx(S) {
  const w = S.holyWar.currentWar;
  const unowned = STOLEN_POWERS.filter(p => !hasPower(S, p.id));
  const stolenPow = w.won && unowned.length ? pick(unowned) : null;
  const prompt = `[성전 결산] 아군 ${w.won ? '승리' : '패배'}${w.rival.isFinal ? ' (최종 보스: 태초의 관측자)' : ''}. 적 신: ${w.rival.name}. ${stolenPow ? `강탈 권능: ${stolenPow.name}(${stolenPow.desc})` : ''}
아군 기록: ${JSON.stringify(w.allies.map(a => ({ name: a.name, pos: a.pos, wins: a.wins, defeated: a.defeated, loyalty: a.loyaltyTier })))}
출력 JSON: {"warResultSummary":"","rivalGodReaction":"","stolenPowerFlavor":"","heroDebriefings":[{"heroName":"","battleRole":"","closingLineToGod":""}]}`;
  return { id: uid('tx'), type: 'CONCLUDE', isHigh: true, validatorKey: 'CONCLUDE', directive: { won: w.won, allies: w.allies, stolenPow, isFinal: w.rival.isFinal }, prompt };
}

/* =========================================================
 * 8. Validators, Compact Fallback & Transaction Commit
 * ========================================================= */
export const VALIDATORS = {
  EXPLORE:   o => o?.dimension?.name && Array.isArray(o?.candidates) && o.candidates.length === 3,
  TURN:      o => o?.turnTitle && o?.chronicleNarrative && o?.stateMutations,
  FINALIZE:  o => o?.epithet && o?.deathRecord && o?.dimensionAftermath && Array.isArray(o?.authorities),
  SCOUT:     o => o?.rivalGod?.name && Array.isArray(o?.enemyRoster) && o.enemyRoster.length >= 2,
  PREBATTLE: o => Array.isArray(o?.dialogues) && o.dialogues.length >= 2,
  ROUND:     o => o?.clashNarrative && o?.decisiveExchange,
  CONCLUDE:  o => o?.warResultSummary && o?.rivalGodReaction,
  PAN_CHAT:  o => Array.isArray(o?.lines) && o.lines.length >= 2,
  PAN_SPAR:  o => o?.narrative && o?.aftermathLine
};

export function buildFallback(tx) {
  const d = tx.directive;
  switch (tx.type) {
    case 'EXPLORE': {
      const g = d.gObj || WORLD_GENRES[0], re = d.reDim;
      return {
        dimension: re
          ? { name: re.name, tier: re.tier, worldGenre: re.worldGenre, powerSystem: re.powerSystem, realmStages: re.realmStages, worldCrisis: re.worldCrisis, startYear: d.startYear, calendarName: re.calendarName, eraAndLaw: `${re.eraAndLaw} 세월이 흘러 선대의 전설이 왜곡된 채 새 시대가 열렸다.`, culturalTone: re.culturalTone, dominantFactions: re.factions }
          : { name: `${g.name.replace(' 세계', '')} · 아르카디아`, tier: d.tier, worldGenre: g.name, powerSystem: g.power, realmStages: g.realms, worldCrisis: { name: '심연의 대재앙', desc: '세계를 잠식하는 거대한 위협.' }, startYear: 1020, calendarName: '성력', eraAndLaw: `${g.power}이(가) 지배하는 광활한 세계.`, culturalTone: `${g.name} 서사 문체`, dominantFactions: ['대륙 연맹', '탐사 길드', '심연 교단'] },
        candidates: d.vessels.map((v, i) => ({
          slotIndex: i, name: ['카를 하인츠', '윤서진', '마테오 반'][i], age: 18 + i * 3, gender: i === 1 ? '여' : '남',
          socialStatus: ['몰락 문파 제자', '괴수 사냥꾼', '유적 도굴꾼'][i],
          currentPredicament: `${d.pers[i].temp} 기질로 험난한 세계를 버티고 있다.`,
          flaw: d.pers[i].quirk, signatureMoveName: ['녹슨 쾌검', '야생 사냥술', '변칙 단검술'][i],
          sensoryClue: { scent: v.clue.split(',')[0], color: v.clue.split(',')[1] || '잿빛', omen: '격동의 잔상' },
          firstLine: `"${d.pers[i].desire}만 이룰 수 있다면야."`, initialStats: { POW: 14 + i, INT: 15, WIL: 15 }
        }))
      };
    }
    case 'TURN':
      return {
        yearElapsed: d.yrEl, newAge: d.newAge, isHeroDead: d.isFatal, heroAutoDecision: d.chLbl || '자율 판단', chosenStyle: d.tHint || '불굴',
        interventionReport: { didIntervene: d.intvId !== 'IDLE' || d.usedPossess, howGodIntervened: d.intvId !== 'IDLE' ? `[${d.intvName}] 권능 현현` : '', interventionResult: d.intvId !== 'IDLE' ? '운명의 흐름이 뚜렷이 전환되었다.' : '' },
        mentorBeat: d.hasMentor ? '멘토의 결정적 조언이 길을 열었다.' : '',
        newWorldMentor: d.spawnMentor ? { name: '은둔 노사', title: '잊힌 대가', spec: pick(['POW', 'INT', 'WIL']), secretArt: '고대 사승 비기', intro: '기이한 인연으로 스승을 만났다.' } : null,
        mentorGradStory: d.gradMentor ? `스승과의 마지막 이별(${d.gradType})을 겪으며 성장했다.` : '',
        spiritSchismStory: d.schism ? '가치관 충돌 끝에 수호령과 결별했다.' : '',
        breakthroughStory: d.bkRes ? (d.bkRes === 'OK' ? `${d.nextRealm} 경지를 돌파해 '${d.nextFeat}' 위력을 얻었다!` : '돌파 실패로 내상을 입었다.') : '',
        evolvedMoveName: d.evolveMove ? '각성 필살절기' : '',
        limitBreakStory: d.limitBreak ? (d.limitBreak === 'AWAKEN' ? '한계를 깨고 초극 각성했다!' : '압박에 무너져 흑화했다.') : '',
        arcShiftStory: d.newArc ? `충격 끝에 기질이 [${d.newArc}](으)로 변이했다.` : '',
        inheritedLegacyStory: d.tLeg ? `선대 ${d.tLeg.fromHeroName}의 유산 '${d.tLeg.name}'을 계승했다.` : '',
        rivalEncounter: d.trigRiv ? { rivalHeroName: '검은 성좌의 대리인', rivalGodName: '잿빛 포식자', outcome: '격퇴', summary: '타 신의 용사를 격퇴하고 적 신의 첩보를 확보했다.' } : null,
        crisisResultStory: d.criRes ? `${d.criStageName} 판정 결과: ${d.criRes}.` : '',
        orgFounded: d.foundOrg ? { name: `${d.heroName}의 결사`, desc: '생애의 무공과 신념을 잇는 조직.' } : null,
        newArtifact: d.allowArt ? { name: '유적의 기연', type: d.artTypeRoll || 'WEAPON', effectDesc: ARTIFACT_TYPES[d.artTypeRoll || 'WEAPON'].desc, costNote: d.artRisk ? '추격자가 붙었다.' : '' } : null,
        turnTitle: `[${d.theme.name}] 제${d.newYear}년`,
        chronicleNarrative: `[로컬 사서 요약] ${d.heroName}은(는) ${d.theme.name} 속에서 ${d.yrEl}년의 격동을 버텼다. ${d.isFatal ? '누적된 상처와 세월 끝에 최후를 맞았다.' : '치열한 사투 끝에 살아남았다.'}`,
        heroMonologue: '"어쨌든 살아남았으니 다음 수를 보자고."', godPerceptionUpdate: '신의 존재에 대한 인식이 미묘하게 변했다.',
        stateMutations: { statDeltas: { POW: d.isFatal ? 0 : 3, INT: d.isFatal ? 0 : 3, WIL: d.isFatal ? 0 : 3, influence: d.isFatal ? 0 : 4 }, histImpactGain: d.isFatal ? 30 : 50, addedPhysicalTraits: d.bkRes === 'FAIL' ? ['경지 역류 내상'] : [], updatedRelationships: [], ledgerOneLineSummary: `${d.newAge}세: ${d.theme.name} 돌파.` },
        crisisAlert: { isDeathImminent: d.newAge >= 60, dangerLevel: d.newAge >= 60 ? '높음' : '보통', dangerContext: '더 거대한 시련이 다가온다.' },
        nextChoices: d.isFatal ? [] : defaultChoices()
      };
    case 'FINALIZE':
      return {
        epithet: `${d.dimName}의 전설`,
        deathRecord: { deathAge: d.age, deathYear: d.year, deathScene: `[로컬 요약] ${d.heroName}은(는) 향년 ${d.age}세로 생을 마감했다.`, lastWords: '"재밌게 살다 간다."' },
        dimensionAftermath: { aftermathYear: d.year + 100, historicalVerdict: `사후 100년, ${d.dimName}의 사가들은 ${d.heroName}을 시대의 기둥으로 기록했다.` },
        valueTags: ['현실주의', '수호자'],
        authorities: Array.from({ length: d.authCount }, (_, i) => ({ name: `${d.heroName}의 각인 ${i + 1}`, trigger: d.triggers[i] || 'OPEN', originEvent: '생전 사투', effectDescription: '집념을 전장에 투사한다.', synergyCondition: '위기 국면' })),
        pantheonArrival: { primeAppearance: '전성기의 모습으로 신전에 현현했다.', firstMonologueToGod: `"결국 얼굴을 보는군. ${d.loyalty}의 선에서 함께하지."` }
      };
    case 'SCOUT':
      return {
        rivalGod: { name: d.isFinal ? '태초의 관측자' : (d.grudge?.godName || `${d.ai}의 주시자`), aiArchetype: d.ai, philosophy: '결과로 신격을 증명하는 경쟁 신.', tacticalSignature: AI_TYPES.find(x => x.id === d.ai)?.hint || '', tauntBeforeWar: '"네 영령들이 몇 합이나 버틸지 보자."' },
        battlefield: { name: d.isFinal ? '태초의 만신전 정상' : '잿빛 경계 평원', activeLawIds: d.laws, sensoryAtmosphere: '신력이 충돌하는 경계 전장.' },
        enemyRoster: d.spec.map((r, i) => ({ position: r.position, name: (i === 0 && d.grudge?.heroName) || `적영령 ${i + 1}호`, epithet: `${r.combatStyle}의 집행자`, originDimensionBrief: `${d.tier}위계 세계`, lifeSummary: '가혹한 시대를 평정한 영령.', combatStyle: r.combatStyle, authorities: Array.from({ length: r.auN }, (_, k) => ({ name: `${r.combatStyle} 권능 ${k + 1}`, trigger: r.trigger, effectDescription: '생전의 비기를 구현.' })), scoutIntelSnippet: `${r.combatStyle} 성향의 위협적 기운.` }))
      };
    case 'PREBATTLE':
      return { tensionMood: '묵직한 긴장감이 흐른다.', dialogues: d.allies.map(a => ({ speakerName: a.name, actionBeat: '무기를 쥐며', line: '"맡은 순번은 끝까지 책임진다."' })), synergyFlavorNote: d.synergy.note };
    case 'ROUND': {
      const w = d.aWon ? d.aN : d.eN, l = d.aWon ? d.eN : d.aN;
      return { roundNumber: d.rd, legacyTransferBeat: d.aLeg ? '앞선 영령의 권능이 계승됐다.' : '', clashNarrative: `[로컬 요약] 적 신(${d.eAi}) 대응 속 아군 ${d.tacticName} 전술로 격돌한 끝에 ${w}이(가) ${l}을 '${d.out}'으로 제압했다.`, decisiveExchange: { winnerLine: '"승부는 끝났다."', loserLine: '"다음을 맡긴다."' }, aftermathCondition: `승자 잔존 내구도 ${Math.round(d.wHp * 100)}%.` };
    }
    case 'CONCLUDE':
      return { warResultSummary: d.won ? (d.isFinal ? '태초의 관측자를 꺾고 진정한 차원 최강의 유일신에 등극했다!' : '적대 신을 꺾고 성전을 제패했다.') : '분전했으나 패배했다.', rivalGodReaction: d.won ? '"네 집념이 한 수 위였군."' : '"아직 멀었다."', stolenPowerFlavor: d.stolenPow ? `[${d.stolenPow.name}] 강탈 성공.` : '', heroDebriefings: d.allies.map(a => ({ heroName: a.name, battleRole: `${a.pos} 출전`, closingLineToGod: d.won ? '"약속한 승리다."' : '"다음엔 반드시 이긴다."' })) };
    case 'PAN_CHAT':
      return { mood: '서로 다른 차원 영령들의 회랑 대화.', lines: [{ speaker: d.a.name, beat: '피식 웃으며', text: `"${d.b.originDimName} 쪽 방식도 꽤 볼만하군."` }, { speaker: d.b.name, beat: '고개를 끄덕이며', text: '"살아남는 법은 어느 차원이나 통하는 법이지."' }] };
    default:
      return { narrative: `[모의 대련] ${d.a.name}과 ${d.b.name}이 전력으로 부딪친 끝에 ${d.win.name}이 한 수 앞섰다.`, aftermathLine: `"${d.win.name}: 실전에서도 등 뒤를 맡길 만하군."` };
  }
}

export function commitTransaction(S, tx, res) {
  const d = tx.directive;
  const fx = { sound: 'turn', stamp: null, mood: 'normal', panEvent: null, dpDiff: 0 };

  if (tx.type === 'EXPLORE') {
    const re = d.reDim, g = d.gObj || WORLD_GENRES.find(x => x.name === re?.worldGenre) || WORLD_GENRES[0];
    const realms = Array.isArray(res.dimension.realmStages) && res.dimension.realmStages.length >= 4 ? res.dimension.realmStages.slice(0, 6) : (re?.realmStages || [...g.realms]);
    const feats = re?.realmFeats?.length >= 4 ? re.realmFeats : [...g.feats];
    const wc = re?.worldCrisis ? { erosion: 0, ruined: false, ...re.worldCrisis } : { name: '심연의 대재앙', desc: '세계를 위협하는 암운', progress: 0, erosion: 0, resolved: false, ruined: false, resolvedBy: '', ...(res.dimension.worldCrisis || {}) };
    const dim = {
      id: re ? re.dimId : uid('dim'), tier: d.tier,
      worldGenre: re ? re.worldGenre : (res.dimension.worldGenre || g.name),
      powerSystem: re ? re.powerSystem : (res.dimension.powerSystem || g.power),
      realmStages: realms, realmFeats: feats, worldCrisis: wc,
      fate: re?.fate || 'ACTIVE', orgs: re?.orgs || [],
      currentYear: re ? d.startYear : (Number(res.dimension.startYear) || 1000),
      isRevisit: Boolean(re),
      ...res.dimension
    };
    dim.realmStages = realms; dim.realmFeats = feats; dim.worldCrisis = wc;
    if (re) { dim.id = re.dimId; dim.currentYear = d.startYear; dim.startYear = d.startYear; dim.tier = re.tier; }
    if (d.useFree && S.god.freeReroll > 0) S.god.freeReroll--;
    const availLegacies = re ? (re.legacies || []).filter(l => !l.claimedBy).map(l => ({ ...l })) : [];
    const candidates = res.candidates.slice(0, 3).map((c, i) => ({ ...c, hiddenVessel: d.vessels[i], personality: d.pers[i] }));

    S.activeRun = {
      ...createEmptyRun(), phase: 'SELECTING', dimension: dim, candidates, availableLegacies
    };
  }
  else if (tx.type === 'TURN') {
    const ar = S.activeRun, h = ar.heroLedger, m = ar.metrics, dm = ar.dimension, dt = dimCfg(dm.tier), bl = ar.blessing;
    const prevStats = { ...h.stats };
    const prevSnapshot = JSON.parse(JSON.stringify({ dp: S.god.dp, statsLog: S.god.statsLog, activeRun: { ...ar, prevSnapshot: null, pendingDeathChoice: null } }));
    ar.prevSnapshot = prevSnapshot;
    ar.activeBait = null; ar.activeTrial = null;

    fx.dpDiff += applyDp(S, -d.dpCost);
    const lg = S.god.statsLog;
    if (d.intvId === 'IDLE') lg.idle++; else if (d.intvId === 'SMITE') lg.smite++; else if (d.intvId === 'MIRACLE') lg.miracle++; else lg.help++;

    const doc = calcDoctrine(S);
    const vObj = VESSELS.find(x => x.id === ar.hiddenVessel) || VESSELS[0];
    const tObj = TEMPERAMENTS.find(x => x.name === h.personality?.temp);
    const sm = ar.spiritMentorId ? S.pantheon.find(x => x.id === ar.spiritMentorId) : null;
    const smT = sm ? getMentorTier(sm.grade) : null;

    if (d.intvId === 'IDLE') m.consecutiveIdleTurns++; else m.consecutiveIdleTurns = 0;
    if (d.intvId === 'MIRACLE') m.miracleCount++;
    if (d.usedPossess) ar.possessUsed = true;
    m.lastThemeId = d.theme.id;

    // DP Income + Golden Age Tribute
    const iMul = [1, 1, 1.25, 1.5, 2][Math.min(4, m.consecutiveIdleTurns)] * (doc.id === 'OBS' ? 1.2 : 1);
    const baseG = Math.round(12 * (d.intvId === 'IDLE' ? iMul : 1) * (d.isLeap ? 1.5 : 1));
    const fG = Math.floor((h.stats.influence || 0) * (h.relationToGod.faith || 0) * 0.008 * (doc.id === 'SAV' ? 1.25 : 1));
    const trib = S.dimensionArchive.filter(a => a.fate === 'GOLDEN' && a.dimId !== dm.id).reduce((s, a) => s + a.tier * 4, 0);
    fx.dpDiff += applyDp(S, baseG + fG + trib);

    // Purity
    const intv = INTERVENTIONS.find(x => x.id === d.intvId) || INTERVENTIONS[0];
    const pBef = m.pureScore;
    const pCap = m.miracleCount >= 2 ? 0.90 : (bl?.eff?.pureCap || 1.50);
    const trialObj = d.trialId ? TRIALS.find(x => x.id === d.trialId) : null;
    const pDel = (d.usedPossess ? 0 : intv.pure) + (sm ? -0.02 : 0) + (trialObj && !d.isFatal ? trialObj.pure : 0);
    m.pureScore = clamp(Math.round((m.pureScore + pDel) * 100) / 100, 0.50, pCap);

    // Relation to God
    const r = h.relationToGod, att = h.personality?.godAtt, rCh = [];
    if (d.intvId === 'IDLE') { r.faith = clamp(r.faith + (att === '무심형' ? 3 : att === '맹신형' ? -6 : -2), 0, 100); r.autonomy = clamp(r.autonomy + (att === '경쟁형' ? 9 : 5), 0, 100); }
    if (d.intvId === 'WHISPER') { r.faith = clamp(r.faith + (att === '경계형' ? -2 : 3), 0, 100); rCh.push('신앙' + (att === '경계형' ? '-2' : '+3')); }
    if (d.intvId === 'FATE') { r.faith = clamp(r.faith + 6, 0, 100); rCh.push('신앙+6'); }
    if (d.intvId === 'ORACLE') { r.faith = clamp(r.faith + 18, 0, 100); r.dependency = clamp(r.dependency + 15, 0, 100); rCh.push('신앙+18', '의존+15'); }
    if (d.intvId === 'SMITE') { r.faith = clamp(r.faith - 10, 0, 100); r.fear = clamp(r.fear + 25, 0, 100); rCh.push('신앙-10', '공포+25'); }
    if (d.intvId === 'MIRACLE') { r.faith = clamp(r.faith + (att === '경계형' ? 5 : 20), 0, 100); r.dependency = clamp(r.dependency + 20, 0, 100); if (att === '경계형') r.fear = clamp(r.fear + 15, 0, 100); rCh.push('신앙+20'); fx.mood = 'miracle'; fx.sound = 'miracle'; }
    if (d.intvId === 'DROP_ART') { r.faith = clamp(r.faith + 12, 0, 100); rCh.push('신앙+12'); }
    r.attitudeSummary = res.godPerceptionUpdate || r.attitudeSummary;

    // Stat Growth (Clamped, Soft-Capped, Aging, Trial/Crit/Blessing/Mentor)
    const sd = res.stateMutations.statDeltas || {};
    const cap = Math.min(100, dt.cap + (smT ? smT.cap : 0));
    const critMul = d.checkGrade === 'CRIT_OK' ? 1.35 : d.checkGrade === 'CRIT_FAIL' ? 0.6 : 1.0;
    const trialMul = d.trialId === 'TRIAL_BEAST' && !d.isFatal ? 1.50 : 1.0;
    const gMul = vObj.grow * (d.intvId === 'ORACLE' || d.usedPossess ? 1.25 : 1) * (d.isLeap ? 1.45 : 1) * (doc.id === 'BAL' ? 1.05 : 1) * (1 + (smT ? smT.grow : 0)) * (tObj?.eff?.grow || 1) * (bl?.eff?.grow || 1) * critMul * trialMul;

    ['POW', 'INT', 'WIL'].forEach(k => {
      let raw = clamp(Number(sd[k]) || 0, -3, 6) * gMul;
      if (tObj?.eff?.[k.toLowerCase()]) raw *= tObj.eff[k.toLowerCase()];
      if (k === 'POW' && bl?.eff?.powMul) raw *= bl.eff.powMul;
      if (k === 'INT' && bl?.eff?.intMul) raw *= bl.eff.intMul;
      if (d.baitId === 'BAIT_DUEL' && k === 'POW') raw *= 1.25;
      if (d.baitId === 'BAIT_GOLD' && k === 'INT') raw *= 1.25;
      if (ar.worldMentor?.spec === k) raw *= 1.25;
      if (k === 'POW' && d.newAge >= 52) raw *= 0.5;
      if (h.stats[k] >= cap && raw > 0) raw *= dt.capRate;
      h.stats[k] = clamp(Math.round(h.stats[k] + raw), 1, 100);
    });
    if (d.newAge >= 65) {
      h.stats.POW = clamp(h.stats.POW - (d.isLeap ? 3 : 1), 1, 100);
      h.stats.INT = clamp(h.stats.INT + 1, 1, 100);
      h.stats.WIL = clamp(h.stats.WIL + 1, 1, 100);
    }
    const infMul = (tObj?.eff?.inf || 1) * (d.newAge >= 55 ? 1.2 : 1) * (d.baitId === 'BAIT_GOLD' ? 1.35 : 1);
    h.stats.influence = clamp(Math.round(h.stats.influence + clamp(Number(sd.influence) || 0, -5, 10) * infMul * (d.isLeap ? 1.35 : 1)), 0, 100);

    const receipt = [
      { txt: `${h.age}→${d.newAge}세 (+${d.yrEl}년)`, cls: 'gold' },
      { txt: d.theme.name, cls: 'indi' }
    ];
    if (d.checkGrade === 'CRIT_OK') receipt.push({ txt: '대성공!', cls: 'pos' });
    if (d.checkGrade === 'CRIT_FAIL') receipt.push({ txt: '대실패', cls: 'neg' });
    if (d.usedWeapon) receipt.push({ txt: `무구 발동: ${d.usedWeapon.name}`, cls: 'gold' });
    if (d.usedManual) receipt.push({ txt: `비급 활용: ${d.usedManual.name}`, cls: 'indi' });

    // Auto-Elixir save
    let elixirEv = '';
    if (d.autoElixir) {
      const ref = h.artifacts.find(a => a.id === d.autoElixir.id);
      if (ref) ref.used = true;
      elixirEv = `[영약 자동 구명] 치명상 직전 '${d.autoElixir.name}'을 복용해 죽음을 면했습니다!`;
      receipt.push({ txt: `영약 구명(${d.autoElixir.name})`, cls: 'pos' });
      fx.stamp = { text: '영약 구명', cls: 'verd' }; fx.sound = 'miracle';
    }

    // Crossover Drop
    if (d.dropArt && !d.isFatal) {
      const artObj = { id: uid('art'), name: `[이계] ${d.dropArt.name}`, type: d.dropArt.type || 'RELIC', effectDesc: `${d.dropArt.from}에서 투하된 이계 유물`, costNote: '', used: false };
      h.artifacts.push(artObj);
      h.stats.POW = clamp(h.stats.POW + 5, 1, 100);
      h.stats.INT = clamp(h.stats.INT + 5, 1, 100);
      m.histImpact = clamp(m.histImpact + 55, 0, 1000);
      receipt.push({ txt: `이계 유물 투하`, cls: 'indi' });
    }

    // Legacy Inheritance
    let inh = null;
    if (d.tLeg && !d.isFatal) {
      inh = { name: d.tLeg.name, from: d.tLeg.fromHeroName, grade: d.tLeg.fromHeroGrade, story: res.inheritedLegacyStory || `선대 ${d.tLeg.fromHeroName}의 유산 계승.` };
      h.inheritedLegacies.push(`${d.tLeg.name}(${d.tLeg.fromHeroName})`);
      h.artifacts.push({ id: uid('art'), name: d.tLeg.name, type: d.tLeg.artType || 'WEAPON', effectDesc: d.tLeg.originDesc || '선대 영웅의 유산', costNote: '', used: false });
      h.stats.POW = clamp(h.stats.POW + 4, 1, 100); h.stats.INT = clamp(h.stats.INT + 4, 1, 100); h.stats.WIL = clamp(h.stats.WIL + 4, 1, 100);
      m.histImpact = clamp(m.histImpact + 50, 0, 1000);
      ar.availableLegacies = ar.availableLegacies.filter(x => x.id !== d.tLeg.id);
      const aRef = S.dimensionArchive.find(a => a.dimId === dm.id)?.legacies?.find(x => x.id === d.tLeg.id);
      if (aRef) aRef.claimedBy = h.name;
      receipt.push({ txt: `유산 계승: ${d.tLeg.name}`, cls: 'indi' });
      fx.stamp = { text: '선대 유산 계승', cls: 'gold' }; fx.sound = 'stamp';
    }

    // World Mentor & Schism
    let wmEv = '';
    if (ar.worldMentor) {
      ar.worldMentor.turnsLeft--;
      if (d.gradMentor) {
        const wm = ar.worldMentor;
        h.stats[wm.spec] = clamp(h.stats[wm.spec] + 4, 1, 100);
        m.histImpact = clamp(m.histImpact + 80, 0, 1000);
        wmEv = `[사승 졸업 · ${d.gradType}] 스승 ${wm.name}: ${res.mentorGradStory || '스승의 가르침을 완성했다.'} (${wm.spec} +4, 업적 +80)`;
        ar.worldMentor = null;
        receipt.push({ txt: `사승 졸업(${wm.spec}+4)`, cls: 'pos' });
      }
    } else if (d.spawnMentor && res.newWorldMentor && !d.isFatal) {
      const nm = res.newWorldMentor;
      ar.worldMentor = { name: nm.name || '은둔 고수', title: nm.title || '대가', spec: ['POW', 'INT', 'WIL'].includes(nm.spec) ? nm.spec : 'POW', secretArt: nm.secretArt || '사승 비기', turnsLeft: 3 + Math.floor(Math.random() * 3) };
      h.artifacts.push({ id: uid('art'), name: ar.worldMentor.secretArt, type: 'MANUAL', effectDesc: `${ar.worldMentor.name}이 전수한 비기`, costNote: '', used: false });
      wmEv = `[현세 스승 조우] ${ar.worldMentor.name}(${ar.worldMentor.title}) — ${nm.intro || ''} (${ar.worldMentor.spec} ×1.25, 돌파 +12%)`;
      receipt.push({ txt: `스승: ${ar.worldMentor.name}`, cls: 'pos' });
    }

    let schEv = '';
    if (d.schism && sm) {
      ar.spiritSchismId = sm.id; ar.spiritMentorId = null; sm.injuryTurns = Math.max(sm.injuryTurns, 2);
      r.autonomy = clamp(r.autonomy + 20, 0, 100);
      schEv = `[수호령 결별] ${sm.name}과(와) 파문! ${res.spiritSchismStory || ''} (자립 +20)`;
      receipt.push({ txt: '수호령 결별', cls: 'neg' });
    }

    // Breakthrough Resolution & Move Evolution
    let bkEv = '';
    if (d.bkRes === 'OK') {
      const oldRealm = dm.realmStages[h.realmIdx];
      h.realmIdx++;
      m.breakPity = 0;
      m.histImpact = clamp(m.histImpact + 55, 0, 1000);
      bkEv = `[경지 돌파 성공 · ${d.bkProb}%] ${oldRealm} → ${dm.realmStages[h.realmIdx]} │ 이전(${d.curFeat}) → 현재(${d.nextFeat}) — ${res.breakthroughStory || ''}`;
      receipt.push({ txt: `경지 돌파: ${dm.realmStages[h.realmIdx]}`, cls: 'gold' });
      fx.stamp = { text: `경지 돌파 · ${dm.realmStages[h.realmIdx]}`, cls: 'gold' }; fx.sound = 'break_ok'; fx.mood = 'miracle';
    } else if (d.bkRes === 'FAIL') {
      m.breakPity = (m.breakPity || 0) + 1;
      const fp = REALM_FAIL_PEN[h.realmIdx + 1] || { statPen: 2, injury: '' };
      const mult = bl?.eff?.failMul || 1;
      const pen = fp.statPen * mult;
      if (pen > 0) {
        h.stats.POW = clamp(h.stats.POW - pen, 1, 100);
        if (h.realmIdx >= 3) h.stats.WIL = clamp(h.stats.WIL - pen, 1, 100);
      }
      if (fp.injury && !h.physicalState.includes(fp.injury)) h.physicalState.push(fp.injury);
      bkEv = `[경지 돌파 실패 · 천장 +${m.breakPity * 8}%] ${d.nextRealm} 벽에 막힘 (스탯 -${pen}${fp.injury ? `, ${fp.injury}` : ''}) — ${res.breakthroughStory || ''}`;
      receipt.push({ txt: `돌파 실패(-${pen})`, cls: 'neg' });
      fx.stamp = { text: h.realmIdx >= 3 ? '주화입마' : '돌파 실패', cls: 'crim' }; fx.sound = 'break_fail';
    }

    let moveEv = '';
    if (d.evolveMove && res.evolvedMoveName && !d.isFatal) {
      const oldName = h.signatureMove.name;
      h.signatureMove = { name: res.evolvedMoveName.trim(), tier: (h.signatureMove.tier || 1) + 1, desc: dm.realmFeats?.[h.realmIdx] || '진화된 주력기' };
      moveEv = `[주력기 진화] ${oldName} → ${h.signatureMove.name} (${h.signatureMove.tier}단계 · 전투력 +5)`;
      receipt.push({ txt: `주력기 진화: ${h.signatureMove.name}`, cls: 'gold' });
    }

    // Limit Break (Darken / Awaken)
    let lbEv = '';
    if (d.limitBreak && !d.isFatal) {
      m.limitBreakTriggered = true;
      if (d.limitBreak === 'AWAKEN') {
        m.styleScores['불굴'] = (m.styleScores['불굴'] || 0) + 4;
        h.stats.WIL = clamp(h.stats.WIL + 8, 1, 100); r.fear = Math.max(0, r.fear - 30);
        m.histImpact = clamp(m.histImpact + 90, 0, 1000);
        lbEv = `[초극 각성] 공포와 의존의 굴레를 찢고 불굴의 의지로 각성! (WIL +8, 업적 +90) — ${res.limitBreakStory || ''}`;
        receipt.push({ txt: '초극 각성!', cls: 'pos' });
        fx.stamp = { text: '초극 각성', cls: 'verd' }; fx.sound = 'break_ok';
      } else {
        m.styleScores['이단'] = (m.styleScores['이단'] || 0) + 5;
        h.stats.POW = clamp(h.stats.POW + 10, 1, 100); r.faith = Math.max(0, r.faith - 25);
        lbEv = `[심마 흑화] 압박 끝에 이단으로 타락! (POW +10, 신앙 -25) — ${res.limitBreakStory || ''}`;
        receipt.push({ txt: '심마 흑화', cls: 'neg' });
        fx.stamp = { text: '심마 흑화', cls: 'crim' }; fx.sound = 'break_fail';
      }
    }

    // 3-Stage Crisis & Erosion Clock
    let criEv = null;
    const wc = dm.worldCrisis;
    if (wc && !wc.resolved && !wc.ruined) {
      if (d.criRes) {
        if (d.criRes === 'WIN') {
          wc.progress = d.criStage === 3 ? 100 : clamp((wc.progress || 0) + 35, 0, 100);
          wc.erosion = clamp((wc.erosion || 0) - 20, 0, 100);
          if (wc.progress >= 100) { wc.resolved = true; wc.resolvedBy = h.name; dm.fate = 'GOLDEN'; m.histImpact = clamp(m.histImpact + 280, 0, 1000); }
          else m.histImpact = clamp(m.histImpact + (d.criStage === 1 ? 90 : 140), 0, 1000);
          criEv = { ok: true, txt: `${d.criStageName} 돌파 성공! ${wc.resolved ? '[차원 황금기 달성 — 영구 조공 개방]' : `진척 ${wc.progress}%, 침식 -20%`} — ${res.crisisResultStory || ''}` };
          receipt.push({ txt: wc.resolved ? '차원 구원(황금기)' : `위기 ${d.criStage}단계 돌파`, cls: 'pos' });
          fx.stamp = { text: wc.resolved ? '차원 구원' : `${d.criStage}단계 돌파`, cls: 'verd' }; fx.sound = 'win';
        } else if (d.criRes === 'PARTIAL') {
          wc.progress = clamp((wc.progress || 0) + 12, 0, 95);
          ['POW', 'INT', 'WIL'].forEach(k => h.stats[k] = clamp(h.stats[k] - 5, 1, 100));
          criEv = { ok: false, txt: `${d.criStageName} 분전 패퇴 (적 약화 +12% 영구 누적, 스탯 -5) — ${res.crisisResultStory || ''}` };
          receipt.push({ txt: '위기 패퇴(+12% 누적)', cls: 'neg' });
          fx.sound = 'lose';
        } else {
          ['POW', 'INT', 'WIL'].forEach(k => h.stats[k] = clamp(h.stats[k] - 8, 1, 100));
          criEv = { ok: false, txt: `${d.criStageName} 압도적 완패 (스탯 -8) — ${res.crisisResultStory || ''}` };
          receipt.push({ txt: '위기 완패(-8)', cls: 'neg' });
          fx.sound = 'lose';
        }
      } else {
        const eroDelta = Math.round((4 + dm.tier * 1.5) * (d.isLeap ? 1.8 : 1));
        wc.erosion = clamp((wc.erosion || 0) + eroDelta, 0, 100);
        receipt.push({ txt: `침식 +${eroDelta}%`, cls: wc.erosion >= 80 ? 'neg' : '' });
        if (wc.erosion >= 100) {
          wc.ruined = true; dm.fate = 'RUINED'; dm.tier = Math.min(5, dm.tier + 1);
          criEv = { ok: false, txt: `[침식 100% — 차원 멸망·심연화!] 위계가 ${dm.tier}위계로 폭주하고 생존 난이도가 극악화됩니다.` };
          fx.stamp = { text: '차원 심연화', cls: 'crim' }; fx.sound = 'danger';
        }
      }
    }

    // New Functional Artifact
    let newArt = null;
    if (d.allowArt && !d.isFatal && res.newArtifact?.name) {
      const na = res.newArtifact;
      const aType = ARTIFACT_TYPES[na.type] ? na.type : (d.artTypeRoll || 'WEAPON');
      newArt = { id: uid('art'), name: na.name.trim(), type: aType, effectDesc: na.effectDesc || ARTIFACT_TYPES[aType].desc, costNote: d.artRisk ? (na.costNote || '대가 동반') : '', used: false };
      if (!h.artifacts.some(x => x.name === newArt.name)) {
        h.artifacts.push(newArt);
        if (h.artifacts.length > 8) h.artifacts = h.artifacts.slice(-8);
      }
      receipt.push({ txt: `기연[${ARTIFACT_TYPES[aType].label}]: ${newArt.name}`, cls: 'gold' });
      if (!fx.stamp) { fx.stamp = { text: '기연 획득', cls: 'gold' }; fx.sound = 'stamp'; }
    }

    // Arc Shift, Org Founding, Rival God Hero Intrusion
    let arcEv = '';
    if (d.newArc && !d.isFatal) {
      h.personality.temp = d.newArc;
      h.personality.arc.push(d.newArc);
      arcEv = `[인격 변이] ${h.personality.arc.join(' → ')} — ${res.arcShiftStory || ''}`;
      receipt.push({ txt: `변이: ${d.newArc}`, cls: 'indi' });
    }
    let orgEv = '';
    if (d.foundOrg && res.orgFounded?.name && !d.isFatal) {
      h.foundedOrg = res.orgFounded;
      dm.orgs = [...(dm.orgs || []), { name: res.orgFounded.name, founder: h.name, desc: res.orgFounded.desc || '' }];
      m.histImpact = clamp(m.histImpact + 90, 0, 1000);
      orgEv = `[문파·조직 창설] ${res.orgFounded.name} — ${res.orgFounded.desc || ''}`;
      receipt.push({ txt: `문파 창설: ${res.orgFounded.name}`, cls: 'gold' });
    }
    let rivEnc = null;
    if (d.trigRiv && res.rivalEncounter && !d.isFatal) {
      rivEnc = res.rivalEncounter;
      h.rivalNemesis = rivEnc;
      m.histImpact = clamp(m.histImpact + 55, 0, 1000);
      if (!S.rivalGrudges.some(g => g.godName === rivEnc.rivalGodName)) {
        S.rivalGrudges.unshift({ godName: rivEnc.rivalGodName, heroName: rivEnc.rivalHeroName, playerHeroName: h.name, dimName: dm.name });
        if (S.rivalGrudges.length > 6) S.rivalGrudges.length = 6;
      }
      receipt.push({ txt: `타 신 용사 격퇴(첩보 획득)`, cls: 'neg' });
    }

    // Finalize turn deltas & receipt
    const statDiffs = {
      POW: h.stats.POW - prevStats.POW,
      INT: h.stats.INT - prevStats.INT,
      WIL: h.stats.WIL - prevStats.WIL,
      influence: h.stats.influence - prevStats.influence
    };
    [['POW', '무력'], ['INT', '지략'], ['WIL', '신념'], ['influence', '영향']].forEach(([k, lbl]) => {
      if (statDiffs[k]) receipt.push({ txt: `${lbl} ${statDiffs[k] > 0 ? '+' : ''}${statDiffs[k]}`, cls: statDiffs[k] > 0 ? 'pos' : 'neg' });
    });
    const pureDiff = Math.round((m.pureScore - pBef) * 100) / 100;
    if (pureDiff) receipt.push({ txt: `순도 ${pureDiff > 0 ? '+' : ''}${pureDiff.toFixed(2)}`, cls: pureDiff > 0 ? 'pos' : 'neg' });

    const died = Boolean(d.isFatal || res.isHeroDead || (!d.isFatal && Array.isArray(res.nextChoices) && !res.nextChoices.length && res.crisisAlert?.isDeathImminent));
    let imp = clamp(Number(res.stateMutations.histImpactGain) || 40, 10, 120) * (d.isLeap ? 1.4 : 1) * (tObj?.eff?.hist || 1) * (d.trialId ? 1.35 : 1);
    if (d.intvId === 'IDLE' && !died) imp *= 1.2;
    if ((wc?.erosion || 0) >= 50) imp *= 1.1;
    m.histImpact = clamp(Math.round(m.histImpact + imp), 0, 1000);

    const sk = STYLES.includes(res.chosenStyle) ? res.chosenStyle : (d.tHint || '불굴');
    if (m.styleScores[sk] != null) m.styleScores[sk]++;
    h.age = d.newAge; dm.currentYear = d.newYear; m.turnCount++;

    if (Array.isArray(res.stateMutations.addedPhysicalTraits)) res.stateMutations.addedPhysicalTraits.forEach(t => { if (t && !h.physicalState.includes(t)) h.physicalState.push(t); });
    if (Array.isArray(res.stateMutations.updatedRelationships) && res.stateMutations.updatedRelationships.length) h.relationships = res.stateMutations.updatedRelationships.slice(0, 4);
    if (res.stateMutations.ledgerOneLineSummary) { h.keyHistorySummary.push(res.stateMutations.ledgerOneLineSummary); if (h.keyHistorySummary.length > 8) h.keyHistorySummary = h.keyHistorySummary.slice(-8); }
    S.pantheon.forEach(p => { if (p.injuryTurns > 0) p.injuryTurns--; });

    let intvRep = null;
    if (d.intvId !== 'IDLE' || d.usedPossess || d.baitId || d.trialId) {
      const ap = res.interventionReport || {};
      const actLabel = d.usedPossess ? '강림 빙의' : d.intvId !== 'IDLE' ? d.intvName : d.trialId ? TRIALS.find(x => x.id === d.trialId)?.name : BAITS.find(x => x.id === d.baitId)?.name;
      intvRep = {
        name: actLabel, note: d.intvNote || (d.dropArt ? `투하: ${d.dropArt.name}` : ''),
        how: ap.howGodIntervened || `[${actLabel}] 현현`,
        res: ap.interventionResult || '운명의 궤적이 뒤틀렸다.',
        mech: d.usedPossess ? '무료 사망 무효화 · 순도 유지' : `DP -${d.dpCost} │ 순도 ${pBef.toFixed(2)}→${m.pureScore.toFixed(2)}${rCh.length ? ' │ ' + rCh.join(', ') : ''}${d.refused ? ' │ [거부]' : ''}`
      };
    }

    ar.turnLogs.push({
      turn: m.turnCount, age: h.age, year: d.newYear, theme: d.theme.name, title: res.turnTitle,
      nar: res.chronicleNarrative, mono: res.heroMonologue, intv: d.intvName, intvRep,
      mentorBeat: res.mentorBeat || '', wmEv, schEv, bkEv, moveEv, lbEv, arcEv, orgEv, elixirEv,
      inh, rivEnc, criEv, newArt, receipt, statDiffs,
      dec: d.intvId === 'WHISPER' ? `[속삭임] ${d.chLbl}` : `[자율${d.isLeap ? '·10년' : ''}] ${res.heroAutoDecision || d.theme.name}`,
      dpGain: baseG + fG + trib, trib, crisis: res.crisisAlert
    });

    if (died) {
      ar.currentChoices = [];
      ar.pendingFinalization = { ready: true };
      fx.stamp = { text: '임종 · 전설화 대기', cls: 'crim' }; fx.sound = 'danger'; fx.mood = 'danger';
    } else {
      ar.currentChoices = Array.isArray(res.nextChoices) && res.nextChoices.length ? res.nextChoices.slice(0, 3) : defaultChoices();
      if (res.crisisAlert?.dangerLevel === '치명' || (wc?.erosion || 0) >= 80) fx.mood = 'danger';
    }
  }
  else if (tx.type === 'FINALIZE') {
    S.activeRun.phase = 'FINALIZING';
    S.activeRun.pendingFinalization = { meta: d, ...res };
    if (['S', 'SS', 'SSS'].includes(d.grade)) { fx.stamp = { text: `${d.grade}급 · ${d.gradeTitle} 등극`, cls: 'gold' }; fx.sound = 'win'; }
  }
  else if (tx.type === 'SCOUT') {
    const trigs = Object.keys(AUTHORITY_TRIGGERS);
    const riv = {
      id: uid('riv'), tier: d.tier, aiArchetype: d.ai, laws: d.laws, grudge: d.grudge || null,
      isFinal: Boolean(d.isFinal), intelRevealed: Boolean(d.intelRevealed),
      name: res.rivalGod.name, philosophy: res.rivalGod.philosophy,
      tacticalSignature: res.rivalGod.tacticalSignature || '', tauntBeforeWar: res.rivalGod.tauntBeforeWar || '',
      battlefield: res.battlefield || { name: '경계 평원', activeLawIds: d.laws, sensoryAtmosphere: '' },
      roster: d.spec.map((sp, i) => {
        const er = res.enemyRoster[i] || {};
        const aus = Array.isArray(er.authorities) && er.authorities.length
          ? er.authorities.map((a, k) => ({ ...a, trigger: trigs[(i + k) % 4] }))
          : [{ name: `${sp.combatStyle} 권능`, trigger: sp.trigger || 'OPEN', effectDescription: '' }];
        return { ...sp, ...er, hp: 1, repaired: false, authorities: aus };
      })
    };
    S.holyWar.availableRivals.unshift(riv);
    if (S.holyWar.availableRivals.length > 4) S.holyWar.availableRivals.length = 4;
  }
  else if (tx.type === 'PREBATTLE') {
    S.holyWar.currentWar.preDialogue = res;
    S.holyWar.phase = 'INTERMISSION';
  }
  else if (tx.type === 'ROUND') {
    const w = S.holyWar.currentWar;
    fx.dpDiff += applyDp(S, -d.aDp);
    w.enemyDp = d.eDpA; w.eSwapped = d.eSwA;
    if (d.siphonDp > 0) fx.dpDiff += applyDp(S, d.siphonDp);
    if (d.aSw) { [w.allies[1], w.allies[2]] = [w.allies[2], w.allies[1]]; w.swapped = true; }
    if (d.aRep) w.allies[w.ai].repaired = true;
    if (d.eRep) w.enemies[w.ei].repaired = true;
    w.allies[w.ai].hp = d.aHp; w.enemies[w.ei].hp = d.eHp;
    w.logs.push({ round: d.rd, aN: d.aN, eN: d.eN, out: d.out, aWon: d.aWon, tacticName: d.tacticName, math: d.math, eAi: d.eAi, siphonDp: d.siphonDp, notes: d.notes, res });
    w.lastWinner = d.aWon ? 'ALLY' : 'ENEMY';
    if (d.aWon) { w.enemies[w.ei].defeated = true; w.ei++; w.allies[w.ai].wins = (w.allies[w.ai].wins || 0) + 1; w.allies[w.ai].injury = d.aInj; }
    else { w.allies[w.ai].defeated = true; w.allies[w.ai].injury = d.aInj; w.ai++; }
    w.round++;
    if (w.ei >= w.enemies.length || w.ai >= w.allies.length) { w.finished = true; w.won = w.ei >= w.enemies.length; }
    fx.sound = d.aWon ? 'clash' : 'break_fail';
    fx.stamp = { text: `${d.out}!`, cls: d.aWon ? 'verd' : 'crim' };
  }
  else if (tx.type === 'CONCLUDE') {
    const w = S.holyWar.currentWar;
    w.conclusion = res; S.holyWar.phase = 'CONCLUDED';
    w.allies.forEach(a => {
      const ph = S.pantheon.find(x => x.id === a.id);
      if (!ph) return;
      if (a.wins) ph.record.wins += a.wins;
      if (a.defeated) ph.record.losses++;
      if (a.injury) ph.injuryTurns = Math.max(ph.injuryTurns, a.injury);
    });
    if (w.won) {
      const gc = godCfg(w.rival.tier);
      fx.dpDiff += applyDp(S, gc.rewDp * (w.rival.isFinal ? 2 : 1));
      S.god.defeatedRivals++; S.god.xp += 100 * w.rival.tier;
      if (w.rival.isFinal) S.god.finalBossCleared = true;
      if (d.stolenPow && !hasPower(S, d.stolenPow.id)) {
        S.god.stolenPowers.push({ ...d.stolenPow, from: w.rival.name, flavor: res.stolenPowerFlavor || '' });
        if (d.stolenPow.id === 'FATE_WEAVE') S.god.freeReroll = (S.god.freeReroll || 0) + 1;
      }
      if (w.rival.grudge) S.rivalGrudges = S.rivalGrudges.filter(g => g.godName !== w.rival.grudge.godName);
      while (S.god.tier < 6 && S.god.xp >= godCfg(S.god.tier).xpNeed) {
        S.god.tier++; S.god.maxDp = godCfg(S.god.tier).maxDp; S.god.unlockedDimTier = Math.min(5, S.god.tier);
      }
      S.holyWar.availableRivals = S.holyWar.availableRivals.filter(r => r.id !== w.rival.id);
      fx.sound = 'win'; fx.stamp = { text: w.rival.isFinal ? '차원 최강 등극' : '성전 승리', cls: 'gold' };
    } else {
      fx.sound = 'lose';
    }
  }
  else if (tx.type === 'PAN_CHAT') {
    fx.panEvent = { type: 'chat', a: d.a.name, b: d.b.name, data: res };
  }
  else if (tx.type === 'PAN_SPAR') {
    fx.panEvent = { type: 'spar', a: d.a.name, b: d.b.name, win: d.win.name, cA: d.cA, cB: d.cB, data: res };
    fx.sound = 'clash';
  }

  S.pendingTransaction = null;
  return fx;
}
