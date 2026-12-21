/**
 * 奇美醫院 SEL 學習小棧｜1 月《奇美隱藏版神隊友圖鑑》（核心能力：社會覺察）
 *
 * 跟 Code.gs 放在「同一個」Apps Script 專案（新增指令碼檔案 Quiz，貼上本檔全部內容）。
 * 共用同一份試算表、同一個 /exec 網址。
 *
 * 玩法：3 題情境快選 → 2 題成效 → 得到神隊友角色卡（不用填資料）
 *      → 想領小禮物再輸入人事號＋姓名：每人一份、先到先得（12 月留言者標記為老朋友，其他人為新面孔，只做統計）。
 *
 * 會自動建立：「一月神隊友測驗」（每次測驗一列、領取紀錄）、「一月成效摘要」（選單一鍵建立，全是公式）
 */

const JAN = {
  OPEN_AT:  '2027-01-04T08:00:00+08:00',  // 開放時間（之前只能玩測驗，不能領取）
  CLOSE_AT: '2027-01-31T23:59:59+08:00',  // 領取截止
  TEST_PIDS: [],                           // 開放前可先測試領取的人事號，例如 ['A12345']
  PICKUP_PLACE: '（請填：領取窗口，例如 第一醫療大樓 B1 ○○櫃台）',
  PICKUP_TIME:  '（請填：領取時間，例如 1/31 前週一至週五 09:00–16:30）',
  STAFF_MAIL_DOMAIN: '@chimei.org.tw',   // 沒填 Email 時寄到院內信箱：人事號＋這個網域
  GIFT_TOTAL: 400,     // 1 月小禮物總份數：每人一份、先到先得，送完登記候補（12 月的小禮物另行發放）
  VERIFY_LIMIT: 8      // 同一個人事號 10 分鐘內最多嘗試幾次
};

const QUIZ_SHEET = '一月神隊友測驗';
const QUIZ_HEADERS = ['時間', '測驗ID', '角色', 'Q1 混亂時', 'Q2 同事撐不住', 'Q3 下班那刻', '第一次來小棧？', '看見價值(1-5)',
  '人事號', '姓名', '身分', '登記狀態', '領取時間', '已領取', '領取備註', '訪客代碼', '來源', '推薦人代碼', '通知 Email'];
const QZ = { TIME: 0, QID: 1, TYPE: 2, A1: 3, A2: 4, A3: 5, FIRST: 6, SEE: 7, PID: 8, NAME: 9, ROLE: 10, SERIAL: 11, STIME: 12, GOT: 13, NOTE: 14, VID: 15, FROM: 16, REF: 17, EMAIL: 18 };
const JAN_SUMMARY = '一月成效摘要';
const EV_SHEET = '一月互動紀錄';   // 匿名：只有隨機訪客代碼，沒有姓名／人事號
const EV_HEADERS = ['時間', '事件', '訪客代碼', '來源', '推薦人代碼', '角色', '裝置'];
const EV_OK = ['open', 'start', 'done', 'share', 'save', 'cam_open', 'cam_ok', 'photo', 'photo_share', 'photo_save'];
const EV_NAME = { open: '打開頁面', start: '開始測驗', done: '完成測驗', share: '分享圖鑑卡', save: '存圖鑑卡', cam_open: '按開鏡頭',
  cam_ok: '鏡頭成功開啟', photo: '拍下合照', photo_share: '分享合照', photo_save: '存合照' };

// 四種神隊友（前端 buddy-quiz.html 用同樣的 key）
const BUDDY = { cover: '0.5 秒極速補位包', defuse: '高壓靜音拆彈包', warm: '情緒防波堤暖心包', ice: '氣氛急救破冰包' };
// 每題 A～D 分別對應哪一種
const ANSWER_MAP = [
  ['defuse', 'cover', 'warm', 'ice'],   // Q1 交班或業務最混亂時
  ['warm', 'cover', 'ice', 'defuse'],   // Q2 同事說快撐不住
  ['defuse', 'warm', 'ice', 'cover']    // Q3 下班走出大門
];
const ANSWER_TEXT = [
  ['靜音加速，一件一件拆', '雷達掃描，哪裡缺人補哪裡', '先穩住大家，輕聲安撫', '嘴角上揚，一句話讓大家笑'],
  ['遞水遞點心，先聽他說', '把他最急的那件接過來', '講一句幹話讓他笑出來', '陪他理出先後順序'],
  ['今天也平安度過了', '謝謝今天幫過我的人', '明天再說，現在我要放空', '還好剛剛那個缺有補起來']
];

/* ---------------- 管理者選單 ---------------- */

// 管理者選單統一寫在 Code.gs 的 onOpen（「🥟 SEL 小棧」）。

// 選單「神隊友圖鑑：產生寄信名單」：把登記好的同仁整理成一頁，信箱已用分號串好，可以直接貼到 Outlook
const MAIL_SHEET = '一月寄信名單';
function buildJanMailList() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const rows = getQuizSheet_().getDataRange().getValues().slice(1);
  const ok = [], wait = [];
  rows.forEach(function (r) {
    const st = String(r[QZ.SERIAL] || ''), mail = String(r[QZ.EMAIL] || '').trim();
    if (!st || !mail) return;
    (st.indexOf('候補') > -1 ? wait : ok).push([String(r[QZ.NAME]), String(r[QZ.PID]).replace(/^'/, ''), mail, r[QZ.GOT] === true ? '已領' : '']);
  });
  let sh = ss.getSheetByName(MAIL_SHEET);
  if (sh) sh.clear(); else sh = ss.insertSheet(MAIL_SHEET);
  const join = function (list) { return list.map(function (x) { return x[2]; }).join('; '); };
  const out = [
    ['① 寄「可以領取」通知：複製下面這一格，貼到 Outlook 的「密件副本（BCC）」', '', '', ''],
    [join(ok) || '（目前還沒有人登記）', '', '', ''],
    ['② 候補名單（小禮物有剩再寄）：複製下面這一格', '', '', ''],
    [join(wait) || '（目前沒有候補）', '', '', ''],
    ['', '', '', ''],
    ['姓名', '人事號', '寄送信箱', '已領取']
  ].concat(ok).concat(wait.map(function (x) { return [x[0] + '（候補）', x[1], x[2], x[3]]; }));
  sh.getRange(1, 1, out.length, 4).setValues(out);
  sh.getRange('A1').setFontWeight('bold'); sh.getRange('A3').setFontWeight('bold'); sh.getRange(6, 1, 1, 4).setFontWeight('bold').setBackground('#EDE3F7');
  sh.getRange('A2').setWrap(true).setBackground('#FFF8E1'); sh.getRange('A4').setWrap(true).setBackground('#FFF8E1');
  sh.setColumnWidth(1, 560); sh.setColumnWidth(2, 120); sh.setColumnWidth(3, 260);
  ss.setActiveSheet(sh);
  ss.toast('可以領取 ' + ok.length + ' 人、候補 ' + wait.length + ' 人', '寄信名單已更新', 6);
}

function getQuizSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(QUIZ_SHEET);
  if (!sh) {
    sh = ss.insertSheet(QUIZ_SHEET);
    sh.appendRow(QUIZ_HEADERS);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, QUIZ_HEADERS.length).setFontWeight('bold').setBackground('#EDE3F7');
    sh.getRange('B:B').setFontColor('#999999');
    sh.getRange('L1').setNote('不發序號。領取時：Ctrl+F 搜尋人事號 → 核對員工證的「姓名＋人事號」→ 登記狀態是「已登記」才發 → 勾選「已領取」。「候補」等月底有剩再通知。');
  }
  return sh;
}

function buildJanSummary() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(JAN_SUMMARY);
  if (sh) sh.clear(); else sh = ss.insertSheet(JAN_SUMMARY);
  const Q = "'" + QUIZ_SHEET + "'!";
  getEvSheet_();
  const E_ = "'" + EV_SHEET + "'!";
  const uv_ = function (name) { return '=IFERROR(COUNTUNIQUE(FILTER(' + E_ + 'C2:C,' + E_ + 'B2:B="' + name + '")),0)'; };
  const rows = [
    ['📊 1 月《奇美隱藏版神隊友圖鑑》成效摘要（社會覺察）', ''],
    ['', ''],
    ['完成測驗人次', '=COUNTA(' + Q + 'B:B)-1'],
    ['【破圈】第一次來小棧', '=COUNTIF(' + Q + 'G:G,"第一次來")'],
    ['以前來過', '=COUNTIF(' + Q + 'G:G,"以前來過")'],
    ['新客群拓展率（第一次來 ÷ 全部）', '=IFERROR(B4/(B4+B5),"")'],
    ['', ''],
    ['【社會覺察】看見價值 平均（1–5）', '=IFERROR(AVERAGE(' + Q + 'H:H),"")'],
    ['看見價值 ≥ 4 分比例', '=IFERROR(COUNTIF(' + Q + 'H:H,">=4")/COUNT(' + Q + 'H:H),"")'],
    ['', ''],
    ['【領取】老朋友（12 月留言者）', '=COUNTIFS(' + Q + 'K:K,"老朋友",' + Q + 'L:L,"已登記")'],
    ['新面孔', '=COUNTIFS(' + Q + 'K:K,"新面孔",' + Q + 'L:L,"已登記")'],
    ['候補（小禮物已發完）', '=COUNTIF(' + Q + 'L:L,"*候補*")'],
    ['已實際領取', '=COUNTIF(' + Q + 'N:N,TRUE)'],
    ['', ''],
    ['【角色分布】' + BUDDY.cover, '=COUNTIF(' + Q + 'C:C,"' + BUDDY.cover + '")'],
    [BUDDY.defuse, '=COUNTIF(' + Q + 'C:C,"' + BUDDY.defuse + '")'],
    [BUDDY.warm, '=COUNTIF(' + Q + 'C:C,"' + BUDDY.warm + '")'],
    [BUDDY.ice, '=COUNTIF(' + Q + 'C:C,"' + BUDDY.ice + '")'],
    ['', ''],
    ['【參與流程】（人數＝不重複訪客，匿名）', ''],
    ['打開頁面', uv_('打開頁面')],
    ['開始測驗', uv_('開始測驗')],
    ['完成測驗', uv_('完成測驗')],
    ['完成率（完成 ÷ 打開）', '=IFERROR(B24/B22,"")'],
    ['分享圖鑑卡或合照', '=IFERROR(COUNTUNIQUE(FILTER(' + E_ + 'C2:C,(' + E_ + 'B2:B="分享圖鑑卡")+(' + E_ + 'B2:B="分享合照"))),0)'],
    ['分享率（分享 ÷ 完成）', '=IFERROR(B26/B24,"")'],
    ['按開鏡頭', uv_('按開鏡頭')],
    ['拍下合照', uv_('拍下合照')],
    ['', ''],
    ['【擴散】從同事分享連結點進來的人', '=IFERROR(COUNTUNIQUE(FILTER(' + E_ + 'C2:C,' + E_ + 'B2:B="打開頁面",' + E_ + 'D2:D="share")),0)'],
    ['　其中完成測驗', '=IFERROR(COUNTUNIQUE(FILTER(' + E_ + 'C2:C,' + E_ + 'B2:B="完成測驗",' + E_ + 'D2:D="share")),0)'],
    ['擴散係數（分享帶來的人 ÷ 有分享的人）', '=IFERROR(B31/B26,"")'],
    ['從首頁徽章／跑馬燈進來', '=IFERROR(COUNTUNIQUE(FILTER(' + E_ + 'C2:C,' + E_ + 'B2:B="打開頁面",' + E_ + 'D2:D="home")),0)'],
    ['從其他管道進來（公告連結、直接打開等）', '=B22-B31-B34'],
    ['手機打開比例', '=IFERROR(COUNTUNIQUE(FILTER(' + E_ + 'C2:C,' + E_ + 'B2:B="打開頁面",' + E_ + 'G2:G="手機"))/B22,"")']
  ];
  sh.getRange(1, 1, rows.length, 2).setValues(rows);
  sh.getRange('A1').setFontWeight('bold').setFontSize(14);
  [4, 8, 11, 16, 21, 31].forEach(function (r) { sh.getRange(r, 1).setFontWeight('bold'); });
  ['B6', 'B9', 'B25', 'B27', 'B36'].forEach(function (a) { sh.getRange(a).setNumberFormat('0%'); });
  sh.getRange('B8').setNumberFormat('0.00'); sh.getRange('B33').setNumberFormat('0.00');
  sh.setColumnWidth(1, 360); sh.setColumnWidth(2, 120);
  ss.toast('已建立「' + JAN_SUMMARY + '」', 'SEL 一月神隊友', 5);
}

/* ---------------- 匿名互動計次（POST action:'ev'） ----------------
   不進全域鎖（流量大），每個訪客 10 分鐘最多 40 筆，避免灌票。 */

function tag_(v, n) { return String(v == null ? '' : v).toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, n); }

function getEvSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(EV_SHEET);
  if (!sh) {
    sh = ss.insertSheet(EV_SHEET);
    sh.appendRow(EV_HEADERS);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, EV_HEADERS.length).setFontWeight('bold').setBackground('#E3F1F6');
  }
  return sh;
}

function janEvent_(d) {
  const ev = String(d.ev || '');
  const vid = tag_(d.vid, 12);
  if (EV_OK.indexOf(ev) < 0 || vid.length < 4) return json_({ ok: false, error: 'invalid' });
  if (!hit_('ev:' + vid, 40, 600) || !hit_('evrate', 1500, 60)) return json_({ ok: false, error: 'rate_limited' });
  const type = BUDDY[d.type] ? BUDDY[d.type] : '';
  getEvSheet_().appendRow([new Date(), EV_NAME[ev], vid, tag_(d.from, 20), tag_(d.ref, 12), type, d.m === 'm' ? '手機' : '電腦']);
  return json_({ ok: true });
}

/* ---------------- 小工具 ---------------- */

function normPid_(v) { return String(v == null ? '' : v).replace(/^'/, '').replace(/\s+/g, '').toUpperCase(); }
function normName_(v) { return String(v == null ? '' : v).replace(/^'/, '').replace(/[\s　・.·]/g, ''); }
function janWindow_(pid) {
  const now = Date.now();
  if (pid && JAN.TEST_PIDS.map(normPid_).indexOf(pid) > -1) return 'open';
  if (now < new Date(JAN.OPEN_AT).getTime()) return 'not_yet';
  if (now > new Date(JAN.CLOSE_AT).getTime()) return 'closed';
  return 'open';
}
function hit_(key, limit, sec) {
  const cache = CacheService.getScriptCache();
  const n = Number(cache.get(key) || 0);
  if (n >= limit) return false;
  cache.put(key, String(n + 1), sec);
  return true;
}
function buddyOf_(ans) {
  const score = {}, order = [];
  ans.forEach(function (a, i) { const t = ANSWER_MAP[i][a]; score[t] = (score[t] || 0) + 1; order.push(t); });
  const max = Math.max.apply(null, Object.keys(score).map(function (k) { return score[k]; }));
  // 同分時：先看 Q2（對同事的反應最能代表「同事眼中的你」），再看 Q1
  if (score[order[1]] === max) return order[1];
  if (score[order[0]] === max) return order[0];
  return order[2];
}

/** 12 月留言者：人事號 → { names, warmth } */
function decWriters_() {
  const out = {};
  getSheet_().getDataRange().getValues().slice(1).forEach(function (r) {
    const p = normPid_(r[COL.S_ID]);
    if (!p || !r[COL.ID]) return;
    const o = out[p] || (out[p] = { names: {}, warmth: 0 });
    o.names[normName_(r[COL.S_NAME])] = 1;
    if (isShown_(r[COL.SHOW])) o.warmth += Math.max(0, Number(r[COL.LIKES]) || 0);
  });
  return out;
}

function penCounts_(rows) {
  let given = 0;
  rows.forEach(function (r) { const t = String(r[QZ.SERIAL] || ''); if (t && t.indexOf('候補') < 0) given++; });
  return { given: given, left: Math.max(0, JAN.GIFT_TOTAL - given) };
}

/* ---------------- GET ?action=penstats：首頁顯示「小禮物還剩幾份」 ---------------- */

function penStats_() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('penstats');
  if (hit) return ContentService.createTextOutput(hit).setMimeType(ContentService.MimeType.JSON);
  const rows = getQuizSheet_().getDataRange().getValues().slice(1);
  const c = penCounts_(rows);
  const out = JSON.stringify({ ok: true, status: janWindow_(''), openAt: JAN.OPEN_AT, players: rows.length, left: c.left, total: JAN.GIFT_TOTAL });
  cache.put('penstats', out, 30);
  return ContentService.createTextOutput(out).setMimeType(ContentService.MimeType.JSON);
}

/* ---------------- POST quiz / pen ---------------- */

function janPost_(d) {
  if (d.action === 'quiz') {
    if (!hit_('quizrate', 300, 60)) return json_({ ok: false, error: 'busy' });
    const a = Array.isArray(d.a) ? d.a.map(Number) : [];
    const see = Number(d.see);
    if (a.length !== 3 || a.some(function (x) { return !(x >= 0 && x <= 3); }) || ['yes', 'no'].indexOf(d.first) < 0 || !(see >= 1 && see <= 5)) {
      return json_({ ok: false, error: 'invalid' });
    }
    const type = buddyOf_(a);
    const qid = Utilities.getUuid().replace(/-/g, '').slice(0, 12);
    const sh = getQuizSheet_();
    sh.appendRow([new Date(), qid, BUDDY[type], ANSWER_TEXT[0][a[0]], ANSWER_TEXT[1][a[1]], ANSWER_TEXT[2][a[2]],
      d.first === 'yes' ? '第一次來' : '以前來過', Math.round(see), '', '', '', '', '', false, '',
      tag_(d.vid, 12), tag_(d.from, 20), tag_(d.ref, 12)]);
    sh.getRange(sh.getLastRow(), QZ.GOT + 1).insertCheckboxes();
    return json_({ ok: true, qid: qid, type: type });
  }

  if (d.action === 'pen') {
    const pid = normPid_(clean_(d.pid, 20)), name = normName_(clean_(d.name, 30)), qid = String(d.qid || '').replace(/[^0-9a-f]/g, '');
    let email = clean_(d.email, 100).replace(/\s+/g, '');   // 選填：私人信箱；沒填就寄院內信箱（人事號@chimei.org.tw）
    if (!pid || !name || !qid || (email && !/^[^@]+@[^@]+\.[^@]+$/.test(email))) return json_({ ok: false, error: 'invalid' });
    if (!email) email = pid.toLowerCase() + JAN.STAFF_MAIL_DOMAIN;
    const win = janWindow_(pid);
    if (win !== 'open') return json_({ ok: false, error: win, openAt: JAN.OPEN_AT });
    if (!hit_('penrate', 300, 60) || !hit_('p:' + pid, JAN.VERIFY_LIMIT, 600)) return json_({ ok: false, error: 'rate_limited' });

    const sh = getQuizSheet_();
    const rows = sh.getDataRange().getValues().slice(1);
    const dec = decWriters_();
    const me = dec[pid];
    if (me && !me.names[name]) return json_({ ok: false, error: 'name_mismatch' });
    const role = me ? '老朋友' : '新面孔';
    const reply = function (status) {   // 不發序號：只回「已登記」或「候補」
      return json_({ ok: true, role: role, waitlist: String(status).indexOf('候補') > -1,
        warmth: me ? me.warmth : null, pickup: { place: JAN.PICKUP_PLACE, time: JAN.PICKUP_TIME } });
    };

    // 已經登記過：回傳原本的登記狀態（一人一份）
    for (let i = 0; i < rows.length; i++) {
      if (normPid_(rows[i][QZ.PID]) === pid && rows[i][QZ.SERIAL]) return reply(String(rows[i][QZ.SERIAL]));
    }
    let at = -1;
    for (let i = 0; i < rows.length; i++) if (String(rows[i][QZ.QID]) === qid) { at = i; break; }
    if (at < 0) return json_({ ok: false, error: 'no_quiz' });
    if (rows[at][QZ.PID]) return json_({ ok: false, error: 'quiz_used' });

    const c = penCounts_(rows);
    const status = c.left > 0 ? '已登記' : '候補';
    sh.getRange(at + 2, QZ.PID + 1, 1, 5).setValues([[pid, name, role, status, new Date()]]);
    sh.getRange(at + 2, QZ.EMAIL + 1).setValue(email);
    CacheService.getScriptCache().remove('penstats');
    return reply(status);
  }
  return json_({ ok: false, error: 'unknown_action' });
}
