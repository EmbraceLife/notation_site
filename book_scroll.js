/* ============================================================
 * book_scroll.js — 滚动自动跳转（书壳 iframe 子页 / 独立分节页通用）
 *
 * 每页使用前必须先定义：window.__bookNav = {prev:'...', next:'...'}
 * （没有相邻节的一侧留 null 或不写；无 __bookNav 的页面自动跳过）。
 *
 * 行为：
 *   - 在滚动容器 #main（或 window）里滚到接近底部（距底 < 80px）且继续向下
 *     → 跳到下一节（新页从顶部开始）；
 *   - 滚到接近顶部（< 60px）且继续向上 → 跳回上一节（新页自动定位到页面底部，
 *     保证往回滚时也从刚才断开的位置接续）；
 *   - 跳转有 1.5s 冷却，防止边界抖动反复触发；
 *   - 在书壳 iframe 内时，跳转前给父页发 postMessage（arith-book-go），
 *     让书壳左侧目录的记录（curFile / data-file / 状态保存）同步更新。
 *
 * 输入来源：
 *   - wheel 事件（真实滚轮/触摸板）：方向直接来自 deltaY，滚到边界后
 *     滚动条不再位移、浏览器仍派发 wheel，所以边界处的“继续滚”也能识别；
 *   - scroll 事件（键盘/程序化滚动）：方向用 y 与 lastY 比较推断。
 * ============================================================ */
(function () {
  if (!window.__bookNav) return;
  var NAV = window.__bookNav;
  if (!NAV.next && !NAV.prev) return;

  var inFrame = (window.self !== window.top);
  var LOCK = 1500;
  var lastJump = 0;

  function go(href, toBottom) {
    var now = Date.now();
    if (now - lastJump < LOCK) return;
    lastJump = now;
    if (inFrame && window.parent && window.parent.postMessage) {
      try {
        window.parent.postMessage({ t: 'arith-book-go', file: href.split('#')[0] }, '*');
      } catch (e) {}
    }
    location.href = href + (toBottom ? '#__bookBottom' : '');
  }

  function getScroller() {
    return document.getElementById('main') || window;
  }
  var scroller = getScroller();
  var lastRun = 0;
  var lastY = scroller === window
    ? (window.pageYOffset || document.documentElement.scrollTop)
    : scroller.scrollTop;

  function readY() {
    return scroller === window
      ? (window.pageYOffset || document.documentElement.scrollTop)
      : scroller.scrollTop;
  }
  function readH() {
    return scroller === window
      ? (document.documentElement.scrollHeight - window.innerHeight)
      : (scroller.scrollHeight - scroller.clientHeight);
  }

  /* dirDown：true=向下滚动，false=向上，null=由 y 与 lastY 推断 */
  function evaluate(y, h, dirDown) {
    if (dirDown === null) dirDown = y > lastY;
    if (NAV.next && y > h - 80 && dirDown) go(NAV.next, false);
    else if (NAV.prev && y < 60 && !dirDown) go(NAV.prev, true);
    lastY = y;
  }

  var THROTTLE = 80;
  function onScroll() {
    var now = Date.now();
    if (now - lastRun < THROTTLE) return;
    lastRun = now;
    var h = readH();
    if (h <= 60) { lastY = readY(); return; }
    evaluate(readY(), h, null);
  }
  function onWheel(e) {
    var now = Date.now();
    if (now - lastRun < THROTTLE) return;
    lastRun = now;
    var h = readH();
    if (h <= 60) { lastY = readY(); return; }
    evaluate(readY(), h, e.deltaY > 0);
  }

  if (scroller === window) {
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('wheel', onWheel, { passive: true });
  } else {
    scroller.addEventListener('scroll', onScroll, { passive: true });
    scroller.addEventListener('wheel', onWheel, { passive: true });
  }

  /* 从上一节跳回时：定位到页面底部（hash #__bookBottom）。
     滚动定位本身会触发 scroll 事件，可能被误判成“向下穿越”又跳回下一节——
     所以在滚动前先把冷却锁打满，1.5s 内抑制一切自动跳转。 */
  function settle() {
    if (location.hash !== '#__bookBottom') return;
    lastJump = Date.now();
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
    var s = document.getElementById('main');
    if (s) s.scrollTop = s.scrollHeight;
    else window.scrollTo(0, document.body.scrollHeight);
  }
  if (location.hash === '#__bookBottom') {
    if (document.readyState === 'complete') settle();
    else window.addEventListener('load', settle);
  }
})();
