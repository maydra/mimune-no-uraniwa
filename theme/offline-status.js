/* theme/offline-status.js — 「いまオフラインで見ています」の帯
 *
 * 保存したページはオフラインでもふだんと同じ見た目で開くので、いま電波が無いのか分からなかった。
 * つながっていないときだけ、ページのいちばん上に帯を出す（つながったら消す）。
 *   ・端末の電波が切れている → navigator.onLine
 *   ・電波はあるのにサイトに届かない（機内 Wi-Fi など）→ このページを保存分から出したかを sw.js に聞く
 * 全部のページに届くよう app-back.js から読む。offline.html は自分で案内を出すので何もしない（2026-12-25）
 */
(function () {
    'use strict';
    if (window.__offlineStatusReady) return;
    window.__offlineStatusReady = true;
    var me = document.currentScript;
    if (!me || !me.src) return;
    var ROOT = new URL('../', me.src).href;
    var fromCache = false;

    function draw() {
        var on = fromCache || navigator.onLine === false;
        var bar = document.getElementById('offline-bar');
        if (!on) { if (bar) bar.remove(); return; }
        if (bar || !document.body || document.getElementById('offline-page')) return;
        var s = document.createElement('style');
        s.textContent = '#offline-bar{display:block;box-sizing:border-box;width:100%;margin:0;padding:.55rem 76px .55rem 1rem;'
            + 'background:#8a4b00 !important;color:#fff !important;font-size:1rem;line-height:1.6;text-align:left}'
            + '#offline-bar a{color:#fff !important;text-decoration:underline;font-weight:700;white-space:nowrap}'
            + '@media print{#offline-bar{display:none}}';
        document.head.appendChild(s);
        bar = document.createElement('aside');
        bar.id = 'offline-bar';
        bar.setAttribute('role', 'status');
        bar.appendChild(document.createTextNode('📴 オフラインで表示中。保存した本だけ読めます　'));
        var a = document.createElement('a');
        a.href = ROOT + 'offline.html';
        a.textContent = '保存した本を見る';
        bar.appendChild(a);
        document.body.insertBefore(bar, document.body.firstChild);
    }

    window.addEventListener('offline', draw);
    window.addEventListener('online', function () { fromCache = false; draw(); });
    var sw = navigator.serviceWorker;
    if (sw && sw.controller) {
        sw.addEventListener('message', function (e) {
            if (e.data && e.data.type === 'NET_STATE') { fromCache = !!e.data.offline; draw(); }
        });
        if (sw.startMessages) sw.startMessages();
        sw.controller.postMessage({ type: 'NET_STATE?' });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', draw);
    else draw();
})();
