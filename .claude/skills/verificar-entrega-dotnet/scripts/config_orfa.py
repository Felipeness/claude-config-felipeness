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

Nome repetido: quando a mesma chave e declarada em mais de uma classe
(`PerIpPerHour` no HonestNotFound e no ReviewerLogin), a leitura so conta num
arquivo que tambem cite a secao mae da chave. Sem isso, a leitura do
ReviewerLogin mantinha viva a chave morta do HonestNotFound.

Limite: continua sendo busca por texto, sem tipo. Um arquivo que cite a secao
mae e leia outra propriedade de mesmo nome ainda passa.

Saida: uma linha por chave orfa, `arquivo: Secao:Chave`. Vazio = nada orfao.
"""
import json
import re
import subprocess
from collections import defaultdict

SECOES_DE_BIBLIOTECA = {"Logging", "AllowedHosts", "Kestrel", "Serilog", "ConnectionStrings",
                        "HealthChecks", "OpenTelemetry", "ApplicationInsights", "Urls"}
TESTE = re.compile(r"(^|/)tests?/|\.Tests?(\.[A-Za-z]+)*/|Tests?\.cs$")
# Propriedade declarada, no inicio da linha ou logo depois de `{`/`;` (classe de
# uma linha so: `public class X { public int Dead { get; set; } }`).
DECLARACAO = r"(?:^|[{{;])\s*(public|internal|private|protected)\s+[\w<>\[\]?,.\s]+?\s+{nome}\s*\{{"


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

    ocorrencias = defaultdict(list)     # nome -> [(arquivo, linha)]
    nomes_do_arquivo = {}
    for arquivo, linhas in producao.items():
        nomes_do_arquivo[arquivo] = set(re.findall(r"\b[A-Za-z_]\w*\b", "\n".join(linhas)))
        for linha in linhas:
            for nome in set(re.findall(r"\b[A-Za-z_]\w*\b", linha)):
                ocorrencias[nome].append((arquivo, linha))

    def ligada(nome):
        declaracao = re.compile(DECLARACAO.format(nome=re.escape(nome))
                                + r"|\b(class|record)\s+" + re.escape(nome) + r"(Settings|Options|Config)?\b")
        linhas = [l for sufixo in ("", "Settings", "Options", "Config")
                  for _, l in ocorrencias.get(nome + sufixo, [])]
        return any(declaracao.search(l) for l in linhas)

    def lida(caminho):
        nome, mae = caminho[-1], caminho[-2]
        declaracao = re.compile(DECLARACAO.format(nome=re.escape(nome)))
        achados = ocorrencias.get(nome, [])
        declarada_em = sum(1 for _, l in achados if declaracao.search(l))
        leituras = [(a, l) for a, l in achados if not declaracao.search(l)]
        if declarada_em <= 1:
            return bool(leituras)
        return any(mae in nomes_do_arquivo[a] or mae + "Settings" in nomes_do_arquivo[a]
                   for a, _ in leituras)

    def lida_crua(topo):
        """`GetRequiredSection("VertemLogs")` sem Configure/Bind/Get<T>: a secao
        vai crua para alguem (no accounts, para o AddVertemLogs do pacote), e
        as chaves que o nosso codigo nao toca podem ser lidas la."""
        crua = re.compile(r'Get(Required)?Section\(\s*"' + re.escape(topo) + r'"\s*\)')
        return any(crua.search(l) and not re.search(r"Configure<|\.Bind\(|\.Get<", l)
                   for linhas in producao.values() for l in linhas)

    def secao_consumida(pai, folhas):
        """Prova de que a secao e lida pelo nosso codigo: alguma chave irma e
        lida. `VertemLogs` e `VertemAuthentication` tem classe declarada aqui,
        mas quem le e o pacote da Vertem; sem esta prova, toda a secao vinha
        como orfa."""
        # A secao em si tambem prova consumo: `LoginRisk.HonestNotFound.RedisTimeoutMs`
        # le a secao por uma chave que nem esta no appsettings.
        return any(lida(pai + (f,)) for f in folhas) or (len(pai) >= 2 and lida(pai))

    orfas = defaultdict(list)            # chave -> [arquivos]
    for path in arquivos("*appsettings*.json"):
        if TESTE.search(path):
            continue
        try:
            config = ler_json_com_comentario(path)
        except Exception:
            continue
        filhos = defaultdict(list)
        todos = list(caminhos(config))
        for caminho in todos:
            filhos[caminho[:-1]].append(caminho[-1])
        vistas = set()
        for caminho in todos:
            topo = caminho[0]
            if topo in SECOES_DE_BIBLIOTECA or len(caminho) < 2 or not ligada(topo) or lida_crua(topo):
                continue
            if any(caminho[:k] in vistas for k in range(2, len(caminho))):
                continue  # a secao acima ja foi apontada inteira
            pai = caminho[:-1]
            if not lida(caminho) and secao_consumida(pai, filhos[pai]):
                vistas.add(caminho)
                orfas[":".join(caminho)].append(path)

    for chave, onde in orfas.items():
        extra = f" (+{len(onde) - 1} appsettings de ambiente)" if len(onde) > 1 else ""
        print(f"{min(onde, key=len)}: {chave}{extra}")


if __name__ == "__main__":
    main()
