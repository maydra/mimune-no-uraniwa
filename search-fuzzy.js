/* あいまい検索の部品（2026-11-30）。search-all.js から使う。

   1. 表記ゆれ: 打った語を「同じ語の別の書き方」もまとめて探す正規表現にする。
      み旨＝御旨＝みむね、メシヤ＝メシア、天聖経＝天聖經、ダビデ＝ダヴィデ など。
      決まった組（GROUPS）と、字ごとの決まり（み／御、旧字体、ヴ／ブ、
      長音、中黒）の2段。組は本文の実際の件数を数えて選んだ。足すときは
      本文（data/fulltext）で両方の書き方が出ることを確かめてから。

   2. もしかして: 打った語がほとんど当たらないとき、1文字ちがい
      （別の字・1字抜け・1字余分・隣どうしの入れ替わり）で本文によく出る語を探す。
      辞書は持たない。1文字ちがいの語は、打った語の前半か後半を必ずそのまま
      含むので、前半と後半を本文から探し、その前後を切り出して比べる。

   ブラウザでは window.MimuneFuzzy、node では globalThis.MimuneFuzzy。 */
(function (root) {
    // --- 1. 表記ゆれ ---------------------------------------------------------
    // 同じ語の書き方の組。どれで打っても、組の全部を探す。
    const GROUPS = [
        ['み旨', '御旨', 'みむね'],
        ['み意', '御意', 'み心', '御心', 'みこころ'],
        ['み言', '御言', 'みことば'],
        ['メシヤ', 'メシア'],
        ['天聖經', '天聖経'],
        ['真の父母様', '真のご父母様', '真の御父母様'],
        ['イエス・キリスト', 'イエスキリスト'],
        ['神様', '神さま'],
        ['お父様', 'お父さま'],
        ['お母様', 'お母さま'],
        ['モーセ', 'モーゼ'],
        ['ペテロ', 'ペトロ'],
        ['ヨセフ', 'ヨゼフ'],
        ['ヤコブ', 'ヤコプ'],
        ['ヘブル', 'ヘブライ'],
        ['ビジョン', 'ヴィジョン'],
        ['蘇生', '甦生'],
        ['子供', '子ども', 'こども'],
        ['私達', '私たち', 'わたしたち'],
        ['我々', 'われわれ'],
        ['一緒', 'いっしょ'],
        ['既に', 'すでに'],
        ['共に', 'ともに'],
        ['全て', 'すべて'],
        ['何故', 'なぜ'],
        ['特に', 'とくに'],
        ['下さい', 'ください'],
        ['出来', 'でき'],
        ['有難う', 'ありがとう'],
        ['一つ', 'ひとつ', '1つ'],
        ['二つ', 'ふたつ', '2つ'],
    ];

    // 旧字体と新字体（2字ずつ）。どちらで打っても両方を探す。
    const OLD_NEW = '經経國国會会靈霊體体實実對対眞真歸帰攝摂圓円號号學学與与' +
        '傳伝濟済樂楽禮礼氣気萬万惠恵壽寿廣広戀恋爲為處処從従獨独發発變変' +
        '擧挙舊旧單単圖図團団盡尽賣売讀読黨党晝昼鐵鉄顯顕驗験權権歡歓藝芸' +
        '觀観戰戦兩両亞亜惡悪價価假仮勞労區区卷巻參参嚴厳墮堕佛仏聲声邊辺' +
        '關関獻献齋斎榮栄營営繼継續続證証鬪闘醫医';
    const KANJI_PAIR = new Map();
    for (let i = 0; i + 1 < OLD_NEW.length; i += 2) {
        KANJI_PAIR.set(OLD_NEW[i], OLD_NEW[i + 1]);
        KANJI_PAIR.set(OLD_NEW[i + 1], OLD_NEW[i]);
    }

    // ヴ行とバ行。長いものから見る
    const V_PAIRS = [['ヴァ', 'バ'], ['ヴィ', 'ビ'], ['ヴェ', 'ベ'], ['ヴォ', 'ボ'], ['ヴ', 'ブ']];

    function nfkc(s) { return s.normalize ? s.normalize('NFKC') : s; }
    function esc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
    const isKanji = c => /[㐀-鿿豈-﫿]/.test(c || '');
    const isKata = c => /[ァ-ヺ]/.test(c || '');

    // 組の表。長い書き方から当てる（「真の父母様」を「父母」より先に）
    const ENTRIES = [];
    for (const g of GROUPS) {
        const forms = g.map(nfkc).sort((a, b) => b.length - a.length);
        for (const f of forms) ENTRIES.push([f, forms]);
    }
    ENTRIES.sort((a, b) => b[0].length - a[0].length);

    // 語 → 正規表現の元。表記ゆれが無い語なら、そのまま（esc しただけ）を返す
    function expand(term) {
        const t = nfkc(term);
        let out = '';
        let i = 0;
        while (i < t.length) {
            const e = ENTRIES.find(([f]) => t.startsWith(f, i));
            if (e) {
                out += '(?:' + e[1].map(esc).join('|') + ')';
                i += e[0].length;
                continue;
            }
            const c = t[i];
            const next = t[i + 1];

            // み旨・御旨、み名・御名 …… 漢字の前の「み」と「御」
            if ((c === 'み' || c === '御') && isKanji(next)) {
                out += '[み御]';
                i += 1;
                continue;
            }
            if (KANJI_PAIR.has(c)) {
                out += '[' + c + KANJI_PAIR.get(c) + ']';
                i += 1;
                continue;
            }
            const v = V_PAIRS.find(([a, b]) => t.startsWith(a, i) || t.startsWith(b, i));
            if (v) {
                const hit = t.startsWith(v[0], i) ? v[0] : v[1];
                out += '(?:' + esc(v[0]) + '|' + esc(v[1]) + ')';
                i += hit.length;
            } else if (c === 'ー') {
                out += 'ー?';
                i += 1;
                continue;
            } else if (c === '・' || c === '=') {
                out += '[・=]?';
                i += 1;
                continue;
            } else {
                out += esc(c);
                i += 1;
            }
            // カタカナどうしの間は中黒があってもなくても。語の終わりの長音もどちらでも
            const prev = t[i - 1];
            const nc = t[i];
            if (isKata(prev)) {
                if (isKata(nc)) out += '[・=]?';
                else if (nc !== 'ー' && nc !== '・' && nc !== '=') out += 'ー?';
            }
        }
        return out;
    }

    // --- 2. もしかして ------------------------------------------------------
    // a と b が1文字ちがい（置き換え・抜け・余分・隣の入れ替わり）か
    function within1(a, b) {
        if (a === b) return false;
        const la = a.length, lb = b.length;
        if (Math.abs(la - lb) > 1) return false;
        let i = 0;
        while (i < la && i < lb && a[i] === b[i]) i += 1;
        if (la === lb) {
            if (a.slice(i + 1) === b.slice(i + 1)) return true;
            return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
        }
        return la < lb ? a.slice(i) === b.slice(i + 1) : a.slice(i + 1) === b.slice(i);
    }

    // 語の区切りになる字。打った語に無いのに候補に入っていたら、語をまたいでいる
    const BREAK = /[\s、。，．,.「」『』（）()〔〕【】！？!?…：:；;“”"'0-9]/;

    // 前半・後半がこれより多く出るときは、そちらからは探さない（「の」1字など）
    const MAX_SCAN = 200000;

    /* 本文（文字列の配列）から、q と1文字ちがいでいちばんよく出る語を返す。
       { text, count } か null。skip(c) が真の候補（表記ゆれの仲間など）は数えない */
    function suggest(q, hays, skip) {
        q = nfkc(q);
        const n = q.length;
        if (n < 2 || n > 30) return null;
        const h = n >> 1;
        const L = q.slice(0, h);
        const R = q.slice(h);
        const counts = new Map();
        const bad = new Map();

        function consider(hay, start, len, seen) {
            if (start < 0 || start + len > hay.length || len < 1) return;
            const key = start * 4 + (len - n + 1);
            if (seen.has(key)) return;
            seen.add(key);
            const c = hay.substr(start, len);
            if (c === q || c.indexOf(q) >= 0) return;
            // 打った語の頭や尻を削っただけの語は、短いぶん多く出るので出さない。
            // ただし同じ字の打ちすぎ（メシヤヤ → メシヤ）は削って直す
            if (q.startsWith(c) && q[n - 1] !== q[n - 2]) return;
            if (q.endsWith(c) && q[0] !== q[1]) return;
            if (counts.has(c)) { counts.set(c, counts.get(c) + 1); return; }
            if (bad.has(c)) return;
            let ok = within1(q, c);
            if (ok) {
                for (const ch of c) {
                    if (BREAK.test(ch) && q.indexOf(ch) < 0) { ok = false; break; }
                }
            }
            if (ok && skip && skip(c)) ok = false;
            if (ok) counts.set(c, 1); else bad.set(c, true);
        }

        function occurrences(hay, s) {
            const out = [];
            for (let p = hay.indexOf(s); p >= 0; p = hay.indexOf(s, p + 1)) {
                out.push(p);
                if (out.length > MAX_SCAN) return null;
            }
            return out;
        }

        // 前半と後半の境目で隣どうしが入れ替わると、どちらの半分も崩れる。
        // その形だけはそのまま探す
        const swapped = h >= 1 && h < n
            ? q.slice(0, h - 1) + q[h] + q[h - 1] + q.slice(h + 1) : null;

        for (const hay of hays) {
            const seen = new Set();
            const ls = occurrences(hay, L);
            if (ls) for (const p of ls) for (let len = n - 1; len <= n + 1; len++) consider(hay, p, len, seen);
            const rs = occurrences(hay, R);
            if (rs) for (const p of rs) {
                const end = p + R.length;
                for (let len = n - 1; len <= n + 1; len++) consider(hay, end - len, len, seen);
            }
            if (swapped && swapped !== q) {
                for (let p = hay.indexOf(swapped); p >= 0; p = hay.indexOf(swapped, p + 1)) consider(hay, p, n, seen);
            }
        }

        let best = null;
        for (const [text, count] of counts) {
            if (!best || count > best.count ||
                (count === best.count && text.length === n && best.text.length !== n)) {
                best = { text: text, count: count };
            }
        }
        return best;
    }

    root.MimuneFuzzy = { expand: expand, suggest: suggest, within1: within1 };
})(typeof window !== 'undefined' ? window : globalThis);
