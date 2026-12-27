/* theme/audio-dl.js — 本の目次の「🎧 音声を保存」（オフラインで聴く）。声を選んで、その本の音声をまとめて端末に入れる（2026-12-27）。
 * script.js が、音声のある本の目次でだけ読む。何があるかと大きさは audio-map.json。
 * 置き場は audio.js と同じ Cache Storage（mimune-audio-v1）で、音声1つごとに入れる。止まっても、次は足りない分だけ取りに行く。
 * 保存済みかどうかは記録ではなく、端末に実際に入っている数で決める。
 * 本文が未保存なら offline.js のボタンを押して一緒に保存する（音声だけでは電波のない所でページが開かない）。 */
(function () {
    'use strict';
    if (window.__audioDl || !window.caches) return; window.__audioDl = 1;
    var root = new URL('..', document.currentScript.src), CACHE = 'mimune-audio-v1';
    var folder = decodeURIComponent(location.pathname).slice(root.pathname.length).split('/')[0];
    var V = {}, order = [], busy = false, stop = false, have = new Set(), ui, $, rows = {}, pages = 0;
    function mb(n) { return n < 1e6 ? '1MB未満' : '約' + Math.round(n / 1e6) + 'MB'; }
    function left(v) { return V[v].files.filter(function (f) { return !have.has(f.u); }); }
    function size(fs) { return fs.reduce(function (n, f) { return n + f.b; }, 0); }
    function picked() { return order.filter(function (v) { return rows[v].box.checked; }); }
    async function scan() { have = new Set((await (await caches.open(CACHE)).keys()).map(function (r) { return r.url; })); }
    function render() {
        order.forEach(function (v) {
            var n = left(v).length, all = V[v].files.length, r = rows[v];
            r.st.textContent = !n ? '✓ 保存済み' : n < all ? '途中 ' + (all - n) + '／' + all : mb(size(V[v].files));
            r.del.hidden = n === all; r.del.disabled = r.box.disabled = busy;
        });
        var p = picked(), rest = p.reduce(function (a, v) { return a.concat(left(v)); }, []);
        $('.all').checked = p.length === order.length; $('.all').disabled = busy;
        if (busy) return;
        $('.go').disabled = !rest.length;
        $('.go').textContent = !p.length ? '声を選んでください' : !rest.length ? '✓ 選んだ声は保存済みです' : '📥 選んだ声を保存する（' + mb(size(rest)) + '）';
    }
    async function run() {
        if (busy) { stop = true; $('.go').textContent = '止めています…'; return; }
        var todo = picked().reduce(function (a, v) { return a.concat(left(v)); }, []), total = todo.length, done = 0, need = size(todo), bad = '';
        if (!total) return;
        busy = true; stop = false; $('.msg').textContent = ''; render(); $('.go').textContent = '■ 途中で止める'; $('.prog').hidden = false; $('.prog i').style.width = '0';
        try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { }
        try { var es = await navigator.storage.estimate(); if (es.quota && es.quota - es.usage < need) bad = '端末の空きが足りません。声を減らすか、空きを増やしてください。'; } catch (e) { }
        // 本文のページが電波なしで読む物。前に本文だけ保存した人の端末には、まだ入っていない
        if (!bad) await Promise.all(['audio.js', 'audio.css', 'audio-map.json'].map(function (f) { return fetch(new URL('theme/' + f, root)).catch(function () { }); }));
        var c = await caches.open(CACHE), i = 0;
        async function worker() {
            while (i < todo.length && !stop && !bad) {
                var f = todo[i++];
                try {
                    var r = await fetch(f.u, { cache: 'no-store' }); if (r.status !== 200) throw new Error('http');
                    await c.delete(f.u, { ignoreSearch: true }); await c.put(f.u, r); have.add(f.u); done += 1;      // 作り直す前の版は消してから入れる
                    $('.prog i').style.width = (done / total * 100) + '%'; $('.msg').textContent = '保存中… ' + done + '／' + total + '（画面をつけたままにしてください）';
                } catch (e) { bad = e.name === 'QuotaExceededError' ? '端末の空きが足りません。' : '途中で止まりました。電波を確かめて、もう一度押すと続きから保存します。'; }
            }
        }
        await Promise.all([worker(), worker(), worker()]);
        busy = false; $('.prog').hidden = true; await scan(); render();
        try { var full = order.filter(function (v) { return !left(v).length; }); if (!localStorage.getItem('audio.voice') && full.length && full.indexOf(order[0]) < 0) localStorage.setItem('audio.voice', full[0]); } catch (e) { }      // 声を選んだことがなければ、保存した声をいつもの声にする
        var t = document.getElementById('offline-save-btn'), reg = {}; try { reg = JSON.parse(localStorage.getItem('mimune.offline.books') || '{}'); } catch (e) { }
        if (!bad && !stop && t && !reg[folder]) { t.hidden = false; t.click(); }
        $('.msg').textContent = bad || (stop ? '止めました。もう一度押すと続きから保存します。' : '保存しました。電波のない所でも、本文のページの「このページを聴く」から聴けます。');
    }
    async function remove(v) {
        if (busy || !confirm('「' + V[v].name + '」の音声を端末から消しますか？')) return;
        var c = await caches.open(CACHE); await Promise.all(V[v].files.map(function (f) { return c.delete(f.u, { ignoreSearch: true }); }));
        $('.msg').textContent = ''; await scan(); render();
    }
    function build() {
        var bs = document.querySelector('.book-search'); if (!bs) return;
        var b = document.createElement('button'); b.type = 'button'; b.className = 'book-search-btn'; b.textContent = '🎧 音声を保存'; b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-controls', 'audio-dl');
        ui = document.createElement('div'); ui.id = 'audio-dl'; ui.hidden = true; ui.setAttribute('role', 'group'); ui.setAttribute('aria-label', '音声を保存');
        $ = function (s) { return ui.querySelector(s); };
        var links = new Set(Array.from(document.querySelectorAll('a[href]')).map(function (x) { return x.getAttribute('href').split('#')[0]; }).filter(function (h) { return /^[\w-]+\.html$/.test(h) && h !== 'index.html'; })).size;
        ui.innerHTML = '<p>電波のない所でも聴けるように、音声を端末に入れます。声を選んでください。</p>' + (pages < links ? '<p class="part">この本の音声は、いまは一部（' + pages + 'ページ分）だけです。</p>' : '') +
            '<label class="r a"><input type="checkbox" class="all"><span>全部の声</span></label><div class="vs"></div><button type="button" class="go"></button><div class="prog" hidden><i></i></div><p class="msg" role="status"></p>' +
            '<p class="s">保存したブラウザー（またはホーム画面のアプリ）の中で聴けます。大きいので Wi-Fi がおすすめです。</p>';
        var fav = ''; try { fav = localStorage.getItem('audio.voice') || ''; } catch (e) { } if (!V[fav]) fav = order[0];
        order.forEach(function (v) {
            var d = document.createElement('div'), l = document.createElement('label'), box = document.createElement('input'), n = document.createElement('span'), st = document.createElement('span'), del = document.createElement('button');
            d.className = 'r'; box.type = 'checkbox'; box.checked = v === fav; n.textContent = V[v].name; st.className = 'st'; del.type = 'button'; del.textContent = '消す'; del.setAttribute('aria-label', V[v].name + 'の音声を消す');
            box.onchange = render; del.onclick = function () { remove(v); }; l.append(box, n, st); d.append(l, del); $('.vs').appendChild(d); rows[v] = { box: box, st: st, del: del };
        });
        $('.all').onchange = function () { var on = this.checked; order.forEach(function (v) { rows[v].box.checked = on; }); render(); };
        $('.go').onclick = run;
        b.onclick = async function () { ui.hidden = !ui.hidden; b.setAttribute('aria-expanded', String(!ui.hidden)); if (!ui.hidden && !busy) { await scan(); render(); } };
        bs.appendChild(b); bs.parentNode.insertBefore(ui, bs.nextSibling);
    }
    fetch(new URL('theme/audio-map.json', root)).then(function (r) { return r.json(); }).then(function (m) {
        Object.keys(m).forEach(function (k) {
            if (k.split('/')[0] !== folder) return; pages += 1;
            m[k].voices.forEach(function (v) { if (!V[v.id]) { V[v.id] = { name: v.name, files: [] }; order.push(v.id); } });
            m[k].list.forEach(function (x) { Object.keys(x.v).forEach(function (v) { if (V[v]) V[v].files.push({ u: new URL(x.v[v].f + '?v=' + x.v[v].k, root).href, b: x.v[v].b || 0 }); }); });
        });
        if (!order.length) return;
        var css = document.createElement('link'); css.rel = 'stylesheet'; css.href = new URL('theme/audio.css', root).href; document.head.appendChild(css);
        build();
    }).catch(function () { });
})();
