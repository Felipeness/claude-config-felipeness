# -*- coding: utf-8 -*-
"""Chave de appsettings que nenhum codigo de producao le.

Regra: a secao de topo precisa ser declarada no nosso codigo, como propriedade
(`public LoginRiskSettings LoginRisk { get; set; }`) ou classe (`LoginRiskSettings`).
So citar o nome (`GetSection("FamilhaoCache")`) nao basta: as chaves podem ser
lidas por um pacote NuGet, e ai nao da para julgar. Dentro dela, cada chave
precisa ser LIDA: aparecer num .cs de producao fora da propria declaracao
`public T Chave { get; set; }`. Declaracao sozinha nao e leitura, e teste
tambem nao: foi um teste de configuracao que manteve `LoginRisk:Conversion`
vivo depois que o codigo que lia saiu.

Limite: a busca e por nome. Uma chave com o mesmo nome de outra propriedade
lida em outro lugar (PerIpPerHour do ReviewerLogin) passa como lida.

Saida: uma linha por chave orfa, `arquivo: Secao:Chave`. Vazio = nada orfao.
"""
import json
import re
import subprocess
from collections import defaultdict

SECOES_DE_BIBLIOTECA = {"Logging", "AllowedHosts", "Kestrel", "Serilog", "ConnectionStrings",
                        "HealthChecks", "OpenTelemetry", "ApplicationInsights", "Urls"}
TESTE = re.compile(r"(^|/)tests?/|\.Tests?(\.[A-Za-z]+)*/|Tests?\.cs$")
DECLARACAO = r"^\s*(public|internal|private|protected)\s+[\w<>\[\]?,.\s]+\s+{nome}\s*\{{"


def arquivos(padrao):
    r = subprocess.run(["git", "ls-files", padrao], capture_output=True, text=True)
    return [f for f in r.stdout.split("\n") if f]


def ler_json_com_comentario(path):
    texto = open(path, encoding="utf-8-sig", errors="replace").read()
    texto = re.sub(r"^\s*//.*$", "", texto, flags=re.M)
    texto = re.sub(r",(\s*[}\]])", r"\1", texto)
    return json.loads(texto)


def caminhos(no, prefixo=()):
    if isinstance(no, dict):
        for chave, valor in no.items():
            yield prefixo + (chave,)
            yield from caminhos(valor, prefixo + (chave,))


def main():
    fontes = {f: open(f, encoding="utf-8", errors="replace").read().split("\n")
              for f in arquivos("*.cs")}
    producao = {f: L for f, L in fontes.items() if not TESTE.search(f)}

    ocorrencias = defaultdict(list)
    for linhas in producao.values():
        for linha in linhas:
            for nome in set(re.findall(r"\b[A-Za-z_]\w*\b", linha)):
                ocorrencias[nome].append(linha)

    def ligada(nome):
        declaracao = re.compile(DECLARACAO.format(nome=re.escape(nome))
                                + r"|\b(class|record)\s+" + re.escape(nome) + r"(Settings|Options|Config)?\b")
        linhas = [l for sufixo in ("", "Settings", "Options", "Config")
                  for l in ocorrencias.get(nome + sufixo, [])]
        return any(declaracao.search(l) for l in linhas)

    def lida(nome):
        declaracao = re.compile(DECLARACAO.format(nome=re.escape(nome)))
        return any(not declaracao.search(l) for l in ocorrencias.get(nome, []))

    orfas = []
    for path in arquivos("*appsettings*.json"):
        if TESTE.search(path):
            continue
        try:
            config = ler_json_com_comentario(path)
        except Exception:
            continue
        vistas = set()
        for caminho in caminhos(config):
            topo = caminho[0]
            if topo in SECOES_DE_BIBLIOTECA or not ligada(topo) or len(caminho) < 2:
                continue
            if any(caminho[:k] in vistas for k in range(2, len(caminho))):
                continue  # a secao acima ja foi apontada inteira
            if not lida(caminho[-1]):
                vistas.add(caminho)
                orfas.append(f"{path}: {':'.join(caminho)}")
    print("\n".join(orfas))


if __name__ == "__main__":
    main()
