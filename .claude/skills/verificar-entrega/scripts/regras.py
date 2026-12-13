# -*- coding: utf-8 -*-
"""Base das regras de desenho por linguagem (desenho_<linguagem>.py).

Cada linguagem escreve so as regras dela, como funcoes que recebem um Arquivo.
Aqui fica o que e igual para todas: ler o fonte, mascarar literal, achar as
linhas que o diff adicionou, e imprimir FALHOU/ATENCAO no formato do gate.

Toda regra olha so linha adicionada: legado vizinho de um edit nao e a entrega.
"""
import os
import re
import sys
from dataclasses import dataclass

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lang  # noqa: E402
from desenho import linhas_add  # noqa: E402


@dataclass
class Arquivo:
    path: str
    L: list          # fonte cru, por linha
    ML: list         # fonte com comentario e literal apagados
    adds: set        # linhas adicionadas pelo diff que sao codigo
    funcs: list      # funcoes vindas do lang.analisar

    @property
    def mascarado(self):
        return "\n".join(self.ML)

    def linha_de(self, pos):
        return self.mascarado[:pos].count("\n")

    def adicionada(self, i):
        return self.L[i] in self.adds

    def tocada(self, func):
        return any(self.adicionada(k) and len(self.L[k].strip()) >= 4
                   for k in range(func["ini"], func["fim"]))


class Achados:
    def __init__(self):
        self.falhas, self.avisos = [], []

    def falhou(self, msg, ref):
        self.falhas.append((msg, ref))

    def atencao(self, msg, ref):
        self.avisos.append((msg, ref))

    def em_linhas(self, arq, padrao, nivel, msg):
        """Acusa cada linha adicionada cujo codigo (mascarado) casa o padrao."""
        acusa = self.falhou if nivel == "FALHOU" else self.atencao
        for i, linha in enumerate(arq.ML):
            if arq.adicionada(i) and re.search(padrao, linha):
                acusa(msg, f"{arq.path}:{i + 1}: {arq.L[i].strip()[:110]}")

    def io_em_laco(self, arq, laco, io, msg):
        """Primeiro laco tocado pelo diff com I/O nas 20 linhas seguintes."""
        for m in re.finditer(laco + r"[^\n]*\n((?:[^\n]*\n){0,20})", arq.mascarado):
            ini = arq.linha_de(m.start())
            if any(arq.adicionada(k) for k in range(ini, min(ini + 22, len(arq.L)))) \
               and re.search(io, m.group(m.lastindex)):
                self.atencao(msg, f"{arq.path}:{ini + 1}")
                return

    def imprimir(self, rotulo):
        for msg, ref in self.falhas:
            print(f"  FALHOU  {msg}\n            {ref}")
        vistos = set()
        for msg, ref in self.avisos:
            chave = (msg, ref.split(":")[0])
            if chave not in vistos:
                vistos.add(chave)
                print(f"  ATENCAO {msg}\n            {ref}")
        if not self.falhas and not self.avisos:
            print(f"  ok      regras de {rotulo} limpas")
        return 1 if self.falhas else 0


def rodar(regras, rotulo):
    """Aplica cada regra(arq, achados) a cada arquivo da linha de comando."""
    base = os.environ.get("DESENHO_BASE", "origin/master")
    achados = Achados()
    for path in [p for p in sys.argv[1:] if os.path.isfile(p)]:
        fonte = open(path, encoding="utf-8-sig", errors="replace").read()
        _, _, funcs, mascarado = lang.analisar(path, fonte)
        L, ML = fonte.split("\n"), mascarado.split("\n")
        adds = linhas_add(path, base)
        if adds is None:
            adds = set(L)
        # linha que sumiu na mascara era comentario ou string: nao e codigo
        adds = {L[i] for i, m in enumerate(ML) if m.strip() and L[i] in adds}
        arq = Arquivo(path, L, ML, adds, funcs)
        for regra in regras:
            regra(arq, achados)
    return achados.imprimir(rotulo)
