/**
 * SEL 五寶接力：12 月 → 4 月，一個月一個核心能力。
 * 每個月新增活動時，只要改這裡的 status / url / teaser，所有頁面的「接力地圖」與「下一站預告」會一起更新。
 *
 * id      : 'YYYY-MM'，也是後端分頁與人事號串連的月份代碼
 * status  : done（已結束）/ live（進行中）/ soon（預告中）
 * url     : 該月活動頁（還沒做好就留空）
 * teaser  : 上一個月結束頁面的「下一站」預告文字
 */
window.SEL_RELAY = {
  modules: [
    { id: '2026-12', month: '12 月', core: '人際技巧',   color: '#C8463D', bun: './public/xmas-bun-4.png', status: 'done',
      title: '聖誕感恩月・感恩聖誕樹', url: 'index-static.html#xmas-thanks',
      teaser: '寫下一句謝謝，掛上感恩聖誕樹。' },
    { id: '2027-01', month: '1 月',  core: '社會覺察',   color: '#6E46A8', bun: './public/xmas-bun-3.png', status: 'live',
      title: '感謝回郵・領筆', url: 'thanks-reveal.html',
      teaser: '猜猜你 12 月寫的感謝收到幾個溫暖，再幫還在等溫暖的感謝 +1。' },
    { id: '2027-02', month: '2 月',  core: '自我覺察',   color: '#D9452F', bun: './public/xmas-bun-1.png', status: 'soon',
      title: '盲點小測驗', url: '',
      teaser: '1 月你發現自己低估了感謝的力量，2 月換你用 6 題、1 分鐘，看見自己的壓力訊號與情緒盲點。不用登記，人人都能玩。' },
    { id: '2027-03', month: '3 月',  core: '自我管理',   color: '#2A86A8', bun: './public/xmas-bun-2.png', status: 'soon',
      title: '30 秒微喘息抽卡', url: '',
      teaser: '2 月找到你的壓力訊號，3 月抽一張 30 秒微喘息卡，在交班前、按電梯時就能做。' },
    { id: '2027-04', month: '4 月',  core: '負責任的決策', color: '#5E8C24', bun: './public/xmas-bun-5.png', status: 'soon',
      title: '五核心收官・全院能力地圖', url: '',
      teaser: '最後一站：一個兩難情境、一次選擇，點亮你的第五顆包子，一起拼出全院 SEL 能力地圖。' }
  ]
};
