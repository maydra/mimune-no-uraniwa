/* 韓国語版と書き方が違う語に点線の下線を引き、タップ・クリックで小さな説明を出す。
   印は _tools/dp/mark_seishin.py が付ける: <span class="ko-note" data-ko="聖神">聖霊</span>
   data-note を付けると、その文をそのまま出す（ほかの本の注に使う）: <span class="ko-note" data-note="説明">…</span> */
(function () {
  var css = document.createElement('style');
  css.textContent =
    '.ko-note{text-decoration:underline dotted;text-decoration-thickness:1.5px;text-underline-offset:.22em;' +
    'text-decoration-color:#c0392b;cursor:help;-webkit-tap-highlight-color:transparent}' +
    'body.dark-mode .ko-note{text-decoration-color:#ff8a7a}' +
    'body .ko-note-tip.ko-note-tip{position:absolute;z-index:9999;max-width:min(18em,90vw);padding:.45em .75em;border-radius:8px;' +
    'font-size:.85rem;line-height:1.5;background:#333;color:#fff!important;box-shadow:0 2px 10px rgba(0,0,0,.25);pointer-events:none}' +
    'body.dark-mode .ko-note-tip.ko-note-tip{background:#f2f2f2;color:#222!important}';
  document.head.appendChild(css);

  var tip = null, owner = null;
  function hide() {
    if (tip) tip.remove();
    tip = owner = null;
  }
  function text(el) {
    return el.getAttribute('data-note') || 'ハングルでは「' + el.getAttribute('data-ko') + '（성신）」と書かれている';
  }
  function show(el) {
    hide();
    owner = el;
    tip = document.createElement('div');
    tip.className = 'ko-note-tip';
    tip.setAttribute('role', 'tooltip');
    tip.textContent = text(el);
    document.body.appendChild(tip);
    var r = el.getBoundingClientRect();
    var w = tip.offsetWidth;
    var left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, document.documentElement.clientWidth - w - 8));
    tip.style.left = (left + window.scrollX) + 'px';
    tip.style.top = (r.bottom + window.scrollY + 6) + 'px';
  }

  document.addEventListener('click', function (e) {
    var el = e.target.closest && e.target.closest('.ko-note');
    if (!el) { hide(); return; }
    // 見出しの中ではリンクに飛ばない
    e.preventDefault();
    e.stopPropagation();
    if (owner === el) hide(); else show(el);
  }, true);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') hide();
    else if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('ko-note')) {
      e.preventDefault();
      if (owner === e.target) hide(); else show(e.target);
    }
  });
  window.addEventListener('resize', hide);

  function init() {
    document.querySelectorAll('.ko-note').forEach(function (el) {
      el.tabIndex = 0;
      el.setAttribute('role', 'button');
      el.setAttribute('aria-label', el.textContent + '（' + text(el) + '）');
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
