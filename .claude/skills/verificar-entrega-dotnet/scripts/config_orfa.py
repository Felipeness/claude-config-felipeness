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

Parameter Store (opcional): com VE_PARAMETER_STORE=<perfil AWS>, lista os NOMES
das chaves do servico (`describe-parameters`, que nao devolve valor) e aplica a
mesma regra. Foi la que GlobalPerMinuteSunday continuou valendo em producao
depois que o codigo saiu. Sem sessao AWS ou passando de 10 s, avisa e segue.

Saida: uma linha por chave orfa, `arquivo: Secao:Chave`. Linha com `!` na frente
e aviso (Parameter Store indisponivel). Vazio = nada orfao.
"""
import os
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


def projetos_de_entrada():
    """Projeto que roda (Web ou Worker): e o nome dele que aparece no caminho do
    Parameter Store, /familhao/<Projeto>/..."""
    nomes = []
    for csproj in arquivos("*.csproj"):
        if TESTE.search(csproj):
            continue
        texto = open(csproj, encoding="utf-8", errors="replace").read()
        if re.search(r'Sdk="Microsoft\.NET\.Sdk\.(Web|Worker)"', texto):
            nomes.append(os.path.splitext(os.path.basename(csproj))[0])
    return nomes


def chaves_do_parameter_store(perfil):
    """(nome completo, caminho de configuracao) de cada chave do servico.
    /familhao/DV.Familhao.App.Login.Bff/Familhao/LoginRisk/HonestNotFound/X
      -> ("LoginRisk", "HonestNotFound", "X"). Indice de array (/0) sai."""
    achadas = []
    for projeto in projetos_de_entrada():
        prefixo = f"/familhao/{projeto}/"
        r = subprocess.run(
            ["aws", "ssm", "describe-parameters", "--profile", perfil,
             "--parameter-filters", f"Key=Name,Option=BeginsWith,Values={prefixo}",
             "--query", "Parameters[].Name", "--output", "json"],
            capture_output=True, text=True, timeout=10)
        if r.returncode != 0:
            raise RuntimeError(r.stderr.strip().split("\n")[-1][:160])
        for nome in json.loads(r.stdout or "[]"):
            partes = [p for p in nome[len(prefixo):].split("/") if p and not p.isdigit()]
            if partes and partes[0] == "Familhao":
                partes = partes[1:]
            if partes:
                achadas.append((nome, tuple(partes)))
    return achadas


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

    def secao_consumida(pai, filhos):
        """Prova de que a secao e lida pelo nosso codigo. No topo: alguma chave
        filha e lida (`VertemLogs` tem classe declarada aqui, mas quem le e o
        pacote da Vertem). Abaixo do topo: a propria secao e acessada no codigo
        (`LoginRisk.HonestNotFound.RedisTimeoutMs`, chave que nem esta no
        appsettings) ou alguma filha e lida."""
        if len(pai) >= 2 and lida(pai):
            return True
        return any(lida(pai + (f,)) for f in filhos[pai])

    def primeiro_nivel_morto(caminho, filhos):
        """Desce da secao de topo ate a chave e devolve o primeiro nivel que
        ninguem le, desde que o nivel de cima seja comprovadamente nosso e
        consumido. Assim uma secao que morreu inteira (`LoginRisk:HonestNotFound`
        depois da limpeza) sai como uma linha, e nao fica muda por falta de
        irma viva."""
        topo = caminho[0]
        if topo in SECOES_DE_BIBLIOTECA or len(caminho) < 2 or not ligada(topo) or lida_crua(topo):
            return None
        for k in range(2, len(caminho) + 1):
            nivel, pai = caminho[:k], caminho[:k - 1]
            if not secao_consumida(pai, filhos):
                return None
            if not lida(nivel):
                return nivel
        return None

    def julgar(fontes):
        """fontes: [(origem, caminho)]. Devolve {chave orfa: [origens]}."""
        filhos = defaultdict(set)
        for _, caminho in fontes:
            for k in range(1, len(caminho)):
                filhos[caminho[:k]].add(caminho[k])
        achado = defaultdict(list)
        for origem, caminho in fontes:
            morto = primeiro_nivel_morto(caminho, filhos)
            if morto and origem not in achado[":".join(morto)]:
                achado[":".join(morto)].append(origem)
        return achado

    locais = []
    for path in arquivos("*appsettings*.json"):
        if TESTE.search(path):
            continue
        try:
            config = ler_json_com_comentario(path)
        except Exception:
            continue
        locais += [(path, c) for c in caminhos(config)]

    remotas = []
    perfil = os.environ.get("VE_PARAMETER_STORE")
    if perfil:
        try:
            remotas = [(f"Parameter Store {nome}", c) for nome, c in chaves_do_parameter_store(perfil)]
        except Exception as erro:
            print(f"! Parameter Store nao lido ({erro}); a checagem ficou so no repo")

    orfas = julgar(locais + remotas)

    for chave, onde in orfas.items():
        locais = [o for o in onde if not o.startswith("Parameter Store")]
        remotos = [o for o in onde if o.startswith("Parameter Store")]
        if locais:
            extra = f" (+{len(locais) - 1} appsettings de ambiente)" if len(locais) > 1 else ""
            print(f"{min(locais, key=len)}: {chave}{extra}")
        for r in remotos:
            print(f"{r}: {chave}")


if __name__ == "__main__":
    main()
