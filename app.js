// 植遇 · 主逻辑（杂志版式）
(() => {
const { CATS, PLANTS, KIN_CARDS, SOLAR_TERMS, RARITY, HUAXIN } = window;

// ───────────────────────── 工具
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s = '') => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const catOf = id => CATS.find(c => c.id === id) || CATS[0];
const plantOf = id => PLANTS.find(p => p.id === id);
const DAY = 86400000;
const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const fmt = s => { const d = parse(s); return `${d.getMonth() + 1}月${d.getDate()}日`; };
const dot = s => { const d = parse(s); return `${d.getMonth() + 1}.${String(d.getDate()).padStart(2, '0')}`; };
const WEEK = '日一二三四五六', WEEK_EN = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const MONTH_CN = ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月'];
const MONTH_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const CN_D = '〇一二三四五六七八九';
const cnNum = n => n <= 10 ? (n === 10 ? '十' : CN_D[n]) : n < 20 ? '十' + CN_D[n - 10] : CN_D[Math.floor(n / 10)] + '十' + (n % 10 ? CN_D[n % 10] : '');
const ic = (n, extra = '') => `<svg class="ic" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" ${extra}><use href="#i-${n}"/></svg>`;
const img = (p, cls = '') => p && p.photo
  ? `<span class="lz" style="background:${p.photo.c || '#dfe3dc'}"><img class="${cls}" src="${p.photo.src}" alt="${esc(p.cn)}" loading="lazy" decoding="async" onload="this.classList.add('ok')"></span>`
  : `<div class="noimg">${esc(((p && p.cn) || '?')[0])}</div>`;
const raw = (src, alt = '') => `<span class="lz" style="background:#20261f"><img src="${src}" alt="${esc(alt)}" onload="this.classList.add('ok')"></span>`;

// 入场动效交给 motion.js（按行切分标题、照片幕布揭开、淡入）
function reveal(root = document) { if (window.M) M.scan(root); else $$('.sr', root).forEach(el => el.classList.add('in')); }

// 许可名称 → 知识共享许可原文链接（公有领域没有许可原文，不加链接）
function licUrl(lic) {
  if (/^CC0/i.test(lic)) return 'https://creativecommons.org/publicdomain/zero/1.0/deed.zh-hans';
  const m = /^CC (BY(?:-SA)?) ([\d.]+)(?: ([a-z]{2}))?$/i.exec(lic || '');
  if (!m) return '';
  const base = `https://creativecommons.org/licenses/${m[1].toLowerCase()}/${m[2]}/`;
  return m[3] ? `${base}${m[3].toLowerCase()}/` : `${base}deed.zh-hans`;
}
const licHtml = lic => { const u = licUrl(lic); return u ? `<a href="${u}" target="_blank" rel="noopener license">${esc(lic)}</a>` : esc(lic); };
const credit = p => p && p.photo ? `<div class="credit">摄影 <a href="${esc(p.photo.page)}" target="_blank" rel="noopener">${esc(p.photo.author || 'Wikimedia Commons')}</a> · ${licHtml(p.photo.license)}</div>` : '';
const NO = p => 'No. ' + String(PLANTS.indexOf(p) + 1).padStart(3, '0');
const monthsLabel = ms => { if (!ms || !ms.length) return '全年'; const a = ms[0], b = ms[ms.length - 1]; return a === b ? `${a}月` : `${a}–${b}月`; };
const inSeason = (p, m) => p.season && p.season.months && p.season.months.includes(m);
const hash = s => [...String(s)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
// 按种子打乱用：先各自取哈希再充分搅匀，种子差 1 也会得到完全不同的顺序
const rnd = (id, seed) => { let n = hash(id) ^ Math.imul(hash(seed), 0x9E3779B1); n ^= n >>> 16; n = Math.imul(n, 0x45D9F3B); n ^= n >>> 16; n = Math.imul(n, 0x45D9F3B); return (n ^ n >>> 16) >>> 0; };
const TYPE_COLOR = { '花期': '#C8496B', '叶色': '#C98E1A', '果期': '#9C4A2B', '其他': '#2E6B52' };
const typeKey = t => ['花期', '叶色', '果期'].includes(t) ? t : '其他';

// ───────────────────────── 存储
const KEY = 'zhiyu.v1';
const blank = () => ({ collected: {}, journal: [], garden: [] });
let S = (() => { try { return Object.assign(blank(), JSON.parse(localStorage.getItem(KEY)) || {}); } catch { return blank(); } })();
function writeLocal() { try { localStorage.setItem(KEY, JSON.stringify(S)); return true; } catch { toast('本地空间不够了，照片没能保存'); return false; } }
function save() { stamp(); const ok = writeLocal(); syncSoon(); return ok; }
// 同步状态单独存：同步码、上次同步时间、每条记录上次的指纹（用来判断改没改）、已上传的照片
const SYNC_KEY = 'zhiyu.sync';
const SY = (() => { try { return JSON.parse(localStorage.getItem(SYNC_KEY)) || {}; } catch { return {}; } })();
const sySave = () => { try { localStorage.setItem(SYNC_KEY, JSON.stringify(SY)); } catch {} };

const API = window.ZHIYU_API || '';
let SVC = { configured: false, server: false };
async function refreshSvc() {
  try { const r = await fetch(API + '/api/status', { cache: 'no-store' }); if (!r.ok) throw 0; SVC = { ...(await r.json()), server: true }; }
  catch { SVC = { configured: false, server: false }; }
  // 公开部署（配置了接口地址）时，连不上或未配置 Key 就是「维护中」，不退回演示模式
  SVC.down = !!API && !(SVC.server && SVC.configured);
  const d = $('#svcDot'); if (d) d.classList.toggle('ok', SVC.configured);
}

// ───────────────────────── 通用 UI
function toast(html) {
  const t = $('#toast'); t.innerHTML = html; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2400);
}
function openSheet(html) {
  const sh = $('#sheet'); sh.innerHTML = `<div class="grab"></div>${html}`;
  $('#mask').classList.add('open'); sh.classList.add('open'); sh.scrollTop = 0;
  return sh;
}
function closeSheet() { $('#mask').classList.remove('open'); $('#sheet').classList.remove('open'); }
$('#mask').onclick = closeSheet;

// ───────────────────────── 浏览记录
// 栏目切换、打开文章、打开搜索都记进浏览器历史：返回键（或页面上的「返回」）回到原来的栏目和滚动位置
history.scrollRestoration = 'manual';
const hst = () => history.state || { tab: 'home', layer: 0 };
const srchOpen = () => $('#srch').classList.contains('open');
// 当前这条记录对应的东西已经被代码关掉了（比如关掉文章紧接着打开另一篇），下一次就覆盖它而不是再叠一条
const stale = s => (s.layer || 0) > stack.length || (s.srch && !srchOpen());
function pushLayer(replace, extra) {
  const s = { tab: current, layer: stack.length, y: scrollY, ...extra };
  replace ? history.replaceState(s, '') : history.pushState(s, '');
}
// 用户主动关闭：如果它是历史里最上面那一层，走一次「后退」，让后退键和关闭按钮保持一致
function back(el = stack[stack.length - 1]) {
  if (!el) return;
  if (el === stack[stack.length - 1] && el._h && hst().layer === stack.length) history.back();
  else closeArticle(el);
}

const stack = [];
function openArticle(html) {
  const el = document.createElement('div');
  el.className = 'article'; el.innerHTML = html;
  const rep = stale(hst());
  document.body.appendChild(el); stack.push(el); document.body.classList.add('lock');
  pushLayer(rep); el._h = true;
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('open')));
  $$('[data-close]', el).forEach(b => b.onclick = () => back(el));
  const prog = $('.a-bar .prog', el);
  if (prog) el.addEventListener('scroll', () => { prog.style.width = Math.min(100, el.scrollTop / Math.max(1, el.scrollHeight - el.clientHeight) * 100) + '%'; }, { passive: true });
  setTimeout(() => reveal(el), 50);
  return el;
}
function closeArticle(el = stack[stack.length - 1]) {
  if (!el) return;
  el.classList.remove('open'); stack.splice(stack.indexOf(el), 1);
  setTimeout(() => el.remove(), 600);
  if (!stack.length) document.body.classList.remove('lock');
}
const closeAll = () => [...stack].forEach(a => closeArticle(a));
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if ($('#sheet').classList.contains('open')) closeSheet(); else if (srchOpen()) searchBack(); else back(); } });

// ───────────────────────── 时令
function termList(y) { return SOLAR_TERMS.map(([m, d, n]) => ({ n, m, d, date: new Date(y, m - 1, d) })); }
function solar(d = today()) {
  const y = d.getFullYear(), list = [...termList(y - 1), ...termList(y), ...termList(y + 1)];
  const i = list.findIndex((t, k) => t.date <= d && list[k + 1].date > d);
  const cur = list[i], next = list[i + 1];
  return { cur: cur.n, day: Math.round((d - cur.date) / DAY) + 1, next: next.n, left: Math.round((next.date - d) / DAY) };
}
const weekNo = d => { const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const dn = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - dn); const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return Math.ceil(((t - y0) / DAY + 1) / 7); };

// ───────────────────────── 导航
const TABS = [['home', '发现', 'home'], ['atlas', '图鉴', 'book'], ['calendar', '花历', 'cal'], ['mine', '我的植物', 'pot']];
let current = 'home';
function renderNav() {
  $('#nav').innerHTML = TABS.map(([id, name]) => `<button data-tab="${id}" class="${current === id ? 'on' : ''}">${name}</button>`).join('');
  const t = TABS.map(([id, name, icon]) => `<button class="tab ${current === id ? 'on' : ''}" data-tab="${id}">${ic(icon)}${name}</button>`);
  t.splice(2, 0, `<button class="tab cam" data-cam>${ic('cam')}记录</button>`);
  $('#tabbar').innerHTML = t.join('');
  $$('[data-tab]').forEach(b => b.onclick = () => go(b.dataset.tab));
  $$('#tabbar [data-cam]').forEach(b => b.onclick = openCamSheet);
}
function masthead() {
  const hdr = $('#hdr'), root = document.documentElement;
  $$('[data-settings]').forEach(b => b.onclick = openSettings);
  $$('[data-cam]', hdr).forEach(b => b.onclick = openCamSheet);
  $$('[data-home]', hdr).forEach(b => b.onclick = () => go('home'));
  $$('[data-msearch]', hdr).forEach(b => b.onclick = () => openSearch());
  // 页眉：向下滚收起、向上滚出现。背景色场：视口中线落在哪个带 data-bg 的章节上，整页就过渡成那个颜色
  let lastY = scrollY, ticking = false, curBg = '';
  const update = () => {
    ticking = false;
    const y = scrollY, vh = innerHeight;
    hdr.classList.toggle('hide', y > lastY + 2 && y > 240 && !document.body.classList.contains('lock'));
    if (y < lastY - 2 || y < 240) hdr.classList.remove('hide');
    hdr.classList.toggle('solid', y > 24);
    root.classList.toggle('hh', hdr.classList.contains('hide'));
    lastY = y;
    let bg = '', dark = false;
    const view = $('#v-' + current);
    for (const s of [...$$('[data-bg]', view), ...$$('#foot[data-bg]')]) {
      const r = s.getBoundingClientRect();
      if (r.top <= vh * .55 && r.bottom > vh * .55) { bg = s.dataset.bg; dark = s.hasAttribute('data-dark'); break; }
    }
    if (bg !== curBg) {
      curBg = bg;
      bg ? root.style.setProperty('--bg', bg) : root.style.removeProperty('--bg');
      const tc = document.querySelector('meta[name="theme-color"]'); if (tc) tc.content = bg || '#F5F6F3';
      root.classList.toggle('dk', dark);
    }
  };
  const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } };
  addEventListener('scroll', onScroll, { passive: true }); addEventListener('resize', onScroll);
  masthead.sync = () => { curBg = null; update(); };
  // 按 / 或 ⌘K 打开全站搜索
  addEventListener('keydown', e => {
    const typing = /INPUT|TEXTAREA/.test(document.activeElement && document.activeElement.tagName);
    if ((e.key === '/' && !typing) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) { e.preventDefault(); openSearch(); }
  });
}
const TAB_EN = { home: 'Field notes', atlas: 'The index', calendar: 'The almanac', mine: 'My plants' };
let booted = false;
function go(tab, opts = {}) {
  // 记下当前栏目滚到了哪里，再为新栏目新开一条记录；后退时 popstate 带着 y 回来
  if (!opts.pop) {
    if (!booted) history.replaceState({ tab, layer: 0 }, '');
    else if (tab !== current) {
      history.replaceState({ ...hst(), y: scrollY }, '');
      history.pushState({ tab, layer: 0, from: current }, '');
    }
  }
  const swap = () => {
    current = tab;
    $$('.view').forEach(v => v.hidden = v.id !== 'v-' + tab);
    RENDER[tab](opts);
    renderNav();
    const view = $('#v-' + tab), from = hst().from;
    // 从别的栏目跳过来的，页头给一个回去的入口
    const head = $('.ph-head > div', view);
    if (head && from && from !== tab) {
      head.insertAdjacentHTML('afterbegin', `<button class="backto" data-back><span>←</span>回到「${(TABS.find(t => t[0] === from) || [])[1] || '发现'}」</button>`);
      $('[data-back]', head).onclick = () => history.back();
    }
    window.scrollTo(0, opts.y || 0);
    reveal(view);
    if (opts.y) restoreAt(view, opts.y);
    // 幕布后面直接换成新页面的底色，不做渐变
    const root = document.documentElement;
    root.classList.add('no-tr');
    if (masthead.sync) masthead.sync();
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('no-tr')));
  };
  // 切换栏目时整屏幕布转场；首次打开、或停留在同一栏目时直接渲染
  if (!booted || tab === current || !window.M) { booted = true; swap(); return; }
  M.transition((TABS.find(t => t[0] === tab) || [])[1] || '', TAB_EN[tab], swap);
}
// 回到原位置后：视口上方的入场元素直接显示（不然往回滚时会重新播一遍）；画廊高度要等图片定下来，稍后再校准一次
function restoreAt(view, y) {
  const fix = () => {
    if (Math.abs(scrollY - y) > 2) window.scrollTo(0, y);
    $$('[data-r], .sr', view).forEach(el => { if (el.getBoundingClientRect().bottom < 0) el.classList.add('in'); });
  };
  requestAnimationFrame(fix); setTimeout(fix, 450);
}
addEventListener('popstate', e => {
  const s = e.state || { tab: 'home', layer: 0 };
  if ($('#sheet').classList.contains('open')) closeSheet();
  if (!s.srch && srchOpen()) closeSearch();
  while (stack.length > (s.layer || 0)) closeArticle(stack[stack.length - 1]);
  const moved = s.tab !== current;
  if (moved) go(s.tab, { pop: true, y: s.y || 0 });
  // 落到一条已经失效的记录上（它对应的文章早被代码关了），这一下后退看不出变化，就再退一步
  if (stale(s)) moved ? history.replaceState({ ...s, layer: stack.length, srch: 0 }, '') : history.back();
});
const rerender = () => { const y = scrollY; RENDER[current]({ keep: true }); renderNav(); reveal($('#v-' + current)); window.scrollTo({ top: y }); };
function bind(root) {
  $$('[data-open]', root).forEach(el => el.addEventListener('click', e => { e.stopPropagation(); openDetail(el.dataset.open); }));
  $$('[data-cam]', root).forEach(b => b.onclick = openCamSheet);
}

// ───────────────────────── 组件
const caption = (p, sub) => `<div class="cap"><span class="fig">${NO(p)}</span><h4>${esc(p.cn)}</h4><div class="latin">${esc(p.latin)}</div>
  <p>${sub}${S.collected[p.id] ? ` · <span class="got">${dot(S.collected[p.id].date)} 已遇见</span>` : ''}</p></div>`;
const item = (p, sub, cls = '') => `<div class="item hov sr ${cls}" data-open="${p.id}"><div class="ph">${img(p)}</div>${caption(p, sub)}</div>`;
const seasonSub = p => p.season ? `${esc(p.season.type)} · ${monthsLabel(p.season.months)}` : `${catOf(p.cat).name} · ${esc(p.family)}`;

// ───────────────────────── 发现（本期）
const CAT_COVER = { foliage: 'monstera', succulent: 'echeveria', flower: 'sakura', tree: 'ginkgo', herb: 'lemon', wild: 'dandelion', water: 'lotus', odd: 'flytrap' };
const QUIZ = window.QUIZ || [];
const TYPE_NAME = { kin: '亲戚关系', name: '名字由来', myth: '常见误会', fact: '冷知识', poem: '诗里的植物' };
// 首页翻牌：亲戚卡和问答题混在一起，每天换一组
function flipCards(n, seed) {
  const a = KIN_CARDS.map(k => ({ id: 'k_' + k.id, t: k.rel === 'same' ? '是亲戚吗' : '是一家吗', q: k.q, a: k.a, plant: k.id }));
  const b = QUIZ.map(q => ({ id: q.id, t: TYPE_NAME[q.type] || '冷知识', q: q.q,
    a: (q.format === 'tf' ? (q.answer ? '对。' : '不对。') : `答案是「${q.options[q.answer]}」。`) + q.explain, plant: q.plant }));
  return [...a, ...b].sort((x, y) => rnd(x.id, seed) - rnd(y.id, seed)).slice(0, n);
}
const flipHTML = (k, i) => { const p = plantOf(k.plant); return `
  <div class="flip sr" data-flip><div class="flip-in">
    <div class="flip-f"><div class="Q">Q${i + 1}</div><div class="t">${esc(k.t)}</div><div class="q">${esc(k.q)}</div><div class="hint">${ic('turn', 'style="width:13px;height:13px"')}点击翻面</div></div>
    <div class="flip-b">${p && p.photo ? `<img src="${p.photo.src}" alt="" loading="lazy">` : ''}<div class="A">A.</div><p>${esc(k.a)}</p>${p ? `<button data-open="${p.id}">读「${esc(p.cn)}」</button>` : ''}</div>
  </div></div>`; };

let browseSeed = 0, flipSeed = 0;
const CHAPTERS = [['一', '今日'], ['二', '当季'], ['三', '闲读'], ['四', '图鉴']];
// 封面底色：永远是深绿（和墨绿 #1F3B2D 同一家），只按照片主色在绿里微调——
// 偏黄的照片落在橄榄绿，偏蓝/紫/红的落在松石绿，不会再出现蓝灰、近黑的封面
function tone(hex) {
  const n = parseInt(String(hex || '#1F3B2D').slice(1), 16), r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0; if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = Math.round(h * 60 + 360) % 360;
  // 色相映射到 128°–162°（黄绿 → 青绿），饱和度和明度固定在看得出是绿的范围
  const hue = 128 + Math.round(((h + 300) % 360) / 360 * 34);
  return `hsl(${hue} 30% 18%)`;
}
// 把一句诗按标点切成分句；竖排时去掉句末标点（竖排的逗号句号很难看，古籍本来也不点）
const clauses = s => (String(s).match(/[^，。！？；、,.!?;]+[，。！？；、,.!?;]?/g) || [s]).map(t => t.trim()).filter(Boolean);
const bare = t => t.replace(/[，。！？；、,.!?;]$/, '');
const eager = h => h.replace(' loading="lazy"', '');
let hsResize = null;
addEventListener('resize', () => hsResize && hsResize());

function renderHome() {
  const d = today(), m = d.getMonth() + 1, so = solar(d), wk = weekNo(d);
  const doy = Math.floor((d - new Date(d.getFullYear(), 0, 0)) / DAY);
  const seasonal = PLANTS.filter(p => inSeason(p, m));
  const pool = seasonal.filter(p => p.photo && ['花期', '叶色', '果期'].includes(p.season.type));
  const withPhoto = PLANTS.filter(p => p.photo);
  const pick = (pool.length ? pool : withPhoto)[doy % Math.max(1, (pool.length || withPhoto.length))];
  const rest = seasonal.filter(p => p !== pick && p.photo).sort((a, b) => hash(a.id + doy) - hash(b.id + doy));
  const poems = PLANTS.filter(p => p.poem && p.photo);
  const poemPick = poems.find(p => inSeason(p, m) && p !== pick) || poems[doy % Math.max(1, poems.length)];
  const perMonth = Array.from({ length: 12 }, (_, i) => PLANTS.filter(p => inSeason(p, i + 1)).length);
  const maxM = Math.max(1, ...perMonth);
  // 每个月挑三种最「应月」的：花期/叶色/果期里季节最短的那几种
  const monthNames = Array.from({ length: 12 }, (_, i) => PLANTS.filter(p => inSeason(p, i + 1) && ['花期', '叶色', '果期'].includes(p.season.type))
    .sort((a, b) => a.season.months.length - b.season.months.length || hash(a.id) - hash(b.id)).slice(0, 3).map(p => p.cn));
  const monthTerms = i => SOLAR_TERMS.filter(t => t[0] === i + 1).map(([mm, dd, n]) => `<s style="--x:${((dd - 1) / new Date(d.getFullYear(), mm, 0).getDate()).toFixed(3)}" class="${n === so.cur ? 'on' : ''}">${n}</s>`).join('');
  const gallery = rest.slice(0, 9);
  const browse = withPhoto.filter(p => p !== pick).sort((a, b) => rnd(a.id, browseSeed + '/' + doy) - rnd(b.id, browseSeed + '/' + doy)).slice(0, 5);
  const chars = [...pick.cn];
  const heroBg = tone(pick.photo && pick.photo.c);
  const names = seasonal.filter(p => p !== pick).slice(0, 3).map(p => p.cn);

  $('#v-home').innerHTML = `
    <nav class="rail" id="rail" aria-label="首页章节">${CHAPTERS.map(([n, t], i) => `<button data-ch-go="${i}"><i>${n}</i><span>${t}</span></button>`).join('')}</nav>
    <section class="hero" id="ch0" data-ch="0" data-bg="${heroBg}" data-dark style="--n:${chars.length}">
      <div class="hero-pin">
        <div class="hero-top"><span>${MONTH_CN[m - 1]}${cnNum(d.getDate())}日 · ${so.cur}</span><span>第 ${wk} 期 · 封面植物</span></div>
        <h1 class="hero-name" aria-label="${esc(pick.cn)}">${chars.map((c, i) => `<span class="hc"><span style="--i:${i}">${esc(c)}</span></span>`).join('')}</h1>
        <figure class="hero-frame" data-open="${pick.id}"><div class="ph">${eager(img(pick))}</div></figure>
        <div class="hero-latin"><span>${esc(pick.latin)}</span></div>
        <div class="hero-foot">
          <p class="hero-lead">${esc(pick.persona)}</p>
          <button class="hero-read" data-open="${pick.id}" data-magnet>读「${esc(pick.cn)}」</button>
        </div>
        <div class="hero-meta"><span>${esc(pick.family)}</span><span>${pick.season ? esc(pick.season.type) + ' ' + monthsLabel(pick.season.months) : '全年'}</span>${pick.origin ? `<span>原产 ${esc(pick.origin)}</span>` : ''}</div>
      </div>
    </section>

    <section class="state" data-ch="0" data-bg="#F5F6F3">
      <div class="state-side"><span class="vt">${so.cur} · 第${cnNum(so.day)}天</span></div>
      <p class="state-t" data-r="lines">${MONTH_CN[m - 1]}，${so.cur}第${cnNum(so.day)}天。图鉴里有 ${seasonal.length} 种植物这个月正好看${names.length ? `，${names.join('、')}都在其中` : ''}。</p>
      <div class="state-foot" data-r="up">
        <button class="ul" data-goto="calendar">打开${MONTH_CN[m - 1]}花历</button>
        <span>距${so.next}还有${cnNum(so.left)}天</span>
      </div>
    </section>

    ${gallery.length ? `<section class="hs" id="c1" data-ch="1">
      <div class="hs-mh"><h2 data-r="lines">此刻正当时</h2><p data-r="up">${so.cur}前后，城市里值得停下来看一眼的 ${gallery.length} 种植物。</p></div>
      <div class="hs-pin">
        <div class="hs-track">
          <div class="hs-head">
            <span class="vt">${MONTH_CN[m - 1]} · In season</span>
            <h2 data-r="lines">此刻<br>正当时</h2>
            <p data-r="lines">${so.cur}前后，城市里值得停下来看一眼的植物。往下滚，一种一种看过去。</p>
          </div>${gallery.map((p, i) => `
          <article class="hs-card s${i % 4}" data-open="${p.id}" data-r="blur">
            <div class="ph">${eager(img(p))}</div>
            <div class="hs-cap"><span class="no">${NO(p)}</span><h3>${esc(p.cn)}</h3><i>${esc(p.latin)}</i><span class="sub">${seasonSub(p)}</span></div>
          </article>`).join('')}
          <button class="hs-end" data-goto="calendar"><span>还有 ${Math.max(0, seasonal.length - gallery.length - 1)} 种</span><b>${m}月花历</b></button>
        </div>
        <div class="hs-bar"><span class="hs-hint">左右滑动<i></i></span><span class="hs-c"><b id="hsNow">01</b> / ${String(gallery.length).padStart(2, '0')}</span><span class="hs-l"><i></i></span></div>
      </div>
    </section>` : ''}

    <section class="alm" id="c2" data-ch="1" data-bg="#F5F6F3">
      <div class="sec-h">
        <h2 data-r="lines">花历</h2>
        <p data-r="lines">一条细线是一种正当时的植物，线叠得越高，那个月能看的越多；顶边的刻度是二十四节气。点任意一个月份，看那个月的花事。</p>
      </div>
      <div class="alm-row" data-r="up" style="--max:${maxM}">${perMonth.map((n, i) => `<button data-month="${i + 1}" class="${i + 1 === m ? 'now' : ''}" style="--n:${n};--k:${i}" aria-label="${MONTH_CN[i]}，${n} 种">
        <span class="tm">${monthTerms(i)}</span><span class="bar"><i></i></span><span class="nm">${monthNames[i].map(esc).join('・')}</span><b>${i + 1}</b><span class="cn">${MONTH_CN[i]}</span><em>${n}</em></button>`).join('')}</div>
    </section>

    ${poemPick ? `<section class="verse" id="ch2" data-ch="2" data-bg="#1F3B2D" data-dark data-open="${poemPick.id}">
      <div class="verse-img"><div class="ph" data-speed=".12">${img(poemPick)}</div></div>
      <div class="verse-txt">
        <blockquote data-r="ink" style="--n:${Math.max(...clauses(poemPick.poem.line).map(t => bare(t).length))}">${clauses(poemPick.poem.line).map((t, i) => `<span class="vl" style="--i:${i}">${esc(bare(t))}</span>`).join('')}</blockquote>
        <cite data-r="up">${esc(poemPick.poem.src)} · ${esc(poemPick.cn)}</cite>
      </div>
      ${credit(poemPick)}
    </section>` : ''}


    <section class="qzs" id="c3" data-ch="2" data-bg="#1F3B2D" data-dark>
      <div class="qzs-l">
        <h2 data-r="lines">植物<br>冷知识</h2>
        <p data-r="lines">名字像的不一定是一家，天天见的也未必真认识。点卡片翻面看答案，看完可以换一组。</p>
        <div class="qzs-n" data-r="up"><b>${QUIZ.length + KIN_CARDS.length}</b><span>道题 · ${Object.values(TYPE_NAME).join(' / ')}</span></div>
        <div class="qzs-act" data-r="up"><button class="btn light" data-quiz data-magnet>来一局 10 道题</button><button class="ul" id="flipMore">换一组卡片</button></div>
      </div>
      <div class="qa" id="qa">${flipCards(4, doy + '/' + flipSeed).map(flipHTML).join('')}</div>
    </section>

    <section class="browse" id="cb" data-ch="3" data-bg="#F5F6F3">
      <div class="sec-h">
        <h2 data-r="lines">随手翻一页</h2>
        <p data-r="lines">从 ${PLANTS.length} 种里随便抽几种，也许会遇到一个天天路过、却叫不出名字的。</p>
        <button class="ul" id="reshuffle" data-r="up">换一批</button>
      </div>
      <div class="bw">${browse.map((p, i) => `<div class="bw-i b${i}" data-open="${p.id}" data-r="blur">
        <div class="ph">${img(p)}</div><div class="bw-c"><span class="no">${catOf(p.cat).name} · ${NO(p)}</span><h4>${esc(p.cn)}</h4><i class="latin">${esc(p.latin)}</i></div></div>`).join('')}</div>
    </section>

    <section class="idx" id="c4" data-ch="3" data-bg="#F5F6F3">
      <div class="sec-h">
        <h2 data-r="lines">图鉴</h2>
        <p data-r="lines">从窗台上的龟背竹到路边的蒲公英，再到只在热带雨林里开的大王花，一共 ${PLANTS.length} 种，分成八个部分。</p>
      </div>
      <div class="index" id="catIndex">${CATS.map((c, i) => { const cover = plantOf(CAT_COVER[c.id]) || PLANTS.find(p => p.cat === c.id && p.photo);
        return `<div class="r" data-cat="${c.id}" data-img="${cover && cover.photo ? cover.photo.src : ''}" data-r="up"><span class="thumb">${img(cover)}</span><span class="n">${String(i + 1).padStart(2, '0')}</span><h3>${c.name}</h3><span class="en">${c.en}</span><span class="c">${PLANTS.filter(p => p.cat === c.id).length}</span></div>`; }).join('')}
        <div class="float" id="catFloat"><img alt=""><img alt=""></div></div>
    </section>`;

  const v = $('#v-home'); bind(v);
  $$('[data-flip]', v).forEach(f => f.onclick = e => { if (!e.target.closest('[data-open]')) f.classList.toggle('on'); });
  $$('[data-goto]', v).forEach(b => b.onclick = e => { e.stopPropagation(); go(b.dataset.goto); });
  $$('[data-month]', v).forEach(b => b.onclick = () => { cal.m = +b.dataset.month; go('calendar'); });
  $$('[data-cat]', v).forEach(el => el.onclick = () => { atlas.cat = el.dataset.cat; atlas.q = ''; go('atlas'); });
  $$('[data-quiz]', v).forEach(b => b.onclick = startQuiz);
  $('#flipMore').onclick = () => {
    const qa = $('#qa', v); flipSeed++;
    qa.classList.add('swap');
    setTimeout(() => {
      qa.innerHTML = flipCards(4, doy + '/' + flipSeed).map(flipHTML).join('');
      $$('[data-flip]', qa).forEach(f => { f.classList.add('in'); f.onclick = e => { if (!e.target.closest('[data-open]')) f.classList.toggle('on'); }; });
      bind(qa); qa.classList.remove('swap');
    }, 420);
  };
  const rail = $('#rail', v), secs = $$('[data-ch]', v);
  $$('[data-ch-go]', rail).forEach(b => b.onclick = () => {
    const t = $(`[data-ch="${b.dataset.chGo}"]`, v);
    if (t) M.scrollTo(window, t.getBoundingClientRect().top + scrollY - (b.dataset.chGo === '0' ? 0 : 40));
  });
  if (window.M) M.track(rail, () => {
    const mid = innerHeight * .5; let k = -1;
    secs.forEach(sec => { const r = sec.getBoundingClientRect(); if (r.top <= mid && r.bottom > mid) k = +sec.dataset.ch; });
    const foot = $('#foot').getBoundingClientRect().top < innerHeight * .7;
    rail.classList.toggle('show', scrollY > innerHeight * .7 && !foot && k >= 0);
    $$('button', rail).forEach((b, i) => b.classList.toggle('on', i === k));
  });
  $('#reshuffle').onclick = () => { browseSeed++; const y = scrollY; renderHome(); reveal(v); window.scrollTo(0, y); };

  // 封面：往下滚时照片从画框放大到整屏，名字和学名向两侧退开
  const hero = $('.hero', v);
  if (window.M && !M.reduce) M.track(hero, (_, r) => {
    const q = innerWidth > 760 ? M.clamp(-r.top / Math.max(1, r.height - innerHeight), 0, 1) : 0;
    const e = q < .5 ? 4 * q * q * q : 1 - Math.pow(-2 * q + 2, 3) / 2;
    hero.style.setProperty('--q', e.toFixed(4));
  });

  // 此刻正当时：竖向滚动驱动横向画廊
  const hs = $('.hs', v);
  if (hs) {
    const track = $('.hs-track', hs), bar = $('.hs-bar i', hs), nowEl = $('#hsNow', hs);
    hsResize = () => {
      if (!hs.isConnected) return;
      if (innerWidth <= 760 || M.reduce) { hs.style.height = ''; track.style.transform = ''; return; }
      hs._dist = Math.max(0, track.scrollWidth - innerWidth);
      hs.style.height = (hs._dist + innerHeight) + 'px'; M.poke();
    };
    hsResize(); setTimeout(hsResize, 400);
    $$('img', track).forEach(im => im.addEventListener('load', hsResize, { once: true }));
    const mobileBar = () => {
      const max = track.scrollWidth - track.clientWidth, q = max > 0 ? track.scrollLeft / max : 0;
      bar.style.transform = `scaleX(${q.toFixed(4)})`;
      const k = String(Math.min(gallery.length, 1 + Math.round(q * (gallery.length - 1)))).padStart(2, '0');
      if (nowEl.textContent !== k) nowEl.textContent = k;
      if (track.scrollLeft > 24) hs.classList.add('swiped');
    };
    track.addEventListener('scroll', () => { if (innerWidth <= 760) requestAnimationFrame(mobileBar); }, { passive: true });
    if ('IntersectionObserver' in window) {
      const nio = new IntersectionObserver(es => es.forEach(e => {
        if (!e.isIntersecting || innerWidth > 760 || M.reduce) return;
        nio.disconnect();
        setTimeout(() => { if (!hs.classList.contains('swiped')) { track.classList.add('nudge'); setTimeout(() => track.classList.remove('nudge'), 1600); } }, 700);
      }), { threshold: .6 });
      nio.observe(track);
    }
    M.track(hs, (_, r) => {
      if (innerWidth <= 760) return;
      const q = M.clamp(-r.top / Math.max(1, r.height - innerHeight), 0, 1);
      track.style.transform = `translate3d(${(-q * (hs._dist || 0)).toFixed(1)}px,0,0)`;
      const k = String(Math.min(gallery.length, 1 + Math.floor(q * gallery.length * .999))).padStart(2, '0');
      if (nowEl.textContent !== k) nowEl.textContent = k;
      bar.style.transform = `scaleX(${q.toFixed(4)})`;
    });
  }

  // 图鉴索引：悬停时照片跟着光标走，带一点惯性和随速度的倾斜
  const fl = $('#catFloat'), idx = $('#catIndex'), ims = $$('img', fl);
  let tx = 0, ty = 0, cx = 0, cy = 0, raf = 0, front = 0;
  const step = () => {
    cx += (tx - cx) * .12; cy += (ty - cy) * .12;
    const rot = Math.max(-10, Math.min(10, (tx - cx) * .06));
    fl.style.transform = `translate3d(${cx.toFixed(1)}px,${cy.toFixed(1)}px,0) translate(-50%,-50%) rotate(${rot.toFixed(2)}deg)`;
    raf = Math.abs(tx - cx) + Math.abs(ty - cy) > .3 ? requestAnimationFrame(step) : 0;
  };
  idx.addEventListener('pointermove', e => {
    const r = idx.getBoundingClientRect(); tx = e.clientX - r.left; ty = e.clientY - r.top;
    if (!fl.classList.contains('show')) { cx = tx; cy = ty; }
    if (!raf) raf = requestAnimationFrame(step);
  });
  idx.addEventListener('pointerleave', () => fl.classList.remove('show'));
  $$('.r', idx).forEach(r => r.addEventListener('pointerenter', () => {
    if (!r.dataset.img) return;
    const next = ims[1 - front];
    next.src = r.dataset.img; next.classList.add('on'); ims[front].classList.remove('on'); front = 1 - front;
    fl.classList.add('show');
  }));
}

// ───────────────────────── 问答游戏
function startQuiz() {
  const kin = KIN_CARDS.map(k => ({ id: 'k_' + k.id, type: 'kin', format: 'reveal', q: k.q, explain: k.a, plant: k.id }));
  // 题库够 10 道时只出对错题和选择题；亲戚卡（开放式）留给首页翻牌
  const all = (QUIZ.length >= 10 ? [...QUIZ] : [...QUIZ, ...kin]).sort(() => Math.random() - .5);
  const qs = all.slice(0, 10);
  const res = [];
  const el = openArticle(`<div class="a-bar"><div class="page"><button class="back" data-close>${ic('left')}结束</button><span class="mid">植物冷知识问答 · Quiz</span><span class="r" id="qzScore">0 分</span></div><span class="prog"></span></div><div id="qzBox"></div>`);
  const box = $('#qzBox', el);
  const show = i => {
    if (i >= qs.length) return end();
    const q = qs[i], p = plantOf(q.plant);
    const opts = q.format === 'tf' ? ['对', '不对'] : q.format === 'choice' ? q.options : ['我猜到了', '没猜到'];
    const correct = q.format === 'tf' ? (q.answer ? 0 : 1) : q.format === 'choice' ? q.answer : null;
    box.innerHTML = `<div class="qz">
      <div class="qz-img blur">${p && p.photo ? `<div class="ph">${img(p)}</div><div class="tag">${esc(p.cn)}<small>${esc(p.latin)}</small></div>` : `<div class="ph"><div class="noimg">?</div></div>`}</div>
      <div class="qz-body">
        <div class="qz-top"><span class="num">${String(i + 1).padStart(2, '0')}<small> / ${qs.length}</small></span><span class="t">${esc(TYPE_NAME[q.type] || '冷知识')}</span></div>
        <div class="qz-dots">${qs.map((_, k) => `<i class="${res[k] === true ? 'r' : res[k] === false ? 'w' : k === i ? 'c' : ''}"></i>`).join('')}</div>
        <div class="qz-q">${esc(q.q)}</div>
        <div class="qz-opts">${opts.map((o, k) => `<button data-k="${k}"><span class="k">${'ABC'[k]}</span><span>${esc(o)}</span><span class="m"></span></button>`).join('')}</div>
        <div class="qz-ex"></div>
        <div class="qz-nav"></div>
      </div></div>`;
    el.scrollTo({ top: 0 });
    $('.a-bar .prog', el).style.width = (i / qs.length * 100) + '%';
    $$('.qz-opts button', box).forEach(b => b.onclick = () => {
      const k = +b.dataset.k;
      const ok = correct === null ? k === 0 : k === correct;
      res[i] = ok;
      $$('.qz-opts button', box).forEach(x => { x.disabled = true; const kk = +x.dataset.k;
        if (correct !== null && kk === correct) { x.classList.add('right'); x.querySelector('.m').textContent = '正确答案'; }
        if (kk === k && !ok && correct !== null) { x.classList.add('wrong'); x.querySelector('.m').textContent = '你的选择'; } });
      if (correct === null) b.classList.add(ok ? 'right' : 'wrong');
      $('.qz-img', box).classList.remove('blur');
      const ex = $('.qz-ex', box);
      ex.innerHTML = `<b>${correct === null ? '答案' : ok ? '答对了' : '答错了'}</b>${esc(q.explain)}${q.source ? `<span class="src">来源 <a href="${esc(q.source)}" target="_blank" rel="noopener">${esc(host(q.source))}</a></span>` : ''}`;
      requestAnimationFrame(() => ex.classList.add('show'));
      $('#qzScore').textContent = `${res.filter(Boolean).length} 分`;
      $('.qz-nav', box).innerHTML = `<button class="btn ink" id="qzNext">${i + 1 < qs.length ? '下一题' : '看成绩'} ${ic('arrow')}</button>${p ? `<button class="btn out" data-open="${p.id}">读「${esc(p.cn)}」</button>` : ''}`;
      $('#qzNext').onclick = () => show(i + 1); bind($('.qz-nav', box));
    });
  };
  const end = () => {
    const n = res.filter(Boolean).length;
    const verdict = n >= 9 ? '几乎全对。路边的植物大概都认识你。' : n >= 7 ? '很不错，出门散步可以给朋友当讲解员了。' : n >= 4 ? '一半一半。下次路过它们，可以多看两眼。' : '没关系，这些题本来就挺反直觉的。翻翻图鉴，再来一局。';
    $('.a-bar .prog', el).style.width = '100%';
    box.innerHTML = `<div class="page"><div class="qz-end"><span class="kicker spot">本局成绩</span><div class="score">${n}<small> / ${qs.length}</small></div><p class="verdict">${verdict}</p>
      <div class="qz-nav"><button class="btn ink" id="qzAgain">再来一局 ${ic('turn')}</button><button class="btn out" data-close2>回到首页</button></div>
      <div class="qz-list">${qs.map((q, k) => `<div class="${res[k] ? 'r' : 'w'}"><b>${res[k] ? '✓' : '✗'}</b><span>${esc(q.q)}</span></div>`).join('')}</div></div></div>`;
    $('#qzAgain').onclick = () => { closeArticle(el); startQuiz(); };
    $('[data-close2]', box).onclick = () => back(el);
  };
  show(0);
}

// ───────────────────────── 图鉴
const atlas = { cat: 'all', q: '', f: new Set(), view: 'grid' };
const FILTERS = [['season', '当季'], ['home', '适合家养'], ['got', '已遇见'], ['not', '未遇见']];
function atlasList() {
  const m = today().getMonth() + 1, q = atlas.q.toLowerCase();
  return PLANTS.filter(p => (atlas.cat === 'all' || p.cat === atlas.cat)
    && (!q || [p.cn, p.latin, p.family, p.id, ...(p.alias || [])].some(s => s && s.toLowerCase().includes(q)))
    && (!atlas.f.has('season') || inSeason(p, m)) && (!atlas.f.has('home') || p.home)
    && (!atlas.f.has('got') || S.collected[p.id]) && (!atlas.f.has('not') || !S.collected[p.id]));
}
function renderAtlas() {
  const got = Object.keys(S.collected).length;
  $('#v-atlas').innerHTML = `
    <div class="ph-head rv"><div><span class="kicker spot">The index</span><h1 data-r="chars">图鉴</h1></div>
      <div><p class="deck">收录 ${PLANTS.length} 种植物，分为${CATS.map(c => c.name).join('、')}八个部分。你已遇见其中 ${got} 种。</p>
        <label class="uline">${ic('search')}<input id="atlasQ" placeholder="搜索中文名、别名、学名或科名" value="${esc(atlas.q)}" autocomplete="off"></label></div></div>
    <div class="bar-f">
      <div class="tabs">${[{ id: 'all', name: '全部' }, ...CATS].map(c => `<button class="${atlas.cat === c.id ? 'on' : ''}" data-c="${c.id}">${c.name}<sup>${c.id === 'all' ? PLANTS.length : PLANTS.filter(p => p.cat === c.id).length}</sup></button>`).join('')}</div>
      <span class="sep"></span>
      <div class="toggles">${FILTERS.map(([k, n]) => `<button class="tg ${atlas.f.has(k) ? 'on' : ''}" data-f="${k}">${n}</button>`).join('')}</div>
      <span class="sep"></span>
      <div class="toggles"><button class="tg ${atlas.view === 'grid' ? 'on' : ''}" data-v="grid">图片</button><button class="tg ${atlas.view === 'list' ? 'on' : ''}" data-v="list">索引</button></div>
      <span class="cnt" id="atlasN"></span>
    </div>
    <div id="atlasBody"></div>`;
  const v = $('#v-atlas');
  $$('[data-c]', v).forEach(b => b.onclick = () => { atlas.cat = b.dataset.c; renderAtlas(); });
  $$('[data-f]', v).forEach(b => b.onclick = () => { const k = b.dataset.f; atlas.f.has(k) ? atlas.f.delete(k) : atlas.f.add(k); if (k === 'got') atlas.f.delete('not'); if (k === 'not') atlas.f.delete('got'); renderAtlas(); });
  $$('[data-v]', v).forEach(b => b.onclick = () => { atlas.view = b.dataset.v; renderAtlas(); });
  $('#atlasQ').oninput = e => { atlas.q = e.target.value.trim(); renderAtlasBody(); };
  const on = $('.tabs .on', v); if (on) on.parentNode.parentNode.scrollLeft = on.offsetLeft - 20;
  renderAtlasBody();
}
function renderAtlasBody() {
  const list = atlasList();
  $('#atlasN').textContent = `${list.length} species`;
  const body = $('#atlasBody');
  if (!list.length) { body.innerHTML = `<div class="nores">没有找到"${esc(atlas.q)}"<small>换个名字试试。遇见了也可以拍下来，记一页手记。</small></div>`; return; }
  body.innerHTML = atlas.view === 'grid'
    ? `<div class="grid4">${list.map((p, i) => item(p, `${esc(p.family)} · ${catOf(p.cat).name}`).replace('class="item', `style="animation-delay:${Math.min(i, 12) * 30}ms" class="item`)).join('')}</div>`
    : `<table class="tbl"><thead><tr><th>编号</th><th></th><th>中文名</th><th>学名</th><th class="hide-m">科</th><th class="hide-m">分类</th><th class="hide-m">观赏期</th><th class="hide-m">状态</th></tr></thead><tbody>
      ${list.map(p => `<tr class="rw" data-open="${p.id}"><td class="t-no">${String(PLANTS.indexOf(p) + 1).padStart(3, '0')}</td><td><div class="ph t-img">${img(p)}</div></td>
        <td class="t-cn">${esc(p.cn)}</td><td class="latin">${esc(p.latin)}</td><td class="hide-m">${esc(p.family)}</td><td class="hide-m">${catOf(p.cat).name}</td>
        <td class="hide-m">${p.season ? `${esc(p.season.type)} ${monthsLabel(p.season.months)}` : '—'}</td><td class="hide-m" style="color:var(--spot)">${S.collected[p.id] ? dot(S.collected[p.id].date) + ' 遇见' : ''}</td></tr>`).join('')}</tbody></table>`;
  bind(body); reveal(body);
}

// ───────────────────────── 花历
const cal = { m: today().getMonth() + 1, type: '花期' };
function renderCalendar() {
  const now = today(), nm = now.getMonth() + 1, m = cal.m, y = now.getFullYear();
  const ps = PLANTS.filter(p => inSeason(p, m));
  const groups = ['花期', '叶色', '果期', '其他'].map(t => [t, ps.filter(p => typeKey(p.season.type) === t)]).filter(g => g[1].length);
  const terms = termList(y).filter(t => t.m === m);
  const curTerm = solar(now).cur;
  const seasonalAll = PLANTS.filter(p => p.season && p.season.months && p.season.months.length && (cal.type === 'all' || typeKey(p.season.type) === cal.type))
    .sort((a, b) => a.season.months[0] - b.season.months[0] || a.season.months.length - b.season.months.length);
  const counts = Array.from({ length: 12 }, (_, i) => PLANTS.filter(p => inSeason(p, i + 1)).length);
  const hxDates = Object.fromEntries(termList(y).map(t => [t.n, `${t.m}.${String(t.d).padStart(2, '0')}`]));

  $('#v-calendar').innerHTML = `
    <div class="ph-head rv"><div><span class="kicker spot">The almanac</span><h1 data-r="chars">花历</h1></div>
      <p class="deck">一年十二个月，城市里什么时候看什么。观赏期按长江中下游的物候整理，其他地区会提前或推后几周。</p></div>
    <div class="cal-sel"><div class="months12">${counts.map((n, i) => `<button data-m="${i + 1}" class="${i + 1 === nm ? 'now' : ''} ${i + 1 === m ? 'sel' : ''}"><div class="m">${i + 1}</div><div class="cn">${MONTH_CN[i]}</div><div class="c">${n} 种</div></button>`).join('')}</div></div>

    <div class="cal-spread">
      <aside class="cal-left">
        <div class="big">${MONTH_CN[m - 1]}</div>
        <div class="en">${MONTH_EN[m - 1]}${m === nm ? ' · 本月' : ''}</div>
        <div class="terms">${terms.map(t => `<div><b>${t.n}</b><span>${t.m}月${t.d}日前后</span></div>`).join('')}</div>
        <p class="sumline">这个月有 ${ps.length} 种植物正当时${groups.length ? '：' + groups.map(([t, l]) => `${t === '其他' ? '其他观赏' : t} ${l.length} 种`).join('，') : ''}。</p>
        ${terms.some(t => HUAXIN[t.n]) ? `<div class="huaxin"><span class="kicker">花信风</span>${terms.filter(t => HUAXIN[t.n]).map(t => `<div class="row"><b>${t.n}</b>${HUAXIN[t.n].map(([f, id], k) => `<span><small>${['一候', '二候', '三候'][k]}</small>${id && plantOf(id) ? `<button data-open="${id}">${f}</button>` : `<em>${f}</em>`}</span>`).join('')}</div>`).join('')}</div>` : ''}
      </aside>
      <div>${groups.length ? groups.map(([t, l]) => `<div class="grp"><div class="grp-h"><h3>${t === '其他' ? '其他观赏' : t}</h3><span>${l.length} species</span></div>
        <div class="grid3">${l.map(p => item(p, `${esc(p.season.type)} · ${monthsLabel(p.season.months)}`)).join('')}</div></div>`).join('')
        : `<div class="nores">这个月图鉴里还没有标注观赏期的植物</div>`}</div>
    </div>

    <section class="chap">
      <div class="chap-h"><div><span class="n">Calendar</span><h2>全年花历</h2></div>
        <div class="deck"><div class="legend">${['花期', '叶色', '果期', '其他'].map(t => `<span><i style="background:${TYPE_COLOR[t]}"></i>${t === '其他' ? '其他观赏' : t}</span>`).join('')}</div>
        <div class="toggles" style="margin-top:16px">${['all', '花期', '叶色', '果期', '其他'].map(t => `<button class="tg ${cal.type === t ? 'on' : ''}" data-t="${t}">${t === 'all' ? '全部' : t === '其他' ? '其他观赏' : t}</button>`).join('')}</div></div></div>
      <div class="tl-wrap"><div class="tl">
        <div class="tl-head"><span></span>${Array.from({ length: 12 }, (_, i) => `<span class="${i + 1 === nm ? 'now' : ''}">${i + 1}</span>`).join('')}</div>
        ${seasonalAll.map(p => { const ms = p.season.months, col = TYPE_COLOR[typeKey(p.season.type)];
          return `<div class="tl-row" data-open="${p.id}"><div class="tl-name">${p.photo ? `<img src="${p.photo.src}" alt="" loading="lazy">` : `<div class="noimg">${esc(p.cn[0])}</div>`}<b>${esc(p.cn)}</b><small>${esc(p.season.type)}</small></div>
            ${Array.from({ length: 12 }, (_, i) => { const mm = i + 1, on = ms.includes(mm); const prev = ms.includes(mm === 1 ? 12 : mm - 1), next = ms.includes(mm === 12 ? 1 : mm + 1);
              return `<div class="c ${mm === nm ? 'now' : ''}">${on ? `<i class="${prev ? '' : 's'} ${next ? '' : 'e'}" style="background:${col}"></i>` : ''}</div>`; }).join('')}</div>`; }).join('')}
      </div></div>
    </section>

    <section class="chap">
      <div class="chap-h"><div><span class="n">Folk almanac</span><h2>二十四番花信风</h2></div>
        <div class="deck">民间把小寒到谷雨这八个节气分成二十四候，每候配一种应时开的花，从梅花开始，到楝花结束。楝花开过，春天的花事就算告一段落。这份花信按江南物候排列。</div></div>
      <div class="hx-table">${Object.entries(HUAXIN).map(([t, fs]) => `<div class="col ${t === curTerm ? 'cur' : ''}"><div class="term">${t}</div><div class="dt">${hxDates[t] || ''}</div>
        <ol>${fs.map(([f, id], k) => `<li><small>${['一候', '二候', '三候'][k]}</small>${id && plantOf(id) ? `<button data-open="${id}">${f}</button>` : f}</li>`).join('')}</ol></div>`).join('')}</div>
    </section>`;
  const v = $('#v-calendar'); bind(v); reveal(v);
  $$('[data-m]', v).forEach(b => b.onclick = () => { cal.m = +b.dataset.m; const y0 = scrollY; renderCalendar(); window.scrollTo({ top: y0 }); });
  $$('[data-t]', v).forEach(b => b.onclick = () => { cal.type = b.dataset.t; const y0 = scrollY; renderCalendar(); window.scrollTo({ top: y0 }); });
}

// ───────────────────────── 文章：植物详情
const FACT_N = ['一', '二', '三', '四', '五'];
function careHTML(p) {
  const lv = (n, words) => `<div class="lv">${[1, 2, 3].map(i => `<i class="${i <= n ? 'f' : ''}"></i>`).join('')}</div><b>${words[n - 1]}</b>`;
  return `<section class="a-sec"><span class="kicker">养护档案</span><div class="care3">
    <div><small>光照</small>${lv(p.care.light, ['耐阴', '散射光', '要晒太阳'])}</div>
    <div><small>浇水</small>${lv(p.care.water, ['很少', '见干见湿', '爱喝水'])}</div>
    <div><small>难度</small>${lv(p.care.diff, ['新手友好', '要点心思', '有挑战'])}</div></div>
    <p class="body-p">${esc(p.care.tip)}</p></section>`;
}
const factsHTML = (facts, title) => `<section class="a-sec"><span class="kicker">${title || `关于它的${FACT_N[facts.length - 1] || facts.length}件事`}</span>
  ${facts.map((f, i) => `<div class="fact"><span class="n">${i + 1}</span><p>${esc(f)}</p></div>`).join('')}</section>`;
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
const aBar = (mid, r) => `<div class="a-bar"><div class="page"><button class="back" data-close>${ic('left')}返回</button><span class="mid">${mid}</span><span class="r">${r}</span></div><span class="prog"></span></div>`;

function openDetail(id) {
  const p = plantOf(id); if (!p) return;
  const c = catOf(p.cat), col = S.collected[id], m = today().getMonth() + 1;
  const owned = S.garden.some(g => g.plantId === id && (g.status || 'growing') === 'growing');
  const kin = ((p.kin && p.kin.ids) || []).map(plantOf).filter(Boolean);
  const el = openArticle(`
    ${aBar(`图鉴 · ${NO(p)}`, c.en)}
    <div class="page">
      <div class="opener">
        <figure class="o-img bleed-l sr"><div class="ph">${img(p)}</div>${credit(p)}</figure>
        <div class="txt">
          <span class="kicker spot">${c.name} · ${esc(p.family)}</span>
          <h1 data-r="chars">${esc(p.cn)}</h1>
          <div class="latin">${esc(p.latin)}</div>
          ${p.alias && p.alias.length ? `<div class="alias">也叫 ${p.alias.map(esc).join('、')}</div>` : ''}
          <div class="byline"><span>${NO(p)}</span><span>${RARITY[p.rarity] ? RARITY[p.rarity].name : ''}</span><span>${p.season ? esc(p.season.type) + ' ' + monthsLabel(p.season.months) : '全年可见'}</span></div>
          <span class="lead-label">它的自我介绍</span>
          <p class="lead">${esc(p.persona)}</p>
        </div>
      </div>
      <div class="a-body">
        <aside class="a-aside"><div class="dossier">
          <div><small>学名</small><b class="latin">${esc(p.latin)}</b></div>
          <div><small>科</small><b>${esc(p.family)}</b></div>
          ${p.origin ? `<div><small>原产</small><b>${esc(p.origin)}</b></div>` : ''}
          <div><small>${p.season ? esc(p.season.type) : '观赏期'}</small><b>${p.season ? monthsLabel(p.season.months) : '全年'}</b></div>
          <div><small>稀有度</small><b>${RARITY[p.rarity] ? RARITY[p.rarity].name : '—'}</b></div>
          <div><small>家里能养吗</small><b>${p.home && p.care ? ['可以，新手友好', '可以，要点心思', '可以，有挑战'][p.care.diff - 1] : '不太适合'}</b></div>
          ${col ? `<div><small>我的记录</small><b style="color:var(--spot)">${fmt(col.date)} 遇见${col.place ? ' · ' + esc(col.place) : ''}</b></div>` : ''}
        </div></aside>
        <div class="a-main">
          ${factsHTML(p.facts)}
          ${p.poem ? `<div class="pull"><p>${clauses(p.poem.line).map(t => `<span class="cl">${esc(t)}</span>`).join('')}</p><cite>—— ${esc(p.poem.src)}</cite></div>` : ''}
          ${p.season ? `<section class="a-sec" style="margin-top:72px"><span class="kicker">${esc(p.season.type)} · ${monthsLabel(p.season.months)}</span>
            <div class="yr">${Array.from({ length: 12 }, (_, i) => `<span class="${p.season.months.includes(i + 1) ? 'on' : ''} ${i + 1 === m ? 'now' : ''}">${i + 1}<i></i></span>`).join('')}</div></section>` : ''}
          ${p.home && p.care ? careHTML(p) : ''}
          ${p.kin && p.kin.text ? `<section class="a-sec"><span class="kicker">亲戚关系</span><p class="body-p">${esc(p.kin.text)}</p>
            ${kin.length ? `<div class="kin-cards">${kin.map(k => item(k, esc(k.family))).join('')}</div>` : ''}</section>` : ''}
          ${p.sources && p.sources.length ? `<div class="sources">资料来源　${p.sources.slice(0, 6).map(u => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(host(u))}</a>`).join('')}</div>` : ''}
          <div style="height:90px"></div>
        </div>
      </div>
    </div>
    <div class="a-actions">
      <button class="btn ${col ? 'done' : 'ink'}" data-meet>${col ? ic('check') + '已遇见' : ic('pin') + '我遇见过它'}</button>
      <button class="btn ${owned ? 'done' : 'out'}" data-own>${owned ? ic('check') + '正在养' : ic('pot') + '我也在养'}</button>
    </div>`);
  bind(el);
  $('[data-meet]', el).onclick = () => col ? toast(`${fmt(col.date)} 第一次遇见 <b>${esc(p.cn)}</b>`) : meetSheet(p, () => { closeArticle(el); openDetail(id); });
  const own = $('[data-own]', el);
  if (own) own.onclick = () => owned ? (closeAll(), mine.f = 'growing', go('mine')) : addToGarden(p.id, () => { closeArticle(el); openDetail(id); });
}

function meetSheet(p, after) {
  const sh = openSheet(`<h2>在哪儿遇见了${esc(p.cn)}？</h2><p>记下地点，遇见手记里会多一页。想放自己拍的照片，可以用「记一次遇见」。</p>
    <div class="field"><label>地点（选填）</label><input id="mPlace" placeholder="比如：小区门口、公司楼下、西湖边"></div>
    <div class="field"><label>一句话（选填）</label><input id="mNote" placeholder="比如：叶子黄透了"></div>
    <button class="btn ink" id="mOk">${ic('pin')}记下这次遇见</button>`);
  $('#mOk', sh).onclick = () => {
    record({ plantId: p.id, name: p.cn, latin: p.latin, family: p.family, cat: p.cat, place: $('#mPlace', sh).value.trim(), note: $('#mNote', sh).value.trim() });
    closeSheet(); toast(`点亮了 <b>${esc(p.cn)}</b>`); after && after(); rerender();
  };
}
function record(entry) {
  const date = iso(today());
  const e = Object.assign({ jid: Date.now().toString(36), date }, entry);
  S.journal.unshift(e);
  if (e.plantId && !S.collected[e.plantId]) S.collected[e.plantId] = { date, place: e.place || '' };
  if (!save() && e.photo) { delete e.photo; save(); }
  return e;
}

// ───────────────────────── 我的植物（遇见 / 正在养 / 养过）
const STATUS = { met: '遇见', growing: '正在养', past: '养过' };
const mine = { f: 'all' };
const waterLeft = g => g.every - Math.round((today() - parse(g.last)) / DAY);
const span = (a, b) => Math.max(1, Math.round((parse(b) - parse(a)) / DAY));

function addToGarden(plantId, after, custom = '') {
  const p = plantOf(plantId), every = (p && p.care && p.care.every) || 7, name = p ? p.cn : custom;
  const sh = openSheet(`<h2>正在养${esc(name)}</h2>
    <p>${!p ? `图鉴里还没有它，也可以先养着记下来。默认 ${every} 天提醒一次浇水，可以改。` : p.care ? `按它的习性，默认 ${every} 天提醒一次浇水，可以改。` : `图鉴里还没有它的家养建议，先按 ${every} 天提醒一次浇水，可以改。`}</p>
    <div class="field"><label>昵称</label><input id="gName" value="${esc(name)}"></div>
    <div class="field"><label>几天浇一次</label><input id="gEvery" type="number" min="1" value="${every}"></div>
    <label class="g-pic" id="gPicL"><input type="file" accept="image/*" id="gPic" hidden><span class="g-pic-ph" id="gPicPh">${ic('img')}</span><span><b>配一张自己的照片</b><small>选填 · 不配就用${p && p.photo ? '图鉴照片' : '名字的第一个字'}</small></span></label>
    <button class="btn spot" id="gOk">${ic('pot')}加进「正在养」</button>`);
  let file = null;
  $('#gPic', sh).onchange = e => { file = e.target.files[0] || null; if (file) $('#gPicPh', sh).innerHTML = `<img src="${URL.createObjectURL(file)}" alt="">`; };
  $('#gOk', sh).onclick = async () => {
    const d = iso(today()), gid = Date.now().toString(36);
    const g = { gid, plantId: p ? p.id : null, name: $('#gName', sh).value.trim() || name, every: Math.max(1, +$('#gEvery', sh).value || every), last: d, log: [d], added: d, status: 'growing' };
    if (file) { try { const cv = await loadCanvas(file, 1400); await PHOTOS.put('g:' + gid, await toBlob(cv, .86)); g.pic = true; } catch { toast('照片没存上，先不配图'); } }
    S.garden.push(g); save(); closeSheet(); toast(`<b>${esc(g.name)}</b> 已加进「正在养」`); after && after(); rerender();
  };
}

// 选一种自己在养的植物：图鉴里的全部植物都能搜，适合家养的排前面
function pickHomePlant() {
  const all = [...PLANTS].sort((a, b) => (b.home ? 1 : 0) - (a.home ? 1 : 0));
  const sh = openSheet(`<h2>你在养哪一种？</h2><p>输入名字、别名或学名，适合家养的排在前面。图鉴里没有的，也可以直接用你写的名字加进来。</p>
    <div class="field"><input id="pkQ" placeholder="比如：桂花、龟背竹、Monstera" autocomplete="off"></div>
    <div class="note pk-n" id="pkN"></div><div class="pick" id="pkList"></div>`);
  const draw = q => {
    const k = norm(q);
    const list = k ? all.filter(p => [p.cn, p.latin, ...(p.alias || [])].some(s => norm(s).includes(k))) : all.filter(p => p.home).slice(0, 24);
    const exact = list.some(p => [p.cn, ...(p.alias || [])].some(s => norm(s) === k));
    $('#pkN', sh).innerHTML = (k && !exact ? `<button class="pk-own" id="pkOwn">${ic('plus')}<span>图鉴里${list.length ? '没有完全对上的' : '没有'}，就叫「<b>${esc(q.trim())}</b>」加进来</span></button>` : '')
      + `<span>${k ? (list.length ? `图鉴里找到 ${list.length} 种相近的` : '') : '常见的家养植物'}</span>`;
    const own = $('#pkOwn', sh); if (own) own.onclick = () => addToGarden(null, null, q.trim());
    $('#pkList', sh).innerHTML = list.slice(0, 48).map(p => `<button data-pk="${p.id}">${p.photo ? `<img src="${p.photo.src}" alt="" loading="lazy">` : ''}${esc(p.cn)}${p.home ? '' : '<small class="pk-out">户外为主</small>'}</button>`).join('');
    $$('[data-pk]', sh).forEach(b => b.onclick = () => addToGarden(b.dataset.pk));
  };
  draw(''); const inp = $('#pkQ', sh); inp.oninput = e => draw(e.target.value); setTimeout(() => inp.focus(), 60);
}

function mineCard(g, i) {
  const p = plantOf(g.plantId), start = g.added || (g.log && g.log[0]) || g.last;
  let fig, sub, acts;
  if (g.status !== 'past') {
    const left = waterLeft(g);
    fig = `养了 ${span(start, iso(today()))} 天`;
    sub = `每 ${g.every} 天浇水 · <span class="${left <= 0 ? 'due' : ''}">${left <= 0 ? (left < 0 ? `晚了 ${-left} 天` : '今天该浇了') : `${left} 天后浇水`}</span>`;
    acts = `<div class="card-acts"><button data-w="${g.gid}">${ic('drop', 'style="width:13px;height:13px"')}浇好了</button><button data-end="${g.gid}">不养了</button></div>`;
  } else {
    const end = g.ended || g.last, known = start !== end;
    fig = known ? `养过 · ${dot(start)}–${dot(end)}` : '养过';
    sub = `${known ? `一共养了 ${span(start, end)} 天` : `${ymd(parse(end))} 记下`}${p && p.cn !== g.name ? ' · ' + esc(p.cn) : ''}`;
    acts = `<div class="card-acts"><button data-again="${g.gid}">又养上了</button></div>`;
  }
  return `<div class="item hov sr mc" data-id="${g.gid}" style="transition-delay:${(i % 4) * 60}ms">
    <div class="ph">${gImg(g)}<span class="st st-${g.status === 'past' ? 'past' : 'growing'}">${g.status === 'past' ? '养过' : '正在养'}</span></div>
    <div class="cap"><span class="fig">${fig}</span><h4>${esc(g.name)}</h4><p>${sub}</p>${acts}</div></div>`;
}

// 遇见手记：最新一页做成封面，其余按页码排成目录
const jName = j => j.name || '还不知道名字的植物';
const jStory = j => j.story || j.note || (plantOf(j.plantId) || {}).persona || '';
function journalHTML(J, nos) {
  if (!J.length) return `<section class="jr"><div class="jr-h"><div><span class="kicker spot">Field notes</span><h2>遇见手记</h2></div></div>
    <div class="jr-empty"><p>路上遇见一株植物，拍下来，就是这本手记的第一页。</p><button class="btn ink" data-cam>${ic('cam')}记一次遇见</button></div></section>`;
  const [f, ...rest] = J, fd = parse(f.date);
  return `<section class="jr">
    <div class="jr-h"><div><span class="kicker spot">Field notes</span><h2>遇见手记</h2></div><span class="cnt">${J.length} ${J.length > 1 ? 'pages' : 'page'}</span></div>
    <div class="jr-cover sr" data-j="${f.jid}">
      <div class="ph">${jImg(f, jName(f))}<span class="no"><small>No.</small>${pad3(nos.get(f))}</span></div>
      <div class="t"><span class="kicker">最新一页 · ${ymd(fd)} · ${f.term || solar(fd).cur}</span>
        <h3 class="${f.name ? '' : 'nameless'}">${esc(jName(f))}</h3>${f.latin ? `<div class="latin">${esc(f.latin)}</div>` : ''}
        ${jStory(f) ? `<p>${esc(jStory(f))}</p>` : ''}
        <span class="go">${f.place ? esc(f.place) + ' · ' : ''}翻开这一页 →</span></div>
    </div>
    ${rest.length ? `<div class="jr-grid">${rest.map((j, i) => { const d = parse(j.date); return `<div class="jr-card sr" data-j="${j.jid}" style="transition-delay:${(i % 4) * 60}ms">
      <div class="ph">${jImg(j, jName(j))}<span class="no">${pad3(nos.get(j))}</span></div>
      <div class="cap"><span class="fig">${ymd(d)} · ${j.term || solar(d).cur}</span><h4 class="${j.name ? '' : 'nameless'}">${esc(jName(j))}</h4><p>${esc(j.place || jStory(j))}</p></div></div>`; }).join('')}</div>` : ''}
  </section>`;
}

function renderMine() {
  const G = S.garden.map(g => ({ ...g, status: g.status || 'growing' }));
  const growing = G.filter(g => g.status === 'growing'), past = G.filter(g => g.status === 'past');
  const due = growing.filter(g => waterLeft(g) <= 0);
  const J = [...S.journal].sort(byNewest), nos = new Map([...J].reverse().map((j, i) => [j, i + 1]));
  const counts = { all: J.length + growing.length + past.length, met: J.length, growing: growing.length, past: past.length };
  const got = Object.keys(S.collected).length, f = mine.f;
  const deck = !counts.all ? '遇见的、正在养的、养过的植物，都记在这里。'
    : due.length ? `今天有 ${due.length} 盆等着喝水：${due.map(g => esc(g.name)).join('、')}。`
    : J.length ? `手记已经写到第 ${J.length} 页。` : `正在养的 ${growing.length} 盆今天都喝饱了。`;
  // 一种植物只出现一次：在养的排最前，然后养过的，最后是只遇见过的
  const keyOf = x => x.plantId || 'n:' + (x.name || '').trim();
  const seen = new Set(), sheet = [];
  [...growing, ...past].forEach(g => { const k = keyOf(g); if (!seen.has(k)) { seen.add(k); sheet.push({ g, k: g.status }); } });
  const linked = new Set(G.map(g => g.jid).filter(Boolean));
  J.forEach(j => { const k = keyOf(j); if (linked.has(j.jid) || (j.name && seen.has(k))) return; seen.add(k); sheet.push({ j, k: 'met' }); });
  const csHTML = !sheet.length ? '' : `<section class="cs"><div class="grp-h"><h3>一览</h3><span>${sheet.length} 种 · 在养 ${growing.length} · 养过 ${past.length} · 遇见 ${sheet.filter(x => x.k === 'met').length}</span></div>
    <div class="cs-grid">${sheet.map(({ g, j, k }) => `<button class="cs-i cs-${k}" ${g ? `data-g="${g.gid}"` : `data-csj="${j.jid}"`}>
      <span class="ph">${g ? gImg(g) : jImg(j, jName(j))}</span><span class="cs-n">${esc(g ? g.name : jName(j))}</span><span class="cs-k">${{ growing: '在养', past: '养过', met: '遇见' }[k]}</span></button>`).join('')}</div></section>`;
  const gridSec = (title, en, list) => `<section class="mine-sec"><div class="grp-h"><h3>${title}</h3><span>${list.length} ${en}</span></div><div class="grid4">${list.map(mineCard).join('')}</div></section>`;

  $('#v-mine').innerHTML = `
    <div class="ph-head rv"><div><span class="kicker spot">My plants</span><h1 data-r="chars">我的植物</h1></div>
      <div><p class="deck">${deck}</p>
        <div style="display:flex;gap:10px;margin-top:20px;flex-wrap:wrap"><button class="btn ink" data-cam>${ic('cam')}记一次遇见</button><button class="btn out" id="mAdd">${ic('pot')}我在养…</button></div></div></div>
    <div class="statline"><div><b>${counts.met}</b><span>页遇见手记</span></div><div><b>${counts.growing}</b><span>盆正在养</span></div><div><b>${counts.past}</b><span>种养过</span></div><div><b>${Math.round(got / PLANTS.length * 100)}%</b><span>图鉴完成 · ${got}/${PLANTS.length}</span></div></div>
    ${due.length ? `<section class="due"><div class="grp-h"><h3>今天要浇水</h3><span>${due.length} pots</span></div>
      <div class="g-list">${due.map(g => { const p = plantOf(g.plantId); const left = waterLeft(g);
        return `<div class="gl"><div class="ph" data-g="${g.gid}">${gImg(g)}</div><div><span class="fig">${p ? NO(p) : '图鉴外'}</span><h3>${esc(g.name)}</h3>
          <div class="sp">${p ? esc(p.cn) + ' · ' : ''}每 ${g.every} 天浇水</div><span class="when due">${left < 0 ? `已经晚了 ${-left} 天` : '今天该浇水了'}</span></div>
          <button class="wbtn" data-w="${g.gid}" title="记录一次浇水">${ic('drop')}</button></div>`; }).join('')}</div></section>` : ''}
    <div class="bar-f" style="margin-top:56px"><div class="tabs">${[['all', '全部'], ['met', '遇见手记'], ['growing', '正在养'], ['past', '养过']].map(([k, n]) =>
        `<button class="${f === k ? 'on' : ''}" data-mf="${k}">${n}<sup>${counts[k]}</sup></button>`).join('')}</div></div>
    ${f === 'all' ? csHTML : ''}
    ${f === 'all' || f === 'met' ? journalHTML(J, nos) : ''}
    ${(f === 'all' || f === 'growing') && growing.length ? gridSec('正在养', 'pots', growing) : ''}
    ${(f === 'all' || f === 'past') && past.length ? gridSec('养过', 'plants', past) : ''}
    ${f === 'growing' && !growing.length ? `<div class="nores">还没有在养的植物<small>点「我在养…」把家里的植物加进来。</small></div>` : ''}
    ${f === 'past' && !past.length ? `<div class="nores">这里还空着</div>` : ''}`;

  const v = $('#v-mine'); bind(v); hydrate(v);
  $('#mAdd').onclick = pickHomePlant;
  $$('[data-mf]', v).forEach(b => b.onclick = () => { mine.f = b.dataset.mf; renderMine(); reveal(v); });
  $$('[data-j]', v).forEach(el => el.onclick = () => { const j = S.journal.find(x => x.jid === el.dataset.j); if (j) openEntry(j); });
  const findG = id => S.garden.find(x => x.gid === id);
  $$('[data-w]', v).forEach(b => b.onclick = e => { e.stopPropagation(); const g = findG(b.dataset.w);
    g.last = iso(today()); g.log = [...(g.log || []), g.last].slice(-60); save(); toast(`给 <b>${esc(g.name)}</b> 浇好水了`); rerender(); });
  $$('[data-end]', v).forEach(b => b.onclick = e => { e.stopPropagation(); const g = findG(b.dataset.end);
    g.status = 'past'; g.ended = iso(today()); save(); toast(`<b>${esc(g.name)}</b> 移到了「养过」`); rerender(); });
  $$('[data-again]', v).forEach(b => b.onclick = e => { e.stopPropagation(); const g = findG(b.dataset.again);
    g.status = 'growing'; delete g.ended; g.last = iso(today()); save(); toast(`<b>${esc(g.name)}</b> 回到了「正在养」`); rerender(); });
  $$('.mc', v).forEach(el => el.onclick = () => { const g = findG(el.dataset.id); if (g) openGarden(g); });
  $$('[data-g]', v).forEach(el => el.onclick = () => { const g = findG(el.dataset.g); if (g) openGarden(g); });
  $$('[data-csj]', v).forEach(el => el.onclick = () => { const j = S.journal.find(x => x.jid === el.dataset.csj); if (j) openEntry(j); });
}

const RENDER = { home: renderHome, atlas: renderAtlas, calendar: renderCalendar, mine: renderMine };

// ───────────────────────── 设置 / 图片来源
async function openSettings() {
  await refreshSvc();
  const sh = openSheet(`<h2>设置</h2>
    <div class="sec-t">AI 小助手</div>
    ${SVC.public || API ? `<p class="p">看图猜名、遇见笔记和 AI 查询由 DeepSeek 提供。为了控制费用，每人每天可以用 ${SVC.per_ip || 10} 次，每用一项算一次。</p>
      <div class="status-line"><i class="${SVC.remaining ? 'ok' : ''}"></i>${SVC.down ? 'AI 小助手暂时在休息' : `今天还可以用 ${SVC.remaining} 次`}</div>
      <p class="note">照片只会发给 DeepSeek 用来猜名字、写笔记，DeepSeek 不保存。${SY.sid ? '开启同步后，你的手记、照片和植物记录会通过加密连接存到植遇在阿里云上的存储里，只有拿着同步码的设备能读到。' : '没开同步时，你的遇见手记、照片和植物记录只存在这个浏览器里。'}</p>`
    : `<p class="p">AI 功能使用 DeepSeek 的 deepseek-flash，按用量计费。Key 只保存在这台电脑的本地服务里，网页读不到。</p>
      <div class="status-line"><i class="${SVC.configured ? 'ok' : ''}"></i>${!SVC.server ? '没有连上本地服务' : SVC.configured ? (SVC.from_env ? 'AI 已开启（Key 来自系统环境变量）' : 'AI 已开启') : '未配置：AI 功能关闭，记录照常可用'}</div>
      ${SVC.server && !SVC.from_env ? `<div class="field"><label>DEEPSEEK API KEY</label><input id="sKey" type="password" placeholder="${SVC.configured ? '已保存，输入新的可替换' : 'sk-…'}"></div><button class="btn ink" id="sSave">保存</button>` : ''}`}
    <div class="sec-t">多设备同步</div>
    ${syncHTML()}
    <div class="sec-t">体验数据</div>
    <button class="opt" id="sDemo"><span class="oi">${ic('spark')}</span><span><b>载入示例数据</b><small>放几条遇见记录和几盆在养的植物</small></span></button>
    <button class="opt" id="sClear"><span class="oi">${ic('close')}</span><span><b>清空本地数据</b><small>${SY.sid ? '清空这台设备上的记录并停止同步，其他设备不受影响' : '图鉴点亮、遇见手记（含照片）和在养的记录都会清空'}</small></span></button>`);
  bindSync(sh);
  const sv = $('#sSave', sh);
  if (sv) sv.onclick = async () => {
    const key = $('#sKey', sh).value.trim(); if (!key && SVC.configured) return closeSheet();
    try { const r = await fetch(API + '/api/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ apiKey: key }) }); SVC = { ...SVC, ...(await r.json()) }; }
    catch { return toast('保存失败，本地服务没有响应'); }
    $('#svcDot').classList.toggle('ok', SVC.configured); closeSheet(); toast(SVC.configured ? '已保存，<b>AI</b> 已开启' : '已清除 Key');
  };
  $('#sDemo', sh).onclick = () => { loadSample(); closeSheet(); toast('示例数据已载入'); rerender(); };
  $('#sClear', sh).onclick = () => { if (confirm('确定清空图鉴点亮、遇见手记和在养的植物？照片也会一起删掉。')) { S.journal.forEach(j => j.pic && PHOTOS.del(j.jid)); S.garden.forEach(g => g.pic && PHOTOS.del('g:' + g.gid)); stopSync(); S = blank(); save(); closeSheet(); rerender(); toast('已清空'); } };
}
function loadSample() {
  const t = today(), ago = n => iso(new Date(t - n * DAY));
  const add = (id, n, place, note) => { const p = plantOf(id); if (!p) return; S.journal.push({ jid: id + n, plantId: id, name: p.cn, latin: p.latin, family: p.family, cat: p.cat, date: ago(n), place, note }); if (!S.collected[id]) S.collected[id] = { date: ago(n), place }; };
  add('ginkgo', 4, '小区门口', '一夜之间全黄了'); add('maple', 11, '公园湖边', ''); add('camphor', 20, '上班路上', '');
  add('osmanthus', 48, '楼下花坛', '先闻到香味才找到它'); add('dandelion', 30, '河边草地', ''); add('lotus', 120, '西湖', '');
  S.journal.sort((a, b) => b.date.localeCompare(a.date));
  const g = (id, name, every, n, since) => { if (plantOf(id) && !S.garden.some(x => x.plantId === id)) S.garden.push({ gid: id + 'g', plantId: id, name, every, last: ago(n), log: [ago(n)], added: ago(since), status: 'growing' }); };
  g('monstera', '大叶子', 7, 5, 210); g('snake', '老虎', 21, 9, 380); g('basil', '意面专用', 2, 2, 45);
  if (!S.garden.some(x => x.plantId === 'jade')) S.garden.push({ gid: 'jadeg', plantId: 'jade', name: '玉树', every: 14, last: ago(70), log: [ago(70)], added: ago(260), ended: ago(70), status: 'past' });
  save();
}
function openCredits() {
  openSheet(`<h2>图片来源</h2><p>所有植物照片来自 Wikimedia Commons，按各自的知识共享（CC）许可或公有领域使用；点作者名看原图，点许可名称看许可原文。</p>
    <div class="credits-list">${PLANTS.filter(p => p.photo).map(p => `${esc(p.cn)}：<a href="${esc(p.photo.page)}" target="_blank" rel="noopener">${esc(p.photo.author || '未署名')}</a> · ${licHtml(p.photo.license)}`).join('<br>')}</div>`);
}

// ───────────────────────── 照片仓库（IndexedDB：空间比 localStorage 大得多，原图也存得下）
const PHOTOS = (() => {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    if (!window.indexedDB) return rej(new Error('no indexedDB'));
    const r = indexedDB.open('zhiyu-photos', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('p');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const run = (mode, fn) => open().then(db => new Promise((res, rej) => {
    const t = db.transaction('p', mode), q = fn(t.objectStore('p'));
    t.oncomplete = () => res(q.result); t.onerror = t.onabort = () => rej(t.error);
  }));
  const urls = {};
  const forget = k => { if (urls[k]) URL.revokeObjectURL(urls[k]); delete urls[k]; };
  return {
    put: (k, blob) => run('readwrite', s => s.put(blob, k)).then(() => { forget(k); urls[k] = URL.createObjectURL(blob); }),
    url: k => urls[k] ? Promise.resolve(urls[k]) : run('readonly', s => s.get(k)).then(b => b ? (urls[k] = URL.createObjectURL(b)) : ''),
    cached: k => urls[k] || '',
    del: k => run('readwrite', s => s.delete(k)).then(() => forget(k)).catch(() => {}),
    blob: k => run('readonly', s => s.get(k)),
  };
})();
// ───────────────────────── 多设备同步（扫码配对，不用注册）
// 每条遇见手记、每盆植物各自带一个修改时间 u；两边合并时同一条取较新的，删掉的留一个删除记号。
const fp = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
const itemsOf = st => [...(st.journal || []).map(j => ['j:' + j.jid, j]), ...(st.garden || []).map(g => ['g:' + g.gid, g])];
const printOf = it => { const { u, ...rest } = it; return fp(JSON.stringify(rest)); };
function stamp() {
  if (!SY.sid) return;
  const now = Date.now(), prev = SY.snap || {}, next = {};
  itemsOf(S).forEach(([id, it]) => { const h = printOf(it); if (prev[id] ? prev[id] !== h : !it.u) it.u = now; next[id] = h; });
  Object.keys(prev).forEach(id => { if (!(id in next)) (S.del = S.del || {})[id] = now; });
  SY.snap = next; sySave();
}
const reSnap = () => { SY.snap = Object.fromEntries(itemsOf(S).map(([id, it]) => [id, printOf(it)])); sySave(); };
function mergeState(a, b) {
  const del = { ...(b.del || {}) };
  Object.entries(a.del || {}).forEach(([k, t]) => { del[k] = Math.max(del[k] || 0, t); });
  const list = (la, lb, idk, pre) => {
    const m = new Map();
    [...(lb || []), ...(la || [])].forEach(it => { const o = m.get(it[idk]); if (!o || (it.u || 0) >= (o.u || 0)) m.set(it[idk], it); });
    return [...m.values()].filter(it => !(del[pre + it[idk]] && del[pre + it[idk]] >= (it.u || 0)));
  };
  const collected = { ...(b.collected || {}) };
  Object.entries(a.collected || {}).forEach(([k, v]) => { const o = collected[k]; if (!o || (v.date || '') < (o.date || '')) collected[k] = v; });
  return { ...b, ...a, del, collected, journal: list(a.journal, b.journal, 'jid', 'j:').sort(byNewest), garden: list(a.garden, b.garden, 'gid', 'g:') };
}
async function syPost(path, body) {
  const res = await fetch(API + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sid: SY.sid, ...body }) });
  if (!res.ok) { let m = ''; try { m = (await res.json()).message; } catch {} throw new Error(m || `同步服务没有响应（${res.status}）`); }
  return res;
}
const blobB64 = b => new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(',')[1]); fr.onerror = no; fr.readAsDataURL(b); });
let syBusy = null, syAgain = false, syTimer = 0;
function syncSoon(ms = 2500) { if (!SY.sid) return; clearTimeout(syTimer); syTimer = setTimeout(() => syncNow(), ms); }
function syncNow(loud = false) {
  if (!SY.sid) return Promise.resolve();
  if (syBusy) { syAgain = true; return syBusy; }
  syBusy = (async () => {
    try {
      stamp();
      const remote = (await (await syPost('/api/sync/get', {})).json()).state;
      const before = JSON.stringify(S), had = itemsOf(S);
      if (remote) S = mergeState(S, remote);
      // 别的设备删掉的记录，本机的照片也一起删
      const left = new Set(itemsOf(S).map(([id]) => id));
      had.forEach(([id, it]) => { if (!left.has(id) && it.pic) PHOTOS.del(id[0] === 'j' ? it.jid : 'g:' + it.gid); });
      reSnap(); writeLocal();
      const now = JSON.stringify(S);
      if (!remote || JSON.stringify(remote) !== now) await syPost('/api/sync/put', { state: S });
      SY.at = Date.now(); SY.err = ''; sySave();
      if (now !== before) rerender();
      await syncPhotos();
      if (loud) toast('已同步');
    } catch (e) { SY.err = e.message || '同步失败'; sySave(); if (loud) toast(esc(SY.err)); }
    finally { syBusy = null; drawSync(); if (syAgain) { syAgain = false; syncSoon(800); } }
  })();
  return syBusy;
}
// 照片：本机有、云端还没有的上传；记录里有、本机没有的下载
async function syncPhotos() {
  const keys = [...S.journal.filter(j => j.pic).map(j => j.jid), ...S.garden.filter(g => g.pic).map(g => 'g:' + g.gid)];
  SY.up = SY.up || {}; let got = 0;
  for (const k of keys) {
    if (SY.up[k] || !SY.sid) continue;
    const b = await PHOTOS.blob(k).catch(() => null);
    if (b) await syPost('/api/sync/photo/put', { key: k, image: await blobB64(b) });
    else {
      const res = await fetch(API + '/api/sync/photo/get', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sid: SY.sid, key: k }) });
      if (!res.ok) continue;
      await PHOTOS.put(k, await res.blob()); got++;
    }
    SY.up[k] = 1; sySave();
  }
  if (got) hydrate(document.body);
}
const newSid = () => { const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567', b = crypto.getRandomValues(new Uint8Array(26)); return [...b].map(x => A[x % 32]).join(''); };
const sidFmt = s => s.match(/.{1,4}/g).join(' ');
const sidClean = s => String(s || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
const pairLink = () => `${location.origin}${location.pathname}#pair=${SY.sid}`;
function startSync(sid) {
  Object.keys(SY).forEach(k => delete SY[k]);
  SY.sid = sid; SY.snap = {}; SY.up = {}; sySave();
  return syncNow(true);
}
function stopSync() { Object.keys(SY).forEach(k => delete SY[k]); sySave(); clearTimeout(syTimer); }
const ago = t => { const s = (Date.now() - t) / 1000; return s < 60 ? '刚刚' : s < 3600 ? `${Math.floor(s / 60)} 分钟前` : s < 86400 ? `${Math.floor(s / 3600)} 小时前` : `${Math.floor(s / 86400)} 天前`; };
function drawSync() {
  const el = $('#syStat'); if (!el) return;
  const pics = S.journal.filter(j => j.pic).length + S.garden.filter(g => g.pic).length;
  el.innerHTML = `<i class="${SY.err ? '' : 'ok'}"></i>${syBusy ? '正在同步…' : SY.err ? `没同步上：${esc(SY.err)}` : SY.at ? `上次同步 ${ago(SY.at)}` : '还没同步过'}　·　${S.journal.length} 页手记 · ${S.garden.length} 盆植物 · ${pics} 张照片`;
}
function syncHTML() {
  if (!SY.sid) return `<p class="p">手机上记的，电脑上也能看到。不用注册：在一台设备上开启同步，再用另一台设备扫码，两边的手记、照片和在养的植物就会自动保持一致。</p>
    ${!SVC.sync ? `<div class="status-line"><i></i>同步服务还没开通</div>` : `<div class="sy-acts"><button class="btn ink" id="syOn">${ic('turn')}开启同步</button><button class="ul" id="syJoin">已有同步码？输入同步码</button></div>`}`;
  return `<div class="sy-box"><div class="sy-qr">${QR.svg(pairLink())}</div>
      <div class="sy-r"><p class="p">用另一台设备的相机扫这个码；电脑上没有相机的话，在电脑的设置里输入下面的同步码。</p>
        <code class="sy-code">${sidFmt(SY.sid)}</code>
        <div class="status-line" id="syStat"></div>
        <div class="sy-acts"><button class="ul" id="syNow">立即同步</button><button class="ul" id="syCopy">复制同步链接</button><button class="ul" id="syOff">这台设备停止同步</button></div></div></div>
    <p class="note">同步码就是钥匙：拿到它的人能看到和修改你的记录，只在自己的设备之间用，别发给别人。</p>`;
}
function bindSync(sh) {
  const on = $('#syOn', sh), join = $('#syJoin', sh), now = $('#syNow', sh), copy = $('#syCopy', sh), off = $('#syOff', sh);
  if (on) on.onclick = async () => { on.disabled = true; await startSync(newSid()); openSettings(); };
  if (join) join.onclick = () => joinSheet();
  if (now) now.onclick = () => syncNow(true);
  if (copy) copy.onclick = async () => { try { await navigator.clipboard.writeText(pairLink()); toast('同步链接已复制，在另一台设备上打开'); } catch { toast('复制失败，可以手动输入同步码'); } };
  if (off) off.onclick = () => { if (confirm('这台设备停止同步？本机的记录会留着，其他设备不受影响。')) { stopSync(); openSettings(); toast('这台设备已停止同步'); } };
  drawSync();
}
function joinSheet(code = '') {
  const sh = openSheet(`<h2>输入同步码</h2><p>在已经开启同步的那台设备上，打开「设置 → 多设备同步」，就能看到 26 位同步码。</p>
    <div class="field"><label>同步码</label><input id="syIn" value="${esc(code)}" placeholder="ABCD EFGH …" autocomplete="off" autocapitalize="characters" spellcheck="false"></div>
    <p class="note" id="syMsg">这台设备上已有的记录不会丢，会和另一台设备的合在一起。</p>
    <button class="btn ink" id="syGo">${ic('turn')}加入同步</button>`);
  $('#syGo', sh).onclick = async () => {
    const sid = sidClean($('#syIn', sh).value);
    if (sid.length !== 26) { $('#syMsg', sh).textContent = `同步码是 26 位，现在是 ${sid.length} 位，再核对一下。`; return; }
    $('#syGo', sh).disabled = true; $('#syMsg', sh).textContent = '正在连接…';
    await startSync(sid);
    if (SY.err) { $('#syMsg', sh).textContent = SY.err; $('#syGo', sh).disabled = false; stopSync(); return; }
    closeSheet(); toast(`已加入同步 · ${S.journal.length} 页手记、${S.garden.length} 盆植物`);
  };
}
// 扫码打开的链接带着 #pair=同步码
const PAIR = (() => { const m = location.hash.match(/pair=([A-Za-z2-7]{26})/); if (m) history.replaceState(null, '', location.pathname + location.search); return m ? sidClean(m[1]) : ''; })();
function askPair() {
  if (!PAIR) return;
  if (SY.sid === PAIR) return toast('这台设备已经在同步了');
  const sh = openSheet(`<h2>把这台设备加入同步？</h2>
    <p>加入后，这台设备和另一台设备上的遇见手记、照片、在养的植物会合在一起，以后自动保持一致。${SY.sid ? '这台设备现在用的是另一个同步码，加入后会换成新的。' : ''}</p>
    <button class="btn ink" id="pjGo">${ic('turn')}加入同步</button><button class="btn out" id="pjNo" style="margin-top:10px">先不了</button>`);
  $('#pjNo', sh).onclick = closeSheet;
  $('#pjGo', sh).onclick = async () => { $('#pjGo', sh).disabled = true; await startSync(PAIR); closeSheet();
    toast(SY.err ? esc(SY.err) : `已加入同步 · ${S.journal.length} 页手记、${S.garden.length} 盆植物`); if (SY.err) stopSync(); };
}
addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncSoon(300); });
setInterval(() => { if (document.visibilityState === 'visible') syncSoon(0); }, 90000);

const pad3 = n => String(n).padStart(3, '0');
const ymd = d => `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
const jPhoto = j => j.photo || (j.pic ? PHOTOS.cached(j.jid) : '');
// 遇见记录的照片：自己拍的优先，IndexedDB 里的异步取出后再填进 <img>
const jImg = (j, alt = '') => {
  if (!j.photo && !j.pic) return plantOf(j.plantId) ? img(plantOf(j.plantId)) : `<div class="noimg">${esc((j.name || '?')[0])}</div>`;
  const src = jPhoto(j);
  return `<span class="lz" style="background:#20261f"><img ${src ? `src="${src}"` : ''} ${!j.photo ? `data-jp="${j.jid}"` : ''} alt="${esc(alt)}" onload="this.classList.add('ok')"></span>`;
};
// 自己存在 IndexedDB 里的照片：先占位，hydrate() 再异步填进去
const ownImg = (key, alt = '') => { const src = PHOTOS.cached(key); return `<span class="lz" style="background:#20261f"><img ${src ? `src="${src}"` : ''} data-jp="${key}" alt="${esc(alt)}" onload="this.classList.add('ok')"></span>`; };
const gJournal = g => g.jid && S.journal.find(j => j.jid === g.jid);
const gImg = g => { const j = gJournal(g), p = plantOf(g.plantId);
  return g.pic ? ownImg('g:' + g.gid, g.name) : j && (j.photo || j.pic) ? jImg(j, g.name) : p ? img(p) : `<div class="noimg">${esc((g.name || '?')[0])}</div>`; };
// 点开在养的植物：图鉴里有就打开图鉴页，否则打开当初那页遇见手记
function openGarden(g) {
  const p = plantOf(g.plantId), j = gJournal(g), past = g.status === 'past';
  const start = g.added || (g.log && g.log[0]) || g.last, end = g.ended || g.last, left = waterLeft(g);
  const line = past ? (start !== end ? `${ymd(parse(start))} – ${ymd(parse(end))} · 一共养了 ${span(start, end)} 天` : `${ymd(parse(end))} 记下`)
    : `${ymd(parse(start))} 开始养 · 养了 ${span(start, iso(today()))} 天 · ${left <= 0 ? (left < 0 ? `浇水晚了 ${-left} 天` : '今天该浇水了') : `${left} 天后浇水`}`;
  const sh = openSheet(`<div class="gs-h"><div class="ph">${gImg(g)}</div><div><span class="kicker spot">${past ? '养过' : '正在养'}${p ? ' · ' + esc(p.cn) : ' · 图鉴外'}</span><h2>${esc(g.name)}</h2><p>${line}</p></div></div>
    ${past ? '' : `<button class="btn ink" id="gsW">${ic('drop')}浇好了</button>`}
    <div class="sec-t">修改</div>
    <div class="field"><label>昵称</label><input id="gsName" value="${esc(g.name)}" maxlength="30"></div>
    ${past ? '' : `<div class="field"><label>几天浇一次</label><input id="gsEvery" type="number" min="1" value="${g.every}"></div>`}
    <div class="gs-dates"><div class="field"><label>开始养</label><input id="gsAdd" type="date" value="${start}" max="${iso(today())}"></div>
      ${past ? `<div class="field"><label>不养了</label><input id="gsEnd" type="date" value="${end}" max="${iso(today())}"></div>` : ''}</div>
    <button class="btn out" id="gsSave">${ic('check')}保存修改</button>
    <div class="sec-t">更多</div>
    ${p ? `<button class="opt" id="gsP"><span class="oi">${ic('book')}</span><span><b>翻到图鉴这一页</b><small>${esc(p.cn)} · 习性和养护</small></span></button>` : ''}
    ${j ? `<button class="opt" id="gsJ"><span class="oi">${ic('img')}</span><span><b>翻开那页遇见手记</b><small>${ymd(parse(j.date))}${j.place ? ' · ' + esc(j.place) : ''}</small></span></button>` : ''}
    <button class="opt" id="gsMove"><span class="oi">${ic('turn')}</span><span><b>${past ? '又养上了' : '不养了'}</b><small>${past ? '移回「正在养」，从今天开始重新提醒浇水' : '移到「养过」，记下今天是最后一天'}</small></span></button>
    <button class="opt danger" id="gsDel"><span class="oi">${ic('close')}</span><span><b>删除这条记录</b><small>从「${past ? '养过' : '正在养'}」里删掉${g.pic ? '，连同配的照片' : ''}；遇见手记和图鉴点亮都不受影响</small></span></button>`);
  hydrate(sh);
  const done = msg => { save(); closeSheet(); rerender(); toast(msg); };
  if (!past) $('#gsW', sh).onclick = () => { g.last = iso(today()); g.log = [...(g.log || []), g.last].slice(-60); done(`给 <b>${esc(g.name)}</b> 浇好水了`); };
  $('#gsSave', sh).onclick = () => {
    const a = $('#gsAdd', sh).value, e = past ? $('#gsEnd', sh).value : '';
    if (e && a && a > e) { toast('开始养的日子要早于不养的日子'); return; }
    g.name = $('#gsName', sh).value.trim() || g.name;
    if (!past) g.every = Math.max(1, +$('#gsEvery', sh).value || g.every);
    if (a) g.added = a;
    if (e) g.ended = e;
    done('改好了');
  };
  if (p) $('#gsP', sh).onclick = () => { closeSheet(); openDetail(p.id); };
  if (j) $('#gsJ', sh).onclick = () => { closeSheet(); openEntry(j); };
  $('#gsMove', sh).onclick = () => {
    if (past) { g.status = 'growing'; delete g.ended; g.last = iso(today()); done(`<b>${esc(g.name)}</b> 回到了「正在养」`); }
    else { g.status = 'past'; g.ended = iso(today()); done(`<b>${esc(g.name)}</b> 移到了「养过」`); }
  };
  $('#gsDel', sh).onclick = () => {
    if (!confirm(`删除「${g.name}」这条记录？${g.pic ? '配的照片也会一起删掉，' : ''}不能恢复。`)) return;
    S.garden = S.garden.filter(x => x !== g);
    if (g.pic) PHOTOS.del('g:' + g.gid);
    done(`已删除「${esc(g.name)}」`);
  };
}
function hydrate(root) {
  $$('img[data-jp]', root).forEach(im => { if (im.getAttribute('src')) return; PHOTOS.url(im.dataset.jp).then(u => { if (u) im.src = u; }).catch(() => {}); });
}
const byNewest = (a, b) => b.date.localeCompare(a.date) || String(b.jid).localeCompare(String(a.jid));
function entryNo(j) { return [...S.journal].sort(byNewest).reverse().indexOf(j) + 1; }
// 名字 → 图鉴里的植物：中文名、别名、学名都算；「正式名（俗名）」两部分都试
function matchPlant(v) {
  const parts = String(v || '').split(/[（）()、,，\/]/).map(norm).filter(Boolean);
  return parts.length ? PLANTS.find(p => [p.cn, p.latin, ...(p.alias || [])].some(s => parts.includes(norm(s)))) || null : null;
}
// 名字输入框：边输边联想图鉴里的植物
function nameSuggest(inp, sug, onLink) {
  const draw = () => {
    const v = inp.value.trim(), p = matchPlant(v); onLink(p, true);
    const hits = v && !p ? searchPlants(v).hits.slice(0, 5) : [];
    sug.innerHTML = hits.map(({ p }) => `<button type="button" data-s="${p.id}"><span class="ph">${img(p)}</span><b>${esc(p.cn)}</b><i>${esc(p.latin)}</i></button>`).join('');
    $$('[data-s]', sug).forEach(b => b.onclick = () => { const q = plantOf(b.dataset.s); inp.value = q.cn; sug.innerHTML = ''; onLink(q, true); });
  };
  inp.addEventListener('input', draw);
}
const linkHTML = p => p ? `<span class="ph">${img(p)}</span><span><small>已关联图鉴 · ${NO(p)}</small><b>${esc(p.cn)}</b> <i>${esc(p.latin)}</i></span>` : '';

const AI_OK = () => SVC.configured && !SVC.down;
async function postAI(path, body, signal) {
  let r;
  try { r = await fetch(API + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal }); }
  catch (e) { if (signal && signal.aborted) throw e; throw new Error('AI 服务没有响应，稍后再试。'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.message || `AI 服务出错（${r.status}）`);
  if (typeof d._remaining === 'number') SVC.remaining = d._remaining;
  return d;
}
const noteBody = (j, p, image) => ({ name: j.name, latin: j.latin || '', inLibrary: !!p, image, date: j.date, term: j.term, place: j.place || '',
  known: p ? [...(p.facts || []), p.persona].filter(Boolean) : undefined });
const pickInfo = r => ({ family_cn: r.family_cn || '', category: r.category || '', facts: r.facts || [], persona: r.persona || '', kin: r.kin || '', care_tip: r.care_tip || '' });

// ───────────────────────── 记一次遇见：选照片 → 自己填名字（不知道可以让 AI 猜）→ 装订成页
function loadCanvas(src, max) {
  return new Promise((res, rej) => {
    const im = new Image(), url = src instanceof Blob ? URL.createObjectURL(src) : src;
    im.onload = () => {
      const k = Math.min(1, max / Math.max(im.width, im.height)), cv = document.createElement('canvas');
      cv.width = Math.round(im.width * k); cv.height = Math.round(im.height * k);
      cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
      if (src instanceof Blob) URL.revokeObjectURL(url); res(cv);
    };
    im.onerror = () => rej(new Error('图片读取失败'));
    im.src = url;
  });
}
const toBlob = (cv, q) => new Promise(r => cv.toBlob(r, 'image/jpeg', q));
const smallB64 = cv => { const k = Math.min(1, 768 / Math.max(cv.width, cv.height)), c = document.createElement('canvas');
  c.width = Math.round(cv.width * k); c.height = Math.round(cv.height * k); c.getContext('2d').drawImage(cv, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', .8).split(',')[1]; };

function openCamSheet() {
  const sh = openSheet(`<h2>记一次遇见</h2><p>拍下你遇见的植物，或者从相册里选一张，植遇会把它排成手记里的一页。</p>
    <div style="margin-top:14px;border-top:1px solid var(--rule)">
    <button class="opt" id="oCam"><span class="oi">${ic('cam')}</span><span><b>拍一张</b><small>手机上会直接打开相机</small></span></button>
    <button class="opt" id="oLib"><span class="oi">${ic('img')}</span><span><b>从相册选</b><small>以前拍过的植物照片也可以</small></span></button></div>`);
  $('#oCam', sh).onclick = () => $('#fileCam').click();
  $('#oLib', sh).onclick = () => $('#fileLib').click();
}
['#fileCam', '#fileLib'].forEach(s => $(s).onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) { closeSheet(); compose(f); } });

const GUESS_NOTE = '植遇把心思花在记录上，看图认名只是顺手帮你猜一猜。外形相近的品种可能会认混，拿不准的话，可以用微信「扫一扫 → 识物」或「形色」核对一下，再把名字改过来。';
async function compose(file) {
  let cv;
  try { cv = await loadCanvas(file, 1600); } catch { return toast('这张图片打不开，换一张试试'); }
  const big = await toBlob(cv, .86), preview = URL.createObjectURL(big);
  const d = today(), so = solar(d), no = pad3(S.journal.length + 1);
  let picked = null, guessed = false, guessLatin = '';
  const el = openArticle(`${aBar('新的一页 · New entry', 'No. ' + no)}
    <div class="cmp">
      <figure class="cmp-ph"><img src="${preview}" alt=""><figcaption><span>No. ${no}</span><span>${ymd(d)} · ${so.cur}</span></figcaption></figure>
      <div class="cmp-form">
        <span class="kicker spot">遇见手记 · Field notes</span>
        <h1>它叫什么？</h1>
        <p class="cmp-lead">名字由你来定。图鉴里有的植物会自动关联；没有的直接写，不知道也可以先空着。</p>
        <div class="cmp-name"><input id="cName" placeholder="比如：桂花、龟背竹" autocomplete="off"><div class="cmp-sug" id="cSug"></div></div>
        <div class="cmp-link" id="cLink"></div>
        <div id="cGuessBox"></div>
        <div class="field"><label>在哪儿遇见的 · 选填</label><input id="cPlace" placeholder="比如：小区门口、西湖边" maxlength="30"></div>
        <div class="field"><label>写一句 · 选填</label><input id="cNote" placeholder="比如：先闻到香味，才找到它" maxlength="80"></div>
        <div class="cmp-own"><span><b>和它的关系</b><small id="cOwnTip">路上遇见的，只记进遇见手记</small></span>
          <div class="seg" id="cOwn" role="radiogroup">${[['', '只是遇见'], ['growing', '我在养'], ['past', '我养过']].map(([k, n], i) => `<button type="button" role="radio" aria-checked="${!i}" data-own="${k}" class="${i ? '' : 'on'}">${n}</button>`).join('')}</div></div>
      </div>
    </div>
    <div class="a-actions"><button class="btn ink" id="cBind">${ic('book')}装订成页</button></div>`);
  const inp = $('#cName', el), box = $('#cGuessBox', el);
  let own = '';
  const OWN_TIP = { '': '路上遇见的，只记进遇见手记', growing: '同时加进「正在养」，按时提醒浇水', past: '同时记进「养过」，开始和结束的日子之后可以改' };
  $$('[data-own]', el).forEach(b => b.onclick = () => { own = b.dataset.own; $$('[data-own]', el).forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); }); $('#cOwnTip', el).textContent = OWN_TIP[own]; });
  const setLink = (p, manual) => { picked = p; $('#cLink', el).innerHTML = linkHTML(p); if (manual) { guessed = false; guessLatin = ''; $$('[data-g]', box).forEach(x => x.classList.remove('on')); } };
  nameSuggest(inp, $('#cSug', el), setLink);
  const drawGuessBtn = () => {
    if (box.dataset.done) return;
    box.innerHTML = AI_OK() ? `<button class="cmp-guess" id="cGuess">${ic('spark')}不知道它叫什么？让 AI 看图猜一猜</button>`
      : SVC.down ? `<p class="cmp-hint">AI 小助手暂时在休息，名字可以先空着，之后在这一页里随时补上。</p>` : '';
    const g = $('#cGuess', box); if (g) g.onclick = doGuess;
  };
  drawGuessBtn(); refreshSvc().then(drawGuessBtn);
  async function doGuess() {
    box.dataset.done = 1;
    box.innerHTML = `<div class="guess"><span class="ai-loading"><i></i>AI 正在看图…</span></div>`;
    try {
      const r = await postAI('/api/guess', { image: smallB64(cv) });
      const cs = (r.candidates || []).slice(0, 3);
      if (!r.is_plant || !cs.length) { box.innerHTML = `<div class="guess"><p class="g-note">${esc(r.seen || '照片里好像没有看到植物。')}名字可以先空着。</p></div>`; return; }
      box.innerHTML = `<div class="guess"><span class="kicker">AI 的猜测 · 点一下填入</span>
        <div class="gs-list">${cs.map((c, i) => { const p = matchPlant(c.name_cn) || matchPlant(c.name_latin); const [cl] = CONF[c.confidence] || CONF.medium;
          return `<button type="button" data-g="${i}">${p && p.photo ? `<img src="${p.photo.src}" alt="">` : `<span class="g-i">${esc((c.name_cn || '?')[0])}</span>`}<span><b>${esc(c.name_cn)}</b><i>${esc(c.name_latin || '')}</i></span><em class="c-${esc(c.confidence)}">${cl}</em></button>`; }).join('')}</div>
        <p class="g-note">${GUESS_NOTE}</p></div>`;
      $$('[data-g]', box).forEach(b => b.onclick = () => {
        const c = cs[+b.dataset.g], p = matchPlant(c.name_cn) || matchPlant(c.name_latin);
        inp.value = p ? p.cn : c.name_cn; $('#cSug', el).innerHTML = '';
        setLink(p); guessed = true; guessLatin = p ? '' : (c.name_latin || '');
        $$('[data-g]', box).forEach(x => x.classList.toggle('on', x === b));
      });
    } catch (e) { delete box.dataset.done; box.innerHTML = `<div class="guess"><p class="g-note err">${esc(e.message)}</p></div>`; }
  }
  $('#cBind', el).onclick = async () => {
    const name = inp.value.trim(), p = picked || matchPlant(name);
    const j = { jid: Date.now().toString(36), date: iso(d), term: so.cur, plantId: p ? p.id : null, name: p ? p.cn : name, latin: p ? p.latin : guessLatin,
      family: p ? p.family : '', cat: p ? p.cat : '', place: $('#cPlace', el).value.trim(), note: $('#cNote', el).value.trim(), guessed };
    const first = p && !S.collected[p.id];
    const ov = binding(preview, no);
    try { await PHOTOS.put(j.jid, big); j.pic = true; }
    catch { j.photo = (await loadCanvas(big, 900)).toDataURL('image/jpeg', .8); }   // 不支持 IndexedDB 时退回旧办法
    let err = '';
    if (name && AI_OK()) {
      try {
        const r = await postAI('/api/note', noteBody(j, p, smallB64(cv)), ov.signal);
        if (r.is_plant !== false && r.note) j.story = r.note;
        if (!p && r.is_plant !== false) { j.info = pickInfo(r); if (!j.latin && r.name_latin) j.latin = r.name_latin; if (!j.family) j.family = r.family_cn || ''; }
      } catch (e) { if (!ov.signal.aborted) err = e.message; }
    }
    ov.close();
    const saved = record(j);
    let owned = '';
    if (own) {
      const shelf = own === 'past' ? '养过' : '正在养';
      const had = p && S.garden.find(g => g.plantId === p.id && (g.status === 'past') === (own === 'past'));
      if (had) { if (!had.pic && !had.jid) had.jid = j.jid; owned = `，它本来就在「${shelf}」里`; }
      else {
        const dd = iso(d), g = { gid: Date.now().toString(36), plantId: p ? p.id : null, name: j.name || jName(j), every: (p && p.care && p.care.every) || 7, last: dd, log: [dd], added: dd, status: own, jid: j.jid };
        if (own === 'past') { g.ended = dd; g.log = []; }
        S.garden.push(g); owned = ` · 也记进了「${shelf}」`;
      }
      save();
    }
    closeArticle(el); rerender(); openEntry(saved);
    toast(err ? `这一页装订好了，笔记没写成：${esc(err)}` : (first ? `装订好了 · 图鉴点亮了 <b>${esc(p.cn)}</b>` : `装订好了 · No. ${no}`) + owned);
  };
}
// 装订中的遮罩：可以跳过笔记直接装订
function binding(src, no) {
  const scan = $('#scan'), ctrl = new AbortController();
  $('#scanImg').src = src; scan.classList.add('open'); document.body.classList.add('lock');
  const steps = ['裁切照片', '排版', '写一段遇见笔记', '装订'];
  let i = 0; $('#scanStatus').textContent = steps[0]; $('#scanSub').textContent = `BINDING · No. ${no}`;
  const tick = setInterval(() => { i = Math.min(steps.length - 1, i + 1); $('#scanStatus').textContent = steps[i]; }, 1300);
  $('#scanCancel').textContent = '跳过笔记，直接装订';
  $('#scanCancel').onclick = () => ctrl.abort();
  return { signal: ctrl.signal, close: () => { clearInterval(tick); scan.classList.remove('open'); if (!stack.length) document.body.classList.remove('lock'); } };
}

// ───────────────────────── 遇见手记的一页
function openEntry(j) {
  const p = plantOf(j.plantId), no = pad3(entryNo(j)), d = parse(j.date);
  const info = j.info || (j.ai && !j.demo ? pickInfo(j.ai) : null);
  const name = j.name || '还不知道名字的植物', latin = j.latin || (p && p.latin) || '';
  const term = j.term || solar(d).cur, own = j.photo || j.pic;
  const voice = j.story ? ['遇见笔记', j.story] : p && p.persona ? [`${p.cn} 说`, p.persona] : info && info.persona ? [`${name} 说`, info.persona] : null;
  const facts = !p && info ? info.facts || [] : [];
  const el = openArticle(`${aBar('遇见手记 · Field notes', 'No. ' + no)}
    <article class="ent">
      <div class="ent-open">
        <figure class="ent-ph">${own ? jImg(j, name) : img(p)}
          <div class="ent-mark"><span>植遇 · 遇见手记</span><span>${d.getFullYear()}</span></div>
          <div class="ent-no"><small>No.</small>${no}</div>
          ${!own && p && p.photo ? `<div class="ent-cred">图鉴照片 · ${esc(p.photo.author || 'Wikimedia Commons')}</div>` : ''}
        </figure>
        <div class="ent-txt">
          <div class="ent-date">${ymd(d)} <i>·</i> 星期${WEEK[d.getDay()]} <i>·</i> ${term}</div>
          <h1 class="${j.name ? '' : 'nameless'}">${esc(name)}</h1>
          ${latin ? `<div class="latin">${esc(latin)}</div>` : ''}
          <div class="ent-meta">${j.place ? `<span>${ic('pin')}${esc(j.place)}</span>` : ''}${p ? `<span>${esc(catOf(p.cat).name)}</span><span>${esc(p.family)}</span>` : j.family ? `<span>${esc(j.family)}</span>` : ''}${j.guessed ? '<span class="g">名字来自 AI 的猜测</span>' : ''}</div>
          ${voice ? `<div class="ent-story"><span class="kicker spot">${esc(voice[0])}</span><p>${esc(voice[1])}</p></div>` : ''}
          ${j.note ? `<blockquote class="ent-quote"><p>${esc(j.note)}</p><cite>我写下</cite></blockquote>` : ''}
          ${!j.name ? `<button class="ent-fill" data-edit>给它补上名字 →</button>` : ''}
        </div>
      </div>
      <div class="page ent-more">
        ${p ? `<button class="ent-lib" data-open="${p.id}"><span class="ph">${img(p)}</span><span><small>图鉴 · ${NO(p)}</small><b>读「${esc(p.cn)}」全文</b><em>${esc((p.facts || [])[0] || '')}</em></span><span class="go">→</span></button>` : ''}
        ${facts.length ? factsHTML(facts, '关于它 · AI 整理，仅供参考') : ''}
        ${!p && info && info.kin ? `<section class="a-sec"><span class="kicker">亲戚关系</span><p class="body-p">${esc(info.kin)}</p></section>` : ''}
        <p class="ent-foot">${j.story ? `遇见笔记由 AI 根据你的照片${p ? '和图鉴资料' : ''}撰写。` : ''}这一页只保存在你自己的浏览器里。</p>
      </div>
    </article>
    <div class="a-actions"><button class="btn out" id="eDel">删除</button><button class="btn out" data-edit>修改</button><button class="btn ink" id="eShare">${ic('img')}存为图片</button></div>`);
  hydrate(el); bind(el);
  $$('[data-edit]', el).forEach(b => b.onclick = () => editEntry(j, el));
  $('#eDel', el).onclick = () => delEntry(j, el);
  $('#eShare', el).onclick = () => shareCard(j);
}

function editEntry(j, el) {
  let link = plantOf(j.plantId);
  const sh = openSheet(`<h2>修改这一页</h2>
    <div class="field"><label>名字</label><div class="cmp-name"><input id="xName" value="${esc(j.name || '')}" placeholder="比如：桂花" autocomplete="off"><div class="cmp-sug" id="xSug"></div></div></div>
    <div class="cmp-link" id="xLink">${linkHTML(link)}</div>
    <div class="field"><label>在哪儿遇见的</label><input id="xPlace" value="${esc(j.place || '')}" maxlength="30"></div>
    <div class="field"><label>写一句</label><input id="xNote" value="${esc(j.note || '')}" maxlength="80"></div>
    <p class="note" id="xTip">${AI_OK() ? '改了名字的话，会按新名字重写遇见笔记（算 1 次 AI 次数）。' : ''}</p>
    <button class="btn ink" id="xOk">${ic('check')}保存</button>
    <button class="opt danger" id="xDel"><span class="oi">${ic('close')}</span><span><b>删除这一页</b><small>照片和笔记会一起删掉，不能恢复</small></span></button>`);
  const inp = $('#xName', sh);
  nameSuggest(inp, $('#xSug', sh), p => { link = p; $('#xLink', sh).innerHTML = linkHTML(p); });
  $('#xOk', sh).onclick = async () => {
    const name = inp.value.trim(), p = link || matchPlant(name), renamed = name !== (j.name || '');
    j.place = $('#xPlace', sh).value.trim(); j.note = $('#xNote', sh).value.trim();
    if (renamed) {
      Object.assign(j, { name: p ? p.cn : name, plantId: p ? p.id : null, latin: p ? p.latin : '', family: p ? p.family : '', cat: p ? p.cat : '', guessed: false });
      delete j.story; delete j.info; delete j.ai;
      if (p && !S.collected[p.id]) S.collected[p.id] = { date: j.date, place: j.place };
      if (name && AI_OK()) {
        $('#xOk', sh).disabled = true; $('#xOk', sh).innerHTML = '<span class="ai-loading"><i></i>正在重写遇见笔记…</span>';
        try {
          const src = jPhoto(j) || (j.pic ? await PHOTOS.url(j.jid) : '');
          const r = await postAI('/api/note', noteBody(j, p, src ? smallB64(await loadCanvas(src, 768)) : ''));
          if (r.is_plant !== false && r.note) j.story = r.note;
          if (!p && r.is_plant !== false) { j.info = pickInfo(r); j.latin = r.name_latin || ''; j.family = r.family_cn || ''; }
        } catch (e) { toast(`笔记没写成：${esc(e.message)}`); }
      }
    }
    save(); closeSheet(); closeArticle(el); rerender(); openEntry(j);
  };
  $('#xDel', sh).onclick = () => delEntry(j, el);
}
function delEntry(j, el) {
  const g = S.garden.find(x => x.jid === j.jid);
  if (!confirm(`删除这一页？照片和笔记会一起删掉，不能恢复。${g ? `\n「${g.name}」在${g.status === 'past' ? '「养过」' : '「正在养」'}里的记录会留着。` : ''}`)) return;
  S.journal = S.journal.filter(x => x !== j);
  if (j.pic) PHOTOS.del(j.jid);
  if (g) delete g.jid;
  save(); closeSheet(); closeArticle(el); rerender(); toast('已删除这一页');
}

// ───────────────────────── 存为图片：1080×1440 的杂志页
function wrapLines(ctx, text, width, max) {
  const lines = []; let cur = '';
  for (const ch of text) {
    if (ctx.measureText(cur + ch).width > width) { lines.push(cur); cur = ch; if (lines.length === max) break; } else cur += ch;
  }
  if (lines.length < max && cur) lines.push(cur);
  else if (lines.length === max && lines.join('').length < text.length) { let l = lines[max - 1]; while (l && ctx.measureText(l + '…').width > width) l = l.slice(0, -1); lines[max - 1] = l.replace(/[，。、；：,.]$/, '') + '…'; }
  return lines;
}
function spaced(ctx, text, x, y, sp, align = 'left') {
  const w = [...text].reduce((s, ch) => s + ctx.measureText(ch).width + sp, -sp);
  let cx = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
  for (const ch of text) { ctx.fillText(ch, cx, y); cx += ctx.measureText(ch).width + sp; }
}
const loadImg = src => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; });
async function shareCard(j) {
  const p = plantOf(j.plantId), no = pad3(entryNo(j)), d = parse(j.date), term = j.term || solar(d).cur;
  toast('正在排版…');
  const src = jPhoto(j) || (j.pic ? await PHOTOS.url(j.jid).catch(() => '') : '') || (p && p.photo && p.photo.src);
  try { const txt = [j.name, j.story, j.note, j.place, p && p.persona, '植遇遇见手记'].filter(Boolean).join('');
    await Promise.all([document.fonts.load('50px "Zhiyu Logo"', '植遇'), document.fonts.load('300 50px "ZY Serif"', txt), document.fonts.load('400 50px "ZY Serif"', txt), document.fonts.ready]); } catch {}
  let im = null; try { im = src ? await loadImg(src) : null; } catch {}
  const W = 1080, H = 1440, M = 72, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const x = cv.getContext('2d');
  const SERIF = '"ZY Serif", "Songti SC", "STSong", "Noto Serif SC", "Noto Serif CJK SC", "Source Han Serif SC", serif', SANS = '"PingFang SC", "Helvetica Neue", "Microsoft YaHei", sans-serif';
  const LAT = '"Hoefler Text", "Baskerville", Georgia, serif';
  x.fillStyle = '#F4F5F1'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#111311'; x.textBaseline = 'alphabetic';
  x.font = `400 52px "Zhiyu Logo", ${SERIF}`; x.fillText('植遇', M, 122);
  x.font = `600 19px ${SANS}`; x.fillStyle = '#4A4D49'; spaced(x, `FIELD NOTES  —  No. ${no}`, W - M, 112, 5, 'right');
  x.fillStyle = '#111311'; x.fillRect(M, 150, W - 2 * M, 2);
  const ph = { x: M, y: 186, w: W - 2 * M, h: 770 };
  x.fillStyle = '#20261f'; x.fillRect(ph.x, ph.y, ph.w, ph.h);
  if (im) { const k = Math.max(ph.w / im.width, ph.h / im.height), sw = ph.w / k, sh = ph.h / k;
    x.drawImage(im, (im.width - sw) / 2, (im.height - sh) / 2, sw, sh, ph.x, ph.y, ph.w, ph.h); }
  x.font = `500 22px ${SANS}`; x.fillStyle = '#1F4D3A';
  spaced(x, [ymd(d), term, j.place].filter(Boolean).join('   ·   '), M, 1012, 3);
  const name = j.name || '还不知道名字的植物'; let fs = 78;
  do { x.font = `300 ${fs}px ${SERIF}`; fs -= 4; } while (x.measureText(name).width > W - 2 * M && fs > 40);
  x.fillStyle = '#111311'; x.fillText(name, M - 4, 1102);
  const latin = j.latin || (p && p.latin) || '';
  if (latin) { x.font = `italic 400 31px ${LAT}`; x.fillStyle = '#4A4D49'; x.fillText(latin, M, 1152); }
  const story = j.story || j.note || (p && p.persona) || '';
  x.font = `400 28px ${SERIF}`; x.fillStyle = '#2A2D29';
  wrapLines(x, story, W - 2 * M, 3).forEach((l, i) => x.fillText(l, M, (latin ? 1220 : 1190) + i * 48));
  x.fillStyle = 'rgba(17,19,17,.25)'; x.fillRect(M, 1368, W - 2 * M, 1);
  x.font = `500 16px ${SANS}`; x.fillStyle = '#8E918C';
  spaced(x, 'ZHIYU — A FIELD GUIDE TO EVERYDAY PLANTS', M, 1404, 3.5);
  spaced(x, 'jonilin0210.github.io/zhiyu', W - M, 1404, 1.5, 'right');
  const blob = await toBlob(cv, .92), url = URL.createObjectURL(blob);
  const file = new File([blob], `植遇-遇见手记-No${no}.jpg`, { type: 'image/jpeg' });
  const canShare = navigator.canShare && navigator.canShare({ files: [file] });
  const sh = openSheet(`<h2>存为图片</h2><p>${'ontouchstart' in window ? '长按图片可以存到相册，也可以直接分享。' : '下载下来，发给朋友或者贴进你的手账。'}</p>
    <img class="share-img" src="${url}" alt="遇见手记 No. ${no}">
    <div class="share-acts">${canShare ? `<button class="btn ink" id="shGo">${ic('arrow')}分享</button>` : ''}<a class="btn ${canShare ? 'out' : 'ink'}" href="${url}" download="${file.name}">下载图片</a></div>`);
  const go = $('#shGo', sh); if (go) go.onclick = () => navigator.share({ files: [file], title: `遇见手记 No. ${no}` }).catch(() => {});
}

// ───────────────────────── 文章：识别报告
const CONF = { high: ['很有把握', '#2E6B52'], medium: ['比较像', '#A07410'], low: ['不太确定', '#B23A24'] };
function showResult(r, photo, saved) {
  const lib = plantOf(r.library_id), c = catOf(lib ? lib.cat : r.category);
  const facts = lib ? lib.facts : (r.facts || []), persona = lib ? lib.persona : r.persona, kinText = lib ? lib.kin && lib.kin.text : r.kin;
  const first = lib && !S.collected[lib.id];
  const [cl, cc] = CONF[r.confidence] || CONF.medium;
  const kicker = r.lookup ? (lib ? '图鉴里有它' : 'AI 查询 · 图鉴尚未收录') : saved ? `${fmt(saved.date)} 的遇见` : r.demo ? '演示结果' : first ? '新遇见 · 图鉴 +1' : lib ? '又见面了' : '图鉴外的新朋友';
  const meta = r._meta || {};
  const el = openArticle(`
    ${aBar(r.lookup ? 'AI 查询 · Lookup' : '识别报告 · Field report', c.en)}
    <div class="page">
      <div class="opener">
        <figure class="o-img bleed-l sr"><div class="ph">${photo ? raw(photo) : lib ? img(lib) : `<div class="ai-art">${window.BOTANY ? (['tree', 'flower', 'herb'].includes(r.category) ? BOTANY.branchArt('#1F4D3A', 1.1) : BOTANY.fernArt('#1F4D3A', 1.1)) : ''}</div>`}</div>
          ${r.lookup && lib ? credit(lib) : `<div class="credit">${r.lookup ? '图鉴尚未收录，这里只有线描示意' : saved ? '我拍的照片' : '你刚拍的照片'}${saved && saved.place ? ' · ' + esc(saved.place) : ''}</div>`}</figure>
        <div class="txt">
          <span class="kicker spot">${kicker}</span>
          <h1>${esc(r.name_cn)}</h1>
          <div class="latin">${esc(r.name_latin)}</div>
          <div class="byline"><span class="conf" style="color:${cc}">${cl}</span><span>${c.name}</span><span>${esc(r.family_cn)}</span></div>
          ${persona ? `<span class="lead-label">${esc(r.name_cn)} 说</span><p class="lead">${esc(persona)}</p>` : ''}
          ${lib && lib.photo && photo ? `<div class="compare" data-lib><img src="${lib.photo.src}" alt=""><span><b>图鉴里的${esc(lib.cn)}</b>对照看看 · ${NO(lib)} →</span></div>` : ''}
        </div>
      </div>
      <div class="a-body">
        <aside class="a-aside"><div class="dossier">
          <div><small>识别结果</small><b>${esc(r.name_cn)}</b></div>
          <div><small>学名</small><b class="latin">${esc(r.name_latin)}</b></div>
          <div><small>科</small><b>${esc(r.family_cn)}</b></div>
          <div><small>把握程度</small><b style="color:${cc}">${cl}</b></div>
          <div><small>内容来源</small><b>${lib ? '图鉴已收录，经过核对' : 'AI 生成，仅供参考'}</b></div>
          ${meta.model ? `<div><small>识别模型</small><b>${esc(meta.model)} · ${meta.seconds}s</b></div>` : ''}
        </div></aside>
        <div class="a-main">
          ${r.demo ? `<div class="demo">演示模式没有真正分析你的照片，这是从图鉴里随机抽的一种。配置 DeepSeek API Key 后就能真实识别。</div>` : ''}
          ${!r.demo && r.clues ? `<section class="a-sec"><span class="kicker">${r.lookup ? '怎么认出它' : '我是怎么认出来的'}</span><p class="clue">${esc(r.clues)}</p>
            ${(r.look_alikes || []).length ? `<div class="alike">容易混淆　${r.look_alikes.map(x => `<span>${esc(x)}</span>`).join('')}</div>` : ''}</section>` : ''}
          ${facts.length ? factsHTML(facts) : ''}
          ${kinText ? `<section class="a-sec"><span class="kicker">亲戚关系</span><p class="body-p">${esc(kinText)}</p></section>` : ''}
          ${lib && lib.home && lib.care ? careHTML(lib) : r.care_tip ? `<section class="a-sec"><span class="kicker">养护建议</span><p class="body-p">${esc(r.care_tip)}</p></section>` : ''}
          <div style="height:90px"></div>
        </div>
      </div>
    </div>
    <div class="a-actions">
      ${r.lookup ? (lib ? `<button class="btn ink" data-lib>读图鉴全文</button>` : `<button class="btn ink" data-cam>${ic('cam')}遇见了就记一页</button>`)
        : saved ? (lib ? `<button class="btn out" data-lib>读图鉴全文</button>` : '') : `<button class="btn ink" data-keep>${ic('pin')}${lib ? '收进图鉴' : '记进足迹'}</button>`}
      ${lib && lib.home && lib.care && !S.garden.some(g => g.plantId === lib.id) ? `<button class="btn out" data-own>${ic('pot')}我也养了</button>` : ''}
    </div>`);
  $$('[data-lib]', el).forEach(b => b.onclick = () => openDetail(lib.id));
  $$('[data-cam]', el).forEach(b => b.onclick = () => { closeArticle(el); openCamSheet(); });
  const keep = $('[data-keep]', el);
  if (keep) keep.onclick = () => {
    const sh = openSheet(`<h2>在哪儿遇见的？</h2><p>选填，留着以后翻足迹的时候看。</p>
      <div class="field"><label>地点</label><input id="kPlace" placeholder="比如：公司楼下"></div>
      <div class="field"><label>一句话</label><input id="kNote" placeholder="比如：第一次见到它开花"></div>
      <button class="btn ink" id="kOk">${ic('check')}保存</button>`);
    $('#kOk', sh).onclick = () => {
      const { _meta, ...ai } = r;
      record({ plantId: lib ? lib.id : null, name: r.name_cn, latin: r.name_latin, family: r.family_cn, cat: lib ? lib.cat : r.category, place: $('#kPlace', sh).value.trim(), note: $('#kNote', sh).value.trim(), photo, ai, demo: !!r.demo });
      closeSheet(); closeArticle(el); toast(first ? `点亮了 <b>${esc(r.name_cn)}</b>` : '已记进足迹'); rerender();
    };
  };
  const own = $('[data-own]', el); if (own) own.onclick = () => addToGarden(lib.id, () => own.remove());
}

// ───────────────────────── 全站搜索
const norm = s => String(s || '').toLowerCase().replace(/\s+/g, '');
const SEARCH_HINTS = ['银杏', '多肉', '有毒', '活化石', '入侵', '蕨', '诗经', '会动'];
function searchPlants(q) {
  const k = norm(q); if (!k) return { hits: [], text: [] };
  const hits = [], text = [];
  for (const p of PLANTS) {
    const cn = norm(p.cn), al = (p.alias || []).map(norm), la = norm(p.latin), fa = norm(p.family), cat = norm(catOf(p.cat).name);
    let s = 0, why = '';
    if (cn === k) s = 100; else if (cn.startsWith(k)) s = 85; else if (cn.includes(k)) s = 70;
    else if (al.some(a => a === k)) { s = 65; why = '别名'; } else if (al.some(a => a.includes(k))) { s = 55; why = '别名'; }
    else if (la.includes(k) || norm(p.id) === k) { s = 45; why = '学名'; }
    else if (fa.includes(k)) { s = 30; why = '同科'; }
    else if (cat.includes(k)) { s = 25; why = '分类'; }
    if (s) { hits.push({ p, s, why }); continue; }
    const f = [p.persona, ...(p.facts || []), p.kin && p.kin.text, p.origin, p.care && p.care.tip, p.poem && (p.poem.line + p.poem.src)].find(x => x && norm(x).includes(k));
    if (f) text.push({ p, snip: f });
  }
  hits.sort((a, b) => b.s - a.s || PLANTS.indexOf(a.p) - PLANTS.indexOf(b.p));
  return { hits, text };
}
const markQ = (s, q) => { const t = esc(s); const k = esc(q.trim()); if (!k) return t; return t.split(k).join(`<mark>${k}</mark>`); };
const around = (s, q) => { const i = s.indexOf(q.trim()); return i > 26 ? '…' + s.slice(i - 22) : s; };
const srow = (p, sub, extra = '') => `<button class="srow" data-pid="${p.id}"><span class="ph">${img(p)}</span>
  <span><b>${esc(p.cn)}</b><span class="latin">${esc(p.latin)}</span><span class="sub">${sub}</span>${extra}</span><span class="go">读全文 →</span></button>`;

function openSearch(q = '') {
  const L = $('#srch');
  L.innerHTML = `<div class="page">
    <div class="srch-top"><span class="kicker spot">搜索 · ${PLANTS.length} 种植物</span><button class="srch-close" id="srchX">关闭 <kbd>Esc</kbd></button></div>
    <div class="srch-in"><input id="srchQ" placeholder="想认识哪种植物？" autocomplete="off" value="${esc(q)}"></div>
    <div class="srch-hint">试试${SEARCH_HINTS.map(h => `<button data-h="${h}">${h}</button>`).join('')}</div>
    <div id="srchR"></div></div>`;
  if (!srchOpen()) { const s = { ...hst(), y: scrollY, srch: 1 }; stale(hst()) ? history.replaceState(s, '') : history.pushState(s, ''); }
  L.classList.add('open'); L.setAttribute('aria-hidden', 'false'); document.body.classList.add('lock'); L.scrollTop = 0;
  const inp = $('#srchQ', L); setTimeout(() => inp.focus(), 80);
  let sel = 0;
  const rows = () => $$('.srow', L);
  const mark = () => rows().forEach((r, i) => r.classList.toggle('act', i === sel));
  const draw = () => {
    const v = inp.value.trim(), R = $('#srchR', L);
    if (!v) {
      const m = today().getMonth() + 1, ps = PLANTS.filter(p => inSeason(p, m)).slice(0, 6);
      R.innerHTML = `<section class="srch-sec"><h3>这个月正当时<span>${ps.length}</span></h3>${ps.map(p => srow(p, `${esc(p.season.type)} · ${monthsLabel(p.season.months)}`)).join('')}</section>`;
    } else {
      const { hits, text } = searchPlants(v);
      R.innerHTML = (hits.length ? `<section class="srch-sec"><h3>图鉴里的植物<span>${hits.length}</span></h3>${hits.slice(0, 40).map(({ p, why }) =>
            srow(p, `${catOf(p.cat).name} · ${esc(p.family)}${why === '别名' ? ` · 也叫 ${markQ((p.alias || []).find(a => norm(a).includes(norm(v))) || '', v)}` : why ? ` · 按${why}匹配` : ''}`)).join('')}</section>` : '')
        + (text.length ? `<section class="srch-sec"><h3>在内容里提到「${esc(v)}」<span>${text.length}</span></h3>${text.slice(0, 30).map(({ p, snip }) =>
            srow(p, `${catOf(p.cat).name} · ${esc(p.family)}`, `<span class="snip">${markQ(around(snip, v), v)}</span>`)).join('')}</section>` : '')
        + (!hits.length && text.length ? `<p class="srch-more">没有名叫「${esc(v)}」的植物。${SVC.configured ? `<button id="srchAi">用 AI 查一查这个名字</button>` : ''}<span id="srchAiMsg"></span></p>` : '')
        + (!hits.length && !text.length ? `<div class="srch-none"><div><h4>图鉴里还没有「${esc(v)}」</h4>
            <p>${SVC.configured ? '可以请 DeepSeek 按名字查一查这种植物，结果会标明是 AI 生成的内容。' : SVC.down ? 'AI 小助手暂时在休息，AI 查询稍后再试。' : '配置 DeepSeek API Key 后，可以按名字请 AI 查一查。'}</p>
            <div class="acts">${SVC.configured ? `<button class="btn ink" id="srchAi">${ic('spark')}用 AI 查一查「${esc(v)}」</button>` : ''}</div>
            <p id="srchAiMsg"></p></div></div>` : '');
      const ai = $('#srchAi', L); if (ai) ai.onclick = () => aiLookup(v);
    }
    rows().forEach(r => r.onclick = () => { closeSearch(); openDetail(r.dataset.pid); });
    sel = 0; mark();
  };
  inp.oninput = draw;
  inp.onkeydown = e => {
    const rs = rows();
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(rs.length - 1, sel + 1); mark(); rs[sel] && rs[sel].scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); mark(); rs[sel] && rs[sel].scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter') { e.preventDefault(); if (rs[sel]) rs[sel].click(); else if ($('#srchAi', L)) $('#srchAi', L).click(); }
  };
  $$('[data-h]', L).forEach(b => b.onclick = () => { inp.value = b.dataset.h; draw(); inp.focus(); });
  $('#srchX', L).onclick = searchBack;
  refreshSvc().then(() => { if (inp.value.trim()) draw(); });
  draw();
}
function searchBack() { hst().srch ? history.back() : closeSearch(); }
function closeSearch() {
  const L = $('#srch'); L.classList.remove('open'); L.setAttribute('aria-hidden', 'true');
  if (!stack.length) document.body.classList.remove('lock');
}
async function aiLookup(name) {
  const msg = $('#srchAiMsg'), btn = $('#srchAi');
  if (btn) btn.disabled = true;
  msg.innerHTML = `<span class="ai-loading"><i></i>正在请 DeepSeek 查「${esc(name)}」…</span>`;
  try {
    const r = await fetch(API + '/api/lookup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.message || `查询失败（${r.status}）`);
    if (!d.is_plant) { msg.textContent = d.clues || '这好像不是一种植物。'; if (btn) btn.disabled = false; return; }
    if (typeof d._remaining === 'number') SVC.remaining = d._remaining;
    d.lookup = true; closeSearch(); showResult(d, null);
  } catch (e) { msg.innerHTML = `<span style="color:#B23A24">${esc(e.message)}</span>`; if (btn) btn.disabled = false; }
}


// ───────────────────────── 封底（全站底部）
const CONTACT = 'linjunru0210@gmail.com';
function renderFoot() {
  const d = today(), so = solar(d);
  const f = $('#foot');
  f.dataset.bg = '#1F3B2D'; f.setAttribute('data-dark', '');
  f.innerHTML = `<div class="page">
    <div class="foot-row">
      <nav class="foot-nav">${TABS.map(([id, name]) => `<button data-ft="${id}">${name}</button>`).join('')}<button data-ftcam>记一次遇见</button></nav>
      <p class="foot-src">照片来自 Wikimedia Commons，资料整理自维基百科、中国植物志等公开资料，遇见笔记由 DeepSeek 提供。<button class="u" id="credits">图片来源</button></p>
      <p class="foot-me">由 Joni 设计与编辑。疑问与合作，欢迎来信<br><a href="mailto:${CONTACT}">${CONTACT}</a></p>
    </div>
    <div class="foot-mark" aria-hidden="true"><span>植</span><span>遇</span></div>
    <div class="foot-bot"><span>© ${d.getFullYear()} 植遇 Zhiyu · A field guide to everyday plants</span><span>${d.getFullYear()} 年第 ${weekNo(d)} 期 · ${so.cur}</span><button id="ftTop">回到顶部</button></div>
  </div>`;
  $('#credits').onclick = openCredits;
  $('#ftTop').onclick = () => M.scrollTo(window, 0);
  $$('[data-ft]', f).forEach(b => b.onclick = () => go(b.dataset.ft));
  $('[data-ftcam]', f).onclick = openCamSheet;
  // 封底大字标：滚到底部时从下方升起
  if (window.M && !M.reduce) M.track(f, (_, r) => f.style.setProperty('--fp', M.clamp(1 - (r.bottom - innerHeight) / (innerHeight * .55), 0, 1).toFixed(3)));
}

// ───────────────────────── 启动
masthead();
renderFoot();
// 图鉴后来收录了的植物：自己写名字加进来的在养/遇见记录，名字对得上就自动关联
(() => {
  let n = 0;
  [...S.garden, ...S.journal].forEach(x => {
    if (x.plantId || !x.name) return;
    const p = matchPlant(x.name); if (!p) return;
    x.plantId = p.id; n++;
    if (x.jid) { x.latin = x.latin || p.latin; x.family = x.family || p.family; x.cat = x.cat || p.cat; if (!S.collected[p.id]) S.collected[p.id] = { date: x.date, place: x.place || '' }; }
  });
  if (n) save();
})();
refreshSvc();
go('home');
if (PAIR) setTimeout(askPair, 900); else syncSoon(1200);
// 开场结束后才放封面的入场动画
(window.M ? M.intro : f => f())(() => { document.documentElement.classList.add('ready'); });
})();
