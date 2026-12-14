/**
 * 奇美醫院 SEL 學習小棧｜1 月《小包子郵差》（核心能力：人際技巧，延續 12 月感恩）
 *
 * 跟 Code.gs 放在「同一個」Apps Script 專案（新增指令碼檔案 Postman，貼上本檔全部內容）。
 * 共用同一份試算表、同一個 /exec 網址。可以和 Quiz.gs（神隊友圖鑑）同時存在，互不影響；只做郵差就不用放 Quiz.gs。
 *
 * 流程：寄件人線上寫卡（收件人姓名＋單位、感謝內容、送出心情與「猜對方多開心／多驚訝」）→ 拿到卡片編號
 *      → 主辦統計每位收件人被幾人感謝、分級備禮 → 收件人憑員工證領取 → 現場掃碼輸入卡片編號，填「實際多開心／多驚訝」
 *      → 用卡片編號把「送的人預期」和「收的人實際」配成一對（Kumar & Epley, 2018 低估感謝效應）。
 *
 * 自動建立的分頁：
 *   「小包子郵差」         每張卡一列（線上自動寫入；紙卡由主辦打進來，再用選單補編號）
 *   「郵差收件人統計」     選單一鍵產生：每位收件人幾張卡、禮物等級、是否已領
 *   「郵差成效摘要」       選單一鍵產生：送卡數、寄件／收件人數、預期 vs 實際心情、聯集外人數
 *   「郵差互動紀錄」       匿名：打開頁面、開始寫卡、寄出、分享（只有隨機訪客代碼）
 *   「聯集名單」           請主辦貼上初心＋感恩兩場活動的人事號（A 欄），用來算「聯集外新面孔」
 */

const POST = {
  SEND_FROM:  '2027-01-04T08:00:00+08:00',   // 開始收卡
  SEND_UNTIL: '2027-01-18T23:59:59+08:00',   // 收卡截止
  RECV_FROM:  '2027-01-25T08:00:00+08:00',   // 開始領取＋填收禮心情（也開放「有沒有我的卡」查詢）
  RECV_UNTIL: '2027-02-05T23:59:59+08:00',   // 收禮心情截止
  TEST_PIDS: [],                             // 開放前可先測試的人事號，例如 ['A12345']
  PICKUP_PLACE: '（請填：領取地點，例如 第一醫療大樓 B1 ○○櫃台）',
  PICKUP_TIME:  '（請填：領取時間，例如 1/25–1/29 週一至週五 12:00–13:30、16:00–17:00）',
  MAX_PER_SENDER: 10,                        // 每人最多寄幾張
  MAX_MSG: 150                               // 卡片內容字數上限
};

const PM_SHEET = '小包子郵差';
const PM_HEADERS = ['時間', '卡片編號', '收件人姓名', '收件人單位', '卡片內容', '署名', '寄件人姓名', '寄件人人事號',
  '寄件時心情(1-5)', '猜對方多開心(1-5)', '猜對方多驚訝(1-5)', '卡片樣式', '來源', '收件人人事號', '已領取',
  '收禮時間', '收到時心情(1-5)', '實際多開心(1-5)', '實際多驚訝(1-5)', '收件人第一次參加？', '訪客代碼', '連結來源', '備註'];
const PM = { TIME: 0, CODE: 1, TO_NAME: 2, TO_UNIT: 3, MSG: 4, SIGN: 5, FROM_NAME: 6, FROM_PID: 7, S_MOOD: 8, EXP_HAPPY: 9, EXP_SURP: 10,
  STYLE: 11, SRC: 12, TO_PID: 13, GOT: 14, R_TIME: 15, R_MOOD: 16, R_HAPPY: 17, R_SURP: 18, R_FIRST: 19, VID: 20, FROM: 21, NOTE: 22 };
const PM_STYLES = { orange: '橘・人際技巧包', red: '紅・自我覺察包', purple: '紫・社會覺察包', blue: '藍・自我管理包', green: '綠・負責任的決策包' };
const PM_EV_SHEET = '郵差互動紀錄';
const PM_EV = { open: '打開頁面', start: '開始寫卡', sent: '寄出卡片', share: '分享活動', recv: '填收禮心情' };
const PM_RECIP = '郵差收件人統計';
const PM_SUMMARY = '郵差成效摘要';
const PM_UNION = '聯集名單';

/* ---------------- 小工具（pm 開頭，避免和其他檔案撞名） ---------------- */

function pmJson_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function pmClean_(v, n) { return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/^[=+\-@]+/, '').trim().slice(0, n); }
function pmPid_(v) { return String(v == null ? '' : v).replace(/^'/, '').replace(/\s+/g, '').toUpperCase(); }
function pmName_(v) { return String(v == null ? '' : v).replace(/^'/, '').replace(/[\s　・.·]/g, ''); }
function pmUnit_(v) { return String(v == null ? '' : v).replace(/^'/, '').replace(/[\s　]/g, '').toUpperCase(); }
function pmTag_(v, n) { return String(v == null ? '' : v).toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, n); }
function pmInt_(v, lo, hi) { const n = Math.round(Number(v)); return n >= lo && n <= hi ? n : null; }
function pmHit_(key, limit, sec) {
  const c = CacheService.getScriptCache(); const n = Number(c.get('pm:' + key) || 0);
  if (n >= limit) return false; c.put('pm:' + key, String(n + 1), sec); return true;
}
function pmWin_(from, until, pid) {
  if (pid && POST.TEST_PIDS.map(pmPid_).indexOf(pid) > -1) return 'open';
  const now = Date.now();
  if (now < new Date(from).getTime()) return 'not_yet';
  if (now > new Date(until).getTime()) return 'closed';
  return 'open';
}
function pmCode_(used) {
  const A = 'ACDEFHJKMNPRTUVWXY3479';
  for (let i = 0; i < 50; i++) {
    let s = 'P-'; for (let j = 0; j < 5; j++) s += A.charAt(Math.floor(Math.random() * A.length));
    if (!used[s]) return s;
  }
  return 'P-' + Utilities.getUuid().slice(0, 8).toUpperCase();
}

function getPmSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(PM_SHEET);
  if (!sh) {
    sh = ss.insertSheet(PM_SHEET);
    sh.appendRow(PM_HEADERS);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, PM_HEADERS.length).setFontWeight('bold').setBackground('#FBE9DC');
    sh.setColumnWidth(PM.MSG + 1, 320);
    sh.getRange('B1').setNote('紙卡：把收件人、內容、寄件人打進來，「來源」填 紙卡，卡片編號留空 → 選單「幫紙卡補編號」。');
    sh.getRange('O1').setNote('領取時：Ctrl+F 搜尋收件人姓名 → 核對員工證 → 「收件人人事號」填上、勾選「已領取」。');
  }
  return sh;
}

/* ---------------- GET ?action=poststats：頁面顯示「已寄出幾張」 ---------------- */

function postStats_() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('pm:stats');
  if (hit) return ContentService.createTextOutput(hit).setMimeType(ContentService.MimeType.JSON);
  const rows = getPmSheet_().getDataRange().getValues().slice(1).filter(function (r) { return r[PM.CODE]; });
  const senders = {}, recips = {};
  rows.forEach(function (r) { if (r[PM.FROM_PID]) senders[pmPid_(r[PM.FROM_PID])] = 1; recips[pmName_(r[PM.TO_NAME]) + '|' + pmUnit_(r[PM.TO_UNIT])] = 1; });
  const out = JSON.stringify({ ok: true, send: pmWin_(POST.SEND_FROM, POST.SEND_UNTIL, ''), recv: pmWin_(POST.RECV_FROM, POST.RECV_UNTIL, ''),
    sendFrom: POST.SEND_FROM, sendUntil: POST.SEND_UNTIL, recvFrom: POST.RECV_FROM,
    cards: rows.length, senders: Object.keys(senders).length, recipients: Object.keys(recips).length });
  cache.put('pm:stats', out, 30);
  return ContentService.createTextOutput(out).setMimeType(ContentService.MimeType.JSON);
}

/* ---------------- POST：post_ev（不排隊等鎖）／post_send／post_lookup／post_recv ---------------- */

function postmanEvent_(d) {
  const ev = String(d.ev || ''), vid = pmTag_(d.vid, 12);
  if (!PM_EV[ev] || vid.length < 4) return pmJson_({ ok: false, error: 'invalid' });
  if (!pmHit_('ev:' + vid, 40, 600) || !pmHit_('evrate', 1500, 60)) return pmJson_({ ok: false, error: 'rate_limited' });
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(PM_EV_SHEET);
  if (!sh) { sh = ss.insertSheet(PM_EV_SHEET); sh.appendRow(['時間', '事件', '訪客代碼', '來源', '推薦人代碼', '裝置']); sh.setFrozenRows(1); }
  sh.appendRow([new Date(), PM_EV[ev], vid, pmTag_(d.from, 20), pmTag_(d.ref, 12), d.m === 'm' ? '手機' : '電腦']);
  return pmJson_({ ok: true });
}

function postmanPost_(d) {
  const sh = getPmSheet_();

  if (d.action === 'post_send') {
    const pid = pmPid_(pmClean_(d.from_pid, 20)), fromName = pmName_(pmClean_(d.from_name, 30));
    const toName = pmClean_(d.to_name, 30), toUnit = pmClean_(d.to_unit, 40), msg = pmClean_(d.msg, POST.MAX_MSG);
    const mood = pmInt_(d.mood, 1, 5), eh = pmInt_(d.exp_happy, 1, 5), es = pmInt_(d.exp_surp, 1, 5);
    if (!pid || !fromName || !pmName_(toName) || !pmUnit_(toUnit) || msg.length < 4 || !mood || !eh || !es || d.agree !== true) {
      return pmJson_({ ok: false, error: 'invalid' });
    }
    const win = pmWin_(POST.SEND_FROM, POST.SEND_UNTIL, pid);
    if (win !== 'open') return pmJson_({ ok: false, error: win, from: POST.SEND_FROM, until: POST.SEND_UNTIL });
    if (!pmHit_('send', 200, 60) || !pmHit_('s:' + pid, 15, 600)) return pmJson_({ ok: false, error: 'rate_limited' });
    if (pmName_(toName) === fromName) return pmJson_({ ok: false, error: 'self' });
    const rows = sh.getDataRange().getValues().slice(1);
    const used = {}; let mine = 0, dupe = false;
    rows.forEach(function (r) {
      used[String(r[PM.CODE])] = 1;
      if (pmPid_(r[PM.FROM_PID]) === pid) {
        mine++;
        if (pmName_(r[PM.TO_NAME]) === pmName_(toName) && pmUnit_(r[PM.TO_UNIT]) === pmUnit_(toUnit) && String(r[PM.MSG]).replace(/^'/, '') === msg) dupe = true;
      }
    });
    if (dupe) return pmJson_({ ok: false, error: 'dupe' });
    if (mine >= POST.MAX_PER_SENDER) return pmJson_({ ok: false, error: 'too_many', max: POST.MAX_PER_SENDER });
    const code = pmCode_(used);
    const style = PM_STYLES[d.style] ? d.style : 'orange';
    sh.appendRow([new Date(), code, "'" + toName, "'" + toUnit, "'" + msg, d.anon === true ? '匿名' : '署名', "'" + fromName, "'" + pid,
      mood, eh, es, PM_STYLES[style], '線上', '', false, '', '', '', '', '', pmTag_(d.vid, 12), pmTag_(d.from, 20), '']);
    sh.getRange(sh.getLastRow(), PM.GOT + 1).insertCheckboxes();
    CacheService.getScriptCache().remove('pm:stats');
    return pmJson_({ ok: true, code: code, left: POST.MAX_PER_SENDER - mine - 1,
      pickup: { from: POST.RECV_FROM, place: POST.PICKUP_PLACE, time: POST.PICKUP_TIME } });
  }

  if (d.action === 'post_lookup') {   // 收件人查「有沒有我的卡」：只回張數，不回內容
    const name = pmName_(pmClean_(d.name, 30)), unit = pmUnit_(pmClean_(d.unit, 40));
    if (!name || !unit) return pmJson_({ ok: false, error: 'invalid' });
    const win = pmWin_(POST.RECV_FROM, POST.RECV_UNTIL, '');
    if (win !== 'open') return pmJson_({ ok: false, error: win, from: POST.RECV_FROM });
    if (!pmHit_('lookup', 300, 60) || !pmHit_('l:' + name, 10, 600)) return pmJson_({ ok: false, error: 'rate_limited' });
    const n = sh.getDataRange().getValues().slice(1).filter(function (r) {
      return r[PM.CODE] && pmName_(r[PM.TO_NAME]) === name && pmUnit_(r[PM.TO_UNIT]) === unit;
    }).length;
    return pmJson_({ ok: true, count: n, pickup: { place: POST.PICKUP_PLACE, time: POST.PICKUP_TIME } });
  }

  if (d.action === 'post_recv') {     // 收件人領卡後，輸入卡片上的編號填心情
    const codes = (Array.isArray(d.codes) ? d.codes : [d.code]).map(function (c) { return String(c || '').toUpperCase().replace(/[^A-Z0-9-]/g, ''); })
      .filter(function (c) { return /^P-[A-Z0-9]{4,8}$/.test(c); }).slice(0, 10);
    const pid = pmPid_(pmClean_(d.pid, 20));
    const mood = pmInt_(d.mood, 1, 5), rh = pmInt_(d.happy, 1, 5), rs = pmInt_(d.surp, 1, 5);
    if (!codes.length || !pid || !mood || !rh || !rs || ['yes', 'no'].indexOf(d.first) < 0) return pmJson_({ ok: false, error: 'invalid' });
    const win = pmWin_(POST.RECV_FROM, POST.RECV_UNTIL, pid);
    if (win !== 'open') return pmJson_({ ok: false, error: win, from: POST.RECV_FROM });
    if (!pmHit_('recv', 200, 60) || !pmHit_('r:' + pid, 15, 600)) return pmJson_({ ok: false, error: 'rate_limited' });
    const values = sh.getDataRange().getValues();
    const done = [], already = [], missing = [], guess = [];
    codes.forEach(function (c) {
      let found = -1;
      for (let i = 1; i < values.length; i++) if (String(values[i][PM.CODE]).toUpperCase() === c) { found = i; break; }
      if (found < 0) { missing.push(c); return; }
      if (values[found][PM.R_HAPPY] !== '' && values[found][PM.R_HAPPY] != null) { already.push(c); return; }
      const row = found + 1;
      sh.getRange(row, PM.TO_PID + 1).setValue("'" + pid);
      sh.getRange(row, PM.R_TIME + 1, 1, 5).setValues([[new Date(), mood, rh, rs, d.first === 'yes' ? '第一次' : '參加過']]);
      done.push(c);
      guess.push({ code: c, happy: Number(values[found][PM.EXP_HAPPY]) || null, surp: Number(values[found][PM.EXP_SURP]) || null });
    });
    if (!done.length) return pmJson_({ ok: false, error: missing.length ? 'no_card' : 'already', missing: missing, already: already });
    return pmJson_({ ok: true, done: done, already: already, missing: missing, guess: guess });   // 只回寄件人「猜的分數」，不回寄件人是誰
  }

  return pmJson_({ ok: false, error: 'unknown_action' });
}

/* ---------------- 選單：紙卡補編號、收件人統計、成效摘要 ---------------- */

function fillPaperCodes() {
  const sh = getPmSheet_();
  const values = sh.getDataRange().getValues();
  const used = {}; values.forEach(function (r) { used[String(r[PM.CODE])] = 1; });
  let n = 0;
  for (let i = 1; i < values.length; i++) {
    const r = values[i];
    if (!r[PM.CODE] && String(r[PM.TO_NAME]).trim()) {
      const c = pmCode_(used); used[c] = 1;
      sh.getRange(i + 1, PM.CODE + 1).setValue(c);
      if (!r[PM.TIME]) sh.getRange(i + 1, PM.TIME + 1).setValue(new Date());
      if (!r[PM.SRC]) sh.getRange(i + 1, PM.SRC + 1).setValue('紙卡');
      if (r[PM.GOT] === '' || r[PM.GOT] == null) sh.getRange(i + 1, PM.GOT + 1).insertCheckboxes();
      n++;
    }
  }
  SpreadsheetApp.getActiveSpreadsheet().toast('已幫 ' + n + ' 張紙卡補上編號（請把編號寫在紙卡上）', '小包子郵差', 6);
}

function pmTier_(n) { return n >= 3 ? '高等' : n === 2 ? '中等' : '基本'; }

function buildPostRecipients() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const rows = getPmSheet_().getDataRange().getValues().slice(1).filter(function (r) { return r[PM.CODE]; });
  const map = {};
  rows.forEach(function (r) {
    const k = pmName_(r[PM.TO_NAME]) + '|' + pmUnit_(r[PM.TO_UNIT]);
    if (!map[k]) map[k] = { name: String(r[PM.TO_NAME]).replace(/^'/, ''), unit: String(r[PM.TO_UNIT]).replace(/^'/, ''), n: 0, got: 0, codes: [] };
    map[k].n++; if (r[PM.GOT] === true) map[k].got++; map[k].codes.push(r[PM.CODE]);
  });
  const list = Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) { return a.unit < b.unit ? -1 : a.unit > b.unit ? 1 : b.n - a.n; });
  let sh = ss.getSheetByName(PM_RECIP);
  if (sh) sh.clear(); else sh = ss.insertSheet(PM_RECIP);
  const out = [['收件人單位', '收件人姓名', '收到幾張', '禮物等級', '已領幾張', '卡片編號']];
  list.forEach(function (x) { out.push([x.unit, x.name, x.n, pmTier_(x.n), x.got, x.codes.join('、')]); });
  sh.getRange(1, 1, out.length, out[0].length).setValues(out);
  sh.getRange(1, 1, 1, out[0].length).setFontWeight('bold').setBackground('#FBE9DC');
  sh.setFrozenRows(1); sh.setColumnWidth(6, 360);
  const t = { '基本': 0, '中等': 0, '高等': 0 }; list.forEach(function (x) { t[pmTier_(x.n)]++; });
  ss.toast('收件人 ' + list.length + ' 位：基本 ' + t['基本'] + '、中等 ' + t['中等'] + '、高等 ' + t['高等'], '備禮數量', 10);
}

function buildPostSummary() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  getPmSheet_();
  if (!ss.getSheetByName(PM_UNION)) {
    const u = ss.insertSheet(PM_UNION);
    u.getRange('A1').setValue('人事號（請貼上初心＋感恩兩場活動參加者的人事號，一列一個，重複沒關係）').setFontWeight('bold');
  }
  if (!ss.getSheetByName(PM_EV_SHEET)) { const e = ss.insertSheet(PM_EV_SHEET); e.appendRow(['時間', '事件', '訪客代碼', '來源', '推薦人代碼', '裝置']); e.setFrozenRows(1); }
  let sh = ss.getSheetByName(PM_SUMMARY);
  if (sh) sh.clear(); else sh = ss.insertSheet(PM_SUMMARY);
  const P = "'" + PM_SHEET + "'!", U = "'" + PM_UNION + "'!", E = "'" + PM_EV_SHEET + "'!";
  const uv = function (name) { return '=IFERROR(COUNTUNIQUE(FILTER(' + E + 'C2:C,' + E + 'B2:B="' + name + '")),0)'; };
  const rows = [
    ['📮 1 月《小包子郵差》成效摘要（人際技巧）', ''],
    ['', ''],
    ['【送卡】寄出卡片總數', '=COUNTA(' + P + 'B2:B)'],
    ['　線上', '=COUNTIF(' + P + 'M2:M,"線上")'],
    ['　紙卡', '=COUNTIF(' + P + 'M2:M,"紙卡")'],
    ['寄件人數（不重複人事號）', '=IFERROR(COUNTUNIQUE(FILTER(' + P + 'H2:H,' + P + 'H2:H<>"")),0)'],
    ['收件人數（姓名＋單位）', '=IFERROR(COUNTUNIQUE(FILTER(' + P + 'C2:C&"|"&' + P + 'D2:D,' + P + 'B2:B<>"")),0)'],
    ['', ''],
    ['【領取】已領取卡片數', '=COUNTIF(' + P + 'O2:O,TRUE)'],
    ['領取率', '=IFERROR(B9/B3,"")'],
    ['填了收禮心情的卡片數', '=COUNT(' + P + 'R2:R)'],
    ['', ''],
    ['【低估感謝】寄件人「猜對方多開心」平均（1–5）', '=IFERROR(AVERAGE(FILTER(' + P + 'J2:J,ISNUMBER(' + P + 'R2:R))),"")'],
    ['收件人「實際多開心」平均（1–5）', '=IFERROR(AVERAGE(' + P + 'R2:R),"")'],
    ['差距（實際 − 預期，正數＝寄件人低估了）', '=IFERROR(B14-B13,"")'],
    ['寄件人「猜對方多驚訝」平均（1–5）', '=IFERROR(AVERAGE(FILTER(' + P + 'K2:K,ISNUMBER(' + P + 'S2:S))),"")'],
    ['收件人「實際多驚訝」平均（1–5）', '=IFERROR(AVERAGE(' + P + 'S2:S),"")'],
    ['差距（實際 − 預期）', '=IFERROR(B17-B16,"")'],
    ['寄件人低估開心程度的卡片比例', '=IFERROR(SUMPRODUCT(ISNUMBER(' + P + 'R2:R)*(' + P + 'R2:R>' + P + 'J2:J))/B11,"")'],
    ['', ''],
    ['【拓展客群】聯集名單人數（初心＋感恩，去重複）', '=IFERROR(COUNTUNIQUE(FILTER(UPPER(' + U + 'A2:A),' + U + 'A2:A<>"")),0)'],
    ['聯集外寄件人（不在名單裡的寄件人數）', '=IFERROR(COUNTUNIQUE(FILTER(' + P + 'H2:H,' + P + 'H2:H<>"",ISNA(MATCH(UPPER(' + P + 'H2:H),UPPER(' + U + 'A2:A),0)))),0)'],
    ['聯集外收件人（領取時留下人事號、且不在名單裡）', '=IFERROR(COUNTUNIQUE(FILTER(' + P + 'N2:N,' + P + 'N2:N<>"",ISNA(MATCH(UPPER(' + P + 'N2:N),UPPER(' + U + 'A2:A),0)))),0)'],
    ['收件人回答「第一次參加」', '=COUNTIF(' + P + 'T2:T,"第一次")'],
    ['', ''],
    ['【參與流程】打開頁面（不重複訪客）', uv('打開頁面')],
    ['開始寫卡', uv('開始寫卡')],
    ['寄出卡片', uv('寄出卡片')],
    ['寄出率（寄出 ÷ 打開）', '=IFERROR(B28/B26,"")'],
    ['分享活動', uv('分享活動')],
    ['從同事分享連結點進來的人', '=IFERROR(COUNTUNIQUE(FILTER(' + E + 'C2:C,' + E + 'B2:B="打開頁面",' + E + 'D2:D="share")),0)']
  ];
  sh.getRange(1, 1, rows.length, 2).setValues(rows);
  sh.getRange('A1').setFontWeight('bold').setFontSize(14);
  [3, 9, 13, 21, 26].forEach(function (r) { sh.getRange(r, 1).setFontWeight('bold'); });
  ['B10', 'B19', 'B29'].forEach(function (a) { sh.getRange(a).setNumberFormat('0%'); });
  ['B13', 'B14', 'B15', 'B16', 'B17', 'B18'].forEach(function (a) { sh.getRange(a).setNumberFormat('0.00'); });
  sh.setColumnWidth(1, 420); sh.setColumnWidth(2, 120);
  ss.toast('已建立「' + PM_SUMMARY + '」；記得把聯集名單貼進「' + PM_UNION + '」分頁', '小包子郵差', 8);
}
