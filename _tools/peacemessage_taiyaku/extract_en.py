# -*- coding: utf-8 -*-
"""英語の段落を文に分ける sents()。src/en/NN.txt（1行1文、空行が段落の切れ目、「## 」は題、「# 」は見出し）を直すときに使う。

2026-12-30 に17編とも別の版に替えた。前の版を取り出す台本は git の履歴にある。
"""
import re

ABBR = re.compile(r'(?:\b(?:Dr|Rev|Mr|Mrs|Ms|St|Mt|Matt|Gen|Jn|Rom|Cor|Lk|vs|No|Jr|Sr|cf|D\.C|U\.S|U\.N|Ph\.D|[A-Z]))\.$')


def sents(par):
    out = []
    for x in re.split(r'(?<=[.?!])\s+(?=["“‘\'(\[]?[A-Z0-9])|(?<=[.?!]["”’)\]])\s+(?=["“‘\'(\[]?[A-Z0-9])', par):
        if out and (ABBR.search(out[-1]) or x.startswith('(')):
            out[-1] += ' ' + x
        else:
            out.append(x)
    return out
