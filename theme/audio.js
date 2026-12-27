/* theme/audio.js — 小見出しごとに み言を聴く（VOICEVOX Nemo で作った音声。置き場所は Cloudflare R2、_tools/audio/）。
 * script.js が、音声のある本のページでだけ読む。どのページに何があるかは audio-map.json。
 * 音声のあるページだけ、パンくずを開いた引き出しの一番下に「🎧 このページを聴く」を出す（本文には何も出さない）。いま読んでいる小見出しから始まる。
 * パンくずの出ない短いページだけは、本文のいちばん下に出す。
 *画面を消しても続き、ロック画面から操作できる。
 * 「端末に保存」は Cache Storage（mimune-audio-v1）。オフラインではそこから鳴らす。 */
(function () {
    'use strict';
    if (window.__audio) return; window.__audio = 1;      // script.js を2回読むページがある
    var root = new URL('..', document.currentScript.src), CACHE = 'mimune-audio-v1';
    var page = decodeURIComponent(location.pathname).slice(root.pathname.length), list = [], cur = -1, a = new Audio(), ui, turn = 0, voices = [], voice, book, blobs = {};
    var $ = function (s) { return ui.querySelector(s); };
    function fmt(s) { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }
    function mins(s) { var m = Math.max(1, Math.round(s / 60)), h = Math.floor(m / 60); return '約' + (h ? h + '時間' : '') + (m % 60 || !h ? m % 60 + '分' : ''); }
    function get(k, d) { try { return localStorage.getItem(k) || d; } catch (e) { return d; } }
    function set(k, v) { try { localStorage.setItem(k, v); } catch (e) { } }
    function rec(i, v) { return list[i].v[v || voice]; }      // {f: ファイル, s: 秒, a: 段落の始まる秒, k: 版}
    function url(i, v) { var x = rec(i, v); return new URL(x.f + '?v=' + x.k, root).href; }
    function posKey(i, v) { return 'audio.at.' + rec(i, v).f; }
    async function ready(u, c) {      // 端末に保存した分を、すぐ鳴らせる形にする
        if (blobs[u]) return; c = c || await caches.open(CACHE); var r = await c.match(u); if (r) blobs[u] = URL.createObjectURL(await r.blob());
    }
    async function change(v) {      // 声をかえる。同じ段落の、同じくらいの所から続ける
        var i = cur, o = rec(i), n = rec(i, v), t = a.currentTime, k = 0, was = !a.paused;
        while (k + 1 < o.a.length && o.a[k + 1] <= t) k++;
        var oe = o.a[k + 1] || o.s, ne = n.a[k + 1] || n.s, at = n.a[k] + (t - o.a[k]) / Math.max(.1, oe - o.a[k]) * (ne - n.a[k]);
        voice = v; set('audio.voice', v); if (window.caches) await ready(url(i)).catch(function () { });
        if (voice !== v || cur !== i) return;
        set(posKey(i), Math.floor(at)); play(i, !was);
        if (window.caches) for (var j = 0; j < list.length && voice === v; j++) await ready(url(j)).catch(function () { });
    }
    async function saved(i, v) { return window.caches ? (await (await caches.open(CACHE)).match(url(i, v))) : null; }
    // いまの声が端末に無く、ほかの声なら保存してあるとき、その声にかえる。いつもの声（audio.voice）は書きかえない
    function useSaved(i) {
        if (blobs[url(i)]) return '';
        var s = voices.filter(function (v) { return blobs[url(i, v.id)]; })[0]; if (!s) return '';
        voice = s.id; $('select').value = voice; return '電波がないので、保存してある「' + s.name + '」で再生します。';
    }
    async function play(i, still) {
        var say = navigator.onLine === false ? useSaved(i) : '', my = ++turn; cur = i; ui.hidden = false; document.body.classList.add('listening');
        $('.nm').textContent = list[i].title; $('.msg').textContent = say;
        // 押した瞬間に鳴らし始める（iPhone は、待ってから play すると止められる）。保存済みは先に blob にしてある
        a.src = blobs[url(i)] || url(i); a.playbackRate = +get('audio.rate', '1'); a.defaultPlaybackRate = a.playbackRate;
        var at = +get(posKey(i), '0'); $('.c').textContent = fmt(at > 5 ? at : 0); $('.d').textContent = fmt(rec(i).s); if (at > 5) a.addEventListener('loadedmetadata', function () { if (my === turn && at < a.duration - 10) a.currentTime = at; }, { once: true });
        if (!still) a.play().catch(function (e) { if (my !== turn || e.name === 'AbortError') return; var t = useSaved(i); if (t) { play(i); $('.msg').textContent = t; return; } $('.msg').textContent = '再生できませんでした。電波のない所では、先に「端末に保存」した音声だけ聴けます。'; });
        if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: list[i].title, artist: book, album: 'み旨の裏庭', artwork: [{ src: new URL('favicon.png', root).href }] });
        mark();
    }
    async function mark() { var i = cur, s = await saved(i); if (i === cur) { $('.sv').textContent = s ? '✓ 保存済み' : '📥 端末に保存'; $('.sv').dataset.on = s ? '1' : ''; } }
    async function save() {
        var i = cur, c = await caches.open(CACHE);
        if ($('.sv').dataset.on) { await c.delete(url(i)); delete blobs[url(i)]; return mark(); }
        $('.sv').textContent = '保存中…';
        try { var r = await fetch(url(i), { cache: 'reload' }); if (r.status !== 200) throw 0; await c.put(url(i), r.clone()); blobs[url(i)] = URL.createObjectURL(await r.blob()); } catch (e) { $('.msg').textContent = '保存できませんでした。'; }
        mark();
    }
    function step(d) { if (list[cur + d]) play(cur + d); }
    function skip(s) { a.currentTime = Math.min(Math.max(0, a.currentTime + s), a.duration || 0); }
    function build() {
        ui = document.createElement('div'); ui.id = 'player'; ui.hidden = true; ui.setAttribute('role', 'region'); ui.setAttribute('aria-label', 'み言を聴く');
        ui.innerHTML = '<div class="top"><span class="nm"></span><button class="x" aria-label="閉じる">✕</button></div>' +
            '<div class="bar"><span class="c">0:00</span><input type="range" min="0" max="1000" value="0" aria-label="再生位置"><span class="d">0:00</span></div>' +
            '<div class="btns"><button class="sp" aria-label="速さ"></button><button class="b15" aria-label="15秒戻る">↺15</button><button class="pp" aria-label="再生・一時停止">▶</button><button class="f15" aria-label="15秒進む">15↻</button><button class="sv"></button></div>' +
            '<p class="msg" role="status"></p><p class="cr"><label class="vo">声 <select></select></label><span>音声：VOICEVOX Nemo（合成音声）</span></p>';
        document.body.appendChild(ui);
        var se = $('select'); voices.forEach(function (v) { var o = document.createElement('option'); o.value = v.id; o.textContent = v.name; o.selected = v.id === voice; se.appendChild(o); });
        se.onchange = function () { change(se.value); };
        $('.x').onclick = function () { a.pause(); ui.hidden = true; document.body.classList.remove('listening'); };
        $('.pp').onclick = function () { if (a.paused) a.play().catch(function () { }); else a.pause(); };
        $('.b15').onclick = function () { skip(-15); }; $('.f15').onclick = function () { skip(15); }; $('.sv').onclick = save; $('.sv').hidden = !window.caches;
        var R = ['1', '1.25', '1.5', '1.75', '0.85'], sp = $('.sp'); sp.textContent = get('audio.rate', '1') + '倍';
        sp.onclick = function () { var r = R[(R.indexOf(get('audio.rate', '1')) + 1) % R.length]; set('audio.rate', r); a.playbackRate = +r; sp.textContent = r + '倍'; };
        $('input').oninput = function () { if (a.duration) a.currentTime = a.duration * this.value / 1000; };
        a.onplay = a.onpause = function () { $('.pp').textContent = a.paused ? '▶' : '❚❚'; };
        a.ontimeupdate = function () { $('.c').textContent = fmt(a.currentTime); $('.d').textContent = fmt(a.duration || rec(cur).s); $('input').value = a.duration ? a.currentTime / a.duration * 1000 : 0; if (cur >= 0) a.currentTime > 0 && set(posKey(cur), Math.floor(a.currentTime)); };
        a.onended = function () { set(posKey(cur), 0); step(1); };
        if ('mediaSession' in navigator) [['play', function () { a.play(); }], ['pause', function () { a.pause(); }], ['seekbackward', function () { skip(-15); }], ['seekforward', function () { skip(15); }], ['nexttrack', function () { step(1); }], ['previoustrack', function () { step(-1); }]].forEach(function (h) { try { navigator.mediaSession.setActionHandler(h[0], h[1]); } catch (e) { } });
    }
    fetch(new URL('theme/audio-map.json', root)).then(function (r) { return r.json(); }).then(async function (m) {
        var pg = m[page]; if (!pg) return;
        list = pg.list; voices = pg.voices; book = pg.book; voice = get('audio.voice', '');
        if (!voices.some(function (v) { return v.id === voice; })) voice = voices[0].id;
        var css = document.createElement('link'); css.rel = 'stylesheet'; css.href = new URL('theme/audio.css', root).href; document.head.appendChild(css);
        build();
        function here() {   // 画面の上の端までに出てきた、いちばん後ろの小見出し
            var n = 0; list.forEach(function (x, i) { var h = document.getElementById(x.id); if (h && h.getBoundingClientRect().top < innerHeight * .4) n = i; }); return n;
        }
        function put(end) {
            var p = document.querySelector('#reader-drawer .panel'), v = document.querySelector('#reader-drawer .veil'); if (!p && !end) return false;
            var b = document.createElement('button'), m = mins(list.reduce(function (n, x, i) { return n + rec(i).s; }, 0));
            b.type = 'button'; b.className = 'listen'; b.textContent = '🎧 このページを聴く（' + m + '）';
            b.onclick = function () { play(here()); if (v) v.click(); };
            if (p) { p.appendChild(b); return true; }
            var box = document.querySelector('.typo-box'); b.className = 'listen listen-end';      // 短くてパンくずの出ないページは、本文のいちばん下に置く
            if (box) box.parentNode.insertBefore(b, box); else (document.querySelector('.container,main') || document.body).appendChild(b);
            return true;
        }
        if (!put()) { var done = 0, ob = new MutationObserver(function () { if (!done && put()) { done = 1; ob.disconnect(); } }), end = function () { if (!done) { done = 1; ob.disconnect(); put(true); } }; ob.observe(document.body, { childList: true }); addEventListener('load', function () { setTimeout(end, 300); }); if (document.readyState === 'complete') setTimeout(end, 300); }
        if (window.caches) {   // 作り直す前の音声が端末に残っていたら消す
            var c = await caches.open(CACHE), now = [], keys = await c.keys();
            list.forEach(function (x, i) { voices.forEach(function (v) { now.push(url(i, v.id)); }); });
            var got = keys.map(function (x) { return x.url; });
            var spare = function (i) { if (got.indexOf(url(i)) >= 0) return ''; var s = voices.filter(function (v) { return got.indexOf(url(i, v.id)) >= 0; })[0]; return s ? url(i, s.id) : ''; };      // いまの声が端末に無い所の、代わりの声
            for (var k = 0; k < keys.length; k++) {
                var u = keys[k].url;
                if (now.indexOf(u) >= 0) { if (list.some(function (x, i) { return url(i) === u || spare(i) === u; })) await ready(u, c); }
                else if (now.some(function (n) { return n.split('?')[0] === u.split('?')[0]; })) c.delete(u);
            }
        }
    }).catch(function () { });
})();
