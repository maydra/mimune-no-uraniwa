// 対訳ビューアで、本文の字を選んで自分のマーカーを引く（2026-11-25）。
// 本文ページの reader.js の userMarks と同じ見た目・同じ動き。対訳は欄（言語 × 段落）ごとに
// 描き直されるので、位置は「節のキー・言語・段落・欄の中の何文字目か」で覚える。
// ビューアの paint() が描き終えたら "taiyaku:paint"（detail.key = 節のキー）を投げ、ここで塗る。
// 欄をまたいで選んだときは、欄ごとに1本ずつ引く。端末のブラウザにだけ残る。
(function () {
  "use strict";
  const COLORS = [["y", "黄"], ["g", "緑"], ["b", "青"], ["p", "桃"]];
  // 数えない字: 言語の札・空の印・注・英語版の書き換えの箱・ルビ・ボタン
  const SKIP = ".tag,.empty,.cnote,.wbox,.jobadge,.mvtag,rt,rp,button,script,style";
  const KEY = "taiyaku.hl." + location.pathname.replace(/[^/]*$/, "");
  let all = read();          // { 節のキー: [{ l, r, a, b, c, t, at }] }
  let key = null;            // いま出している節
  let bar, sel = null, edit = null, hold = false, timer = 0;

  function read() {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) || "{}");
      return v && typeof v === "object" && !Array.isArray(v) ? v : {};
    } catch { return {}; }
  }
  function write() {
    Object.keys(all).forEach((k) => { if (!all[k].length) delete all[k]; });
    try {
      if (Object.keys(all).length) localStorage.setItem(KEY, JSON.stringify(all));
      else localStorage.removeItem(KEY);
    } catch {}
  }
  const list = () => (key ? (all[key] = all[key] || []) : []);

  // 欄の中の数える字のノードと、それぞれの頭の位置
  function nodesOf(cell) {
    const out = [];
    let p = 0;
    const w = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.parentElement.closest(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    for (let n; (n = w.nextNode()); p += n.nodeValue.length) out.push({ n, p });
    return out;
  }
  const fullText = (ns) => ns.map((x) => x.n.nodeValue).join("");
  const cellOf = (l, r) => document.querySelector(`#body .cell[lang="${l}"][data-r="${r}"]`);

  function clear() {
    const ps = new Set();
    document.querySelectorAll("#body mark.tk-hl").forEach((mk) => {
      const p = mk.parentNode;
      while (mk.firstChild) p.insertBefore(mk.firstChild, mk);
      p.removeChild(mk);
      ps.add(p);
    });
    ps.forEach((p) => p.normalize());
  }

  // 覚えた字が位置からずれていたら（字の直しなど）、同じ欄でいちばん近い所を探し直す
  function relocate(m, text) {
    if (text.slice(m.a, m.b) === m.t) return true;
    let best = -1;
    for (let k = text.indexOf(m.t); k >= 0; k = text.indexOf(m.t, k + 1))
      if (best < 0 || Math.abs(k - m.a) < Math.abs(best - m.a)) best = k;
    if (best < 0) return false;            // 見つからないものは消さずに残す（塗らない）
    m.b = best + m.t.length; m.a = best;
    return true;
  }

  function paint() {
    clear();
    const ms = list();
    // 後ろから包むと、前のマーカーが使うノードの位置は変わらない
    const order = ms.map((m, i) => i).sort((x, y) => ms[y].a - ms[x].a);
    const cache = new Map();
    order.forEach((i) => {
      const m = ms[i];
      const cell = cellOf(m.l, m.r);
      if (!cell) return;                    // その言語を隠している
      if (!cache.has(cell)) cache.set(cell, fullText(nodesOf(cell)));
      if (!relocate(m, cache.get(cell))) return;
      nodesOf(cell).forEach(({ n, p }) => {
        const s = Math.max(0, m.a - p), e = Math.min(n.nodeValue.length, m.b - p);
        if (e <= s) return;
        if (e < n.nodeValue.length) n.splitText(e);
        const x = s > 0 ? n.splitText(s) : n;
        const mk = document.createElement("mark");
        mk.className = "tk-hl hl-" + m.c;
        mk.dataset.k = i;
        x.parentNode.insertBefore(mk, x);
        mk.appendChild(x);
      });
    });
  }

  // 選んだ範囲 → 欄ごとの [a, b)。前後の空白は外す
  function picked() {
    const s = window.getSelection();
    if (!s || s.isCollapsed || !s.rangeCount || !key) return null;
    const rg = s.getRangeAt(0);
    const body = document.getElementById("body");
    if (!body || !rg.intersectsNode(body)) return null;
    const out = [];
    body.querySelectorAll(".cell").forEach((cell) => {
      if (!rg.intersectsNode(cell)) return;
      const ns = nodesOf(cell);
      let a = -1, b = -1;
      ns.forEach(({ n, p }) => {
        if (!rg.intersectsNode(n)) return;
        const s0 = n === rg.startContainer ? rg.startOffset : 0;
        const e0 = n === rg.endContainer ? rg.endOffset : n.nodeValue.length;
        if (e0 <= s0) return;
        if (a < 0) a = p + s0;
        b = p + e0;
      });
      if (a < 0) return;
      const text = fullText(ns), t = text.slice(a, b);
      a += t.length - t.replace(/^\s+/, "").length;
      b -= t.length - t.replace(/\s+$/, "").length;
      if (b > a) out.push({ l: cell.lang, r: cell.dataset.r, a, b, text });
    });
    return out.length ? out : null;
  }

  const same = (m, x) => m.l === x.l && String(m.r) === String(x.r);
  function overlaps(xs) {
    return xs.some((x) => list().some((m) => same(m, x) && m.a < x.b && m.b > x.a));
  }
  // 欄 x の [a, b) に重なっている所を削る（はみ出した所は残す）
  function cut(x, text) {
    const ms = list(), out = [];
    ms.forEach((m) => {
      if (!same(m, x) || m.b <= x.a || m.a >= x.b) { out.push(m); return; }
      if (m.a < x.a) out.push({ ...m, b: x.a, t: text.slice(m.a, x.a) });
      if (m.b > x.b) out.push({ ...m, a: x.b, t: text.slice(x.b, m.b) });
    });
    all[key] = out.filter((m) => m.t.replace(/\s/g, ""));
  }
  function add(x, c, text) {
    let a = x.a, b = x.b;
    // 同じ色で重なる・接するマーカーは1本にまとめる
    list().forEach((m) => { if (same(m, x) && m.c === c && m.a <= b && m.b >= a) { a = Math.min(a, m.a); b = Math.max(b, m.b); } });
    cut({ ...x, a, b }, text);
    list().push({ l: x.l, r: x.r, a, b, c, t: text.slice(a, b), at: Date.now() });
    list().sort((p, q) => (p.l + p.r).localeCompare(q.l + q.r) || p.a - q.a);
  }

  function pick(c) {
    let xs = sel;
    if (edit) {
      const cell = cellOf(edit.l, edit.r);
      xs = cell ? [{ ...edit, text: fullText(nodesOf(cell)) }] : null;
    }
    if (!xs) return;
    xs.forEach((x) => (c ? add(x, c, x.text) : cut(x, x.text)));
    write();
    paint();
    try { window.getSelection().removeAllRanges(); } catch {}
    hide();
  }

  // 選んだ字がかかる段落の、ほかの言語の本文。対訳は段落（行）ごとに組なので、文ごとには取れない
  const TAGS = { ko: "韓", ja: "日", en: "英" };
  function otherText(l) {
    const rows = [...new Set(sel.map((x) => String(x.r)))];
    return rows.map((r) => { const c = cellOf(l, r); return c ? fullText(nodesOf(c)).trim() : ""; })
      .filter(Boolean).join("\n\n");
  }
  // コピーできたら、押したボタンの絵を少しのあいだ ✓ にする（見た目は ui.css の .did）。
  // 各ページの copyText も、うまくいったときに window.tkCopied() を呼ぶ
  // （2026-12-29、ユーザー「コピーしたら一瞬だけコピーボタンがチェックマークになるやつほしい」）
  let pressed = null;
  const doneTimer = new WeakMap();
  window.addEventListener("click", (e) => {
    pressed = (e.target.closest && e.target.closest("[data-copy],[data-share],.lk,.cp1,.brk .linkbtn")) || null;
  }, true);
  window.tkCopied = () => {
    const b = pressed;
    if (!b) return;
    b.classList.add("did");
    clearTimeout(doneTimer.get(b));
    doneTimer.set(b, setTimeout(() => b.classList.remove("did"), 1200));
  };
  function copy(text) {
    const done = () => {
      window.tkCopied();
      // 帯のすぐ上に出す（帯が折り返して高くなっても重ならない）
      if (bar.classList.contains("on")) note.style.bottom = (innerHeight - bar.getBoundingClientRect().top + 8) + "px";
      else note.style.bottom = "";
      note.textContent = "コピーしました"; note.classList.add("on"); setTimeout(() => note.classList.remove("on"), 1400); };
    const byExec = () => {
      const ta = document.createElement("textarea");
      ta.value = text; ta.style.cssText = "position:fixed;opacity:0";
      document.body.appendChild(ta); ta.select();
      try { if (document.execCommand("copy")) done(); } catch {}
      ta.remove();
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, byExec);
    else byExec();
  }
  let note;

  function show(mode) {
    bar.dataset.mode = mode;
    const mine = new Set((mode === "sel" ? sel : []).map((x) => x.l));
    bar.querySelectorAll("button[data-copy]").forEach((o) => {
      const l = o.dataset.copy;
      o.style.display = mode === "sel" && !mine.has(l) && sel.some((x) => cellOf(l, x.r)) ? "" : "none";
    });
    const on = mode === "edit" ? edit.c : "";
    bar.querySelectorAll("button[data-c]").forEach((o) => o.setAttribute("aria-pressed", String(o.dataset.c === on)));
    bar.querySelector(".x").style.display = mode === "edit" || (sel && overlaps(sel)) ? "" : "none";
    bar.classList.add("on");
  }
  function hide() { bar.classList.remove("on"); sel = null; edit = null; }

  function css() {
    const s = document.createElement("style");
    s.textContent = [
      "mark.tk-hl{color:inherit;padding:0;border-radius:2px;background:linear-gradient(transparent 52%,var(--hl) 52%);",
      "-webkit-box-decoration-break:clone;box-decoration-break:clone;cursor:pointer}",
      ".hl-y{--hl:rgba(250,204,21,.6)}.hl-g{--hl:rgba(74,222,128,.55)}.hl-b{--hl:rgba(96,165,250,.55)}.hl-p{--hl:rgba(244,114,182,.55)}",
      'html[data-theme="dark"] .hl-y{--hl:rgba(250,204,21,.5)}html[data-theme="dark"] .hl-g{--hl:rgba(74,222,128,.45)}',
      'html[data-theme="dark"] .hl-b{--hl:rgba(96,165,250,.5)}html[data-theme="dark"] .hl-p{--hl:rgba(244,114,182,.5)}',
      "#tk-hl{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(1.4rem + env(safe-area-inset-bottom,0px));",
      "z-index:10003;display:none;align-items:center;justify-content:center;flex-wrap:wrap;gap:.4rem;padding:.4rem .55rem;border-radius:14px;",
      "width:max-content;max-width:calc(100vw - 16px);box-sizing:border-box;",
      "background:rgba(40,40,42,.96);color:#fff;box-shadow:0 4px 18px rgba(0,0,0,.3);font-size:15px;",
      "-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}",
      "#tk-hl.on{display:flex}",
      "#tk-hl span{opacity:.75;padding:0 .2rem 0 .3rem;white-space:nowrap}",
      "#tk-hl button{font:inherit;border:0;cursor:pointer;-webkit-tap-highlight-color:transparent}",
      "#tk-hl button[data-c]{width:2.1rem;height:2.1rem;border-radius:50%;border:2px solid rgba(255,255,255,.25);color:#222;font-weight:700;font-size:13px}",
      '#tk-hl button[data-c="y"]{background:#facc15}#tk-hl button[data-c="g"]{background:#4ade80}',
      '#tk-hl button[data-c="b"]{background:#60a5fa}#tk-hl button[data-c="p"]{background:#f472b6}',
      '#tk-hl button[aria-pressed="true"]{border-color:#fff;box-shadow:0 0 0 2px rgba(255,255,255,.5)}',
      "#tk-hl .cp{background:rgba(255,255,255,.1);color:#fff;border-radius:999px;padding:.45em .7em;white-space:nowrap}",
      "#tk-hl-note{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(5rem + env(safe-area-inset-bottom,0px));z-index:10004;",
      "background:rgba(40,40,42,.96);color:#fff;padding:.4em 1em;border-radius:999px;font-size:14px;opacity:0;transition:opacity .2s;pointer-events:none}",
      "#tk-hl-note.on{opacity:1}",
      ".cell .tag .cp1{font:inherit;font-size:12px;letter-spacing:0;background:none;border:0;padding:2px 6px;margin-left:4px;",
      "opacity:.45;cursor:pointer;vertical-align:-1px;-webkit-tap-highlight-color:transparent}",
      ".cell .tag .cp1:hover,.cell .tag .cp1:focus-visible{opacity:1}",
      "@media print{.cell .tag .cp1{display:none}}",
      "#tk-hl .x{background:rgba(255,255,255,.16);color:#fff;border-radius:999px;padding:.45em .9em;white-space:nowrap}",
      // スマホは下の端に Safari の帯などが重なるので、少し上に出す
      "@media (pointer:coarse){#tk-hl{bottom:calc(4.6rem + env(safe-area-inset-bottom,0px))}}",
      "@media print{#tk-hl{display:none !important}mark.tk-hl{background:none}}",
    ].join("");
    document.head.appendChild(s);
  }

  function start() {
    css();
    bar = document.createElement("div");
    bar.id = "tk-hl";
    bar.setAttribute("role", "toolbar");
    bar.setAttribute("aria-label", "マーカー");
    bar.innerHTML = COLORS.map(([c, n]) =>
      `<button type="button" data-c="${c}" aria-label="${n}のマーカー" title="${n}のマーカー"></button>`).join("")
      + '<button type="button" class="x">消す</button>'
      + Object.entries(TAGS).map(([l, n]) =>
        `<button type="button" class="cp" data-copy="${l}" title="選んだ所の段落の${n}をコピー" aria-label="選んだ所の段落の${n}をコピー">${n}</button>`).join("");
    document.body.appendChild(bar);
    note = document.createElement("div");
    note.id = "tk-hl-note";
    document.body.appendChild(note);
    // 押した瞬間に選択が外れて帯が引っ込まないように、押している間は隠さない
    bar.addEventListener("pointerdown", (e) => { e.preventDefault(); hold = true; });
    bar.addEventListener("pointercancel", () => { hold = false; });
    bar.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      hold = false;
      if (b && b.dataset.copy) { if (sel) copy(otherText(b.dataset.copy)); return; }
      if (b) pick(b.classList.contains("x") ? "" : b.dataset.c);
    });

    document.addEventListener("selectionchange", () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (hold) return;
        const xs = picked();
        if (xs) { sel = xs; edit = null; show("sel"); }
        else if (bar.dataset.mode === "sel") hide();
      }, 220);
    });
    // 引いた所を押したら、色を替える・消す。段落に印が付く（欄の onclick）のは止める
    document.addEventListener("click", (e) => {
      if (bar.contains(e.target)) return;
      const s = window.getSelection();
      if (s && !s.isCollapsed) return;
      const mk = e.target.closest && e.target.closest("mark.tk-hl");
      const m = mk && list()[+mk.dataset.k];
      if (m) { e.stopPropagation(); edit = m; sel = null; show("edit"); }
      else if (bar.classList.contains("on")) hide();
    }, true);
    window.addEventListener("keydown", (e) => { if (e.key === "Escape") hide(); });
  }

  // 欄ごとのコピー。行番号の横の 📋 は出している言語を全部まとめてコピーするので、
  // 言語の札（JA・KO・EN）の横に、その欄だけをコピーする 📋 を置く
  // （2026-11-25、ユーザー「各言語だけコピーするボタンが欲しい」）
  function cellCopies() {
    document.querySelectorAll("#body .cell").forEach((cell) => {
      const tag = cell.querySelector(".tag");
      if (!tag || tag.querySelector(".cp1") || !fullText(nodesOf(cell)).trim()) return;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "cp1";
      // 絵は ui.css（.cp1::before）
      b.title = (TAGS[cell.lang] || "") + "だけをコピー";
      b.setAttribute("aria-label", b.title);
      b.addEventListener("click", (e) => { e.stopPropagation(); copy(fullText(nodesOf(cell)).trim()); });
      tag.appendChild(b);
    });
  }

  window.addEventListener("taiyaku:paint", (e) => {
    key = e.detail && e.detail.key;
    if (!bar) start();
    hide();
    paint();
    cellCopies();
  });
})();
// アプリとして開いたときの左下の「←」（サイト共通の theme/app-back.js）。対訳は theme/script.js を読まないのでここから（2026-11-30）
(() => {
  const me = document.currentScript;
  if (!me || !me.src) return;
  const s = document.createElement("script");
  s.src = new URL("../theme/app-back.js", me.src).href + (me.src.includes("?") ? me.src.slice(me.src.indexOf("?")) : "");
  s.defer = true;
  document.head.appendChild(s);
})();
// ホームの「続きから読む」に、対訳で読んでいた所も出す（2026-12-17、ユーザー「三か国語のやつも『続きをよむ』でジャンプできるようにして」）。
// 本文ページの theme/reader.js と同じ記録 reader.recent（本ごとに1件、新しい順、10件まで）に書く。
// 札は p + "#" + h で開くので、h はビューアの共有リンクと同じ「節-段落」（段落は1始まり。聖書だけ「書-章-節」）。
// 開いただけでは書かない。自分でスクロールしたか、節を移ったときだけ
(() => {
  const RECENT = "reader.recent";
  const dir = location.pathname.replace(/[^/]*$/, "");
  const bible = !!document.getElementById("book");     // 聖書は書と章の2つの選択
  let key = null, painted = 0, timer = 0;

  // バーのすぐ下にかかっている段落（data-r）
  function topRow() {
    const head = document.querySelector("header");
    const y = Math.max(head ? head.getBoundingClientRect().bottom : 0, 0) + 8;
    let last = null;
    for (const el of document.querySelectorAll("#body .cell[data-r]")) {
      last = el;
      if (el.getBoundingClientRect().bottom > y) return el.dataset.r;
    }
    return last && last.dataset.r;
  }
  const opt = (id) => {
    const s = document.getElementById(id);
    return s && s.selectedIndex >= 0 ? { s, i: s.selectedIndex, n: s.options.length, t: s.options[s.selectedIndex].text.trim() } : null;
  };

  function save() {
    if (!key) return;
    const r = topRow();
    if (r === null || r === undefined) return;
    const rows = document.querySelectorAll("#body .rowno, #body .cell[data-r]");
    const maxR = rows.length ? Math.max(...Array.from(rows, (el) => +el.dataset.r || 0)) : 0;
    const frac = maxR > 0 ? Math.min(+r / maxR, 1) : 0;
    let name = "", pct = 0;
    if (bible) {
      const b = opt("book"), c = opt("chap");
      if (!b) return;
      name = b.t + (c ? " " + c.t : "");
      pct = (b.i + (c ? (c.i + frac) / c.n : frac)) / b.n;
    } else {
      const s = opt("sec");
      if (!s) return;
      name = s.t;
      pct = (s.i + frac) / s.n;
    }
    const it = {
      p: location.pathname, d: dir, b: document.title, n: name, s: "",
      h: key + "-" + (bible ? +r : +r + 1),
      pct: Math.min(100, Math.round(pct * 100)), t: Date.now(),
    };
    try {
      let list = JSON.parse(localStorage.getItem(RECENT) || "[]");
      if (!Array.isArray(list)) list = [];
      list = list.filter((x) => x && x.d !== dir);
      list.unshift(it);
      localStorage.setItem(RECENT, JSON.stringify(list.slice(0, 10)));
    } catch {}
  }
  const later = (ms) => { clearTimeout(timer); timer = setTimeout(save, ms); };

  window.addEventListener("taiyaku:paint", (e) => {
    const k = e.detail && e.detail.key;
    const moved = painted && k !== key;
    key = k; painted++;
    if (moved) later(800);          // 節を移った（描き終えて位置が落ち着いてから）
  });
  let armed = false;                // 開いた直後のビューア自身のスクロール（前の位置・#の段落へ）は数えない
  ["wheel", "touchstart", "keydown", "mousedown"].forEach((ev) =>
    window.addEventListener(ev, () => { armed = true; }, { passive: true }));
  window.addEventListener("scroll", () => { if (armed) later(500); }, { passive: true });
  document.addEventListener("visibilitychange", () => { if (document.hidden && armed) save(); });
  window.addEventListener("pagehide", () => { if (armed) save(); });
})();
// 全画面（F11 など）のときは上のバーを隠し、右上に小さな矢印だけ出す。押すとバーが下りてくる（2026-12-30、
// ユーザー「全画面表示のときに上部のヘッダー、右上にちっちゃいプルダウンできるやじるしだけだして非表示できるようにしたい」）。見た目は ui.css の .tk-full
// ふつうの画面でも同じ矢印で隠せる（同日、ユーザー「全画面じゃなくても上のヘッダーを隠せるやじるしはあってもいいかも」）。隠したことは端末に覚える
(() => {
  const head = document.querySelector("header");
  if (!head) return;
  const html = document.documentElement, Q = matchMedia("(display-mode: fullscreen)");
  const TITLE = { ja: ["上のバーを出す", "上のバーを隠す"], ko: ["위 막대 펴기", "위 막대 숨기기"], en: ["Show the toolbar", "Hide the toolbar"] };
  const KEY = "taiyaku.headhide";
  let full = false, open = false, hide = false, anchorT = 0;
  try { hide = localStorage.getItem(KEY) === "1"; } catch {}
  const shown = () => (full ? open : !hide);
  function show(v) {
    if (full) open = v;
    else { hide = !v; try { if (hide) localStorage.setItem(KEY, "1"); else localStorage.removeItem(KEY); } catch {} }
    apply();
  }
  const btn = document.createElement("button");
  btn.type = "button";
  btn.id = "tk-head";
  document.body.appendChild(btn);
  function label() {
    btn.title = (TITLE[html.lang] || TITLE.ja)[shown() ? 1 : 0];
    btn.setAttribute("aria-label", btn.title);
    btn.setAttribute("aria-expanded", String(shown()));
  }
  function apply() {
    // バーのすぐ下にある行は、バーが消えれば画面の上端に、戻ればまたバーのすぐ下に来る（スクロール位置は動かさない）。
    // ビューアの keepPlace も同じ数え方。ブラウザの自動の位置合わせが重なるとバーの高さぶんずれるので、その間だけ切る
    html.style.overflowAnchor = "none";
    clearTimeout(anchorT);
    anchorT = setTimeout(() => { html.style.overflowAnchor = ""; }, 300);
    html.classList.toggle("tk-full", full);
    html.classList.toggle("tk-hid", !shown());
    label();
    html.style.setProperty("--headh", head.offsetHeight + "px");
  }
  function sync() {
    const f = Q.matches || !!document.fullscreenElement;
    if (f === full) return;
    full = f; open = false;            // 全画面に入るたびに、隠した状態から始める
    apply();
  }
  btn.onclick = (e) => { e.stopPropagation(); show(!shown()); };
  Q.addEventListener("change", sync);
  document.addEventListener("fullscreenchange", sync);
  // 「/」（語句を探す）は、隠しているバーを出してからビューアに渡す
  window.addEventListener("keydown", (e) => { if (e.key === "/" && !shown()) show(true); }, true);
  window.addEventListener("taiyaku:paint", label);
  apply();
  sync();
})();
