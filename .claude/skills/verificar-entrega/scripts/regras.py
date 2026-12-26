# -*- coding: utf-8 -*-
"""Base das regras de desenho por linguagem (verificar-entrega-<nome>/scripts/desenho_<nome>.py).

Cada linguagem escreve so as regras dela, como funcoes que recebem um Arquivo e um Achados.
O desenho.py chama `aplica` no gate; `rodar` atende quem chama o script direto, como o hook
que confere o arquivo logo depois da edicao.

Toda regra olha so linha adicionada: legado vizinho de um edit nao e a entrega.
"""
import functools
import importlib.util
import os
import re
import sys
from dataclasses import dataclass

import lang

SKILLS = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
MODULOS = {"csharp": "dotnet", "go": "go", "rust": "rust"}


@dataclass
class Arquivo:
    path: str
    L: list          # fonte cru, por linha
    mascarado: str   # fonte com comentario e literal apagados
    novas: set       # indices (base 0) das linhas de codigo que o diff adicionou
    funcs: list

    @functools.cached_property
    def ML(self):
        return self.mascarado.split("\n")

    def linha_de(self, pos):
        return self.mascarado.count("\n", 0, pos)

    def adicionada(self, i):
        return i in self.novas

    def tocada(self, func):
        return any(i in self.novas for i in range(func["ini"], func["fim"]))


def corpo_do_laco(src, depois):
    """(inicio, fim) do que se repete: o bloco entre chaves ou, em `foreach (...) x;`, uma instrucao."""
    if src[depois - 1] == "(":
        depois = lang.fecha_par(src, depois - 1) or len(src)
        if not src[depois:].lstrip().startswith("{"):
            return depois, src.find(";", depois) + 1
    abre = src.find("{", depois)
    return abre, lang.fecha_par(src, abre) if abre != -1 else None


class Achados:
    def __init__(self):
        self.itens = []  # (nivel, mensagem, local)

    def falhou(self, msg, ref):
        self.itens.append(("FALHOU", msg, ref))

    def atencao(self, msg, ref):
        self.itens.append(("ATENCAO", msg, ref))

    def em_linhas(self, arq, padrao, nivel, msg):
        """Acusa cada linha adicionada cujo codigo (mascarado) casa o padrao."""
        for i in sorted(arq.novas):
            if re.search(padrao, arq.ML[i]):
                self.itens.append((nivel, msg, f"{arq.path}:{i + 1}: {arq.L[i].strip()[:110]}"))

    def io_em_laco(self, arq, laco, io, msg):
        """Primeiro laco tocado pelo diff com I/O no corpo. I/O no cabecalho e leitura de fluxo."""
        for m in re.finditer(laco, arq.mascarado):
            inicio, fim = corpo_do_laco(arq.mascarado, m.end())
            if not fim or not re.search(io, arq.mascarado[inicio:fim]):
                continue
            ini = arq.linha_de(m.start())
            if any(arq.adicionada(k) for k in range(ini, arq.linha_de(fim) + 1)):
                self.atencao(msg, f"{arq.path}:{ini + 1}")
                return


@functools.lru_cache(maxsize=None)
def regras_de(ling):
    """REGRAS do modulo da linguagem, ou nenhuma se ele nao estiver instalado."""
    nome = MODULOS[ling]
    caminho = os.path.join(SKILLS, f"verificar-entrega-{nome}", "scripts", f"desenho_{nome}.py")
    if not os.path.isfile(caminho):
        return ()
    ficha = importlib.util.spec_from_file_location(f"desenho_{nome}", caminho)
    modulo = importlib.util.module_from_spec(ficha)
    ficha.loader.exec_module(modulo)
    return tuple(modulo.REGRAS)


def aplica(regras, path, fonte, analise, indices):
    """[(nivel, mensagem, local)] de cada regra no arquivo. `indices` None = arquivo todo."""
    codigo = {i for i, linha in enumerate(analise["mascarado"].split("\n")) if linha.strip()}
    arq = Arquivo(path, fonte.split("\n"), analise["mascarado"],
                  codigo if indices is None else codigo & indices, analise["funcoes"])
    achados = Achados()
    for regra in regras:
        regra(arq, achados)
    return achados.itens


def rodar(regras, rotulo):
    """Uso direto: python desenho_<nome>.py <arquivo> [...]. Exit 1 se houver FALHOU."""
    import desenho  # aqui dentro porque o desenho.py importa este arquivo

    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    linhas, _ = desenho.linhas_pedidas(sys.argv[1:])
    fontes = {path: desenho.ler(path) for path in linhas}
    analises = lang.analisar_lote([(path, path, fonte) for path, fonte in fontes.items()])
    achados = [achado for path, fonte in fontes.items()
               for achado in aplica(regras, path, fonte, analises[path], linhas[path])]
    vistos = set()
    for nivel, msg, ref in sorted(achados, key=lambda achado: achado[0] != "FALHOU"):
        if (msg, ref.split(":")[0]) in vistos and nivel == "ATENCAO":
            continue
        vistos.add((msg, ref.split(":")[0]))
        print(f"  {nivel:<7} {msg}\n            {ref}")
    if not achados:
        print(f"  ok      regras de {rotulo} limpas")
    return int(any(nivel == "FALHOU" for nivel, _, _ in achados))
