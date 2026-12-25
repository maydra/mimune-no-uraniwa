/* theme/app-back.js — アプリとして開いたときの「戻る」ボタン
 *
 * ホーム画面に追加してアプリとして開くと、ブラウザの戻るボタンが無い。
 * 検索結果やガチャから本文へ来ると、目次やトップでは元の一覧に戻れなかった。
 * そこでアプリのときだけ、左下に丸い「←」を浮かべる（ブラウザで見る人には出さない）。
 *   ・押すと一つ前のページへ。このサイトの中から来ていないとき（直接開いた）はトップへ
 *   ・トップページには出さない（戻る先が無い）
 *   ・右下（スマホ）・右上（PC）はテーマ切り替え、下の真ん中は知らせとガチャが使う
 *   ・家庭盟誓などは左下に字の大きさのボタン（#reader-font）があるので、その上に置く
 *
 * 全部のページに届かせるため、読書支援（reader.js）とは別のファイルにしてある。
 * theme/script.js を読むページはそこから、読まない独自の作りのページ（平和を愛する世界人として・
 * 式次第・404 など）は HTML か本の script.js から読む。2回読まれても1つしか出さない（2026-11-30）
 */
(function () {
    'use strict';
    if (window.__appBackReady) return;
    window.__appBackReady = true;

    // 「オフラインで表示中」の帯（offline-status.js）。アプリでないときも、全部のページに要るのでここから読む
    try {
        var self = document.currentScript, st = document.createElement('script');
        st.src = new URL('offline-status.js', self.src).href;
        document.head.appendChild(st);
    } catch (e) { }

    var app = false;
    try { app = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true; } catch (e) { }
    if (!app) return;

    // サイトの根（/mimune-no-uraniwa/）。自分が theme/ の下にいることから割り出す
    var ROOT = (function () {
        try {
            var me = document.currentScript;
            if (me && me.src) return new URL('../', me.src).pathname;
        } catch (e) { }
        return '/';
    })();

    function goBack(e) {
        var ref = '';
        try { ref = document.referrer ? new URL(document.referrer).origin : ''; } catch (err) { }
        if (ref === location.origin && history.length > 1) { e.preventDefault(); history.back(); }
    }

    function put() {
        if (document.getElementById('app-back')) return;
        var here = location.pathname;
        if (here === ROOT || here === ROOT + 'index.html' || here === ROOT + 'index') return;
        var s = document.createElement('style');
        s.textContent = '#app-back{position:fixed;left:14px;bottom:calc(18px + env(safe-area-inset-bottom,0px));z-index:9999;'
            + 'width:44px;height:44px;box-sizing:border-box;margin:0;padding:0;border-radius:50%;'
            + 'display:flex;align-items:center;justify-content:center;text-decoration:none !important;'
            + 'background:rgba(255,255,255,.2);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);'
            + 'border:1px solid rgba(255,255,255,.3);box-shadow:0 4px 15px rgba(0,0,0,.2);color:#e6e6f0 !important}'
            + 'body.light-mode #app-back,body:not(.dark-mode):not(.dark) #app-back{background:rgba(255,255,255,.85);'
            + 'border-color:rgba(0,0,0,.12);color:#333 !important}'
            + '#app-back svg{width:22px;height:22px;display:block}'
            + 'body:has(#reader-font) #app-back{bottom:calc(66px + env(safe-area-inset-bottom,0px))}'
            + '@media print{#app-back{display:none !important}}';
        document.head.appendChild(s);
        var a = document.createElement('a');
        a.id = 'app-back';
        a.href = ROOT;
        a.title = '戻る';
        a.setAttribute('aria-label', '戻る');
        a.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" '
            + 'stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
        a.addEventListener('click', goBack);
        document.body.appendChild(a);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', put);
    else put();
})();
