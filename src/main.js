import './style.css';
import './font.css';
import STARFIELD_IMG from './assets/starfield.png?inline';
import { createTauriApi } from './tauri-bridge.js';

/* ================= API ================= */
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const uid = () => 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const DEFAULTS = () => ({
  version: 2,
  settings: {
    satIcons: { notes: 'U10', timer: 'U4', stopwatch: 'U1', pomodoro: 'U8' },
    fontScale: 'medium', reduceMotion: false, shootingStars: true, soundOn: true,
    tray: true, autostart: false, alwaysOnTop: true, lang: 'ko',
    hotkeys: { quickMemo: 'Control+Shift+Space', toggle: 'Control+Space' },
    pomodoro: { focus: 25, break: 5 }
  },
  folders: [], notes: [], todos: [], ddays: [], trash: [],
  alarms: [{ id: 'alarm1', time: '09:00', label: '기상', enabled: false }],
  pomodoroLog: {}, mainBounds: { width: 340, height: 460 }
});
function browserFallback() {
  const key = 'orbit-life-v2-preview';
  const read = () => { try { return JSON.parse(localStorage.getItem(key)) || DEFAULTS(); } catch { return DEFAULTS(); } };
  const write = v => localStorage.setItem(key, JSON.stringify(v));
  return {
    editorId: new URLSearchParams(location.search).get('editor'),
    load: async () => read(),
    save: async v => { write(v); return true; },
    openEditor: async id => { location.search = '?editor=' + encodeURIComponent(id); },
    closeEditor: () => { location.search = ''; },
    closeMain: () => {}, hideMain: () => {}, minimizeSelf: () => {}, quit: () => {},
    notify: (t, b) => { try { new Notification(t, { body: b }); } catch {} },
    openQuickMemo: () => {},
    pickImage: async () => null,
    exportSave: async (name, content) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([content], { type: 'text/plain' }));
      a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      return name;
    },
    log: m => console.error(m),
    onData: () => {}
  };
}
const api = window.orbit || createTauriApi() || browserFallback();
let data = null;
let saveTimer = null;
function save(immediate) {
  if (!data) return;
  clearTimeout(saveTimer);
  const run = () => { api.save(JSON.parse(JSON.stringify(data))).catch(e => { try { api.log(String(e)); } catch {} }); };
  if (immediate) run(); else saveTimer = setTimeout(run, 250);
}
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

/* ================= i18n (한국어 원문 → English) ================= */
let LANG = 'ko';
const isEn = () => LANG === 'en';
const MONTHS_EN = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const EN = {
  '트레이로 숨기기':'Hide to tray','최대화':'Maximize','닫기(트레이)':'Close (to tray)','미니 달력':'Mini calendar','달':'Moon',
  '▦ 눌러서 달력':'▦ Tap for calendar','설정':'Settings',
  '타이머':'Timer','카운트다운':'Countdown','직접 설정':'Custom','분':'min','초':'sec','시작':'Start','일시 정지':'Pause','초기화':'Reset',
  '끝나면 소리 + 알림으로 알려줍니다':"Plays a sound + notification when it's done",
  '1분':'1m','3분':'3m','5분':'5m','10분':'10m','30분':'30m','1시간':'1h',
  '스톱워치':'Stopwatch','랩':'Lap','뽀모도로':'Pomodoro','휴식 중':'On break','집중':'Focus','휴식':'Break',
  '메모 보관함':'Notes','검색...':'Search...','메모':'Notes','할 일':'To-dos','＋ 새 메모':'＋ New note','＋ 할 일 추가':'＋ Add to-do',
  '전체 메모':'All notes','이름 수정':'Rename','＋ 새 폴더':'＋ New folder','메모가 없어요':'No notes yet','고정':'Pin','고정됨':'Pinned','제목 없음':'Untitled',
  'D-DAY 목록 (가까운 순)':'D-DAYS (soonest first)','＋ D-day 추가':'＋ Add D-day','변경':'Edit','수정':'Edit','저장':'Save','삭제':'Delete','알람':'Alarm',
  '닫으면 트레이로 숨기기':'Hide to tray when closed','앱 보이기/숨기기 단축키':'Show / hide app shortcut','빠른 메모 단축키':'Quick memo shortcut',
  '윈도우 시작 시 자동 실행':'Launch at Windows startup','별똥별 표시':'Show shooting stars','궤도 움직임':'Orbit motion','글자 크기':'Font size',
  '작게':'Small','중간':'Medium','크게':'Large','아주 크게':'Extra large','D-day 목록':'D-days','관리':'Manage',
  '위성 아이콘 커스텀 (행을 눌러 변경)':'Satellite icons (tap a row to change)','휴지통':'Trash','열기':'Open',
  '알림 소리 (타이머·뽀모도로 종료)':'Sound (timer / pomodoro end)','데이터':'Data','백업 만들기':'Back up','메모 내보내기 (.md)':'Export notes (.md)',
  'Orbit Life v2 시안 · 데이터는 이 기기에만 저장됩니다':'Orbit Life · Your data stays on this device',
  '항상 위에 표시':'Always on top','앱':'App','종료하기':'Quit','추가':'Add','폴더':'Folder','디데이':'D-day',
  '지운 메모·할 일·디데이가 여기 모여요. 복원하거나 영구 삭제할 수 있어요.':'Deleted notes, to-dos and D-days collect here. Restore them or delete them for good.',
  '휴지통 비우기':'Empty trash','휴지통이 비어 있어요':'Trash is empty','복원':'Restore','영구 삭제':'Delete forever',
  '메모 편집':'Edit note','굵게':'Bold','기울임':'Italic','밑줄':'Underline','취소선':'Strikethrough','왼쪽 정렬':'Align left','가운데 정렬':'Align center','오른쪽 정렬':'Align right',
  '글머리 목록':'Bullet list','번호 목록':'Numbered list','인용':'Quote','구분선':'Divider','형광펜 (포인트 색)':'Highlighter (accent color)','글자색 (포인트 색)':'Text color (accent color)',
  '이미지 삽입':'Insert image','내보내기 (.txt)':'Export (.txt)','흰색(기본)':'White (default)','색 지우기':'Clear color',
  '저장됨 · 자동 저장 중':'Saved · Autosave on','메모를 찾을 수 없어요.':'Note not found.',
  '창 크기는 고정이에요':'Window size is fixed','타이머가 끝났어요':"Time's up!",'집중 끝! 휴식 시간이에요':'Focus done! Break time','휴식 끝! 다시 집중해요':'Break over! Back to focus',
  '알람 시간이에요':"It's alarm time",'새 폴더를 만들었어요':'Folder created','폴더를 휴지통으로 옮겼어요':'Folder moved to trash',
  '목록 맨 위에 고정했어요':'Pinned to the top','고정을 해제했어요':'Unpinned','휴지통으로 옮겼어요':'Moved to trash','할 일을 추가했어요':'To-do added',
  '디데이를 추가했어요':'D-day added','디데이를 수정했어요':'D-day updated','알람을 켰어요':'Alarm on','알람을 껐어요':'Alarm off',
  '단축키를 바꿨어요':'Shortcut updated','백업 파일을 저장했어요':'Backup saved','메모를 .md로 내보냈어요':'Notes exported as .md',
  '복원했어요':'Restored','영구 삭제했어요':'Deleted for good','휴지통을 비웠어요':'Trash emptied',
  '별똥별을 켜서 "궤도 움직임"을 함께 켰어요':'Shooting stars on — "Orbit motion" turned on too',
  '오늘':'Today','일':'Sun','월':'Mon','화':'Tue','수':'Wed','목':'Thu','금':'Fri','토':'Sat'
};
const EN_PATTERNS = [
  [/^(\d+)개 등록됨$/, '$1 saved'],
  [/^(\d+)개$/, '$1'],
  [/^랩 (\d+)$/, 'Lap $1'],
  [/^알람 ·$/, 'Alarm ·'],
  [/^위성 아이콘을 (.+)로 바꿨어요$/, 'Satellite icon set to $1'],
  [/^내보냈어요: (.+)$/, 'Exported: $1']
];
function TX(str) {
  if (!isEn() || typeof str !== 'string') return str;
  const t = str.trim(); if (!t) return str;
  if (EN[t]) return str.replace(t, EN[t]);
  for (const [re, rp] of EN_PATTERNS) if (re.test(t)) return str.replace(t, t.replace(re, rp));
  return str;
}
function i18nSkipEl(el) { return !el || !!el.closest('#ebody, .nt, .np, #todoList, .trow .grow'); }
function translateSubtree(root) {
  if (!isEn() || !root) return;
  try {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const n of nodes) {
      const par = n.parentElement; if (!par || i18nSkipEl(par)) continue;
      if (par.classList && par.classList.contains('fname') && n.nodeValue.trim() !== '전체 메모') continue;
      const nv = TX(n.nodeValue); if (nv !== n.nodeValue) n.nodeValue = nv;
    }
    const els = [root, ...(root.querySelectorAll ? root.querySelectorAll('[title],[placeholder],[alt]') : [])];
    for (const el of els) { if (!el.getAttribute) continue; for (const a of ['title', 'placeholder', 'alt']) { const v = el.getAttribute(a); if (v) { const nv = TX(v); if (nv !== v) el.setAttribute(a, nv); } } }
  } catch {}
}
function translateTextNode(n) {
  const par = n.parentElement; if (!par || i18nSkipEl(par)) return;
  if (par.classList && par.classList.contains('fname') && n.nodeValue.trim() !== '전체 메모') return;
  const nv = TX(n.nodeValue); if (nv !== n.nodeValue) n.nodeValue = nv;
}
function startI18nObserver() {
  if (window.__i18nObs) return;
  const ob = new MutationObserver(muts => {
    if (!isEn()) return;
    for (const m of muts) {
      if (m.type === 'characterData') translateTextNode(m.target);
      else m.addedNodes.forEach(n => { if (n.nodeType === 1) translateSubtree(n); else if (n.nodeType === 3) translateTextNode(n); });
    }
  });
  ob.observe(document.body, { childList: true, subtree: true, characterData: true });
  window.__i18nObs = ob;
}

function dateKey(d = new Date()) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function fmtDate(ts) {
  if (!ts) return '';
  const d = new Date(ts), now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return (isEn() ? 'Today ' : '오늘 ') + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  return (d.getMonth() + 1) + '/' + d.getDate();
}
/* ================= HTML ================= */
const HTML = "<section class=\"screen active\" id=\"scr-orbit\">\n  <div class=\"starbg\"></div>\n  <div class=\"orbitstage\"><svg class=\"rings\" id=\"backRings\" width=\"340\" height=\"340\" style=\"z-index:1\"></svg>\n  <div class=\"planet\"><img src=\"assets/center-image.png\" alt=\"달\"></div>\n  <svg class=\"rings\" id=\"frontRings\" width=\"340\" height=\"340\" style=\"z-index:4\"></svg></div>\n  \n  <div class=\"titlebar\"><span class=\"tbicon\"><!-- @license lucide-static v1.60.0 - ISC -->\n<svg\n  class=\"lucide lucide-orbit\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M20.341 6.484A10 10 0 0 1 10.266 21.85\" />\n  <path d=\"M3.659 17.516A10 10 0 0 1 13.74 2.152\" />\n  <circle cx=\"12\" cy=\"12\" r=\"3\" />\n  <circle cx=\"19\" cy=\"5\" r=\"2\" />\n  <circle cx=\"5\" cy=\"19\" r=\"2\" />\n</svg></span><span class=\"tbtitle\">Orbit Life</span><span class=\"tbsp\"></span><button title=\"트레이로 숨기기\">―</button><button title=\"최대화\">▣</button><button title=\"닫기(트레이)\">×</button></div>\n  <div class=\"satlabel\" id=\"satLabel\">&nbsp;</div>\n  <button class=\"clockbox\" data-goto=\"scr-cal\" title=\"미니 달력\">\n    <div class=\"t\" id=\"clockTime\">23:27</div>\n    <div class=\"d\" id=\"clockDate\">10/20 (화) · D-3 친구 생일*</div><div class=\"d\" style=\"color:#777\">▦ 눌러서 달력</div>\n  </button>\n  <div class=\"pomdots\" id=\"pomDots\" style=\"display:none\">오늘 집중 <b>●●●</b>○○</div>\n  <button class=\"gearbtn\" data-goto=\"scr-settings\" title=\"설정\"><img src=\"assets/gear.png\" alt=\"설정\"></button>\n</section><section class=\"screen\" id=\"scr-timer\"><div class=\"panel\">\n  <div class=\"phead\"><span class=\"tbicon\"><!-- @license lucide-static v1.60.0 - ISC -->\n<svg\n  class=\"lucide lucide-orbit\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M20.341 6.484A10 10 0 0 1 10.266 21.85\" />\n  <path d=\"M3.659 17.516A10 10 0 0 1 13.74 2.152\" />\n  <circle cx=\"12\" cy=\"12\" r=\"3\" />\n  <circle cx=\"19\" cy=\"5\" r=\"2\" />\n  <circle cx=\"5\" cy=\"19\" r=\"2\" />\n</svg></span><button class=\"back\" data-goto=\"scr-orbit\">◀</button><span class=\"ttl\">타이머</span><span class=\"winbtns\"><button>―</button><button>×</button></span></div>\n  <div class=\"pbody\"><div class=\"phase\">카운트다운</div><div class=\"bigtime\">10:00</div>\n    <div class=\"chips\"><button>1분</button><button>3분</button><button>5분</button><button class=\"on\">10분</button><button>30분</button><button>1시간</button></div>\n    <div class=\"cfg\"><label>직접 설정 <input value=\"10\"> 분 <input value=\"00\"> 초</label></div>\n    <div class=\"actions\"><button>시작</button><button class=\"q\">초기화</button></div>\n    <div class=\"phase\" style=\"margin-top:16px\">끝나면 소리 + 알림으로 알려줍니다</div></div>\n</div></section><section class=\"screen\" id=\"scr-stopwatch\"><div class=\"panel\">\n  <div class=\"phead\"><span class=\"tbicon\"><!-- @license lucide-static v1.60.0 - ISC -->\n<svg\n  class=\"lucide lucide-orbit\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M20.341 6.484A10 10 0 0 1 10.266 21.85\" />\n  <path d=\"M3.659 17.516A10 10 0 0 1 13.74 2.152\" />\n  <circle cx=\"12\" cy=\"12\" r=\"3\" />\n  <circle cx=\"19\" cy=\"5\" r=\"2\" />\n  <circle cx=\"5\" cy=\"19\" r=\"2\" />\n</svg></span><button class=\"back\" data-goto=\"scr-orbit\">◀</button><span class=\"ttl\">스톱워치</span><span class=\"winbtns\"><button>―</button><button>×</button></span></div>\n  <div class=\"pbody\"><div class=\"bigtime\">00:00.0</div>\n    <div class=\"actions\"><button>시작</button><button class=\"q\">랩</button><button class=\"q\">초기화</button></div>\n    <div class=\"laps\"></div></div>\n</div></section><section class=\"screen\" id=\"scr-pomodoro\"><div class=\"panel\">\n  <div class=\"phead\"><span class=\"tbicon\"><!-- @license lucide-static v1.60.0 - ISC -->\n<svg\n  class=\"lucide lucide-orbit\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M20.341 6.484A10 10 0 0 1 10.266 21.85\" />\n  <path d=\"M3.659 17.516A10 10 0 0 1 13.74 2.152\" />\n  <circle cx=\"12\" cy=\"12\" r=\"3\" />\n  <circle cx=\"19\" cy=\"5\" r=\"2\" />\n  <circle cx=\"5\" cy=\"19\" r=\"2\" />\n</svg></span><button class=\"back\" data-goto=\"scr-orbit\">◀</button><span class=\"ttl\">뽀모도로</span><span class=\"winbtns\"><button>―</button><button>×</button></span></div>\n  <div class=\"pbody\"><div class=\"phase\">집중 중 · 오늘 3세션째</div><div class=\"bigtime\">18:24</div>\n    <div class=\"bar\"><i></i></div><div class=\"phase\">오늘 집중 ●●●○○</div>\n    <div class=\"actions\"><button>일시 정지</button><button class=\"q\">초기화</button></div>\n    <div class=\"cfg\"><label>집중 <input value=\"25\">분</label><label>휴식 <input value=\"5\">분</label></div></div>\n</div></section><section class=\"screen\" id=\"scr-notes\"><div class=\"panel\">\n  <div class=\"phead\"><span class=\"tbicon\"><!-- @license lucide-static v1.60.0 - ISC -->\n<svg\n  class=\"lucide lucide-orbit\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M20.341 6.484A10 10 0 0 1 10.266 21.85\" />\n  <path d=\"M3.659 17.516A10 10 0 0 1 13.74 2.152\" />\n  <circle cx=\"12\" cy=\"12\" r=\"3\" />\n  <circle cx=\"19\" cy=\"5\" r=\"2\" />\n  <circle cx=\"5\" cy=\"19\" r=\"2\" />\n</svg></span><button class=\"back\" data-goto=\"scr-orbit\">◀</button><span class=\"ttl\">메모 보관함</span><span class=\"winbtns\"><button>―</button><button>×</button></span></div>\n  <div class=\"pbody\">\n    <input class=\"search\" placeholder=\"검색...\">\n    <div class=\"tabs\"><button class=\"on\" id=\"tabNotes\">메모</button><button id=\"tabTodos\">할 일</button></div>\n    <div id=\"notesPane\">\n      <div class=\"notesgrid\">\n        <aside class=\"folders\" id=\"folderCol\"></aside>\n        <div class=\"notelist\" id=\"noteList\"></div>\n      </div>\n      <button class=\"newbtn\">＋ 새 메모</button>\n    </div>\n    <div id=\"todosPane\" style=\"display:none\">\n      <div class=\"todo\" id=\"todoList\"></div>\n      <button class=\"newbtn\">＋ 할 일 추가</button>\n    </div>\n  </div>\n</div></section><section class=\"screen\" id=\"scr-cal\"><div class=\"panel\">\n  <div class=\"phead\"><span class=\"tbicon\"><!-- @license lucide-static v1.60.0 - ISC -->\n<svg\n  class=\"lucide lucide-orbit\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M20.341 6.484A10 10 0 0 1 10.266 21.85\" />\n  <path d=\"M3.659 17.516A10 10 0 0 1 13.74 2.152\" />\n  <circle cx=\"12\" cy=\"12\" r=\"3\" />\n  <circle cx=\"19\" cy=\"5\" r=\"2\" />\n  <circle cx=\"5\" cy=\"19\" r=\"2\" />\n</svg></span><button class=\"back\" data-goto=\"scr-orbit\">◀</button><span class=\"ttl\">2026년 10월</span><span class=\"winbtns\"><button>―</button><button>×</button></span></div>\n  <div class=\"pbody\">\n    <div class=\"calgrid\" id=\"calGrid\"></div>\n    <div style=\"margin-top:14px;font-size:calc(11px * var(--uiscale,1));color:#aaa;letter-spacing:.1em\">D-DAY 목록 (가까운 순)</div>\n    <div id=\"ddayList\"></div>\n    <button class=\"newbtn\" id=\"ddayAdd\">＋ D-day 추가</button>\n    <div class=\"ddaybox\"><span>알람 · 내일 09:00 기상</span><button>변경</button></div>\n  </div>\n</div></section><section class=\"screen\" id=\"scr-settings\"><div class=\"panel\">\n  <div class=\"phead\"><span class=\"tbicon\"><!-- @license lucide-static v1.60.0 - ISC -->\n<svg\n  class=\"lucide lucide-orbit\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M20.341 6.484A10 10 0 0 1 10.266 21.85\" />\n  <path d=\"M3.659 17.516A10 10 0 0 1 13.74 2.152\" />\n  <circle cx=\"12\" cy=\"12\" r=\"3\" />\n  <circle cx=\"19\" cy=\"5\" r=\"2\" />\n  <circle cx=\"5\" cy=\"19\" r=\"2\" />\n</svg></span><button class=\"back\" data-goto=\"scr-orbit\">◀</button><span class=\"ttl\">설정</span><span class=\"winbtns\"><button>―</button><button>×</button></span></div>\n  <div class=\"pbody\">\n    <div class=\"srow\"><span class=\"grow\">닫으면 트레이로 숨기기</span><span class=\"tgl on\"><i></i></span></div>\n    <div class=\"srow\"><span class=\"grow\">앱 보이기/숨기기 단축키</span><span class=\"val\">Ctrl+Space</span><button>변경</button></div>\n    <div class=\"srow\"><span class=\"grow\">빠른 메모 단축키</span><span class=\"val\">Ctrl+Shift+Space</span><button>변경</button></div>\n    <div class=\"srow\"><span class=\"grow\">윈도우 시작 시 자동 실행</span><span class=\"tgl\"><i></i></span></div>\n    <div class=\"srow\"><span class=\"grow\">별똥별 표시</span><span class=\"tgl on\" id=\"shootTgl\"><i></i></span></div>\n    <div class=\"srow\"><span class=\"grow\">궤도 움직임</span><span class=\"tgl\" id=\"motionTgl\"><i></i></span></div>\n    <div class=\"srow\"><span class=\"grow\">글자 크기</span><select id=\"fontScaleSel\"><option value=\"0.86\">작게</option><option value=\"1\" selected>중간</option><option value=\"1.18\">크게</option><option value=\"1.36\">아주 크게</option></select></div>\n    <div class=\"srow\"><span class=\"grow\">언어 / Language</span><select id=\"langSel\"><option value=\"ko\">한국어</option><option value=\"en\">English</option></select></div>\n    <div class=\"srow\"><span class=\"grow\">D-day 목록</span><span class=\"val\" id=\"ddayCount\">3개 등록됨</span><button data-goto=\"scr-cal\">관리</button></div>\n    <div class=\"srow\"><span class=\"grow\" style=\"color:#aaa\">위성 아이콘 커스텀 (행을 눌러 변경)</span></div>\n<div class=\"srow icrow\" data-tool=\"notes\"><span class=\"grow\">메모</span><img class=\"icprev\" data-prev=\"notes\" alt=\"\"></div>\n<div class=\"srow icrow\" data-tool=\"timer\"><span class=\"grow\">타이머</span><img class=\"icprev\" data-prev=\"timer\" alt=\"\"></div>\n<div class=\"srow icrow\" data-tool=\"stopwatch\"><span class=\"grow\">스톱워치</span><img class=\"icprev\" data-prev=\"stopwatch\" alt=\"\"></div>\n<div class=\"srow icrow\" data-tool=\"pomodoro\"><span class=\"grow\">뽀모도로</span><img class=\"icprev\" data-prev=\"pomodoro\" alt=\"\"></div>\n<div id=\"iconPick\" style=\"display:none;grid-template-columns:repeat(6,1fr);gap:6px;padding:8px;border:1px dashed #666;margin-bottom:8px\"></div>\n<div class=\"srow\"><span class=\"grow\">휴지통</span><span class=\"val\" id=\"trashCount\">0개</span><button data-goto=\"scr-trash\">열기</button></div>\n<div class=\"srow\"><span class=\"grow\">알림 소리 (타이머·뽀모도로 종료)</span><span class=\"tgl on\" id=\"sndTgl\"><i></i></span></div>\n<div class=\"srow\"><span class=\"grow\">데이터</span><button id=\"btnBackup\">백업 만들기</button><button id=\"btnExport\">메모 내보내기 (.md)</button></div>\n    <div class=\"srow\"><span class=\"grow\" style=\"color:#777\">Orbit Life v2 시안 · 데이터는 이 기기에만 저장됩니다</span></div>\n  </div>\n</div></section><section class=\"screen\" id=\"scr-trash\"><div class=\"panel\">\n  <div class=\"phead\"><span class=\"tbicon\"><!-- @license lucide-static v1.60.0 - ISC -->\n<svg\n  class=\"lucide lucide-orbit\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M20.341 6.484A10 10 0 0 1 10.266 21.85\" />\n  <path d=\"M3.659 17.516A10 10 0 0 1 13.74 2.152\" />\n  <circle cx=\"12\" cy=\"12\" r=\"3\" />\n  <circle cx=\"19\" cy=\"5\" r=\"2\" />\n  <circle cx=\"5\" cy=\"19\" r=\"2\" />\n</svg></span><button class=\"back\" data-goto=\"scr-settings\">◀</button><span class=\"ttl\">휴지통</span><span class=\"winbtns\"><button>―</button><button data-goto=\"scr-orbit\">×</button></span></div>\n  <div class=\"pbody\">\n    <div style=\"font-size:calc(11px * var(--uiscale,1));color:#aaa;margin-bottom:8px\">지운 메모·할 일·디데이가 여기 모여요. 복원하거나 영구 삭제할 수 있어요.</div>\n    <div id=\"trashList\"></div>\n    <button class=\"newbtn\" id=\"trashEmpty\">휴지통 비우기</button>\n  </div>\n</div></section>";
const EDITOR_HTML = "<section class=\"screen\" id=\"scr-editor\"><div class=\"panel\">\n  <div class=\"phead\"><span class=\"tbicon\"><!-- @license lucide-static v1.60.0 - ISC -->\n<svg\n  class=\"lucide lucide-orbit\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  width=\"24\"\n  height=\"24\"\n  viewBox=\"0 0 24 24\"\n  fill=\"none\"\n  stroke=\"currentColor\"\n  stroke-width=\"2\"\n  stroke-linecap=\"round\"\n  stroke-linejoin=\"round\"\n>\n  <path d=\"M20.341 6.484A10 10 0 0 1 10.266 21.85\" />\n  <path d=\"M3.659 17.516A10 10 0 0 1 13.74 2.152\" />\n  <circle cx=\"12\" cy=\"12\" r=\"3\" />\n  <circle cx=\"19\" cy=\"5\" r=\"2\" />\n  <circle cx=\"5\" cy=\"19\" r=\"2\" />\n</svg></span><button class=\"back\" data-goto=\"scr-notes\">◀</button><span class=\"ttl\">메모 편집</span><span class=\"winbtns\"><button>―</button><button>×</button></span></div>\n  <div style=\"padding:6px 10px 0\"><input class=\"etitle\" value=\"시안 피드백\"></div>\n  <div class=\"toolbar\" style=\"margin:0 6px\">\n    <select id=\"noteFontSel\"><option value=\"12\">12px</option><option value=\"14\" selected>14px</option><option value=\"16\">16px</option><option value=\"20\">20px</option><option value=\"24\">24px</option><option value=\"28\">28px</option><option value=\"32\">32px</option><option value=\"40\">40px</option></select>\n    <button data-cmd=\"bold\" title=\"굵게\"><b>B</b></button><button data-cmd=\"italic\" title=\"기울임\"><i>I</i></button><button data-cmd=\"underline\" title=\"밑줄\"><u>U</u></button><button data-cmd=\"strikeThrough\" title=\"취소선\"><s>S</s></button>\n    <span class=\"sep\"></span>\n    <button data-cmd=\"justifyLeft\" title=\"왼쪽 정렬\"><svg width=\"14\" height=\"12\" viewBox=\"0 0 14 12\" fill=\"currentColor\"><rect x=\"0\" y=\"1\" width=\"12\" height=\"1.6\"/><rect x=\"0\" y=\"4.2\" width=\"8\" height=\"1.6\"/><rect x=\"0\" y=\"7.4\" width=\"12\" height=\"1.6\"/><rect x=\"0\" y=\"10\" width=\"6\" height=\"1.6\"/></svg></button><button data-cmd=\"justifyCenter\" title=\"가운데 정렬\"><svg width=\"14\" height=\"12\" viewBox=\"0 0 14 12\" fill=\"currentColor\"><rect x=\"1\" y=\"1\" width=\"12\" height=\"1.6\"/><rect x=\"3\" y=\"4.2\" width=\"8\" height=\"1.6\"/><rect x=\"1\" y=\"7.4\" width=\"12\" height=\"1.6\"/><rect x=\"4\" y=\"10\" width=\"6\" height=\"1.6\"/></svg></button><button data-cmd=\"justifyRight\" title=\"오른쪽 정렬\"><svg width=\"14\" height=\"12\" viewBox=\"0 0 14 12\" fill=\"currentColor\"><rect x=\"2\" y=\"1\" width=\"12\" height=\"1.6\"/><rect x=\"6\" y=\"4.2\" width=\"8\" height=\"1.6\"/><rect x=\"2\" y=\"7.4\" width=\"12\" height=\"1.6\"/><rect x=\"8\" y=\"10\" width=\"6\" height=\"1.6\"/></svg></button>\n    <span class=\"sep\"></span>\n    <button data-cmd=\"insertUnorderedList\" title=\"글머리 목록\"><svg width=\"14\" height=\"12\" viewBox=\"0 0 14 12\" fill=\"currentColor\"><circle cx=\"1.6\" cy=\"2\" r=\"1.2\"/><circle cx=\"1.6\" cy=\"6\" r=\"1.2\"/><circle cx=\"1.6\" cy=\"10\" r=\"1.2\"/><rect x=\"4.5\" y=\"1.2\" width=\"9\" height=\"1.6\"/><rect x=\"4.5\" y=\"5.2\" width=\"9\" height=\"1.6\"/><rect x=\"4.5\" y=\"9.2\" width=\"9\" height=\"1.6\"/></svg></button><button data-cmd=\"insertOrderedList\" title=\"번호 목록\"><svg width=\"14\" height=\"12\" viewBox=\"0 0 14 12\" fill=\"currentColor\"><text x=\"0\" y=\"3.6\" font-size=\"4.5\">1</text><text x=\"0\" y=\"7.6\" font-size=\"4.5\">2</text><text x=\"0\" y=\"11.6\" font-size=\"4.5\">3</text><rect x=\"4.5\" y=\"1.2\" width=\"9\" height=\"1.6\"/><rect x=\"4.5\" y=\"5.2\" width=\"9\" height=\"1.6\"/><rect x=\"4.5\" y=\"9.2\" width=\"9\" height=\"1.6\"/></svg></button><span class=\"sep\"></span><button data-cmd=\"quote\" title=\"인용\" style=\"font-size:15px\">\"</button><button data-cmd=\"hr\" title=\"구분선\">―</button>\n    <span class=\"sep\"></span>\n    <button id=\"hlBtn\" title=\"형광펜 (포인트 색)\">▧</button><button id=\"tcBtn\" title=\"글자색 (포인트 색)\">A</button>\n    <span class=\"sep\"></span>\n    <button id=\"imgBtn\" title=\"이미지 삽입\">▧+</button><button id=\"expBtn\" title=\"내보내기 (.txt)\">↓</button>\n    <div class=\"palette\" id=\"palettePop\" style=\"display:none\"><i style=\"background:#ff4d8d\"></i><i style=\"background:#ff7a00\"></i><i style=\"background:#ffd21a\"></i><i style=\"background:#222\"></i><i style=\"background:#ffb3c6\"></i><i style=\"background:#7b2ff7\"></i><i style=\"background:#22c55e\"></i><i style=\"background:#2196f3\"></i><i style=\"background:#ffffff\" title=\"흰색(기본)\"></i><i class=\"resetSw\" title=\"색 지우기\">✕</i></div>\n  </div>\n  <div class=\"ebody\" id=\"ebody\" contenteditable=\"true\" spellcheck=\"false\">고리는 <mark>2.5D</mark>로 가는 게 맞다. 시계는 하단 왼쪽.<br>아이콘은 천체 픽셀 느낌으로 — <span style=\"color:#7ab3ff\">반짝이, 고리 행성, 혜성</span>.<br>트레이 숨기기는 필수.</div>\n  <div class=\"efoot\"><span>저장됨 · 자동 저장 중</span></div>\n  <input type=\"file\" id=\"imgFile\" accept=\"image/*\" style=\"display:none\">\n</div></section>";
const TOAST_HTML = "<div class=\"toast\" id=\"toast\"></div>";
/* ================= 공통 ================= */
function toast(msg) {
  const t = $('#toast'); if (!t) return;
  t.textContent = TX(msg); t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2200);
}
function beep() {
  if (!data || data.settings.soundOn === false) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext; if (!Ctx) return;
    const ctx = new Ctx();
    [880, 660].forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.13);
      g.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + i * 0.13 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.13 + 0.11);
      o.connect(g); g.connect(ctx.destination);
      o.start(ctx.currentTime + i * 0.13); o.stop(ctx.currentTime + i * 0.13 + 0.12);
    });
  } catch {}
}
function doneNotify(title, body) { toast(body); beep(); try { api.notify(TX(title), TX(body)); } catch {} }
function show(id) {
  if (!document.getElementById(id)) return;
  $$('.screen').forEach(s => s.classList.toggle('active', s.id === id));
  if (id === 'scr-cal') renderCalendar();
  if (id === 'scr-trash') renderTrash();
}
const FONT_SCALES = { small: '0.86', medium: '1', large: '1.18', xlarge: '1.36' };
function applyFontScale() {
  const v = FONT_SCALES[data.settings.fontScale] || '1';
  $('#app').style.setProperty('--uiscale', v);
  const sel = $('#fontScaleSel'); if (sel) sel.value = v;
}
function nearestDday() {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const arr = (data.ddays || []).map(d => {
    const [a, b, c] = String(d.date).split('-').map(Number);
    const dt = new Date(a, (b || 1) - 1, c || 1);
    return { ...d, diff: Math.round((dt - today) / 86400000) };
  }).sort((x, y) => x.diff - y.diff);
  const near = arr.find(x => x.diff >= 0) || arr[arr.length - 1];
  if (!near) return '';
  const lab = near.diff === 0 ? 'D-day' : (near.diff > 0 ? 'D-' + near.diff : 'D+' + (-near.diff));
  return lab + ' ' + near.name;
}
function clockTick() {
  const el = $('#clockTime'); if (!el) return;
  const n = new Date();
  el.textContent = String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0');
  const days = isEn() ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] : ['일', '월', '화', '수', '목', '금', '토'];
  const nd = nearestDday();
  $('#clockDate').textContent = (n.getMonth() + 1) + '/' + n.getDate() + ' (' + days[n.getDay()] + ')' + (nd ? ' · ' + nd : '');
}
/* 전역 클릭 위임: 화면 이동 + 창 버튼 */
document.addEventListener('click', e => {
  const g = e.target.closest('[data-goto]');
  if (g) { if (api.editorId) { api.closeEditor(); } else show(g.dataset.goto); }
});
function cleanHtml(raw=''){const doc=new DOMParser().parseFromString(String(raw),'text/html'),allowed=new Set(['B','STRONG','I','EM','U','S','BR','P','DIV','SPAN','FONT','UL','OL','LI','IMG','BLOCKQUOTE','HR','MARK']);for(const node of [...doc.body.querySelectorAll('*')].reverse()){if(!allowed.has(node.tagName)){node.replaceWith(...node.childNodes);continue}for(const a of [...node.attributes]){if(node.tagName==='IMG'&&a.name==='src'&&a.value.startsWith('data:image/'))continue;if(node.tagName==='FONT'&&a.name==='color'&&/^#[0-9a-f]{3,8}$/i.test(a.value))continue;if(node.tagName==='FONT'&&a.name==='size'&&/^[1-7]$/.test(a.value)){node.style.fontSize=`${8+Number(a.value)*2}px`;continue}if(a.name==='style'){const style={};for(const rule of a.value.split(';')){const [k,...v]=rule.split(':');const key=k?.trim().toLowerCase(),value=v.join(':').trim();if(['color','background-color','font-size','font-family','text-align','max-width','height','width'].includes(key)&&!/[<>;]/.test(value))style[key]=value}node.removeAttribute('style');for(const [k,v] of Object.entries(style))node.style.setProperty(k,v);continue}node.removeAttribute(a.name)}if(node.tagName==='IMG'){node.style.maxWidth='100%';if(!node.getAttribute('src'))node.remove()}}return doc.body.innerHTML}

/* ================= 궤도 ================= */
const ICON_PNG = {};
for (let i = 1; i <= 12; i++) ICON_PNG['U' + i] = 'assets/icons/pix_U' + i + '.png';
const satEls = {};
function buildOrbit() {
  const stage = $('.orbitstage'); if (!stage) return;
  const CX = 170, CY = 180;
  const rings = [
    { a: 152, b: 50, rot: -10, period: 62, sats: [['scr-notes', 'notes', '메모', 0], ['scr-timer', 'timer', '타이머', Math.PI]] },
    { a: 123, b: 45, rot: 7, period: 46, sats: [['scr-stopwatch', 'stopwatch', '스톱워치', 2.1]] },
    { a: 95, b: 36, rot: -4, period: 32, sats: [['scr-pomodoro', 'pomodoro', '뽀모도로', 4.2]] }
  ];
  function pt(r, th) { const x = r.a * Math.cos(th), y = r.b * Math.sin(th); const c = Math.cos(r.rot * Math.PI / 180), s = Math.sin(r.rot * Math.PI / 180); return [CX + x * c - y * s, CY + x * s + y * c, Math.sin(th)]; }
  function arcPts(r, f, t) { const p = []; for (let i = 0; i <= 40; i++) { const th = f + (t - f) * i / 40; const [x, y] = pt(r, th); p.push(x.toFixed(1) + ',' + y.toFixed(1)); } return p.join(' '); }
  function plen(str) { const a = str.split(' ').map(s => s.split(',').map(Number)); let L = 0; for (let i = 1; i < a.length; i++) L += Math.hypot(a[i][0] - a[i - 1][0], a[i][1] - a[i - 1][1]); return L; }
  const NS = 'http://www.w3.org/2000/svg';
  const label = $('#satLabel');
  for (const r of rings) {
    r.pl = {};
    for (const [key, svg, f, t] of [['b', 'backRings', Math.PI, 2 * Math.PI], ['f', 'frontRings', 0, Math.PI]]) {
      const pl = document.createElementNS(NS, 'polyline'); const pts = arcPts(r, f, t);
      pl.setAttribute('points', pts); pl.setAttribute('fill', 'none'); pl.setAttribute('stroke', '#d5d5d5');
      pl.setAttribute('stroke-width', '1.6'); pl.setAttribute('stroke-dasharray', '5 5'); pl.setAttribute('opacity', '0.85');
      document.getElementById(svg).appendChild(pl); r.pl[key] = pl;
      if (key === 'f') r.lenF = plen(pts); else r.lenB = plen(pts);
    }
    r.circ = r.lenF + r.lenB;
    for (const [scr, key, name, ph] of r.sats) {
      const b = document.createElement('button'); b.className = 'sat';
      b.innerHTML = '<img src="' + ICON_PNG[data.settings.satIcons[key]] + '" alt="' + name + '">';
      satEls[key] = b;
      b.addEventListener('mouseenter', () => label.textContent = name);
      b.addEventListener('click', () => show(scr));
      stage.appendChild(b); r['el_' + name] = b; r['ph_' + name] = ph;
    }
  }
  const pdEl = $('#pomDots'); let pomHover = false;
  const todayCount = () => data.pomodoroLog[dateKey()] || 0;
  if (pdEl) pdEl.textContent = (isEn() ? 'Focus today ' : '오늘 집중 ') + '●'.repeat(Math.min(5, todayCount())) + '○'.repeat(Math.max(0, 5 - todayCount()));
  if (satEls.pomodoro) {
    satEls.pomodoro.addEventListener('mouseenter', () => { pomHover = true; if (pdEl) { pdEl.textContent = (isEn() ? 'Focus today ' : '오늘 집중 ') + '●'.repeat(Math.min(5, todayCount())) + '○'.repeat(Math.max(0, 5 - todayCount())); pdEl.style.display = 'block'; } });
    satEls.pomodoro.addEventListener('mouseleave', () => { pomHover = false; if (pdEl) pdEl.style.display = 'none'; });
  }
  let last = performance.now();
  function tick(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!(data.settings.reduceMotion && window.__orbitPlaced) && $('#scr-orbit').classList.contains('active')) {
      for (const r of rings) {
        for (const [scr, key, name] of r.sats) {
          let ph = r['ph_' + name] + dt * 2 * Math.PI / r.period; r['ph_' + name] = ph;
          const [x, y, z] = pt(r, ph); const sc = 0.74 + 0.36 * ((z + 1) / 2); const b = r['el_' + name];
          b.style.transform = 'translate(-50%,-50%) translate(' + (x - CX) + 'px,' + (y - CY) + 'px) scale(' + sc.toFixed(3) + ')';
          b.style.zIndex = z < 0 ? 2 : 5;
          if (name === '뽀모도로' && pomHover && pdEl) { pdEl.style.left = x + 'px'; pdEl.style.top = (y + 36 * sc) + 'px'; pdEl.style.zIndex = z < 0 ? 2 : 6; }
        }
        const trav = ((performance.now() / 1000) % r.period) / r.period * r.circ;
        r.pl.f.setAttribute('stroke-dashoffset', (-(trav % 10)).toFixed(2));
        r.pl.b.setAttribute('stroke-dashoffset', (-((trav + r.lenF) % 10)).toFixed(2));
      }
      window.__orbitPlaced = true;
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
  /* 별똥별 */
  const recentSpawns = [];
  function pickSpot() { for (let k = 0; k < 9; k++) { const x = 2 + Math.random() * 88, y = 4 + Math.random() * 84; if (recentSpawns.every(s => Math.hypot(s.x - x, s.y - y) > 26)) return [x, y]; } return [2 + Math.random() * 88, 4 + Math.random() * 84]; }
  function spawnMeteor() {
    if (!data.settings.shootingStars || data.settings.reduceMotion) return;
    const st = $('#scr-orbit'); if (!st || !st.classList.contains('active')) return;
    const m = document.createElement('div'); m.className = 'meteor' + (Math.random() < 0.5 ? ' r' : '');
    const [px, py] = pickSpot(); recentSpawns.push({ x: px, y: py }); if (recentSpawns.length > 6) recentSpawns.shift();
    m.style.left = px + '%'; m.style.top = py + '%'; m.style.animationDuration = (0.85 + Math.random() * 0.45).toFixed(2) + 's';
    st.appendChild(m); setTimeout(() => m.remove(), 1400);
  }
  setInterval(() => { const n = 1 + (Math.random() < 0.5 ? 1 : 0) + (Math.random() < 0.22 ? 1 : 0); for (let i = 0; i < n; i++) setTimeout(spawnMeteor, i * 280 + Math.random() * 150); }, 2700);
  setTimeout(spawnMeteor, 900);
  /* 타이틀바 창 버튼 */
  const tbBtns = $$('#scr-orbit .titlebar button');
  if (tbBtns[0]) tbBtns[0].addEventListener('click', () => api.hideMain());
  if (tbBtns[1]) tbBtns[1].addEventListener('click', () => toast('창 크기는 고정이에요'));
  if (tbBtns[2]) tbBtns[2].addEventListener('click', () => api.closeMain());
  clockTick(); setInterval(clockTick, 1000);
}
/* ================= 타이머 ================= */
function wireTimer() {
  const root = $('#scr-timer'); if (!root) return;
  const disp = root.querySelector('.bigtime'); const btns = root.querySelectorAll('.actions button');
  const startB = btns[0], resetB = btns[1];
  const chips = [...root.querySelectorAll('.chips button')]; const ins = root.querySelectorAll('.cfg input');
  let total = 600, remain = 600, intId = null, endAt = 0;
  const fmt = s => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(Math.max(0, s % 60)).padStart(2, '0');
  const draw = () => disp.textContent = fmt(remain);
  const stop = () => { if (intId) clearInterval(intId); intId = null; startB.textContent = '시작'; };
  const tk = () => { remain = Math.max(0, Math.round((endAt - Date.now()) / 1000)); draw(); if (remain <= 0) { stop(); doneNotify('타이머', '타이머가 끝났어요'); } };
  startB.addEventListener('click', () => { if (intId) stop(); else { if (remain <= 0) remain = total; endAt = Date.now() + remain * 1000; intId = setInterval(tk, 200); startB.textContent = '일시 정지'; } });
  resetB.addEventListener('click', () => { stop(); remain = total; draw(); });
  chips.forEach(c => c.addEventListener('click', () => { chips.forEach(x => x.classList.remove('on')); c.classList.add('on'); const t = c.textContent; total = (t.includes('시간') || /h/.test(t)) ? 3600 : (parseInt(t, 10) || 0) * 60; stop(); remain = total; draw(); ins[0].value = Math.floor(total / 60); ins[1].value = String(total % 60).padStart(2, '0'); }));
  ins.forEach(i => i.addEventListener('change', () => { const m = parseInt(ins[0].value, 10) || 0, s = parseInt(ins[1].value, 10) || 0; total = m * 60 + s; if (!intId) { remain = total; draw(); } }));
  draw();
}
/* ================= 스톱워치 ================= */
function wireStopwatch() {
  const root = $('#scr-stopwatch'); if (!root) return;
  const disp = root.querySelector('.bigtime'); const bs = root.querySelectorAll('.actions button');
  const bStart = bs[0], bLap = bs[1], bReset = bs[2]; const laps = root.querySelector('.laps');
  let acc = 0, t0 = 0, intId = null, lapN = 0;
  const fmt = ms => { const m = Math.floor(ms / 60000), s = Math.floor(ms / 1000) % 60, t = Math.floor(ms / 100) % 10; return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0') + '.' + t; };
  const cur = () => acc + (intId ? Date.now() - t0 : 0);
  const draw = () => disp.textContent = fmt(cur());
  bStart.addEventListener('click', () => { if (intId) { acc = cur(); clearInterval(intId); intId = null; bStart.textContent = '시작'; } else { t0 = Date.now(); intId = setInterval(draw, 47); bStart.textContent = '일시 정지'; } });
  bLap.addEventListener('click', () => { if (!intId && acc === 0) return; lapN++; const d = document.createElement('div'); d.innerHTML = '<span>랩 ' + lapN + '</span><span>' + fmt(cur()) + '</span>'; laps.prepend(d); });
  bReset.addEventListener('click', () => { if (intId) clearInterval(intId); intId = null; acc = 0; bStart.textContent = '시작'; draw(); });
  draw();
}
/* ================= 뽀모도로 ================= */
function wirePomodoro() {
  const root = $('#scr-pomodoro'); if (!root) return;
  const phases = root.querySelectorAll('.phase'); const phase = phases[0], dotsEl = phases[1];
  const disp = root.querySelector('.bigtime'); const bar = root.querySelector('.bar i');
  const bs = root.querySelectorAll('.actions button'); const bStart = bs[0], bReset = bs[1];
  const ins = root.querySelectorAll('.cfg input');
  ins[0].value = data.settings.pomodoro.focus; ins[1].value = data.settings.pomodoro.break;
  let mode = 'focus', total = (parseInt(ins[0].value, 10) || 25) * 60, remain = total, intId = null, endAt = 0;
  const sessions = () => data.pomodoroLog[dateKey()] || 0;
  const fmt = s => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(Math.max(0, s % 60)).padStart(2, '0');
  const draw = () => {
    disp.textContent = fmt(remain);
    if (bar) bar.style.width = (total ? Math.max(0, remain / total * 100) : 0) + '%';
    phase.textContent = mode === 'focus' ? (isEn() ? 'Focusing · Session ' + (sessions() + 1) + ' today' : '집중 중 · 오늘 ' + (sessions() + 1) + '세션째') : (isEn() ? 'On break' : '휴식 중');
    dotsEl.textContent = (isEn() ? 'Focus today ' : '오늘 집중 ') + '●'.repeat(Math.min(5, sessions())) + '○'.repeat(Math.max(0, 5 - sessions()));
  };
  const stop = () => { if (intId) clearInterval(intId); intId = null; bStart.textContent = '시작'; };
  const start = () => { endAt = Date.now() + remain * 1000; intId = setInterval(tk, 250); bStart.textContent = '일시 정지'; };
  const sw = () => {
    if (mode === 'focus') {
      const k = dateKey(); data.pomodoroLog[k] = (data.pomodoroLog[k] || 0) + 1; save();
      mode = 'break'; total = (parseInt(ins[1].value, 10) || 5) * 60; doneNotify('뽀모도로', '집중 끝! 휴식 시간이에요');
    } else { mode = 'focus'; total = (parseInt(ins[0].value, 10) || 25) * 60; doneNotify('뽀모도로', '휴식 끝! 다시 집중해요'); }
    remain = total; endAt = Date.now() + remain * 1000; draw();
  };
  const tk = () => { remain = Math.max(0, Math.round((endAt - Date.now()) / 1000)); if (remain <= 0) { sw(); return; } draw(); };
  bStart.addEventListener('click', () => { intId ? stop() : start(); });
  bReset.addEventListener('click', () => { stop(); mode = 'focus'; total = (parseInt(ins[0].value, 10) || 25) * 60; remain = total; draw(); });
  ins.forEach(i => i.addEventListener('change', () => {
    data.settings.pomodoro.focus = parseInt(ins[0].value, 10) || 25;
    data.settings.pomodoro.break = parseInt(ins[1].value, 10) || 5; save();
    if (!intId) { total = (mode === 'focus' ? data.settings.pomodoro.focus : data.settings.pomodoro.break) * 60; remain = total; draw(); }
  }));
  draw();
}
/* ================= 알람 ================= */
let alarmFiredKey = '';
function wireAlarm() {
  setInterval(() => {
    const a = (data.alarms || [])[0]; if (!a || !a.enabled) return;
    const n = new Date();
    const hhmm = String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0');
    const key = dateKey(n) + ' ' + a.time;
    if (hhmm === a.time && alarmFiredKey !== key) { alarmFiredKey = key; doneNotify('알람', a.label || '알람 시간이에요'); }
  }, 5000);
}

/* ================= 메모 / 할 일 ================= */
let curFolder = 'all', searchQ = '';
function renderFolders() {
  const col = $('#folderCol'); if (!col) return;
  col.innerHTML = '';
  const mk = (label, fid) => {
    const b = document.createElement('button');
    const nm = document.createElement('span'); nm.className = 'fname'; nm.textContent = label;
    b.appendChild(nm); b.dataset.fid = fid;
    if (curFolder === fid) b.classList.add('on');
    col.appendChild(b); return b;
  };
  mk(TX('전체 메모'), 'all');
  data.folders.forEach(f => {
    const b = mk(f.name, f.id);
    const rn = document.createElement('span'); rn.textContent = ' ✎'; rn.className = 'fren'; rn.dataset.ren = f.id; rn.title = '이름 수정';
    b.appendChild(rn);
    const x = document.createElement('span'); x.textContent = ' ×'; x.className = 'fdel'; x.dataset.del = f.id;
    b.appendChild(x);
  });
  const nb = document.createElement('button'); nb.textContent = '＋ 새 폴더'; nb.id = 'newFolderBtn'; col.appendChild(nb);
}
function notePreview(n) { return (n.body || (n.html || '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim().slice(0, 60); }
function renderNotes() {
  const list = $('#noteList'); if (!list) return;
  let notes = data.notes.filter(n => (curFolder === 'all' || n.folderId === curFolder));
  if (searchQ) { const q = searchQ.toLowerCase(); notes = notes.filter(n => (n.title || '').toLowerCase().includes(q) || notePreview(n).toLowerCase().includes(q)); }
  notes.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.updatedAt || 0) - (a.updatedAt || 0));
  list.innerHTML = '';
  if (!notes.length) { list.innerHTML = '<div style="color:#777;font-size:calc(12px * var(--uiscale,1));padding:10px 4px">메모가 없어요</div>'; return; }
  notes.forEach(n => {
    const d = document.createElement('div'); d.className = 'note' + (n.pinned ? ' pinned' : ''); d.dataset.id = n.id;
    d.innerHTML = '<div class="nt">' + esc(n.title || TX('제목 없음')) + '</div><div class="np">' + esc(notePreview(n) || ' ') + '</div><div class="nd">' + fmtDate(n.updatedAt) + '</div>';
    const pin = document.createElement('button'); pin.className = 'npin'; pin.textContent = n.pinned ? '고정됨' : '고정'; pin.dataset.pin = n.id;
    const del = document.createElement('button'); del.className = 'ndel'; del.textContent = '×'; del.dataset.ndel = n.id;
    d.append(pin, del); list.appendChild(d);
  });
}
function pushTrash(kind, label, payload) { data.trash.push({ id: uid(), kind, label, payload, deletedAt: Date.now() }); }
function wireNotes() {
  const col = $('#folderCol');
  col.addEventListener('click', e => {
    if (e.target.id === 'newFolderBtn') {
      const f = { id: uid(), name: isEn() ? 'New folder' : '새 폴더' }; data.folders.push(f); curFolder = f.id; save();
      renderFolders(); renderNotes(); toast('새 폴더를 만들었어요'); return;
    }
    const ren = e.target.closest('[data-ren]');
    if (ren) {
      e.stopPropagation();
      const f = data.folders.find(x => x.id === ren.dataset.ren); if (!f) return;
      const b = ren.closest('button[data-fid]'); if (b) startRename(f, b);
      return;
    }
    const del = e.target.closest('[data-del]');
    if (del) {
      e.stopPropagation();
      const f = data.folders.find(x => x.id === del.dataset.del); if (!f) return;
      const inside = data.notes.filter(n => n.folderId === f.id);
      data.notes = data.notes.filter(n => n.folderId !== f.id);
      data.folders = data.folders.filter(x => x.id !== f.id);
      pushTrash('폴더', f.name, { folder: f, notes: inside });
      if (curFolder === f.id) curFolder = 'all';
      save(); renderFolders(); renderNotes(); renderCounts(); toast('폴더를 휴지통으로 옮겼어요'); return;
    }
    const b = e.target.closest('button[data-fid]');
    if (b) { curFolder = b.dataset.fid; renderFolders(); renderNotes(); }
  });
  const startRename = (f, b) => {
    const inp = document.createElement('input'); inp.value = f.name; inp.className = 'ddin'; inp.style.width = '100%';
    b.replaceWith(inp); inp.focus(); inp.select();
    let doneRen = false;
    const commit = apply => { if (doneRen) return; doneRen = true; if (apply) f.name = inp.value.trim() || f.name; save(); renderFolders(); };
    inp.addEventListener('blur', () => commit(true));
    inp.addEventListener('keydown', ev => { if (ev.key === 'Enter') commit(true); if (ev.key === 'Escape') commit(false); });
  };
  col.addEventListener('dblclick', e => {
    const b = e.target.closest('button[data-fid]'); if (!b || b.dataset.fid === 'all') return;
    const f = data.folders.find(x => x.id === b.dataset.fid); if (!f) return;
    startRename(f, b);
  });
  $('#noteList').addEventListener('click', e => {
    const pin = e.target.closest('[data-pin]');
    if (pin) {
      e.stopPropagation();
      const n = data.notes.find(x => x.id === pin.dataset.pin); if (!n) return;
      n.pinned = !n.pinned; save(); renderNotes(); toast(n.pinned ? '목록 맨 위에 고정했어요' : '고정을 해제했어요'); return;
    }
    const del = e.target.closest('[data-ndel]');
    if (del) {
      e.stopPropagation();
      const i = data.notes.findIndex(x => x.id === del.dataset.ndel); if (i < 0) return;
      const [n] = data.notes.splice(i, 1);
      pushTrash('메모', n.title || '제목 없음', { note: n });
      save(); renderNotes(); renderCounts(); toast('휴지통으로 옮겼어요'); return;
    }
    const row = e.target.closest('.note');
    if (row) api.openEditor(row.dataset.id);
  });
  const search = $('#scr-notes .search');
  if (search) search.addEventListener('input', () => { searchQ = search.value; renderNotes(); });
  const newBtn = $('#notesPane .newbtn');
  if (newBtn) newBtn.addEventListener('click', () => {
    let fid = curFolder;
    if (fid === 'all') fid = data.folders[0]?.id;
    if (!fid) { const f = { id: uid(), name: isEn() ? 'Notes' : '메모' }; data.folders.push(f); fid = f.id; renderFolders(); }
    const n = { id: uid(), folderId: fid, title: '', body: '', html: '', pinned: false, updatedAt: Date.now(), bounds: { width: 520, height: 440 } };
    data.notes.push(n); save(true); renderNotes(); api.openEditor(n.id);
  });
  const tn = $('#tabNotes'), tt = $('#tabTodos');
  if (tn && tt) {
    tn.addEventListener('click', () => { tn.classList.add('on'); tt.classList.remove('on'); $('#notesPane').style.display = ''; $('#todosPane').style.display = 'none'; });
    tt.addEventListener('click', () => { tt.classList.add('on'); tn.classList.remove('on'); $('#notesPane').style.display = 'none'; $('#todosPane').style.display = ''; });
  }
}
function renderTodos() {
  const list = $('#todoList'); if (!list) return;
  list.innerHTML = '';
  data.todos.forEach(t => {
    const row = document.createElement('div');
    const box = document.createElement('span'); box.className = 'box' + (t.done ? ' on' : ''); box.style.cursor = 'pointer';
    const label = document.createElement('span'); label.textContent = t.text; if (t.done) label.className = 'done';
    const del = document.createElement('span'); del.className = 'tdel'; del.textContent = '×';
    box.addEventListener('click', () => { t.done = !t.done; save(); renderTodos(); });
    del.addEventListener('click', () => {
      data.todos = data.todos.filter(x => x.id !== t.id);
      pushTrash('할 일', t.text, { todo: t });
      save(); renderTodos(); renderCounts(); toast('휴지통으로 옮겼어요');
    });
    row.append(box, label, del); list.appendChild(row);
  });
}
function wireTodos() {
  const pane = $('#todosPane'); if (!pane) return;
  const addB = pane.querySelector('.newbtn');
  addB.addEventListener('click', () => {
    const ex = pane.querySelector('.todo-new'); if (ex) { ex.querySelector('input').focus(); return; }
    const wrap = document.createElement('div'); wrap.className = 'todo-new';
    wrap.innerHTML = '<input placeholder="할 일 입력 후 Enter"><button>추가</button>';
    addB.before(wrap); const inp = wrap.querySelector('input'); inp.focus();
    const commit = () => {
      const v = inp.value.trim(); wrap.remove(); if (!v) return;
      data.todos.push({ id: uid(), text: v, done: false }); save(); renderTodos(); toast('할 일을 추가했어요');
    };
    wrap.querySelector('button').addEventListener('click', commit);
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') commit(); });
  });
}
/* ================= 달력 / 디데이 ================= */
let calY, calM;
function renderCalendar() {
  const g = $('#calGrid'); if (!g) return;
  const now = new Date();
  if (calY === undefined) { calY = now.getFullYear(); calM = now.getMonth(); }
  const root = $('#scr-cal');
  const mt = root.querySelector('.phead .ttl');
  if (mt) mt.textContent = isEn() ? MONTHS_EN[calM] + ' ' + calY : calY + '년 ' + (calM + 1) + '월';
  const ddayDates = new Set(data.ddays.map(d => d.date));
  const first = new Date(calY, calM, 1).getDay();
  const days = new Date(calY, calM + 1, 0).getDate();
  const dw = isEn() ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] : ['일', '월', '화', '수', '목', '금', '토'];
  let html = dw.map(d => '<div class="dw">' + d + '</div>').join('');
  for (let i = 0; i < first; i++) html += '<div></div>';
  for (let d = 1; d <= days; d++) {
    const iso = calY + '-' + String(calM + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
    let cls = 'day';
    if (calY === now.getFullYear() && calM === now.getMonth() && d === now.getDate()) cls += ' today';
    if (ddayDates.has(iso)) cls += ' dday';
    html += '<div class="' + cls + '" data-date="' + iso + '">' + d + '</div>';
  }
  g.innerHTML = html;
  renderDdays();
}
function renderDdays() {
  const listEl = $('#ddayList'); if (!listEl) return;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const parseD = s => { const [a, b, c] = String(s).split('-').map(Number); return new Date(a, (b || 1) - 1, c || 1); };
  const diffOf = d => Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - today) / 86400000);
  const lab = diff => diff === 0 ? 'D-day' : (diff > 0 ? 'D-' + diff : 'D+' + (-diff));
  const arr = data.ddays.map(d => ({ d, diff: diffOf(parseD(d.date)) })).sort((a, b) => a.diff - b.diff);
  listEl.innerHTML = '';
  arr.forEach(({ d, diff }) => {
    const box = document.createElement('div'); box.className = 'ddaybox';
    const sp = document.createElement('span');
    sp.innerHTML = '<b>' + lab(diff) + '</b> · ' + esc(d.name) + ' — ' + (parseD(d.date).getMonth() + 1) + '/' + parseD(d.date).getDate();
    const btn = document.createElement('button'); btn.textContent = '수정';
    btn.addEventListener('click', () => editDday(d.id, box));
    box.append(sp, btn); listEl.appendChild(box);
  });
  renderCounts(); clockTick();
}
function editDday(id, box, isNew) {
  const d = data.ddays.find(x => x.id === id); if (!d) return;
  box.innerHTML = '';
  const ni = document.createElement('input'); ni.className = 'ddin'; ni.value = d.name; ni.size = 10;
  const di = document.createElement('input'); di.className = 'ddin'; di.type = 'date'; di.value = d.date;
  const sv = document.createElement('button'); sv.textContent = '저장';
  const dl2 = document.createElement('button'); dl2.textContent = '삭제';
  sv.addEventListener('click', () => { d.name = ni.value.trim() || d.name; d.date = di.value || d.date; save(); renderCalendar(); toast(isNew ? '디데이를 추가했어요' : '디데이를 수정했어요'); });
  dl2.addEventListener('click', () => {
    data.ddays = data.ddays.filter(x => x.id !== id);
    if (!isNew) pushTrash('디데이', d.name, { dday: d });
    save(); renderCalendar(); renderCounts(); toast('휴지통으로 옮겼어요');
  });
  box.append(ni, di, sv, dl2); ni.focus();
}
function wireCalendar() {
  const root = $('#scr-cal'); if (!root) return;
  const addB = $('#ddayAdd');
  if (addB) addB.addEventListener('click', () => addDday());
  function addDday(dateStr) {
    const base = dateStr ? new Date(dateStr + 'T00:00:00') : new Date(Date.now() + 7 * 86400000);
    const iso = base.getFullYear() + '-' + String(base.getMonth() + 1).padStart(2, '0') + '-' + String(base.getDate()).padStart(2, '0');
    const d = { id: uid(), name: isEn() ? 'New D-day' : '새 디데이', date: iso };
    data.ddays.push(d); save(); renderCalendar();
    const boxes = $$('#ddayList .ddaybox');
    const sorted = [...data.ddays].sort((a, b) => a.date.localeCompare(b.date));
    const idx = sorted.findIndex(x => x.id === d.id);
    if (boxes[idx]) editDday(d.id, boxes[idx], true);
  }
  $('#calGrid').addEventListener('click', e => { const c = e.target.closest('[data-date]'); if (c) addDday(c.dataset.date); });
  /* 월 이동 (‹ ›) */
  root.querySelectorAll('button,span').forEach(el => {
    if (el.textContent === '‹' || el.textContent === '›') {
      el.style.cursor = 'pointer';
      el.addEventListener('click', () => { calM += el.textContent === '›' ? 1 : -1; if (calM < 0) { calM = 11; calY--; } if (calM > 11) { calM = 0; calY++; } renderCalendar(); });
    }
  });
  /* 알람 행 */
  const alarmBox = [...root.querySelectorAll('.ddaybox')].find(b => !b.closest('#ddayList'));
  if (alarmBox && data.alarms[0]) {
    const a = data.alarms[0];
    alarmBox.innerHTML = '';
    const sp = document.createElement('span');
    sp.innerHTML = '알람 · <input type="time" class="ddin" id="alarmTime" value="' + esc(a.time) + '"> <input class="ddin" id="alarmLabel" value="' + esc(a.label) + '" size="6">';
    const tg = document.createElement('span'); tg.className = 'tgl' + (a.enabled ? ' on' : ''); tg.innerHTML = '<i></i>'; tg.style.cursor = 'pointer';
    tg.addEventListener('click', () => { a.enabled = !a.enabled; tg.classList.toggle('on', a.enabled); save(); toast(a.enabled ? '알람을 켰어요' : '알람을 껐어요'); });
    alarmBox.append(sp, tg);
    alarmBox.querySelector('#alarmTime').addEventListener('change', e => { a.time = e.target.value || a.time; save(); });
    alarmBox.querySelector('#alarmLabel').addEventListener('change', e => { a.label = e.target.value; save(); });
  }
}
/* ================= 설정 ================= */
function renderCounts() {
  const dc = $('#ddayCount'); if (dc) dc.textContent = data.ddays.length + '개 등록됨';
  const tc = $('#trashCount'); if (tc) tc.textContent = data.trash.length + '개';
}
function bindToggleByLabel(keyword, get, set, after) {
  const row = $$('#scr-settings .srow').find(r => { const g = r.querySelector('.grow'); return g && g.textContent.includes(keyword); });
  if (!row) return null;
  const t = row.querySelector('.tgl'); if (!t) return null;
  t.classList.toggle('on', !!get());
  t.style.cursor = 'pointer';
  t.addEventListener('click', () => { const v = !get(); set(v); t.classList.toggle('on', v); if (after) after(v); save(); });
  return t;
}
function renderSettings() {
  bindToggleByLabel('트레이', () => data.settings.tray, v => data.settings.tray = v);
  bindToggleByLabel('자동 실행', () => data.settings.autostart, v => data.settings.autostart = v);
  bindToggleByLabel('별똥별', () => data.settings.shootingStars, v => data.settings.shootingStars = v, v => {
    if (v && data.settings.reduceMotion) {
      data.settings.reduceMotion = false;
      const mrow = $$('#scr-settings .srow').find(r => { const g = r.querySelector('.grow'); return g && (g.textContent.includes('궤도 움직임') || g.textContent.includes('Orbit motion')); });
      const mt = mrow && mrow.querySelector('.tgl'); if (mt) mt.classList.toggle('on', true);
      toast('별똥별을 켜서 "궤도 움직임"을 함께 켰어요');
    }
  });
  bindToggleByLabel('궤도 움직임', () => !data.settings.reduceMotion, v => { data.settings.reduceMotion = !v; });
  bindToggleByLabel('알림 소리', () => data.settings.soundOn, v => data.settings.soundOn = v);
  /* 항상 위에 + 종료 행 추가 */
  const pbody = $('#scr-settings .pbody');
  if (pbody && !$('#aotRow')) {
    const row = document.createElement('div'); row.className = 'srow'; row.id = 'aotRow';
    row.innerHTML = '<span class="grow">항상 위에 표시</span><span class="tgl"><i></i></span>';
    pbody.appendChild(row);
    const q = document.createElement('div'); q.className = 'srow';
    q.innerHTML = '<span class="grow">앱</span><button id="btnQuit">종료하기</button>';
    pbody.appendChild(q);
    q.querySelector('#btnQuit').addEventListener('click', () => api.quit());
  }
  bindToggleByLabel('항상 위에', () => data.settings.alwaysOnTop, v => data.settings.alwaysOnTop = v);
  /* 단축키 */
  const hkRows = $$('#scr-settings .srow').filter(r => { const g = r.querySelector('.grow'); return g && g.textContent.includes('단축키'); });
  hkRows.forEach(row => {
    const isQuick = row.querySelector('.grow').textContent.includes('빠른 메모');
    const key = isQuick ? 'quickMemo' : 'toggle';
    const val = row.querySelector('.val'); const btn = row.querySelector('button');
    const disp = () => data.settings.hotkeys[key].replace(/Control/g, 'Ctrl');
    if (val) val.textContent = disp();
    if (btn) btn.addEventListener('click', () => {
      const inp = document.createElement('input'); inp.className = 'ddin'; inp.value = disp(); inp.size = 14;
      val.replaceWith(inp); inp.focus(); inp.select();
      const commit = () => {
        const raw = inp.value.trim().replace(/\s+/g, '').replace(/Ctrl/gi, 'Control').replace(/Shift/gi, 'Shift').replace(/Alt/gi, 'Alt');
        if (raw) data.settings.hotkeys[key] = raw.split('+').map(s => s.charAt(0).toUpperCase() + s.slice(1)).join('+');
        save(); inp.replaceWith(val); val.textContent = disp(); toast('단축키를 바꿨어요');
      };
      inp.addEventListener('blur', commit);
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') inp.blur(); });
    });
  });
  /* 언어 */
  const ls = $('#langSel');
  if (ls) { ls.value = LANG; ls.addEventListener('change', () => { data.settings.lang = ls.value; LANG = ls.value; document.documentElement.lang = LANG; save(true); setTimeout(() => { if (api.editorId) renderEditor(); else renderMain(); }, 80); }); }
  /* 글자 크기 */
  const fs = $('#fontScaleSel');
  if (fs) fs.addEventListener('change', () => {
    const rev = Object.entries(FONT_SCALES).find(([, v]) => v === fs.value);
    if (rev) { data.settings.fontScale = rev[0]; applyFontScale(); save(); }
  });
  /* 위성 아이콘 커스텀 */
  const pick = $('#iconPick');
  if (pick) {
    Object.keys(ICON_PNG).forEach(code => {
      const b = document.createElement('button'); b.type = 'button'; b.dataset.ic = code;
      b.style.cssText = 'background:#151515;border:1px solid #777;padding:5px;cursor:pointer;display:flex;align-items:center;justify-content:center';
      b.innerHTML = '<img src="' + ICON_PNG[code] + '" style="width:30px;height:30px;image-rendering:pixelated;display:block">';
      pick.appendChild(b);
    });
    const syncRow = tool => {
      const pv = document.querySelector('[data-prev="' + tool + '"]'); if (pv) pv.src = ICON_PNG[data.settings.satIcons[tool]];
      const cd = document.querySelector('[data-code="' + tool + '"]'); if (cd) cd.textContent = data.settings.satIcons[tool];
    };
    ['notes', 'timer', 'stopwatch', 'pomodoro'].forEach(syncRow);
    let pickTool = null;
    $$('#scr-settings .icrow').forEach(row => row.addEventListener('click', () => { pickTool = row.dataset.tool; row.after(pick); pick.style.display = 'grid'; }));
    pick.addEventListener('click', e => {
      const b = e.target.closest('button[data-ic]'); if (!b || !pickTool) return;
      data.settings.satIcons[pickTool] = b.dataset.ic;
      const el = satEls[pickTool]; if (el) el.querySelector('img').src = ICON_PNG[b.dataset.ic];
      syncRow(pickTool); pick.style.display = 'none'; save(); toast('위성 아이콘을 ' + b.dataset.ic + '로 바꿨어요');
    });
  }
  /* 데이터 */
  const bb = $('#btnBackup');
  if (bb) bb.addEventListener('click', async () => { const r = await api.exportSave('orbit-backup.json', JSON.stringify(data, null, 2)); if (r) toast('백업 파일을 저장했어요'); });
  const be = $('#btnExport');
  if (be) be.addEventListener('click', async () => {
    let md = isEn() ? '# Notes\n' : '# 메모 모음\n';
    data.folders.forEach(f => {
      const ns = data.notes.filter(n => n.folderId === f.id); if (!ns.length) return;
      md += (isEn() ? '\n## Folder: ' : '\n## 폴더: ') + f.name + '\n';
      ns.forEach(n => { md += '\n### ' + (n.title || TX('제목 없음')) + '\n' + (n.body || '') + '\n'; });
    });
    const r = await api.exportSave(isEn() ? 'Notes.md' : '메모 모음.md', md); if (r) toast('메모를 .md로 내보냈어요');
  });
  renderCounts();
}
/* ================= 휴지통 ================= */
function renderTrash() {
  const list = $('#trashList'); if (!list) return;
  renderCounts();
  list.innerHTML = '';
  if (!data.trash.length) { list.innerHTML = '<div style="color:#777;font-size:calc(12px * var(--uiscale,1));padding:10px 4px">휴지통이 비어 있어요</div>'; return; }
  [...data.trash].reverse().forEach(item => {
    const row = document.createElement('div'); row.className = 'trow';
    const k = document.createElement('span'); k.className = 'kind'; k.textContent = item.kind;
    const g = document.createElement('span'); g.className = 'grow'; g.textContent = item.label;
    const rb = document.createElement('button'); rb.textContent = '복원';
    const db = document.createElement('button'); db.textContent = '영구 삭제';
    rb.addEventListener('click', () => {
      data.trash = data.trash.filter(x => x.id !== item.id);
      const p = item.payload || {};
      if (item.kind === '메모' && p.note) data.notes.push(p.note);
      if (item.kind === '폴더' && p.folder) { data.folders.push(p.folder); (p.notes || []).forEach(n => data.notes.push(n)); }
      if (item.kind === '할 일' && p.todo) data.todos.push(p.todo);
      if (item.kind === '디데이' && p.dday) data.ddays.push(p.dday);
      save(); renderTrash(); renderFolders(); renderNotes(); renderTodos(); renderCalendar(); toast('복원했어요');
    });
    db.addEventListener('click', () => { data.trash = data.trash.filter(x => x.id !== item.id); save(); renderTrash(); toast('영구 삭제했어요'); });
    row.append(k, g, rb, db); list.appendChild(row);
  });
}
function wireTrash() { const eb = $('#trashEmpty'); if (eb) eb.addEventListener('click', () => { data.trash = []; save(); renderTrash(); toast('휴지통을 비웠어요'); }); }
/* ================= 단축키 ================= */
function wireKeys() {
  document.addEventListener('keydown', e => {
    if (api.editorId) { if (e.key === 'Escape') api.closeEditor(); return; }
    const active = $('.screen.active'); if (!active) return; const id = active.id;
    if (e.key === 'Escape') { if (id === 'scr-trash') show('scr-settings'); else if (id !== 'scr-orbit') show('scr-orbit'); }
    if (e.key === 'Enter') {
      if (e.target && e.target.closest && e.target.closest('input,textarea,select,[contenteditable="true"]')) return;
      if (['scr-timer', 'scr-stopwatch', 'scr-pomodoro'].includes(id)) { const b = active.querySelector('.actions button:not(.q)'); if (b) b.click(); }
    }
  });
}
function wireEditor(){
/* 편집기 실제 작동 배선 */
let cmode='hl';
const eb=document.getElementById('ebody');
document.querySelectorAll('.toolbar [data-cmd]').forEach(b=>{
  b.addEventListener('mousedown',e=>{e.preventDefault();const c=b.dataset.cmd;
    if(c==='quote'){document.execCommand('formatBlock',false,'blockquote');}
    else if(c==='hr'){document.execCommand('insertHTML',false,'<hr style="border:0;border-top:2px dotted #999;margin:8px 0"><p><br></p>');}
    else{document.execCommand(c,false,null);}
    if(eb)eb.focus();});
});
const nfs=document.getElementById('noteFontSel');if(nfs)nfs.addEventListener('mousedown',saveSel);
if(nfs)nfs.addEventListener('change',()=>{restoreSel();const px=nfs.value;const sel=window.getSelection();
  if(sel&&sel.rangeCount&&!sel.isCollapsed&&eb&&eb.contains(sel.anchorNode)){const txt=sel.toString();document.execCommand('insertHTML',false,'<span style="font-size:'+px+'px">'+txt.replace(/</g,'&lt;')+'</span>');}
  else if(eb){eb.style.fontSize=px+'px';}
  if(eb)eb.focus();});
function clearColor(){
  const sel=window.getSelection(); if(!sel||!sel.rangeCount||sel.isCollapsed||!eb) return;
  const range=sel.getRangeAt(0); if(!eb.contains(range.commonAncestorContainer)) return;
  const INLINE=new Set(['SPAN','FONT','MARK','B','I','U','S','STRONG','EM','A','SUB','SUP','SMALL']);
  const sc=range.startContainer, so=range.startOffset, ec=range.endContainer, eo=range.endOffset;
  if(ec.nodeType===3 && eo<ec.length) ec.splitText(eo);
  if(sc.nodeType===3 && so>0){ const n=sc.splitText(so); range.setStart(n,0); }
  const frag=range.extractContents();
  const tmp=document.createElement('div'); tmp.appendChild(frag);
  const clean=root=>{ [...root.children].forEach(el=>{ clean(el);
    if(cmode==='hl'){ el.style.backgroundColor=''; if(el.tagName==='MARK') el.replaceWith(...el.childNodes); }
    else{ el.style.color=''; if(el.tagName==='FONT') el.removeAttribute('color'); }
    if((el.tagName==='SPAN'||el.tagName==='FONT') && !el.getAttribute('style') && !el.getAttribute('color')) el.replaceWith(...el.childNodes);
  }); };
  clean(tmp);
  const out=document.createDocumentFragment(); [...tmp.childNodes].forEach(n=>out.appendChild(n));
  // 삽입 지점의 인라인 조상 분리 (선택이 색 태그 안쪽이어도 밖으로 빼내기)
  let node=range.startContainer, off=range.startOffset;
  let F = node.nodeType===3 ? node : (node.childNodes[off]||null);
  if(F){
    let c=F, topClone=null;
    while(c.parentNode && c.parentNode!==eb && INLINE.has(c.parentNode.tagName)){
      const parent=c.parentNode; const clone=parent.cloneNode(false);
      let n=c; while(n){ const nx=n.nextSibling; clone.appendChild(n); n=nx; }
      parent.parentNode.insertBefore(clone, parent.nextSibling);
      topClone=clone; c=parent;
    }
    if(topClone) range.setStartBefore(topClone);
  } else {
    let a=node;
    while(a && a!==eb && a.nodeType===1 && INLINE.has(a.tagName) && a.textContent===''){
      const par=a.parentNode; range.setStartAfter(a); a=par;
    }
  }
  range.insertNode(out); sel.collapseToEnd();
  eb.querySelectorAll('span,font,mark,b,i,u,s,strong,em').forEach(el=>{ if(el.childNodes.length===0) el.remove(); });
  eb.normalize();
}
/* 이미지 삽입 / 내보내기 */
const imgBtn=document.getElementById('imgBtn'),imgFile=document.getElementById('imgFile');
function insertImgUrl(url){ if(!eb)return; const img=new Image(); img.onload=()=>{ const cv=document.createElement('canvas'); const sc=Math.min(1,1100/Math.max(img.width||1,img.height||1)); cv.width=Math.max(1,Math.round(img.width*sc)); cv.height=Math.max(1,Math.round(img.height*sc)); cv.getContext('2d').drawImage(img,0,0,cv.width,cv.height); const out=cv.toDataURL('image/webp',0.85); eb.focus(); const sel=window.getSelection(); if(sel&&sel.rangeCount&&eb.contains(sel.anchorNode)){document.execCommand('insertImage',false,out);} else {const im=document.createElement('img');im.src=out;eb.appendChild(im);} eb.dispatchEvent(new Event('input',{bubbles:true})); }; img.src=url; }
if(imgBtn){ imgBtn.addEventListener('click',async()=>{ if(window.orbit || window.__TAURI_INTERNALS__){ const url=await api.pickImage(); if(url)insertImgUrl(url); } else if(imgFile){ imgFile.click(); } }); }
if(imgFile){ imgFile.addEventListener('change',()=>{ const f=imgFile.files[0]; if(!f)return; const r=new FileReader(); r.onload=()=>insertImgUrl(r.result); r.readAsDataURL(f); imgFile.value=''; }); }
async function exportNote(){ const t=(document.querySelector('.etitle')||{}).value||'메모'; const body=eb?(eb.innerText ?? eb.textContent ?? ''):''; const name=t.replace(/[\\/:*?"<>|]/g,'_')+'.txt'; const r=await api.exportSave(name, t+'\n\n'+body); if(r)toast('내보냈어요: '+name); }
const e1=document.getElementById('expBtn'),e2=document.getElementById('expBtn2');
if(e1)e1.addEventListener('click',exportNote); if(e2)e2.addEventListener('click',exportNote);
function toast(msg){msg=TX(msg);let t=document.getElementById('toastEl');if(!t){t=document.createElement('div');t.id='toastEl';t.style.cssText='position:absolute;left:50%;bottom:14px;transform:translateX(-50%);background:#eee;color:#000;padding:6px 12px;border-radius:0;font-size:11px;z-index:30;white-space:nowrap';document.getElementById('app').appendChild(t);}t.textContent=msg;t.style.display='block';clearTimeout(t._h);t._h=setTimeout(()=>t.style.display='none',2600);}
/* 선택 영역 저장/복원 */
let savedRange=null;
function saveSel(){const s=window.getSelection();if(s&&s.rangeCount&&eb&&eb.contains(s.anchorNode))savedRange=s.getRangeAt(0).cloneRange();}
function restoreSel(){if(!savedRange||!eb)return false;eb.focus();const s=window.getSelection();s.removeAllRanges();s.addRange(savedRange);return true;}
/* 형광펜 팔레트 토글 */
const hlB=document.getElementById('hlBtn'),tcB=document.getElementById('tcBtn'),pp=document.getElementById('palettePop');
function togPal(){if(pp)pp.style.display=pp.style.display==='none'?'grid':'none';}
if(hlB){hlB.addEventListener('mousedown',e=>{e.preventDefault();saveSel();});hlB.onclick=()=>{cmode='hl';togPal();};}
if(tcB){tcB.addEventListener('mousedown',e=>{e.preventDefault();saveSel();});tcB.onclick=()=>{cmode='tc';togPal();};}
if(pp)pp.querySelectorAll('i').forEach(dot=>{dot.style.cursor='pointer';dot.addEventListener('mousedown',e=>{e.preventDefault();
  if(dot.classList.contains('resetSw')){restoreSel();clearColor();pp.style.display='none';if(eb)eb.focus();return;}
  restoreSel();const col=dot.style.background;
  if(cmode==='hl'){if(!document.execCommand('hiliteColor',false,col))document.execCommand('backColor',false,col);}
  else{document.execCommand('foreColor',false,col);}
  pp.style.display='none';if(eb)eb.focus();});});
}

/* ================= 편집기 창 ================= */
function renderEditor(){
  document.body.innerHTML = '<div class="app" id="app">' + EDITOR_HTML + TOAST_HTML + '<div class="winframe"></div></div>';
  const sec = $('.screen'); if (sec) sec.classList.add('active');
  $('#app').style.setProperty('--starfield', 'url("' + STARFIELD_IMG + '")');
  applyFontScale();
  const wb = $$('#scr-editor .winbtns button');
  if (wb[0]) wb[0].addEventListener('click', () => api.minimizeSelf());
  if (wb[1]) wb[1].addEventListener('click', () => api.closeEditor());
  const note = data.notes.find(n => n.id === api.editorId);
  const titleEl = $('.etitle'), eb = $('#ebody');
  if (!note) { if (eb) eb.innerHTML = '메모를 찾을 수 없어요.'; return; }
  if (titleEl) titleEl.value = note.title || '';
  if (eb) eb.innerHTML = cleanHtml(note.html || '');
  if (titleEl) titleEl.addEventListener('input', () => { note.title = titleEl.value; note.updatedAt = Date.now(); save(); });
  if (eb) eb.addEventListener('input', () => { note.html = cleanHtml(eb.innerHTML); note.body = (eb.innerText ?? eb.textContent ?? '').trim(); note.updatedAt = Date.now(); save(); });
  wireEditor();
  translateSubtree(document.body);
}
/* ================= 메인 ================= */
function renderMain(){
  document.body.innerHTML = '<div class="app" id="app">' + HTML + TOAST_HTML + '<div class="winframe"></div></div>';
  $('#app').style.setProperty('--starfield', 'url("' + STARFIELD_IMG + '")');
  applyFontScale();
  $$('.phead .winbtns button:first-child').forEach(b => b.addEventListener('click', () => api.minimizeSelf()));
  $$('.phead .winbtns button:last-child').forEach(b => { if (!b.hasAttribute('data-goto')) b.addEventListener('click', () => show('scr-orbit')); });
  buildOrbit(); wireTimer(); wireStopwatch(); wirePomodoro(); wireAlarm();
  renderFolders(); renderNotes(); wireNotes(); renderTodos(); wireTodos();
  renderCalendar(); wireCalendar(); renderSettings(); renderTrash(); wireTrash(); wireKeys();
  translateSubtree(document.body);
}

window.__orbitDebug = () => ({
  shooting: data && data.settings ? data.settings.shootingStars : undefined,
  reduceMotion: data && data.settings ? data.settings.reduceMotion : undefined,
  starbg: (() => { const el = document.querySelector('.starbg'); return el ? getComputedStyle(el).backgroundImage : 'none'; })(),
  satT: (() => { const el = document.querySelector('.sat'); return el ? el.style.transform : 'none'; })(),
  meteors: document.querySelectorAll('.meteor').length,
  orbitActive: (() => { const el = document.getElementById('scr-orbit'); return el ? el.classList.contains('active') : false; })()
});
/* ================= 시작 ================= */
(async function init(){
  try { data = await api.load(); } catch (e) { data = null; }
  const d = DEFAULTS();
  if (!data || typeof data !== 'object') data = d;
  const rs = data.settings || {};
  data.settings = { ...d.settings, ...rs, satIcons: { ...d.settings.satIcons, ...(rs.satIcons || {}) }, hotkeys: { ...d.settings.hotkeys, ...(rs.hotkeys || {}) }, pomodoro: { ...d.settings.pomodoro, ...(rs.pomodoro || {}) } };
  for (const k of ['folders','notes','todos','ddays','trash','alarms']) if (!Array.isArray(data[k])) data[k] = d[k];
  if (!data.pomodoroLog || typeof data.pomodoroLog !== 'object') data.pomodoroLog = {};
  LANG = data.settings.lang === 'en' ? 'en' : 'ko';
  document.documentElement.lang = LANG;
  if (api.editorId) renderEditor(); else renderMain();
  startI18nObserver();
  if (api.onData) api.onData(nd => { if (api.editorId || !nd) return; data = nd; renderNotes(); renderTodos(); renderCalendar(); renderTrash(); clockTick(); });
})();
