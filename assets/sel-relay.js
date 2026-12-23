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
      title: '隱藏版神隊友圖鑑', url: 'buddy-quiz.html',
      teaser: '60 秒測出你在同事眼裡是哪一種神隊友，還能跟包子合照。' },
    { id: '2027-02', month: '2 月',  core: '自我覺察',   color: '#D9452F', bun: './public/xmas-bun-1.png', status: 'soon',
      title: '紅豆包的三個紅包', url: 'red-envelope.html',
      teaser: '拆開三個紅包，看見自己的感受、需要和長處，最後包一包給自己。' },
    { id: '2027-03', month: '3 月',  core: '自我管理',   color: '#2A86A8', bun: './public/xmas-bun-2.png', status: 'soon',
      title: '敬請期待', url: '',
      teaser: '' },
    { id: '2027-04', month: '4 月',  core: '負責任的決策', color: '#5E8C24', bun: './public/xmas-bun-5.png', status: 'soon',
      title: '敬請期待', url: '',
      teaser: '' }
  ]
};
