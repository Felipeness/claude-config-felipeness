# -*- coding: utf-8 -*-
"""Regras de desenho de Go do gate verificar-entrega.

Forma e duplicacao vem do desenho.py compartilhado. Aqui ficam as regras de Go.

Uso: python desenho_go.py <arquivo.go> [...]   (DESENHO_BASE = merge base)
"""
import os
import re
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(
    os.path.abspath(__file__)))), "verificar-entrega", "scripts"))
from regras import rodar  # noqa: E402

QUERY = re.compile(r"^(Get|get|List|list|Find|find|Fetch|fetch|Is|is|Has|has|Load|load|Count|count)[A-Z]")
ESCRITA = re.compile(r"\.(Exec|ExecContext|Insert\w*|Update\w*|Delete\w*|Save\w*|Set|Del|Publish|Send)\(")


def linhas(arq, a):
    a.em_linhas(arq, r",\s*_\s*:?=\s*[\w.]+\(|^\s*_\s*=\s*[\w.]+\(", "ATENCAO",
                "erro descartado com _: trate, ou diga na PR por que pode sumir")
    a.em_linhas(arq, r"if err != nil \{\s*return nil\s*\}", "ATENCAO",
                "err != nil devolvendo nil engole o erro")
    a.em_linhas(arq, r"context\.(Background|TODO)\(\)", "ATENCAO",
                "context.Background/TODO fora do main: propague o ctx de quem chama (cancelamento e timeout)")
    a.em_linhas(arq, r"\bhttp\.(Get|Post|Head|PostForm)\(|http\.DefaultClient|&http\.Client\{\s*\}", "ATENCAO",
                "cliente HTTP sem timeout: uma dependência lenta prende a goroutine para sempre")
    a.em_linhas(arq, r"\binterface\{\}|\bany\b", "ATENCAO", "interface{}/any: perde o tipo no compilador")
    a.em_linhas(arq, r"^var\s+\w+\s*(=|\w)", "ATENCAO", "variável de pacote mutável: estado global")


def goroutine_solta(arq, a):
    for m in re.finditer(r"\bgo\s+func\s*\(", arq.mascarado):
        i = arq.linha_de(m.start())
        if not arq.adicionada(i):
            continue
        trecho = "\n".join(arq.ML[i:i + 15])
        if not re.search(r"errgroup|recover\(\)|wg\.Done|<-\s*ctx\.Done|errCh|chan error", trecho):
            a.atencao("goroutine sem errgroup, recover ou sinal de término", f"{arq.path}:{i + 1}")


def io_em_laco(arq, a):
    a.io_em_laco(arq, r"\bfor\b", r"\.(Query|QueryRow|Exec|Get|Do|Find)\w*\(",
                 "I/O dentro de laço (N+1): busque em lote ou paralelize com limite")


def cqs(arq, a):
    for f in arq.funcs:
        if QUERY.match(f["nome"]) and arq.tocada(f):
            achou = ESCRITA.findall("\n".join(arq.ML[f["ini"]:f["fim"]]))
            if achou:
                a.falhou(f"CQS: nome de consulta executando escrita ({len(achou)}x)",
                         f"{arq.path}:{f['ini'] + 1} {f['nome']}")


REGRAS = [linhas, goroutine_solta, io_em_laco, cqs]

if __name__ == "__main__":
    sys.exit(rodar(REGRAS, "Go"))
