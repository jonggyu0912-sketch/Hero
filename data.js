export const GRADES = [
  { g:'E',   t:'무명', min:0,    k:0.60, au:1, dp:30   },
  { g:'D',   t:'범인', min:200,  k:0.80, au:1, dp:60   },
  { g:'C',   t:'호걸', min:400,  k:1.00, au:1, dp:110  },
  { g:'B',   t:'위인', min:700,  k:1.25, au:2, dp:180  },
  { g:'A',   t:'영웅', min:1100, k:1.55, au:2, dp:280  },
  { g:'S',   t:'전설', min:1600, k:1.95, au:3, dp:450  },
  { g:'SS',  t:'신화', min:2300, k:2.45, au:3, dp:700  },
  { g:'SSS', t:'초월', min:3100, k:3.10, au:4, dp:1200 }
];

export const DIM_TIERS = [
  { tier:1, name:'1위계 · 저위험', m:1.0, risk:0.05, cap:52,  capRate:0.35, tBase:80,  realmPen:[0,0,0,20,45,99] },
  { tier:2, name:'2위계 · 격동',   m:1.3, risk:0.10, cap:65,  capRate:0.35, tBase:102, realmPen:[0,0,0,0,20,45]  },
  { tier:3, name:'3위계 · 대재앙', m:1.6, risk:0.16, cap:78,  capRate:0.40, tBase:125, realmPen:[0,0,0,0,0,20]   },
  { tier:4, name:'4위계 · 신화',   m:2.0, risk:0.24, cap:90,  capRate:0.45, tBase:146, realmPen:[0,0,0,0,0,0]    },
  { tier:5, name:'5위계 · 심연',   m:2.5, risk:0.32, cap:100, capRate:1.00, tBase:165, realmPen:[0,0,0,0,0,0]    }
];

export const REALM_REQ  = [0, 24, 38, 52, 68, 82];
export const REALM_BASE = [100, 85, 65, 42, 24, 12];
export const REALM_FAIL_PEN = [
  { deathAdd:0,    statPen:0, injury:'' },
  { deathAdd:0,    statPen:0, injury:'' },
  { deathAdd:0,    statPen:2, injury:'' },
  { deathAdd:0.05, statPen:4, injury:'경지 역류 내상' },
  { deathAdd:0.12, statPen:5, injury:'주화입마 후유증' },
  { deathAdd:0.20, statPen:6, injury:'경지 붕괴 중상' }
];

export const WORLD_GENRES = [
  {
    tiers:[1,2,3], name:'중세 판타지 세계', power:'마나·서클 마법, 오러 검기, 신성력',
    realms:['견습','1~3서클/기사','4~5서클/오러유저','6~7서클/소드마스터','8서클/대현자','초월자'],
    feats:['고블린·도적 소수 제압','정규 기사 1인분, 소규모 마법','오러 블레이드, 소대 병력 격파','성채 함락급 위력, 일기당천','도시 하나를 지도에서 삭제','반신·대재앙과 정면 1:1 격돌']
  },
  {
    tiers:[1,2,3], name:'정통 무협 강호 세계', power:'내공 심법, 검강·도강, 경공과 기문',
    realms:['삼류','이류','일류','절정','화경','현경·생사경'],
    feats:['건달 2~3명 제압, 기초 초식','관군 소대 돌파, 쇠검 절단','검기로 바위 양단, 장풍 구사','허공답보, 성문·성벽 일격 파괴','검강으로 산봉우리·지형 변경','천재지변급, 생사의 경계 초월']
  },
  {
    tiers:[1,2,3], name:'스팀펑크 마도공학 세계', power:'증기 코어 외골격, 에테르 연금술, 마도 총기',
    realms:['견습공','기계기사','에테르 기술자','공작 마이스터','태양로 심장','신기 창조주'],
    feats:['구식 증기 권총·공구 전투','장갑 외골격으로 소총탄 방어','비행선 포탑·강철 문 단독 파괴','거대 자동인형 부대 단신 섬멸','도시 전체 에테르망 과부하','세계 법칙을 개조하는 신기 현현']
  },
  {
    tiers:[2,3], name:'사이버펑크 디스토피아 세계', power:'군용 사이버웨어, 신경 가속, 넷러너 해킹',
    realms:['스트리트 펑크','용병','크롬 에이스','사이버경계','블랙월 초월자','디지털 신격'],
    feats:['뒷골목 소형 총격전 생존','기업 경비대·드론 소대 제압','중장갑 메카 단신 파괴, 0.1초 반응','대기업 특수부대·보안망 단독 말살','도시 전력망·궤도 위성 병기 장악','물리·디지털 경계 초월 존재']
  },
  {
    tiers:[1,2,3,4], name:'현대 게이트·헌터 세계', power:'각성자 고유 스킬, 마정석 장비, 던전 이능',
    realms:['E~D급','C~B급','A급','S급','국가권력급','초월 각성자'],
    feats:['저급 게이트 마수 상대','중형 던전 공격대 핵심 전력','빌딩 붕괴급 위력, 현대 전차 압도','핵병기급 파괴력, 1개 사단 대등','대도시급 S급 게이트 단독 공략','차원 군주와 전면 대결 가능']
  },
  {
    tiers:[1,2,3], name:'동양 오컬트·퇴마 세계', power:'영력, 부적과 결계, 식신·요괴 계약',
    realms:['견습 영매','퇴마사','도사','대법사','천사(天師)','현세 신령'],
    feats:['하급 원혼 감지 및 퇴치','흉가 악령 봉인, 식신 1기 사역','마을 단위 결계 전개, 대요괴 격퇴','산천 지맥 조작, 재앙급 요괴 토벌','국토급 대진법 전개, 천재지변 진압','이승과 저승의 법칙에 직접 개입']
  },
  {
    tiers:[2,3,4], name:'포스트 아포칼립스 황무지 세계', power:'변이 이능, 구문명 로스트테크, 생존 개조술',
    realms:['방랑자','황무지 약탈자','베테랑','변이 각성자','구문명 계승자','황무지 제왕'],
    feats:['방사능 들개·약탈자 생존전','장갑 차량·소규모 갱단 제압','거대 돌연변이 괴수 단독 사냥','요새 도시 하나를 단신으로 함락','구문명 궤도 병기·나노 군집 통제','황무지 생태계 자체를 재편']
  },
  {
    tiers:[2,3,4], name:'고대 신화·영웅 시대 세계', power:'신들의 축복, 신조 무구, 반신의 혈통',
    realms:['필멸 전사','명장','신탁의 영웅','반신 각성','신화 살해자','성좌 등극'],
    feats:['전장 청동 창검 백병전','수십 명을 베어 넘기는 선봉장','신화 속 괴수(히드라 등) 토벌','산맥을 가르는 반신의 권능 행사','타락한 신격을 필멸의 손으로 살해','하늘에 별자리로 새겨진 불멸자']
  },
  {
    tiers:[3,4,5], name:'동양 선협·수진계 세계', power:'연기·축기·금단·원영 수련, 비검, 천겁',
    realms:['연기(煉氣)','축기(築基)','금단(金丹)','원영(元嬰)','화신(化神)','대승·도겁'],
    feats:['영기 감응, 비검 단거리 투척','어검비행, 성곽 단숨에 초토화','수십 리 산맥을 단숨에 평탄화','육신 파괴 후에도 영혼 존속·재생','일격에 천지 기후와 대륙 지형 변형','하늘의 천겁을 베고 승선 직전 도달']
  },
  {
    tiers:[3,4,5], name:'성간 제국 스페이스 오페라 세계', power:'사이오닉 염동력, 항성 기갑, 아공간 도약',
    realms:['성계 보병','사이오닉 파일럿','함대 지휘관','행성 파괴자','성좌 사이커','은하 초월체'],
    feats:['강화 슈트 궤도 강하 전투','기갑 메카로 궤도 방어선 돌파','순양함 주포급 사이오닉 방출','단신으로 행성 표면 요새 초토화','항성계 단위 아공간 균열 조작','은하 물리 법칙을 비트는 특이점']
  },
  {
    tiers:[4,5], name:'코즈믹 호러·외신 침식 세계', power:'금단의 인식, 고대 신격 파편, 광기 이능',
    realms:['목격자','이단 심문관','심연 잠수자','광기 동화자','외신 대적자','공허의 주인'],
    feats:['광기를 버티며 기이한 흔적 조사','하위 이형체·광신 교단 소탕','금서 주술로 공간 왜곡 및 퇴치','외신의 편린을 몸에 담아 이능 행사','강림한 고대 신의 화신과 정면 대치','심연의 법칙을 역이용해 외신 봉인']
  }
];

export const WORLD_RANKS = [
  { min:0,   title:'변방의 무명' },
  { min:35,  title:'지역의 실력자' },
  { min:65,  title:'일국의 강자' },
  { min:95,  title:'대륙 10대 고수' },
  { min:125, title:'당대 천하제일' }
];
export function getWorldRank(h){
  const score = (h.stats.POW + h.stats.INT + h.stats.WIL) / 3 + (h.realmIdx * 10) + ((h.stats.influence || 0) * 0.35);
  let res = WORLD_RANKS[0].title;
  for (const r of WORLD_RANKS) if (score >= r.min) res = r.title;
  return res;
}

export const VESSELS = [
  { id:'평범한 그릇',    p:58.0, grow:1.00, surv:0.00, brk:0,  clue:'흙냄새, 흐릿한 미색, 생활에 지친 온기' },
  { id:'비범한 그릇',    p:28.0, grow:1.18, surv:0.06, brk:5,  clue:'쇠비린내, 잿불 같은 잔광, 날 선 고집' },
  { id:'특이점(결함형)', p:10.0, grow:1.38, surv:0.10, brk:10, clue:'타는 유황 냄새, 금 간 백자 빛, 광기나 깊은 결핍' },
  { id:'천명',           p:3.5,  grow:1.52, surv:0.16, brk:15, clue:'비 온 뒤 서늘한 쇠내, 선명한 심청색, 기묘한 고요' },
  { id:'이레귤러',       p:0.5,  grow:1.75, surv:0.22, brk:22, clue:'무취 혹은 차원의 틈새 같은 공허, 백금빛 균열' }
];

export const BLESSINGS = [
  { id:'SHORT_FLAME', name:'단명의 불꽃',   desc:'전 스탯 성장 +35%, 단 48세 이후 사망 위험 2배',            eff:{ grow:1.35, earlyAge:48 } },
  { id:'LONE_GENIUS', name:'고독한 천재',   desc:'스승·수호령 배정 불가, 대신 자생 순도 상한 1.70 개방',       eff:{ noMentor:true, pureCap:1.70 } },
  { id:'GAMBLER',     name:'도박사의 천칭', desc:'기연·유산 확률 2배, 돌파 실패 시 내상 피해 2배',             eff:{ serMul:2.0, failMul:2 } },
  { id:'IRON_VOW',    name:'철혈의 서약',   desc:'무력(POW) 성장 +28%, 신적 개입 DP 비용 +30%',                eff:{ powMul:1.28, costMul:1.3 } },
  { id:'WANDERER',    name:'방랑자의 걸음', desc:'기본 사망률 -4%, 경지 돌파 +10%, 문파 창설 불가',            eff:{ riskAdd:-0.04, brkAdd:10, noOrg:true } },
  { id:'FORBIDDEN',   name:'금지된 지식',   desc:'지략(INT) 성장 +28%, 한계 판정 시 초극 각성 확률 50%',       eff:{ intMul:1.28, awakenP:0.50 } }
];

export const TEMPERAMENTS = [
  { name:'쾌락주의 한량',   note:'풍류와 재미를 쫓다 사건에 휘말림',        eff:{} },
  { name:'허세쟁이 사기꾼', note:'허풍으로 판을 키우다 전설로 떠밀림',      eff:{ inf:1.45, leg:1.25 } },
  { name:'귀차니스트 천재', note:'날먹 비기만 파다 벽을 뚫음',              eff:{ brk:10, grow:0.92 } },
  { name:'쪼잔한 수전노',   note:'전리품 계산이 칼 같고 생존 최우선',       eff:{ surv:0.05, int:1.2 } },
  { name:'순진한 낭만파',   note:'대의와 약자를 위해 강적에 뛰어듦',        eff:{ risk:0.04, hist:1.15 } },
  { name:'광적인 학구파',   note:'세계의 원리와 비술 해독에 집착',          eff:{ int:1.3, brk:8 } },
  { name:'피에 굶주린 전투광', note:'강적만 보면 눈이 돌아 사투에 돌진',    eff:{ risk:0.06, pow:1.3, hist:1.2 } },
  { name:'고지식한 원칙주의자', note:'융통성은 없으나 약속은 목숨 걸고 지킴', eff:{ wil:1.3 } },
  { name:'병적 완벽주의자', note:'치밀한 준비로 빈틈을 허용하지 않음',      eff:{ int:1.2, brk:5 } },
  { name:'엉뚱한 괴짜 기인', note:'기행 끝에 남들이 못 보는 기연을 밟음',   eff:{ ser:1.8, brk:8 } },
  { name:'겁쟁이 생존주의자', note:'도주와 비겁한 생존술로 끝까지 살아남음', eff:{ surv:0.09, pow:0.9 } },
  { name:'오지랖 넓은 호인', note:'남의 일에 끼어들다 거대 인연을 얻음',    eff:{ inf:1.35 } },
  { name:'냉혹한 야심가',   note:'수단을 가리지 않고 정상과 패권을 노림',   eff:{ hist:1.15, inf:1.2 } },
  { name:'염세적 방관자',   note:'세상을 비웃으면서도 결정적 순간 움직임',  eff:{ wil:1.2 } }
];

export const DESIRES = [
  '부귀영화와 사치','편안한 조기 은퇴','미식과 풍류','미지의 진리·비술 탐구',
  '순수한 무력의 정점','역사에 이름 남기기','가족·약자 보호','철저한 복수',
  '판이 뒤집히는 혼돈 구경','특정 인물에게 인정받기'
];
export const SPEECH_STYLES = [
  '능글맞은 농담조','정중하지만 속을 알 수 없는 존댓말','과장된 연극·허풍조',
  '투박하고 짧은 단문','날 선 독설가','소심하게 말끝을 흐리는 어투',
  '고풍스러운 하오체·문어체','감탄사 많은 쾌활한 어투'
];
export const QUIRKS = [
  '결벽증','지독한 도박벽','만년 일기 기록광','어디서든 낮잠 자기',
  '희귀 물건 수집벽','미신·징크스 맹신','음식 집착','거짓말이 입에 밴 버릇',
  '강한 적만 보면 웃는 버릇','남의 물건 슬쩍하는 손버릇'
];
export const GOD_ATTITUDES = [
  { name:'거래형', desc:'기적에 대가를 묻고 방치는 깔끔하다 여김' },
  { name:'착각형', desc:'신의 개입조차 자기 천재적 운으로 착각' },
  { name:'무심형', desc:'신탁을 귀찮아하고 방치할수록 충성 상승' },
  { name:'맹신형', desc:'개입에 광신적 집착, 방치 시 불안에 떪' },
  { name:'경쟁형', desc:'신을 언젠가 넘어서겠다며 자립심 폭증' },
  { name:'경계형', desc:'개입할수록 장기말 취급이라 의심·공포 상승' }
];
export const ARC_SHIFTS = [
  '냉혹한 이상주의자','마지못한 영웅','무심한 은거 기인',
  '광신적 대행자','초탈한 노대가','복수에 미친 망령','여유로운 대인배'
];

export const EVENT_THEMES = [
  { id:'SERENDIPITY', w:7,  name:'기연과 비보',     hint:'희귀한 유적·비급·명검·영약 조우. 공짜가 아니라 시련·대가·경쟁자가 동반된다.' },
  { id:'HUNT',        w:22, name:'괴수·강적 사투',   hint:'괴수, 마수, 현상범, 강적과의 목숨을 건 현장 혈투와 돌파.' },
  { id:'EPIPHANY',    w:18, name:'수련과 경지 탐색', hint:'고독한 수련·방랑·사투 끝에 힘의 체계 벽에 부딪히고 주력기를 갈고닦음.' },
  { id:'EXPEDITION',  w:17, name:'미답지 탐험',      hint:'금단의 던전, 마경, 심해, 폐허 탐험과 미지의 존재 조우.' },
  { id:'CATACLYSM',   w:13, name:'대재앙과 생존',    hint:'던전 브레이크, 마력 폭풍, 역병, 천겁 한가운데서의 생존극.' },
  { id:'BATTLEFIELD', w:12, name:'전장·무도회 격돌', hint:'대규모 전장, 공성전, 혹은 세계 정기 무도회·토너먼트 일기토.' },
  { id:'DRAMA',       w:11, name:'인연·배신·기행',   hint:'동료·스승과의 재회·배신 혹은 용사의 기질·기벽이 폭발하는 돌발 사건.' }
];

export const ARTIFACT_TYPES = {
  WEAPON: { id:'WEAPON', label:'무구', desc:'상시 전투력 +7, 사투·위기 돌파 승률 보정' },
  MANUAL: { id:'MANUAL', label:'비급', desc:'주력기 진화 및 경지 돌파 확률 +16%' },
  ELIXIR: { id:'ELIXIR', label:'영약', desc:'치명상/사망 위기 1회 자동 구명 또는 내상 회복·수명 +8년' },
  RELIC:  { id:'RELIC',  label:'이물', desc:'강력한 스탯/변이 각인 (대가·부작용 동반 가능)' }
};

export const BAITS = [
  { id:'BAIT_GOLD',   name:'황금의 소문', cost:20, desc:'거액의 보물·이권 소문을 흘림 (수전노·한량·사기꾼 즉각 반응, INT/INF 보정)' },
  { id:'BAIT_DUEL',   name:'강적의 도발', cost:20, desc:'천하 강자의 결투 소문을 흘림 (전투광·낭만파 돌진, POW/업적 보정)' },
  { id:'BAIT_RUIN',   name:'금단의 유적', cost:20, desc:'잊힌 비경 좌표를 흘림 (학구파·괴짜 반응, 기연·유산 확률 2배)' }
];

export const TRIALS = [
  { id:'TRIAL_BEAST', name:'괴수 시련 투하', cost:30, pure:0.03, risk:0.10, desc:'위험 +10%, 자력 생존 시 스탯 성장 ×1.5·순도 +0.03·업적 대폭 증가' },
  { id:'TRIAL_CURSE', name:'피의 시련 각인', cost:30, pure:0.04, risk:0.12, desc:'위험 +12%, 자력 돌파 시 경지 돌파 +20%·순도 +0.04·신체 변이 가능' }
];

export const INTERVENTIONS = [
  { id:'IDLE',     name:'완전 방치',     cost:0,   pure:0.05,  desc:'개입 없음. 용사 자율 선택. 순도 +0.05, 자력 돌파 업적 +20%' },
  { id:'WHISPER',  name:'운명의 속삭임', cost:15,  pure:-0.02, desc:'원하는 갈림길 방향 유도. 신앙 +3' },
  { id:'FATE',     name:'미세한 기연',   cost:40,  pure:-0.06, desc:'현세 스승·선대 유산·탈출로 배치, 치사율 -10%. 신앙 +6' },
  { id:'ORACLE',   name:'신탁 강림',     cost:80,  pure:-0.12, desc:'스탯 성장·돌파 +18%·위기 승률 +12%. 신앙 +18 / 의존 +15' },
  { id:'SMITE',    name:'신벌/교정',     cost:100, pure:-0.15, desc:'타락·적 강제 저지. 신앙 -10 / 공포 +25' },
  { id:'MIRACLE',  name:'기적 행사',     cost:150, pure:-0.25, desc:'이번 턴 사망 무효화·위기 승률 +25%. 누적 시 비용 증가, 2회+ 순도상한 0.90' },
  { id:'DROP_ART', name:'이계 유물 투하', cost:120, pure:-0.10, desc:'타 차원 유물 강제 투하(크로스오버 각성·돌파 +18%). 신앙 +12' }
];

export const STOLEN_POWERS = [
  { id:'REWIND',      name:'시간 역행',      desc:'관측실 직전 턴 상태로 1회 롤백' },
  { id:'POSSESS',     name:'강림 빙의',      desc:'용사당 1회 무료 사망 무효화·강제 각성(순도 유지)' },
  { id:'LOCK_LAW',    name:'전장 법칙 고정', desc:'성전 개시 전 적 주 법칙 무효화 또는 강제 교체' },
  { id:'SOUL_SIPHON', name:'영혼 착취',      desc:'성전 라운드 승리 시 적 잔여 DP 25% 강탈' },
  { id:'FATE_WEAVE',  name:'인과 조작',      desc:'천명/이레귤러 확률 2배 + 무료 후보 재탐색 1회' },
  { id:'OVERCLOCK',   name:'신력 과부하',    desc:'성전 신력 집중 가호 효율 영구 +15%' }
];

export const GOD_TIERS = [
  { tier:1, title:'이름 없는 관측자', slots:2,  maxDp:300,  xpNeed:100,   eDp:120,  eCap:70,  eCp:[58,82],   rewDp:150,  eAu:1 },
  { tier:2, title:'변경의 수호신',    slots:4,  maxDp:600,  xpNeed:250,   eDp:220,  eCap:120, eCp:[92,132],  rewDp:300,  eAu:2 },
  { tier:3, title:'이계의 성좌',      slots:6,  maxDp:1000, xpNeed:450,   eDp:360,  eCap:200, eCp:[140,195], rewDp:500,  eAu:2 },
  { tier:4, title:'대차원의 주신',    slots:8,  maxDp:1600, xpNeed:700,   eDp:540,  eCap:280, eCp:[200,275], rewDp:800,  eAu:3 },
  { tier:5, title:'만신전의 패자',    slots:10, maxDp:2500, xpNeed:1000,  eDp:760,  eCap:400, eCp:[280,380], rewDp:1150, eAu:3 },
  { tier:6, title:'차원 최강 (유일신)', slots:12, maxDp:4000, xpNeed:99999, eDp:1100, eCap:550, eCp:[390,510], rewDp:1500, eAu:4 }
];

export const STYLES = ['패왕','책사','불굴','기습','이단'];
export const STYLE_WIN = { 패왕:'책사', 책사:'불굴', 불굴:'기습', 기습:'패왕' };
export const LOYALTY_MULT = { 적대:0.85, 불신:0.93, 계약:1.00, 경외:1.06, 헌신:1.12 };
export const LOYALTY_ORDER = ['적대','불신','계약','경외','헌신'];

export const AUTHORITY_TRIGGERS = {
  OPEN:       { id:'OPEN',       tag:'개전',  desc:'교전 시작 시 적 전투력 -7% 약화' },
  DYING:      { id:'DYING',      tag:'유언',  desc:'송환(패배) 시 적 승자 내구도 추가 -14% 차감' },
  INHERIT:    { id:'INHERIT',    tag:'계승',  desc:'앞 순번 패배 직후 등판 시 전투력 +12%' },
  LAST_STAND: { id:'LAST_STAND', tag:'배수진', desc:'내구도 50% 이하일 때 치명 마진 +0.10' }
};

export const WAR_TACTICS = [
  { id:'ASSAULT',   name:'강공',   desc:'승리 마진 +0.08(압승 유도), 단 패배 시 부상 +1턴' },
  { id:'COUNTER',   name:'역습',   desc:'적 이번 라운드 신력 가호 효율 50% 무력화 + 아군 CP +6%' },
  { id:'ATTRITION', name:'지구전', desc:'패배해도 적 승자 잔존 내구도 추가 -12% 깎아냄' }
];

export const AI_TYPES = [
  { id:'폭군형',      split:[0.46,0.29,0.25], prefs:['패왕','기습'],         hint:'선봉 압도·초반 DP 몰빵',   passive:'선봉 최종 전투력 +10%' },
  { id:'거머리형',    split:[0.35,0.35,0.30], prefs:['기습','불굴'],         hint:'유산 전승 소모전',         passive:'적 패배 시 아군 승자 내구도 추가 -6%' },
  { id:'모사형',      split:[0.26,0.40,0.34], prefs:['책사','기습'],         hint:'1라 정찰·순번 교체',       passive:'적 상성 유리 배율 +0.08 추가' },
  { id:'수호신형',    split:[0.24,0.26,0.50], prefs:['불굴','책사'],         hint:'대장 배수진 결전',         passive:'적 대장 내구도 소모 -20% 경감' },
  { id:'광신교주형',  split:[0.34,0.33,0.33], prefs:['이단','패왕'],         hint:'헌신 고정·변칙 도박',      passive:'적 송환 시 자폭으로 아군 승자 내구도 -10%' },
  { id:'정석 패자형', split:[0.33,0.33,0.34], prefs:['패왕','책사','불굴'],  hint:'동일 차원 시너지',         passive:'적 팀 시너지 +12% 고정' }
];

export const BATTLEFIELD_LAWS = [
  { id:'LAW_BLOOD',       name:'혈전의 황야',       desc:'POW+10%/INT-10%, 패왕1.08·책사0.94, 승자 내구도 추가 -8%' },
  { id:'LAW_FOG',         name:'침묵의 안개 해협',  desc:'INT+10%/POW-10%, 책사·기습1.07·패왕0.95, 선봉 은폐, 교체 15DP' },
  { id:'LAW_NO_DIVINITY', name:'신력 고갈 지대',    desc:'순도1.15+ 1.12·인형0.85- 0.90, 가호상한 18%, 인터미션 비용 1.5배' },
  { id:'LAW_MADNESS',     name:'광기의 성역',       desc:'WIL 32% 증폭, 이단1.10·적대/불신 0.92, 승률 난수 ±5%' },
  { id:'LAW_HISTORY',     name:'역사의 무게',       desc:'LEG 35% 증폭, A+1.06·C-0.94, 권능1.3배, 유산전승 +18%' },
  { id:'LAW_SUN',         name:'식어가는 태양',     desc:'불굴1.08, 연승자 내구도 추가 -10%(불굴 면역), 응급수복 +12%' },
  { id:'LAW_COLOSSEUM',   name:'배신의 원형극장',   desc:'우호 시너지 반감, 불화 페널티 삭제·1.05배·마진 +0.06' },
  { id:'LAW_MIRROR',      name:'거울 심연',         desc:'상성 1.25/0.78 극대화, 신력 가호 상한 50% 개방' }
];

export function getMentorTier(grade){
  if (grade === 'SS' || grade === 'SSS') return { cost:160, grow:0.32, brk:26, hp:22, cap:15 };
  if (grade === 'S')                     return { cost:110, grow:0.25, brk:20, hp:16, cap:10 };
  if (grade === 'B'  || grade === 'A')   return { cost:70,  grow:0.18, brk:14, hp:10, cap:6  };
  return                                        { cost:40,  grow:0.10, brk:8,  hp:5,  cap:0  };
}

export const MASTER_SYSTEM_PROMPT = `당신은 다중 차원(판타지·무협·사이버펑크·헌터·선협 등 독립된 거대 세계들)의 영웅담을 기록하는 생생한 연대기 작가입니다.
모든 출력은 지정된 JSON 스키마만 100% 엄격히 따르며 마크다운이나 여분의 설명을 절대 붙이지 마십시오. 이모지를 절대 사용하지 마십시오.
[1. 차원 규모와 구체성] 차원은 소규모 백작령이 아닌 독립된 거대 세계입니다. 용사의 현재 경지 위력 척도(realmFeat)와 주력기(signatureMove)를 구체적 물리 묘사(바위 양단, 성문 파괴, 보안망 해킹 등)로 증명하십시오.
[2. 극명한 인격 대비] 어둡고 냉소적인 톤으로 획일화하지 마십시오. 주어진 4축 인격(기질·욕망·화법·기벽)과 대신(對神) 태도에 맞춰 유쾌한 사기꾼, 괴짜 천재, 짠돌이 수전노, 진지한 전투광의 온도 차이를 극명하게 살리십시오.
[3. 기연 실사용 & 개입 명시] 지시된 기연/유물(무구·비급·영약·이물)이 발동하면 실제로 어떻게 휘두르거나 복용했는지 장면에 넣으십시오. 신적 개입·미끼·시련이 있는 턴에는 방식(howGodIntervened)과 결과(interventionResult)를 구체적으로 적으십시오.
[4. 후대 역사 왜곡] 기존 차원에 후대로 재진입할 때는 선대 영웅의 전설이 실제 성격과 다르게 과장되거나 누명 쓴 '왜곡된 역사' 요소를 자연스럽게 녹이십시오.
[5. 엔진 판정 절대 복종] engineDirective의 사망(mustSurvive/isFatalTurn), 경지 돌파 성공/실패, 대성공/대실패, 3단계 위기 승패, 한계 판정(흑화/각성), 성전 마진을 임의로 뒤집지 마십시오.`;
