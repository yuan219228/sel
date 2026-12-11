/**
 * 奇美醫院 SEL 學習小棧｜1 月「感謝回郵・領筆」模組（核心能力：社會覺察）
 *
 * 玩法：12 月留言時登記過人事號的同仁 → 輸入人事號＋姓名 → 先猜「我的感謝收到幾個溫暖 +1」
 *      → 揭曉實際數字（感謝低估，Kumar & Epley, 2018）→ 3 題問卷 → 領筆序號。
 *      不需要任何人工對照；「點名對照」分頁是選配（想讓被感謝的人也能來看信時才用）。
 *
 * 跟 Code.gs 放在「同一個」Apps Script 專案（新增一個指令碼檔案，命名 Reveal，貼上本檔全部內容）。
 * 共用同一份試算表、同一個 /exec 網址；Code.gs 的 doGet / doPost 會把 honor / verify / reveal / claim / visit 轉到這裡。
 *
 * 會自動建立 3 個分頁：
 *  - 「點名對照」：管理者填「哪則留言感謝了哪個單位（知道是誰再補人事號＋姓名）」
 *  - 「一月解盲」：每位同仁的猜測、3 題問卷、領筆序號、領取勾選
 *  - 「一月成效摘要」：破圈率、被理解感、驚喜度、盲點比對（全部是公式，自動更新）
 *
 * 試算表上方會多一個選單「🎁 SEL 一月解盲」，可一鍵產生點名對照草稿、建立成效摘要。
 */

const REVEAL = {
  OPEN_AT:  '2027-01-04T08:00:00+08:00',  // 開放解盲時間（之前同仁會看到「即將開放」）
  CLOSE_AT: '2027-01-31T23:59:59+08:00',  // 截止時間
  TEST_PIDS: [],                           // 開放前可先測試的人事號，例如 ['A12345']
  PICKUP_PLACE: '（請填：領取窗口，例如 第一醫療大樓 B1 ○○櫃台）',
  PICKUP_TIME:  '（請填：領取時間，例如 1/31 前週一至週五 09:00–16:30）',
  PEN_STOCK: 0,        // 筆的數量上限；0 = 不限制。發完後新來的人仍可解盲，但序號會顯示「候補」
  HONOR_MASK: true,    // 解盲後畫面上顯示自己的姓名時遮一個字（王小明 → 王O明）
  VERIFY_LIMIT: 8      // 同一個人事號 10 分鐘內最多查詢幾次（防止亂猜別人的資料）
};

const MAP_SHEET = '點名對照';
// 只填 C 單位 → 出現在《神隊友上榜名單》（只列單位，不列姓名）
// 再補 D 人事號＋E 姓名 → 那位同仁本人也能解盲、讀到這則感謝、領筆
const MAP_HEADERS = ['留言id', '留言內容（參考用，勿改）', '被感謝單位', '被感謝者人事號（選填）', '被感謝者姓名（選填）', '付出類型（選填）'];
const MAP = { MID: 0, PREVIEW: 1, UNIT: 2, PID: 3, NAME: 4, TYPE: 5 };

const CLAIM_SHEET = '一月解盲';
const CLAIM_HEADERS = ['解盲時間', '人事號', '姓名', '身分', '猜幾個溫暖', '實際溫暖數', '猜測結果',
  'Q1 破圈', 'Q2 被理解(1-5)', 'Q3 驚喜(1-5)', '問卷時間', '領筆序號', '已領取', '領取備註'];
const CL = { TIME: 0, PID: 1, NAME: 2, ROLE: 3, GUESS: 4, TYPES: 5, MATCH: 6, Q1: 7, Q2: 8, Q3: 9, QTIME: 10, SERIAL: 11, GOT: 12, NOTE: 13 };

const SUMMARY_SHEET = '一月成效摘要';

// 「你猜同事最常注意到你的哪一種付出／處境？」—— 前端選項與「點名對照」G 欄下拉選單用同一組文字
const PAYOFF_TYPES = {
  cover:  '默默補位・幫忙接手',
  steady: '專業可靠・讓人安心',
  calm:   '忙亂中穩住場面',
  listen: '傾聽關心・接住情緒',
  teach:  '耐心教學・帶人成長',
  endure: '辛苦處境・咬牙撐住'
};
// 產生「點名對照」草稿時，留言內容出現這些字，就自動帶入 C 欄單位（管理者再確認即可）。
// 可自行增刪；寫法：'留言裡會出現的字': '要顯示的單位名稱'
const UNIT_KEYWORDS = {
  '資訊室': '資訊室', '資訊部': '資訊室', '急診': '急診', '加護病房': '加護病房', 'ICU': '加護病房', '開刀房': '手術室', '手術室': '手術室',
  '藥劑部': '藥劑部', '藥局': '藥劑部', '藥師': '藥劑部', '檢驗科': '檢驗科', '檢驗': '檢驗科', '放射': '放射診斷科', '影像': '放射診斷科',
  '營養': '營養室', '社工': '社工室', '復健': '復健科', '總務': '總務室', '工務': '工務室', '人資': '人力資源室', '人力資源': '人力資源室',
  '病歷': '病歷室', '掛號': '掛號櫃台', '批價': '批價櫃台', '傳送': '傳送中心', '清潔': '環境清潔', '保全': '保全', '警衛': '保全',
  '護理部': '護理部', '門診': '門診', '產房': '產房', '嬰兒室': '嬰兒室', '洗腎': '血液透析室', '透析': '血液透析室', '供應中心': '供應中心',
  '教學部': '教學部', '品管': '品質管理中心', '感控': '感染管制室', '志工': '志工隊'
};
// 病房代號，例如 7B、12A、5C 病房
const WARD_RE = /(\d{1,2}\s?[A-Za-z])\s?(病房)?/;

function guessUnit_(text) {
  const t = String(text || '');
  let best = '', at = 1e9;
  Object.keys(UNIT_KEYWORDS).forEach(function (k) {
    const i = t.indexOf(k);
    if (i > -1 && (i < at || (i === at && k.length > best.length))) { at = i; best = UNIT_KEYWORDS[k]; }
  });
  if (best) return best;
  const m = t.match(WARD_RE);
  return m && /病房|樓/.test(t) ? m[1].replace(/\s/g, '').toUpperCase() + ' 病房' : '';
}

// 「你猜你的感謝收到幾個溫暖 +1？」的選項（前端用同一組 key）
const WARM_BUCKETS = [
  { k: 'b0', t: '0 個', lo: 0, hi: 0 },
  { k: 'b1', t: '1–2 個', lo: 1, hi: 2 },
  { k: 'b3', t: '3–5 個', lo: 3, hi: 5 },
  { k: 'b6', t: '6–10 個', lo: 6, hi: 10 },
  { k: 'b11', t: '11 個以上', lo: 11, hi: 1e9 }
];
function bucketOf_(n) { for (let i = 0; i < WARM_BUCKETS.length; i++) if (n <= WARM_BUCKETS[i].hi) return i; return WARM_BUCKETS.length - 1; }

const Q1_OPTIONS = { never: '沒聽過', heard: '聽過但沒參加過', joined: '以前參加過' };

/* ---------------- 試算表選單（管理者用） ---------------- */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('🎁 SEL 一月解盲')
    .addItem('① 產生／補上「點名對照」草稿', 'buildMapDraft')
    .addItem('② 建立「一月成效摘要」', 'buildSummary')
    .addSeparator()
    .addItem('檢查：點名對照有沒有漏填', 'checkMap')
    .addToUi();
}

/** 把「感恩留言」裡顯示中的留言，逐則列進「點名對照」，管理者只要補 C～G 欄。已列過的不會重複。 */
function buildMapDraft() {
  const src = getSheet_().getDataRange().getValues().slice(1);
  const sh = getMapSheet_();
  const have = {};
  sh.getDataRange().getValues().slice(1).forEach(function (r) { have[String(r[MAP.MID])] = 1; });
  const add = src.filter(function (r) { return r[COL.ID] && isShown_(r[COL.SHOW]) && !have[String(r[COL.ID])]; })
    .map(function (r) {
      const kind = { person: '【人】', event: '【事】', thing: '【物】' }[String(r[COL.KIND])] || '';
      return [String(r[COL.ID]), kind + String(r[COL.TEXT]).replace(/^'/, '') + (r[COL.NAME] ? '　— ' + String(r[COL.NAME]).replace(/^'/, '') : ''), guessUnit_(r[COL.TEXT]), '', '', ''];
    });
  if (add.length) {
    const start = sh.getLastRow() + 1;
    sh.getRange(start, 1, add.length, MAP_HEADERS.length).setValues(add);
    styleMapRows_(sh, start, add.length);
  }
  const auto = add.filter(function (r) { return r[MAP.UNIT]; }).length;
  SpreadsheetApp.getActive().toast('新增 ' + add.length + ' 則留言到「點名對照」，其中 ' + auto + ' 則已從留言內容自動帶入單位（請確認）。其餘看得出單位的再補；看不出來就留白。', 'SEL 一月解盲', 10);
}

function checkMap() {
  const rows = getMapSheet_().getDataRange().getValues().slice(1);
  let unit = 0, person = 0, half = 0;
  rows.forEach(function (r) {
    const p = normPid_(r[MAP.PID]), n = normName_(r[MAP.NAME]);
    if (String(r[MAP.UNIT] || '').trim()) unit++;
    if (p && n) person++; else if (p || n) half++;
  });
  SpreadsheetApp.getUi().alert('點名對照共 ' + rows.length + ' 列\n🏥 已填單位（會上榜）：' + unit + ' 列\n✅ 已填人事號＋姓名（本人可解盲）：' + person + ' 列\n⚠️ 人事號、姓名只填了一個（解盲時會對不到）：' + half + ' 列\n（感謝「事／物」或看不出是誰的，可以留白）');
}

function styleMapRows_(sh, start, n) {
  const rule = SpreadsheetApp.newDataValidation().requireValueInList(Object.keys(PAYOFF_TYPES).map(function (k) { return PAYOFF_TYPES[k]; }), true).setAllowInvalid(false).build();
  sh.getRange(start, MAP.TYPE + 1, n, 1).setDataValidation(rule);
  sh.getRange(start, MAP.PREVIEW + 1, n, 1).setWrap(true).setFontColor('#6b5a45');
}

function getMapSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(MAP_SHEET);
  if (!sh) {
    sh = ss.insertSheet(MAP_SHEET);
    sh.appendRow(MAP_HEADERS);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, MAP_HEADERS.length).setFontWeight('bold').setBackground('#EDE3F7');
    sh.setColumnWidth(2, 420);
    sh.getRange('A:A').setFontColor('#999999');
    sh.getRange('C1').setNote('被感謝的單位，例如「資訊室」。填了就會出現在網頁的《神隊友上榜名單》（只列單位，不列姓名）。同一則感謝了好幾個單位或好幾位 → 複製整列，一列填一個。');
    sh.getRange('D1').setNote('選填。知道是誰再填人事號＋姓名（兩個都要），那位同仁本人才能解盲、讀到這則感謝、領筆。');
    sh.getRange('F1').setNote('選填。這則感謝主要看見了他哪一種付出；有填才能做「盲點比對」。');
  }
  return sh;
}

function getClaimSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(CLAIM_SHEET);
  if (!sh) {
    sh = ss.insertSheet(CLAIM_SHEET);
    sh.appendRow(CLAIM_HEADERS);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, CLAIM_HEADERS.length).setFontWeight('bold').setBackground('#EDE3F7');
    sh.getRange('L1').setNote('領筆時：Ctrl+F 搜尋序號 → 核對員工證姓名 → 勾選「已領取」。');
  }
  return sh;
}

/** 成效摘要：全部用公式，打開就是最新數字 */
function buildSummary() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SUMMARY_SHEET);
  if (sh) sh.clear(); else sh = ss.insertSheet(SUMMARY_SHEET);
  const C = "'" + CLAIM_SHEET + "'!";
  const rows = [
    ['📊 1 月感謝解盲｜成效摘要（社會覺察）', ''],
    ['', ''],
    ['完成解盲人數（有身分）', '=COUNTIFS(' + C + 'D:D,"<>名單外訪客",' + C + 'B:B,"<>",' + C + 'B:B,"<>人事號")'],
    ['完成問卷＋取得序號', '=COUNTIF(' + C + 'L:L,"SEL-*")'],
    ['已實際領筆', '=COUNTIF(' + C + 'M:M,TRUE)'],
    ['名單外訪客（新面孔報到）', '=COUNTIF(' + C + 'D:D,"名單外訪客")'],
    ['', ''],
    ['【Q1 破圈率】', ''],
    ['沒聽過', '=COUNTIF(' + C + 'H:H,"沒聽過")'],
    ['聽過但沒參加過', '=COUNTIF(' + C + 'H:H,"聽過但沒參加過")'],
    ['以前參加過', '=COUNTIF(' + C + 'H:H,"以前參加過")'],
    ['破圈率（沒聽過＋沒參加過）', '=IFERROR((B9+B10)/(B9+B10+B11),"")'],
    ['', ''],
    ['【Q2 被理解感】平均（1–5）', '=IFERROR(AVERAGE(' + C + 'I:I),"")'],
    ['Q2 ≥ 4 分比例', '=IFERROR(COUNTIF(' + C + 'I:I,">=4")/COUNT(' + C + 'I:I),"")'],
    ['【Q3 驚喜度】平均（1–5）', '=IFERROR(AVERAGE(' + C + 'J:J),"")'],
    ['Q3 ≥ 4 分比例', '=IFERROR(COUNTIF(' + C + 'J:J,">=4")/COUNT(' + C + 'J:J),"")'],
    ['被感謝者的 Q3 平均', '=IFERROR(AVERAGEIFS(' + C + 'J:J,' + C + 'D:D,"*被感謝*"),"")'],
    ['', ''],
    ['【感謝低估】猜「我的感謝收到幾個溫暖」', ''],
    ['猜太少（低估）', '=COUNTIF(' + C + 'G:G,"低估")'],
    ['猜中', '=COUNTIF(' + C + 'G:G,"猜中")'],
    ['猜太多（高估）', '=COUNTIF(' + C + 'G:G,"高估")'],
    ['低估比例', '=IFERROR(B21/(B21+B22+B23),"")'],
    ['', ''],
    ['說明：感謝低估（Kumar & Epley, 2018）＝寫感謝的人常低估感謝帶給別人的影響。「低估比例」越高、Q3 越接近 5，越能在 2 月推廣時說：「說出口的感謝，比你以為的更有力量。」', '']
  ];
  sh.getRange(1, 1, rows.length, 2).setValues(rows);
  sh.getRange('A1').setFontWeight('bold').setFontSize(14);
  [8, 14, 16, 20].forEach(function (r) { sh.getRange(r, 1).setFontWeight('bold'); });
  ['B12', 'B15', 'B17'].forEach(function (a) { sh.getRange(a).setNumberFormat('0%'); });
  ['B14', 'B16', 'B18'].forEach(function (a) { sh.getRange(a).setNumberFormat('0.00'); });
  sh.setColumnWidth(1, 380); sh.setColumnWidth(2, 120);
  sh.getRange('B24').setNumberFormat('0%');
  sh.getRange('A26').setWrap(true).setFontColor('#6b5a45');
  ss.toast('已建立「' + SUMMARY_SHEET + '」', 'SEL 一月解盲', 5);
}

/* ---------------- 共用小工具 ---------------- */

function normPid_(v) { return String(v == null ? '' : v).replace(/^'/, '').replace(/\s+/g, '').toUpperCase(); }
function normName_(v) { return String(v == null ? '' : v).replace(/^'/, '').replace(/[\s　・.·]/g, ''); }
function maskName_(n) {
  n = normName_(n);
  if (!REVEAL.HONOR_MASK || n.length < 2) return n;
  if (n.length === 2) return n.charAt(0) + 'O';
  return n.charAt(0) + new Array(n.length - 1).join('O') + n.charAt(n.length - 1);
}
function revealWindow_(pid) {
  const now = Date.now();
  if (pid && REVEAL.TEST_PIDS.map(normPid_).indexOf(pid) > -1) return 'open';
  if (now < new Date(REVEAL.OPEN_AT).getTime()) return 'not_yet';
  if (now > new Date(REVEAL.CLOSE_AT).getTime()) return 'closed';
  return 'open';
}
function hit_(key, limit, sec) {
  const cache = CacheService.getScriptCache();
  const n = Number(cache.get(key) || 0);
  if (n >= limit) return false;
  cache.put(key, String(n + 1), sec);
  return true;
}
function newSerial_(used) {
  const A = 'ACDEFHJKMNPRTUVWXY3479'; // 去掉容易看錯的 0/O、1/I/L、2/Z、5/S、8/B
  for (let t = 0; t < 50; t++) {
    let s = '';
    for (let i = 0; i < 4; i++) s += A.charAt(Math.floor(Math.random() * A.length));
    s = 'SEL-' + s;
    if (!used[s]) return s;
  }
  return 'SEL-' + Date.now().toString(36).toUpperCase().slice(-5);
}

/* ---------------- 讀資料 ---------------- */

function loadAll_() {
  const msgs = {};
  getSheet_().getDataRange().getValues().slice(1).forEach(function (r) {
    if (!r[COL.ID] || !isShown_(r[COL.SHOW])) return;
    msgs[String(r[COL.ID])] = {
      t: String(r[COL.TEXT]).replace(/^'/, ''), n: String(r[COL.NAME] || '').replace(/^'/, ''),
      k: String(r[COL.KIND]), l: Math.max(0, Number(r[COL.LIKES]) || 0),
      wpid: normPid_(r[COL.S_ID]), wname: normName_(r[COL.S_NAME])
    };
  });
  const map = getMapSheet_().getDataRange().getValues().slice(1)
    .filter(function (r) { return r[MAP.MID] && (normPid_(r[MAP.PID]) || String(r[MAP.UNIT] || '').trim()); })
    .map(function (r) {
      return { mid: String(r[MAP.MID]), pid: normPid_(r[MAP.PID]), name: normName_(r[MAP.NAME]), unit: String(r[MAP.UNIT] || '').trim(), type: String(r[MAP.TYPE] || '').trim() };
    });
  const csh = getClaimSheet_();
  const claims = csh.getDataRange().getValues();
  return { msgs: msgs, map: map, csh: csh, claims: claims };
}

/** 這個人是誰：12 月留言者（I/J 欄）＋被點名感謝者（點名對照） */
function whoIs_(db, pid, name) {
  const written = [], forMe = [];
  let nameOk = false, pidKnown = false;
  Object.keys(db.msgs).forEach(function (id) {
    const m = db.msgs[id];
    if (m.wpid === pid) { pidKnown = true; if (m.wname === name) { nameOk = true; written.push(id); } }
  });
  db.map.forEach(function (x) {
    if (!x.pid || x.pid !== pid || !db.msgs[x.mid]) return;
    pidKnown = true;
    if (x.name === name) { nameOk = true; if (forMe.indexOf(x.mid) < 0) forMe.push(x.mid); }
  });
  return { pidKnown: pidKnown, nameOk: nameOk, written: written, forMe: forMe };
}

function findClaim_(db, pid) {
  for (let i = 1; i < db.claims.length; i++) if (normPid_(db.claims[i][CL.PID]) === pid) return i;
  return -1;
}

function roleText_(w) {
  return [w.forMe.length ? '被感謝者' : '', w.written.length ? '留言者' : ''].filter(String).join('＋');
}

/** 這個人相關的感謝（自己寫的＋寫給他的，同一則只算一次）目前總共收到幾個溫暖 */
function warmthOf_(db, w) {
  const seen = {};
  let n = 0;
  w.written.concat(w.forMe).forEach(function (id) { if (!seen[id] && db.msgs[id]) { seen[id] = 1; n += db.msgs[id].l; } });
  return n;
}

/** 組出要給同仁看的解盲內容 */
function payload_(db, pid, w, row) {
  const r = db.claims[row];
  const forMe = w.forMe.map(function (id) {
    const m = db.msgs[id];
    const tag = db.map.filter(function (x) { return x.mid === id && x.pid === pid; })[0];
    return { t: m.t, n: m.n || '', k: m.k, l: m.l, type: tag ? tag.type : '' };
  });
  const claimedPids = {};
  for (let i = 1; i < db.claims.length; i++) claimedPids[normPid_(db.claims[i][CL.PID])] = 1;
  const mine = w.written.map(function (id) {
    const m = db.msgs[id];
    const to = db.map.filter(function (x) { return x.mid === id && x.pid; });
    return { t: m.t, n: m.n || '', k: m.k, l: m.l, to: to.length, seen: to.filter(function (x) { return claimedPids[x.pid]; }).length };
  });
  const serial = String(r[CL.SERIAL] || '');
  return {
    role: String(r[CL.ROLE]), guess: String(r[CL.GUESS]), result: String(r[CL.MATCH]),
    warmth: warmthOf_(db, w), warmthAtReveal: Number(r[CL.TYPES]) || 0,
    forMe: forMe, mine: mine,
    surveyed: !!r[CL.QTIME], serial: serial, waitlist: serial.indexOf('候補') > -1, got: isShown_(r[CL.GOT]),
    pickup: { place: REVEAL.PICKUP_PLACE, time: REVEAL.PICKUP_TIME }
  };
}

/* ---------------- GET ?action=honor：神隊友上榜名單（公開，只列單位） ---------------- */

function honor_() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('honor');
  if (hit) return ContentService.createTextOutput(hit).setMimeType(ContentService.MimeType.JSON);
  const db = loadAll_();
  const by = {};
  db.map.forEach(function (x) {
    if (!x.unit || !db.msgs[x.mid]) return;
    const b = by[x.unit] || (by[x.unit] = { m: {}, c: 0 });
    if (!b.m[x.mid]) { b.m[x.mid] = 1; b.c++; }   // 同一則留言謝了同單位好幾位，只算一則
  });
  const claimed = {};
  for (let i = 1; i < db.claims.length; i++) {
    const p = normPid_(db.claims[i][CL.PID]);
    if (p && String(db.claims[i][CL.ROLE]) !== '名單外訪客') claimed[p] = 1;
  }
  const list = Object.keys(by).map(function (u) { return { u: u, c: by[u].c }; })
    .sort(function (a, b) { return b.c - a.c || a.u.localeCompare(b.u, 'zh-TW'); });
  const out = JSON.stringify({
    ok: true, status: revealWindow_(''), openAt: REVEAL.OPEN_AT, closeAt: REVEAL.CLOSE_AT,
    list: list, thanks: Object.keys(db.msgs).length, revealed: Object.keys(claimed).length
  });
  cache.put('honor', out, 60);
  return ContentService.createTextOutput(out).setMimeType(ContentService.MimeType.JSON);
}

/* ---------------- POST：verify → reveal → claim；visit（名單外新面孔報到） ---------------- */

function reveal_(d) {
  if (d.action === 'visit') {
    if (revealWindow_('') !== 'open') return json_({ ok: false, error: 'not_open' });
    if (!Q1_OPTIONS[d.q1] || !hit_('visitrate', 120, 60)) return json_({ ok: false, error: 'invalid' });
    const now = new Date();
    getClaimSheet_().appendRow([now, '', '', '名單外訪客', '', '', '', Q1_OPTIONS[d.q1], '', '', now, '', '', '']);
    return json_({ ok: true });
  }

  const pid = normPid_(clean_(d.pid, 20)), name = normName_(clean_(d.name, 30));
  if (!pid || !name) return json_({ ok: false, error: 'invalid' });
  const win = revealWindow_(pid);
  if (win !== 'open') return json_({ ok: false, error: win, openAt: REVEAL.OPEN_AT });
  if (!hit_('vrate', 400, 60) || !hit_('v:' + pid, REVEAL.VERIFY_LIMIT * 3, 600)) return json_({ ok: false, error: 'rate_limited' });

  const db = loadAll_();
  const w = whoIs_(db, pid, name);
  if (w.pidKnown && !w.nameOk) {
    if (!hit_('bad:' + pid, REVEAL.VERIFY_LIMIT, 600)) return json_({ ok: false, error: 'rate_limited' });
    return json_({ ok: true, eligible: false, reason: 'name_mismatch' });
  }
  if (!w.written.length && !w.forMe.length) return json_({ ok: true, eligible: false, reason: 'not_found' });

  let row = findClaim_(db, pid);
  const stage = row < 0 ? 'new' : (db.claims[row][CL.SERIAL] ? 'claimed' : 'revealed');

  if (d.action === 'verify') {
    return json_({
      ok: true, eligible: true, stage: stage,
      forMeCount: w.forMe.length, writtenCount: w.written.length,
      mineText: w.written.map(function (id) { return db.msgs[id].t; }),   // 自己 12 月寫的感謝（本來就公開在聖誕樹上；溫暖數要猜完才揭曉）
      maskedName: maskName_(name),
      data: stage === 'new' ? null : payload_(db, pid, w, row)
    });
  }

  if (d.action === 'reveal') {
    if (row < 0) {
      const gi = WARM_BUCKETS.map(function (x) { return x.k; }).indexOf(d.guess);
      if (gi < 0) return json_({ ok: false, error: 'invalid' });
      const actual = warmthOf_(db, w), ai = bucketOf_(actual);
      const result = gi < ai ? '低估' : gi === ai ? '猜中' : '高估';
      db.csh.appendRow([new Date(), pid, name, roleText_(w), WARM_BUCKETS[gi].t, actual, result, '', '', '', '', '', false, '']);
      db.csh.getRange(db.csh.getLastRow(), CL.GOT + 1).insertCheckboxes();
      db.claims = db.csh.getDataRange().getValues();
      row = db.claims.length - 1;
    }
    // 已經猜過：不能改答案，直接回傳原本的結果
    return json_({ ok: true, data: payload_(db, pid, w, row) });
  }

  if (d.action === 'claim') {
    if (row < 0) return json_({ ok: false, error: 'need_reveal' });
    if (!db.claims[row][CL.SERIAL]) {
      const q2 = Number(d.q2), q3 = Number(d.q3);
      if (!Q1_OPTIONS[d.q1] || !(q2 >= 1 && q2 <= 5) || !(q3 >= 1 && q3 <= 5)) return json_({ ok: false, error: 'invalid' });
      const used = {};
      let issued = 0;
      for (let i = 1; i < db.claims.length; i++) {
        const s = String(db.claims[i][CL.SERIAL] || '');
        if (s) { used[s.replace(/（.*$/, '')] = 1; if (s.indexOf('候補') < 0) issued++; }
      }
      let serial = newSerial_(used);
      if (REVEAL.PEN_STOCK > 0 && issued >= REVEAL.PEN_STOCK) serial += '（候補）';
      db.csh.getRange(row + 1, CL.Q1 + 1, 1, 5).setValues([[Q1_OPTIONS[d.q1], Math.round(q2), Math.round(q3), new Date(), serial]]);
      db.claims = db.csh.getDataRange().getValues();
      CacheService.getScriptCache().remove('honor');
    }
    return json_({ ok: true, data: payload_(db, pid, w, row) });
  }
  return json_({ ok: false, error: 'unknown_action' });
}
