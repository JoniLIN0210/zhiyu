// 植遇 · 动效层（无依赖）
// 1. 惯性平滑滚动：接管滚轮，按指数插值逼近目标位置；页面和全屏文章层都适用
// 2. 入场：按行切分的标题、逐字标题、照片幕布揭开、淡入；同一容器内自动错开
// 3. 视差与滚动进度：data-speed 元素随滚动位移，M.track() 注册按进度驱动的动画
// 4. 转场幕布：切换栏目时整屏覆盖，写出栏目名，再揭开
(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(pointer: fine)').matches;
  const root = document.documentElement;
  root.classList.add(reduce ? 'reduce' : 'm-on');
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  // ───────── 1. 平滑滚动
  const states = new Map();
  const posOf = el => el === window ? window.scrollY : el.scrollTop;
  const maxOf = el => el === window ? root.scrollHeight - innerHeight : el.scrollHeight - el.clientHeight;
  const setPos = (el, y) => el === window ? window.scrollTo(0, y) : (el.scrollTop = y);
  const canScroll = el => { const s = getComputedStyle(el); return /(auto|scroll)/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 1; };
  function scrollerFor(node) {
    for (let el = node; el && el !== document.body && el !== root; el = el.parentElement) {
      if (el.nodeType !== 1) continue;
      if (el.hasAttribute('data-native')) return null;
      if (canScroll(el)) return el;
    }
    return document.body.classList.contains('lock') ? null : window;
  }
  function loop(el, st) {
    let last = performance.now();
    const tick = now => {
      const dt = Math.min(64, now - last) / 1000; last = now;
      // 有人拖了滚动条、按了键盘或代码直接跳转：放手，以实际位置为准
      if (Math.abs(posOf(el) - st.set) > 3) { st.run = false; return; }
      st.cur += (st.target - st.cur) * (1 - Math.exp(-dt * 7.5));
      if (Math.abs(st.target - st.cur) < .25) st.cur = st.target;
      st.set = st.cur; setPos(el, st.cur);
      st.set = posOf(el);
      if (st.cur !== st.target) requestAnimationFrame(tick); else st.run = false;
    };
    requestAnimationFrame(tick);
  }
  // 滚轮事件只来自鼠标和触控板，触屏不会触发，所以不用再判断指针类型
  if (!reduce) {
    addEventListener('wheel', e => {
      if (e.ctrlKey || e.defaultPrevented || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const el = scrollerFor(e.target); if (!el) return;
      e.preventDefault();
      let st = states.get(el);
      if (!st) { st = { run: false }; states.set(el, st); }
      if (!st.run) { st.cur = st.target = st.set = posOf(el); }
      const dy = e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? innerHeight : 1);
      st.target = clamp(st.target + dy, 0, maxOf(el));
      if (!st.run) { st.run = true; loop(el, st); }
    }, { passive: false });
  }
  function scrollTo(el, y) {
    if (reduce) { setPos(el, y); return; }
    let st = states.get(el);
    if (!st) { st = { run: false }; states.set(el, st); }
    if (!st.run) { st.cur = st.set = posOf(el); }
    st.target = clamp(y, 0, maxOf(el));
    if (!st.run) { st.run = true; loop(el, st); }
  }

  // ───────── 2. 入场
  const CJK = /[⺀-鿿豈-﫿＀-￯　-〿]/;
  const TOKEN = /[⺀-鿿豈-﫿＀-￯　-〿]|[^\s⺀-鿿豈-﫿＀-￯　-〿]+\s*|\s+/g;
  const escH = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  function splitLines(el) {
    if (el._src == null) el._src = el.innerHTML;
    else el.innerHTML = el._src;
    // 只拆纯文字（允许 <br>）；其他结构按整块淡入
    if ([...el.children].some(c => c.tagName !== 'BR')) { el.dataset.r = 'up'; return; }
    const parts = [];
    el.childNodes.forEach(n => { if (n.nodeType === 3) (n.textContent.match(TOKEN) || []).forEach(t => parts.push(t)); else if (n.tagName === 'BR') parts.push('\n'); });
    el.innerHTML = parts.map(t => t === '\n' ? '<br>' : `<span class="tk">${escH(t)}</span>`).join('');
    const lines = []; let top = null, cur = [];
    [...el.childNodes].forEach(n => {
      if (n.tagName === 'BR') { lines.push(cur); cur = []; top = null; return; }
      const t = n.offsetTop;
      if (top !== null && t > top + 2) { lines.push(cur); cur = []; }
      top = t; cur.push(n.textContent);
    });
    if (cur.length) lines.push(cur);
    el.innerHTML = lines.filter(l => l.length).map((l, i) => `<span class="ln"><span class="li" style="--i:${i}">${escH(l.join('').replace(/\s+$/, ''))}</span></span>`).join('');
  }
  function splitChars(el) {
    if (el._src == null) el._src = el.innerHTML; else el.innerHTML = el._src;
    const t = el.textContent;
    el.setAttribute('aria-label', t);
    el.innerHTML = [...t].map((c, i) => c === ' ' ? ' ' : `<span class="ch" aria-hidden="true"><span style="--i:${i}">${escH(c)}</span></span>`).join('');
  }
  const io = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
  }), { rootMargin: '0px 0px -9% 0px' }) : null;
  let fontsReady = false;
  (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => { fontsReady = true; });
  function prep(el) {
    const k = el.dataset.r;
    if (k === 'lines') splitLines(el);
    else if (k === 'chars') splitChars(el);
  }
  function scan(scope = document) {
    const els = [...scope.querySelectorAll('[data-r]:not(.in), .sr:not(.in)')];
    if (scope.matches && scope.matches('[data-r]:not(.in)')) els.unshift(scope);
    // 同一个父元素下的兄弟依次错开
    const seen = new Map();
    els.forEach(el => {
      const p = el.parentElement, n = seen.get(p) || 0; seen.set(p, n + 1);
      if (!el.style.getPropertyValue('--d')) el.style.setProperty('--d', `${Math.min(n, 6) * 80}ms`);
    });
    const go = () => els.forEach(el => { prep(el); el.classList.add('armed'); io ? io.observe(el) : el.classList.add('in'); });
    if (reduce || !io) { els.forEach(el => el.classList.add('in')); return; }
    fontsReady ? go() : (document.fonts ? document.fonts.ready.then(go) : go());
  }
  let rz;
  addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => {
    document.querySelectorAll('[data-r="lines"]').forEach(el => { if (el._src != null) splitLines(el); });
  }, 180); });

  // ───────── 3. 视差 / 滚动进度
  const tracks = new Set();
  // 只在页面真的滚动或尺寸变化时计算；静止时每帧只比较一次 scrollY，避免手机上白白耗电掉帧
  let dirty = 3, lastY = -1;
  function track(el, fn) { const t = { el, fn }; tracks.add(t); dirty = 3; return () => tracks.delete(t); }
  addEventListener('resize', () => { dirty = 3; });
  function frame() {
    const y = scrollY;
    if (y === lastY && dirty <= 0) { requestAnimationFrame(frame); return; }
    if (y === lastY) dirty--; else dirty = 2;
    lastY = y;
    const vh = innerHeight;
    document.querySelectorAll('[data-speed]').forEach(el => {
      const r = el.parentElement.getBoundingClientRect();
      if (r.bottom < -200 || r.top > vh + 200) return;
      const c = r.top + r.height / 2 - vh / 2;
      el.style.transform = `translate3d(0,${(c * -parseFloat(el.dataset.speed)).toFixed(1)}px,0)`;
    });
    tracks.forEach(t => {
      if (!t.el.isConnected) { tracks.delete(t); return; }
      const r = t.el.getBoundingClientRect();
      if (r.bottom < -vh || r.top > vh * 2) return;
      t.fn(clamp((vh - r.top) / (r.height + vh), 0, 1), r);
    });
    requestAnimationFrame(frame);
  }
  if (!reduce) requestAnimationFrame(frame);

  // ───────── 4. 转场幕布
  let veil;
  function transition(label, sub, swap) {
    if (reduce || !veil) { swap(); return Promise.resolve(); }
    veil.querySelector('.vl-t').textContent = label;
    veil.querySelector('.vl-s').textContent = sub || '';
    veil.className = 'veil cover';
    return new Promise(res => setTimeout(() => {
      swap();
      veil.className = 'veil cover hold';
      setTimeout(() => { veil.className = 'veil out'; setTimeout(() => { veil.className = 'veil'; res(); }, 900); }, 260);
    }, 620));
  }

  // 首次打开：字标一笔一笔出现，幕布上收
  function intro(done) {
    const el = document.getElementById('intro');
    if (!el) { done(); return; }
    if (reduce || sessionStorage.getItem('zhiyu.intro')) { el.remove(); done(); return; }
    sessionStorage.setItem('zhiyu.intro', '1');
    const n = el.querySelector('.it-n');
    let p = 0; const t0 = performance.now();
    const step = now => {
      p = clamp((now - t0) / 1500, 0, 1);
      if (n) n.textContent = String(Math.round((1 - Math.pow(1 - p, 3)) * 100)).padStart(3, '0');
      if (p < 1) requestAnimationFrame(step);
      else { el.classList.add('out'); setTimeout(done, 380); setTimeout(() => el.remove(), 1500); }
    };
    requestAnimationFrame(() => { el.classList.add('on'); requestAnimationFrame(step); });
  }

  // 悬停时轻微吸附
  if (fine && !reduce) {
    addEventListener('pointermove', e => {
      const m = e.target.closest && e.target.closest('[data-magnet]');
      document.querySelectorAll('[data-magnet].mg').forEach(b => { if (b !== m) { b.classList.remove('mg'); b.style.transform = ''; } });
      if (!m) return;
      const r = m.getBoundingClientRect();
      m.classList.add('mg');
      m.style.transform = `translate(${((e.clientX - r.left) / r.width - .5) * 10}px, ${((e.clientY - r.top) / r.height - .5) * 8}px)`;
    }, { passive: true });
  }

  document.addEventListener('DOMContentLoaded', () => { veil = document.getElementById('veil'); });
  window.M = { scan, track, transition, intro, scrollTo, reduce, fine, clamp, poke: () => { dirty = 3; } };
})();
