/* theme/audio-dl.js — 本の目次の「🎧 音声を保存」（オフラインで聴く）。声を選んで、その本の音声をまとめて端末に入れる（2026-12-27）。
 * script.js が、音声のある本の目次でだけ読む。ホームでは「オフラインで読む」の中の欄を開いたとき offline-home.js が読み、本の一覧で出す（home()）。何があるかと大きさは audio-map.json。
 * 置き場は audio.js と同じ Cache Storage（mimune-audio-v1）で、音声1つごとに入れる。止まっても、次は足りない分だけ取りに行く。
 * 保存済みかどうかは記録ではなく、端末に実際に入っている数で決める。
 * 本文が未保存なら offline.js のボタンを押して一緒に保存する（音声だけでは電波のない所でページが開かない）。 */
(function () {
    'use strict';
    if (window.__audioDl || !window.caches) return; window.__audioDl = 1;
    var root = new URL('..', document.currentScript.src), CACHE = 'mimune-audio-v1';
    var folder = decodeURIComponent(location.pathname).slice(root.pathname.length).split('/')[0], HOME = document.getElementById('audio-books');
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
    // 足りない音声を3つずつ取って端末に入れる。うまくいかなかったわけを返す（うまくいけば空）
    async function download(todo) {
        var total = todo.length, done = 0, need = size(todo), bad = '';
        $('.prog').hidden = false; $('.prog i').style.width = '0';
        try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { }
        try { var es = await navigator.storage.estimate(); if (es.quota && es.quota - es.usage < need) bad = '端末の空きが足りません。声や本を減らすか、空きを増やしてください。'; } catch (e) { }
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
        $('.prog').hidden = true; return bad;
    }
    async function run() {
        if (busy) { stop = true; $('.go').textContent = '止めています…'; return; }
        var todo = picked().reduce(function (a, v) { return a.concat(left(v)); }, []), bad = '';
        if (!todo.length) return;
        busy = true; stop = false; $('.msg').textContent = ''; render(); $('.go').textContent = '■ 途中で止める';
        bad = await download(todo);
        busy = false; await scan(); render();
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
        var links = new Set(Array.from(document.querySelectorAll('a[href]')).map(function (x) { return x.getAttribute('href').split('#')[0]; }).filter(function (h) { return /^[\w-]+\.html$/.test(h) && h !== 'index.html' && h !== 'random.html'; })).size;
        ui.innerHTML = '<p>電波のない所でも聴けるように、音声を端末に入れます。声を選んでください。</p>' + (PART[folder] ? '<p class="part">この本の音声は、' + PART[folder] + 'です。</p>' : pages < links ? '<p class="part">この本の音声は、いまは一部（' + pages + 'ページ分）だけです。</p>' : '') +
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
    // ホーム: 声を選び、本を1冊ずつ（または全部）保存する。B = [{ id, title, files: { 声: [...] } }]
    function home(B) {
        var brow = {}, SAVED = '保存しました。電波のない所でも、本文のページの「このページを聴く」から聴けます。';
        function need(b) { return picked().reduce(function (a, v) { return a.concat((b.files[v] || []).filter(function (f) { return !have.has(f.u); })); }, []); }
        function all(b) { return picked().reduce(function (a, v) { return a.concat(b.files[v] || []); }, []); }
        function draw() {
            var p = picked(), rest = 0;
            $('.all').checked = p.length === order.length; $('.all').disabled = busy;
            order.forEach(function (v) { rows[v].box.disabled = busy; });
            B.forEach(function (b) {
                var n = need(b), t = all(b), r = brow[b.id], full = t.length && !n.length; rest += size(n);
                r.st.textContent = !t.length ? '' : full ? '✓ 保存済み' : n.length < t.length ? '途中 ' + (t.length - n.length) + '／' + t.length : mb(size(t));
                r.btn.textContent = full ? '消す' : '保存'; r.btn.disabled = busy || !t.length; r.btn.setAttribute('aria-label', b.title + 'の音声を' + (full ? '消す' : '保存')); r.li.className = full ? 'full' : 'none';
            });
            if (busy) return;
            $('.go').disabled = !rest; $('.go').textContent = !p.length ? '声を選んでください' : !rest ? '✓ 選んだ声は全部の本で保存済みです' : '📥 全部の本を保存（' + mb(rest) + '）';
        }
        async function save(bs) {
            busy = true; stop = false; $('.msg').textContent = ''; draw(); $('.go').disabled = false; $('.go').textContent = '■ 途中で止める';
            var bad = await download(bs.reduce(function (a, b) { return a.concat(need(b)); }, []));
            await scan();
            try { var full = order.filter(function (v) { return bs.every(function (b) { return !(b.files[v] || []).some(function (f) { return !have.has(f.u); }); }); }); if (!localStorage.getItem('audio.voice') && full.length && full.indexOf(order[0]) < 0) localStorage.setItem('audio.voice', full[0]); } catch (e) { }
            // 音声だけでは電波のない所でページが開かないので、本文も足りなければ一緒に入れる
            if (!bad && !stop && window.mimuneSaveBooks) { $('.msg').textContent = '本文も保存しています…'; $('.go').disabled = true; if (!await window.mimuneSaveBooks(bs.map(function (b) { return b.id; }))) bad = '音声は保存しましたが、本文の保存が終わっていません。上の「本ごとの保存状況を見る」から、本文も保存してください。'; }
            busy = false; $('.msg').textContent = bad || (stop ? '止めました。もう一度押すと続きから保存します。' : SAVED); draw();
        }
        async function drop(b) {
            if (!confirm('『' + b.title + '』の音声（' + picked().map(function (v) { return V[v].name; }).join('・') + '）を端末から消しますか？')) return;
            var c = await caches.open(CACHE); await Promise.all(all(b).map(function (f) { return c.delete(f.u, { ignoreSearch: true }); }));
            $('.msg').textContent = ''; await scan(); draw();
        }
        ui = document.createElement('div'); ui.id = 'audio-dl'; ui.className = 'home'; $ = function (s) { return ui.querySelector(s); };
        ui.innerHTML = '<p>声を選んで、聴きたい本の「保存」を押してください。</p><div class="vs"><label><input type="checkbox" class="all"><span>全部の声</span></label></div><ul></ul><button type="button" class="go"></button><div class="prog" hidden><i></i></div><p class="msg" role="status"></p><p class="s">大きいので Wi-Fi がおすすめです。本文も一緒に保存します。</p>';
        var fav = ''; try { fav = localStorage.getItem('audio.voice') || ''; } catch (e) { } if (!V[fav]) fav = order[0];
        order.forEach(function (v) {
            var l = document.createElement('label'), box = document.createElement('input'), n = document.createElement('span');
            box.type = 'checkbox'; box.checked = v === fav; box.onchange = draw; n.textContent = V[v].name; l.append(box, n); $('.vs').insertBefore(l, $('.vs').lastChild); rows[v] = { box: box };
        });
        B.forEach(function (b) {
            var li = document.createElement('li'), a = document.createElement('a'), st = document.createElement('span'), btn = document.createElement('button');
            a.href = new URL(encodeURIComponent(b.id) + '/index.html', root).href; a.textContent = b.title + (b.part ? '（' + b.part + '）' : ''); st.className = 'st'; btn.type = 'button';
            btn.onclick = function () { if (!busy) (need(b).length ? save([b]) : drop(b)); };
            li.append(a, st, btn); $('ul').appendChild(li); brow[b.id] = { li: li, st: st, btn: btn };
        });
        $('.all').onchange = function () { var on = this.checked; order.forEach(function (v) { rows[v].box.checked = on; }); draw(); };
        $('.go').onclick = function () { if (busy) { stop = true; $('.go').textContent = '止めています…'; } else save(B.filter(function (b) { return need(b).length; })); };
        HOME.appendChild(ui); scan().then(draw);
        HOME.addEventListener('toggle', function () { if (HOME.open && !busy) scan().then(draw); });
    }
    var PART = { 'syuku_&_risoutengoku': '第一〜七章', 'mimunetosekai': '序文〜第4章' };      // 本の一部だけのとき、音声のある所
    fetch(new URL('theme/audio-map.json', root)).then(function (r) { return r.json(); }).then(function (m) {
        var books = {}, B = [];
        Object.keys(m).forEach(function (k) {
            var id = k.split('/')[0]; if (!HOME && id !== folder) return; pages += 1;
            var bk = books[id]; if (!bk) B.push(bk = books[id] = { id: id, title: m[k].book, part: PART[id], files: {} });
            m[k].voices.forEach(function (v) { if (!V[v.id]) { V[v.id] = { name: v.name, files: [] }; order.push(v.id); } });
            m[k].list.forEach(function (x) { Object.keys(x.v).forEach(function (v) { if (!V[v]) return; var f = { u: new URL(x.v[v].f + '?v=' + x.v[v].k, root).href, b: x.v[v].b || 0 }; V[v].files.push(f); (bk.files[v] = bk.files[v] || []).push(f); }); });
        });
        if (!order.length) return;
        var css = document.createElement('link'); css.rel = 'stylesheet'; css.href = new URL('theme/audio.css', root).href; document.head.appendChild(css);
        if (HOME) home(B); else build();
    }).catch(function () { if (HOME) { window.__audioDl = 0; HOME.dispatchEvent(new Event('audiofail')); } });
})();
