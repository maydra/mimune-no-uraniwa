# -*- coding: utf-8 -*-
"""旧版の韓日英対訳から、平和経の韓英対応表の機械下書きを作る。

旧版（gyeong-parallel）は同じ VfHJ の英語本文を、短い節ごとに韓国語へ
対応付けている。その行を、現在の講演単位の ``work/sections`` に完全一致で
写し、手作業で全文を照合する前の下書きにする。

この道具だけで対応付けを完成とはしない。旧版の対応は推定を含み、省略・
内容差・英語だけの文は人が本文を読んで補う必要がある。

    python -I -X utf8 _tools/heiwakyou_taiyaku/bootstrap_align_en.py \
        --old-data E:/auto-videos-creation/gyeong-parallel/site/pyeonghwa/data.js
    python -I -X utf8 _tools/heiwakyou_taiyaku/bootstrap_align_en.py \
        --old-data E:/auto-videos-creation/gyeong-parallel/site/pyeonghwa/data.js \
        --write --keys 0104 0105

``--write`` でも既存の ``work/align-en/HHNN.json`` は上書きしない。
"""

from __future__ import annotations

import argparse
import json
import pathlib
import re
from collections import defaultdict, deque


HERE = pathlib.Path(__file__).resolve().parent
SECTIONS = HERE / "work" / "sections"
OUT = HERE / "work" / "align-en"


def compact(text: str) -> str:
    """同じ原稿の改行・空白だけを無視して比較する。"""
    return re.sub(r"\s+", "", text)


def stream(items: list[dict], number: str) -> tuple[str, list[tuple[int, int, int]]]:
    """本文を空白なしでつなぎ、(番号, 開始, 終了) の区間も返す。"""
    text = ""
    spans = []
    for item in items:
        value = compact(item["t"])
        start = len(text)
        text += value
        spans.append((item[number], start, len(text)))
    return text, spans


def covering(spans: list[tuple[int, int, int]], start: int, end: int) -> list[int]:
    return [number for number, a, b in spans if a < end and start < b]


def old_sections(path: pathlib.Path) -> dict[int, dict]:
    raw = path.read_text(encoding="utf-8").strip()
    prefix = "window.HOONDOK = "
    if not raw.startswith(prefix):
        raise SystemExit(f"旧版 data.js の先頭が想定外です: {path}")
    data = json.loads(raw[len(prefix):].rstrip(";\r\n "))
    out = {}
    for section in data["sections"]:
        match = re.search(r"/(\d+)$", section["urls"]["ko"])
        if not match:
            raise SystemExit(f"記事番号を読めません: {section['urls']['ko']}")
        out[int(match.group(1))] = section
    return out


def cell_components(section: dict) -> list[tuple[list[dict], list[dict]]]:
    """旧版の span が重なる韓国語セルと英語セルを連結成分にする。"""
    ko = list(section["cells"]["ko"])
    en = list(section["cells"]["en"])
    graph: dict[tuple[str, int], set[tuple[str, int]]] = defaultdict(set)
    for ki, kc in enumerate(ko):
        ka = set(range(kc["r"], kc["r"] + kc.get("span", 1)))
        for ei, ec in enumerate(en):
            ea = set(range(ec["r"], ec["r"] + ec.get("span", 1)))
            if ka & ea:
                graph[("k", ki)].add(("e", ei))
                graph[("e", ei)].add(("k", ki))
    # span の無い側の行も落とさず、隣の成分へ寄せるために単独ノードにする。
    for i in range(len(ko)):
        graph[("k", i)]
    for i in range(len(en)):
        graph[("e", i)]

    seen = set()
    result = []
    for node in sorted(graph, key=lambda x: (x[1], x[0])):
        if node in seen:
            continue
        queue = deque([node])
        seen.add(node)
        ks, es = [], []
        while queue:
            cur = queue.popleft()
            (ks if cur[0] == "k" else es).append(cur[1])
            for nxt in graph[cur]:
                if nxt not in seen:
                    seen.add(nxt)
                    queue.append(nxt)
        result.append(([ko[i] for i in sorted(ks)], [en[i] for i in sorted(es)]))
    return result


def locate_segments(segments: list[dict], full: str, spans: list[tuple[int, int, int]],
                    label: str) -> tuple[dict[int, list[int]], list[str]]:
    """旧版の各 segment を新しい本文ストリームから順番に探す。"""
    cursor = 0
    found: dict[int, list[int]] = {}
    misses = []
    for i, segment in enumerate(segments):
        needle = compact(segment["t"])
        at = full.find(needle, cursor)
        if at < 0:
            # 同じ短い見出しが前にあるときだけ、全体からもう一度探す。
            at = full.find(needle)
        if at < 0:
            misses.append(f"{label}{i + 1}: {segment['t'][:50]}")
            continue
        found[i] = covering(spans, at, at + len(needle))
        cursor = max(cursor, at + len(needle))
    return found, misses


def draft(sec: dict, old_by_post: dict[int, dict]) -> tuple[dict | None, list[str]]:
    ko_full, ko_spans = stream(sec["ko"], "n")
    en_full, en_spans = stream(sec["en"], "s")

    # 全記事を、見出し1個 + 本文セルの順で一列にする。component はその索引を指す。
    old_ko: list[dict] = []
    old_en: list[dict] = []
    pairs: list[tuple[list[int], list[int]]] = []
    notes = []
    for post in sec["en_posts"]:
        old = old_by_post.get(post)
        if not old:
            notes.append(f"旧版に記事 {post} が無い")
            continue
        ki = len(old_ko)
        ei = len(old_en)
        old_ko.append({"t": old["titles"]["ko"]})
        old_en.append({"t": old["titles"]["en"]})
        pairs.append(([ki], [ei]))
        ko_index = {id(c): len(old_ko) + i for i, c in enumerate(old["cells"]["ko"])}
        en_index = {id(c): len(old_en) + i for i, c in enumerate(old["cells"]["en"])}
        old_ko.extend({"t": c["t"]} for c in old["cells"]["ko"])
        old_en.extend({"t": c["t"]} for c in old["cells"]["en"])
        for ks, es in cell_components(old):
            pairs.append(([ko_index[id(c)] for c in ks], [en_index[id(c)] for c in es]))

    km, miss_k = locate_segments(old_ko, ko_full, ko_spans, "K旧")
    em, miss_e = locate_segments(old_en, en_full, en_spans, "E旧")
    notes.extend(miss_k)
    notes.extend(miss_e)
    if miss_e:
        return None, notes

    # 新しい K/E の二部グラフ。同じ旧成分にいたものを辺で結ぶ。
    graph: dict[tuple[str, int], set[tuple[str, int]]] = defaultdict(set)
    en_without_ko = []
    for old_ks, old_es in pairs:
        new_ks = sorted({n for i in old_ks for n in km.get(i, [])})
        new_es = sorted({n for i in old_es for n in em.get(i, [])})
        if new_ks and new_es:
            for k in new_ks:
                for e in new_es:
                    graph[("k", k)].add(("e", e))
                    graph[("e", e)].add(("k", k))
        elif new_es:
            en_without_ko.extend(new_es)

    # 旧版で英語だけだったセルは、順番上いちばん近い韓国語へ寄せる。
    connected_en = sorted(n for side, n in graph if side == "e")
    for e in sorted(set(en_without_ko)):
        before = [x for x in connected_en if x < e]
        after = [x for x in connected_en if x > e]
        anchor_e = before[-1] if before else after[0] if after else None
        if anchor_e is None:
            notes.append(f"E{e} を韓国語の組へ寄せられない")
            continue
        anchors = [n for side, n in graph[("e", anchor_e)] if side == "k"]
        if anchors:
            k = anchors[-1] if before else anchors[0]
            graph[("k", k)].add(("e", e))
            graph[("e", e)].add(("k", k))

    # 連結成分を K の順に groups へする。対応が無い K は全文を省略片にする。
    seen = set()
    components = []
    for node in sorted(graph, key=lambda x: (x[1], x[0])):
        if node in seen:
            continue
        queue = deque([node])
        seen.add(node)
        ks, es = [], []
        while queue:
            cur = queue.popleft()
            (ks if cur[0] == "k" else es).append(cur[1])
            for nxt in graph[cur]:
                if nxt not in seen:
                    seen.add(nxt)
                    queue.append(nxt)
        if ks:
            components.append((sorted(ks), sorted(es)))
    by_k = {k: (ks, es) for ks, es in components for k in ks}

    groups = []
    used_k = set()
    ko_text = {x["n"]: x["t"] for x in sec["ko"]}
    for k in range(1, len(sec["ko"]) + 1):
        if k in used_k:
            continue
        if k in by_k:
            ks, es = by_k[k]
            groups.append({"ko": ks, "en": es})
            used_k.update(ks)
        else:
            groups.append({"ko": [k], "en": [{"ko": ko_text[k]}]})
            used_k.add(k)

    # 下書きで英語を落としたら手作業の土台にも使えない。
    used_e = sorted(e for g in groups for e in g["en"] if isinstance(e, int))
    expected = list(range(1, len(sec["en"]) + 1))
    small_gap = sorted(set(expected) - set(used_e))
    if 0 < len(small_gap) <= 3:
        # 旧版の 0対1 の単独行が、どの span とも接しないことがある。数行だけなら
        # 英語の順で直前（先頭なら直後）の組へ置き、手作業の全文照合で判定する。
        for e in small_gap:
            before = [g for g in groups if any(isinstance(x, int) and x < e for x in g["en"])]
            after = [g for g in groups if any(isinstance(x, int) and x > e for x in g["en"])]
            target = before[-1] if before else after[0] if after else None
            if target is not None:
                target["en"].append(e)
                target["en"] = sorted(target["en"], key=lambda x: x if isinstance(x, int) else -1)
                notes.append(f"E{e} は旧版の単独行なので隣の組へ仮置き")
        used_e = sorted(e for g in groups for e in g["en"] if isinstance(e, int))
    if used_e != expected:
        missing = sorted(set(expected) - set(used_e))
        duplicate = sorted({e for e in used_e if used_e.count(e) > 1})
        notes.append(f"英語の抜け {missing[:20]} 重なり {duplicate[:20]}")
        return None, notes
    return {"key": sec["key"], "groups": groups}, notes


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--old-data", required=True, type=pathlib.Path)
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--keys", nargs="*")
    args = parser.parse_args()

    old = old_sections(args.old_data)
    paths = sorted(SECTIONS.glob("*.json"))
    if args.keys:
        wanted = set(args.keys)
        paths = [p for p in paths if p.stem in wanted]
    paths = [p for p in paths if "en" in json.loads(p.read_text(encoding="utf-8"))]
    OUT.mkdir(parents=True, exist_ok=True)

    made = failed = skipped = 0
    for path in paths:
        sec = json.loads(path.read_text(encoding="utf-8"))
        result, notes = draft(sec, old)
        dest = OUT / path.name
        if result is None:
            failed += 1
            print(f"{path.stem} NG: {' / '.join(notes[:5])}")
            continue
        if args.write:
            if dest.exists():
                skipped += 1
                print(f"{path.stem} SKIP（既存）")
                continue
            dest.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        made += 1
        suffix = f" / {' / '.join(notes[:3])}" if notes else ""
        print(f"{path.stem} OK 組{len(result['groups'])}{suffix}")
    print(f"下書き可能 {made}、失敗 {failed}、既存 {skipped}")


if __name__ == "__main__":
    main()
