import {
  GRADES, DIM_TIERS, WORLD_GENRES, getWorldRank,
  ARTIFACT_TYPES, BAITS, TRIALS, INTERVENTIONS,
  STYLES, LOYALTY_MULT, AUTHORITY_TRIGGERS, WAR_TACTICS,
  AI_TYPES, BATTLEFIELD_LAWS, getMentorTier
} from './data.js';
import {
  loadConfig, saveConfig, createDefaultState, loadState, saveState,
  loadBackupState, parseImportText, callGeminiRobust, SFX
} from './api.js';
import {
  clamp, godCfg, dimCfg, lawInfo, hasPower, isSpiritBusy, getHealCost,
  calcDoctrine, getInterventionCost, getCrossoverPool,
  getActiveArtifactSummary, getHeroPower, getCrisisStageInfo,
  calcBreakthroughInfo, calcDeathRiskBreakdown, getPredictedThreat,
  buildExploreTx, buildReenterTx, selectCandidateForBlessing, confirmBlessingAndStart,
  assignSpiritMentor, activateBait, activateTrial, useElixirNow, rewindLastTurn,
  prepareTurnOrCrossroads, resolveCrossroadsDecision, buildFinalizeTx, acceptHeroToPantheon,
  forgeAbsorbHero, forgeExtractRelic, equipRelic, healHero, banishHero,
  buildPantheonChatTx, buildPantheonSparTx, heroBaseCp, calcTeamSynergy,
  buildScoutTx, buildPrebattleTx, buildRoundTx, buildConcludeWarTx,
  VALIDATORS, buildFallback, commitTransaction
} from './engine.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));

window.addEventListener('error', e => {
  const b = $('tx-banner');
  if (b) b.innerHTML = `<div class="ban err"><b>스크립트 오류</b> — ${esc(e.message)} (줄 ${e.lineno || 0})</div>`;
});

/* =========================================================
 * 1. Runtime State
 * ========================================================= */
let CFG = loadConfig();
let S = loadState();

const UI = {
  tab: 'obs',
  selTier: 1, selGenre: 'RANDOM', customKw: '',
  selChoice: 0, selIntv: 'IDLE', intvNote: '', dropArtIdx: 0,
  drawerOpen: false, showRealmTip: false, showHeroBio: false,
  leapMode: false, autoIdle: false, autoTimer: null,
  stops: { fatal: true, art: false, old: false, rival: true, crisis: true },
  diffFx: null, // { diffs, prevStats }
  panId: null, panFilter: { g: 'ALL', s: 'ALL', st: 'ALL', sort: 'cp' },
  chatA: '', chatB: '', panEvent: null, showForge: false, banishId: null,
  forgeSac: '', forgeTgt: '', forgeStat: 'POW',
  chrId: null, chrFilter: { t: 'ALL', q: '' },
  scoutIdx: 0, team: [], bet: 0, tactic: 'ASSAULT',
  useRep: false, useLeg: false, useSwp: false, lawOverride: 'KEEP',
  arenaClash: false,
  busy: false, status: '대기', statusType: 'ok', errMsg: '', dpDiff: ''
};

/* =========================================================
 * 2. Procedural SVG Sigil Generator (Zero External Assets)
 * ========================================================= */
const GRADE_COLOR = {
  E:'#777269', D:'#9B968D', C:'#78A48D', B:'#7498BE',
  A:'#AC86CE', S:'#D5AF6D', SS:'#DC7960', SSS:'#F5EFE3'
};

function renderSigilSvg(grade = 'C', style = '불굴', size = 44) {
  const col = GRADE_COLOR[grade] || '#C8A668';
  const high = ['S', 'SS', 'SSS'].includes(grade);
  const top = grade === 'SSS';
  let glyph = '';
  if (style === '패왕') {
    glyph = `<path d="M24 9 L28 24 L24 39 L20 24 Z" fill="none" stroke="${col}" stroke-width="1.8"/><path d="M14 27 L34 27 M17 16 L24 12 L31 16" fill="none" stroke="${col}" stroke-width="1.6"/>`;
  } else if (style === '책사') {
    glyph = `<path d="M9 24 Q24 11 39 24 Q24 37 9 24 Z" fill="none" stroke="${col}" stroke-width="1.7"/><circle cx="24" cy="24" r="4.5" fill="${col}"/>`;
  } else if (style === '불굴') {
    glyph = `<path d="M13 13 L35 13 L33 28 L24 38 L15 28 Z" fill="none" stroke="${col}" stroke-width="1.8"/><path d="M24 15 L24 35 M16 22 L32 22" stroke="${col}" stroke-width="1.2" opacity=".7"/>`;
  } else if (style === '기습') {
    glyph = `<path d="M13 35 L34 11 M15 14 L33 34" stroke="${col}" stroke-width="1.8"/><path d="M28 11 L35 11 L35 18" fill="none" stroke="${col}" stroke-width="1.6"/>`;
  } else {
    glyph = `<polygon points="24,8 29,20 40,24 29,28 24,40 19,28 8,24 19,20" fill="none" stroke="${col}" stroke-width="1.6"/><circle cx="24" cy="24" r="3" fill="${col}"/>`;
  }
  const ring = high ? `<circle cx="24" cy="24" r="20" fill="none" stroke="${col}" stroke-width="1" stroke-dasharray="3 2" opacity=".75"/>` : '';
  const crown = top ? `<path d="M15 7 L19 3 L24 6 L29 3 L33 7" fill="none" stroke="#F5EFE3" stroke-width="1.4"/>` : '';
  return `<div class="sigil" style="width:${size}px;height:${size}px;border-color:${col}"><svg viewBox="0 0 48 48" width="${size - 4}" height="${size - 4}">${ring}${crown}${glyph}</svg></div>`;
}

/* =========================================================
 * 3. FX Helpers: Stamp, Judge Overlay, Mood, Auto-Idle
 * ========================================================= */
function setStatus(txt, type = 'ok') {
  UI.status = txt; UI.statusType = type;
  renderHeader();
}

function flashDpDiff(diff) {
  if (!diff) return;
  UI.dpDiff = (diff > 0 ? '+' : '') + diff;
  renderHeader();
  setTimeout(() => { UI.dpDiff = ''; renderHeader(); }, 1600);
}

function triggerStamp(text, cls = 'gold') {
  const el = $('fx-stamp');
  if (!el || !text) return;
  el.innerHTML = `<div class="stamp-seal ${cls}">${esc(text)}</div>`;
  el.classList.add('show');
  setTimeout(() => { el.classList.remove('show'); el.innerHTML = ''; }, 1050);
}

function showJudgeOverlay(jp) {
  const el = $('fx-judge');
  if (!el || !jp) return;
  el.innerHTML = `<div class="slab-orn judge-box stack">
    <div class="h3" style="margin:0;color:var(--brass)">운명 판정 중</div>
    <div class="h2" style="margin:0">${esc(jp.title)}</div>
    <div class="mono sec">성공 구간: 0 ~ ${jp.chance}%</div>
    <div class="judge-track">
      <div class="judge-zone" style="width:${clamp(jp.chance, 3, 97)}%"></div>
      <div id="judge-needle" class="judge-needle" style="left:2%"></div>
    </div>
    <div id="judge-verdict" class="mono mut">판정 계산 및 서사 편찬 중...</div>
  </div>`;
  el.classList.add('open');
  requestAnimationFrame(() => {
    const n = $('judge-needle');
    if (n) n.style.left = `${clamp(jp.rolled, 2, 97)}%`;
    setTimeout(() => {
      const v = $('judge-verdict');
      if (v) v.innerHTML = `<b style="color:${jp.success ? 'var(--verd-hi)' : 'var(--crim-hi)'}">${esc(jp.tag)} (판정값 ${jp.rolled})</b>`;
    }, 680);
  });
}

function hideJudgeOverlay() {
  const el = $('fx-judge');
  if (el) { el.classList.remove('open'); el.innerHTML = ''; }
}

function setAppMood(mood) {
  const app = $('app');
  if (!app) return;
  if (mood === 'miracle') {
    app.dataset.mood = 'miracle';
    setTimeout(() => updateAmbientMood(), 1200);
  } else {
    app.dataset.mood = mood || 'normal';
  }
}

function updateAmbientMood() {
  const app = $('app');
  if (!app) return;
  const ar = S.activeRun;
  if (UI.tab === 'obs' && ar.phase === 'OBSERVING') {
    const last = ar.turnLogs[ar.turnLogs.length - 1];
    const wc = ar.dimension?.worldCrisis;
    if (ar.pendingDeathChoice || ar.pendingFinalization?.ready || last?.crisis?.dangerLevel === '치명' || (wc?.erosion || 0) >= 80) {
      app.dataset.mood = 'danger';
      return;
    }
  }
  app.dataset.mood = 'normal';
}

function stopAuto(reason = '') {
  if (UI.autoTimer) { clearTimeout(UI.autoTimer); UI.autoTimer = null; }
  if (UI.autoIdle) { UI.autoIdle = false; if (reason) setStatus(reason, 'ok'); }
}

/* =========================================================
 * 4. Transaction Runner (2PC + FX)
 * ========================================================= */
async function executeTx(tx, { judgePreview = null, clash = false } = {}) {
  if (UI.busy) return;
  UI.busy = true; UI.errMsg = '';
  if (clash) UI.arenaClash = true;
  S.pendingTransaction = tx;
  saveState(S);
  render();
  if (judgePreview) showJudgeOverlay(judgePreview);
  if (clash) SFX.play('clash');

  const minWait = judgePreview || clash ? new Promise(r => setTimeout(r, 950)) : Promise.resolve();
  try {
    const [res] = await Promise.all([
      callGeminiRobust(CFG, tx.prompt, {
        isHigh: tx.isHigh,
        validator: VALIDATORS[tx.validatorKey],
        onStatus: setStatus,
        onCallCount: () => { S.meta.apiCallCount = (S.meta.apiCallCount || 0) + 1; }
      }),
      minWait
    ]);
    finishCommit(tx, res);
  } catch (e) {
    hideJudgeOverlay();
    UI.arenaClash = false;
    stopAuto();
    UI.errMsg = `[${e.code || 'ERR'}] ${e.msg || '알 수 없는 오류'}`;
    UI.busy = false;
    SFX.play('danger');
    render();
    if (e.code === 'NO_KEY') A.openModal('api');
  }
}

function finishCommit(tx, res) {
  hideJudgeOverlay();
  UI.arenaClash = false;
  const prevStats = S.activeRun.heroLedger ? { ...S.activeRun.heroLedger.stats } : null;
  const fx = commitTransaction(S, tx, res);

  if (tx.type === 'TURN' && prevStats && S.activeRun.turnLogs.length) {
    const last = S.activeRun.turnLogs[S.activeRun.turnLogs.length - 1];
    UI.diffFx = { diffs: last.statDiffs || {}, prevStats };
    setTimeout(() => { UI.diffFx = null; if (UI.tab === 'obs' && S.activeRun.phase === 'OBSERVING') renderStage(); }, 1700);
    UI.selChoice = 0; UI.selIntv = 'IDLE'; UI.intvNote = ''; UI.drawerOpen = false;
    checkAutoContinue(last);
  }
  if (tx.type === 'ROUND') {
    UI.bet = 0; UI.useRep = false; UI.useLeg = false; UI.useSwp = false;
  }
  if (tx.type === 'SCOUT') UI.scoutIdx = 0;
  if (fx.panEvent) UI.panEvent = fx.panEvent;

  UI.busy = false;
  saveState(S);
  if (fx.dpDiff) flashDpDiff(fx.dpDiff);
  if (fx.sound) SFX.play(fx.sound);
  if (fx.stamp) triggerStamp(fx.stamp.text, fx.stamp.cls);
  render();
  if (fx.mood === 'miracle') setAppMood('miracle');
  else updateAmbientMood();
}

function checkAutoContinue(last) {
  if (!UI.autoIdle) return;
  const ar = S.activeRun, h = ar.heroLedger, st = UI.stops;
  if (ar.pendingFinalization?.ready || ar.pendingDeathChoice) { stopAuto('임종/기로 정지'); return; }
  if (st.fatal && last?.crisis?.dangerLevel === '치명') { stopAuto('치명 위기 정지'); return; }
  if (st.art && (last?.newArt || last?.inh)) { stopAuto('기연/유산 정지'); return; }
  if (st.old && h && h.age >= 55) { stopAuto('노년기 정지'); return; }
  if (st.rival && last?.rivEnc) { stopAuto('타 신 난입 정지'); return; }
  if (st.crisis && last?.criEv) { stopAuto('최종 위기 정지'); return; }
  UI.autoTimer = setTimeout(() => {
    if (UI.autoIdle && !UI.busy && S.activeRun.phase === 'OBSERVING' && !S.activeRun.pendingFinalization?.ready && !S.activeRun.pendingDeathChoice) {
      A.advanceTurn();
    }
  }, 1150);
}

/* =========================================================
 * 5. Global Action Handlers (window.A)
 * ========================================================= */
window.A = {
  tab(t) {
    SFX.play('click');
    if (t !== 'obs') stopAuto();
    UI.tab = t; UI.drawerOpen = false;
    render();
    updateAmbientMood();
  },
  toggleSfx() {
    SFX.toggle();
    renderHeader();
  },
  openModal(m) {
    SFX.play('click');
    stopAuto();
    if (m === 'api') {
      $('cfg-key').value = CFG.key;
      $('cfg-model').value = CFG.model;
      $('cfg-custom').value = CFG.customModel;
      $('cfg-think').value = CFG.thinkingLevel;
      $('cfg-split').checked = CFG.splitHi;
      $('cfg-hi').value = CFG.hiModel;
      A.toggleCustomModel();
      $('m-api').classList.add('open');
    } else {
      $('save-msg').textContent = '';
      $('m-save').classList.add('open');
    }
  },
  closeModals() {
    document.querySelectorAll('#m-api,#m-save').forEach(x => x.classList.remove('open'));
  },
  toggleCustomModel() {
    $('cfg-custom-wrap').style.display = $('cfg-model').value === 'custom' ? 'block' : 'none';
  },
  saveCfg() {
    CFG = saveConfig({
      key: $('cfg-key').value.trim(),
      model: $('cfg-model').value,
      customModel: $('cfg-custom').value.trim(),
      thinkingLevel: $('cfg-think').value,
      splitHi: $('cfg-split').checked,
      hiModel: $('cfg-hi').value
    });
    SFX.play('click');
    A.closeModals();
    renderHeader();
  },
  exportFile() {
    const blob = new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `pantheon_save_${Date.now()}.json`;
    a.click();
    $('save-msg').textContent = 'JSON 세이브 파일을 다운로드했습니다.';
  },
  copySave() {
    navigator.clipboard?.writeText(JSON.stringify(S))
      .then(() => { $('save-msg').textContent = '클립보드에 복사되었습니다.'; })
      .catch(() => { $('save-msg').textContent = '복사 실패. 파일 다운로드를 이용해 주세요.'; });
  },
  importFile(inp) {
    const f = inp.files?.[0]; if (!f) return;
    const r = new FileReader();
    r.onload = () => { $('imp-txt').value = r.result; A.importText(); };
    r.readAsText(f);
  },
  importText() {
    try {
      S = parseImportText($('imp-txt').value);
      saveState(S); A.closeModals(); render();
    } catch (e) { $('save-msg').textContent = '불러오기 실패: ' + e.message; }
  },
  restoreBackup() {
    const bak = loadBackupState();
    if (!bak) { $('save-msg').textContent = '복구할 자동 백업이 없습니다.'; return; }
    S = bak; saveState(S); A.closeModals(); render();
  },
  resetGame() {
    if (!confirm('모든 진행 기록과 영령을 초기화하시겠습니까?')) return;
    stopAuto(); S = createDefaultState(); saveState(S); A.closeModals(); render();
  },
  retryTx() { if (S.pendingTransaction) executeTx(S.pendingTransaction); },
  fallbackTx() { if (S.pendingTransaction) finishCommit(S.pendingTransaction, buildFallback(S.pendingTransaction)); },
  cancelTx() { stopAuto(); S.pendingTransaction = null; UI.errMsg = ''; UI.busy = false; saveState(S); render(); },

  // Observatory: Explore, Blessing, Observing
  setTier(t) { SFX.play('click'); UI.selTier = t; renderStage(); },
  setGenre(g) { UI.selGenre = g; },
  setKw(v) { UI.customKw = v; },
  explore(useFree = false) {
    SFX.play('click');
    const tx = buildExploreTx(S, { tier: UI.selTier, genre: UI.selGenre, keyword: UI.customKw, useFree });
    executeTx(tx);
  },
  reenter(dimId) {
    if (S.activeRun.phase !== 'IDLE' && S.activeRun.phase !== 'SELECTING') {
      alert('현재 관측 중인 용사의 일대기를 먼저 마쳐 주세요.'); return;
    }
    SFX.play('click');
    const tx = buildReenterTx(S, dimId);
    if (tx) { UI.tab = 'obs'; executeTx(tx); }
  },
  pickCandidate(idx) {
    SFX.play('click');
    if (selectCandidateForBlessing(S, idx)) { saveState(S); render(); }
  },
  backToCandidates() {
    SFX.play('click');
    S.activeRun.phase = 'SELECTING';
    saveState(S); render();
  },
  pickBlessing(blId) {
    SFX.play('stamp');
    if (confirmBlessingAndStart(S, blId)) {
      UI.selChoice = 0; UI.selIntv = 'IDLE'; UI.drawerOpen = false; UI.leapMode = false;
      saveState(S); render(); updateAmbientMood();
    }
  },
  toggleDrawer() { SFX.play('click'); UI.drawerOpen = !UI.drawerOpen; renderStage(); },
  toggleRealmTip() { SFX.play('click'); UI.showRealmTip = !UI.showRealmTip; renderStage(); },
  toggleHeroBio() { SFX.play('click'); UI.showHeroBio = !UI.showHeroBio; renderStage(); },
  selChoice(idx) {
    SFX.play('click');
    if (UI.selIntv === 'WHISPER' && UI.selChoice === idx) { UI.selIntv = 'IDLE'; }
    else { UI.selChoice = idx; UI.selIntv = 'WHISPER'; }
    renderStage();
  },
  selIntv(id) { SFX.play('click'); UI.selIntv = id; renderStage(); },
  setIntvNote(v) { UI.intvNote = v; },
  setDropArt(i) { UI.dropArtIdx = Number(i) || 0; },
  toggleLeap() { SFX.play('click'); UI.leapMode = !UI.leapMode; renderStage(); },
  toggleStop(k) { SFX.play('click'); UI.stops[k] = !UI.stops[k]; renderStage(); },
  useBait(id) {
    const r = activateBait(S, id);
    if (!r.ok) { alert(r.msg); return; }
    SFX.play('click'); saveState(S); render();
  },
  useTrial(id) {
    const r = activateTrial(S, id);
    if (!r.ok) { alert(r.msg); return; }
    SFX.play('danger'); saveState(S); render();
  },
  drinkElixir(artId) {
    const r = useElixirNow(S, artId);
    if (!r.ok) { alert(r.msg); return; }
    SFX.play('miracle'); triggerStamp('영약 복용', 'verd'); saveState(S); render();
    alert(r.msg);
  },
  assignSpirit() {
    const sel = $('sm-sel'); if (!sel || !sel.value) return;
    const h = S.pantheon.find(x => x.id === sel.value); if (!h) return;
    const mt = getMentorTier(h.grade);
    if (!confirm(`${h.name}(${h.grade}급)을 수호령 멘토로 파견합니까?\n비용 ${mt.cost} DP │ 순도 -0.08(매턴 -0.02) │ 파견 중 성전 출전 잠금`)) return;
    const r = assignSpiritMentor(S, h.id);
    if (!r.ok) { alert(r.msg); return; }
    SFX.play('stamp'); saveState(S); render();
  },
  rewind() {
    if (!confirm('시간 역행 권능으로 직전 턴 상태로 되돌리시겠습니까?')) return;
    stopAuto();
    if (rewindLastTurn(S)) { SFX.play('miracle'); saveState(S); render(); updateAmbientMood(); }
  },
  toggleAutoIdle() {
    SFX.play('click');
    if (UI.autoIdle) { stopAuto('자동 방치 정지'); render(); return; }
    UI.selIntv = 'IDLE'; UI.intvNote = ''; UI.drawerOpen = false; UI.autoIdle = true;
    render();
    if (!UI.busy && S.activeRun.phase === 'OBSERVING' && !S.activeRun.pendingFinalization?.ready && !S.activeRun.pendingDeathChoice) {
      A.advanceTurn();
    }
  },
  advanceTurn(mode = 'normal') {
    if (UI.busy) return;
    const ar = S.activeRun;
    if (ar.pendingFinalization?.ready) { A.triggerFinalize(); return; }
    SFX.play('click');
    const out = prepareTurnOrCrossroads(S, {
      intvId: UI.selIntv,
      choiceIdx: UI.selChoice,
      intvNote: UI.intvNote,
      dropArtIdx: UI.dropArtIdx,
      isLeap: UI.leapMode,
      isCrisis: mode === 'crisis',
      reqOrg: mode === 'org'
    });
    if (out.error) { stopAuto(); alert(out.error); return; }
    if (out.needDeathDecision) {
      stopAuto('생사의 기로 발생');
      SFX.play('danger');
      saveState(S);
      render();
      updateAmbientMood();
      return;
    }
    executeTx(out.tx, { judgePreview: out.judgePreview });
  },
  resolveDeath(action) {
    if (action === 'CANCEL') { S.activeRun.pendingDeathChoice = null; saveState(S); render(); updateAmbientMood(); return; }
    SFX.play(action === 'ACCEPT' ? 'danger' : 'miracle');
    const out = resolveCrossroadsDecision(S, action);
    if (out?.tx) executeTx(out.tx, { judgePreview: out.judgePreview });
  },
  triggerFinalize() {
    SFX.play('click');
    stopAuto();
    executeTx(buildFinalizeTx(S));
  },
  acceptHero() {
    const r = acceptHeroToPantheon(S);
    if (!r.ok) { alert(r.msg); return; }
    SFX.play('win');
    UI.panId = r.hero.id; UI.tab = 'pan';
    saveState(S); render(); updateAmbientMood();
  },

  // Pantheon & Soul Forge
  panFilter(k, v) { UI.panFilter[k] = v; renderStage(); },
  panSelect(id) {
    SFX.play('click');
    UI.panId = id; UI.banishId = null;
    document.querySelectorAll('#pan-list .card').forEach(el => el.classList.toggle('sel', el.dataset.id === id));
    const d = $('pan-detail'); if (d) d.innerHTML = renderPanDetail();
  },
  setPanPair(k, v) { UI[k] = v; },
  panInteract(mode) {
    SFX.play('click');
    const tx = mode === 'chat' ? buildPantheonChatTx(S, UI.chatA, UI.chatB) : buildPantheonSparTx(S, UI.chatA, UI.chatB);
    if (!tx) { alert('영령 2명 이상 필요합니다.'); return; }
    executeTx(tx);
  },
  closePanEvent() { UI.panEvent = null; renderStage(); },
  toggleForge() { SFX.play('click'); UI.showForge = !UI.showForge; renderStage(); },
  setForge(k, v) { UI[k] = v; },
  doForgeAbsorb() {
    const sac = UI.forgeSac || $('fg-sac')?.value;
    const tgt = UI.forgeTgt || $('fg-tgt')?.value;
    const st  = UI.forgeStat || $('fg-stat')?.value || 'POW';
    if (!sac || !tgt) return;
    if (!confirm('제물로 선택한 영령은 소멸하고 대상 영령에게 영혼이 주입됩니다. 진행하시겠습니까?')) return;
    const r = forgeAbsorbHero(S, sac, tgt, st);
    if (!r.ok) { alert(r.msg); return; }
    SFX.play('miracle'); triggerStamp('영혼 주입 완료', 'gold');
    UI.panId = tgt; saveState(S); render(); alert(r.msg);
  },
  doForgeExtract() {
    const sac = UI.forgeSac || $('fg-sac')?.value;
    if (!sac) return;
    if (!confirm('선택한 영령을 분해해 공용 성물로 추출하시겠습니까? (영령은 소멸합니다)')) return;
    const r = forgeExtractRelic(S, sac);
    if (!r.ok) { alert(r.msg); return; }
    SFX.play('stamp'); triggerStamp('성물 추출', 'gold');
    UI.panId = S.pantheon[0]?.id || null; saveState(S); render(); alert(r.msg);
  },
  equipRelic(heroId, relId) {
    SFX.play('click');
    equipRelic(S, heroId, relId);
    saveState(S);
    const d = $('pan-detail'); if (d) d.innerHTML = renderPanDetail();
  },
  healHero(id) {
    const r = healHero(S, id);
    if (!r.ok) { alert(r.msg); return; }
    SFX.play('miracle'); saveState(S); render();
  },
  banishHero(id) {
    if (UI.banishId !== id) { UI.banishId = id; const d = $('pan-detail'); if (d) d.innerHTML = renderPanDetail(); return; }
    const r = banishHero(S, id);
    if (!r.ok) { alert(r.msg); return; }
    SFX.play('click'); UI.panId = S.pantheon[0]?.id || null; UI.banishId = null; saveState(S); render();
  },

  // Holy War
  scout(mode = 'normal') { SFX.play('click'); executeTx(buildScoutTx(S, mode)); },
  selScout(i) { SFX.play('click'); UI.scoutIdx = i; renderStage(); },
  prepWar(rivId) {
    SFX.play('click');
    S.holyWar.phase = 'PREPARING'; S.holyWar.selectedRivalId = rivId;
    UI.team = []; UI.lawOverride = 'KEEP'; saveState(S); renderStage();
  },
  backScout() { SFX.play('click'); S.holyWar.phase = 'SCOUTING'; UI.team = []; saveState(S); renderStage(); },
  setLawOverride(v) { UI.lawOverride = v; renderStage(); },
  toggleTeam(hId) {
    SFX.play('click');
    const riv = S.holyWar.availableRivals.find(x => x.id === S.holyWar.selectedRivalId);
    const mx = riv?.roster?.length || 2;
    const ix = UI.team.indexOf(hId);
    if (ix >= 0) UI.team.splice(ix, 1);
    else if (UI.team.length < mx) UI.team.push(hId);
    renderStage();
  },
  startWar() {
    SFX.play('stamp');
    const tx = buildPrebattleTx(S, S.holyWar.selectedRivalId, UI.team, UI.lawOverride);
    if (tx) executeTx(tx);
  },
  setTactic(id) { SFX.play('click'); UI.tactic = id; renderStage(); },
  setBet(v) { UI.bet = Number(v) || 0; const el = $('bet-preview'); if (el) el.innerHTML = renderBetPreview(); },
  togInter(k) { SFX.play('click'); UI[k] = !UI[k]; renderStage(); },
  fightRound() {
    const out = buildRoundTx(S, { bet: UI.bet, useRep: UI.useRep, useLeg: UI.useLeg, useSwp: UI.useSwp, tacticId: UI.tactic });
    if (out.error) { alert(out.error); return; }
    executeTx(out.tx, { clash: true });
  },
  concludeWar() { SFX.play('click'); executeTx(buildConcludeWarTx(S)); },
  finishWar() {
    SFX.play('click');
    S.holyWar.currentWar = null; S.holyWar.phase = 'SCOUTING'; UI.team = [];
    saveState(S); render();
  },

  // Dimension Archive
  chrFilter(k, v) { UI.chrFilter[k] = v; renderStage(); },
  chrSelect(id) {
    SFX.play('click');
    UI.chrId = id;
    document.querySelectorAll('#chr-list .card').forEach(el => el.classList.toggle('sel', el.dataset.id === id));
    const d = $('chr-detail'); if (d) d.innerHTML = renderChrDetail();
  }
};

/* =========================================================
 * 6. Rendering: Header, Banner, Crossroads Modal
 * ========================================================= */
function renderHeader() {
  const gc = godCfg(S.god.tier), doc = calcDoctrine(S);
  $('h-god').textContent = `${S.god.tier}위계 · ${gc.title}${S.god.finalBossCleared ? ' [종극]' : ''}`;
  $('h-doc').textContent = doc.name; $('h-doc').title = doc.desc;
  $('h-xp').textContent = S.god.tier < 6 ? `XP ${S.god.xp}/${gc.xpNeed}` : '최고 신격';
  $('h-dp').textContent = `${S.god.dp}/${S.god.maxDp}`;
  const df = $('h-dp-diff');
  df.textContent = UI.dpDiff;
  df.style.color = UI.dpDiff.startsWith('+') ? 'var(--verd-hi)' : 'var(--crim-hi)';
  $('h-slots').textContent = `${S.pantheon.length}/${gc.slots}`;
  $('h-pow').textContent = `${(S.god.stolenPowers || []).length}/6`;
  const st = $('h-status');
  st.textContent = UI.autoIdle ? '자동 방치' : UI.status;
  st.className = 'status-dot ' + (UI.autoIdle ? 'busy' : UI.statusType);
  $('b-sfx').textContent = SFX.enabled ? 'SFX ON' : 'SFX OFF';
  $('b-api').classList.toggle('warn', !CFG.key.trim());

  const tabs = [
    ['obs', '관측실', S.activeRun.phase !== 'IDLE' ? '진행' : ''],
    ['pan', `신전 (${S.pantheon.length})`, S.relics?.length ? `성물 ${S.relics.length}` : ''],
    ['war', '성전', S.holyWar.phase === 'INTERMISSION' ? '교전' : ''],
    ['chr', `차원록 (${S.dimensionArchive.length})`, '']
  ];
  $('nav-tabs').innerHTML = tabs.map(([id, lbl, tag]) =>
    `<button class="${UI.tab === id ? 'act' : ''}" onclick="A.tab('${id}')">${lbl}${tag ? ` <span class="badge gold" style="margin-left:3px">${tag}</span>` : ''}</button>`
  ).join('');
}

function renderTxBanner() {
  const tx = S.pendingTransaction;
  if (!tx && !UI.errMsg) { $('tx-banner').innerHTML = ''; return; }
  $('tx-banner').innerHTML = `<div class="ban ${UI.errMsg ? 'err' : 'info'} bet">
    <div><b>${UI.busy ? '◆ 연대기 편찬 중...' : '◆ 미완료 트랜잭션 복구 대기'}</b> ${UI.errMsg ? `<span class="sec">— ${esc(UI.errMsg)}</span>` : '<span class="sec">— DP 미차감 동결 상태</span>'}</div>
    ${!UI.busy ? `<div class="row">${!CFG.key.trim() ? `<button class="btn pri sm" onclick="A.openModal('api')">API 설정</button>` : ''}<button class="btn pri sm" onclick="A.retryTx()">재시도</button><button class="btn sm" onclick="A.fallbackTx()">로컬 요약 진행</button><button class="btn dan sm" onclick="A.cancelTx()">취소</button></div>` : ''}
  </div>`;
}

function renderCrossroadsModal() {
  const dc = S.activeRun.pendingDeathChoice;
  const el = $('m-decision');
  if (!dc) { el.classList.remove('open'); el.innerHTML = ''; return; }
  el.innerHTML = `<div class="modal slab-orn stack" style="border-color:var(--crim)">
    <div class="h3" style="margin:0;color:var(--crim-hi)">생사의 기로 · 긴급 결단</div>
    <div class="h1" style="margin:0;border-bottom-color:var(--crim);color:var(--crim-hi)">용사가 절체절명의 치명상을 입었습니다</div>
    <div class="inset stack" style="gap:5px">
      <div><b>위기 원인:</b> ${esc(dc.cause)}</div>
      <div class="mono sec">예상 향년 ${dc.age}세 │ 현재 자생 순도 <b style="color:var(--brass-hi)">${dc.pureScore.toFixed(2)}</b> │ 보유 신력 <b>${S.god.dp} DP</b></div>
    </div>
    <p class="sec">지금 신력을 소모해 목숨을 건질 것인가, 아니면 고순도 영령으로 수확할 것인가를 결정하십시오.</p>
    <div class="stack">
      ${dc.canPossess ? `<button class="btn indi lg" onclick="A.resolveDeath('POSSESS')">[권능] 강림 빙의로 무료 구명 (순도 유지 · 1회 한정)</button>` : ''}
      <button class="btn pri lg" ${!dc.canMiracle ? 'disabled' : ''} onclick="A.resolveDeath('MIRACLE')">기적 행사로 목숨 구명 (${dc.miracleCost} DP · 순도 -0.25)</button>
      <button class="btn dan lg" onclick="A.resolveDeath('ACCEPT')">운명을 수용하고 임종 진행 (순도 ${dc.pureScore.toFixed(2)} 보존)</button>
      <button class="btn sm" onclick="A.resolveDeath('CANCEL')">돌아가기 (턴 취소)</button>
    </div>
  </div>`;
  el.classList.add('open');
}

/* =========================================================
 * 7. Observatory Rendering (Explore, Blessing, 3-Tier HUD)
 * ========================================================= */
function renderStatBar(key, label, val, colorCls = '') {
  const fx = UI.diffFx;
  const diff = fx?.diffs?.[key] || 0;
  const prev = fx?.prevStats?.[key] ?? val;
  const pct = clamp(val, 0, 100);
  const diffHtml = diff > 0
    ? `<div class="s-diff" style="left:${clamp(prev, 0, 100)}%;width:${clamp(diff, 0, 100 - prev)}%"></div><span class="s-float pos">+${diff}</span>`
    : diff < 0 ? `<span class="s-float neg">${diff}</span>` : '';
  return `<div class="s-box">
    <div class="s-lbl"><span>${label}</span><span class="mono" style="color:var(--t-pri)">${val}</span></div>
    <div class="s-bar"><div class="s-fill ${colorCls}" style="width:${pct}%"></div>${diffHtml}</div>
  </div>`;
}

function renderRealmNodes(realmIdx, total = 6) {
  let html = '';
  for (let i = 0; i < total; i++) {
    const cls = i < realmIdx ? 'lit' : i === realmIdx ? 'cur' : '';
    html += `<span class="r-node ${cls}"></span>`;
    if (i < total - 1) html += `<span class="r-line ${i < realmIdx ? 'lit' : ''}"></span>`;
  }
  return `<div class="realm-nodes" title="클릭하여 경지 위력 척도 및 돌파 정보 확인" onclick="A.toggleRealmTip()">${html}</div>`;
}

function renderObs() {
  const ar = S.activeRun;

  // Phase 1: IDLE / SELECTING
  if (ar.phase === 'IDLE' || ar.phase === 'SELECTING') {
    const goldSum = S.dimensionArchive.filter(a => a.fate === 'GOLDEN').reduce((s, a) => s + a.tier * 4, 0);
    const tierBtns = DIM_TIERS.map(d =>
      `<button class="btn sm ${UI.selTier === d.tier ? 'pri' : ''}" ${d.tier > S.god.unlockedDimTier ? 'disabled' : ''} onclick="A.setTier(${d.tier})">${d.name} (×${d.m})</button>`
    ).join('');

    let html = `<div class="scroll-view"><div class="stack">
      <div class="slab-orn stack">
        <div class="bet">
          <div class="h1" style="margin:0;border:none;padding:0">차원 개방 및 용사 간택</div>
          <div class="row">
            ${ar.dimension && hasPower(S, 'FATE_WEAVE') && S.god.freeReroll > 0 ? `<button class="btn sm indi" ${UI.busy ? 'disabled' : ''} onclick="A.explore(true)">인과조작 무료 재탐색 (${S.god.freeReroll})</button>` : ''}
            <button class="btn pri" ${UI.busy ? 'disabled' : ''} onclick="A.explore(false)">새 차원(세계) 탐색</button>
          </div>
        </div>
        <div class="row">${tierBtns}${goldSum ? `<span class="badge verd">황금기 조공 +${goldSum} DP/턴</span>` : ''}</div>
        <div class="grid2">
          <select onchange="A.setGenre(this.value)"><option value="RANDOM">장르: 무작위 세계</option>${WORLD_GENRES.map(g => `<option value="${g.name}" ${UI.selGenre === g.name ? 'selected' : ''}>${g.name}</option>`).join('')}</select>
          <input placeholder="커스텀 키워드 (선택: 예) 빙하기, 천마, 메카닉" value="${esc(UI.customKw)}" oninput="A.setKw(this.value)">
        </div>
        ${S.dimensionArchive.length ? `<hr class="hr"><div class="h3" style="margin-top:0">기존 차원 후대 재진입 (유산 계승 · 왜곡된 전설 · 최종 위기 이어받기)</div>
          <div class="grid2">${S.dimensionArchive.slice(0, 4).map(a => {
            const un = (a.legacies || []).filter(l => !l.claimedBy).length;
            const ft = a.fate === 'GOLDEN' ? '황금기' : a.fate === 'RUINED' ? '심연화' : '진행중';
            return `<div class="card bet"><div><b class="ser">${esc(a.name)}</b> <span class="badge indi">${esc(a.worldGenre)}</span> <span class="badge ${a.fate === 'GOLDEN' ? 'verd' : a.fate === 'RUINED' ? 'crim' : ''}">${ft}</span><div class="mut">영령 ${a.heroes.length} │ 유산 ${un} │ 문파 ${(a.orgs || []).length}</div></div><button class="btn sm indi" ${UI.busy ? 'disabled' : ''} onclick="A.reenter('${a.dimId}')">재진입</button></div>`;
          }).join('')}</div>` : ''}
      </div>`;

    if (ar.dimension) {
      const dm = ar.dimension, wc = dm.worldCrisis;
      html += `<div class="slab-orn stack">
        <div class="bet">
          <div><div class="h2" style="margin:0">◆ ${esc(dm.name)} ${dm.isRevisit ? '<span class="badge indi">후대 재진입</span>' : ''}</div>
            <div class="row" style="margin-top:4px"><span class="badge gold">${dm.tier}위계 · ${esc(dm.worldGenre)}</span><span class="badge indi">힘: ${esc(dm.powerSystem)}</span></div>
          </div>
          <span class="mono sec">${esc(dm.calendarName)} ${dm.startYear}년</span>
        </div>
        <div class="prose">${esc(dm.eraAndLaw)}</div>
        <div class="inset" style="font-size:12px"><b>6단계 경지:</b> ${(dm.realmStages || []).join(' → ')}</div>
        ${wc ? `<div class="ev-box ${wc.resolved ? 'verd' : 'crim'}"><b>◆ 최종 위기: ${esc(wc.name)}</b> ${wc.resolved ? '<span class="badge verd">해결됨</span>' : wc.ruined ? '<span class="badge crim">심연화</span>' : `<span class="badge crim">진척 ${wc.progress || 0}% · 침식 ${wc.erosion || 0}%</span>`}<div class="sec">${esc(wc.desc)}</div></div>` : ''}
        ${ar.availableLegacies.length ? `<div class="ev-box indi"><b>◆ 잠든 선대 유산:</b> ${ar.availableLegacies.map(l => `${esc(l.name)}(${esc(l.fromHeroName)})`).join(' · ')}</div>` : ''}
        <div class="h3">신의 직감에 포착된 후보 3인 (간택 후 서약 선택)</div>
        <div class="grid3">${ar.candidates.map((c, i) => {
          const p = c.personality || {};
          return `<div class="card stack">
            <div class="bet"><b class="ser" style="font-size:15.5px">${esc(c.name)}</b><span class="badge">${c.age}세 · ${esc(c.gender)}</span></div>
            <div class="sec">${esc(c.socialStatus)}</div>
            <div class="row"><span class="badge gold">${esc(p.temp)}</span><span class="badge indi">${esc(p.godAtt)}</span><span class="badge">${esc(p.quirk)}</span></div>
            <div class="mut">욕망: ${esc(p.desire)} │ 화법: ${esc(p.speech)}</div>
            <div class="mut">${esc(c.currentPredicament)}</div>
            <div class="quote" style="margin:2px 0;padding:6px 9px;font-size:13px">${esc(c.firstLine)}</div>
            <div class="inset stack" style="gap:2px;font-size:11.5px">
              <div><span class="mut">초기 주력기 │</span> ${esc(c.signatureMoveName || '기초 실전술')}</div>
              <div><span class="mut">감각 단서 │</span> ${esc(c.sensoryClue?.scent)} · ${esc(c.sensoryClue?.color)} · ${esc(c.sensoryClue?.omen)}</div>
            </div>
            <button class="btn pri" style="margin-top:auto" onclick="A.pickCandidate(${i})">이 인물을 간택</button>
          </div>`;
        }).join('')}</div>
      </div>`;
    }
    return html + `</div></div>`;
  }

  // Phase 2: BLESSING (3-Choice Roguelike Oath)
  if (ar.phase === 'BLESSING') {
    const c = ar.candidates[ar.selectedCandidateIdx];
    const p = c?.personality || {};
    return `<div class="scroll-view"><div class="slab-orn stack" style="max-width:860px;margin:0 auto">
      <div class="bet">
        <div><div class="h3" style="margin:0;color:var(--brass)">간택 직전 · 로그라이크 빌드</div><div class="h1" style="margin:2px 0 0;border:none;padding:0">신의 서약(축복과 제약) 3택 1</div></div>
        <button class="btn sm" onclick="A.backToCandidates()">후보 다시 고르기</button>
      </div>
      <div class="inset bet">
        <div><b class="ser" style="font-size:16px">${esc(c?.name)}</b> <span class="sec">(${c?.age}세 · ${esc(c?.socialStatus)})</span>
          <div class="row" style="margin-top:4px"><span class="badge gold">${esc(p.temp)}</span><span class="badge indi">${esc(p.godAtt)}</span><span class="badge">주력기: ${esc(c?.signatureMoveName || '기초 실전술')}</span></div>
        </div>
        <span class="badge gold">${esc(ar.dimension?.name)}</span>
      </div>
      <div class="grid3">${(ar.blessingOptions || []).map(b => `
        <div class="card click stack" onclick="A.pickBlessing('${b.id}')">
          <div class="h2" style="color:var(--brass-hi);margin:0">◆ ${esc(b.name)}</div>
          <div class="sec" style="flex:1;line-height:1.65">${esc(b.desc)}</div>
          <button class="btn pri">이 서약으로 관측 개시</button>
        </div>
      `).join('')}</div>
    </div></div>`;
  }

  // Phase 3: OBSERVING (3-Tier Fixed Game HUD!)
  if (ar.phase === 'OBSERVING') {
    const h = ar.heroLedger, m = ar.metrics, dm = ar.dimension, wc = dm.worldCrisis;
    const last = ar.turnLogs[ar.turnLogs.length - 1];
    const isFat = Boolean(ar.pendingFinalization?.ready || !ar.currentChoices?.length);
    const p = h.personality || {};
    const sm = ar.spiritMentorId ? S.pantheon.find(x => x.id === ar.spiritMentorId) : null;
    const availSM = S.pantheon.filter(x => !x.injuryTurns);
    const ci = wc && !wc.resolved && !wc.ruined ? getCrisisStageInfo(dm) : null;
    const bk = calcBreakthroughInfo(S, '', UI.selIntv);
    const worldRank = getWorldRank(h);
    const artSum = getActiveArtifactSummary(h);
    const selCost = getInterventionCost(S, UI.selIntv);
    const selObj = INTERVENTIONS.find(x => x.id === UI.selIntv) || INTERVENTIONS[0];
    const isWhisper = UI.selIntv === 'WHISPER';
    const riskInfo = calcDeathRiskBreakdown(S, { intvId: UI.selIntv, choice: isWhisper ? ar.currentChoices[UI.selChoice] : null, isLeap: UI.leapMode });
    const threat = getPredictedThreat(S, false);
    const criThreat = ci ? getPredictedThreat(S, true) : null;
    const xp = getCrossoverPool(S, dm.id);
    const canOrg = !h.foundedOrg && !ar.blessing?.eff?.noOrg && h.age >= 35 && h.stats.influence >= 45;
    const activeArts = (h.artifacts || []).filter(a => !a.used);

    const riskPartsTxt = riskInfo.parts.slice(0, 4).map(x => `${x.label} ${x.val > 0 ? '+' : ''}${x.val}%`).join(' · ');
    const readyBuffs = [
      artSum.weapons.length ? `무구(+${artSum.weapons.length * 7})` : '',
      artSum.manuals.length ? `비급(돌파+${artSum.manuals.length * 16}%)` : '',
      artSum.hasElixir ? `영약(자동구명)` : ''
    ].filter(Boolean).join(', ');

    return `<div class="hud-wrap">
      <!-- TIER 1: FIXED MINI HUD -->
      <div class="hud-top">
        <div class="bet">
          <div class="row" style="gap:9px">
            ${renderSigilSvg(h.realmIdx >= 4 ? 'S' : h.realmIdx >= 2 ? 'B' : 'D', Object.entries(m.styleScores).sort((a, b) => b[1] - a[1])[0]?.[0] || '불굴', 40)}
            <div>
              <div class="row" style="gap:6px">
                <b class="ser" style="font-size:15.5px">${esc(h.name)}</b>
                <span class="mono sec">${h.age}세${h.age >= 65 ? '(노화)' : ''}</span>
                <span class="badge gold">${esc(dm.realmStages[h.realmIdx])}</span>
                <span class="badge indi">${esc(worldRank)}</span>
                <button class="btn sm" style="min-height:22px;padding:1px 6px;font-size:10.5px" onclick="A.toggleHeroBio()">${UI.showHeroBio ? '상세접기' : '인물상세'}</button>
              </div>
              <div class="row" style="margin-top:3px;gap:8px">
                ${renderRealmNodes(h.realmIdx, dm.realmStages.length)}
                <span class="mut" style="font-size:11px">${esc(dm.name)} · ${dm.currentYear}년</span>
                <span class="mono" style="font-size:11px;color:${m.pureScore >= 1.1 ? 'var(--verd-hi)' : m.pureScore <= 0.85 ? 'var(--crim-hi)' : 'var(--brass-hi)'}">순도 ${m.pureScore.toFixed(2)}</span>
                <span class="mono mut" style="font-size:11px">업적 ${m.histImpact}</span>
              </div>
            </div>
          </div>

          ${wc ? `<div class="row" style="gap:7px">
            <div style="min-width:138px">
              <div class="bet" style="font-size:10.5px"><span style="color:${wc.resolved ? 'var(--verd-hi)' : 'var(--crim-hi)'}">${esc(wc.name)}</span><span class="mono">${wc.resolved ? '황금기' : wc.ruined ? '심연화' : `${wc.progress || 0}% / 침식${wc.erosion || 0}%`}</span></div>
              <div class="s-bar" style="height:4px;margin-top:2px"><div class="s-fill ${wc.resolved ? 'verd' : 'crim'}" style="width:${wc.progress || 0}%"></div></div>
              ${!wc.resolved && !wc.ruined ? `<div class="s-bar" style="height:3px;margin-top:2px"><div class="s-fill ochr" style="width:${wc.erosion || 0}%"></div></div>` : ''}
            </div>
            ${ci && !isFat ? `<button class="btn dan sm" ${UI.busy || UI.autoIdle ? 'disabled' : ''} onclick="A.advanceTurn('crisis')" title="예상 승률 ${criThreat?.winPct || 0}% (${criThreat?.verdict})">${ci.stage}단계 도전 (${criThreat?.winPct || 0}%)</button>` : ''}
          </div>` : ''}
        </div>

        <div class="stat-grid">
          ${renderStatBar('POW', '무력 POW', h.stats.POW)}
          ${renderStatBar('INT', '지략 INT', h.stats.INT, 'indi')}
          ${renderStatBar('WIL', '신념 WIL', h.stats.WIL, 'verd')}
          ${renderStatBar('influence', '영향 INF', h.stats.influence, 'ochr')}
        </div>

        ${UI.showRealmTip ? `<div class="ev-box gold" style="font-size:12px">
          <div class="bet"><b>◆ 현재 경지 위력 척도: ${esc(dm.realmStages[h.realmIdx])}</b><button class="btn sm" style="min-height:22px;padding:1px 6px" onclick="A.toggleRealmTip()">닫기</button></div>
          <div class="sec">▪ 현재 위력: ${esc(dm.realmFeats?.[h.realmIdx] || '-')} │ 주력기: <b>${esc(h.signatureMove?.name)}</b> (${h.signatureMove?.tier || 1}단계)</div>
          <div class="mono sec">▪ 다음 경지: ${bk.max ? '최고 경지 도달' : bk.blocked ? `${bk.nextName} (이 차원 위계 한계)` : bk.can ? `${bk.nextName} 돌파 가능 — <b>${bk.prob}%</b> (${bk.breakdown})` : `${bk.nextName} (평균 스탯 ${bk.avg}/${bk.req} 필요)`}</div>
          ${bk.nextFeat ? `<div class="mut">▪ 다음 경지 위력: ${esc(bk.nextFeat)}</div>` : ''}
        </div>` : ''}

        ${UI.showHeroBio ? `<div class="inset stack" style="gap:5px;font-size:12px">
          <div class="row"><span class="badge gold">${esc(p.temp)}</span><span class="badge indi">${esc(p.godAtt)}</span><span class="badge">${esc(p.quirk)}</span><span class="badge">욕망: ${esc(p.desire)}</span>${ar.blessing ? `<span class="badge gold">서약: ${esc(ar.blessing.name)}</span>` : ''}</div>
          <div class="row"><span class="badge">신앙 ${h.relationToGod.faith}</span><span class="badge">자립 ${h.relationToGod.autonomy}</span><span class="badge">의존 ${h.relationToGod.dependency}</span><span class="badge">공포 ${h.relationToGod.fear}</span>${ar.worldMentor ? `<span class="badge verd">현세스승: ${esc(ar.worldMentor.name)}(${ar.worldMentor.turnsLeft}턴)</span>` : ''}${sm ? `<span class="badge indi">수호령: ${esc(sm.name)}(${sm.grade})</span>` : ''}</div>
          <div class="row"><span class="badge ochr">결함: ${esc(h.flaw)}</span>${(h.physicalState || []).map(x => `<span class="badge crim">${esc(x)}</span>`).join('')}${h.foundedOrg ? `<span class="badge gold">문파: ${esc(h.foundedOrg.name)}</span>` : ''}${(p.arc || []).length > 1 ? `<span class="mut">인격궤적: ${p.arc.join('→')}</span>` : ''}</div>
        </div>` : ''}
      </div>

      <!-- TIER 2: MIDDLE SCROLLABLE VIEWPORT -->
      <div class="hud-mid"><div class="stack" style="max-width:920px;margin:0 auto">
        ${last?.receipt?.length ? `<div class="receipt">${last.receipt.map(rc => `<span class="rc-chip ${rc.cls || ''}">${esc(rc.txt)}</span>`).join('')}${last.dpGain ? `<span class="rc-chip pos">+${last.dpGain} DP${last.trib ? `(조공${last.trib})` : ''}</span>` : ''}</div>` : ''}

        ${last?.intvRep ? `<div class="ev-box gold stack" style="gap:3px"><div class="bet"><b style="color:var(--brass-hi)">◆ 신적 개입 기록 — ${esc(last.intvRep.name)}</b><span class="mono mut">${esc(last.intvRep.mech)}</span></div>${last.intvRep.note ? `<div class="mut">지시: "${esc(last.intvRep.note)}"</div>` : ''}<div><b>방식:</b> ${esc(last.intvRep.how)}</div><div><b>결과:</b> ${esc(last.intvRep.res)}</div></div>` : ''}
        ${last?.bkEv ? `<div class="ev-box ${last.bkEv.includes('성공') ? 'verd' : 'crim'}">${esc(last.bkEv)}</div>` : ''}
        ${last?.moveEv ? `<div class="ev-box gold">${esc(last.moveEv)}</div>` : ''}
        ${last?.lbEv ? `<div class="ev-box ${last.lbEv.includes('각성') ? 'verd' : 'crim'}">${esc(last.lbEv)}</div>` : ''}
        ${last?.elixirEv ? `<div class="ev-box verd">${esc(last.elixirEv)}</div>` : ''}
        ${last?.criEv ? `<div class="ev-box ${last.criEv.ok ? 'verd' : 'crim'}">${esc(last.criEv.txt)}</div>` : ''}
        ${last?.mentorBeat ? `<div class="ev-box indi"><b>◆ 멘토 전수:</b> ${esc(last.mentorBeat)}</div>` : ''}
        ${last?.wmEv ? `<div class="ev-box verd">${esc(last.wmEv)}</div>` : ''}
        ${last?.schEv ? `<div class="ev-box crim">${esc(last.schEv)}</div>` : ''}
        ${last?.inh ? `<div class="ev-box indi"><b>◆ 선대 유산 계승: ${esc(last.inh.name)} (${esc(last.inh.from)}·${last.inh.grade})</b> — ${esc(last.inh.story)}</div>` : ''}
        ${last?.newArt ? `<div class="ev-box gold"><b>◆ 기연 획득 [${ARTIFACT_TYPES[last.newArt.type]?.label || '유물'}]: ${esc(last.newArt.name)}</b> — ${esc(last.newArt.effectDesc)}${last.newArt.costNote ? ` <span class="badge crim">대가: ${esc(last.newArt.costNote)}</span>` : ''}</div>` : ''}
        ${last?.rivEnc ? `<div class="ev-box crim"><b>◆ 타 신 용사 난입: ${esc(last.rivEnc.rivalHeroName)} (${esc(last.rivEnc.rivalGodName)})</b> — ${esc(last.rivEnc.summary)} (성전에서 숙적 소환 시 적 전체 스탯 공개!)</div>` : ''}
        ${last?.arcEv ? `<div class="ev-box gold">${esc(last.arcEv)}</div>` : ''}
        ${last?.orgEv ? `<div class="ev-box gold">${esc(last.orgEv)}</div>` : ''}

        <div class="slab-orn stack">
          <div class="bet">
            <div class="h2" style="margin:0;color:var(--brass-hi)">◆ ${esc(last.title)}</div>
            <span class="badge">${esc(last.dec || '')}</span>
          </div>
          <div class="prose">${esc(last.nar)}</div>
          <div class="quote"><small>${esc(h.name)}의 독백 (${esc(p.speech)})</small>${esc(last.mono)}</div>
          <div class="mut">▪ 신에 대한 인식(${esc(p.godAtt)}): ${esc(h.relationToGod.attitudeSummary)}</div>
        </div>

        ${activeArts.length ? `<div class="inset stack" style="gap:5px">
          <div class="h3" style="margin:0">보유 기연 · 실사용 장비 (${activeArts.length})</div>
          <div class="row">${activeArts.map(a => `<div class="badge ${a.type === 'ELIXIR' ? 'verd' : a.type === 'MANUAL' ? 'indi' : 'gold'}" style="padding:3px 7px;display:inline-flex;align-items:center;gap:5px" title="${esc(a.effectDesc)}">
            <b>[${ARTIFACT_TYPES[a.type]?.label || '유물'}]</b> ${esc(a.name)}
            ${a.type === 'ELIXIR' && !isFat ? `<button class="btn verd sm" style="min-height:20px;padding:0 6px;font-size:10.5px" onclick="A.drinkElixir('${a.id}')">복용</button>` : ''}
          </div>`).join('')}</div>
        </div>` : ''}

        ${!isFat ? `<div>
          <div class="h3" style="margin-top:2px">다가오는 갈림길 ${isWhisper ? '— [속삭임 예약됨] 클릭 시 취소' : '— 방치 시 자율 선택 (클릭하면 속삭임 유도)'}</div>
          <div class="grid3">${ar.currentChoices.map((c, i) => `
            <div class="card click ${isWhisper && UI.selChoice === i ? 'sel' : (!isWhisper ? 'dim' : '')}" onclick="A.selChoice(${i})">
              <div class="bet"><b style="font-size:12.5px">${esc(c.label)}</b><span class="badge indi">${esc(c.tendencyHint)}</span></div>
              <div class="mut" style="margin-top:3px">${esc(c.description)}</div>
            </div>
          `).join('')}</div>
        </div>` : ''}

        ${ar.turnLogs.length > 1 ? `<details><summary>지난 연대기 펼치기 (${ar.turnLogs.length - 1}턴 기록)</summary><div class="stack" style="margin-top:7px">${ar.turnLogs.slice(0, -1).reverse().map(l => `<div class="inset stack" style="gap:3px"><div class="bet"><b class="ser">${esc(l.title)}</b><span class="mono mut">${l.year}년(${l.age}세) · ${esc(l.intv)}</span></div><div class="sec">${esc(l.nar)}</div></div>`).join('')}</div></details>` : ''}
      </div></div>

      <!-- TIER 3: FIXED BOTTOM CONTROL DOCK + SLIDE-UP POWER DRAWER -->
      <div class="hud-dock">
        <div class="drawer ${UI.drawerOpen ? 'open' : ''}">
          <div class="stack" style="max-width:920px;margin:0 auto">
            <div class="bet"><b style="color:var(--brass-hi)">◆ 신의 권능 서랍</b><button class="btn sm" onclick="A.toggleDrawer()">닫기 ▼</button></div>

            <div class="grid2">
              <div class="inset stack" style="gap:6px">
                <div class="h3" style="margin:0">미끼 뿌리기 (순도 불변 · 20 DP)</div>
                <div class="row">${BAITS.map(b => `<button class="btn sm ${ar.activeBait === b.id ? 'pri' : ''}" ${ar.activeBait || S.god.dp < b.cost ? 'disabled' : ''} onclick="A.useBait('${b.id}')" title="${esc(b.desc)}">${b.name}</button>`).join('')}</div>
              </div>
              <div class="inset stack" style="gap:6px">
                <div class="h3" style="margin:0">독한 육성 · 시련 투하 (30 DP · 순도 상승)</div>
                <div class="row">${TRIALS.map(t => `<button class="btn sm dan ${ar.activeTrial === t.id ? 'pri' : ''}" ${ar.activeTrial || S.god.dp < t.cost ? 'disabled' : ''} onclick="A.useTrial('${t.id}')" title="${esc(t.desc)}">${t.name}</button>`).join('')}</div>
              </div>
            </div>

            <div>
              <div class="h3" style="margin-top:2px">신적 개입 선택</div>
              <div class="grid3">${INTERVENTIONS.map(v => {
                const c = getInterventionCost(S, v.id);
                return `<div class="card click ${UI.selIntv === v.id ? 'sel' : ''}" style="padding:8px" onclick="A.selIntv('${v.id}')">
                  <div class="bet"><b style="font-size:12px">${v.name}</b><span class="mono badge ${c > S.god.dp ? 'crim' : 'gold'}">${c} DP</span></div>
                  <div class="mut" style="font-size:11px;margin-top:2px">${v.desc}</div>
                </div>`;
              }).join('')}</div>
            </div>

            ${UI.selIntv === 'DROP_ART' ? `<div class="inset"><label class="lbl">투하할 타 차원 유물</label>${xp.length ? `<select onchange="A.setDropArt(this.value)">${xp.map((x, i) => `<option value="${i}" ${UI.dropArtIdx === i ? 'selected' : ''}>${esc(x.name)} (${esc(x.from)})</option>`).join('')}</select>` : '<div class="mut">다른 차원에서 배출된 유물이 아직 없습니다.</div>'}</div>` : ''}
            ${UI.selIntv !== 'IDLE' ? `<div class="inset"><label class="lbl">구체적 개입 지시 (선택 — 비워두면 자동 연출)</label><input placeholder="예: 절벽 아래 동굴로 유인해 고대 검을 줍게 한다" value="${esc(UI.intvNote)}" oninput="A.setIntvNote(this.value)"></div>` : ''}

            <div class="grid2">
              <div class="inset stack" style="gap:6px">
                <div class="h3" style="margin:0">신전 수호령 파견</div>
                ${ar.blessing?.eff?.noMentor ? '<div class="mut">[고독한 천재] 서약으로 멘토 불가</div>' : sm ? `<div class="badge indi">파견중: ${esc(sm.name)} (${sm.grade})</div>` : ar.spiritSchismId ? '<div class="badge crim">수호령과 결별함</div>' : availSM.length ? `<div class="row"><select id="sm-sel" style="flex:1">${availSM.map(x => `<option value="${x.id}">${esc(x.name)}(${x.grade}·${getMentorTier(x.grade).cost}DP)</option>`).join('')}</select><button class="btn sm indi" onclick="A.assignSpirit()">파견</button></div>` : '<div class="mut">파견 가능한 영령 없음</div>'}
              </div>
              <div class="inset stack" style="gap:6px">
                <div class="h3" style="margin:0">특수 행동 & 자동 방치 정지 조건</div>
                <div class="row">
                  <button class="btn sm ${UI.leapMode ? 'indi' : ''}" ${UI.selIntv !== 'IDLE' ? 'disabled' : ''} onclick="A.toggleLeap()">10년 도약 ${UI.leapMode ? 'ON' : 'OFF'}</button>
                  ${canOrg ? `<button class="btn sm pri" onclick="A.advanceTurn('org')">문파 창설</button>` : ''}
                  ${hasPower(S, 'REWIND') && ar.prevSnapshot ? `<button class="btn sm indi" onclick="A.rewind()">시간 역행</button>` : ''}
                </div>
                <div class="row">${[['fatal', '치명위기'], ['art', '기연·유산'], ['old', '노년55+'], ['rival', '타신용사'], ['crisis', '최종위기']].map(([k, l]) => `<span class="pill ${UI.stops[k] ? 'on' : ''}" onclick="A.toggleStop('${k}')">${l}</span>`).join('')}</div>
              </div>
            </div>
          </div>
        </div>

        ${isFat ? `<div class="bet">
          <div><b style="color:var(--crim-hi)">임종의 순간이 도래했습니다.</b> <span class="sec">생애 업적·경지·순도를 정산해 신전에 등극시킵니다.</span></div>
          <div class="row">
            ${hasPower(S, 'REWIND') && ar.prevSnapshot ? `<button class="btn indi" onclick="A.rewind()">권능: 시간 역행</button>` : ''}
            <button class="btn pri lg" ${UI.busy ? 'disabled' : ''} onclick="A.triggerFinalize()">임종 및 전설화 정산</button>
          </div>
        </div>` : `
          <div class="dock-risk">
            <div>
              <span class="badge ${riskInfo.totalPct >= 25 ? 'crim' : riskInfo.totalPct >= 12 ? 'ochr' : 'verd'}">예상 치사율 ${riskInfo.totalPct}%</span>
              <span class="mut" style="margin-left:5px">${esc(riskPartsTxt)}</span>
            </div>
            <div class="row" style="gap:6px">
              ${threat ? `<span class="mono sec">시련 ${threat.threatVal} vs 용사 ${threat.heroVal} (<b>${threat.verdict} ${threat.winPct}%</b>)</span>` : ''}
              ${readyBuffs ? `<span class="badge gold">${esc(readyBuffs)}</span>` : ''}
              ${ar.activeBait ? `<span class="badge indi">미끼 활성</span>` : ''}
              ${ar.activeTrial ? `<span class="badge crim">시련 활성</span>` : ''}
            </div>
          </div>
          <div class="dock-btns">
            <button class="btn pri lg" ${UI.busy || UI.autoIdle || selCost > S.god.dp ? 'disabled' : ''} onclick="A.advanceTurn('normal')">
              ${UI.selIntv === 'IDLE' ? (UI.leapMode ? '10년 장기 방치 (0 DP)' : '방치 진행 (0 DP)') : `${selObj.name} 실행 (${selCost} DP)`}
            </button>
            <button class="btn lg ${UI.autoIdle ? 'dan' : 'verd'}" ${UI.busy && !UI.autoIdle ? 'disabled' : ''} onclick="A.toggleAutoIdle()">
              ${UI.autoIdle ? '자동 정지' : '자동 방치'}
            </button>
            <button class="btn lg ${UI.drawerOpen || UI.selIntv !== 'IDLE' ? 'indi' : ''}" ${UI.autoIdle ? 'disabled' : ''} onclick="A.toggleDrawer()">
              ${UI.drawerOpen ? '권능 닫기 ▼' : '신의 권능 ▲'}
            </button>
          </div>
        `}
      </div>
    </div>`;
  }

  // Phase 4: FINALIZING
  const pf = ar.pendingFinalization, d = pf.meta;
  return `<div class="scroll-view"><div class="slab-orn stack" style="max-width:960px;margin:0 auto">
    <div class="bet">
      <div><span class="badge gold">${esc(pf.epithet)}</span>
        <div class="h1" style="margin:4px 0 0;border:none;padding:0">${esc(d.heroName)} <span class="g-badge g-${d.grade}">${d.grade} · ${d.gradeTitle}</span> <span class="badge indi">${esc(d.realmName)} (${esc(d.worldRank)})</span></div>
      </div>
      <span class="mono sec">${d.year}년 · 향년 ${pf.deathRecord.deathAge}세</span>
    </div>
    <div class="prose">${esc(pf.deathRecord.deathScene)}</div>
    <div class="quote"><small>유언</small>${esc(pf.deathRecord.lastWords)}</div>
    <div class="grid2">
      <div class="inset stack">
        <div class="h3" style="margin-top:0">전설 점수(L_score) 정산</div>
        <div class="mono sec">(${d.histImpact} × ${d.mDim}) × ${d.effPure.toFixed(2)} + ${d.bEnd} = <b style="color:var(--brass-hi)">${d.lScore}점</b></div>
        <div class="row"><span class="badge indi">${d.combatStyle}</span><span class="badge">충성: ${d.loyalty}</span>${(pf.valueTags || []).map(t => `<span class="badge gold">${esc(t)}</span>`).join('')}</div>
        <div class="h3">각성된 고유 권능 (${(pf.authorities || []).length})</div>
        ${(pf.authorities || []).map((a, i) => {
          const tg = AUTHORITY_TRIGGERS[a.trigger] || AUTHORITY_TRIGGERS[d.triggers?.[i]] || AUTHORITY_TRIGGERS.OPEN;
          return `<div class="card" style="padding:8px"><div class="bet"><b class="ser" style="color:var(--brass-hi)">${esc(a.name)}</b><span class="badge indi">[${tg.tag}]</span></div><div class="mut">${esc(a.originEvent)}</div><div class="sec">${esc(a.effectDescription)}</div></div>`;
        }).join('')}
      </div>
      <div class="inset stack">
        <div class="h3" style="margin-top:0">사후 100년 차원 연대기 (${pf.dimensionAftermath.aftermathYear}년)</div>
        <div class="prose" style="font-size:14px">${esc(pf.dimensionAftermath.historicalVerdict)}</div>
        <hr class="hr">
        <div class="sec">${esc(pf.pantheonArrival.primeAppearance)}</div>
        <div class="quote"><small>신전 첫 독백</small>${esc(pf.pantheonArrival.firstMonologueToGod)}</div>
      </div>
    </div>
    <div class="row" style="justify-content:flex-end"><button class="btn pri lg" onclick="A.acceptHero()">신전으로 영접 (+${d.dpReward} DP · 유산 차원 보관)</button></div>
  </div></div>`;
}

/* =========================================================
 * 8. Pantheon (Soul Forge, Relics, Chat/Spar, Details)
 * ========================================================= */
function renderPanDetail() {
  const h = S.pantheon.find(x => x.id === UI.panId);
  if (!h) return '<div class="mut">좌측 명단에서 영령을 선택하세요.</div>';
  const busy = isSpiritBusy(S, h.id);
  const eqRel = (S.relics || []).find(r => r.id === h.equippedRelicId);

  return `<div class="stack">
    <div class="bet" style="align-items:flex-start">
      <div class="row" style="gap:11px;align-items:flex-start">
        ${renderSigilSvg(h.grade, h.combatStyle, 58)}
        <div>
          <div class="sec" style="color:var(--brass)">${esc(h.epithet)}</div>
          <div class="h1" style="margin:1px 0 0;border:none;padding:0">${esc(h.name)} <span class="g-badge g-${h.grade}">${h.grade}</span></div>
          <div class="row" style="margin-top:4px">
            <span class="badge indi">${h.combatStyle}</span>
            <span class="badge gold">${esc(h.realmName)}</span>
            <span class="badge">충성: ${h.loyaltyTier} (×${LOYALTY_MULT[h.loyaltyTier]})</span>
            <span class="badge verd">순도 ${h.pureScore.toFixed(2)}</span>
            <span class="badge">${h.record.wins}승 ${h.record.losses}패</span>
            ${h.crossMentor ? '<span class="badge indi">이종사승 +5%</span>' : ''}
            ${busy ? '<span class="badge ochr">수호령 파견중</span>' : ''}
          </div>
        </div>
      </div>
      <span class="mono sec">체급 <b style="color:var(--brass-hi);font-size:15px">${Math.round(heroBaseCp(h))}</b></span>
    </div>

    ${h.personality ? `<div class="mut">인격: ${(h.personality.arc || []).join('→')} │ 욕망: ${esc(h.personality.desire)} │ 기벽: ${esc(h.personality.quirk)} │ 대신태도: ${esc(h.personality.godAtt)}</div>` : ''}
    <div class="inset"><div class="sec">${esc(h.primeAppearance)}</div><div class="quote" style="margin-bottom:0"><small>플레이어에게</small>${esc(h.firstMonologue)}</div></div>

    <div class="grid2">
      <div class="inset mono" style="font-size:12.5px">POW ${h.stats.POW} │ INT ${h.stats.INT}<br>WIL ${h.stats.WIL} │ LEG ${h.stats.LEG}</div>
      <div class="inset sec">출신: <b>${esc(h.originDimName || '미상')}</b> (${esc(h.originGenre || '')})<br>주력기: <b>${esc(h.signatureMove?.name || '-')}</b></div>
    </div>

    ${(S.relics || []).length ? `<div class="inset row">
      <b style="font-size:12px;color:var(--brass)">성물 장착:</b>
      <select style="flex:1" onchange="A.equipRelic('${h.id}', this.value)">
        <option value="">미장착</option>
        ${S.relics.map(r => `<option value="${r.id}" ${h.equippedRelicId === r.id ? 'selected' : ''}>${esc(r.name)} [${AUTHORITY_TRIGGERS[r.trigger]?.tag || '개전'}]</option>`).join('')}
      </select>
      ${eqRel ? `<span class="badge gold">${esc(eqRel.effectDesc)}</span>` : ''}
    </div>` : ''}

    <div><div class="h3">고유 권능 (성전 타이밍 태그)</div><div class="stack">${(h.authorities || []).map(a => {
      const tg = AUTHORITY_TRIGGERS[a.trigger] || AUTHORITY_TRIGGERS.OPEN;
      return `<div class="card" style="padding:8px"><div class="bet"><b class="ser" style="color:var(--brass-hi)">${esc(a.name)}</b><span class="badge indi" title="${esc(tg.desc)}">[${tg.tag}] ${tg.desc}</span></div><div class="sec" style="margin-top:3px">${esc(a.effectDescription)}</div></div>`;
    }).join('')}</div></div>

    <div><div class="h3">생애 요약</div><div class="inset stack" style="gap:2px;font-size:12px">${(h.chronicleSummary || []).map(s => `<div>▪ ${esc(s)}</div>`).join('')}</div></div>
    <div class="bet">
      ${h.injuryTurns ? `<button class="btn pri sm" onclick="A.healHero('${h.id}')">즉시 수복 (${getHealCost(h.injuryTurns)} DP · ${h.injuryTurns}턴)</button>` : '<span class="badge verd">출전 가능</span>'}
      <button class="btn dan sm" onclick="A.banishHero('${h.id}')">${UI.banishId === h.id ? '정말 제명하시겠습니까? (클릭 확정)' : '영령 제명'}</button>
    </div>
  </div>`;
}

function renderPan() {
  let list = [...S.pantheon];
  if (UI.panFilter.g !== 'ALL') list = list.filter(h => h.grade === UI.panFilter.g);
  if (UI.panFilter.s !== 'ALL') list = list.filter(h => h.combatStyle === UI.panFilter.s);
  if (UI.panFilter.st === 'OK') list = list.filter(h => !h.injuryTurns && !isSpiritBusy(S, h.id));
  if (UI.panFilter.st === 'INJ') list = list.filter(h => h.injuryTurns > 0);
  if (UI.panFilter.sort === 'cp') list.sort((a, b) => heroBaseCp(b) - heroBaseCp(a));
  if (UI.panFilter.sort === 'grade') list.sort((a, b) => b.lScore - a.lScore);
  if (!UI.panId && list[0]) UI.panId = list[0].id;

  const doc = calcDoctrine(S), pows = S.god.stolenPowers || [];
  const sacList = S.pantheon.filter(h => !isSpiritBusy(S, h.id));

  return `<div class="scroll-view"><div class="stack">
    <div class="grid2">
      <div class="slab stack" style="gap:6px">
        <div class="bet"><b style="color:var(--brass-hi)">◆ 신격 교리: ${doc.name}</b><span class="badge indi">${doc.desc}</span></div>
        <div class="sec">강탈 권능 (${pows.length}/6): ${pows.length ? pows.map(p => `<span class="badge gold" title="${esc(p.desc)}">${esc(p.name)}</span>`).join(' ') : '<span class="mut">성전 승리 시 강탈</span>'}</div>
      </div>
      <div class="slab stack" style="gap:6px">
        <div class="bet"><b style="color:var(--brass-hi)">◆ 신전 교류 & 영혼의 용광로</b><button class="btn sm ${UI.showForge ? 'pri' : ''}" onclick="A.toggleForge()">${UI.showForge ? '용광로 닫기' : `영혼의 용광로 (성물 ${(S.relics || []).length})`}</button></div>
        ${S.pantheon.length >= 2 ? `<div class="row">
          <select style="flex:1;min-width:95px" onchange="A.setPanPair('chatA',this.value)">${S.pantheon.map(h => `<option value="${h.id}">${esc(h.name)}(${h.grade})</option>`).join('')}</select>
          <select style="flex:1;min-width:95px" onchange="A.setPanPair('chatB',this.value)">${S.pantheon.map((h, i) => `<option value="${h.id}" ${i === 1 ? 'selected' : ''}>${esc(h.name)}(${h.grade})</option>`).join('')}</select>
          <button class="btn sm indi" ${UI.busy ? 'disabled' : ''} onclick="A.panInteract('chat')">회화</button>
          <button class="btn sm pri" ${UI.busy ? 'disabled' : ''} onclick="A.panInteract('spar')">대련</button>
        </div>` : '<div class="mut">영령 2명 이상 시 회화·대련 개방</div>'}
      </div>
    </div>

    ${UI.showForge ? `<div class="slab-orn stack">
      <div class="h2" style="margin:0;color:var(--brass-hi)">◆ 영혼의 용광로 — 저등급 영령 재활용</div>
      <div class="mut">남는 영령을 주력 영령에게 흡수(스탯+3~5 & 충성+1)하거나, 고유 권능을 공용 성물(장착형 패시브)로 추출합니다.</div>
      ${sacList.length ? `<div class="grid2">
        <div class="inset stack" style="gap:6px">
          <div class="h3" style="margin:0">1. 영혼 주입 (제물 → 주력 영령)</div>
          <div class="row">
            <select id="fg-sac" style="flex:1" onchange="A.setForge('forgeSac',this.value)">${sacList.map(h => `<option value="${h.id}">제물: ${esc(h.name)}(${h.grade})</option>`).join('')}</select>
            <select id="fg-tgt" style="flex:1" onchange="A.setForge('forgeTgt',this.value)">${S.pantheon.map((h, i) => `<option value="${h.id}" ${i === 1 ? 'selected' : ''}>대상: ${esc(h.name)}(${h.grade})</option>`).join('')}</select>
            <select id="fg-stat" style="width:auto" onchange="A.setForge('forgeStat',this.value)"><option value="POW">POW</option><option value="INT">INT</option><option value="WIL">WIL</option></select>
          </div>
          <button class="btn pri sm" ${S.pantheon.length < 2 ? 'disabled' : ''} onclick="A.doForgeAbsorb()">영혼 주입 실행</button>
        </div>
        <div class="inset stack" style="gap:6px">
          <div class="h3" style="margin:0">2. 성물 추출 (좌측 제물 영령 → 공용 성물)</div>
          <button class="btn indi sm" onclick="A.doForgeExtract()">선택한 제물에서 공용 성물 추출</button>
          <div class="row">${(S.relics || []).map(r => `<span class="badge gold">${esc(r.name)} [${AUTHORITY_TRIGGERS[r.trigger]?.tag}]</span>`).join('') || '<span class="mut">보유 성물 없음</span>'}</div>
        </div>
      </div>` : '<div class="mut">용광로에 투입 가능한 영령이 없습니다.</div>'}
    </div>` : ''}

    ${UI.panEvent ? `<div class="slab-orn stack">
      <div class="bet"><b>◆ ${UI.panEvent.type === 'chat' ? `회랑 회화 — ${esc(UI.panEvent.a)} & ${esc(UI.panEvent.b)}` : `모의 대련 승자: ${esc(UI.panEvent.win)} (CP ${UI.panEvent.cA} vs ${UI.panEvent.cB})`}</b><button class="btn sm" onclick="A.closePanEvent()">닫기</button></div>
      ${UI.panEvent.type === 'chat'
        ? `<div class="mut">${esc(UI.panEvent.data.mood)}</div>${UI.panEvent.data.lines.map(l => `<div class="quote" style="margin:0;padding:6px 10px"><small><b>${esc(l.speaker)}</b> · ${esc(l.beat)}</small>${esc(l.text)}</div>`).join('')}`
        : `<div class="prose" style="font-size:14px">${esc(UI.panEvent.data.narrative)}</div><div class="quote" style="margin:0">${esc(UI.panEvent.data.aftermathLine)}</div>`}
    </div>` : ''}

    <div class="slab row">
      <select style="width:auto" onchange="A.panFilter('g',this.value)"><option value="ALL">전체 등급</option>${GRADES.slice().reverse().map(x => `<option ${UI.panFilter.g === x.g ? 'selected' : ''} value="${x.g}">${x.g}</option>`).join('')}</select>
      <select style="width:auto" onchange="A.panFilter('s',this.value)"><option value="ALL">전체 성향</option>${STYLES.map(s => `<option ${UI.panFilter.s === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
      <select style="width:auto" onchange="A.panFilter('st',this.value)"><option value="ALL">전체 상태</option><option value="OK" ${UI.panFilter.st === 'OK' ? 'selected' : ''}>출전 가능</option><option value="INJ" ${UI.panFilter.st === 'INJ' ? 'selected' : ''}>회복 중</option></select>
      <select style="width:auto" onchange="A.panFilter('sort',this.value)"><option value="cp" ${UI.panFilter.sort === 'cp' ? 'selected' : ''}>전투력순</option><option value="grade" ${UI.panFilter.sort === 'grade' ? 'selected' : ''}>점수순</option><option value="new" ${UI.panFilter.sort === 'new' ? 'selected' : ''}>등극순</option></select>
    </div>

    <div class="split">
      <div id="pan-list" class="slab stack">${list.length ? list.map(h => `
        <div class="card click ${UI.panId === h.id ? 'sel' : ''}" data-id="${h.id}" onclick="A.panSelect('${h.id}')">
          <div class="bet">
            <div class="row" style="gap:8px">${renderSigilSvg(h.grade, h.combatStyle, 34)}<div><span class="g-badge g-${h.grade}">${h.grade}</span> <b class="ser">${esc(h.name)}</b><div class="mut">${esc(h.epithet)}</div></div></div>
            <span class="mono sec">CP ${Math.round(heroBaseCp(h))}</span>
          </div>
          <div class="row" style="margin-top:5px"><span class="badge indi">${h.combatStyle}</span>${(h.authorities || []).slice(0, 2).map(a => `<span class="badge">[${AUTHORITY_TRIGGERS[a.trigger]?.tag || '개전'}]</span>`).join('')}${isSpiritBusy(S, h.id) ? '<span class="badge ochr">파견중</span>' : ''}${h.injuryTurns ? `<span class="badge crim">회복${h.injuryTurns}</span>` : ''}</div>
        </div>
      `).join('') : '<div class="mut">등극한 영령이 없습니다.</div>'}</div>
      <div id="pan-detail" class="slab-orn">${renderPanDetail()}</div>
    </div>
  </div></div>`;
}

/* =========================================================
 * 9. Holy War (VS Arena, 3 Tactics, 4 Triggers, AI Passives)
 * ========================================================= */
function renderBetPreview() {
  const w = S.holyWar.currentWar; if (!w) return '';
  const cap = w.laws.includes('LAW_NO_DIVINITY') ? 0.18 : (w.laws.includes('LAW_MIRROR') ? 0.50 : 0.40);
  let b = Math.min(cap, 0.015 * Math.sqrt(UI.bet));
  if (w.ai === w.allies.length - 1) b *= 1.2;
  if (hasPower(S, 'OVERCLOCK')) b *= 1.15;
  return `<span class="mono" style="color:var(--brass-hi)">${UI.bet} DP (+${(b * 100).toFixed(1)}%)</span>`;
}

function renderWar() {
  const hw = S.holyWar, gc = godCfg(S.god.tier);
  const canFinal = S.god.tier >= 6 && (S.god.stolenPowers || []).length >= 6 && !S.god.finalBossCleared;

  if (hw.phase === 'SCOUTING') {
    const riv = hw.availableRivals[UI.scoutIdx];
    const fog = riv?.laws.includes('LAW_FOG') && !riv?.intelRevealed;
    const aiP = riv ? AI_TYPES.find(x => x.id === riv.aiArchetype)?.passive : '';
    return `<div class="scroll-view"><div class="split">
      <div class="slab stack">
        <div class="bet"><div class="h2" style="margin:0">적대 신 탐색 (${S.god.tier}위계)</div><div class="row">
          ${canFinal ? `<button class="btn dan sm" ${UI.busy ? 'disabled' : ''} onclick="A.scout('final')">최종전 5v5</button>` : ''}
          ${S.rivalGrudges.length ? `<button class="btn dan sm" ${UI.busy ? 'disabled' : ''} onclick="A.scout('grudge')">숙적 소환(${S.rivalGrudges.length})</button>` : ''}
          <button class="btn pri sm" ${UI.busy ? 'disabled' : ''} onclick="A.scout('normal')">탐색</button>
        </div></div>
        <div class="mut">승리 보상 +${gc.rewDp} DP, XP +${100 * S.god.tier}, 적대 신 권능 1종 강탈.</div>
        ${hw.availableRivals.length ? hw.availableRivals.map((r, i) => `
          <div class="card click ${UI.scoutIdx === i ? 'sel' : ''}" onclick="A.selScout(${i})">
            <div class="bet"><b class="ser">${esc(r.name)}</b><div class="row">${r.isFinal ? '<span class="badge crim">최종보스</span>' : ''}${r.intelRevealed ? '<span class="badge verd">첩보 확보</span>' : ''}<span class="badge crim">${r.tier}위계</span></div></div>
            <div class="mut">${esc(r.philosophy)}</div>
            <div class="row" style="margin-top:4px">${r.laws.map(id => `<span class="badge indi">${lawInfo(id)?.name}</span>`).join('') || '<span class="badge">표준 전장</span>'}</div>
          </div>
        `).join('') : '<div class="inset mut">탐색된 적대 신이 없습니다.</div>'}
      </div>
      <div class="slab-orn stack">${riv ? `
        <div class="bet"><div class="h1" style="margin:0;border:none;padding:0">${esc(riv.name)}</div><span class="badge crim">${esc(riv.tacticalSignature)}</span></div>
        <div class="ev-box crim"><b>적 신 상시 패시브:</b> ${esc(aiP)}</div>
        <div class="quote"><small>선전포고</small>${esc(riv.tauntBeforeWar)}</div>
        <div><div class="h3">전장: ${esc(riv.battlefield.name)}</div><div class="sec">${esc(riv.battlefield.sensoryAtmosphere)}</div>
          <div class="stack" style="margin-top:4px;gap:4px">${riv.laws.map(id => `<div class="inset" style="padding:6px 9px"><b style="color:var(--indi-hi)">${lawInfo(id).name}</b> <span class="sec">— ${lawInfo(id).desc}</span></div>`).join('') || '<div class="inset mut">표준 전장</div>'}</div>
        </div>
        <div><div class="h3">정찰 보고서 (${riv.roster.length}인${riv.intelRevealed ? ' · 첩보로 전체 공개!' : ''})</div><div class="stack">${riv.roster.map((e, ix) => {
          const full = riv.intelRevealed || (ix === 0 && !fog);
          return `<div class="card" style="padding:9px"><div class="bet"><b>${e.position}</b>${full ? `<span class="g-badge g-${e.grade}">${e.grade}</span>` : ix === riv.roster.length - 1 ? `<span class="g-badge g-${e.grade}">추정 ${e.grade}</span>` : '<span class="badge">등급 미상</span>'}</div>
            ${full ? `<div class="ser">${esc(e.name)} <span class="mut">(${esc(e.epithet)})</span></div><div class="row" style="margin-top:3px"><span class="badge indi">${e.combatStyle}</span><span class="mono sec">POW ${e.stats.POW}/INT ${e.stats.INT}/WIL ${e.stats.WIL}</span></div>`
              : ix === 0 && fog ? `<div class="sec">${esc(e.epithet)} · <span class="badge indi">${e.combatStyle}</span> [안개 은폐]</div>`
              : ix < riv.roster.length - 1 ? `<div class="sec">성향 <span class="badge indi">${e.combatStyle}</span> · ${esc(e.originDimensionBrief)}</div>`
              : `<div class="sec">이명 <b>${esc(e.epithet)}</b> · ${esc(e.scoutIntelSnippet)}</div>`}
          </div>`;
        }).join('')}</div></div>
        <div class="row" style="justify-content:flex-end"><button class="btn pri" onclick="A.prepWar('${riv.id}')">출진 편성하기</button></div>
      ` : '<div class="mut">좌측에서 적대 신을 선택하세요.</div>'}</div>
    </div></div>`;
  }

  if (hw.phase === 'PREPARING') {
    const r = hw.availableRivals.find(x => x.id === hw.selectedRivalId);
    if (!r) { hw.phase = 'SCOUTING'; return renderWar(); }
    const mx = r.roster.length;
    const pos = mx === 2 ? ['선봉', '대장'] : mx === 5 ? ['선봉', '차봉', '중견', '부장', '대장'] : ['선봉', '중견', '대장'];
    const pk = UI.team.map(id => S.pantheon.find(x => x.id === id)).filter(Boolean);
    const syn = pk.length >= 2 ? calcTeamSynergy(pk, r.laws) : null;
    const av = S.pantheon.filter(h => !h.injuryTurns && !isSpiritBusy(S, h.id));

    return `<div class="scroll-view"><div class="slab-orn stack">
      <div class="bet"><div class="h1" style="margin:0;border:none;padding:0">출진 편성 — vs ${esc(r.name)} (${mx}인 연승전)</div><button class="btn sm" onclick="A.backScout()">정찰 복귀</button></div>
      <div class="row">${r.laws.map(id => `<span class="badge indi">${lawInfo(id).name}: ${lawInfo(id).desc}</span>`).join('') || '<span class="badge">표준 전장</span>'}</div>
      ${hasPower(S, 'LOCK_LAW') ? `<div class="inset row"><b style="color:var(--brass-hi);font-size:12px">권능 [전장 법칙 고정]:</b><select style="width:auto" onchange="A.setLawOverride(this.value)"><option value="KEEP" ${UI.lawOverride === 'KEEP' ? 'selected' : ''}>유지</option><option value="NULLIFY" ${UI.lawOverride === 'NULLIFY' ? 'selected' : ''}>주 법칙 무효화</option>${BATTLEFIELD_LAWS.slice(0, 7).map(l => `<option value="${l.id}" ${UI.lawOverride === l.id ? 'selected' : ''}>${l.name} 교체</option>`).join('')}</select></div>` : ''}
      <div class="grid${mx}">${pos.map((p, i) => {
        const h = pk[i];
        return `<div class="card ${h ? 'sel' : ''}" style="min-height:84px"><div class="bet"><span class="badge gold">${p}</span>${h ? `<button class="btn sm" onclick="A.toggleTeam('${h.id}')">해제</button>` : ''}</div>
          ${h ? `<div class="row" style="margin-top:5px">${renderSigilSvg(h.grade, h.combatStyle, 32)}<div><span class="g-badge g-${h.grade}">${h.grade}</span> <b class="ser">${esc(h.name)}</b><div class="mono mut">CP ${Math.round(heroBaseCp(h))} · ${h.combatStyle}</div></div></div>` : '<div class="mut" style="margin-top:10px">하단 영령 클릭</div>'}
        </div>`;
      }).join('')}</div>
      ${syn ? `<div class="ev-box ${syn.type === '심각한 불화' ? 'crim' : 'indi'}"><b>팀 관계: ${syn.type} (×${syn.mult.toFixed(2)})</b> — ${syn.note}</div>` : ''}
      <div class="h3">출전 가능 영령 (${av.length}명 · 부상/파견 제외)</div>
      <div class="grid3">${av.length ? av.map(h => {
        const ix = UI.team.indexOf(h.id);
        return `<div class="card click ${ix >= 0 ? 'sel' : ''}" onclick="A.toggleTeam('${h.id}')">
          <div class="bet"><div class="row" style="gap:7px">${renderSigilSvg(h.grade, h.combatStyle, 30)}<div><span class="g-badge g-${h.grade}">${h.grade}</span> <b class="ser">${esc(h.name)}</b></div></div>${ix >= 0 ? `<span class="badge gold">${pos[ix]}</span>` : ''}</div>
          <div class="row" style="margin-top:4px"><span class="badge indi">${h.combatStyle}</span><span class="mono mut">CP ${Math.round(heroBaseCp(h))}</span>${(h.authorities || []).slice(0, 2).map(a => `<span class="badge">[${AUTHORITY_TRIGGERS[a.trigger]?.tag || '개전'}]</span>`).join('')}</div>
        </div>`;
      }).join('') : '<div class="mut">출전 가능한 영령이 부족합니다.</div>'}</div>
      <div class="row" style="justify-content:flex-end"><button class="btn pri lg" ${pk.length !== mx || UI.busy ? 'disabled' : ''} onclick="A.startWar()">성전 선포 (${pk.length}/${mx})</button></div>
    </div></div>`;
  }

  if (hw.phase === 'INTERMISSION') {
    const w = hw.currentWar, laws = w.laws, cm = laws.includes('LAW_NO_DIVINITY') ? 1.5 : 1;
    const rc = Math.round(40 * cm);
    const lc = Math.round((['역사적 인연(우호)', '사제지간(신전 전승)'].includes(w.synergy.type) ? 25 : 50) * cm);
    const sc = Math.round((laws.includes('LAW_FOG') ? 15 : 30) * cm);
    const cA = w.allies[Math.min(w.ai, w.allies.length - 1)], cE = w.enemies[Math.min(w.ei, w.enemies.length - 1)];
    const canR = !w.finished && w.round > 1 && w.lastWinner === 'ALLY' && !cA.repaired && cA.hp < 1;
    const canL = !w.finished && w.round > 1 && w.lastWinner === 'ENEMY' && !w.synergy.noLegacy;
    const canS = !w.finished && w.allies.length >= 3 && !w.swapped && w.ai === 1 && w.lastWinner === 'ENEMY';

    return `<div class="scroll-view"><div class="stack" style="max-width:980px;margin:0 auto">
      <!-- VS ARENA STAGE -->
      <div class="arena">
        <div class="arena-side ${UI.arenaClash ? 'clash-l' : ''}">
          <div class="bet"><span class="badge gold">아군 ${cA.pos}</span><span class="mono" style="color:var(--verd-hi)">내구 ${Math.round(cA.hp * 100)}%</span></div>
          <div class="row" style="gap:9px">
            ${renderSigilSvg(cA.grade, cA.combatStyle, 46)}
            <div><span class="g-badge g-${cA.grade}">${cA.grade}</span> <b class="ser" style="font-size:15px">${esc(cA.name)}</b>
              <div class="row" style="margin-top:3px"><span class="badge indi">${cA.combatStyle}</span>${(cA.authorities || []).slice(0, 2).map(a => `<span class="badge">[${AUTHORITY_TRIGGERS[a.trigger]?.tag || '개전'}]</span>`).join('')}</div>
            </div>
          </div>
          <div class="s-bar"><div class="s-fill verd" style="width:${Math.round(cA.hp * 100)}%"></div></div>
        </div>

        <div class="arena-vs">
          <div>R${w.round}</div>
          <div style="font-size:22px;margin:2px 0">VS</div>
          <div class="mut" style="font-size:10.5px">${esc(w.rival.battlefield.name)}</div>
        </div>

        <div class="arena-side ${UI.arenaClash ? 'clash-r' : ''}">
          <div class="bet"><span class="badge crim">적군 ${cE.position}</span><span class="mono" style="color:var(--crim-hi)">내구 ${Math.round(cE.hp * 100)}%</span></div>
          <div class="row" style="gap:9px">
            ${renderSigilSvg(cE.grade, cE.combatStyle, 46)}
            <div><span class="g-badge g-${cE.grade}">${cE.grade}</span> <b class="ser" style="font-size:15px">${esc(cE.name)}</b>
              <div class="row" style="margin-top:3px"><span class="badge indi">${cE.combatStyle}</span><span class="badge crim">적DP ${w.enemyDp}</span></div>
            </div>
          </div>
          <div class="s-bar"><div class="s-fill crim" style="width:${Math.round(cE.hp * 100)}%"></div></div>
        </div>
      </div>

      <div class="grid2">
        <div class="inset stack" style="gap:4px"><div class="sec">아군 연승단 (${w.synergy.type})</div>${w.allies.map((a, i) => `<div class="bet" style="opacity:${a.defeated ? .4 : 1}"><div><span class="badge">${a.pos}</span> <b class="ser">${esc(a.name)}</b> <span class="g-badge g-${a.grade}">${a.grade}</span></div><span class="mono badge ${a.defeated ? '' : a.hp <= .5 ? 'crim' : 'verd'}">${a.defeated ? '송환' : Math.round(a.hp * 100) + '%'}</span></div>`).join('')}</div>
        <div class="inset stack" style="gap:4px"><div class="sec">적군 연승단 (${esc(w.rival.name)})</div>${w.enemies.map((e, i) => `<div class="bet" style="opacity:${e.defeated ? .4 : 1}"><div><span class="badge">${e.position}</span> <b class="ser">${esc(e.name)}</b> <span class="g-badge g-${e.grade}">${e.grade}</span></div><span class="mono badge ${e.defeated ? '' : e.hp <= .5 ? 'ochr' : 'crim'}">${e.defeated ? '송환' : Math.round(e.hp * 100) + '%'}</span></div>`).join('')}</div>
      </div>

      ${w.preDialogue ? `<details ${!w.logs.length ? 'open' : ''}><summary>출진 전 신전 대기실 회화 — ${esc(w.preDialogue.tensionMood)}</summary><div class="stack" style="margin-top:6px">${w.preDialogue.dialogues.map(d => `<div class="quote" style="margin:0;padding:6px 10px"><small><b>${esc(d.speakerName)}</b> · ${esc(d.actionBeat)}</small>${esc(d.line)}</div>`).join('')}</div></details>` : ''}

      ${w.logs.map(l => `<div class="slab-orn stack">
        <div class="bet"><div class="h2" style="margin:0">제${l.round}라운드: ${esc(l.aN)} vs ${esc(l.eN)}</div><div class="row"><span class="badge indi">전술: ${esc(l.tacticName)}</span>${l.siphonDp ? `<span class="badge gold">착취 +${l.siphonDp} DP</span>` : ''}<span class="badge ${l.aWon ? 'verd' : 'crim'}">${l.out}</span></div></div>
        ${l.notes?.length ? `<div class="row">${l.notes.map(n => `<span class="badge gold">${esc(n)}</span>`).join('')}</div>` : ''}
        <div class="prose">${esc(l.res.clashNarrative)}</div>
        <div class="grid2"><div class="quote" style="margin:0"><small>승자</small>${esc(l.res.decisiveExchange?.winnerLine || '')}</div><div class="quote" style="margin:0"><small>패자</small>${esc(l.res.decisiveExchange?.loserLine || '')}</div></div>
        <details><summary>판정 상세 (아군 CP ${l.math.aCp} vs 적군 CP ${l.math.eCp} · 승률 ${l.math.pW}% · 마진 ${l.math.mg})</summary><div class="mono sec" style="margin-top:4px">상성(${l.math.aT}/${l.math.eT}) │ 가호(${l.math.aB}DP×${l.math.aD} / ${l.math.eB}DP×${l.math.eD}) │ 법칙(×${l.math.aL}/×${l.math.eL}) │ 적AI: ${esc(l.eAi)}</div></details>
      </div>`).join('')}

      <div class="slab-orn stack">${w.finished ? `<div class="bet"><div class="h2" style="margin:0;color:${w.won ? 'var(--verd-hi)' : 'var(--crim-hi)'}">성전 종료 — ${w.won ? '아군 승리' : '아군 패배'}</div><button class="btn pri lg" ${UI.busy ? 'disabled' : ''} onclick="A.concludeWar()">성전 결산 확인</button></div>` : `
        <div class="h3" style="margin-top:0">1. 라운드 전술 선택 (3택 1)</div>
        <div class="grid3">${WAR_TACTICS.map(t => `<div class="card click ${UI.tactic === t.id ? 'sel' : ''}" style="padding:8px" onclick="A.setTactic('${t.id}')"><b style="color:var(--brass-hi)">${t.name}</b><div class="mut" style="font-size:11px;margin-top:2px">${t.desc}</div></div>`).join('')}</div>
        <div class="h3">2. 신력 개입 및 집중 가호</div>
        <div class="row">
          <button class="btn sm ${UI.useRep ? 'pri' : ''}" ${!canR ? 'disabled' : ''} onclick="A.togInter('useRep')">응급 수복 (${rc} DP)</button>
          <button class="btn sm ${UI.useLeg ? 'pri' : ''}" ${!canL ? 'disabled' : ''} onclick="A.togInter('useLeg')">유산 전승 (${lc} DP)</button>
          <button class="btn sm ${UI.useSwp ? 'pri' : ''}" ${!canS ? 'disabled' : ''} onclick="A.togInter('useSwp')">순번 교체 (${sc} DP)</button>
        </div>
        <div class="inset bet">
          <div style="flex:1;margin-right:14px"><label class="lbl">신력 집중 가호 (보유 ${S.god.dp} DP)</label><input type="range" min="0" max="${Math.min(S.god.dp, 500)}" step="10" value="${UI.bet}" oninput="A.setBet(this.value)"></div>
          <div id="bet-preview">${renderBetPreview()}</div>
        </div>
        <div class="row" style="justify-content:flex-end"><button class="btn pri lg" ${UI.busy ? 'disabled' : ''} onclick="A.fightRound()">제${w.round}라운드 격돌</button></div>
      `}</div>
    </div></div>`;
  }

  const w = hw.currentWar, c = w.conclusion;
  return `<div class="scroll-view"><div class="slab-orn stack" style="max-width:860px;margin:0 auto">
    <div class="h1" style="color:${w.won ? 'var(--verd-hi)' : 'var(--crim-hi)'}">성전 결산 — ${w.won ? '승리' : '패배'}</div>
    <div class="prose">${esc(c.warResultSummary)}</div>
    <div class="quote"><small>${esc(w.rival.name)}</small>${esc(c.rivalGodReaction)}</div>
    ${w.won ? `<div class="ev-box verd">보상: <b>+${godCfg(w.rival.tier).rewDp * (w.rival.isFinal ? 2 : 1)} DP</b>, XP <b>+${100 * w.rival.tier}</b>${c.stolenPowerFlavor ? `<br><b>◆ 권능 강탈:</b> ${esc(c.stolenPowerFlavor)}` : ''}</div>` : ''}
    <div class="h3">출전 영령 후일담</div>
    <div class="stack">${(c.heroDebriefings || []).map(d => `<div class="card"><b>${esc(d.heroName)}</b> <span class="mut">(${esc(d.battleRole)})</span><div class="ser">${esc(d.closingLineToGod)}</div></div>`).join('')}</div>
    <div class="row" style="justify-content:flex-end"><button class="btn pri lg" onclick="A.finishWar()">신전으로 복귀</button></div>
  </div></div>`;
}

/* =========================================================
 * 10. Dimension Archive
 * ========================================================= */
function renderChrDetail() {
  const a = S.dimensionArchive.find(x => x.dimId === UI.chrId);
  if (!a) return '<div class="mut">좌측에서 차원을 선택해 역사를 열람하세요.</div>';
  const wc = a.worldCrisis;
  return `<div class="stack">
    <div class="bet">
      <div><div class="h1" style="margin:0;border:none;padding:0">${esc(a.name)}</div>
        <div class="row" style="margin-top:4px"><span class="badge gold">${a.tier}위계 · ${esc(a.worldGenre)}</span><span class="badge ${a.fate === 'GOLDEN' ? 'verd' : a.fate === 'RUINED' ? 'crim' : 'indi'}">${a.fate === 'GOLDEN' ? `황금기 (+${a.tier * 4} DP/턴)` : a.fate === 'RUINED' ? '멸망·심연화 (M_dim+0.3)' : '진행중'}</span></div>
      </div>
      <button class="btn pri sm" ${UI.busy ? 'disabled' : ''} onclick="A.reenter('${a.dimId}')">후대 재진입</button>
    </div>
    <div class="prose">${esc(a.eraAndLaw)}</div>
    ${wc ? `<div class="ev-box ${wc.resolved ? 'verd' : 'crim'}"><b>최종 위기: ${esc(wc.name)}</b> — ${wc.resolved ? `${esc(wc.resolvedBy)} 해결` : wc.ruined ? '멸망·심연화' : `진척 ${wc.progress}% / 침식 ${wc.erosion}%`}</div>` : ''}
    ${a.orgs?.length ? `<div><div class="h3">창설된 문파·조직</div><div class="stack" style="gap:4px">${a.orgs.map(o => `<div class="inset"><b>${esc(o.name)}</b> <span class="mut">(창설: ${esc(o.founder)})</span> — ${esc(o.desc)}</div>`).join('')}</div></div>` : ''}
    ${a.legacies?.length ? `<div><div class="h3">계승 유산</div><div class="stack" style="gap:4px">${a.legacies.map(l => `<div class="inset bet"><div><b style="color:var(--brass-hi)">◆ ${esc(l.name)}</b> <span class="mut">(${esc(l.fromHeroName)}·${l.fromHeroGrade})</span></div>${l.claimedBy ? `<span class="badge verd">${esc(l.claimedBy)} 계승</span>` : '<span class="badge indi">미계승</span>'}</div>`).join('')}</div></div>` : ''}
    <div class="h3">배출 영령 (${a.heroes.length}명)</div>
    ${a.heroes.map(h => `<div class="card stack"><div class="bet"><div><span class="g-badge g-${h.grade}">${h.grade}</span> <b class="ser">${esc(h.name)}</b> <span class="sec">${esc(h.epithet)}</span></div><span class="mono mut">${h.deathYear}년 · ${h.deathAge}세</span></div><div class="prose" style="font-size:14px">${esc(h.aftermath)}</div><details><summary>생애 연표 (${h.summary.length})</summary><div class="sec">${h.summary.map(s => `<div>▪ ${esc(s)}</div>`).join('')}</div></details></div>`).join('')}
  </div>`;
}

function renderChr() {
  let list = [...S.dimensionArchive];
  if (UI.chrFilter.t !== 'ALL') list = list.filter(x => String(x.tier) === UI.chrFilter.t);
  if (UI.chrFilter.q.trim()) {
    const q = UI.chrFilter.q.trim();
    list = list.filter(x => x.name.includes(q) || x.worldGenre.includes(q) || x.heroes.some(h => h.name.includes(q)));
  }
  if (!UI.chrId && list[0]) UI.chrId = list[0].dimId;
  return `<div class="scroll-view"><div class="stack">
    <div class="slab row">
      <select style="width:auto" onchange="A.chrFilter('t',this.value)"><option value="ALL">전체 위계</option>${DIM_TIERS.map(d => `<option value="${d.tier}" ${UI.chrFilter.t === String(d.tier) ? 'selected' : ''}>${d.name}</option>`).join('')}</select>
      <input style="max-width:260px" placeholder="세계명·장르·영령 검색..." value="${esc(UI.chrFilter.q)}" oninput="A.chrFilter('q',this.value)">
    </div>
    <div class="split">
      <div id="chr-list" class="slab stack">${list.length ? list.map(d => `<div class="card click ${UI.chrId === d.dimId ? 'sel' : ''}" data-id="${d.dimId}" onclick="A.chrSelect('${d.dimId}')"><div class="bet"><b class="ser">${esc(d.name)}</b><span class="badge gold">${d.tier}위계</span></div><div class="row" style="margin-top:4px"><span class="badge indi">${esc(d.worldGenre)}</span><span class="mut">영령 ${d.heroes.length} · 유산 ${(d.legacies || []).filter(l => !l.claimedBy).length}</span></div></div>`).join('') : '<div class="mut">기록된 차원 역사가 없습니다.</div>'}</div>
      <div id="chr-detail" class="slab-orn">${renderChrDetail()}</div>
    </div>
  </div></div>`;
}

/* =========================================================
 * 11. Main Render Loop
 * ========================================================= */
function renderStage() {
  $('stage').innerHTML = UI.tab === 'obs' ? renderObs() : UI.tab === 'pan' ? renderPan() : UI.tab === 'war' ? renderWar() : renderChr();
}

function render() {
  renderHeader();
  renderTxBanner();
  renderStage();
  renderCrossroadsModal();
}

render();
updateAmbientMood();
