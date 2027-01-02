/* theme/reader.js — 長い本文ページの読書支援
 *
 * 1ページが2万〜5万字ある本が52冊あり、見出しも1ページに40個入る。
 * そこで「いま本のどこを読んでいるか」を常に出し、迷子にならないようにする。
 *
 *   ・上端の進捗バー
 *   ・現在位置バー（見出しの道筋。押すと目次が開く）
 *   ・目次の引き出し（見出し一覧＋いま読んでいる所を光らせる）
 *   ・しおり（前回の続きへ。トップと本の目次に「続きから読む」）
 *   ・手で挟むしおり（目次の引き出しの「ここにしおり」か b。トップと本の目次に一覧）
 *   ・拡大縮小しても読んでいた場所を保つ
 *   ・キーボード（← → で前後のページ、j k で見出し送り、t で目次、b でしおり）
 *
 * **位置は「画面の一番上にある文字が、本文の何文字目か」で持つ。**
 * 本文が <br> 区切りで段落タグの無い本が多く（生涯路程7は <p> が0個で <br> が647個）、
 * 要素を目印にできない。文字数なら、拡大しても字を大きくしても同じ場所に戻れる。
 *
 * theme/script.js から読み込まれる。HTML には手を入れない。
 */
(function () {
    'use strict';

    // 読み物ではないページ。目次・検索・ランダムには要らない。
    // GitHub Pages は …/index のように .html を省いても同じページを返すので、省いた形も同じに扱う
    // （省いた形だとホームが読み物とみなされ、「続きから読む」が出ていなかった。2026-10-24）
    var SKIP = /(?:^|\/)(index|mokuji|random|gacha|search-all|404|offline|test_output|google[0-9a-f]+)(?:\.html)?$/i;
    // 本文ではない所（ここの文字は数に入れない）
    // .dpc-fig・.dpc-note は原理講論の図（dp/charts.js）。出し入れで字数が変わると、しおりの位置がずれる
    var NOT_BODY = 'script,style,nav,rt,rp,.page-nav,.typo-box,#reader-ui,#reader-drawer,#reader-gacha,#reader-font,#reader-hl,#kundoku,.seikon-history,#stacked-header-container,.toc,.hits,.dpc-fig,.dpc-note';
    var TOP = 96;              // 「画面の上」とみなす高さ
    var MIN_CHARS = 0;         // 短いページにも出す（バーは小さいので全部につける。2027-01-02 ユーザー決定）
    var STORE = 'reader.pos.';
    var MARKS = 'reader.marks';    // 手で挟むしおり。何か所でも。新しい順
    var RECENT = 'reader.recent';  // ページをまたいだ「最後に読んだ所」。本ごとに1件、新しい順
    // サイトの根（/mimune-no-uraniwa/）。自分が theme/ の下にいることから割り出す
    var ROOT = (function () {
        try {
            var me = document.currentScript;
            if (me && me.src) return new URL('../', me.src).pathname;
        } catch (e) { }
        return '/';
    })();
    // data-only="gacha" で読まれたら、ガチャの一節に色を付けるだけにする（読書支援は出さない）。
    // 独自の作りの『平和を愛する世界人として』が、ガチャで来たときだけこうして読む
    // data-only="marks" は、同じ本で字を選んだときのマーカー・「誤植を報告」とルビだけを使う（読書支援のバーや引き出しは出さない）。
    // 『平和を愛する世界人として』がふだんこれで読む（2026-12-02、ユーザー「誤植報告とかマーキングとかが、平和を愛する世界人として、とか一部書籍に届いていない」）
    var ONLY = document.currentScript ? document.currentScript.getAttribute('data-only') : null;
    var MARKS_ONLY = ONLY === 'marks';
    var GACHA_ONLY = ONLY === 'gacha' || MARKS_ONLY;

    if (window.__readerReady) return;
    window.__readerReady = true;

    var nodes = [];            // 本文のテキストノード
    var starts = [];           // 各ノードが本文の何文字目から始まるか
    var total = 0;             // 本文の総字数
    var heads = [];            // 見出し
    var cur = 0;               // いま画面の上にある文字の位置
    var curDy = 0;             // その文字の行の上端が TOP からどれだけ上にあるか（0〜1行分）
    var curFig = null;         // 原理講論の図が画面の上にかかっているとき、その図と高さの割合（figAtTop）
    var ui = null, bar = null, crumb = null, drawer = null, items = [];
    var restoring = false;

    // ---- 本文の文字を数える ------------------------------------------------
    function collect() {
        nodes = []; starts = []; total = 0;
        var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
            acceptNode: function (n) {
                if (!n.nodeValue || !n.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
                var p = n.parentElement;
                if (!p || p.closest(NOT_BODY)) return NodeFilter.FILTER_REJECT;
                return NodeFilter.FILTER_ACCEPT;
            }
        });
        var n;
        while ((n = walker.nextNode())) {
            nodes.push(n); starts.push(total); total += n.nodeValue.length;
        }
    }

    function nodeIndex(pos) {        // 文字位置 → ノード番号（二分探索）
        var lo = 0, hi = nodes.length - 1, best = 0;
        while (lo <= hi) {
            var mid = (lo + hi) >> 1;
            if (starts[mid] <= pos) { best = mid; lo = mid + 1; } else { hi = mid - 1; }
        }
        return best;
    }

    // 画面の上にある文字は何文字目か。キャレット API で本文の字を直に拾う
    function caretAt(x, y) {
        var r = null;
        if (document.caretRangeFromPoint) {
            r = document.caretRangeFromPoint(x, y);
        } else if (document.caretPositionFromPoint) {
            var p = document.caretPositionFromPoint(x, y);
            if (p) { r = document.createRange(); r.setStart(p.offsetNode, p.offset); r.collapse(true); }
        }
        return r;
    }

    function posOfNode(node, offset) {
        var i = nodes.indexOf(node);
        if (i < 0) return -1;
        return starts[i] + Math.min(offset, node.nodeValue.length);
    }

    function topPos() {
        var w = window.innerWidth;
        // 中央・左寄り・右寄りと、少し下へずらしながら当てる（余白に当たると取れない）
        var xs = [w * 0.5, w * 0.35, w * 0.65], ys = [TOP, TOP + 24, TOP + 60, TOP + 120];
        for (var yi = 0; yi < ys.length; yi++) {
            for (var xi = 0; xi < xs.length; xi++) {
                var r = caretAt(xs[xi], ys[yi]);
                if (!r) continue;
                var p = posOfNode(r.startContainer, r.startOffset);
                if (p >= 0) return p;
            }
        }
        // 取れなければ、画面の高さの割合から見当をつける
        var h = document.documentElement.scrollHeight - window.innerHeight;
        return h > 0 ? Math.round(total * (window.scrollY / h)) : 0;
    }

    // pos 文字目の行の上端（画面の座標）。1文字ぶんの範囲で測る。幅0の範囲だと
    // 折り返しの境目で箱が取れず、段落ごと（<br> 区切りの本では本文全体の箱）の
    // 上端に飛んで、何行もずれていた
    function posTop(pos) {
        if (!nodes.length) return null;
        var i = nodeIndex(pos);
        var n = nodes[i], o = Math.min(pos - starts[i], n.nodeValue.length - 1);
        var r = document.createRange();
        for (var k = o; k < n.nodeValue.length; k++) {
            r.setStart(n, k); r.setEnd(n, k + 1);
            var rs = r.getClientRects();
            if (rs.length && rs[0].height) return rs[0].top;
        }
        return n.parentElement.getBoundingClientRect().top;
    }

    function scrollToPos(pos, keep) {
        var top = posTop(pos);
        if (top === null) return;
        restoring = true;
        window.scrollBy(0, top - (keep == null ? TOP : keep));
        setTimeout(function () { restoring = false; }, 60);
    }

    // ---- 図が画面の上にかかっているとき（2026-11-03） ------------------------
    // 原理講論の図（.dpc-fig）の字は数えないので、図が画面の上を覆うと topPos は本文の字を拾えず、
    // 画面の高さの割合からの見当になっていた。図は幅に合わせて高さも変わるので、図を出したまま
    // ウィンドウの幅を変えると、読んでいた所から何画面も飛んでいた（ユーザー「図表を出すとウィンドウ
    // サイズ変化時の位置維持が難しくなるっぽい」）。そこで「どの図の、上から何割の所が画面の上にあるか」を
    // 覚えて、その割合の所へ戻す。字の位置（cur）には図の直前の字（図を差し込んだ文の終わり）を入れる。
    // しおりで戻ったときや図を隠したときは、その文が画面の上に来て、すぐ下に図（か続きの文）が出る
    function figAtTop() {
        var list = document.querySelectorAll('.dpc-fig');
        for (var i = 0; i < list.length; i++) {
            var r = list[i].getBoundingClientRect();
            if (!r.height) continue;            // 隠している図
            if (r.top > TOP + 40) break;        // 図は上から順に並んでいる
            // 図の上の余白（1em ほど）にかかっているときも図で覚える。字を拾えず、図の下の字まで飛ぶため
            if (r.top - 32 <= TOP && TOP < r.bottom) {
                var into = TOP - r.top;
                return into >= 0 ? { el: list[i], frac: into / r.height, off: 0 } : { el: list[i], frac: 0, off: into };
            }
        }
        return null;
    }

    function posBefore(el) {         // el の直前にある本文の字（空白でない最後の字）
        var lo = 0, hi = nodes.length - 1, best = -1;
        while (lo <= hi) {
            var mid = (lo + hi) >> 1;
            if (el.compareDocumentPosition(nodes[mid]) & Node.DOCUMENT_POSITION_PRECEDING) { best = mid; lo = mid + 1; } else { hi = mid - 1; }
        }
        if (best < 0) return 0;
        var v = nodes[best].nodeValue, k = v.length - 1;
        while (k > 0 && /\s/.test(v.charAt(k))) k--;
        return starts[best] + k;
    }

    // 画面の上にある物を覚える（スクロールが止まったとき）
    function measure() {
        curFig = figAtTop();
        if (curFig) { cur = posBefore(curFig.el); curDy = 0; return; }
        cur = topPos();
        var t = posTop(cur);
        curDy = t === null ? 0 : Math.max(-80, Math.min(0, t - TOP));
    }

    // 覚えた所へ戻す。図が上にかかっていたなら、その図の同じ割合の所へ
    function backToCur() {
        var f = curFig;
        if (f && f.el.isConnected) {
            var r = f.el.getBoundingClientRect();
            if (r.height) {
                restoring = true;
                window.scrollBy(0, r.top + f.frac * r.height + f.off - TOP);
                setTimeout(function () { restoring = false; }, 60);
                return;
            }
        }
        scrollToPos(cur, TOP + curDy);
    }

    // ページの題を [ページの名前, 書名] に分ける。題の書き方は2通りある:
    //   「節の名前/書名」（古くからの書き方）
    //   「見出し | 書名 | み旨の裏庭」（2026-10 に検索向けに付け直したページ。書名の中に / を含むことがある）
    function titleParts() {
        var t = (document.title || '').replace(/\s*[|｜]\s*み旨の裏庭\s*$/, '');
        var bar = t.split(/\s*[|｜]\s*/);
        if (bar.length > 1) return [bar[0].trim(), bar.slice(1).join(' | ').replace(/^\/+/, '').trim()];
        var parts = t.split('/');
        if (parts.length > 1) return [parts.slice(0, -1).join('/').trim(), parts[parts.length - 1].trim()];
        return [t.trim(), ''];
    }

    // ---- 見出し ------------------------------------------------------------
    function clean(el) {
        var c = el.cloneNode(true);
        Array.prototype.forEach.call(c.querySelectorAll('rt,rp'), function (r) { r.remove(); });
        return (c.textContent || '').replace(/[◆▸▶･・]/g, ' ').replace(/\s+/g, ' ').trim();
    }

    function collectHeads() {
        heads = [];
        // ページの題と同じ見出し（多くの本は <h1> が <title> の写し）は道筋に出さない。
        // 「第一節　…／真の御父母様の生涯路程 7」と毎回出ても場所の手がかりにならない
        // 題は「第一節　…　家庭教会は私の天国/真の御父母様の生涯路程 7」のように
        // 「節の名前／書名」で書かれている。書名の方は、どのページでも同じなので
        // 場所の手がかりにならない。書名だけの見出しは並べず、節の名前に
        // くっついている書名は切り落とす
        var book = titleParts()[1];
        var flatBook = book.replace(/[\s　]/g, '');
        // 平和メッセージは節の見出しが <span class="subheading">（<h2> 相当として拾う。2026-11-29）
        var all = document.querySelectorAll('h1,h2,h3,h4,h5,h6,span.subheading');
        Array.prototype.forEach.call(all, function (h) {
            if (h.closest(NOT_BODY) || h.classList.contains('page-title')) return;
            var t = clean(h);
            if (!t) return;
            var flat = t.replace(/[\s　]/g, '');
            var isTitle = flatBook.length > 3 && flat === flatBook;
            if (!isTitle && flatBook.length > 3 && flat.length > flatBook.length &&
                flat.slice(-flatBook.length) === flatBook) {
                t = t.replace(/[\s　]*[\/／][\s　]*[^\/／]*$/, '').trim() || t;
            }
            heads.push({ el: h, level: /^H\d$/.test(h.tagName) ? +h.tagName.substring(1) : 2, text: t, isTitle: !!isTitle });
        });
        // ページの頭では、同じ節の名前が二度書いてあることがある（<h1> が <title> の
        // 写しで、少し下に同じ名前が <h2> で入る。題の方は切れていることもある）。
        // 書名だけの見出しを飛ばして並べ直し、隣り合う二つが同じ言い換えなら前を落とす
        var live = heads.filter(function (h) { return !h.isTitle; }).slice(0, 4);
        for (var i = 0; i < live.length - 1; i++) {
            var a = live[i].text.replace(/[\s　]/g, '');
            var b = live[i + 1].text.replace(/[\s　]/g, '');
            if (a.length < 6 || b.length < 6) continue;
            if (a.indexOf(b) === 0 || b.indexOf(a) === 0) live[i].isTitle = true;
        }
        depths();
    }

    // 見出しの深さは、そのページに出てくる段だけで数え直す。
    // 本によって始まりが <h2> だったり <h4> だったりするので、タグの数字を
    // そのまま使うと、一番浅い見出しが深い所から始まってしまう
    function depths() {
        var used = [];
        heads.forEach(function (h) {
            if (h.isTitle) return;
            if (used.indexOf(h.level) < 0) used.push(h.level);
        });
        used.sort(function (a, b) { return a - b; });
        heads.forEach(function (h) {
            var d = used.indexOf(h.level);
            h.depth = d < 0 ? 0 : Math.min(d, 4);
        });
    }

    function currentHead() {
        var found = -1;
        for (var i = heads.length - 1; i >= 0; i--) {
            if (heads[i].el.getBoundingClientRect().top <= TOP + 8) { found = i; break; }
        }
        return found;
    }

    function pathTo(i) {
        if (i < 0) return [];
        var out = [heads[i]], lv = heads[i].level;
        for (var k = i - 1; k >= 0; k--) {
            if (heads[k].level < lv) { out.unshift(heads[k]); lv = heads[k].level; }
        }
        return out;
    }

    // ---- 画面を作る --------------------------------------------------------
    function css() {
        var s = document.createElement('style');
        s.id = 'reader-style';
        s.textContent = [
            '#reader-ui{position:fixed;inset:0 0 auto 0;z-index:9000;pointer-events:none;font-family:inherit;padding-right:72px}',
            '#reader-progress{height:3px;width:0;background:linear-gradient(90deg,#6366f1,#ec4899);transition:width .12s linear}',
            '#reader-crumb{pointer-events:auto;display:none;align-items:center;gap:.4em;max-width:min(96vw,1000px);',
            'margin:.35rem auto 0;padding:.35em .9em;border-radius:999px;font-size:.78rem;line-height:1.4;',
            'background:rgba(255,255,255,.92);color:#333;border:1px solid rgba(0,0,0,.08);',
            'box-shadow:0 2px 10px rgba(0,0,0,.10);cursor:pointer;',
            'white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
            '#reader-crumb.on{display:flex}',
            '#reader-crumb .sep{opacity:.45;margin:0 .15em;flex:0 0 auto}',
            '#reader-crumb .tail{font-weight:600}',
            '#reader-crumb>span:not(.sep):not(.menu):not(.dpc-chip):not(.find-chip){overflow:hidden;text-overflow:ellipsis}',
            '#reader-crumb>span:not(.sep):not(.menu):not(.tail):not(.dpc-chip):not(.find-chip){flex:0 1 auto;opacity:.72;max-width:12em}',
            '#reader-crumb .tail{flex:1 1 auto;min-width:4em}',
            '#reader-crumb .menu{flex:0 0 auto;margin-left:.5em;opacity:.55;font-size:.9em}',
            // 原理講論の「図」（dp/charts.js）。読んでいる途中でもすぐ押せるように帯に置く
            '#reader-crumb .dpc-chip{flex:0 0 auto;margin-left:.6em;padding:0 .6em;border-radius:999px;font-weight:700;',
            'border:1px solid rgba(127,127,127,.45);opacity:.6}',
            '#reader-crumb .dpc-chip[aria-pressed="true"]{opacity:1;background:rgba(99,102,241,.18);border-color:rgba(99,102,241,.6)}',
            'body.dark-mode #reader-crumb{background:rgba(26,26,46,.92);color:#e6e6f0;border-color:rgba(255,255,255,.14)}',
            // このページ内を探す（帯の🔍と、上に出る欄）
            '#reader-crumb .find-chip{flex:0 0 auto;margin-left:.5em;padding:0 .35em;opacity:.75}',
            'body.reader-finding #reader-crumb{visibility:hidden}',
            '#reader-find{position:fixed;top:0;left:0;right:0;z-index:9500;display:none;padding:.4rem .5rem;pointer-events:none}',
            '#reader-find.on{display:block}',
            '#reader-find form{pointer-events:auto;display:flex;align-items:center;gap:.3rem;max-width:640px;margin:0 auto;',
            'padding:.3rem .35rem .3rem .8rem;border-radius:999px;background:rgba(255,255,255,.97);color:#333;',
            'border:1px solid rgba(0,0,0,.12);box-shadow:0 3px 14px rgba(0,0,0,.16)}',
            'body.dark-mode #reader-find form{background:rgba(26,26,46,.97);color:#e6e6f0;border-color:rgba(255,255,255,.16)}',
            // 16px より小さいと iPhone が画面を拡大してしまう
            '#reader-find input{flex:1 1 auto;min-width:0;font:inherit;font-size:16px;border:0;outline:0;background:none;color:inherit;padding:.3em 0}',
            '#reader-find input::-webkit-search-cancel-button{display:none}',
            '#reader-find .n{flex:0 0 auto;font-size:.8rem;opacity:.65;white-space:nowrap;font-variant-numeric:tabular-nums}',
            '#reader-find .n.none{color:#dc2626;opacity:1}',
            '#reader-find button{flex:0 0 auto;font:inherit;font-size:.85rem;width:2.2em;height:2.2em;border:0;border-radius:50%;',
            'background:rgba(127,127,127,.14);color:inherit;cursor:pointer;padding:0}',
            '::highlight(reader-find){background-color:rgba(250,204,21,.45)}',
            '::highlight(reader-find-cur){background-color:rgba(249,115,22,.85);color:#000}',
            '#reader-drawer{position:fixed;inset:0;z-index:10000;display:none;pointer-events:auto}',
            '#reader-drawer.on{display:block}',
            '#reader-drawer .veil{position:absolute;inset:0;background:rgba(0,0,0,.35)}',
            '#reader-drawer .panel{position:absolute;top:0;right:0;height:100%;width:min(86vw,380px);',
            'background:#fff;color:#222;overflow:auto;-webkit-overflow-scrolling:touch;',
            'box-shadow:-8px 0 28px rgba(0,0,0,.18);padding:1rem .9rem 3rem}',
            'body.dark-mode #reader-drawer .panel{background:#1a1a2e;color:#e6e6f0}',
            '#reader-drawer h4{margin:.2rem 0 .7rem;font-size:.95rem;opacity:.75;font-weight:600}',
            '#reader-drawer a.item{display:block;position:relative;padding:.42em .5em;border-radius:7px;',
            'text-decoration:none;color:inherit !important;font-size:.88rem;line-height:1.45}',
            '#reader-drawer a.item:hover{background:rgba(127,127,127,.14)}',
            '#reader-drawer a.item.here{background:rgba(99,102,241,.16)}',
            '#reader-drawer a.item.here::after{content:"";position:absolute;left:-.55rem;top:.5em;bottom:.5em;',
            'width:3px;border-radius:2px;background:#6366f1}',
            // 段が深くなるほど左へ下げ、字を小さく薄くする。縦線で親子を見せる
            '#reader-drawer .d0{font-weight:700;margin-top:.55em}',
            '#reader-drawer .d0:first-child{margin-top:0}',
            '#reader-drawer .d1,#reader-drawer .d2,#reader-drawer .d3,#reader-drawer .d4{',
            'border-left:1px solid rgba(127,127,127,.3)}',
            '#reader-drawer .d1{margin-left:.55em;padding-left:.85em;font-size:.855rem}',
            '#reader-drawer .d2{margin-left:1.5em;padding-left:.85em;font-size:.83rem;opacity:.88}',
            '#reader-drawer .d3{margin-left:2.45em;padding-left:.85em;font-size:.81rem;opacity:.8}',
            '#reader-drawer .d4{margin-left:3.4em;padding-left:.85em;font-size:.79rem;opacity:.74}',
            '#reader-drawer a.item.here{opacity:1;font-weight:700}',
            '#reader-drawer .tools{margin:.2rem 0 1rem;display:flex;flex-wrap:wrap;gap:.4rem}',
            '#reader-drawer .tools a{flex:1 1 auto;text-align:center;padding:.5em .7em;border-radius:8px;',
            'font-size:.82rem;text-decoration:none;background:rgba(127,127,127,.14);color:inherit !important}',
            '#reader-drawer .side{margin-top:1.2rem;border-top:1px solid rgba(127,127,127,.25);padding-top:.7rem}',
            '#reader-drawer .side a{display:block;padding:.5em .5em;font-size:.82rem;line-height:1.5;','text-decoration:none;color:inherit !important;border-radius:7px}','#reader-drawer .side a:hover{background:rgba(127,127,127,.14)}','#reader-drawer .side a>span{display:block;opacity:.55;font-size:.74rem}','#reader-drawer .side a>em{display:block;opacity:.6;font-size:.74rem;font-style:normal}','#reader-drawer .side a>b{display:block;font-weight:600}',
            '#reader-drawer .side span{opacity:.6;font-size:.74rem}',
            '#reader-resume,#reader-gacha{pointer-events:auto;position:fixed;left:50%;transform:translateX(-50%);bottom:1.1rem;',
            'z-index:10001;display:none;align-items:center;gap:.6em;padding:.55em .8em .55em 1em;border-radius:999px;',
            'font-size:.83rem;background:rgba(30,30,40,.92);color:#fff;box-shadow:0 4px 18px rgba(0,0,0,.28)}',
            '#reader-resume.on,#reader-gacha.on{display:flex}',
            '#reader-resume button,#reader-gacha button,#reader-gacha a{font:inherit;color:#fff !important;background:rgba(255,255,255,.18);border:0;',
            'border-radius:999px;padding:.35em .9em;cursor:pointer;text-decoration:none;white-space:nowrap}',
            '#reader-resume .x,#reader-gacha .x{background:none;padding:.2em .5em;opacity:.7}',
            // ガチャの札。本の名前が長ければ切る。スマホでは右下の色の切り替えボタンをよけて左に寄せる
            '#reader-gacha{max-width:calc(100vw - 1.5rem);box-sizing:border-box}',
            '#reader-gacha span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
            '@media (max-width:768px){#reader-gacha{left:.75rem;transform:none;max-width:calc(100vw - 5.4rem)}}',
            // ガチャで当たった一節。蛍光ペンの色（<mark> の黄色い地と黒い字は使わない）
            'mark.reader-gacha-hit{background-color:rgba(250,204,21,.38);color:inherit;padding:0}',
            // 暗い色は body.dark-mode（『平和を愛する世界人として』だけは body.dark）
            'body.dark-mode mark.reader-gacha-hit,body.dark mark.reader-gacha-hit{background-color:rgba(250,204,21,.24)}',
            '#reader-drawer .tools a.pin{flex:1 1 100%;font-weight:700;background:rgba(99,102,241,.18)}',
            '#reader-drawer .font{flex:1 1 100%;display:flex;align-items:center;gap:.3rem;font-size:.8rem;opacity:.9}',
            '#reader-drawer .font span{flex:0 0 auto;opacity:.7;margin-right:.2rem}',
            '#reader-drawer .font button{flex:1 1 auto;font:inherit;padding:.4em .2em;border:1px solid rgba(127,127,127,.3);',
            'border-radius:8px;background:none;color:inherit;cursor:pointer}',
            '#reader-drawer .font button[aria-pressed="true"]{background:rgba(99,102,241,.18);border-color:rgba(99,102,241,.5);font-weight:700}',
            '#reader-drawer .font i{display:inline-block;width:.7em;height:.7em;border-radius:50%;margin-right:.3em;vertical-align:-.05em;border:1px solid rgba(127,127,127,.45)}',
            '#reader-drawer .font button[aria-pressed="false"]{opacity:.55;text-decoration:line-through}',
            '#reader-drawer .marks{margin:0 0 1rem}',
            '#reader-drawer .marks:empty{display:none}',
            '#reader-drawer .mark{display:flex;align-items:flex-start;gap:.3em;border-radius:7px}',
            '#reader-drawer .mark:hover{background:rgba(127,127,127,.14)}',
            '#reader-drawer .mark a{flex:1 1 auto;padding:.42em .5em;text-decoration:none;color:inherit !important;',
            'font-size:.84rem;line-height:1.45}',
            '#reader-drawer .mark a span{display:block;opacity:.55;font-size:.74rem}',
            '#reader-drawer .mark button{flex:0 0 auto;font:inherit;font-size:.9rem;background:none;border:0;',
            'color:inherit;opacity:.5;padding:.4em .6em;cursor:pointer}',
            '#reader-toast{position:fixed;left:50%;transform:translateX(-50%);bottom:1.1rem;z-index:10002;display:none;',
            'padding:.55em 1.1em;border-radius:999px;font-size:.85rem;background:rgba(30,30,40,.92);color:#fff;',
            'box-shadow:0 4px 18px rgba(0,0,0,.28)}',
            '#reader-toast.on{display:block}',
            // 本文ページの題。各ページの <style> が clamp(2rem,6vw,3.5rem)・太さ900 で
            // 出していて、30字を超える節の名前には大きすぎる。読み物のページだけ抑える
            // （書籍の目次ページは今までどおり大きく出す）
            'body.reader-on h1{font-size:clamp(1.35rem,2.4vw,1.95rem) !important;line-height:1.4 !important;',
            'letter-spacing:.02em !important;margin-bottom:1rem !important;text-shadow:none !important}',
            // 題の後ろに付いている書名は、小さく下の行へ回す
            'body.reader-on h1 .reader-book{display:block;font-size:.58em;font-weight:600;opacity:.72;margin-top:.3em}',
            'body.reader-on h1 .reader-book .sep{display:none}',
            '@media print{#reader-ui,#reader-find,#reader-drawer,#reader-resume,#reader-gacha,#reader-toast{display:none !important}}'
        ].join('');
        document.head.appendChild(s);
    }

    function build() {
        ui = document.createElement('div');
        ui.id = 'reader-ui';
        ui.innerHTML = '<div id="reader-progress"></div><div id="reader-crumb" role="button" tabindex="0"></div>';
        document.body.appendChild(ui);
        bar = ui.querySelector('#reader-progress');
        crumb = ui.querySelector('#reader-crumb');

        drawer = document.createElement('div');
        drawer.id = 'reader-drawer';
        drawer.innerHTML = '<div class="veil"></div><div class="panel"><div class="tools"></div>'
            + '<div class="marks"></div>'
            + '<h4>このページの見出し</h4><div class="list"></div><div class="side"></div></div>';
        document.body.appendChild(drawer);

        // 帯の「図」だけは引き出しを開かずに図を出し入れする
        crumb.addEventListener('click', function (e) {
            if (e.target.closest && e.target.closest('.dpc-chip')) { e.stopPropagation(); toggleCharts(); return; }
            if (e.target.closest && e.target.closest('.find-chip')) { e.stopPropagation(); openFind(); return; }
            openDrawer();
        });
        crumb.addEventListener('keydown', function (e) {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            if (e.target.closest && e.target.closest('.dpc-chip')) toggleCharts();
            else if (e.target.closest && e.target.closest('.find-chip')) openFind();
            else openDrawer();
        });
        document.addEventListener('dpcharts', function () { onScroll(); });
        drawer.querySelector('.veil').addEventListener('click', closeDrawer);

        fillDrawer();
    }

    // ページの題が「節の名前／書名」になっているとき、書名を小さい行へ回す。
    // 字は1文字も変えず、後ろ半分を <span> で包むだけ
    function splitTitle() {
        var h = document.querySelector('h1');
        if (!h || h.closest(NOT_BODY) || h.childNodes.length !== 1) return;
        var node = h.firstChild;
        if (!node || node.nodeType !== 3) return;
        var m = node.nodeValue.match(/^([\s\S]*\S)([\s　]*[\/／][\s　]*)(\S[\s\S]*)$/);
        if (!m || m[1].length < 4 || m[3].length < 4) return;
        var span = document.createElement('span');
        span.className = 'reader-book';
        // 区切りの「／」は行が分かれるので見せない。ただし字は残す
        // （h1 の textContent は今までどおり「節の名前／書名」のまま）
        var sep = document.createElement('i');
        sep.className = 'sep';
        sep.textContent = m[2];
        span.appendChild(sep);
        span.appendChild(document.createTextNode(m[3]));
        node.nodeValue = m[1];
        h.appendChild(span);
    }

    // そのページの「目次」ボタンが指している所。本によっては本の目次が
    // 篇ごとに分かれているので、index.html と決め打ちしない
    function tocHref() {
        var nav = document.querySelector('.page-nav');
        var hit = 'index.html';
        if (nav) {
            Array.prototype.forEach.call(nav.querySelectorAll('a'), function (a) {
                if ((a.textContent || '').replace(/[\s　]/g, '') === '目次') {
                    hit = a.getAttribute('href') || hit;
                }
            });
        }
        return hit;
    }

    function bookSlug() {
        var seg = location.pathname.split('/').filter(Boolean);
        return seg.length >= 2 ? seg[seg.length - 2] : '';
    }

    function fillDrawer() {
        var list = drawer.querySelector('.list');
        items = heads.map(function (h, i) {
            if (h.isTitle) return null;            // 題そのものの見出しは並べない
            var a = document.createElement('a');
            a.className = 'item d' + h.depth;
            a.href = '#';
            a.textContent = h.text;
            a.addEventListener('click', function (e) {
                e.preventDefault();
                closeDrawer();
                h.el.scrollIntoView({ block: 'start' });
                window.scrollBy(0, -TOP + 20);
            });
            list.appendChild(a);
            return a;
        });
        if (!heads.length) {
            drawer.querySelector('h4').style.display = 'none';
        }

        // 道具（この本の目次・この書籍の中で検索）
        var tools = drawer.querySelector('.tools');
        var pin = document.createElement('a');
        pin.href = '#';
        pin.className = 'pin';
        pin.textContent = '🔖 ここにしおり';
        pin.addEventListener('click', function (e) { e.preventDefault(); closeDrawer(); addMark(); });
        tools.appendChild(pin);
        var fq = document.createElement('a');
        fq.href = '#';
        fq.className = 'pin';
        fq.textContent = '🔍 このページ内を検索';
        fq.addEventListener('click', function (e) { e.preventDefault(); closeDrawer(); openFind(); });
        tools.appendChild(fq);
        tools.appendChild(fontControl());
        var mk = markerControl();
        if (mk) tools.appendChild(mk);
        var ch = chartControl();
        if (ch) tools.appendChild(ch);
        var src = tocHref();
        var toc = document.createElement('a');
        toc.href = src;
        toc.textContent = 'この本の目次';
        tools.appendChild(toc);
        var slug = bookSlug();
        if (slug) {
            // 目次が篇ごとに分かれている本では、検索もその篇の中だけにして、
            // 戻り先もその篇の目次にする。篇の名前は題（「…／第一篇　神様／…」）から
            var part = (document.title || '').match(/第[〇一二三四五六七八九十]+篇/);
            var q = document.createElement('a');
            q.href = '../search-all.html?book=' + encodeURIComponent(slug)
                + (part && src !== 'index.html'
                    ? '&part=' + encodeURIComponent(part[0]) + '&back=' + encodeURIComponent(src)
                    : '');
            q.textContent = 'この書籍の中で検索';
            tools.appendChild(q);
        }

        // 前後のページ（既にある page-nav から拾う）
        var side = drawer.querySelector('.side');
        var nav = document.querySelector('.page-nav');
        if (nav) {
            Array.prototype.forEach.call(nav.querySelectorAll('a'), function (a) {
                var label = (a.textContent || '').replace(/[←→\s]/g, '');
                if (label !== '前へ' && label !== '次へ') return;
                var link = document.createElement('a');
                link.href = a.getAttribute('href');
                link.innerHTML = '<span>' + label + '</span><br>' + a.getAttribute('href');
                link.dataset.role = label;
                side.appendChild(link);
            });
            titles(side);
        }
    }

    // 前後のページの見出しは、本の目次ページを1回だけ読んで拾う（本ごとに覚える）。
    // 節の名前だけだと「第三節」がどの篇のどの章の話か分からないので、目次の中で
    // その行より上にある浅い段（篇・章）を親として一緒に出す。
    function titles(side) {
        var links = side.querySelectorAll('a[data-role]');
        if (!links.length) return;
        var src = tocHref();
        var key = 'reader.titles.' + bookSlug() + '.' + src;

        var apply = function (map) {
            Array.prototype.forEach.call(links, function (a) {
                var file = (a.getAttribute('href') || '').split('/').pop().split('#')[0];
                var it = map[file];
                if (!it) return;
                a.innerHTML = '<span>' + a.dataset.role + '</span>'
                    + (it.up ? '<em>' + esc(it.up) + '</em>' : '')
                    + '<b>' + esc(it.name) + '</b>';
                var real = document.querySelector('.page-nav a[href="' + a.getAttribute('href') + '"]');
                if (real) real.title = (it.up ? it.up + ' / ' : '') + it.name;
            });
        };

        try {
            var cached = sessionStorage.getItem(key);
            if (cached) { apply(JSON.parse(cached)); return; }
        } catch (e) { }

        fetch(src).then(function (r) { return r.ok ? r.text() : null; }).then(function (html) {
            if (!html) return;
            var doc = new DOMParser().parseFromString(html, 'text/html');
            var map = {};
            var stack = [];
            var clean = function (el) {
                var c = el.cloneNode(true);
                Array.prototype.forEach.call(c.querySelectorAll('rt,rp'), function (r) { r.remove(); });
                return (c.textContent || '').replace(/\s+/g, ' ').trim();
            };
            Array.prototype.forEach.call(doc.querySelectorAll('li'), function (li) {
                var m = (li.className || '').match(/lv(\d)/);
                var lv = m ? +m[1] : 9;
                var text = clean(li);
                if (!text) return;
                var a = li.querySelector('a[href]');
                if (!a) {                       // 見出しの行（篇・章）。親として覚える
                    stack = stack.filter(function (s) { return s.lv < lv; });
                    stack.push({ lv: lv, text: text });
                    return;
                }
                var f = (a.getAttribute('href') || '').split('/').pop().split('#')[0];
                if (!/\.html?$/i.test(f) || map[f]) return;
                var up = stack.filter(function (s) { return s.lv < lv; })
                    .map(function (s) { return s.text; }).join(' ／ ');
                map[f] = { up: up.slice(0, 80), name: text.slice(0, 60) };
            });
            try { sessionStorage.setItem(key, JSON.stringify(map)); } catch (e) { }
            apply(map);
        }).catch(function () { });
    }

    // 引き出しはいつも一番上（しおり・文字・色・図）で開く。前は、いま読んでいる見出しが
    // 見える所まで下げて開いていたので、長いページでは道具が上に隠れていた
    // （2026-11-02、ユーザー「いつも道具が見える一番上で開く方がよさそう」）
    function openDrawer() {
        drawerMarks();
        drawer.classList.add('on');
        drawer.querySelector('.panel').scrollTop = 0;
        markHere();
    }
    function closeDrawer() { drawer.classList.remove('on'); }

    // 最初の見出しより前で帯に出す名前。h1 の節の名前（書名は splitTitle が .reader-book に分けてある）
    function pageName() {
        var h = document.querySelector('h1');
        if (h && !h.closest(NOT_BODY)) {
            var t = h.firstChild && h.firstChild.nodeType === 3 ? h.firstChild.nodeValue : h.textContent;
            t = (t || '').replace(/\s+/g, ' ').trim();
            if (t) return t;
        }
        return (document.title || '').split(/\s*[|｜]\s*/)[0] || 'このページ';
    }

    // ---- このページ内を探す（2026-12-06） ----------------------------------------
    // ユーザー「特にスマホで、ブラウザ上で使うような検索をクイックで出来るような『クイック検索』あるといいな」
    // 「iPhone Safari のページ内検索とかって出すのにひと手間かかる」「ぱんくずから検索だすと、書籍分検索しちゃう」。
    // 帯の🔍（か引き出しの「このページ内を検索」、キーボードなら /）で上に欄を出し、当たりを全部薄く、
    // いまの1つを濃く塗る。塗るのは CSS Custom Highlight API で、本文の字には手を入れない（しおりの字数が変わらない）。
    // 字は改行・空白を抜いて比べるので、行をまたいだ語にも当たる。あいまい検索（search-fuzzy.js）が読めれば表記ゆれも拾う。
    var find = null;      // 欄
    var fHay = '', fMap = null, fHits = [], fAt = -1, fQ = null, fT = null;
    var FIND_KEY = 'reader.find';
    var fuzzyAsked = false;

    function loadFuzzy() {
        if (fuzzyAsked || window.MimuneFuzzy) return;
        fuzzyAsked = true;
        var s = document.createElement('script');
        s.src = ROOT + 'search-fuzzy.js';
        s.onload = function () { if (find && find.classList.contains('on')) { fQ = null; runFind(); } };
        document.head.appendChild(s);
    }

    // 全角の英数字は半角に、英字は小文字に（字数は変わらない）
    function fold(s) {
        return s.replace(/[！-～]/g, function (c) {
            return String.fromCharCode(c.charCodeAt(0) - 0xFEE0);
        }).toLowerCase();
    }

    // 本文の字を、空白を抜いてつなぐ。fMap[i] は i 字目が本文の何文字目か（collect() の数え方）
    function buildHay() {
        collect();
        var raw = nodes.map(function (n) { return n.nodeValue; }).join('');
        var low = fold(raw);
        if (low.length !== raw.length) low = raw;     // 小文字にして字数が変わる字があれば、そのまま
        var out = [], map = new Int32Array(low.length);
        var k = 0;
        for (var i = 0; i < low.length; i++) {
            var c = low.charAt(i);
            if (/\s/.test(c)) continue;
            out.push(c); map[k++] = i;
        }
        fHay = out.join('');
        fMap = map.subarray(0, k);
    }

    function rangeAt(a, b) {    // 本文の a 文字目から b 文字目の手前まで
        var r = document.createRange();
        var i = nodeIndex(a), j = nodeIndex(b - 1);
        r.setStart(nodes[i], a - starts[i]);
        r.setEnd(nodes[j], b - starts[j]);
        return r;
    }

    function buildFind() {
        find = document.createElement('div');
        find.id = 'reader-find';
        find.innerHTML = '<form role="search"><input type="search" enterkeyhint="search" autocomplete="off" autocorrect="off"'
            + ' autocapitalize="off" spellcheck="false" placeholder="このページ内を検索" aria-label="このページ内を検索">'
            + '<span class="n" aria-live="polite"></span>'
            + '<button type="button" data-a="prev" aria-label="前の当たり">▲</button>'
            + '<button type="button" data-a="next" aria-label="次の当たり">▼</button>'
            + '<button type="button" data-a="close" aria-label="閉じる">✕</button></form>';
        document.body.appendChild(find);
        var input = find.querySelector('input');
        var composing = false;
        input.addEventListener('compositionstart', function () { composing = true; });
        input.addEventListener('compositionend', function () { composing = false; later(); });
        input.addEventListener('input', function (e) { if (!composing && !e.isComposing) later(); });
        input.addEventListener('keydown', function (e) {
            if (e.key === 'Escape') { e.preventDefault(); closeFind(); }
        });
        // 「検索」キー（Enter）: 次の当たりへ。スマホはキーボードを閉じて本文を見せる
        find.querySelector('form').addEventListener('submit', function (e) {
            e.preventDefault();
            clearTimeout(fT);
            if (fQ !== norm(input.value)) runFind(); else step(1);
            if (matchMedia('(pointer:coarse)').matches) input.blur();
        });
        find.addEventListener('click', function (e) {
            var a = e.target.getAttribute && e.target.getAttribute('data-a');
            if (a === 'prev') step(-1);
            else if (a === 'next') step(1);
            else if (a === 'close') closeFind();
        });
        // iPhone でキーボードが出ているとき、欄を見えている所の上に付いていかせる
        var vv = window.visualViewport;
        if (vv) {
            var stick = function () {
                if (!find.classList.contains('on')) return;
                find.style.transform = 'translateY(' + Math.max(0, vv.offsetTop) + 'px)';
            };
            vv.addEventListener('resize', stick);
            vv.addEventListener('scroll', stick);
        }
    }

    function norm(s) { return fold(String(s || '')).replace(/\s+/g, ''); }

    function later() {
        clearTimeout(fT);
        fT = setTimeout(runFind, 250);
    }

    function openFind() {
        if (!find) buildFind();
        loadFuzzy();
        var input = find.querySelector('input');
        // 選んでいた字があればそれを、無ければ前に探した語を入れておく
        var sel = '';
        try { sel = String(window.getSelection() || '').trim(); } catch (e) { }
        if (sel && sel.length <= 40 && sel.indexOf('\n') < 0) input.value = sel;
        else if (!input.value) { try { input.value = sessionStorage.getItem(FIND_KEY) || ''; } catch (e) { } }
        find.classList.add('on');
        document.body.classList.add('reader-finding');
        buildHay();
        fQ = null;
        // キーボードを出すには、押したその場で focus する（iPhone）
        input.focus();
        try { input.select(); } catch (e) { }
        runFind();
    }

    function closeFind() {
        if (!find || !find.classList.contains('on')) return;
        clearTimeout(fT);
        find.classList.remove('on');
        find.style.transform = '';
        document.body.classList.remove('reader-finding');
        find.querySelector('input').blur();
        paint();
        fHits = []; fAt = -1; fQ = null;
        if (window.CSS && CSS.highlights) { CSS.highlights.delete('reader-find'); CSS.highlights.delete('reader-find-cur'); }
    }

    function runFind() {
        if (!find) return;
        var input = find.querySelector('input');
        var q = norm(input.value);
        if (q === fQ) return;
        fQ = q;
        try { sessionStorage.setItem(FIND_KEY, input.value.trim()); } catch (e) { }
        fHits = []; fAt = -1;
        if (q) {
            var src;
            try {
                src = window.MimuneFuzzy ? window.MimuneFuzzy.expand(q) : q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                new RegExp(src);
            } catch (e) { src = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
            var re = new RegExp(src, 'g'), m;
            while ((m = re.exec(fHay)) !== null) {
                if (!m[0].length) { re.lastIndex++; continue; }
                var a = fMap[m.index], b = fMap[m.index + m[0].length - 1] + 1;
                var p = nodes[nodeIndex(a)].parentElement;
                // 畳まれて見えていない所（閉じたタブなど）は数えない
                if (p && !p.getClientRects().length) continue;
                fHits.push([a, b]);
                if (fHits.length >= 3000) break;
            }
        }
        // いま読んでいる所から先の、最初の当たりへ（頭へは戻さない）
        if (fHits.length) {
            fAt = 0;
            for (var i = 0; i < fHits.length; i++) { if (fHits[i][0] >= cur) { fAt = i; break; } }
        }
        paint();
        show();
    }

    function step(d) {
        if (!fHits.length) return;
        fAt = (fAt + d + fHits.length) % fHits.length;
        paint();
        show();
    }

    function paint() {
        var n = find && find.querySelector('.n');
        if (n) {
            n.textContent = !fQ ? '' : fHits.length ? (fAt + 1) + ' / ' + fHits.length : '0件';
            n.classList.toggle('none', !!fQ && !fHits.length);
        }
        if (!(window.CSS && CSS.highlights && window.Highlight)) return;
        if (!fHits.length) { CSS.highlights.delete('reader-find'); CSS.highlights.delete('reader-find-cur'); return; }
        var all = new Highlight();
        fHits.forEach(function (h, i) { if (i !== fAt) all.add(rangeAt(h[0], h[1])); });
        CSS.highlights.set('reader-find', all);
        CSS.highlights.set('reader-find-cur', new Highlight(rangeAt(fHits[fAt][0], fHits[fAt][1])));
    }

    // いまの当たりを、欄とキーボードに隠れない所（見えている高さの3割あたり）へ
    function show() {
        if (fAt < 0) return;
        var r = rangeAt(fHits[fAt][0], fHits[fAt][1]);
        var box = r.getBoundingClientRect();
        if (!box.height && !box.width) return;
        var vv = window.visualViewport;
        var vh = vv ? vv.height : window.innerHeight;
        var top = find ? find.getBoundingClientRect().bottom - (vv ? Math.max(0, vv.offsetTop) : 0) : 0;
        if (box.top >= top + 8 && box.bottom <= vh - 24) {
            if (!(window.CSS && CSS.highlights)) selectRange(r);
            return;
        }
        window.scrollTo(0, window.scrollY + box.top - top - (vh - top) * 0.3);
        if (!(window.CSS && CSS.highlights)) selectRange(r);
    }

    // 塗れない古いブラウザでは、いまの当たりを選んだ状態にして見せる
    function selectRange(r) {
        try { var s = window.getSelection(); s.removeAllRanges(); s.addRange(r); } catch (e) { }
    }

    // いま読んでいる見出しを光らせるだけで、引き出しの中は動かさない。前はスクロールのたびに
    // その見出しまで動かしていたので、引き出しの「図」「文字」「色」を押すと（押したあとに
    // 本文を同じ所へ戻すスクロールで）引き出しが見出しの一覧の下の方へ飛び、押すたびに上へ
    // 戻さないといけなかった（2026-11-02、ユーザー「図の出し入れとかするとこの展開後ぱんくず
    // ページが下の方に行っちゃうの直したい」）
    var hereAt = -2;
    function markHere() {
        var i = currentHead();
        if (i !== hereAt) {
            hereAt = i;
            items.forEach(function (a, k) { if (a) a.classList.toggle('here', k === i); });
        }
    }

    // ---- 更新 --------------------------------------------------------------
    var ticking = false;
    var settleT = null;
    function onScroll() {
        if (ticking) return;
        ticking = true;
        requestAnimationFrame(function () {
            ticking = false;
            var h = document.documentElement.scrollHeight - window.innerHeight;
            bar.style.width = (h > 0 ? Math.min(100, (window.scrollY / h) * 100) : 0) + '%';
            var i = currentHead();
            // 前は 180px 下がって、しかも最初の見出しを越えるまで出さなかった。少し下げたらすぐ出し、
            // 最初の見出しの手前ではページの題を出す（2026-12-06、ユーザー「パンクズりすと、もう少し早めに出るようにならんぬか？」）
            if (window.scrollY < 40) {
                crumb.classList.remove('on');
            } else {
                crumb.classList.add('on');
                // ページの題は落とし、深い方から3段だけ出す。前を切ったときは … を付ける
                var path = i < 0 ? [] : pathTo(i).filter(function (h) { return !h.isTitle; });
                var cut = path.length > 3;
                if (cut) path = path.slice(-3);
                if (!path.length) path = [{ text: pageName() }];
                var html = (cut ? '<span class="sep">…</span>' : '') + path.map(function (h, k) {
                    return (k === path.length - 1 ? '<span class="tail">' : '<span>') + esc(h.text) + '</span>';
                }).join('<span class="sep">/</span>') + chartChip()
                    + '<span class="find-chip" role="button" tabindex="0" title="このページ内を検索（/）" aria-label="このページ内を検索">🔍</span>'
                    + '<span class="menu" aria-hidden="true">☰</span>';
                if (crumb.innerHTML !== html) crumb.innerHTML = html;
            }
            markHere();
        });
        // 字を当てて探すのは重いので、スクロールの途中ではやらない（iPhone SE で引っかかる）
        clearTimeout(settleT);
        // 引き出しが開いているあいだは測り直さない。本文が引き出しに覆われていて、字を当てても
        // 引き出しの字に当たり、画面の高さの割合からの見当になる。そのまま「図」「文字」「色」を
        // 押すと、その見当の所へ戻すので、押すたびに読んでいた所が先へずれていた（2026-11-02）
        settleT = setTimeout(function () {
            if (!restoring && performance.now() > resizing && !(drawer && drawer.classList.contains('on'))) {
                measure();
            }
            save();
        }, 160);
    }

    function esc(s) {
        return s.replace(/[&<>"]/g, function (c) {
            return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c];
        });
    }

    // ---- 字の大きさが変わる間だけ transition を止める ------------------------
    // ページには transition（0.2〜0.3秒）の付いた字（聖書の引用のリンク・見出し・前へ/次へ など）が
    // あり、字の大きさも0.3秒かけて変わる。戻したあとも高さが変わり続けて、何行もずれていた。
    // 文字の大きさを変えたとき（2026-11-02）と、幅が変わったとき（2026-11-03。iPhone を縦横に回すと
    // 字の大きさの境目の幅をまたぎ、戻したあと 0.3秒で 60px ずれた）だけ止める。止めている間に変わった
    // 字は、そのまま新しい大きさになる。ms のあいだ resize が来なければ戻す
    var stillEl = null, stillT = null, stillN = 0;
    function holdStill(ms) {
        if (!stillEl) {
            stillEl = document.createElement('style');
            stillEl.textContent = '*,*::before,*::after{transition:none !important}';
            document.head.appendChild(stillEl);
        }
        var n = ++stillN;                    // 戻す前にまた呼ばれたら、そちらに任せる
        clearTimeout(stillT);
        stillT = setTimeout(function () {
            requestAnimationFrame(function () {
                requestAnimationFrame(function () {
                    if (n === stillN && stillEl) { stillEl.remove(); stillEl = null; }
                });
            });
        }, ms);
    }

    // ---- 文字の大きさ（2026-10-24） ----------------------------------------
    // html の font-size を % で変える（ページの字は rem で決めてあるので全部が追いかける）。
    // 覚えは localStorage の reader.font。各ページの <body> 直後の theme-boot が、
    // 描く前に同じ値を当てるので、開いたときに大きさが変わって跳ねることはない。
    var FONT = 'reader.font';
    var FONT_SIZES = [['小', '87.5%'], ['標準', ''], ['大', '112.5%'], ['特大', '130%']];
    function fontControl() {
        var box = document.createElement('div');
        box.className = 'font';
        box.setAttribute('role', 'group');
        box.setAttribute('aria-label', '文字の大きさ');
        var label = document.createElement('span');
        label.textContent = '文字';
        box.appendChild(label);
        var saved = '';
        try { saved = localStorage.getItem(FONT) || ''; } catch (e) { }
        FONT_SIZES.forEach(function (it) {
            var b = document.createElement('button');
            b.type = 'button';
            b.textContent = it[0];
            b.dataset.size = it[1];
            b.setAttribute('aria-pressed', saved === it[1] ? 'true' : 'false');
            b.addEventListener('click', function () {
                try {
                    if (it[1]) localStorage.setItem(FONT, it[1]);
                    else localStorage.removeItem(FONT);
                } catch (e) { }
                holdStill(0);
                document.documentElement.style.fontSize = it[1];
                Array.prototype.forEach.call(box.querySelectorAll('button'), function (o) {
                    o.setAttribute('aria-pressed', o === b ? 'true' : 'false');
                });
                // 字が変わると折り返しが変わるので、resize と同じやり方で同じ所へ戻す
                collect();
                backToCur();
            });
            box.appendChild(b);
        });
        return box;
    }

    // ---- 短いページの文字の大きさ（2026-11-06） ----------------------------
    // 短いページには引き出しが出ないので、指定したページだけ左下に小さく置く。
    // 大きさはそのページだけで覚える（reader.font:<名前>）。ホームや他の本には移らない。
    // 「標準」も 100% と書いて覚える（消すとサイト全体の reader.font に戻ってしまう）。
    // 描く前に当てるのは、そのページの theme-boot（同じ鍵を先に見るよう書き換えてある）
    var OWN_FONT_PAGE = /\/(family_pledge|20120324_seikon_mondou)\.html$/;
    function pageFontControl() {
        var m = location.pathname.match(OWN_FONT_PAGE);
        if (!m) return;
        var key = FONT + ':' + m[1];
        var saved = '';
        try { saved = localStorage.getItem(key) || localStorage.getItem(FONT) || ''; } catch (e) { }
        if (saved === '100%') saved = '';
        var s = document.createElement('style');
        // 字は px で固定（rem だとボタン自体も一緒に大きくなる）
        s.textContent = '#reader-font{position:fixed;left:12px;bottom:12px;z-index:9998;display:flex;align-items:center;gap:3px;'
            + 'padding:4px 6px;border-radius:10px;font-size:13px;line-height:1;background:rgba(127,127,127,.18);'
            + 'backdrop-filter:blur(8px);border:1px solid rgba(127,127,127,.3)}'
            + '#reader-font span{opacity:.7;margin:0 3px}'
            + '#reader-font button{font:inherit;color:inherit;padding:6px 7px;border:1px solid transparent;border-radius:7px;background:none;cursor:pointer}'
            + '#reader-font button[aria-pressed="true"]{background:rgba(99,102,241,.22);border-color:rgba(99,102,241,.55);font-weight:700}'
            + '#reader-font button.kd{margin-left:3px;border-color:rgba(99,102,241,.6);font-weight:700}'
            + '@media print{#reader-font{display:none}}';
        document.head.appendChild(s);
        var box = document.createElement('div');
        box.id = 'reader-font';
        box.setAttribute('role', 'group');
        box.setAttribute('aria-label', '文字の大きさ');
        var label = document.createElement('span');
        label.textContent = '文字';
        box.appendChild(label);
        FONT_SIZES.forEach(function (it) {
            var b = document.createElement('button');
            b.type = 'button';
            b.textContent = it[0];
            b.setAttribute('aria-pressed', saved === it[1] ? 'true' : 'false');
            b.addEventListener('click', function () {
                try { localStorage.setItem(key, it[1] || '100%'); } catch (e) { }
                document.documentElement.style.fontSize = it[1];
                Array.prototype.forEach.call(box.querySelectorAll('button'), function (o) {
                    o.setAttribute('aria-pressed', o === b ? 'true' : 'false');
                });
            });
            box.appendChild(b);
        });
        var kd = KUNDOKU[m[1]];
        if (kd) {
            var go = document.createElement('button');
            go.type = 'button';
            go.className = 'kd';
            go.textContent = '訓読会モード';
            go.addEventListener('click', function () { kundokuMode(kd); });
            box.appendChild(go);
        }
        document.body.appendChild(box);
    }

    // ---- 訓読会モード（2026-11-06） ------------------------------------------
    // 画面共有で読むための全画面表示。1項目を1画面に、入るかぎり大きな字で出す。
    // 字はページの本文から写すので、本文を直せばここも変わる。
    var KD_NUMS = [['일', 'イル'], ['이', 'イー'], ['삼', 'サム'], ['사', 'サー'], ['오', 'オー'], ['육', 'ユク'], ['칠', 'チル'], ['팔', 'パル']];
    var KUNDOKU = {
        // 家庭盟誓の8枚（main）と年頭標語の枚（label。data-kd-label の付いた枚）は、言葉を別々に選ぶ。
        // 既定は家庭盟誓が韓国語、年頭標語が日本語。選んだ方は localStorage に覚える（2026-11-29）
        family_pledge: { slides: '.container .section', part: '.line', alt: '.jpitem', mainLang: '韓国語', altLang: '日本語', ruby: true, nums: KD_NUMS,
            key: 'family_pledge', groupName: { main: '家庭盟誓', label: '年頭標語' }, altDefault: { main: false, label: true } },
        '20120324_seikon_mondou': { slides: '.container > ol > li', part: '.kline', alt: '.container > ol > li > .jline', mainLang: '韓国語', altLang: '日本語', ruby: true, nums: KD_NUMS }
    };
    function kundokuMode(cfg) {
        function pick(sel, partSel) {
            return Array.prototype.map.call(document.querySelectorAll(sel), function (el) {
                var c = el.cloneNode(true);
                var nums = c.querySelectorAll('h2,strong');
                Array.prototype.forEach.call(nums, function (n) { n.remove(); });
                if (!partSel) return c.innerHTML.trim();
                return Array.prototype.map.call(c.querySelectorAll(partSel), function (p) { return p.innerHTML.trim(); }).join(' ');
            });
        }
        var main = pick(cfg.slides, cfg.part);
        // 番号ではなく見出しで出す枚（家庭盟誓の後の年頭標語。data-kd-label="韓国語|ルビ|日本語"）
        var labels = Array.prototype.map.call(document.querySelectorAll(cfg.slides), function (el) {
            var l = el.getAttribute('data-kd-label');
            return l ? l.split('|') : null;
        });
        var alt = cfg.alt ? pick(cfg.alt) : null;
        if (!main.length) return;
        var i = 0, idleT = 0, startX = null, swiped = false;
        function grp(n) { return labels[n] ? 'label' : 'main'; }
        var groups = [];
        labels.forEach(function (l, n) { if (groups.indexOf(grp(n)) < 0) groups.push(grp(n)); });
        var altOn = {};
        groups.forEach(function (g) {
            var v = cfg.altDefault ? !!cfg.altDefault[g] : false;
            if (cfg.key) { try { var sv = localStorage.getItem('kundoku.lang:' + cfg.key + ':' + g); if (sv) v = sv === 'alt'; } catch (e) { } }
            altOn[g] = v;
        });
        function flip(g) {
            altOn[g] = !altOn[g];
            if (cfg.key) { try { localStorage.setItem('kundoku.lang:' + cfg.key + ':' + g, altOn[g] ? 'alt' : 'main'); } catch (e) { } }
            draw();
        }
        var dark = document.body.classList.contains('dark-mode');
        var root = document.createElement('div');
        root.id = 'kundoku';
        root.className = dark ? 'dark' : '';
        root.setAttribute('role', 'dialog');
        root.setAttribute('aria-label', '訓読会モード');
        root.tabIndex = -1;
        root.innerHTML = '<div class="count"></div><div class="stage"><div class="text"></div></div>'
            + '<div class="bar"><button type="button" data-a="prev">◀ 前へ</button><button type="button" data-a="next">次へ ▶</button>'
            + (alt ? groups.map(function (g) { return '<button type="button" data-a="lang" data-g="' + g + '"></button>'; }).join('') : '')
            + (root.requestFullscreen ? '<button type="button" data-a="screen"></button>' : '')
            + '<button type="button" data-a="close">✕ 閉じる</button></div>';
        // 全画面にするか、ブラウザのウィンドウの中いっぱいに出すか（2026-11-29）。選んだ方を覚える
        var wantFull = true;
        try { wantFull = localStorage.getItem('kundoku.screen') !== 'window'; } catch (e) { }
        var screenBtn = root.querySelector('[data-a=screen]');
        function screenLabel() { if (screenBtn) screenBtn.textContent = wantFull ? 'ウィンドウ内にする' : '全画面にする'; }
        function enterFull() {
            if (!root.requestFullscreen) return;
            var pr = root.requestFullscreen();
            if (pr && pr.catch) pr.catch(function () { });
        }
        function toggleScreen() {
            wantFull = !wantFull;
            try { localStorage.setItem('kundoku.screen', wantFull ? 'full' : 'window'); } catch (e) { }
            if (wantFull) enterFull();
            else if (document.fullscreenElement === root && document.exitFullscreen) {
                wasFull = false;   // 自分で抜けるので、抜けても閉じない
                try { document.exitFullscreen(); } catch (e) { }
            }
            screenLabel();
        }
        var s = document.createElement('style');
        s.textContent = '#kundoku{position:fixed;inset:0;z-index:10010;background:#fff;color:#111;overflow:hidden;font-family:inherit;outline:none}'
            + '#kundoku.dark{background:#0f0f12;color:#f4f4f4}'
            + '#kundoku.idle{cursor:none}'
            + '#kundoku .stage{position:absolute;left:2.5vw;right:2.5vw;top:5.5vh;bottom:2.5vh;display:flex;align-items:center;justify-content:center;user-select:none}'
            + '#kundoku .text{width:100%;line-height:1.55;font-weight:500;word-break:normal;overflow-wrap:anywhere;text-align:left}'
            + '#kundoku .text.ruby{line-height:2.2;word-break:keep-all;overflow-wrap:normal}'
            + '#kundoku rt{font-size:.46em;color:inherit;font-weight:400;opacity:1;padding-bottom:.35em}'
            + '#kundoku .count{position:absolute;right:2.5vw;top:1.2vh;font-size:max(14px,2.6vh);line-height:1;opacity:.55}'
            + '#kundoku .bar{position:absolute;left:50%;bottom:14px;transform:translateX(-50%);display:flex;flex-wrap:wrap;justify-content:center;gap:6px;padding:6px;border-radius:12px;background:rgba(40,40,48,.88);transition:opacity .25s;white-space:nowrap;width:max-content;max-width:calc(100vw - 20px);box-sizing:border-box}'
            + '#kundoku.idle .bar{opacity:0;pointer-events:none}'
            + '#kundoku .bar button{font:inherit;font-size:14px;line-height:1;color:#fff !important;background:none;border:1px solid rgba(255,255,255,.3);border-radius:8px;padding:9px 11px;cursor:pointer}'
            + '#kundoku .bar button[aria-pressed="true"]{border-color:rgba(255,255,255,.75);background:rgba(255,255,255,.12)}';
        var text = root.querySelector('.text');
        var stage = root.querySelector('.stage');
        var count = root.querySelector('.count');
        var langBtns = root.querySelectorAll('[data-a=lang]');
        // 枠に収まる一番大きな字を二分探索で探す
        function fit() {
            var W = stage.clientWidth, H = stage.clientHeight;
            var lo = 10, hi = Math.max(W, H);
            for (var n = 0; n < 16; n++) {
                var mid = (lo + hi) / 2;
                text.style.fontSize = mid + 'px';
                if (text.offsetHeight <= H && text.scrollWidth <= W) lo = mid; else hi = mid;
            }
            text.style.fontSize = Math.floor(lo) + 'px';
        }
        function draw() {
            var useAlt = !!altOn[grp(i)];
            var isRuby = !!cfg.ruby && !useAlt;
            text.className = 'text' + (isRuby ? ' ruby' : '');
            text.setAttribute('lang', isRuby ? 'ko' : 'ja');
            var lb = labels[i];
            var num = lb ? (isRuby ? '<ruby>' + lb[0] + '<rt>' + lb[1] + '</rt></ruby>' : lb[2]) + '<br>'
                : (isRuby && cfg.nums ? '<ruby>' + cfg.nums[i][0] + '<rt>' + cfg.nums[i][1] + '</rt></ruby>' : (i + 1)) + '. ';
            text.innerHTML = num + (useAlt ? alt : main)[i];
            count.textContent = (i + 1) + ' / ' + main.length;
            Array.prototype.forEach.call(langBtns, function (b) {
                var g = b.getAttribute('data-g'), on = altOn[g];
                // 名前のある組は「家庭盟誓：韓国語」のように今の言葉を出す（押すと切り替わる）。名前が無ければ前のまま
                b.textContent = cfg.groupName ? cfg.groupName[g] + '：' + (on ? cfg.altLang : cfg.mainLang)
                    : (on ? cfg.mainLang + 'にする' : cfg.altLang + 'にする');
                b.setAttribute('aria-pressed', g === grp(i) ? 'true' : 'false');
            });
            fit();
        }
        function move(d) {
            var n = Math.max(0, Math.min(main.length - 1, i + d));
            if (n !== i) { i = n; draw(); }
        }
        function wake() {
            root.classList.remove('idle');
            clearTimeout(idleT);
            idleT = setTimeout(function () { root.classList.add('idle'); }, 2500);
        }
        function close() {
            document.removeEventListener('keydown', onKey, true);
            document.removeEventListener('fullscreenchange', onFs);
            window.removeEventListener('resize', fit);
            clearTimeout(idleT);
            document.documentElement.style.overflow = prevOverflow;
            if (document.fullscreenElement === root && document.exitFullscreen) {
                try { document.exitFullscreen(); } catch (e) { }
            }
            root.remove();
            s.remove();
        }
        function onFs() {
            if (wasFull && !document.fullscreenElement) { close(); return; }
            if (document.fullscreenElement === root) wasFull = true;
            fit();
        }
        function onKey(e) {
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            var k = e.key;
            if (k === 'ArrowRight' || k === 'ArrowDown' || k === 'PageDown' || k === ' ' || k === 'Enter') move(1);
            else if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp' || k === 'Backspace') move(-1);
            else if (k === 'Home') move(-main.length);
            else if (k === 'End') move(main.length);
            else if (k === 'Escape') close();
            else if ((k === 'j' || k === 'J') && alt) flip(grp(i));
            else return;
            e.preventDefault();
            e.stopPropagation();
            wake();
        }
        root.querySelector('.bar').addEventListener('click', function (e) {
            e.stopPropagation();
            var a = e.target.getAttribute && e.target.getAttribute('data-a');
            if (a === 'prev') move(-1);
            else if (a === 'next') move(1);
            else if (a === 'lang') flip(e.target.getAttribute('data-g'));
            else if (a === 'screen') toggleScreen();
            else if (a === 'close') close();
            wake();
        });
        // 画面の左3割を押すと前へ、それ以外は次へ。スマホは横に払っても送れる
        root.addEventListener('click', function (e) {
            if (swiped) { swiped = false; return; }
            move(e.clientX < innerWidth * 0.3 ? -1 : 1);
            wake();
        });
        root.addEventListener('touchstart', function (e) { startX = e.touches[0].clientX; }, { passive: true });
        root.addEventListener('touchend', function (e) {
            if (startX === null) return;
            var dx = e.changedTouches[0].clientX - startX;
            startX = null;
            if (Math.abs(dx) > 50) { swiped = true; move(dx < 0 ? 1 : -1); wake(); }
        }, { passive: true });
        root.addEventListener('mousemove', wake);
        var prevOverflow = document.documentElement.style.overflow;
        var wasFull = false;
        document.documentElement.style.overflow = 'hidden';
        document.head.appendChild(s);
        document.body.appendChild(root);
        document.addEventListener('keydown', onKey, true);
        document.addEventListener('fullscreenchange', onFs);
        window.addEventListener('resize', fit);
        draw();
        wake();
        root.focus();
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
        screenLabel();
        if (wantFull) enterFull();
    }

    // ---- 蛍光ペンの色ごとの ON/OFF（2026-10-28） ---------------------------
    // 原理講論（dp/）の color_filter.js がある所だけ。ページ上の「表示：」ボタンと同じ物で、
    // どちらで押しても両方がそろう。隠れた字は数に残るので、押したあとは数え直して、
    // いま読んでいた所（隠れたならその先の見えている字）へ戻す
    function markerControl() {
        var cf = window.dpColorFilter;
        if (!cf) return null;
        var box = document.createElement('div');
        box.className = 'font';
        box.setAttribute('role', 'group');
        box.setAttribute('aria-label', '蛍光ペン');
        var label = document.createElement('span');
        label.textContent = '色';
        box.appendChild(label);
        Object.keys(cf.colors).forEach(function (key) {
            var c = cf.colors[key];
            var b = document.createElement('button');
            b.type = 'button';
            b.dataset.color = key;
            b.innerHTML = '<i style="background:' + c.bg + '"></i>' + c.label;
            b.setAttribute('aria-pressed', cf.isOn(key) ? 'true' : 'false');
            b.addEventListener('click', function () {
                var keep = cur, dy = curDy;
                cf.set(key, !cf.isOn(key));
                collect();
                if (curFig) { backToCur(); return; }   // 図は色で隠れないので、図の同じ所へ
                var i = nodeIndex(keep);
                while (i < nodes.length && !nodes[i].parentElement.getClientRects().length) i++;
                if (i < nodes.length) scrollToPos(i === nodeIndex(keep) ? keep : starts[i], TOP + dy);
            });
            box.appendChild(b);
        });
        document.addEventListener('dpcolorfilter', function (e) {
            Array.prototype.forEach.call(box.querySelectorAll('button'), function (o) {
                if (o.dataset.color === e.detail.key) o.setAttribute('aria-pressed', e.detail.on ? 'true' : 'false');
            });
        });
        return box;
    }

    // ---- 図の ON/OFF（2026-10-30） ---------------------------------------
    // 原理講論（dp/）で charts.js を読むページだけ。ページ上の「表示：」の「図」と同じ物。
    // 図の字は数えない（NOT_BODY）ので、出し入れのあとは読んでいた字へ戻すだけでよい。
    // 「表示：」の並びはページの頭にしかないので、上の帯（#reader-crumb）にも「図」を置く
    // （ユーザー「スライド表示ボタンがなかなか出ないぬ」）
    function toggleCharts() {
        var dc = window.dpCharts;
        if (!dc) return;
        var keep = cur, dy = curDy;
        curFig = null;      // 隠すと図は無くなる。図の直前の文（cur）へ戻す
        dc.set(!dc.isOn()).then(function () { scrollToPos(keep, TOP + dy); });
    }

    function chartChip() {
        var dc = window.dpCharts;
        if (!dc) return '';
        return '<span class="dpc-chip" role="button" tabindex="0" aria-pressed="' + (dc.isOn() ? 'true' : 'false')
            + '" title="講義チャートの図を出す・隠す">図</span>';
    }

    function chartControl() {
        var dc = window.dpCharts;
        if (!dc) return null;
        var box = document.createElement('div');
        box.className = 'font';
        box.setAttribute('role', 'group');
        box.setAttribute('aria-label', '図');
        var label = document.createElement('span');
        label.textContent = '図';
        box.appendChild(label);
        var b = document.createElement('button');
        b.type = 'button';
        b.textContent = '講義チャート';
        b.title = dc.credit;
        b.setAttribute('aria-pressed', dc.isOn() ? 'true' : 'false');
        b.addEventListener('click', toggleCharts);
        document.addEventListener('dpcharts', function (e) {
            b.setAttribute('aria-pressed', e.detail.on ? 'true' : 'false');
        });
        box.appendChild(b);
        return box;
    }

    // ---- 拡大縮小・画面の作り直しでも同じ所に戻す --------------------------
    // iPhone の Safari は、スクロールの向きを変えるたびにツールバーが出入りして
    // 高さだけが変わり resize が来る。そこで scrollBy すると慣性スクロールが止まる
    // （dp で「いきなり止まる」と言われた）。字の折り返しが変わるのは幅が変わったときだけ
    // 覚えた文字（cur）と、その行の高さ（curDy）へ戻す。行の頭を TOP に揃えると、
    // 変えるたびに最大1行ぶん跳ねる。ウィンドウを動かしている間（最後の resize から
    // 0.5秒）は、ブラウザが起こすスクロールで測り直さない。測り直すとずれが重なり、
    // パソコンでウィンドウをゆっくり広げると3〜4行ずれていた
    var resizeT = null;
    var resizing = 0;
    var lastW = window.innerWidth;
    function onResize() {
        if (window.innerWidth === lastW) return;
        lastW = window.innerWidth;
        resizing = performance.now() + 500;
        holdStill(200);
        backToCur();                        // 引きずっている間も、そのつど合わせる
        clearTimeout(resizeT);
        resizeT = setTimeout(function () {
            collect();                       // 文字数は変わらないが、ノードは取り直す
            backToCur();
        }, 60);
    }

    // ---- しおり ------------------------------------------------------------
    var saveT = null;
    function save() {
        clearTimeout(saveT);
        if (held) return;   // ガチャで着いただけの所を「続きから読む」にしない
        saveT = setTimeout(function () {
            try {
                if (cur > total * 0.02) {
                    localStorage.setItem(STORE + location.pathname, String(cur));
                    remember();
                } else {
                    localStorage.removeItem(STORE + location.pathname);
                }
            } catch (e) { }
        }, 700);
    }

    // サイトを開き直すとトップか本の目次に戻るので、ページの中のしおりだけでは
    // 「どの章まで読んだか」が分からない。本ごとに最後のページを覚えておき、
    // 入口（トップ・本の目次）に「続きから読む」を出す
    function dirOf(p) { return p.replace(/[^\/]*$/, ''); }

    function readRecent() {
        try {
            var list = JSON.parse(localStorage.getItem(RECENT) || '[]');
            return Array.isArray(list) ? list : [];
        } catch (e) { return []; }
    }

    // いまの場所を、入口の一覧に出せる形で（本・ページの題・節・%）
    function place() {
        var tp = titleParts();
        var book = tp[1];
        var name = tp[0];
        var path = pathTo(currentHead()).filter(function (h) { return !h.isTitle; });
        var sec = path.length ? path[path.length - 1].text : '';
        if (sec.replace(/[\s　]/g, '') === name.replace(/[\s　]/g, '')) sec = '';
        return {
            p: location.pathname, d: dirOf(location.pathname), b: book, n: name, s: sec,
            pct: Math.min(100, Math.round((cur / total) * 100)), t: Date.now()
        };
    }

    function remember() {
        var it = place();
        var list = readRecent().filter(function (x) { return x && x.d !== it.d; });
        list.unshift(it);
        localStorage.setItem(RECENT, JSON.stringify(list.slice(0, 10)));
    }

    // ---- 手で挟むしおり ----------------------------------------------------
    function readMarks() {
        try {
            var list = JSON.parse(localStorage.getItem(MARKS) || '[]');
            return Array.isArray(list) ? list.filter(function (m) { return m && m.id && m.p; }) : [];
        } catch (e) { return []; }
    }

    function writeMarks(list) {
        try { localStorage.setItem(MARKS, JSON.stringify(list.slice(0, 100))); } catch (e) { }
    }

    // 挟んだ所の本文の頭。一覧で「どこだったか」を見分ける手がかり
    function snippet(pos) {
        if (!nodes.length) return '';
        var out = '', i = nodeIndex(pos), off = pos - starts[i];
        // 画面の上の字は行の途中のことが多いので、近くの文の頭（。の次）まで戻る
        var before = nodes[i].nodeValue.slice(Math.max(0, off - 80), off);
        var cut = before.lastIndexOf('。');
        off = cut >= 0 ? off - before.length + cut + 1 : (off <= 80 ? 0 : off);
        while (i < nodes.length && out.length < 40) {
            out += nodes[i].nodeValue.slice(Math.max(0, off));
            off = 0; i++;
        }
        out = out.replace(/\s+/g, ' ').trim();
        return out.length > 24 ? out.slice(0, 24) + '…' : out;
    }

    function toast(msg) {
        var el = document.getElementById('reader-toast');
        if (!el) {
            el = document.createElement('div');
            el.id = 'reader-toast';
            el.setAttribute('role', 'status');
            document.body.appendChild(el);
        }
        el.textContent = msg;
        el.classList.add('on');
        clearTimeout(el._t);
        el._t = setTimeout(function () { el.classList.remove('on'); }, 2200);
    }

    function addMark() {
        var it = place();
        it.id = Date.now().toString(36);
        it.pos = cur;
        it.x = snippet(cur);
        // 同じページのすぐ近く（300字以内）にあるしおりは、挟み直しとみなして置き換える
        var list = readMarks().filter(function (m) {
            return !(m.p === it.p && Math.abs(m.pos - it.pos) < 300);
        });
        list.unshift(it);
        writeMarks(list);
        var r = document.getElementById('reader-resume');
        if (r) r.classList.remove('on');
        toast('🔖 しおりを挟みました（' + it.pct + '%）');
    }

    function removeMark(id) {
        writeMarks(readMarks().filter(function (m) { return m.id !== id; }));
    }

    // 目次の引き出しの中の「このページのしおり」
    function drawerMarks() {
        var box = drawer.querySelector('.marks');
        box.innerHTML = '';
        var list = readMarks().filter(function (m) { return m.p === location.pathname; })
            .sort(function (a, b) { return a.pos - b.pos; });
        if (!list.length) { hlDrawer(box); return; }
        var h = document.createElement('h4');
        h.textContent = 'このページのしおり';
        box.appendChild(h);
        list.forEach(function (m) {
            var row = document.createElement('div');
            row.className = 'mark';
            row.innerHTML = '<a href="#"><span>' + m.pct + '%' + (m.s ? '・' + esc(m.s) : '') + '</span>'
                + esc(m.x || '') + '</a><button type="button" aria-label="しおりを外す">×</button>';
            row.querySelector('a').addEventListener('click', function (e) {
                e.preventDefault();
                closeDrawer();
                scrollToPos(m.pos, TOP);
            });
            row.querySelector('button').addEventListener('click', function () {
                removeMark(m.id);
                drawerMarks();
            });
            box.appendChild(row);
        });
        hlDrawer(box);
    }

    function ago(t) {
        var m = Math.round((Date.now() - t) / 60000);
        if (!(m >= 0)) return '';
        if (m < 60) return m < 2 ? 'さっき' : m + '分前';
        var h = Math.round(m / 60);
        if (h < 24) return h + '時間前';
        var d = Math.round(h / 24);
        return d < 31 ? d + '日前' : new Date(t).toLocaleDateString('ja-JP');
    }

    // 札は <a> で、左上の × はその外に置く（<a> の中のボタンは押すとリンクも開くため）
    function card(it, label, onDismiss) {
        var wrap = document.createElement('div');
        wrap.className = 'reader-card';
        var a = document.createElement('a');
        a.className = 'reader-continue';
        // 対訳のビューア（taiyaku/marks.js）は h に「節-段落」を持つ。その形で開くと段落まで飛ぶ
        a.href = it.p + '#' + (it.h || 'resume');
        a.innerHTML = (label ? '<span class="k">' + label + '</span>' : '')
            + (it.b ? '<b>' + esc(it.b) + '</b>' : '')
            + '<em>' + esc(it.n) + (it.s ? ' ／ ' + esc(it.s) : '') + '</em>'
            + '<span class="meta">' + it.pct + '%まで・' + ago(it.t) + '</span>'
            + '<i class="bar" style="width:' + it.pct + '%"></i>';
        wrap.appendChild(a);
        var x = document.createElement('button');
        x.type = 'button';
        x.className = 'reader-dismiss';
        x.title = '一覧から消す';
        x.setAttribute('aria-label', '「' + (it.b || it.n) + '」を一覧から消す');
        x.innerHTML = '<svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true">'
            + '<path d="M2 2l6 6M8 2l-6 6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
        x.addEventListener('click', function () { onDismiss(it); });
        wrap.appendChild(x);
        return wrap;
    }

    // 「続きから読む」から本を外す。しおりは消さない
    function forgetRecent(d) {
        try {
            localStorage.setItem(RECENT, JSON.stringify(readRecent().filter(function (x) { return x && x.d !== d; })));
        } catch (e) { }
    }

    function entranceCss() {
        var s = document.createElement('style');
        s.id = 'reader-entrance-style';
        s.textContent = [
            '.reader-recent{max-width:640px;margin:1.2rem auto 1.8rem;display:flex;flex-direction:column;gap:.6rem}',
            '.reader-continue{display:block;position:relative;overflow:hidden;padding:.8em 1.1em 1em;border-radius:14px;',
            'text-decoration:none !important;text-align:left;font-size:1rem;line-height:1.5;',
            'background:rgba(255,255,255,.94);color:#222 !important;box-shadow:0 4px 18px rgba(0,0,0,.18)}',
            '.reader-continue:hover{transform:translateY(-1px)}',
            '.reader-continue .k{display:block;font-size:.75rem;font-weight:700;color:#6366f1 !important;letter-spacing:.05em}',
            // サイト側のリンク色（明るい表示では青）に負けないよう、中の字はカードの色にそろえる
            '.reader-recent a.reader-continue,.reader-recent a.reader-continue b,.reader-recent a.reader-continue em,'
            + '.reader-recent a.reader-continue .meta{color:#222 !important}',
            'body.dark-mode .reader-recent a.reader-continue,body.dark-mode .reader-recent a.reader-continue b,'
            + 'body.dark-mode .reader-recent a.reader-continue em,body.dark-mode .reader-recent a.reader-continue .meta{color:#e6e6f0 !important}',
            '.reader-continue b{display:block;font-size:1.02rem}',
            '.reader-continue em{display:block;font-style:normal;font-size:.88rem;opacity:.8}',
            '.reader-continue .meta{display:block;font-size:.74rem;opacity:.55;margin-top:.15em}',
            '.reader-continue .bar{position:absolute;left:0;bottom:0;height:3px;background:linear-gradient(90deg,#6366f1,#ec4899)}',
            '.reader-recent.in-book{margin-left:0}',
            '.reader-recent .reader-card+.reader-card .reader-continue{font-size:.9rem;padding:.6em 1.1em .8em}',
            // 左上の ×。札の角に半分かぶせて、札の字は動かさない。押せる範囲は ::after で広げる
            '.reader-card{position:relative}',
            '.reader-dismiss{position:absolute;top:-.5rem;left:-.5rem;z-index:1;width:1.5rem;height:1.5rem;padding:0;',
            'display:flex;align-items:center;justify-content:center;border-radius:50%;cursor:pointer;',
            'background:#fff;color:#666 !important;border:1px solid rgba(0,0,0,.14);box-shadow:0 2px 6px rgba(0,0,0,.22)}',
            '.reader-dismiss::after{content:"";position:absolute;inset:-.5rem}',
            '.reader-dismiss:hover{color:#111 !important;background:#f2f2f7}',
            'body.dark-mode .reader-dismiss{background:#2b2a45;color:#c9c9d9 !important;border-color:rgba(255,255,255,.22)}',
            'body.dark-mode .reader-dismiss:hover{color:#fff !important;background:#3a3960}',
            'body.dark-mode .reader-continue{background:rgba(26,26,46,.92);color:#e6e6f0 !important;',
            'border:1px solid rgba(255,255,255,.14)}',
            'body.dark-mode .reader-continue .k{color:#a5b4fc !important}',
            // 本の目次では、読みかけの行に印を付ける
            // 行末に札を付けると、狭い画面では札だけ次の行に落ちる（iPhone SE で崩れた）。
            // 行全体を薄い箱で囲み、札は箱の中の上に置く。箱は影で広げるので字の位置は動かない
            'li.reader-here{background:rgba(99,102,241,.14);border-radius:6px;',
            'box-shadow:0 0 0 .45em rgba(99,102,241,.14);margin-top:1em !important;margin-bottom:.9em !important}',
            'li.reader-here::before{content:"読みかけ" !important;display:block;width:max-content;margin:0 0 .2em;',
            'padding:.05em .6em;border-radius:999px;font-size:.68rem;font-weight:700;line-height:1.6;',
            'background:#6366f1;color:#fff}',
            '.reader-marks{padding:.7em .5em .5em;border-radius:14px;text-align:left;line-height:1.5;',
            'background:rgba(255,255,255,.94);box-shadow:0 4px 18px rgba(0,0,0,.18)}',
            '.reader-marks .row{display:flex;align-items:flex-start;border-radius:9px}',
            '.reader-marks .row:hover{background:rgba(127,127,127,.12)}',
            '.reader-marks .row a{flex:1 1 auto;display:block;padding:.45em .6em;text-decoration:none !important;font-size:.9rem}',
            '.reader-marks .row b{display:block;font-size:.95rem}',
            '.reader-marks .row em{display:block;font-style:normal;font-size:.84rem;opacity:.8}',
            '.reader-marks .row .x{display:block;font-size:.8rem;opacity:.7}',
            '.reader-marks .meta{display:block;font-size:.72rem;opacity:.55}',
            '.reader-marks .more{padding:.2em .6em .3em}',
            '.reader-marks .row button{flex:0 0 auto;font:inherit;font-size:1rem;background:none;border:0;',
            'opacity:.45;padding:.45em .7em;cursor:pointer}',
            '.reader-marks .row button:hover{opacity:.9}',
            // サイト側のリンク色に負けないよう、字の色はここで決める
            '.reader-marks,.reader-marks .row a,.reader-marks .row a *,.reader-marks .row button{color:#222 !important}',
            '.reader-marks .k{display:block;padding:0 .6em .2em;font-size:.75rem;font-weight:700;color:#6366f1 !important}',
            'body.dark-mode .reader-marks{background:rgba(26,26,46,.92);border:1px solid rgba(255,255,255,.14)}',
            'body.dark-mode .reader-marks,body.dark-mode .reader-marks .row a,',
            'body.dark-mode .reader-marks .row a *,body.dark-mode .reader-marks .row button{color:#e6e6f0 !important}',
            'body.dark-mode .reader-marks .k{color:#a5b4fc !important}',
            '@media print{.reader-recent{display:none !important}}'
        ].join('');
        document.head.appendChild(s);
    }

    // 入口に出す「しおり」の一覧。トップでは本の名前も出す
    function markList(marks, withBook) {
        var wrap = document.createElement('div');
        wrap.className = 'reader-marks';
        wrap.innerHTML = '<span class="k">🔖 しおり</span>';
        var shown = marks.slice(0, 8);
        shown.forEach(function (m) {
            var row = document.createElement('div');
            row.className = 'row';
            row.innerHTML = '<a href="' + esc(m.p) + '#mark-' + esc(m.id) + '">'
                + (withBook && m.b ? '<b>' + esc(m.b) + '</b>' : '')
                + '<em>' + esc(m.n) + (m.s ? ' ／ ' + esc(m.s) : '') + '</em>'
                + (m.x ? '<span class="x">' + esc(m.x) + '</span>' : '')
                + '<span class="meta">' + m.pct + '%・' + ago(m.t) + '</span></a>'
                + '<button type="button" aria-label="しおりを外す">×</button>';
            row.querySelector('button').addEventListener('click', function () {
                removeMark(m.id);
                row.remove();
                if (!wrap.querySelector('.row')) wrap.remove();
            });
            wrap.appendChild(row);
        });
        if (marks.length > shown.length) {
            var more = document.createElement('span');
            more.className = 'meta more';
            more.textContent = 'ほか ' + (marks.length - shown.length) + ' 件（本の目次ごとに見られます）';
            wrap.appendChild(more);
        }
        return wrap;
    }

    // 「戻る」: 一つ前のページへ。検索やリンクから直接来て戻り先がこのサイトに無いときはトップへ
    function goBack(e) {
        var ref = '';
        try { ref = document.referrer ? new URL(document.referrer).origin : ''; } catch (err) { }
        if (ref === location.origin && history.length > 1) { e.preventDefault(); history.back(); }
    }

    // 本の目次の一番上に「← 戻る」「トップ」。目次が長い本だと、トップへのリンクは最下部まで送らないと
    // 届かなかった（2026-11-30、読者の要望「トップページへ戻る・戻るを各書籍の最上部に」）
    function bookTopNav() {
        var h1 = document.querySelector('h1');
        if (!h1 || !document.querySelector('.book-search')) return;
        var nav = document.createElement('nav');
        nav.className = 'book-topnav';
        nav.setAttribute('aria-label', 'ページの移動');
        var back = document.createElement('a');
        back.href = ROOT;
        back.innerHTML = '<span aria-hidden="true">←</span> 戻る';
        back.addEventListener('click', goBack);
        var home = document.createElement('a');
        home.href = ROOT;
        home.textContent = 'み旨の裏庭トップ';
        nav.appendChild(back);
        nav.appendChild(home);
        h1.parentNode.insertBefore(nav, h1);
        var s = document.createElement('style');
        s.textContent = [
            '.book-topnav{display:flex;gap:.5rem;flex-wrap:wrap;margin:.2rem 0 .8rem}',
            '.book-topnav a{display:inline-flex;align-items:center;gap:.3em;padding:.4em .9em;border-radius:999px;',
            'font-size:.88rem;line-height:1.4;text-decoration:none !important;',
            'background:#f0f0f0;color:#333 !important;border:1px solid #ddd}',
            'body .book-topnav a,body.light-mode .book-topnav a{color:#333 !important}',
            '.book-topnav a:hover{background:#e4e4ea}',
            'body.dark-mode .book-topnav a{background:rgba(255,255,255,.1);color:#e0e0e0 !important;border-color:rgba(255,255,255,.18)}',
            'body.dark-mode .book-topnav a:hover{background:rgba(255,255,255,.18)}',
            '@media print{.book-topnav{display:none !important}}'
        ].join('');
        document.head.appendChild(s);
    }

    // 本文の「前へ｜目次｜次へ」に「トップ」を足す（目次の隣）
    function pageNavHome() {
        Array.prototype.forEach.call(document.querySelectorAll('.page-nav'), function (nav) {
            if (nav.querySelector('.nav-home')) return;
            var toc = null;
            Array.prototype.forEach.call(nav.querySelectorAll('a'), function (a) {
                if ((a.textContent || '').replace(/\s/g, '') === '目次') toc = a;
            });
            if (!toc) return;
            var a = document.createElement('a');
            a.href = ROOT;
            a.className = 'nav-btn nav-home';
            a.textContent = 'トップ';
            toc.parentNode.insertBefore(a, toc.nextSibling);
        });
    }

    // 読んだ記録が無い本の目次では、同じ場所に「最初から読む」を出す（ボタンの位置をいつも同じにする）
    function firstCard() {
        // 原理講論の目次は章ごとに「➡ この章の本文を読む」（a.chapter-link）で、総序はこれしか無い
        var links = document.querySelectorAll('ul.toc-tree a[href], li > a[href], a.chapter-link[href]');
        var hit = null;
        for (var i = 0; i < links.length && !hit; i++) {
            var h = links[i].getAttribute('href') || '';
            if (!h || h.charAt(0) === '#' || /^(?:[a-z]+:|\/|\.\.\/)/i.test(h)) continue;
            if (links[i].closest('.reader-recent,.book-topnav,.book-search')) continue;
            hit = links[i];
        }
        if (!hit) return null;
        var name = (hit.textContent || '').trim();
        var sum = hit.classList.contains('chapter-link') && hit.closest('details') && hit.closest('details').querySelector('summary');
        if (sum) name = (sum.textContent || '').trim();
        var wrap = document.createElement('div');
        wrap.className = 'reader-card';
        var a = document.createElement('a');
        a.className = 'reader-continue';
        a.href = hit.getAttribute('href');
        a.innerHTML = '<span class="k">最初から読む</span><b>' + esc(name) + '</b>';
        wrap.appendChild(a);
        return wrap;
    }

    function entrance() {
        var here = location.pathname;
        var isTop = here === ROOT || here === ROOT + 'index.html' || here === ROOT + 'index';
        var isToc = /(?:^|\/)(index|mokuji)(?:\.html)?$/i.test(here) || /\/$/.test(here);
        if (!isTop && !isToc) return;
        if (!isTop) bookTopNav();
        var list = readRecent().filter(function (x) { return x && x.p && x.d; });
        var marks = readMarks();
        if (!isTop) {
            list = list.filter(function (x) { return x.d === dirOf(here); });
            marks = marks.filter(function (m) { return m.d === dirOf(here); });
        }
        var fresh = (!isTop && !list.length && document.querySelector('.book-search')) ? firstCard() : null;
        if (!list.length && !marks.length && !fresh) return;
        entranceCss();

        var box = document.createElement('div');
        box.className = 'reader-recent';
        if (marks.length) box.appendChild(markList(marks, isTop));
        // × で消したら並べ直す。トップでは4冊目以降が繰り上がる（次に開いたときと同じ並び）
        var drawCards = function (focusAt) {
            Array.prototype.forEach.call(box.querySelectorAll('.reader-card'), function (c) { c.remove(); });
            var first = box.firstChild;
            list.slice(0, isTop ? 3 : 1).forEach(function (it, i) {
                box.insertBefore(card(it, i === 0 ? '続きから読む' : '', function (gone) {
                    forgetRecent(gone.d);
                    list = list.filter(function (x) { return x.d !== gone.d; });
                    drawCards(i);
                    if (!list.length) {
                        var mark = document.querySelector('li.reader-here');
                        if (mark) mark.classList.remove('reader-here');
                    }
                    if (!box.firstChild) box.remove();
                }), first);
            });
            var xs = box.querySelectorAll('.reader-dismiss');
            if (focusAt >= 0 && xs.length) xs[Math.min(focusAt, xs.length - 1)].focus();
        };
        drawCards(-1);
        if (fresh) box.insertBefore(fresh, box.firstChild);

        if (isTop) {
            var head = document.querySelector('.container > header') || document.querySelector('header');
            if (head) head.parentNode.insertBefore(box, head.nextSibling);
            else document.body.insertBefore(box, document.body.firstChild);
            return;
        }

        box.classList.add('in-book');
        var h1 = document.querySelector('h1');
        var after = (h1 && h1.nextElementSibling && h1.nextElementSibling.classList.contains('book-search'))
            ? h1.nextElementSibling : h1;
        if (after) after.parentNode.insertBefore(box, after.nextSibling);
        else document.body.insertBefore(box, document.body.firstChild);

        if (!list.length) return;
        // 目次の中の、読みかけの行に印。同じページへのリンクが節の数だけあるので、
        // 覚えた節の名前と同じ行を選び、無ければそのページの最初の行
        var it = list[0];
        var file = it.p.split('/').pop();
        var rows = Array.prototype.filter.call(document.querySelectorAll('li > a[href]'), function (a) {
            return (a.getAttribute('href') || '').split('#')[0].split('/').pop() === file;
        });
        if (!rows.length) return;
        var flat = function (s) { return (s || '').replace(/[\s　◆▸▶･・]/g, ''); };  // clean() と同じ字を落として比べる
        var hit = null;
        if (it.s) {
            rows.forEach(function (a) { if (!hit && flat(a.textContent) === flat(it.s)) hit = a; });
        }
        (hit || rows[0]).parentNode.classList.add('reader-here');
    }

    // 「続きから読む」から来たときは、確かめずにそのまま読んでいた所へ移る。
    // 字の表示（Web フォント）が後から入って行がずれるので、触られるまでは入れ直す
    // 手で挟んだしおり（#mark-<id>）から来たときも同じ
    function resumeNow(pos) {
        try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { }
        if (!(pos > 0)) return;
        var touched = false;
        var mark = function () { touched = true; };
        ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach(function (ev) {
            window.addEventListener(ev, mark, { once: true, passive: true });
        });
        var go = function () {
            if (touched) return;
            collect();
            scrollToPos(pos, TOP);
            cur = pos; curDy = 0; curFig = null;
        };
        go();
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(go);
        window.addEventListener('load', go);
    }

    function offerResume() {
        if (location.hash === '#resume') {
            var last = null;
            try { last = localStorage.getItem(STORE + location.pathname); } catch (e) { }
            resumeNow(last && +last > total * 0.02 ? +last : 0);
            return;
        }
        var mk = location.hash.match(/^#mark-([0-9a-z]+)$/);
        if (mk) {
            var hit = readMarks().filter(function (m) { return m.id === mk[1] && m.p === location.pathname; })[0];
            resumeNow(hit ? hit.pos : 0);
            return;
        }
        if (location.hash) return;
        var saved = null;
        try { saved = localStorage.getItem(STORE + location.pathname); } catch (e) { }
        if (!saved) return;
        var pos = +saved;
        if (!(pos > total * 0.02)) return;
        var pct = Math.round((pos / total) * 100);
        var box = document.createElement('div');
        box.id = 'reader-resume';
        box.innerHTML = '<span>前回の続き（' + pct + '%）</span>'
            + '<button type="button" class="go">そこへ</button>'
            + '<button type="button" class="x" aria-label="閉じる">×</button>';
        document.body.appendChild(box);
        box.classList.add('on');
        var hide = function () { box.classList.remove('on'); };
        box.querySelector('.go').addEventListener('click', function () { scrollToPos(pos, TOP); hide(); });
        box.querySelector('.x').addEventListener('click', hide);
        setTimeout(hide, 12000);
    }

    // ---- ガチャ（2026-10-30） ----------------------------------------------
    // ホームの「🎲 み言をランダムに見る」(gacha.html) は、本文の字数に比例してページを選び、
    // ?gacha=1 を付けて飛んでくる。ここで本文の字を1つ選び、その字を含む一節へ移って色を付ける。
    // どの字も同じ確率なので、長い本・長い一節ほどよく当たる。
    // 前は各ページに直書きのスクリプトが「ページの高さ × 乱数」へ動かしていて、
    // 最後の1画面ぶんが全部ページの下端に寄り、どこが当たりかも分からなかった
    var held = false;   // ガチャで来て、まだ触られていない。このあいだはしおりを残さない
    var BLOCK = /^(P|DIV|H[1-6]|LI|UL|OL|DL|DT|DD|BLOCKQUOTE|HR|TABLE|TR|TD|TH|SECTION|ARTICLE|HEADER|FOOTER|MAIN|CENTER|PRE|FIGURE|DETAILS|SUMMARY|ASIDE|FORM)$/;
    var SEP = /^[＊*◆◇●○■□☆★※・･…‥―─－\-—=＝〜~]+$/;   // 「＊」だけの行など、み言の区切りの印
    var LONG = 800;     // <br> の行をまとめた一節がこれより長ければ、行ごとに分け直す

    // 本文を行に分ける。行の切れ目は <br> とブロックの切れ目。
    // 行ごとに、前に <br> がいくつあったか（2つ以上なら空行）と、ブロックが切れたかと、
    // リンクの字数（『父の祈り』の巻の並び「1巻 2巻 …」を外すため）を持つ
    function lineList() {
        var at = new Map();
        nodes.forEach(function (n, i) { at.set(n, i); });
        var out = [], line = null, br = 0, block = true;
        var end = function () { if (line) { out.push(line); line = null; } };
        (function walk(el, head, link) {
            for (var c = el.firstChild; c; c = c.nextSibling) {
                if (c.nodeType === 3) {
                    if (!at.has(c)) continue;
                    var i = at.get(c);
                    if (!line) {
                        line = { a: i, b: i, br: br, block: block, head: head, link: 0 };
                        br = 0; block = false;
                    }
                    line.b = i;
                    if (link) line.link += c.nodeValue.replace(/\s/g, '').length;
                } else if (c.nodeType === 1) {
                    if (c.matches(NOT_BODY)) continue;
                    if (c.tagName === 'BR') { end(); br++; continue; }
                    var isBlock = BLOCK.test(c.tagName);
                    if (isBlock) { end(); block = true; }
                    walk(c, head || /^H[1-6]$/.test(c.tagName), link || (c.tagName === 'A' && c.hasAttribute('href')));
                    if (isBlock) { end(); block = true; }
                }
            }
        })(document.body, false, false);
        end();
        return out;
    }

    function lineText(ln) {
        var s = '';
        for (var i = ln.a; i <= ln.b; i++) s += nodes[i].nodeValue;
        return s;
    }

    // 行を一節にまとめる。区切りは、ブロックの切れ目・空行・見出し・「＊」だけの行・
    // 全角空白で始まる行（段落の字下げ）。字下げのない行が <br> で続く所（祈りの連）はまとめる
    function passages() {
        var out = [], p = null;
        lineList().forEach(function (ln) {
            var t = lineText(ln);
            var flat = t.replace(/\s/g, '');
            var sep = SEP.test(flat);
            var indent = /^[ \t\r\n]*　/.test(t);
            if (!p || p.sep || sep || ln.head !== p.head || ln.block || ln.br >= 2 || indent) {
                if (p) out.push(p);
                p = { lines: [], t: '', link: 0, head: ln.head, sep: sep };
            }
            p.lines.push({ a: ln.a, b: ln.b, t: flat, link: ln.link });
            p.t += flat;
            p.link += ln.link;
        });
        if (p) out.push(p);
        // 段落の区切りが字下げも空行もない本では、ページ全体が一節になってしまう。長すぎたら行で分ける
        var res = [];
        out.forEach(function (q) {
            if (q.t.length > LONG && q.lines.length > 1) {
                q.lines.forEach(function (l) { res.push({ a: l.a, b: l.b, t: l.t, link: l.link, head: q.head, sep: q.sep }); });
            } else {
                res.push({ a: q.lines[0].a, b: q.lines[q.lines.length - 1].b, t: q.t, link: q.link, head: q.head, sep: q.sep });
            }
        });
        return res.filter(function (q) {
            if (q.sep || q.t.length < 12) return false;
            // 見出しは選ばない。ただし長いものは閉じ忘れた <h2> に入った本文（『父の祈り』に祈り全体が <h2> の所がある）
            if (q.head && q.t.length < 100) return false;
            if (q.link * 2 >= q.t.length) return false;   // 半分以上がリンクの行は案内
            // 短くて句点で終わらない行は小見出しか出典（生涯路程 11 は小見出しも <br> の行で、
            // 訓教経は「一九七二年六月二十五日 韓国前本部教会 『…選集第五十八巻』」の行がある）
            if (q.t.length < 40 && !/[。．！？!?」）)]$/.test(q.t)) return false;
            return !/^[（(][^（(]*[）)]$/.test(q.t);   // 括弧だけの行は出典
        });
    }

    function rangeOf(q) {
        var r = document.createRange();
        r.setStart(nodes[q.a], 0);
        r.setEnd(nodes[q.b], nodes[q.b].nodeValue.length);
        return r;
    }

    // 本文の字を1つ選び、その字を含む一節の範囲を返す。見出しや区切りの印に当たったら次の一節。
    // 画面に出ていない一節（閉じた折りたたみの中など）は飛ばし、後ろに無ければ前から探す
    function pickPassage() {
        var ps = passages();
        if (!ps.length) return null;
        var r = Math.floor(Math.random() * total);
        var i = 0;
        while (i < ps.length - 1 && starts[ps[i].b] + nodes[ps[i].b].nodeValue.length <= r) i++;
        var order = ps.slice(i).concat(ps.slice(0, i).reverse());
        for (var k = 0; k < order.length; k++) {
            var range = rangeOf(order[k]);
            if (range.getClientRects().length) return { q: order[k], range: range };
        }
        return null;
    }

    // 一節の字を <mark> で包んで色を付ける。テキストノードはそのまま中へ移すので、nodes と starts は変わらない。
    // 初めは CSS の ::highlight で塗っていたが、Safari（WebKit）は見出しなどのブロックと並ぶ
    // 素の字（<p> で包まれず <br> で区切った本文。多くの本がこの書き方）を塗らない。
    // iPhone では本によって色が付いたり付かなかったりした（2026-10-30）
    function markPassage(q) {
        for (var i = q.a; i <= q.b; i++) {
            var n = nodes[i], m = document.createElement('mark');
            m.className = 'reader-gacha-hit';
            n.parentNode.insertBefore(m, n);
            m.appendChild(n);
        }
    }

    function gacha() {
        // ?gacha=book は本ごとのランダム（<本>/random.html）から。「もう一回」もその本の中で引く
        var retry = ROOT + 'gacha.html';
        try {
            var q = new URLSearchParams(location.search);
            if (q.get('gacha') === 'book') retry = 'random.html';
            q.delete('gacha');
            var s = q.toString();
            // 開き直しても同じ所に色が付き直さないように、印は消しておく
            history.replaceState(null, '', location.pathname + (s ? '?' + s : '') + location.hash);
        } catch (e) { }
        collect();
        var hit = pickPassage();
        var range = null;
        if (hit) {
            markPassage(hit.q);
            range = rangeOf(hit.q);   // 字を動かすと前の範囲は縮むので、包んだあとに取り直す
        }
        // 本の名前は theme/gacha.js が置いていく（ページの題は本によって書き方がまちまち）
        var book = '';
        try {
            var g = JSON.parse(sessionStorage.getItem('reader.gacha') || 'null');
            sessionStorage.removeItem('reader.gacha');
            var here = decodeURIComponent(location.pathname);
            if (g && g.p && here.slice(-g.p.length) === g.p) book = g.b || '';
        } catch (e) { }
        var box = document.createElement('div');
        box.id = 'reader-gacha';
        box.innerHTML = '<span>🎲 ' + esc(book ? '『' + book + '』から' : 'ガチャで出た一節') + '</span>'
            + '<a class="go" href="' + retry + '">もう一回</a>'
            + '<button type="button" class="x" aria-label="閉じる">×</button>';
        document.body.appendChild(box);
        box.classList.add('on');
        box.querySelector('.x').addEventListener('click', function () { box.classList.remove('on'); });
        if (!range) return;
        // 一節を画面の上下のまん中に。画面に収まらない長さなら頭を上のバーのすぐ下に。
        // 行き先は「今いる所からいくつ」ではなく「ページの頭からいくつ」で指す。iPhone の Safari は
        // 読み込みの途中に動かすと、初めて描くときに画面の側でスクロールを1番上へ戻すことがあり、
        // 今いる所から動かすと、戻されたのを知らないまま足して1番下まで行っていた
        // （2026-10-30、iPhone SE の画面録画。1番上・1番下・一節が画面の外、が混じっていた）
        held = true;
        var go = function () {
            if (!held) return;
            var top = posTop(starts[hit.q.a]);
            if (top === null) return;
            var h = range.getBoundingClientRect().height;
            var room = window.innerHeight - TOP - 70;
            var keep = TOP + Math.max(24, (room - h) / 2);
            if (Math.abs(top - keep) < 2) return;
            // 『平和を愛する世界人として』は scroll-behavior:smooth。動いている途中で測り直すとずれるので、一気に飛ぶ
            var st = document.documentElement.style, was = st.scrollBehavior;
            st.scrollBehavior = 'auto';
            restoring = true;
            window.scrollTo(0, Math.max(0, window.scrollY + top - keep));
            setTimeout(function () { restoring = false; }, 60);
            st.scrollBehavior = was;
        };
        var EV = ['wheel', 'touchstart', 'keydown', 'mousedown'];
        var touch = function (e) {
            if (box.contains(e.target)) return;   // 「もう一回」「×」を押しただけでは読み始めたとみなさない
            held = false;
            EV.forEach(function (ev) { window.removeEventListener(ev, touch, true); });
        };
        EV.forEach(function (ev) { window.addEventListener(ev, touch, { capture: true, passive: true }); });
        go();
        // 画像などが後から入って行がずれるのと、iPhone が位置を戻すのに備えて、触られるまで何度か入れ直す。
        // 一節がもう目当ての所にあれば何もしない
        [100, 300, 600, 1000, 1600, 2500, 4000].forEach(function (ms) { setTimeout(go, ms); });
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(go);
        window.addEventListener('load', function () {
            go();
            requestAnimationFrame(function () { requestAnimationFrame(go); });   // 描き終えたあとにもう一度
        });
    }

    // ---- 自分で引くマーカー（2026-11-15） -----------------------------------
    // 本文の字を選ぶと、画面の下に色の帯が出る。押すとその字に蛍光ペンを引く。
    // 引いた所を押すと、色を替えるか消せる。拡張機能が無いスマホでも使えるように
    // （ユーザー「スマホやPCのブラウザでみてテキスト選択した時に拡張機能なくてもマーカーできるようにしたい」）。
    // 位置はしおりと同じく「本文の何文字目から何文字目か」で、ページごとに端末に覚える。
    // 字を直して位置がずれたときは、覚えておいた字を近くで探し直す。
    // 原理講論にもともとある色（color_filter.js の地の色）と見分けがつくよう、字の下半分だけを塗る
    var HL = 'reader.hl.';
    var HL_COLORS = [['y', '黄'], ['g', '緑'], ['b', '青'], ['p', '桃']];
    var hls = [];              // { a: 始めの字, b: 終わりの次の字, c: 色, t: 字, at: 引いた時刻 }
    var hlBar = null, hlSel = null, hlEdit = -1, hlHold = false, hlT = null;

    function hlKey() { return HL + location.pathname; }
    function hlRead() {
        try {
            var l = JSON.parse(localStorage.getItem(hlKey()) || '[]');
            return Array.isArray(l) ? l.filter(function (m) {
                return m && m.b > m.a && typeof m.t === 'string' && m.t;
            }) : [];
        } catch (e) { return []; }
    }
    function hlWrite() {
        try {
            if (hls.length) localStorage.setItem(hlKey(), JSON.stringify(hls));
            else localStorage.removeItem(hlKey());
        } catch (e) {
            if (document.getElementById('reader-style')) toast('この端末では保存できませんでした');
        }
    }

    function textOf(a, b) {
        var out = '', i = nodeIndex(a);
        for (; i < nodes.length && starts[i] < b; i++) {
            var v = nodes[i].nodeValue;
            out += v.slice(Math.max(0, a - starts[i]), Math.min(v.length, b - starts[i]));
        }
        return out;
    }

    // 覚えた位置の字が変わっていたら（誤植直しなど）、同じ字をいちばん近い所で探し直す
    function hlRelocate() {
        var full = null;
        hls.forEach(function (m) {
            if (textOf(m.a, m.b) === m.t) { m.lost = false; return; }
            if (full === null) full = nodes.map(function (n) { return n.nodeValue; }).join('');
            var best = -1, k = full.indexOf(m.t);
            while (k >= 0) {
                if (best < 0 || Math.abs(k - m.a) < Math.abs(best - m.a)) best = k;
                k = full.indexOf(m.t, k + 1);
            }
            if (best < 0) { m.lost = true; return; }   // 見つからないものは消さずに残す（塗らない）
            m.b = best + m.t.length; m.a = best; m.lost = false;
        });
    }

    function hlClear() {
        var ps = [];
        Array.prototype.forEach.call(document.querySelectorAll('mark.reader-hl'), function (mk) {
            var p = mk.parentNode;
            while (mk.firstChild) p.insertBefore(mk.firstChild, mk);
            p.removeChild(mk);
            if (ps.indexOf(p) < 0) ps.push(p);
        });
        ps.forEach(function (p) { p.normalize(); });
    }

    // 字のノードを切り分けて <mark> で包む。字の数は変わらないので、位置はそのまま使える。
    // 後ろのマーカーから包むと、前のマーカーが使うノードの頭の部分と starts は変わらない
    function hlPaint() {
        hlClear();
        collect();
        var order = hls.map(function (m, k) { return k; }).sort(function (x, y) { return hls[y].a - hls[x].a; });
        order.forEach(function (k) {
            var m = hls[k];
            if (m.lost) return;
            var parts = [];
            for (var i = nodeIndex(m.a); i < nodes.length && starts[i] < m.b; i++) {
                var s = Math.max(0, m.a - starts[i]), e = Math.min(nodes[i].nodeValue.length, m.b - starts[i]);
                if (e > s) parts.push([nodes[i], s, e]);
            }
            parts.forEach(function (p) {
                var n = p[0];
                if (p[2] < n.nodeValue.length) n.splitText(p[2]);
                if (p[1] > 0) n = n.splitText(p[1]);
                var mk = document.createElement('mark');
                mk.className = 'reader-hl hl-' + m.c;
                mk.dataset.k = k;
                n.parentNode.insertBefore(mk, n);
                mk.appendChild(n);
            });
        });
        collect();
    }

    // 選んだ範囲 → 本文の [a, b)。本文の外（目次・図・帯）は数えない。前後の空白は外す
    function hlRange() {
        var sel = window.getSelection();
        if (!sel || sel.isCollapsed || !sel.rangeCount || !nodes.length) return null;
        var r = sel.getRangeAt(0);
        var cmp = function (n, o) { try { return r.comparePoint(n, o); } catch (e) { return 2; } };
        var lo = 0, hi = nodes.length - 1, first = nodes.length;
        while (lo <= hi) {             // 終わりが範囲の始めより後ろにある最初のノード
            var mid = (lo + hi) >> 1;
            if (cmp(nodes[mid], nodes[mid].nodeValue.length) !== -1) { first = mid; hi = mid - 1; } else lo = mid + 1;
        }
        lo = 0; hi = nodes.length - 1;
        var last = -1;
        while (lo <= hi) {             // 頭が範囲の終わりより前にある最後のノード
            var md = (lo + hi) >> 1;
            if (cmp(nodes[md], 0) !== 1) { last = md; lo = md + 1; } else hi = md - 1;
        }
        if (first >= nodes.length || last < first) return null;
        var a = cmp(nodes[first], 0) === -1 && r.startContainer === nodes[first]
            ? starts[first] + r.startOffset : starts[first];
        var lastLen = nodes[last].nodeValue.length;
        var b = cmp(nodes[last], lastLen) === 1 && r.endContainer === nodes[last]
            ? starts[last] + r.endOffset : starts[last] + lastLen;
        var t = textOf(a, b);
        var lead = t.length - t.replace(/^\s+/, '').length;
        var tail = t.length - t.replace(/\s+$/, '').length;
        a += lead; b -= tail;
        return b > a ? { a: a, b: b } : null;
    }

    function hlOverlaps(a, b) {
        return hls.some(function (m) { return !m.lost && m.a < b && m.b > a; });
    }

    // [a, b) に重なっている所を削る（はみ出した所は残す）
    function hlCut(a, b) {
        var out = [];
        hls.forEach(function (m) {
            if (m.lost || m.b <= a || m.a >= b) { out.push(m); return; }
            if (m.a < a) out.push({ a: m.a, b: a, c: m.c, t: textOf(m.a, a), at: m.at });
            if (m.b > b) out.push({ a: b, b: m.b, c: m.c, t: textOf(b, m.b), at: m.at });
        });
        hls = out.filter(function (m) { return m.t.replace(/\s/g, ''); });
    }

    function hlAdd(a, b, c) {
        // 同じ色で重なる・接するマーカーは1本にまとめる
        hls.forEach(function (m) {
            if (!m.lost && m.c === c && m.a <= b && m.b >= a) { a = Math.min(a, m.a); b = Math.max(b, m.b); }
        });
        hlCut(a, b);
        hls.push({ a: a, b: b, c: c, t: textOf(a, b), at: Date.now() });
        hls.sort(function (x, y) { return x.a - y.a; });
    }

    function hlDone() {
        hlWrite();
        hlPaint();
        try { window.getSelection().removeAllRanges(); } catch (e) { }
        hlHide();
    }

    function hlShow(mode) {
        hlBar.dataset.mode = mode;
        var on = mode === 'edit' ? hls[hlEdit] && hls[hlEdit].c : '';
        Array.prototype.forEach.call(hlBar.querySelectorAll('button[data-c]'), function (o) {
            o.setAttribute('aria-pressed', o.dataset.c === on ? 'true' : 'false');
        });
        var x = hlBar.querySelector('.x');
        x.style.display = mode === 'edit' || (hlSel && hlOverlaps(hlSel.a, hlSel.b)) ? '' : 'none';
        hlBar.classList.add('on');
    }
    function hlHide() {
        hlBar.classList.remove('on');
        hlSel = null; hlEdit = -1;
    }

    function hlPick(c) {
        if (hlEdit >= 0 && hls[hlEdit]) {
            var m = hls[hlEdit];
            if (c) hlAdd(m.a, m.b, c); else hlCut(m.a, m.b);
        } else if (hlSel) {
            if (c) hlAdd(hlSel.a, hlSel.b, c); else hlCut(hlSel.a, hlSel.b);
        } else return;
        hlDone();
    }

    // ---- 選んだ所へのリンク（2026-12-07） -----------------------------------
    // 帯の🔗で「ページの URL#s=始めの字.字数.照合」をコピーする。開いた人のページでは、その所に色を付けて画面のまん中へ。
    // Chrome の「ハイライトへのリンク」（#:~:text=…）は長くて読めず、ブラウザによっては効かないので、自前で短く作る
    // （ユーザー「コピーした場所を強調してリンク共有したい時、Chromeとかの機能に依存せず、すっきりしたリンクで共有したい」）。
    // 位置はマーカーと同じ「本文の何文字目か」（36進）。照合は字の短い指紋で、誤植直しで字がずれたら近くで探し直す
    function shareSum(t) {
        var h = 2166136261;
        for (var i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); }
        return ((h >>> 0) % 46656).toString(36);
    }

    function shareCopy() {
        var m = hlEdit >= 0 && hls[hlEdit] ? hls[hlEdit] : hlSel;
        if (!m) return;
        var url = location.origin + location.pathname + '#s=' + m.a.toString(36) + '.'
            + (m.b - m.a).toString(36) + '.' + shareSum(textOf(m.a, m.b));
        if (!document.getElementById('reader-style')) css();   // 短いページは toast の見た目がまだ無い
        var done = function () { toast('この所へのリンクをコピーしました'); };
        var fallback = function () {
            var ta = document.createElement('textarea');
            ta.value = url;
            ta.setAttribute('readonly', '');
            ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
            document.body.appendChild(ta);
            ta.select();
            var ok = false;
            try { ok = document.execCommand('copy'); } catch (e) { }
            ta.remove();
            if (ok) done(); else toast('コピーできませんでした');
        };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, fallback);
        else fallback();
        try { window.getSelection().removeAllRanges(); } catch (e) { }
        hlHide();
    }

    function shareOpen() {
        var q = location.hash.match(/^#s=([0-9a-z]+)\.([0-9a-z]+)(?:\.([0-9a-z]{1,3}))?$/);
        if (!q) return;
        var a = parseInt(q[1], 36), len = parseInt(q[2], 36), sum = q[3];
        if (!(len > 0) || a < 0) return;
        if (sum && shareSum(textOf(a, a + len)) !== sum) {
            // 字がずれていたら、同じ指紋の所をいちばん近くで探す（前後2万字まで）
            var full = nodes.map(function (n) { return n.nodeValue; }).join('');
            var best = -1;
            for (var d = 1; d <= 20000 && best < 0; d++) {
                [a - d, a + d].forEach(function (k) {
                    if (best < 0 && k >= 0 && k + len <= full.length && shareSum(full.substr(k, len)) === sum) best = k;
                });
            }
            if (best < 0) return;
            a = best;
        }
        var b = Math.min(total, a + len);
        // 字のノードを切って <mark> で包む（hlPaint と同じやり方。字の数は変わらない）
        var parts = [];
        for (var i = nodeIndex(a); i < nodes.length && starts[i] < b; i++) {
            var s = Math.max(0, a - starts[i]), e = Math.min(nodes[i].nodeValue.length, b - starts[i]);
            if (e > s) parts.push([nodes[i], s, e]);
        }
        parts.reverse().forEach(function (p) {
            var n = p[0];
            if (p[2] < n.nodeValue.length) n.splitText(p[2]);
            if (p[1] > 0) n = n.splitText(p[1]);
            var mk = document.createElement('mark');
            mk.className = 'reader-share';
            n.parentNode.insertBefore(mk, n);
            mk.appendChild(n);
        });
        collect();
        // ガチャの一節と同じく、触られるまで何度か画面のまん中へ入れ直す。そのあいだはしおりを残さない
        held = true;
        var go = function () {
            if (!held) return;
            var top = posTop(a);
            if (top === null) return;
            var first = document.querySelector('mark.reader-share');
            var last = document.querySelectorAll('mark.reader-share');
            last = last[last.length - 1];
            var h = first && last ? last.getBoundingClientRect().bottom - first.getBoundingClientRect().top : 0;
            var room = window.innerHeight - TOP - 70;
            var keep = TOP + Math.max(24, (room - h) / 2);
            if (Math.abs(top - keep) < 2) return;
            var st = document.documentElement.style, was = st.scrollBehavior;
            st.scrollBehavior = 'auto';
            restoring = true;
            window.scrollTo(0, Math.max(0, window.scrollY + top - keep));
            setTimeout(function () { restoring = false; }, 60);
            st.scrollBehavior = was;
        };
        var touch = function () {
            held = false;
            ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach(function (ev) { window.removeEventListener(ev, touch); });
        };
        ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach(function (ev) { window.addEventListener(ev, touch, { passive: true }); });
        [0, 100, 300, 600, 1000, 1600, 2500, 4000].forEach(function (ms) { setTimeout(go, ms); });
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(go);
        window.addEventListener('load', function () { go(); requestAnimationFrame(function () { requestAnimationFrame(go); }); });
    }

    function hlCss() {
        var s = document.createElement('style');
        s.id = 'reader-hl-style';
        s.textContent = [
            'mark.reader-hl{color:inherit;padding:0;border-radius:2px;background:linear-gradient(transparent 52%,var(--hl) 52%);',
            '-webkit-box-decoration-break:clone;box-decoration-break:clone;cursor:pointer}',
            '.hl-y{--hl:rgba(250,204,21,.6)}.hl-g{--hl:rgba(74,222,128,.55)}.hl-b{--hl:rgba(96,165,250,.55)}.hl-p{--hl:rgba(244,114,182,.55)}',
            'body.dark-mode .hl-y,body.dark .hl-y{--hl:rgba(250,204,21,.5)}',
            'body.dark-mode .hl-g,body.dark .hl-g{--hl:rgba(74,222,128,.45)}',
            'body.dark-mode .hl-b,body.dark .hl-b{--hl:rgba(96,165,250,.5)}',
            'body.dark-mode .hl-p,body.dark .hl-p{--hl:rgba(244,114,182,.5)}',
            '#reader-hl{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(1.4rem + env(safe-area-inset-bottom,0px));',
            'z-index:10003;display:none;align-items:center;gap:.4rem;padding:.4rem .55rem;border-radius:999px;',
            'background:rgba(30,30,40,.94);color:#fff;box-shadow:0 4px 18px rgba(0,0,0,.3);font-size:.85rem;',
            '-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}',
            '#reader-hl.on{display:flex}',
            '#reader-hl span{opacity:.75;padding:0 .2rem 0 .3rem;white-space:nowrap}',
            '#reader-hl .ico{opacity:1;color:#fff;display:flex;align-items:center;padding:0 .15rem 0 .35rem}',
            '#reader-hl .ico svg{display:block;width:26px;height:26px;stroke:#fff}#reader-hl .ico svg path:last-child{stroke:#facc15}',
            '#reader-hl button{font:inherit;border:0;cursor:pointer;-webkit-tap-highlight-color:transparent}',
            '#reader-hl button[data-c]{width:2.1rem;height:2.1rem;border-radius:50%;border:2px solid rgba(255,255,255,.25);',
            'color:#222;font-weight:700;font-size:.78rem}',
            '#reader-hl button[data-c="y"]{background:#facc15}#reader-hl button[data-c="g"]{background:#4ade80}',
            '#reader-hl button[data-c="b"]{background:#60a5fa}#reader-hl button[data-c="p"]{background:#f472b6}',
            '#reader-hl button[aria-pressed="true"]{border-color:#fff;box-shadow:0 0 0 2px rgba(255,255,255,.5)}',
            '#reader-hl .lk{background:rgba(255,255,255,.16);color:#fff;border-radius:50%;width:2.1rem;height:2.1rem;padding:0;',
            'display:flex;align-items:center;justify-content:center}#reader-hl .lk svg{display:block}',
            // 原理講論はもともと地に色があるので、色だけでなく太い下線でも分かるようにする
            'mark.reader-share{background-color:rgba(250,204,21,.5);color:inherit;padding:0;text-decoration:underline 3px #f97316;',
            'text-underline-offset:.22em;-webkit-text-decoration:underline 3px #f97316;-webkit-box-decoration-break:clone;box-decoration-break:clone}',
            'body.dark-mode mark.reader-share,body.dark mark.reader-share{background-color:rgba(250,204,21,.3)}',
            '#reader-hl .x{background:rgba(255,255,255,.16);color:#fff;border-radius:999px;padding:.45em .9em;white-space:nowrap}',
            // スマホは下の端に Safari の帯などが重なるので、少し上に出す
            '@media (pointer:coarse){#reader-hl{bottom:calc(4.6rem + env(safe-area-inset-bottom,0px))}}',
            '#reader-drawer .hl-row i{display:inline-block;width:.7em;height:.7em;border-radius:50%;margin-right:.35em;vertical-align:-.05em}',
            '@media print{#reader-hl{display:none !important}}'
        ].join('');
        document.head.appendChild(s);
    }

    function userMarks() {
        hlCss();
        hlBar = document.createElement('div');
        hlBar.id = 'reader-hl';
        hlBar.setAttribute('role', 'toolbar');
        hlBar.setAttribute('aria-label', 'マーカー');
        // 頭の絵は蛍光ペン（🖍 はクレヨンで、マーカーに見えなかった）。色の丸は字を入れず色だけにする。
        // （2026-12-06、ユーザー「マーカーの表示…直感的じゃない」「色のなかに黄、とかってかいてあるの、ちょっとダサい」）。
        // ペンの形は Lucide の highlighter（ISC）。
        // 前はここに「誤植を報告」（2026-12-02）もあったが、押し違えるとページの下の欄へ飛んでしまうので外した。
        // 誤植はめったに無いので、ページの下の「誤植・修正提案」だけで足りる（2026-12-06、ユーザー「誤タップした人がページ真下にジャンプしていらつく」）
        hlBar.innerHTML = '<span class="ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none"'
            + ' stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
            + '<path d="m9 11-6 6v3h9l3-3"/><path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"/>'
            + '<path d="M3 23h18" stroke="#facc15" stroke-width="2.4"/></svg></span>'
            + HL_COLORS.map(function (c) {
                return '<button type="button" data-c="' + c[0] + '" aria-label="' + c[1] + 'のマーカー" title="' + c[1] + '"></button>';
            }).join('') + '<button type="button" class="lk" aria-label="この所へのリンクをコピー" title="リンクをコピー">'
            + '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
            + '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/>'
            + '<path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg></button>'
            + '<button type="button" class="x">消す</button>';
        document.body.appendChild(hlBar);
        // 押した瞬間に選択が外れて帯が引っ込まないように、押している間は隠さない
        hlBar.addEventListener('pointerdown', function (e) { e.preventDefault(); hlHold = true; });
        hlBar.addEventListener('pointercancel', function () { hlHold = false; });
        hlBar.addEventListener('click', function (e) {
            var btn = e.target.closest('button');
            hlHold = false;
            if (!btn) return;
            if (btn.classList.contains('lk')) { shareCopy(); return; }
            hlPick(btn.classList.contains('x') ? '' : btn.dataset.c);
        });

        hls = hlRead();
        if (hls.length) { hlRelocate(); hlPaint(); }
        shareOpen();

        document.addEventListener('selectionchange', function () {
            clearTimeout(hlT);
            hlT = setTimeout(function () {
                if (hlHold) return;
                var r = hlRange();
                if (r) { hlSel = r; hlEdit = -1; hlShow('sel'); }
                else if (hlBar.dataset.mode === 'sel') hlHide();
            }, 220);
        });
        // 引いた所を押したら、色を替える・消す
        document.addEventListener('click', function (e) {
            if (hlBar.contains(e.target)) return;
            var sel = window.getSelection();
            if (sel && !sel.isCollapsed) return;
            var mk = e.target.closest && e.target.closest('mark.reader-hl');
            if (mk && hls[+mk.dataset.k]) { hlEdit = +mk.dataset.k; hlSel = null; hlShow('edit'); }
            else if (hlBar.classList.contains('on')) hlHide();
        });
        window.addEventListener('keydown', function (e) { if (e.key === 'Escape') hlHide(); });
        // 原理講論の図は字のノードを割って差し込む。包み直してマーカーの中に図が入らないようにする
        document.addEventListener('dpchartsplaced', function () { if (hls.length) hlPaint(); });
    }

    // 目次の引き出しの「このページのマーカー」
    function hlDrawer(box) {
        var list = hls.filter(function (m) { return !m.lost; });
        if (!list.length) return;
        var h = document.createElement('h4');
        h.textContent = 'このページのマーカー（' + list.length + '）';
        box.appendChild(h);
        list.forEach(function (m) {
            var row = document.createElement('div');
            row.className = 'mark hl-row';
            var t = m.t.replace(/\s+/g, ' ');
            row.innerHTML = '<a href="#"><i class="hl-' + m.c + '" style="background:var(--hl)"></i>'
                + esc(t.length > 40 ? t.slice(0, 40) + '…' : t) + '</a><button type="button" aria-label="マーカーを消す">×</button>';
            row.querySelector('a').addEventListener('click', function (e) {
                e.preventDefault();
                closeDrawer();
                scrollToPos(m.a, TOP + 80);
            });
            row.querySelector('button').addEventListener('click', function () {
                hlCut(m.a, m.b);
                hlWrite();
                hlPaint();
                drawerMarks();
            });
            box.appendChild(row);
        });
    }

    // ---- キーボード --------------------------------------------------------
    function navTo(which) {
        var nav = document.querySelector('.page-nav');
        if (!nav) return;
        var hit = null;
        Array.prototype.forEach.call(nav.querySelectorAll('a'), function (a) {
            var t = (a.textContent || '').replace(/[←→\s]/g, '');
            if (t === which) hit = a;
        });
        if (hit) location.href = hit.getAttribute('href');
    }

    function jumpHead(step) {
        if (!heads.length) return;
        var i = currentHead();
        var n = Math.max(0, Math.min(heads.length - 1, i + step));
        if (step > 0 && i < 0) n = 0;
        heads[n].el.scrollIntoView({ block: 'start' });
        window.scrollBy(0, -TOP + 20);
    }

    function onKey(e) {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        var t = e.target;
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
        if (e.key === 'Escape') { closeDrawer(); closeFind(); return; }
        if (e.key === '/') { closeDrawer(); openFind(); e.preventDefault(); return; }
        if (e.key === 'ArrowLeft') { navTo('前へ'); return; }
        if (e.key === 'ArrowRight') { navTo('次へ'); return; }
        if (e.key === 'j') { jumpHead(1); e.preventDefault(); return; }
        if (e.key === 'k') { jumpHead(-1); e.preventDefault(); return; }
        if (e.key === 'b') { addMark(); e.preventDefault(); return; }
        if (e.key === 't') { drawer.classList.contains('on') ? closeDrawer() : openDrawer(); e.preventDefault(); }
    }

    // ---- 韓国の人名・地名のルビ（2026-12-02） ------------------------------
    // ユーザー「韓国人の人名とか、地名（ポムネッコル）とか、カンヒョンシル先生とかが難しいから、そういう所だけあればいい」。
    // 読みは本が括弧で添えた読みを先に使い、無いものは漢字から韓国語の読みを作った（_tools/kr_ruby/）。
    // 1ページで同じ語には最初の1回だけ付ける。すぐ後ろに「（カタカナ）」がある所には付けない。
    // 読みの字は <rt data-r> の疑似要素で出すので、コピー・ページ内検索・字数（しおりの位置）に入らない。
    // 字のノードを割るので collect() より前に呼ぶ
    var KR = /*KR-RUBY*/{"金日成":"キムイルソン","朴普煕":"パクポヒ","郭錠煥":"クァクチョンファン","許孝彬":"ホヒョビン","文興進":"ムンフンジン","李相軒":"イサンホン","安重根":"アンチュングン","李載錫":"イチェソク","厳徳紋":"オムトンムン","朴正煕":"パクチョンヒ","盧泰愚":"ノテウ","鄭壽源":"チョンスウォン","李起錫":"イキソク","金相哲":"キムサンチョル","安昌成":"アンチャンソン","張貞順":"チャンチョンスン","柳光烈":"ユクァンニョル","金泳三":"キムヨンサム","任導淳":"イムトスン","李相憲":"イサンホン","尹世元":"ユンセウォン","全斗煥":"チョントゥファン","朱東文":"チュトンムン","李恒寧":"イハンニョン","金正日":"キムチョンイル","文致國":"ムンチグク","文龍基":"ムンヨンギ","崔容碩":"チェヨンソク","池生蓮":"チセンニョン","崔昌林":"チェチャンニム","金明大":"キムミョンデ","朴珍成":"パクチンソン","韓奉基":"ハンポンギ","金慶継":"キムキョンゲ","崔南善":"チェナムソン","文潤國":"ムンユングク","金大中":"キムテジュン","金孝律":"キムヒョユル","尹基淑":"ユンキスク","黄煥菜":"ファンファンチェ","南師古":"ナムサゴ","李戴錫":"イテソク","文昇均":"ムンスンギュン","文孝進":"ムンヒョジン","崔先吉":"チェソンギル","朴仁宣":"パクインソン","金栄輝":"キムヨンフィ","朴鍾九":"パクチョング","朴鐘九":"パクチョング","金聖進":"キムソンジン","黄元信":"ファンウォンシン","金寅哲":"キムインチョル","黄煥寀":"ファンファンチェ","韓相吉":"ハンサンギル","金奉泰":"キムポンテ","文仁進":"ムンインジン","金亨泰":"キムヒョンテ","李起鵬":"イキブン","梁允永":"ヤンユニョン","李月星":"イウォルソン","姜元龍":"カンウォルリョン","金官楷":"キムクァンヘ","文顯進":"ムンヒョンジン","郭全淑":"クァクチョンスク","金達鉉":"キムタルヒョン","崔道淳":"チェトスン","姜賢実":"カンヒョンシル","姜賢實":"カンヒョンシル","金仁珠":"キムインジュ","柳鐘泳":"ユチョンヨン","李退渓":"イテゲ","金潤相":"キムユンサン","黄善祚":"ファンソンジョ","金孝南":"キムヒョナム","洪性杓":"ホンソンピョ","劉正玉":"ユチョンオク","崔金順":"チェクムスン","文信國":"ムンシングク","文昇龍":"ムンスンニョン","文成均":"ムンソンギュン","朴喜正":"パクヒジョン","朴判男":"パクパンナム","姜貞遠":"カンチョンウォン","朴栄淑":"パクヨンスク","徐明鎮":"ソミョンジン","金東淑":"キムトンスク","崔允和":"チェユンファ","徐南同":"ソナムドン","金賛均":"キムチャンギュン","申四勲":"シンサフン","朴珍憲":"パクチンホン","文恩進":"ムンウンジン","文鴻柱":"ムンホンジュ","劉順珠":"ユスンジュ","李甲成":"イカプソン","金元弼":"キムウォンビル","韓鶴子":"ハンハクチャ","文鮮明":"ムンソンミョン","洪順愛":"ホンスネ","劉孝元":"ユヒョウォン","崔元福":"チェウォンボク","金百文":"キムペンムン","李龍道":"イヨンド","金永雲":"キムヨンウン","金活蘭":"キムファルラン","尹基福":"ユンギボク","崔奉春":"チェボンチュン","鄭錫天":"チョンソクチョン","白南柱":"ペクナムヂュ","李浩彬":"イホビン","朴正華":"パクチョンファ","池承道":"チスンド","李耀翰":"イヨハン","韓承運":"ハンスンウン","玉世賢":"オクセヒョン","鄭達玉":"チョンダロク","劉孝永":"ユヒョヨン","劉孝敏":"ユヒョミン","朴在奉":"パクチェボン","趙漢俊":"チョハンジュン","鄭錫温":"チョンソゴン","嚴德紋":"オムドンムン","李昇薫":"イスンフン","洪順貞":"ホンスンジョン","李奇完":"イギワン","趙元模":"チョウォンモ","金聖道":"キムソンド","洪唯一":"ホンユイル","許浩彬":"ホホビン","李承晩":"イスンマン","李舜臣":"イスンシン","柳寛順":"ユグァンスン","金達玄":"キムダルヒョン","文慶裕":"ムンギョンユ","吉善宙":"キルソンヂュ","崔基炳":"チェギビョン","文中實":"ムンヂュンシル","文克謙":"ムングッキョム","文多省":"ムンダソン","文成學":"ムンソンハク","文正彬":"ムンヂョンビン","文益漸":"ムンイクチョム","文禎紇":"ムンヂョンフル","朴東基":"パクトンギ","朴薫淑":"パクフンスク","李奇鳳":"イギボン","洪吉童":"ホンギルドン","郭魯弼":"クァクノビル","鄭夢周":"チョンモンヂュ","鄭大和":"チョンデファ","金伯洪":"キムベコン","金元德":"キムウォンドク","金康燮":"キムカンソプ","金庾信":"キムユシン","金慶繼":"キムギョンゲ","金榮輝":"キムヨンフィ","韓俊明":"ハンヂュンミョン","韓炳健":"ハンビョンゴン","史吉子":"サキルジャ","西大門":"ソデムン","忠清南道":"チュンチョンナムド","甲寺":"カプサ","華陽面":"ファヤンミョン","北鶴洞":"プカクトン","烽火山":"ポンファサン","牡丹館":"モランクァン","大同江":"テドンガン","大碧里":"テビョリ","汝矣島":"ヨイド","済州島":"チェヂュド","平安北道":"ピョンアンブクト","平安南道":"ピョンアンナムド","青坡洞":"チョンパドン","西帰浦":"ソグィポ","春川":"チュンチョン","徳彦面":"トゴンミョン","上思里":"サンサリ","大山洞":"テサンドン","楓林里":"プンニムニ","信義里":"シニリ","鉄山":"チョルサン","鐵山":"チョルサン","撻来江":"タルレガン","清川江":"チョンチョンガン","元山":"ウォンサン","景昌里":"キョンチャンニ","黒石洞":"フクソクトン","鷺梁津":"ノリャンヂン","瑞達山":"ソダルサン","上道洞":"サンドドン","明水台":"ミョンスデ","漢江":"ハンガン","孝昌洞":"ヒョチャンドン","江原道":"カンウォンド","孝子洞":"ヒョヂャドン","薬司洞":"ヤクサドン","社稷洞":"サヂクトン","敦岩洞":"トナムドン","新堂洞":"シンダンドン","奨忠洞":"チャンチュンドン","牡丹峰":"モランボン","碧城郡":"ピョクソングン","龍媒島":"ヨンメド","臨津江":"イムヂンガン","汶山":"ムンサン","洛東江":"ナクトンガン","慶尚北道":"キョンサンプクト","永川":"ヨンチョン","富民洞":"プミンドン","槐亭洞":"クェヂョンドン","水晶洞":"スヂョンドン","凡一洞":"ボミルドン","水晶山":"スヂョンサン","影島":"ヨンド","興仁洞":"フンインドン","冠岳山":"クァナクサン","鶏龍山":"ケリョンサン","新灘津":"シンダンヂン","雪嶽山":"ソラクサン","雪岳山":"ソラクサン","京畿道":"キョンギド","加平郡":"カビョングン","雪岳面":"ソラクミョン","松山里":"ソンサルリ","九里市":"クリシ","水澤洞":"ステクトン","水澤里":"ステンニ","水沢里":"ステンニ","金浦":"キムポ","咸鏡南道":"ハムギョンナムド","妙香山":"ミョヒャンサン","忘憂里":"マンウリ","椒井里":"チョヂョンニ","大関嶺":"テグァルリョン","発旺山":"パルワンサン","華城郡":"ファソングン","梅松面":"メソンミョン","野牧里":"ヤモンニ","地帰島":"チグィド","地歸島":"チグィド","漢拏山":"ハルラサン","摹瑟浦":"モスルボ","楸子島":"チュジャド","漢南洞":"ハンナムドン","定州":"チョンジュ","安州":"アンジュ","平壌":"ピョンヤン","興南":"フンナム","咸興":"ハムフン","大邱":"テグ","慶州":"キョンヂュ","全州":"チョンヂュ","光州":"クァンヂュ","新義州":"シニヂュ","麗水":"ヨス","清平":"チョンピョン","平昌":"ピョンチャン","板門店":"パンムンヂョム","蚕室":"チャムシル","龍仁":"ヨンイン","草梁":"チョリャン","儒城":"ユソン","光陽":"クァンヤン","水安堡":"スアンボ","雄基":"ウンキ","鍾路区":"チョンノグ","銅雀区":"トンヂャクク","龍山区":"ヨンサング","西氷庫":"ソビンゴ","昌慶宮":"チャンギョングン","天正宮":"チョンヂョングン","長者淵":"チャンヂャヨン","天心湖":"チョンシムホ","釜山":"プサン","慶尚道":"キョンサンド","平安道":"ピョンアンド","巨文島":"コムンド","木浦":"モクポ","全羅南道":"チョルラナムド","全羅北道":"チョルラブクト","忠清道":"チュンチョンド","定州郡":"チョンジュグン","慶尚南道":"キョンサンナムド","明洞":"ミョンドン","馬山":"マサン","定州邑":"チョンジュウプ","三角山":"サムガクサン","江華島":"カンファド","鶏鳴山":"ケミョンサン","忠清北道":"チュンチョンブクト","豆満江":"トゥマンガン","猫頭山":"ミョドゥサン","牙山":"アサン","裡里":"イリ","麻浦":"マポ","長承浦":"チャンスンポ","巨済島":"コジェド","普通江":"ポトンガン","論山":"ノンサン","全羅道":"チョルラド","咸鏡道":"ハムギョンド","黄海道":"ファンヘド","白頭山":"ペクトゥサン","金剛山":"クムガンサン","白石洞":"ペクソクトン","蘇湖洞":"ソホドン","石窟庵":"ソックラム","凡川":"ポムネ","圓和道":"ウォンファド","安東県":"アントンヒョン","京畿":"キョンギ"}/*KR-RUBY-END*/;
    function krRuby() {
        var keys = Object.keys(KR);
        if (!keys.length) return;
        keys.sort(function (a, b) { return b.length - a.length; });
        var re = new RegExp(keys.join('|'), 'g'), done = {}, list = [];
        var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
            acceptNode: function (n) {
                var p = n.parentElement;
                if (!p || p.closest(NOT_BODY + ',a,ruby,textarea,title,h1,.toc,.breadcrumb')) return NodeFilter.FILTER_REJECT;
                re.lastIndex = 0;
                return re.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
            }
        });
        var n;
        while ((n = walker.nextNode())) list.push(n);
        if (!list.length) return;
        list.forEach(function (node) {
            var v = node.nodeValue, m, last = 0, frag = null;
            re.lastIndex = 0;
            while ((m = re.exec(v))) {
                var w = m[0], next = v.charAt(m.index + w.length);
                if (done[w] || next === '（' || next === '(') continue;
                done[w] = true;
                frag = frag || document.createDocumentFragment();
                if (m.index > last) frag.appendChild(document.createTextNode(v.slice(last, m.index)));
                var rb = document.createElement('ruby'); rb.className = 'kr-rb';
                rb.appendChild(document.createTextNode(w));
                var rt = document.createElement('rt'); rt.setAttribute('data-r', KR[w]);
                rb.appendChild(rt); frag.appendChild(rb);
                last = m.index + w.length;
            }
            if (!frag) return;
            if (last < v.length) frag.appendChild(document.createTextNode(v.slice(last)));
            node.parentNode.replaceChild(frag, node);
        });
        var st = document.createElement('style');
        st.textContent = 'ruby.kr-rb{ruby-position:over}ruby.kr-rb rt{font-size:.5em;letter-spacing:0;opacity:.8;-webkit-user-select:none;user-select:none}'
            + 'ruby.kr-rb rt::before{content:attr(data-r)}';
        document.head.appendChild(st);
    }

    // ---- 誤植・修正提案のフォームが無いページに足す（2026-12-02） --------------
    // 聖書・平和メッセージ・成婚問答は、作ったときに HTML にフォームを入れていなかった。
    // ほかの本と同じフォーム（送り先も同じ Google Apps Script）を、ページの下の前後リンクの前に足す
    var TYPO_URL = 'https://script.google.com/macros/s/AKfycbzKaBDjVMe5wZgmZ1yQ5We6u3W3E3PGVLthOniv3TQvuopr2bWU_yrYQ1oQucz5NdwH8w/exec';
    function typoFormFallback() {
        if (document.getElementById('typo-report') || total < 300) return;
        var box = document.createElement('details');
        box.className = 'typo-box dark-theme typo-auto';
        box.id = 'typo-report';
        box.innerHTML = '<summary class="typo-title">誤植・修正提案</summary>'
            + '<p class="typo-desc">コメント感覚で送れます（匿名OK）。ページURLは自動で添付されます。</p>'
            + '<form action="' + TYPO_URL + '" id="typoForm" method="POST" target="typoSink">'
            + '<label class="typo-label" for="typoText">内容（必須）</label>'
            + '<textarea class="typo-textarea" id="typoText" name="typoText" placeholder="例：誤字、脱字、年号違い…" required rows="4"></textarea>'
            + '<label class="typo-label" for="typoQuote">該当箇所（任意）</label>'
            + '<textarea class="typo-textarea" id="typoQuote" name="typoQuote" placeholder="該当文をコピペ（任意）" rows="2"></textarea>'
            + '<input id="pageUrl" name="pageUrl" type="hidden"><input id="whenIso" name="whenIso" type="hidden"><input id="userAgent" name="userAgent" type="hidden">'
            + '<input type="hidden" name="replyEmail" value="">'
            + '<div class="typo-row"><button class="typo-btn" id="typoSubmit" type="submit">送信</button><span aria-live="polite" class="typo-status" id="typoStatus"></span></div>'
            + '</form><iframe id="typoSink" name="typoSink" style="display:none;"></iframe>';
        var navs = document.querySelectorAll('.page-nav, [data-bible-nav], .nav-links');
        var at = navs.length ? navs[navs.length - 1] : null;
        if (at && at.parentNode) at.parentNode.insertBefore(box, at);
        else (document.querySelector('.container') || document.body).appendChild(box);
        var st = document.createElement('style');
        st.textContent = '.typo-auto{display:block;margin:2.5rem 0 1.5rem;padding:1.2rem 1.4rem;border-radius:16px;text-align:left}'
            + '.typo-auto summary{display:block;text-align:left;justify-content:flex-start;padding:0;margin:0;cursor:pointer;list-style:none;font-weight:700;font-size:1.1rem}.typo-auto summary::-webkit-details-marker{display:none}'
            + '.typo-auto summary::before{content:"▶";display:inline-block;margin-right:.5rem;transition:transform .2s;font-size:.8em}.typo-auto[open] summary::before{transform:rotate(90deg)}'
            + '.typo-auto .typo-desc{margin:.6rem 0 1rem;opacity:.7;font-size:.95rem}.typo-auto .typo-label{display:block;font-weight:600;margin:.8rem 0 .4rem;font-size:.9rem}'
            + '.typo-auto .typo-textarea,.typo-auto .typo-input{display:block;width:100%;box-sizing:border-box;padding:.7rem .8rem;border-radius:10px;border:1px solid rgba(128,128,128,.4);font:inherit;font-size:1rem}'
            + '.typo-auto .typo-row{margin-top:1.2rem;display:flex;gap:1rem;align-items:center}'
            + '.typo-auto .typo-btn{padding:.6rem 1.6rem;border-radius:999px;border:0;cursor:pointer;background:#667eea;color:#fff;font:inherit;font-weight:700}'
            + '.typo-auto .typo-btn[disabled]{opacity:.5;cursor:not-allowed}.typo-auto .typo-status{font-size:.95rem;opacity:.9}';
        document.head.appendChild(st);
        var form = box.querySelector('form'), sink = box.querySelector('iframe'), btn = box.querySelector('#typoSubmit'), stat = box.querySelector('#typoStatus'), sent = false;
        var fill = function () {
            box.querySelector('#pageUrl').value = location.href;
            box.querySelector('#whenIso').value = new Date().toISOString();
            box.querySelector('#userAgent').value = navigator.userAgent;
        };
        fill();
        form.addEventListener('submit', function () { sent = true; fill(); btn.disabled = true; stat.textContent = '送信中…'; });
        sink.addEventListener('load', function () {
            if (!sent) return;
            sent = false; btn.disabled = false; stat.textContent = '送信しました。ありがとうございます！';
            setTimeout(function () { form.reset(); }, 200);
        });
    }

    // ---- 始める ------------------------------------------------------------
    function start() {
        if (SKIP.test(location.pathname) || /\/$/.test(location.pathname)) { entrance(); return; }
        if (!GACHA_ONLY) pageNavHome();
        try { krRuby(); } catch (e) { }
        collect();
        var lucky = /[?&]gacha=/.test(location.search);
        // 短くても本の一章として他章とそろえたいページは <meta name="reader" content="on"> で出す
        // （『み旨と世界』序文は2,459字で閾値に少し届かず、パンくずだけ出ていなかった。2027-01-02）
        var force = !!document.querySelector('meta[name="reader"][content="on"]');
        // 短いページでも、ガチャで来たときは一節に色を付ける
        if (((total < MIN_CHARS || !total) && !force) || GACHA_ONLY) {
            if (lucky) { css(); gacha(); }
            if (!GACHA_ONLY) { typoFormFallback(); pageFontControl(); if (total) userMarks(); }
            else if (MARKS_ONLY && total) userMarks();
            return;
        }
        collectHeads();
        // dp の古い現在位置バーは、こちらと二重になるので引っ込める
        var old = document.getElementById('stacked-header-container');
        if (old) old.style.display = 'none';
        document.body.classList.add('reader-on');
        css();
        splitTitle();
        build();
        onScroll();
        typoFormFallback();
        userMarks();
        if (lucky) gacha(); else offerResume();
        window.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('resize', onResize);
        window.addEventListener('keydown', onKey);
        // 原理講論の図（dp/charts.js）は文の終わりで字のノードを二つに割って差し込むので、ノードを取り直す。
        // 字数は変わらない（図の字は NOT_BODY）
        document.addEventListener('dpchartsplaced', function () { collect(); });
        window.addEventListener('pagehide', function () { clearTimeout(saveT); save(); });
        document.addEventListener('visibilitychange', function () { if (document.hidden) save(); });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start);
    } else {
        start();
    }
})();
