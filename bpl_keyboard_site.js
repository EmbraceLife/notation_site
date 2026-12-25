/* bpl_keyboard_site.js — BPL 汉字键盘 → 网站 textarea 适配层
 *
 * 用法：在所有需要键盘的 HTML 页面里，把这个脚本放在 CRAFT.js 之前加载：
 *     <script src="bpl_keyboard_site.js"></script>
 *     <script src="bpl_craft.js"></script>
 *
 * 行为：
 *   - 点击 BPL / 汉字 BPL 运行区（.run-zone 里 .run-lang 为 bpl 或 bplzh）的
 *     textarea 时，键盘停靠在屏幕底部弹出；Python 运行区不弹。
 *   - 手机端双键盘机制（只影响触屏设备，桌面鼠标行为完全不变）：
 *       · 铁律：BBL 停靠键盘在屏期间，textarea 始终带免疫标记
 *         （readonly + inputmode="none"）。iOS 对免疫输入框永不弹原生键盘，
 *         光标仍可点击定位、程序化插入不受影响 —— 包括 insert() 里的 ed.focus()
 *         也不会再拉起苹果键盘。BBL 在屏 ⟹ 苹果键盘 100% 不可能出现。
 *       · 第一次点 textarea（BBL 不在屏、非 Apple 模式）：只出 BBL，
 *         苹果键盘从一开始就被免疫压制，没有"两键盘同闪"的时刻。
 *       · 要打英文字母/数字：点右上角 ✕ → BBL 收起、textarea 恢复可编辑、
 *         进入 Apple 模式。此时再点 textarea → 只出苹果键盘，BBL 不自动出现。
 *       · 回到 BBL：收掉苹果键盘（点其收起按钮或点其它地方使其失焦）后，
 *         再点 textarea → BBL 重新出现并重新免疫。循环往复。
 *       · 点其它地方 / 点运行 / 按 Esc → 正常收起，下次点 textarea 出 BBL
 *         （不进入 Apple 模式 —— 只有 ✕ 才进入）。
 *   - 点"运行"按钮、点页面其它地方、按 Esc → 键盘收起。
 */
(function () {
  'use strict';
  window.bplCraftSite = {}; // 标记：CRAFT.js 的 palette 会据此进入“站点模式”

  /* 1) 极小的 Monaco 桩：让 CRAFT.js 的 insert() 在没有 Monaco 的网页里也能工作
        （它只用到 Range / Selection 两个类，真实编辑器由 textarea 适配器提供） */
  if (!window.monaco) {
    window.monaco = {
      Range: function (a, b, c, d) {
        this.startLineNumber = a; this.startColumn = b; this.endLineNumber = c; this.endColumn = d;
      },
      Selection: function () {},
      editor: { EditorOption: { readOnly: 'readOnly' }, getEditors: function () { return []; } }
    };
  }

  /* 2) 隐藏旧版 APL 语言栏 + 预置"页面替身"，让 CRAFT.js 的旧版引导代码安全跳过
        引导区逻辑：看见 .ngn_lb 就 return（不建旧版语言栏）；还要往 #settings 前面
        插一个 Jupyter 工具栏按钮。我们给它们各准备一个隐藏替身，避免 null 崩溃。 */
  var st = document.createElement('style');
  st.id = 'bpl-site-extra';
  st.textContent = '.ngn_lb{display:none !important}#bpl-symbol-toggle{display:none !important}';
  document.head.appendChild(st);
  if (!document.querySelector('.ngn_lb')) {
    var stubBar = document.createElement('div');
    stubBar.className = 'ngn_lb'; stubBar.hidden = true;
    document.body.appendChild(stubBar);
  }
  if (!document.getElementById('settings')) {
    var stubSettings = document.createElement('span');
    stubSettings.id = 'settings'; stubSettings.hidden = true;
    document.body.appendChild(stubSettings);
  }

  var api = function () { return window.solveitBplPalette; };
  var activeTa = null;
  var appleMode = false;      // ✕ 之后的"Apple 模式"：下一次点 textarea 只出苹果键盘
  var thisTapApple = false;   // 本次点击是否要走 Apple 模式（pointerdown 决定，focus 消费）
  var dummy = null;           // 焦点替身：用于强制收起已弹出的苹果键盘

  var isBPLZone = function (zone) {
    var sel = zone && zone.querySelector('.run-lang');
    if (!sel) return false;
    // 运行区下拉可能把同语言多个代码块编码为 语言:序号（如 bpl:2），取冒号前部分判断语言
    var v = String(sel.value).split(':')[0];
    return v === 'bpl' || v === 'bplzh';
  };

  // 运行区定位：bpl_class / APL 页用 .run-zone 包裹；index 页用 .run-para 包裹
  //（结构不同：index 的 select.run-lang 在 .run-head 里、textarea 是 .run-para 的直接子级）。
  // 两种结构都认，三页统一走同一个适配层。
  var findZone = function (ta) {
    return ta.closest('.run-zone') || ta.closest('.run-para');
  };

  // —— 键盘免疫（针对 iOS）——
  // readonly + inputmode="none" 双重标记：iOS 对这样的输入框永不弹原生键盘，
  // 光标仍可点击定位，程序化插入不受影响（包括 insert() 里的 ed.focus()）。
  // 清除标记后苹果键盘恢复可用。
  function setImmune(ta) {
    ta.readonly = true;
    if (ta.setAttribute) ta.setAttribute('inputmode', 'none');
    else ta.inputMode = 'none';
  }
  function clearImmune(ta) {
    ta.readonly = false;
    if (ta.setAttribute) ta.setAttribute('inputmode', 'text');
    else ta.inputMode = 'text';
  }
  // 抑制苹果键盘：先标记免疫；若键盘此刻已弹着（视觉视口被键盘占掉），
  // 把焦点挪到隐藏替身再挪回来 —— iOS 必然收起键盘，而免疫元素重新聚焦不会拉起键盘。
  function suppressApple(ta) {
    setImmune(ta);
    var kbUp = window.visualViewport && (window.innerHeight - window.visualViewport.height) > 60;
    if (kbUp) {
      dummy.focus();
      ta.focus();
    }
  }

  function showDock(ta) {
    var p = api();
    if (p && p.setTarget) { p.setTarget(ta); activeTa = ta; }
  }
  function hideDock(apple) {
    var p = api();
    if (activeTa) clearImmune(activeTa);   // 恢复可编辑
    if (p && p.hide) p.hide();
    if (apple) appleMode = true;           // 只有 ✕ 才进入 Apple 模式
    activeTa = null;
  }

  function onEditorFocus(e) {
    var ta = e.target;
    if (!ta || !ta.classList || !ta.classList.contains('run-editor')) return;
    var zone = findZone(ta);
    if (!isBPLZone(zone)) return;          // Python 运行区：不弹我们的键盘
    if (thisTapApple) {                    // 本次点击要 Apple：只出苹果键盘，BBL 不自动出现
      thisTapApple = false;
      appleMode = false;                   // 一次性的
      clearImmune(ta);
      return;
    }
    showDock(ta);
    suppressApple(ta);                     // BBL 一出现就免疫 → 苹果键盘不可能弹出
  }

  function init() {
    // 焦点替身：永远不聚焦、不可见的 textarea，供 suppressApple 使用
    dummy = document.createElement('textarea');
    dummy.setAttribute('readonly', 'readonly');
    dummy.setAttribute('tabindex', '-1');
    dummy.style.position = 'absolute'; dummy.style.left = '-9999px'; dummy.style.top = '0';
    dummy.style.width = '1px'; dummy.style.height = '1px'; dummy.style.opacity = '0';
    document.body.appendChild(dummy);

    document.querySelectorAll('.run-zone, .run-para').forEach(function (zone) {
      var ta = zone.querySelector('.run-editor');
      if (!ta) return;
      ta.addEventListener('focus', onEditorFocus);
      zone.querySelectorAll('.run-btn').forEach(function (b) {
        b.addEventListener('click', function () { hideDock(); });   // 点运行 → 收起（不进 Apple 模式）
      });
      var sel = zone.querySelector('.run-lang');
      if (sel) sel.addEventListener('change', function () {
        if (!isBPLZone(zone)) hideDock();        // 切到 Python → 收起
      });
    });
    var outsideTap = function (e) {
      if (!activeTa) return;
      if (e.target && e.target.closest && (e.target.closest('#bpl-palette') || activeTa.contains(e.target))) return;
      hideDock();                                // 点页面其它地方 → 收起（不进 Apple 模式）
    };
    document.addEventListener('pointerdown', outsideTap, true);   // 触屏/鼠标：先于 click 触发，最可靠
    document.addEventListener('click', outsideTap, true);         // 桌面兜底（幂等）
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && activeTa) hideDock();  // Esc → 收起
    });
    // —— 手机端双键盘机制（仅触屏设备；桌面鼠标完全跳过）——
    var isCoarse = window.matchMedia ? window.matchMedia('(pointer:coarse)').matches : false;
    if (isCoarse) {
      // pointerdown 早于 focus：此刻决定免疫状态，iOS 就不会在 focus 时拉起原生键盘。
      // Apple 模式 → 本次点击走苹果键盘（BBL 不出现）；
      // BBL 在屏 → 保持/重申免疫；BBL 不在屏（首次）→ 预先免疫，只出 BBL，无闪烁。
      var onTaPointerDown = function (e) {
        var ta = e.target;
        if (!ta || !ta.classList || !ta.classList.contains('run-editor')) return;
        if (!isBPLZone(findZone(ta))) return;
        if (appleMode) { thisTapApple = true; clearImmune(ta); return; }
        thisTapApple = false;
        if (activeTa) suppressApple(ta); else setImmune(ta);
      };
      document.addEventListener('pointerdown', onTaPointerDown, true);
      // 点 BBL 键盘上任意键（CN/EN、筛选、字符、📖 等）→ 重申免疫，
      // 若键盘恰好还弹着则强制收起（✕ 除外：✕ 的职责是进入 Apple 模式）
      var onDockPointerDown = function (e) {
        if (!activeTa) return;
        if (!(e.target && e.target.closest && e.target.closest('#bpl-palette'))) return;
        if (e.target.closest('.bp-dock-close')) return;
        suppressApple(activeTa);
      };
      document.addEventListener('pointerdown', onDockPointerDown, true);
      // 右上角 ✕：收起 BBL + 进入 Apple 模式（textarea 恢复可编辑）
      document.addEventListener('click', function (e) {
        if (e.target && e.target.closest && e.target.closest('.bp-dock-close')) hideDock(true);
      });
    }
    // 手机 Chrome 原生键盘弹出时，把停靠键盘抬到键盘上方（Chrome iOS 尤其需要；
    // Chrome Android 布局视口已自动缩到键盘上方，这里算出≈0，不产生变化）。
    if (window.visualViewport) {
      var vv = window.visualViewport;
      var lift = function () {
        var r = document.getElementById('bpl-palette');
        if (!r) return;
        var kb = Math.max(0, window.innerHeight - vv.height);   // 原生键盘高度
        r.style.bottom = kb + 'px';
        var p = api(); if (p && p.refresh) p.refresh();          // 面板跟随重排
      };
      vv.addEventListener('resize', lift);
      vv.addEventListener('scroll', lift);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
