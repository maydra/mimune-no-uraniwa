/* theme/offline-home.js — ホームの「オフラインで読む」の欄
 *
 * どの本が保存済みかを一覧で見せ、1冊ずつ・全部まとめて保存できるようにする（2026-12-25）。
 * 保存済みかどうかは記録（localStorage）ではなく、端末に実際に入っているページを数えて決める。
 * iPhone などはしばらく開かないと保存分を消すことがあり、記録だけだと「保存済み」と嘘になる。
 *
 * 実際の保存は本の目次のボタン（offline.js）と同じく、sw.js に CACHE_BOOK で頼む。
 * まとめて保存は1冊ずつ順に頼む。途中でページを閉じても、次は足りないページだけ取りに行く。
 */
(function () {
    'use strict';
    var box = document.getElementById('offline-box');
    if (!box || !('serviceWorker' in navigator) || !window.caches) return;
    var root = new URL('./', location.href);
    var KEY = 'mimune.offline.books';
    var $ = function (id) { return document.getElementById(id); };
    var sum = $('offline-sum'), bar = $('offline-bar-fill'), all = $('offline-all'),
        note = $('offline-note'), list = $('offline-list');
    var man = null, order = [], have = null, busy = false, stop = false, rows = {};

    function href(p) { return new URL(p, root).href; }
    function key(u) { u = new URL(u); return u.origin + u.pathname; }
    function mb(n) { return n < 1e6 ? '1MB未満' : '約' + Math.round(n / 1e6) + 'MB'; }
    function reg() { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } }
    function setReg(r) { try { localStorage.setItem(KEY, JSON.stringify(r)); } catch (e) { } }

    async function scan() {
        var s = new Set();
        for (var name of await caches.keys()) {
            if (!/^mimune-(pages|assets)-/.test(name)) continue;
            (await (await caches.open(name)).keys()).forEach(function (r) { s.add(key(r.url)); });
        }
        have = s;
    }
    function isTaiyaku(b) { return b.indexOf('taiyaku/') === 0; }
    function missing(b) { return man.books[b].filter(function (p) { return !have.has(key(href(p))); }); }
    function state(b) {
        // 対訳は1枚のページが data/*.js を読む作りなので、ページではなくファイルの数で見せる
        var html = isTaiyaku(b) ? man.books[b] : man.books[b].filter(function (p) { return /\.html$/.test(p); });
        var got = html.filter(function (p) { return have.has(key(href(p))); }).length;
        return { full: !missing(b).length, got: got, total: html.length };
    }

    function render() {
        var r = reg(), full = 0, rest = 0, changed = false;
        order.forEach(function (b) {
            var s = state(b), row = rows[b];
            if (s.full) {
                full += 1;
                if (!r[b]) { r[b] = { pages: s.total, savedAt: Date.now(), title: man.info[b].title }; changed = true; }
            } else {
                rest += man.info[b].bytes;
                if (r[b] && !s.got) { delete r[b]; changed = true; }
            }
            row.st.textContent = s.full ? '✓ 保存済み' : s.got ? '一部だけ ' + s.got + '／' + s.total + (isTaiyaku(b) ? '件' : 'ページ') : '未保存';
            row.li.className = s.full ? 'full' : s.got ? 'part' : 'none';
            row.btn.textContent = s.full ? '消す' : '保存';
            row.btn.setAttribute('aria-label', man.info[b].title + (s.full ? 'の保存を消す' : 'を保存'));
            row.btn.disabled = busy;
        });
        if (changed) setReg(r);
        sum.textContent = full === order.length ? '✓ 全部の本（' + full + '冊）を保存済みです'
            : '保存済み ' + full + '冊 ／ 全' + order.length + '冊';
        bar.style.width = (full / order.length * 100) + '%';
        if (!busy) {
            all.hidden = full === order.length;
            all.textContent = (full ? '📥 残りの本も全部保存する（' : '📥 全部の本を保存する（') + mb(rest) + '）';
        }
    }

    // 1冊を sw.js に頼み、終わるまで待つ。60秒なにも返らなければあきらめる
    function save(b, onProgress) {
        return navigator.serviceWorker.ready.then(function (ready) {
            return new Promise(function (ok, ng) {
                var timer;
                function end(f, v) {
                    clearTimeout(timer);
                    navigator.serviceWorker.removeEventListener('message', on);
                    f(v);
                }
                function wait() { clearTimeout(timer); timer = setTimeout(function () { end(ng, new Error('timeout')); }, 60000); }
                function on(e) {
                    var m = e.data || {};
                    if (m.book !== b) return;
                    if (m.type === 'BOOK_PROGRESS') { wait(); onProgress(m.done, m.total); }
                    if (m.type === 'BOOK_DONE') end(m.failed ? ng : ok, m.failed ? new Error('failed') : m);
                    if (m.type === 'BOOK_REMOVED') end(ok, m);
                }
                navigator.serviceWorker.addEventListener('message', on);
                wait();
                var full = !missing(b).length;
                var urls = (full ? man.books[b] : missing(b)).map(href);
                if (!full) {
                    // どの本にも要る共有ファイル。ホームが使っている ?v= つきの CSS・JS と、ホーム自身も入れる
                    man.shared.concat(['index.html', 'offline.html', 'data/offline-manifest.json']).forEach(function (p) { urls.push(href(p)); });
                    urls.push(root.href);
                    document.querySelectorAll('link[rel="stylesheet"][href^="theme/"],script[src^="theme/"]').forEach(function (el) {
                        urls.push(el.href || el.src);
                    });
                }
                ready.active.postMessage({ type: full ? 'REMOVE_BOOK' : 'CACHE_BOOK', book: b, urls: Array.from(new Set(urls)) });
            });
        });
    }

    async function run(books) {
        busy = true; stop = false; note.textContent = '';
        try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { }
        render();
        var err = false;
        for (var i = 0; i < books.length && !stop; i++) {
            var b = books[i], row = rows[b];
            row.li.className = 'now';
            try {
                await save(b, function (d, t) {
                    row.st.textContent = '保存中… ' + Math.floor(d / t * 100) + '%';
                    if (books.length > 1) sum.textContent = '保存中… ' + (i + 1) + '／' + books.length + '冊目「' + man.info[b].title + '」 ' + Math.floor(d / t * 100) + '%';
                });
            } catch (e) { err = true; }
            await scan();
            render();
            if (err) break;
        }
        busy = false;
        note.textContent = err ? '途中で止まりました。電波と端末の空き容量を確かめて、もう一度押すと続きから保存します。'
            : stop ? '止めました。もう一度押すと続きから保存します。' : '';
        render();
    }

    all.addEventListener('click', function () {
        if (busy) { stop = true; all.textContent = 'この本が終わったら止めます…'; return; }
        run(order.filter(function (b) { return missing(b).length; }));
        all.textContent = '■ 途中で止める';
    });

    // 音声の欄（audio-dl.js）は、開いたときにだけ読み込む
    var ab = $('audio-books'), aw = $('audio-wait');
    function loadAudio() {
        if (!ab.open || window.__audioDl) return;
        aw.hidden = false; aw.textContent = '読み込んでいます…';
        var s = document.createElement('script'); s.src = new URL('theme/audio-dl.js', root).href;
        s.onerror = function () { ab.dispatchEvent(new Event('audiofail')); }; document.head.appendChild(s);
    }
    if (ab) {
        ab.addEventListener('toggle', loadAudio);
        ab.addEventListener('audiofail', function () { aw.hidden = false; aw.textContent = '読み込めませんでした。電波を確かめて、開き直してください。'; });
        new MutationObserver(function () { if ($('audio-dl')) aw.hidden = true; }).observe(ab, { childList: true });
    }
    // 音声と一緒に本文も入れる。全部入ったら true
    window.mimuneSaveBooks = async function (books) {
        while (busy) await new Promise(function (ok) { setTimeout(ok, 500); });
        if (!man) return false;
        books = books.filter(function (b) { return man.books[b]; });
        var need = books.filter(function (b) { return missing(b).length; });
        if (need.length) await run(need);
        return books.every(function (b) { return !missing(b).length; });
    };

    function build() {
        order.forEach(function (b) {
            var li = document.createElement('li'), a = document.createElement('a'),
                st = document.createElement('span'), btn = document.createElement('button');
            a.href = b.split('/').map(encodeURIComponent).join('/') + '/index.html';
            a.textContent = man.info[b].title;
            st.className = 'st';
            btn.type = 'button';
            btn.addEventListener('click', function () {
                if (busy) return;
                if (!missing(b).length && !confirm('「' + man.info[b].title + '」の保存を消しますか？（サイトではこれからも読めます）')) return;
                run([b]);
            });
            li.append(a, st, btn);
            list.appendChild(li);
            rows[b] = { li: li, st: st, btn: btn };
        });
    }

    (async function () {
        try {
            man = await (await fetch(href('data/offline-manifest.json'))).json();
            if (!man.info) return;             // 前の版の一覧が残っているとき。次に開いたときに出る
            order = Object.keys(man.info);
            await scan();
            build();
            render();
            box.hidden = false;
        } catch (e) { }
    })();
    // 本の目次で保存して戻ってきたとき
    window.addEventListener('pageshow', function (e) { if (e.persisted && man && !busy) scan().then(render); });
})();
