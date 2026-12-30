// ---- use-words.mjs ----
// What the counts are called on 使用統計: each thing counted (kit/usage.mjs usageCount, usageHas: 'area:what')
// in words. One with none here shows by its name in the code.
import { CATALOG } from '#kit/catalog.mjs';
import { TOPICS, OUTLETS } from '#kit/news-outlets.mjs';

const league = k => (k === 'none' ? '都沒有' : CATALOG[k]?.zh || String(k).toUpperCase());
const from = words => k => words[k] || k;
const service = from({ elta: '愛爾達', hami: 'Hami Video', cpbltv: 'CPBLTV', appletv: 'Apple TV', netflix: 'Netflix', videoland: '緯來體育', dazn: 'DAZN', leaguepass: 'League Pass', gamepass: 'Game Pass', youtube: 'YouTube', web: '網頁', none: '沒有勾' });
const topic = k => TOPICS.find(t => t.id === k)?.zh || from({ all: '全部', video: '影音', none: '沒有主題' })(k);
// [area, its title, what each is called, 'has': kept or followed (by devices a week), else used (by times)]
export const AREAS = [
  ['league', '看哪個聯盟的比賽', league],
  ['has:league', '追蹤哪些聯盟', league, 'has'],
  ['has:team', '追蹤哪個聯盟的球隊或選手', league, 'has'],
  ['follow', '新追蹤的球隊或選手', league],
  ['standings', '打開聯盟頁', league],
  ['team-page', '打開球隊頁', league],
  ['player-page', '打開選手頁', league],
  ['watch', '去哪裡看轉播', service],
  ['has:service', '勾選的轉播平台', service, 'has'],
  ['ride', '導航搭什麼', from({ trip: '開始導航', walk: '走路', bus: '公車', metro: '捷運', lightrail: '輕軌', tra: '台鐵', hsr: '高鐵', bike: 'YouBike', ebike: 'YouBike 電輔車', coach: '客運' })],
  ['plan', '查路線', from({ now: '現在出發', depart: '選出發時間', arrive: '選抵達時間' })],
  ['metric', '看天氣的什麼', from({ rain: '降雨機率', uv: '紫外線', air: '空氣品質', advice: '建議', day: '一天', hour: '一小時' })],
  ['topic', '看什麼主題的新聞', topic],
  ['topic-tab', '點哪個主題', topic],
  ['region', '台灣或國際', from({ tw: '台灣', world: '國際' })],
  ['from', '從哪裡點開新聞', from({ list: '列表', brief: '今天五則' })],
  ['outlet', '看哪家媒體', k => OUTLETS[k]?.zh || k],
  ['learn', '怎麼學單字', from({ study: '學習', flash: '單字卡', contest: '單字比賽' })],
  ['mode', '改成哪種練習', from({ smart: '自動', meaning: '選意思', word: '選單字', listen: '聽', spell: '拼字', sentence: '例句', letters: '補字母', cloze: '克漏字' })],
  ['style', '聽什麼曲風', from({ four: '四拍', hiphop: '嘻哈', half: '半速', broken: '碎拍', funk: '放克', reggae: '雷鬼', jazz: '爵士', rock: '搖滾', metal: '金屬', disco: '迪斯可', gospel: '福音', ballad: '抒情', ambient: '氛圍' })],
  ['game', '節奏遊戲', from({ round: '玩一局' })],
  ['entry', '怎麼記帳', from({ typed: '自己打', edit: '改一筆', photo: '拍照', say: '用說的' })],
  ['ask', '問法律', from({ new: '新的問題', more: '接著問', paper: '附文件' })],
  ['read', '看了什麼法律資料', from({ law: '法規', bill: '法案', clip: '質詢影片', judgment: '判決', notice: '公報', ruling: '大法官解釋' })],
  ['focus', '專注飛行多久', from({ 30: '30 分鐘內', 60: '30 到 60 分鐘', 120: '1 到 2 小時', long: '超過 2 小時' })],
  ['todo', '新增待辦', from({ dated: '有日期', plain: '沒有日期' })],
  ['timetable', '匯入課表', from({ photo: '拍照或圖片' })],
  ['kind', '看哪種商品', from({ stock: '股票', etf: 'ETF', fund: '基金', bond: '債券', crypto: '加密貨幣', index: '指數', future: '期貨', option: '選擇權', fx: '外幣' })],
  ['market', '在哪個市場下單', from({ TW: '台股', tw: '台股', us: '美股', twfund: '台灣基金', crypto: '加密貨幣' })],
  ['order', '下什麼單', from({ 'buy-market': '市價買', 'sell-market': '市價賣', 'buy-limit': '限價買', 'sell-limit': '限價賣', 'buy-stop': '停損買', 'sell-stop': '停損賣' })],
  ['tap', '點什麼按鈕', k => k],
  ['sheet', '打開什麼畫面', k => k]
];
// The sign-in screen's steps, in the order they come (kit/orbit.mjs signInGate, aboutGate).
export const STEP_WORDS = {
  'pass:signin-shown': '看到登入畫面', 'pass:signin-ok': '登入成功', 'pass:make-open': '點「建立新的 Pass」', 'pass:make-ok': '建立了 Pass', 'pass:recover-open': '點「忘記通行碼」',
  'pass:name-asked': '被問名字', 'pass:name-ok': '填了名字', 'pass:mail-asked': '被問信箱', 'pass:mail-ok': '加了信箱'
};
// The apps' tabs, by their names in the code.
export const TAB_WORDS = {
  home: '首頁', today: '今天', now: '現在', week: '這週', month: '月曆', follow: '追蹤', matches: '賽事', live: '直播', map: '地圖', go: '路線', times: '時刻', places: '地點', top: '頭條', tw: '台灣', world: '國際', side: '各方',
  add: '記一筆', todo: '待辦', tools: '工具', ask: '問法律', laws: '法規', market: '市場', account: '帳戶', orders: '委託', library: '曲庫', jam: '即興', game: '遊戲', words: '單字', progress: '進度', stats: '統計'
};
