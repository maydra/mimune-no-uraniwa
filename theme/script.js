/* theme/script.js */
(function () {
    // theme/style.css owns the look of #theme-toggle. A handful of old pages
    // (malsum/ など) never link it, so give those the same rules inline.
    function ensureToggleStyles() {
        if (document.querySelector('link[href*="theme/style.css"]')) return;
        if (document.getElementById('theme-toggle-style')) return;
        const style = document.createElement('style');
        style.id = 'theme-toggle-style';
        style.textContent = [
            '#theme-toggle{position:fixed;top:20px;right:20px;z-index:9999;',
            'width:44px;height:44px;border-radius:50%;',
            'background:rgba(255,255,255,0.2);backdrop-filter:blur(10px);',
            'border:1px solid rgba(255,255,255,0.3);',
            'display:flex;align-items:center;justify-content:center;',
            'cursor:pointer;font-size:20px;transition:all 0.3s ease;',
            'box-shadow:0 4px 15px rgba(0,0,0,0.2);}',
            'body.light-mode #theme-toggle{background:rgba(0,0,0,0.05);',
            'border-color:rgba(0,0,0,0.1);}',
            '#theme-toggle:hover{transform:scale(1.1);}',
            '@media (max-width:768px){#theme-toggle{top:auto;bottom:18px;right:14px;}}'
        ].join('');
        document.head.appendChild(style);
    }

    // 明暗は三つの状態で持つ。`system` が既定で、端末の設定（OS の外観、
    // ブラウザの設定）にそのまま従う。利用者がボタンを押したときだけ
    // `light` / `dark` を覚えて、そちらを優先する。
    //
    // 以前は「dp と聖書は明るい、ほかは暗い」と**道の名前で決め打ち**していた。
    // 端末が明るい設定の人にも 2,137ページが暗く出ていて、原理講論に至っては
    // 明るさ固定で切り替えボタンも無かった。
    const THEMES = ['system', 'light', 'dark'];
    const MEDIA = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    const ICON = { system: '🌓', light: '☀️', dark: '🌙' };
    const LABEL = {
        system: '表示：端末の設定に合わせる',
        light: '表示：明るい',
        dark: '表示：暗い'
    };

    function systemTheme() {
        return MEDIA && MEDIA.matches ? 'dark' : 'light';
    }

    function readChoice() {
        let v = null;
        try {
            v = localStorage.getItem('theme');
        } catch (e) {
            // private mode などで読めないときは端末の設定に従う
        }
        return THEMES.indexOf(v) >= 0 ? v : 'system';
    }

    function applyTheme(choice) {
        const theme = choice === 'system' ? systemTheme() : choice;
        document.body.classList.remove('light-mode', 'dark-mode');
        document.body.classList.add(theme + '-mode');

        const toggle = document.getElementById('theme-toggle');
        if (toggle) {
            toggle.innerHTML = ICON[choice];
            toggle.title = LABEL[choice];
            toggle.setAttribute('aria-label', LABEL[choice]);
        }
    }

    function init() {
        let choice = readChoice();
        applyTheme(choice);

        // 端末の設定が変わったら（日没で暗くなる設定など）その場で追いかける。
        // 自分で選んだ人は動かさない
        if (MEDIA) {
            const follow = function () { if (readChoice() === 'system') applyTheme('system'); };
            if (MEDIA.addEventListener) MEDIA.addEventListener('change', follow);
            else if (MEDIA.addListener) MEDIA.addListener(follow);
        }

        if (!document.getElementById('theme-toggle')) {
            ensureToggleStyles();

            const toggle = document.createElement('div');
            toggle.id = 'theme-toggle';
            toggle.setAttribute('role', 'button');
            toggle.setAttribute('tabindex', '0');
            document.body.appendChild(toggle);
            applyTheme(choice);          // 札の絵と説明を入れる

            const switchTheme = () => {
                choice = THEMES[(THEMES.indexOf(choice) + 1) % THEMES.length];
                try {
                    localStorage.setItem('theme', choice);
                } catch (e) { }
                applyTheme(choice);
            };

            toggle.addEventListener('click', switchTheme);
            toggle.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    switchTheme();
                }
            });
        }
    }

    // --- ルビ（<rt>）を含む本文のコピー対策 ---------------------------------
    // 各ページの CSS は rt に user-select:none を掛けているが、これはブラウザと
    // 貼り付け先によっては親文字（漢字）ごとコピーから落ちる。コピー内容を
    // こちらで組み立てて、親文字は必ず残し、ふりがなだけを外す。
    // ついでに <ruby> の中に入っている改行（"苦悶<rt>くもん</rt>\n" の \n）も
    // 取り除く。そのままだとルビ語のうしろに余計な空白が入ってコピーされる。
    function cleanRuby(root) {
        const rubies = root.querySelectorAll ? root.querySelectorAll('ruby') : [];

        for (const ruby of rubies) {
            for (const annotation of ruby.querySelectorAll('rt, rp')) {
                annotation.remove();
            }
            // 残った親文字から整形用の改行・インデントを落として、
            // <ruby> の入れ物ごとただの文字に置き換える
            const base = ruby.textContent.replace(/[\s　]+/g, '');
            ruby.replaceWith(document.createTextNode(base));
        }

        return root;
    }

    function handleCopy(e) {
        const selection = window.getSelection();
        if (!selection || selection.isCollapsed || selection.rangeCount === 0) return;
        if (!e.clipboardData) return;

        // 入力欄の中のコピーには手を出さない
        const active = document.activeElement;
        if (active && /^(INPUT|TEXTAREA)$/.test(active.tagName)) return;

        const holder = document.createElement('div');
        let hasRuby = false;

        for (let i = 0; i < selection.rangeCount; i++) {
            const fragment = selection.getRangeAt(i).cloneContents();
            if (fragment.querySelector('ruby')) hasRuby = true;
            holder.appendChild(fragment);
        }

        // ルビが入っていない選択は既定の動作のままでよい
        if (!hasRuby) return;

        cleanRuby(holder);

        // innerText は画面に出ている要素でないと改行を拾わないので、
        // 見えない場所に一度置いてから読む
        holder.style.cssText = 'position:fixed;left:-9999px;top:0;';
        document.body.appendChild(holder);
        const plain = holder.innerText;
        const html = holder.innerHTML;
        document.body.removeChild(holder);

        e.clipboardData.setData('text/plain', plain);
        e.clipboardData.setData('text/html', html);
        e.preventDefault();
    }

    document.addEventListener('copy', handleCopy);

    // --- 明朝 ---------------------------------------------------------------
    // 2026-10-24 に Google Fonts（Noto Serif JP）の <link> を全ページから外した。
    // CSS だけで 61KB、本文の漢字に応じてフォント片が十数個降りてきて、どのページでも
    // いちばん大きい通信だった。iPhone/Mac はヒラギノ、Windows は BIZ UDP明朝・游明朝が
    // 入っているので、CSS の font-family でそれらを使う（_tools/root/lighten_pages.py）。
    // Android は機種によって明朝が無いので、無いときだけここで今までどおり Web フォントを読む。
    // 多くの Android（9 以降の Pixel など）は Noto Serif CJK を持っていて、font-family の
    // 最後の serif でそれが出る。あるかどうかは、serif と sans-serif で「永」を描き比べて決める
    // （同じ絵ならゴシックで代用されている＝明朝が無い）。読み出しに雑音を混ぜるブラウザ
    // （指紋対策）では同じ字を2回描いても絵が揃わないので、そのときは分からないとみなして読む。
    // 結果は端末に覚えて（font.mincho）、ページを移るたびには描き比べない。
    function hasMincho() {
        var KEY = 'font.mincho';
        try {
            var known = localStorage.getItem(KEY);
            if (known === '1' || known === '0') return known === '1';
        } catch (e) { }
        var yes = drawMincho();
        try { localStorage.setItem(KEY, yes ? '1' : '0'); } catch (e) { }
        return yes;
    }

    function drawMincho() {
        try {
            var c = document.createElement('canvas');
            c.width = c.height = 48;
            var g = c.getContext('2d', { willReadFrequently: true });
            if (!g) return false;
            // 基準線は alphabetic（top だと字の縦位置が最初の欧文フォントの寸法で変わり、
            // 同じ和文フォントで代用されていても絵がずれて「違う」と出てしまう）
            var shot = function (family) {
                g.clearRect(0, 0, 48, 48);
                g.font = '40px ' + family;
                g.textBaseline = 'alphabetic';
                g.fillText('永', 4, 40);
                return Array.prototype.join.call(g.getImageData(0, 0, 48, 48).data, '');
            };
            var serif = shot('serif');
            return serif === shot('serif') && serif !== shot('sans-serif');
        } catch (e) {
            return false;
        }
    }

    // 見るのは日本語の Web フォントの <link> だけ。聖歌のページは韓国語（Noto Serif KR）の
    // <link> を持つが、日本語は端末の明朝なので、明朝の無い Android ではここで読む（2026-10-25）
    try {
        if (/Android/i.test(navigator.userAgent) && !document.querySelector('link[href*="family=Noto+Serif+JP"]') && !hasMincho()) {
            var pre = document.createElement('link');
            pre.rel = 'preconnect';
            pre.href = 'https://fonts.gstatic.com';
            pre.crossOrigin = '';
            document.head.appendChild(pre);
            var font = document.createElement('link');
            font.rel = 'stylesheet';
            font.href = 'https://fonts.googleapis.com/css2?family=Noto+Serif+JP:wght@400;700&display=swap';
            document.head.appendChild(font);
        }
    } catch (e) { }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    // --- PWA ---------------------------------------------------------------
    // この script.js はほぼ全ページが読んでいるので、ここで一度だけ
    // service worker を登録すればサイト全体がオフライン対応になる。
    // サイトの根は script.js 自身の URL（…/theme/script.js）から割り出す。
    try {
        if ('serviceWorker' in navigator && document.currentScript && document.currentScript.src) {
            const root = new URL('..', document.currentScript.src);
            navigator.serviceWorker.register(new URL('sw.js', root)).catch(function () { });
            if (!document.querySelector('link[rel="manifest"]')) {
                const m = document.createElement('link');
                m.rel = 'manifest';
                m.href = new URL('manifest.json', root).href;
                document.head.appendChild(m);
            }
            if (!document.querySelector('link[rel="apple-touch-icon"]')) {
                const a = document.createElement('link');
                a.rel = 'apple-touch-icon';
                a.href = new URL('icons/icon-192.png', root).href;
                document.head.appendChild(a);
            }
        }
    } catch (e) { }
})();

/* 読書支援（進捗バー・現在位置・目次・しおり・拡大時の位置保持）は theme/reader.js。
   3,417ページが既にこの script.js を読んでいるので、HTML には手を入れずここから足す。
   自分の src に付いている ?v= をそのまま渡して、同じ版が届くようにする。 */
(function () {
    try {
        var me = document.currentScript;
        if (!me || !me.src) return;
        // reader.js だけ直したときは R を上げる（全ページの ?v= を書き換えずに新しい版を届ける）
        var R = '36';
        var q = me.src.indexOf('?') >= 0 ? me.src.slice(me.src.indexOf('?')) + '&r=' + R : '?r=' + R;
        // app-back.js はアプリとして開いたときの左下の「←」（独自の作りのページも読むので別ファイル）
        ['reader.js', 'app-back.js'].forEach(function (f) {
            var s = document.createElement('script');
            s.src = new URL(f + q, me.src).href;
            s.defer = true;
            document.head.appendChild(s);
        });
        // 「このページを聴く」（音声のある本だけ。本を足したらここに名前を足す）
        var here = decodeURIComponent(location.pathname).slice(new URL('..', me.src).pathname.length);
        if (['syuku_&_risoutengoku', 'peacemessage', 'dp', 'heiwa_sekaijin', 'houkansyuu_jyosei', 'houkansyuu_dansei', 'mimunetosekai'].indexOf(here.split('/')[0]) >= 0) {
            var a = document.createElement('script');
            a.src = new URL(/\/(index\.html)?$/.test(here) ? 'audio-dl.js' : 'audio.js', me.src).href;      // 目次では「音声を保存」
            document.head.appendChild(a);
        }
    } catch (e) { }
})();
