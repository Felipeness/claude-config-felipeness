#!/usr/bin/env python3
"""Quebra de proposito uma linha alterada por vez e ve se algum teste cai.

Uso no repositorio (copia sozinho para uma pasta temporaria, nunca mexe no original):
  quebra.py --repo . --base origin/master --teste "npx vitest run src/x"

Uso em copia ja pronta:
  quebra.py --dir copia --diff mudanca.patch --teste "go test -count=1 ./..."

Sai com 0 se nada passou despercebido, 1 se sobrou quebra viva, 2 se nao deu para medir.
"""
import argparse
import json
import os
import queue
import re
import shutil
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor

CODIGO = re.compile(r"\.(ts|tsx|js|jsx|mjs|cjs|py|go|cs)$")
TESTE = re.compile(
    r"(\.(test|spec)\.[cm]?[jt]sx?$|_test\.go$|_test\.py$|(^|/)test_[^/]*\.py$|Tests?\.cs$"
    r"|(^|/)(tests?|testes|__tests__|__mocks__|testdata|fixtures|docs)/|\.d\.ts$)"
)
PULA_LINHA = re.compile(
    r"^\s*($|import\b|from\s+\S+\s+import\b|package\b|using\b|export\s+(type|interface)\b|"
    r"(export\s+)?(interface|type)\s+\w+|@|//|#|\*|/\*|[\]\[{}()<>;,]+\s*$)"
)
# quebras que quase nunca sao falha de teste: limpeza, log, semente e tamanho em assinatura
CHAMADA_MUDA = re.compile(r"removeEventListener|clearTimeout|clearInterval|\b(console|log|logger|slog|logging)\.")
NUMERO_MUDO = re.compile(r"^\s*(export\s+)?(async\s+)?(def|func|function)\b|\bParse(Float|Int|Uint)\(|\bseed\b")
NAO_COMPILOU = ("[build failed]", "[setup failed]", "Transform failed", "PARSE_ERROR",
                "Parse failure", "error CS", "Build FAILED")
TROCA_COMPARA = {"===": "!==", "!==": "===", "==": "!=", "!=": "==", "<=": ">", ">=": "<",
                 " < ": " >= ", " > ": " <= "}


def mascara(texto, python):
    """Mesmo tamanho do texto, com o miolo de string e comentario apagado."""
    saida = list(texto)
    i, n, aberto = 0, len(texto), ""
    while i < n:
        c = texto[i]
        if aberto:
            if texto.startswith(aberto, i):
                i += len(aberto)
                aberto = ""
            elif c == "\n" and aberto in ("'", '"'):
                aberto = ""
                i += 1
            else:
                passo = 2 if c == "\\" else 1
                for k in range(i, min(n, i + passo)):
                    if texto[k] != "\n":
                        saida[k] = "_"
                i += passo
            continue
        if (python and c == "#") or (not python and texto.startswith("//", i)):
            while i < n and texto[i] != "\n":
                saida[i] = "_"
                i += 1
        elif not python and texto.startswith("/*", i):
            fim = texto.find("*/", i + 2)
            fim = n if fim < 0 else fim + 2
            for k in range(i, fim):
                if texto[k] != "\n":
                    saida[k] = "_"
            i = fim
        elif python and (texto.startswith('"""', i) or texto.startswith("'''", i)):
            aberto = texto[i:i + 3]
            i += 3
        elif c in "'\"`":
            aberto = c
            i += 1
        else:
            i += 1
    return "".join(saida)


def equilibrado(m):
    return all(m.count(a) == m.count(f) for a, f in ("()", "[]", "{}"))


def fecha_parentese(m, abre):
    nivel = 0
    for i in range(abre, len(m)):
        nivel += {"(": 1, ")": -1}.get(m[i], 0)
        if nivel == 0:
            return i
    return -1


def quebras_da_linha(linha, m, ext):
    """Lista de (operador, linha quebrada), do mais informativo para o menos."""
    py, go = ext == ".py", ext == ".go"
    recuo = linha[:len(linha) - len(linha.lstrip())]
    achadas = []

    def troca(ini, fim, novo, operador):
        achadas.append((operador, linha[:ini] + novo + linha[fim:]))

    for r in re.finditer(r"===|!==|==|!=|(?<![<>=])<=(?!=)|(?<![<>=])>=(?!=)| < | > ", m):
        troca(r.start(), r.end(), TROCA_COMPARA[r.group()], "inverte comparacao")

    if py:
        r = re.match(r"^(\s*(?:el)?if\s+|\s*while\s+)(.+):\s*$", m)
        if r:
            troca(r.start(2), r.end(2), "not (" + linha[r.start(2):r.end(2)] + ")", "nega condicao")
    elif go:
        r = re.match(r"^(\s*(?:\}\s*else\s+)?if\s+(?:[^;{]*;\s*)?)(.+?)\s*\{\s*$", m)
        if r:
            troca(r.start(2), r.end(2), "!(" + linha[r.start(2):r.end(2)] + ")", "nega condicao")
    else:
        r = re.search(r"\b(if|while)\s*\(", m)
        if r:
            abre = r.end() - 1
            fecha = fecha_parentese(m, abre)
            if fecha > 0:
                troca(abre + 1, fecha, "!(" + linha[abre + 1:fecha] + ")", "nega condicao")

    for r in re.finditer(r"&&|\|\||\band\b|\bor\b" if py else r"&&|\|\|", m):
        novo = {"&&": "||", "||": "&&", "and": "or", "or": "and"}[r.group()]
        troca(r.start(), r.end(), novo, "troca e/ou")

    for r in re.finditer(r"\bnot\s+" if py else r"(?<![=!<>\w)\]])!(?=[\w(])", m):
        troca(r.start(), r.end(), "", "tira negacao")

    for r in re.finditer(r"\b(True|False|true|false)\b", m):
        novo = {"True": "False", "False": "True", "true": "false", "false": "true"}[r.group()]
        troca(r.start(), r.end(), novo, "troca booleano")

    r = re.match(r"^(\s*(?:.*[{)]\s+)?return\s+)([^;}]+?)(\s*;?\s*\}?\s*)$", m)
    if r and equilibrado(r.group(2)):
        valor = linha[r.start(2):r.end(2)]
        if go:
            if re.search(r"(^|,\s*)err$|fmt\.Errorf\(.*\)$|errors\.New\(.*\)$", valor):
                novo = re.sub(r"(err|fmt\.Errorf\(.*\)|errors\.New\(.*\))$", "nil", valor)
                troca(r.start(2), r.end(2), novo, "troca retorno")
        elif valor not in ("None", "null", "undefined", "true", "false", "True", "False"):
            troca(r.start(2), r.end(2), "None" if py else "undefined", "troca retorno")

    chamada = r"^\s*(await\s+|void\s+|defer\s+|go\s+)?[A-Za-z_$][\w$]*(\??\.[\w$]+)*\(.*\)\s*;?\s*$"
    if re.match(chamada, m) and equilibrado(m) and not CHAMADA_MUDA.search(m):
        achadas.append(("apaga chamada", recuo + ("pass" if py else "")))

    for r in re.finditer(r"(?<=[\w)\]] )[-+*/](?= [\w($])", m):
        troca(r.start(), r.end(), {"+": "-", "-": "+", "*": "/", "/": "*"}[r.group()], "troca conta")

    atribuicao = r"^\s*([\w$]+(\??\.[\w$]+)+\s*[-+*/]?=(?!=)|[\w$]+\s*[-+*/]=)\s*\S.*$"
    if re.match(atribuicao, m) and equilibrado(m):
        achadas.append(("apaga atribuicao", recuo + ("pass" if py else "")))
    if re.match(r"""^\s*("_*"|'_*')\s*:\s*[^{(\[]+,\s*$""", m):
        achadas.append(("apaga entrada de mapa", ""))

    if not py and not go:
        if re.match(r"^\s*[\w$]+(\s*:\s*[^{(\[;]+)?,\s*$", m):
            achadas.append(("apaga propriedade", ""))
        if re.match(r"^\s*[A-Za-z][\w-]*=\{[^{}]*\}\s*$", m):
            achadas.append(("apaga atributo", ""))

    for r in re.finditer(r"(?<![\w.$])\d+(?![\w.])", m if not NUMERO_MUDO.search(m) else ""):
        troca(r.start(), r.end(), str(int(r.group()) + 1), "numero +1")

    return [(op, nova) for op, nova in achadas if nova != linha]


def linhas_do_diff(patch):
    arquivo, alteradas = None, {}
    for linha in patch.splitlines():
        if linha.startswith("+++ "):
            nome = linha[4:].strip()
            nome = nome[2:] if nome.startswith("b/") else nome
            arquivo = nome if CODIGO.search(nome) and not TESTE.search(nome) else None
        elif arquivo and linha.startswith("@@"):
            r = re.search(r"\+(\d+)(?:,(\d+))?", linha)
            ini, qtd = int(r.group(1)), int(r.group(2) or 1)
            alteradas.setdefault(arquivo, []).extend(range(ini, ini + qtd))
    return alteradas


def monta_quebras(pasta, alteradas, por_linha, maximo):
    todas = []
    for arquivo, numeros in alteradas.items():
        caminho = os.path.join(pasta, arquivo)
        if not os.path.isfile(caminho):
            continue
        ext = os.path.splitext(arquivo)[1]
        with open(caminho, encoding="utf-8", newline="") as f:
            texto = f.read()
        linhas = texto.split("\n")
        mascaras = mascara(texto, ext == ".py").split("\n")
        for n in numeros:
            if n > len(linhas):
                continue
            linha, m = linhas[n - 1].rstrip("\r"), mascaras[n - 1].rstrip("\r")
            if PULA_LINHA.match(linha) or not m.strip("_ \t\"'`"):
                continue
            for ordem, (operador, nova) in enumerate(quebras_da_linha(linha, m, ext)[:por_linha]):
                todas.append({"arquivo": arquivo, "linha": n, "ordem": ordem, "operador": operador,
                              "antes": linha.strip(), "depois": nova.strip(), "nova": nova})
    if maximo and len(todas) > maximo:
        # primeiro uma quebra por linha, espalhadas pelo diff inteiro
        todas.sort(key=lambda q: q["ordem"])
        primeiras = [q for q in todas if q["ordem"] == 0]
        if len(primeiras) >= maximo:
            todas = [primeiras[i * len(primeiras) // maximo] for i in range(maximo)]
        else:
            todas = todas[:maximo]
    return todas


def roda(cmd, pasta, tempo):
    env = dict(os.environ, PYTHONDONTWRITEBYTECODE="1", CI="1")
    fontes = os.path.join(pasta, "src")
    if os.path.isdir(fontes):
        # ganha do .pth de instalacao editavel, que aponta para o repositorio original
        env["PYTHONPATH"] = fontes + os.pathsep + env.get("PYTHONPATH", "")
    bash = shutil.which("bash", path=r"C:\Program Files\Git\bin") or shutil.which("bash") or "bash"
    ini = time.time()
    p = subprocess.Popen([bash, "-c", cmd], cwd=pasta, env=env, stdout=subprocess.PIPE,
                         stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace")
    try:
        saida, _ = p.communicate(timeout=tempo)
        return p.returncode, saida, time.time() - ini
    except subprocess.TimeoutExpired:
        if os.name == "nt":
            subprocess.run(["taskkill", "/F", "/T", "/PID", str(p.pid)], capture_output=True)
        p.kill()
        p.communicate()
        return None, "", time.time() - ini


def julga(q, pasta, cmd, confirma, tempo):
    caminho = os.path.join(pasta, q["arquivo"])
    with open(caminho, "rb") as f:
        original = f.read()
    linhas = original.decode("utf-8").split("\n")
    cr = "\r" if linhas[q["linha"] - 1].endswith("\r") else ""
    linhas[q["linha"] - 1] = q["nova"] + cr
    quebrado = "\n".join(linhas)
    if q["arquivo"].endswith(".py"):
        try:
            compile(quebrado, caminho, "exec")
        except SyntaxError:
            return "invalida", 0.0
    try:
        with open(caminho, "wb") as f:
            f.write(quebrado.encode("utf-8"))
        codigo, saida, gasto = roda(cmd, pasta, tempo)
        if codigo == 0 and confirma:
            codigo, saida, extra = roda(confirma, pasta, tempo * 4)
            gasto += extra
    finally:
        with open(caminho, "wb") as f:
            f.write(original)
    if codigo is None:
        return "travou", gasto
    if codigo == 0:
        return "viva", gasto
    return ("invalida" if any(s in saida for s in NAO_COMPILOU) else "morta"), gasto


def git(repo, *args):
    return subprocess.run(["git", "-C", repo, *args], capture_output=True, check=True,
                          env=dict(os.environ, GIT_OPTIONAL_LOCKS="0"),
                          encoding="utf-8", errors="replace").stdout


def copia_do_repo(repo, base, destino):
    """Copia a arvore de trabalho e liga node_modules por pacote. Devolve o diff contra a base."""
    repo = os.path.abspath(repo)
    for nome in git(repo, "ls-files", "-co", "--exclude-standard", "-z").split("\0"):
        origem = os.path.join(repo, nome)
        if nome and os.path.isfile(origem):
            alvo = os.path.join(destino, nome)
            os.makedirs(os.path.dirname(alvo), exist_ok=True)
            shutil.copyfile(origem, alvo)
    modulos = os.path.join(repo, "node_modules")
    if os.path.isdir(modulos):
        os.makedirs(os.path.join(destino, "node_modules"), exist_ok=True)
        for e in os.scandir(modulos):
            if e.name not in (".vite", ".vite-temp", ".cache", ".tmp"):
                liga(os.path.realpath(e.path), os.path.join(destino, "node_modules", e.name))
    patch = git(repo, "diff", "-U0", git(repo, "merge-base", base, "HEAD").strip())
    for nome in git(repo, "ls-files", "-o", "--exclude-standard", "-z").split("\0"):
        if nome and CODIGO.search(nome):
            with open(os.path.join(repo, nome), encoding="utf-8", errors="replace") as f:
                patch += "\n+++ b/%s\n@@ -0,0 +1,%d @@\n" % (nome, len(f.read().splitlines()))
    return patch


def liga(origem, alvo):
    if os.path.isfile(origem):
        shutil.copyfile(origem, alvo)
    elif os.name == "nt":
        import _winapi
        _winapi.CreateJunction(origem, alvo)
    else:
        os.symlink(origem, alvo)


def clona(pasta, destino):
    """Copia para rodar em paralelo, sem seguir as juncoes de node_modules."""
    shutil.copytree(pasta, destino, ignore=shutil.ignore_patterns("node_modules", "__pycache__"))
    modulos = os.path.join(pasta, "node_modules")
    if os.path.isdir(modulos):
        os.makedirs(os.path.join(destino, "node_modules"))
        for e in os.scandir(modulos):
            if e.name not in (".vite", ".vite-temp", ".cache"):
                liga(os.path.realpath(e.path), os.path.join(destino, "node_modules", e.name))


def desliga(pasta):
    """Remove so o link antes de apagar a copia: apagar atraves dele apagaria o original."""
    modulos = os.path.join(pasta, "node_modules")
    if os.path.isdir(modulos):
        for e in os.scandir(modulos):
            if os.path.islink(e.path) or os.path.isjunction(e.path):
                os.rmdir(e.path) if os.name == "nt" else os.unlink(e.path)


def mede(a, pasta, patch, temporaria):
    # duas vezes: teste que oscila contaria como quebra pega
    for _ in range(2):
        codigo, saida, base_s = roda(a.teste, pasta, a.tempo_base)
        if codigo != 0:
            break
    if codigo != 0:
        print("teste ja falha sem quebra nenhuma, nada a medir:\n" + saida[-3000:], file=sys.stderr)
        return 2
    quebras = monta_quebras(pasta, linhas_do_diff(patch), a.por_linha, a.max)
    if not quebras:
        print("nenhuma linha alterada que de para quebrar")
        return 0
    coberto = {}
    if a.coberto:
        with open(a.coberto, encoding="utf-8") as f:
            coberto = {k: set(v) for k, v in json.load(f).items()}
    tempo = base_s * 3 + 15

    pastas = queue.Queue()
    pastas.put(pasta)
    for i in range(1, a.paralelo):
        outra = os.path.join(temporaria, "par%d" % i)
        clona(pasta, outra)
        pastas.put(outra)

    def um(q):
        livre = pastas.get()
        try:
            q["resultado"], q["segundos"] = julga(q, livre, a.teste, a.confirma, tempo)
        finally:
            pastas.put(livre)
        if a.coberto:
            q["coberta"] = q["linha"] in coberto.get(q["arquivo"], set())
        print("  %-8s %s:%d [%s] %.1fs" % (q["resultado"], q["arquivo"], q["linha"],
                                          q["operador"], q["segundos"]), flush=True)

    ini = time.time()
    with ThreadPoolExecutor(a.paralelo) as ex:
        list(ex.map(um, quebras))
    total = time.time() - ini

    conta = {r: sum(q["resultado"] == r for q in quebras)
             for r in ("morta", "travou", "viva", "invalida")}
    vivas = [q for q in quebras if q["resultado"] == "viva"]
    validas = len(quebras) - conta["invalida"]
    print("\nteste limpo: %.1fs | quebras: %d validas, %d nao compilaram | %.0fs no total"
          % (base_s, validas, conta["invalida"], total))
    print("PASSARAM DESPERCEBIDAS: %d de %d" % (len(vivas), validas))
    for q in vivas:
        marca = "" if "coberta" not in q else (" (linha coberta)" if q["coberta"] else " (linha nunca executada)")
        print("  %s:%d [%s]%s\n      - %s\n      + %s" % (q["arquivo"], q["linha"], q["operador"],
                                                          marca, q["antes"], q["depois"] or "<linha apagada>"))
    if a.json:
        for q in quebras:
            q.pop("nova")
        with open(a.json, "w", encoding="utf-8") as f:
            json.dump({"base_s": base_s, "total_s": total, "conta": conta, "quebras": quebras}, f,
                      ensure_ascii=False, indent=1)
    return 1 if vivas else 0


def main():
    for fluxo in (sys.stdout, sys.stderr):
        fluxo.reconfigure(encoding="utf-8", errors="replace")
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--repo", help="repositorio git; e copiado para uma pasta temporaria")
    p.add_argument("--base", default="origin/master")
    p.add_argument("--dir", help="copia ja pronta, sem .git")
    p.add_argument("--diff", help="patch -U0 da mudanca, usado com --dir")
    p.add_argument("--teste", required=True)
    p.add_argument("--confirma", help="suite maior, so para quebra que sobreviveu ao --teste")
    p.add_argument("--coberto", help="json {arquivo: [linhas executadas]} para marcar as vivas")
    p.add_argument("--por-linha", type=int, default=1)
    p.add_argument("--max", type=int, default=25, help="0 = sem teto")
    p.add_argument("--paralelo", type=int, default=1)
    p.add_argument("--tempo-base", type=int, default=600)
    p.add_argument("--json")
    a = p.parse_args()
    if bool(a.repo) == bool(a.dir):
        p.error("passe --repo ou --dir")
    if a.dir and (os.path.exists(os.path.join(a.dir, ".git")) or not a.diff):
        p.error("--dir pede --diff e uma copia sem .git")

    temporaria = tempfile.mkdtemp(prefix="quebra-")
    try:
        if a.repo:
            pasta = os.path.join(temporaria, "base")
            patch = copia_do_repo(a.repo, a.base, pasta)
        else:
            pasta = os.path.abspath(a.dir)
            with open(a.diff, encoding="utf-8", errors="replace") as f:
                patch = f.read()
        return mede(a, pasta, patch, temporaria)
    finally:
        for nome in os.listdir(temporaria):
            desliga(os.path.join(temporaria, nome))
        shutil.rmtree(temporaria, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
