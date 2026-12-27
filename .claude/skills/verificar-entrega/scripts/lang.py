# -*- coding: utf-8 -*-
"""Deteccao de linguagem e extracao de funcoes com o melhor parser disponivel.

Ordem de decisao, sempre a mesma:

  1. Detectar a linguagem (extensao, depois shebang, depois conteudo).
  2. Escolher o motor mais preciso que existir para ela, nesta ordem:
       AST real  >  tokenizador com mascara de literais  >  nada
  3. Registrar QUAL motor rodou, para o relatorio nao mentir sobre precisao.

Por que nao contar chaves direto no fonte: chave dentro de string, de comentario,
de template literal ou de regex conta igual. Uma versao anterior deste script fazia
isso e reportou uma funcao de 4 linhas como tendo 60. O fallback aqui so conta chave
DEPOIS de mascarar todo literal com uma maquina de estados de caractere, que e o
minimo para a contagem significar alguma coisa.
"""
import ast
import json
import os
import re
import subprocess

AQUI = os.path.dirname(os.path.abspath(__file__))
TS_AST = os.path.join(AQUI, "ts_ast.js")

EXTENSOES = {
    ".py": "python", ".pyi": "python",
    ".ts": "typescript", ".tsx": "typescript",
    ".js": "javascript", ".jsx": "javascript", ".mjs": "javascript", ".cjs": "javascript",
    ".php": "php", ".phtml": "php",
    ".go": "go", ".cs": "csharp", ".rs": "rust", ".rb": "ruby", ".java": "java",
}

SHEBANGS = [
    (re.compile(r"^#!.*\bpython[0-9.]*\b"), "python"),
    (re.compile(r"^#!.*\bnode\b"), "javascript"),
    (re.compile(r"^#!.*\bphp\b"), "php"),
]


def detectar_linguagem(path, src):
    """Extensao decide. Sem extensao conhecida, shebang. Sem shebang, conteudo."""
    ext = os.path.splitext(path)[1].lower()
    if ext in EXTENSOES:
        # .phtml e template: so e PHP se tiver tag de abertura.
        if ext == ".phtml" and "<?" not in src:
            return "html"
        return EXTENSOES[ext]

    primeira = src.split("\n", 1)[0] if src else ""
    for rx, ling in SHEBANGS:
        if rx.match(primeira):
            return ling

    if re.search(r"^\s*(def|class)\s+\w+.*:\s*$", src, re.M) and "{" not in src[:400]:
        return "python"
    if re.search(r"\b(function|const|let|=>)\b", src) and ";" in src:
        return "javascript"
    if "<?php" in src:
        return "php"
    return "desconhecida"


# ---------------------------------------------------------------- mascara
def mascarar_literais(src, ling):
    """Devolve o fonte com todo literal trocado por espaco, preservando linhas e
    colunas. Depois disso, contar chave passa a ser uma operacao sobre estrutura,
    nao sobre texto.

    Trata: comentario de linha e de bloco, aspas simples e duplas com escape,
    template literal com `${}` aninhado, literal de regex em JS, e heredoc/nowdoc
    em PHP."""
    out = list(src)
    i, n = 0, len(src)
    linha_js = ling in ("javascript", "typescript")
    com_linha = "#" if ling in ("python", "php", "ruby") else "//"

    def apaga(a, b):
        for k in range(a, min(b, n)):
            if out[k] != "\n":
                out[k] = " "

    # Para decidir se `/` abre regex ou e divisao: olha o ultimo caractere util.
    def ultimo_util(pos):
        k = pos - 1
        while k >= 0 and src[k] in " \t\r\n":
            k -= 1
        return src[k] if k >= 0 else ""

    while i < n:
        c = src[i]

        # comentario de bloco
        if src.startswith("/*", i) and ling != "python":
            fim = src.find("*/", i + 2)
            fim = n if fim == -1 else fim + 2
            apaga(i, fim); i = fim; continue

        # comentario de linha
        if src.startswith(com_linha, i) or (linha_js and src.startswith("//", i)) \
           or (ling == "php" and src.startswith("//", i)):
            fim = src.find("\n", i)
            fim = n if fim == -1 else fim
            apaga(i, fim); i = fim; continue

        # docstring / string tripla do Python
        if ling == "python" and (src.startswith('"""', i) or src.startswith("'''", i)):
            asp = src[i:i + 3]
            fim = src.find(asp, i + 3)
            fim = n if fim == -1 else fim + 3
            apaga(i, fim); i = fim; continue

        # heredoc / nowdoc do PHP
        if ling == "php" and src.startswith("<<<", i):
            m = re.match(r"<<<\s*['\"]?(\w+)['\"]?\r?\n", src[i:])
            if m:
                rotulo = m.group(1)
                fecha = re.search(r"^\s*" + re.escape(rotulo) + r"\b", src[i + m.end():], re.M)
                fim = i + m.end() + (fecha.end() if fecha else n)
                apaga(i, fim); i = min(fim, n); continue

        # template literal com ${} aninhado
        if linha_js and c == "`":
            j, prof = i + 1, 0
            while j < n:
                if src[j] == "\\":
                    j += 2; continue
                if src.startswith("${", j):
                    prof += 1; j += 2; continue
                if src[j] == "}" and prof:
                    prof -= 1; j += 1; continue
                if src[j] == "`" and not prof:
                    j += 1; break
                j += 1
            apaga(i + 1, j - 1); i = j; continue

        # string bruta do C# (""\"..."\""): fecha na mesma quantidade de aspas
        if ling == "csharp" and src.startswith('"' * 3, i):
            aspas = re.match(r'"+', src[i:]).group()
            fim = src.find(aspas, i + len(aspas))
            fim = n if fim == -1 else fim + len(aspas)
            apaga(i, fim); i = fim; continue

        # string verbatim do C# (@"..." e $@"..."): barra nao escapa, aspas dobram
        if ling == "csharp" and c == '"' and i and src[i - 1] == "@":
            fim = re.compile(r'(?:[^"]|"")*').match(src, i + 1).end()
            apaga(i + 1, fim); i = fim + 1; continue

        # string crua do Rust (r"..." e r#"..."#)
        if ling == "rust" and c == "r" and (crua := re.compile(r'r(#*)"').match(src, i)) \
           and not re.match(r"\w", src[i - 1:i]):
            fim = src.find('"' + crua[1], crua.end())
            fim = n if fim == -1 else fim
            apaga(crua.end(), fim); i = fim + 1 + len(crua[1]); continue

        # Rust: `'a` e lifetime e nao abre literal. So e char com fecho curto.
        if ling == "rust" and c == "'" and not re.match(r"'(\\.[^']{0,8}|[^\\'])'", src[i:i + 12]):
            i += 1; continue

        # string crua do Go
        if ling == "go" and c == "`":
            fim = src.find("`", i + 1)
            fim = n if fim == -1 else fim + 1
            apaga(i + 1, fim - 1); i = fim; continue

        # aspas
        if c in "\"'":
            j = i + 1
            while j < n:
                if src[j] == "\\":
                    j += 2; continue
                if src[j] == c or src[j] == "\n":
                    j += 1; break
                j += 1
            apaga(i + 1, j - 1); i = j; continue

        # literal de regex em JS: so apos operador, abertura ou palavra-chave
        if linha_js and c == "/" and ultimo_util(i) in "(,=:[!&|?{};+-*%~^" + "":
            j = i + 1
            dentro_classe = False
            while j < n and src[j] != "\n":
                if src[j] == "\\":
                    j += 2; continue
                if src[j] == "[":
                    dentro_classe = True
                elif src[j] == "]":
                    dentro_classe = False
                elif src[j] == "/" and not dentro_classe:
                    j += 1; break
                j += 1
            apaga(i + 1, j - 1); i = j; continue

        i += 1

    return "".join(out)


# ---------------------------------------------------------------- python (AST)
def funcoes_python(src):
    """AST de verdade: limites exatos, contagem de parametro exata, aninhamento
    por profundidade de no, nao por indentacao."""
    try:
        arvore = ast.parse(src)
    except SyntaxError:
        return None

    # `with` abre recurso, nao decisao. `elif` chega como If dentro do orelse do
    # If de cima: e irmao, nao um nivel a mais.
    blocos = (ast.If, ast.For, ast.AsyncFor, ast.While, ast.Try, ast.Match)

    def eh_elif(pai, filho):  # e o ternario em cadeia, `1 if a else 2 if b else 3`, que se le do mesmo jeito
        return isinstance(pai, (ast.If, ast.IfExp)) and type(pai) is type(filho) and pai.orelse in (filho, [filho])

    def profundidade(no, atual=0):
        maximo = atual
        for filho in ast.iter_child_nodes(no):
            if isinstance(filho, (ast.FunctionDef, ast.AsyncFunctionDef)):
                continue
            passo = atual + 1 if isinstance(filho, blocos) and not eh_elif(no, filho) else atual
            maximo = max(maximo, profundidade(filho, passo))
        return maximo

    desvios = (ast.If, ast.For, ast.AsyncFor, ast.While, ast.ExceptHandler, ast.Match, ast.IfExp)

    def custo(pai, no, nivel):
        if isinstance(no, ast.BoolOp):
            return 1
        if not isinstance(no, desvios):
            return 0
        senao = [] if isinstance(no, ast.IfExp) else getattr(no, "orelse", [])
        return (1 if eh_elif(pai, no) else 1 + nivel) + (1 if senao and not eh_elif(no, senao[0]) else 0)

    def complexidade(no, nivel=0):
        """Complexidade cognitiva: desvio custa 1 mais o nivel em que esta; `elif`, `else` e cada
        sequencia de and/or, 1."""
        total = 0
        for filho in ast.iter_child_nodes(no):
            if isinstance(filho, (ast.FunctionDef, ast.AsyncFunctionDef)):
                continue
            dentro = nivel + 1 if isinstance(filho, desvios) and not eh_elif(no, filho) else nivel
            total += custo(no, filho, nivel) + complexidade(filho, dentro)
        return total

    def contagem_params(no):
        """So os que o chamador passa por posicao: keyword-only ja vem nomeado na
        chamada, e `Depends(...)` quem preenche e o FastAPI."""
        posicionais = [x for x in no.args.posonlyargs + no.args.args if x.arg not in ("self", "cls")]
        injetados = sum(1 for d in no.args.defaults if isinstance(d, ast.Call)
                        and getattr(d.func, "id", "") in ("Depends", "Security"))
        return len(posicionais) - injetados

    out = []
    for no in ast.walk(arvore):
        if not isinstance(no, (ast.FunctionDef, ast.AsyncFunctionDef)):
            continue
        a = no.args
        nomes = [x.arg for x in (a.posonlyargs + a.args + a.kwonlyargs)
                 if x.arg not in ("self", "cls")]
        if a.vararg:
            nomes.append(a.vararg.arg)
        if a.kwarg:
            nomes.append(a.kwarg.arg)
        out.append({
            "nome": no.name,
            "ini": no.lineno - 1,
            "fim": (no.end_lineno or no.lineno),
            "params": contagem_params(no),
            "nomes_params": nomes,
            "nest": profundidade(no),
            "cog": complexidade(no),
        })
    return out


IO_PYTHON = re.compile(r"^(execute|executemany|scalar|scalars|query|fetch\w*|get|post|put|patch"
                       r"|delete|request|send|save|commit|flush)$")


def lacos_io_python(src):
    """[(laco, chamada)] em base 0: `for` com ida a banco ou rede aguardada no corpo."""
    try:
        arvore = ast.parse(src)
    except SyntaxError:
        return []

    def io_aguardado(no):
        if isinstance(no, (ast.FunctionDef, ast.AsyncFunctionDef, ast.Lambda)):
            return None
        if isinstance(no, ast.Await) and isinstance(no.value, ast.Call):
            alvo = no.value.func
            if IO_PYTHON.match(getattr(alvo, "attr", None) or getattr(alvo, "id", "")):
                return no.lineno - 1
        return primeira_chamada(ast.iter_child_nodes(no))

    def primeira_chamada(nos):
        return next((linha for linha in map(io_aguardado, nos) if linha is not None), None)

    lacos = [(no.lineno - 1, primeira_chamada(no.body)) for no in ast.walk(arvore)
             if isinstance(no, (ast.For, ast.AsyncFor))]
    return [(laco, chamada) for laco, chamada in lacos if chamada is not None]


# ---------------------------------------------------------------- ts/js (AST)
def raizes_do_typescript(paths):
    """Onde procurar o compilador, em ordem: node_modules subindo a partir dos
    arquivos, depois o npm global. So a sintaxe e lida, entao a versao nao precisa
    ser a do projeto. Sem o global, worktree e repo sem `npm install` caiam no
    fallback em silencio."""
    vistas = []
    for path in paths:
        d = os.path.dirname(os.path.abspath(path))
        while d not in vistas:
            vistas.append(d)
            d = os.path.dirname(d)
    globais = [os.path.join(os.environ.get("APPDATA", ""), "npm"),
               os.path.join(os.path.expanduser("~"), ".npm-global", "lib"),
               "/usr/local/lib", "/usr/lib"]
    return [d for d in vistas + globais
            if os.path.isfile(os.path.join(d, "node_modules", "typescript", "lib", "typescript.js"))]


def analisar_ts(itens):
    """itens = [(chave, path, fonte)]. Devolve {chave: resultado}, vazio sem compilador."""
    raizes = raizes_do_typescript([path for _, path, _ in itens])
    if not itens or not raizes:
        return {}
    lote = [{"chave": chave, "nome": path, "fonte": src} for chave, path, src in itens]
    try:
        p = subprocess.run(["node", TS_AST, *raizes[:3]], input=json.dumps(lote).encode("utf-8"),
                           capture_output=True, timeout=60)
    except (OSError, subprocess.TimeoutExpired):
        return {}
    return json.loads(p.stdout.decode("utf-8")) if p.returncode == 0 else {}


# ---------------------------------------------------------------- fallback por chaves
JS_FUNCAO = re.compile(r"\bfunction\s*\*?\s*(\w+)\s*\(")
JS_ARROW = re.compile(r"\b(?:const|let|var)\s+(\w+)\s*(?::[^=\n]+)?=\s*(?:async\s*)?\(")
ASSINATURAS = {
    "javascript": (JS_FUNCAO, JS_ARROW),
    "typescript": (JS_FUNCAO, JS_ARROW),
    "php": (re.compile(r"\bfunction\s+&?(\w+)\s*\("),),
    "go": (re.compile(r"^func\s+(?:\([^)\n]*\)\s*)?(\w+)(?:\[[^\]\n]*\])?\s*\(", re.M),),
    "csharp": (re.compile(r"^[ \t]+(?:(?:public|private|protected|internal|static|async|override"
                          r"|virtual|sealed|partial|new)\s+)+(?:[\w<>\[\],.?]+\s+)+?(\w+)"
                          r"(?:<[^>\n]+>)?\s*\(", re.M),),
    "rust": (re.compile(r"\bfn\s+(\w+)\s*(?:<(?:[^<>()]|<(?:[^<>()]|<[^<>()]*>)*>)*>)?\s*\("),),
}
# O que pode vir entre o `)` da assinatura e o `{` do corpo.
ATE_O_CORPO = {
    "go": re.compile(r"[^\n]*?\{[ \t]*(?=\n)"),
    "rust": re.compile(r"[^;{}]*\{"),  # o retorno pode ter `=`: impl Iterator<Item = u8>
    "arrow": re.compile(r"\s*(?::[^=;{}]+)?=>\s*\{"),
    "resto": re.compile(r"[^;{}=]*\{"),
}
CONTROLE_SEM_PARENTESE = re.compile(r"\b(else|do|try|finally)$")
CONTROLE_COM_PARENTESE = re.compile(r"\b(if|elseif|for|foreach|while|switch|catch|lock|using)$")
# Go e Rust nao poem parentese na condicao: quem diz se o bloco e de controle e a linha.
CONTROLE_PELA_LINHA = {
    "go": re.compile(r"^\s*(?:\}\s*else\s*)?(if|for|switch|select|else)\b|^\s*\}\s*else\s*$"),
    "rust": re.compile(r"^\s*(?:\}\s*else\s*|'\w+:\s*|let\b[^={]*=\s*)?(if|for|while|loop|match|else)\b|^\s*\}\s*else\s*$"),
}

def fecha_par(src, abre):
    """Indice logo depois do par de src[abre], ou None se nao fechar."""
    par = {"(": ")", "{": "}"}[src[abre]]
    saldo = 0
    for m in re.compile(r"[" + re.escape(src[abre] + par) + r"]").finditer(src, abre):
        saldo += 1 if m.group(0) == src[abre] else -1
        if saldo == 0:
            return m.end()
    return None


def abre_bloco_de_controle(corpo, chave, ling):
    """O `{` em corpo[chave] abre if/for/while/try, e nao objeto, closure ou match?"""
    if ling in CONTROLE_PELA_LINHA:
        return bool(CONTROLE_PELA_LINHA[ling].match(corpo[corpo.rfind("\n", 0, chave) + 1:chave]))
    antes = corpo[:chave].rstrip()
    if not antes.endswith(")"):
        return bool(CONTROLE_SEM_PARENTESE.search(antes[-10:]))
    saldo = 0
    for i in range(len(antes) - 1, -1, -1):
        saldo += (antes[i] == ")") - (antes[i] == "(")
        if saldo == 0:
            return bool(CONTROLE_COM_PARENTESE.search(antes[max(0, i - 20):i].rstrip()))
    return False


# Fora do `rust`, `match` e nome de variavel. O `if` de Rust seguido de `=>` e guarda de braco do match.
DESVIO = {
    "go": r"if|for|switch|select",
    "rust": r"if\b(?![^{;\n]*=>)|for|while|loop|match",
    "resto": r"if|for|foreach|while|switch|catch",
}
SINAIS = {ling: re.compile(r"(?<![\w$.>])(?P<senao>else\s+if|elseif|else)\b|(?<![\w$.>])(?P<desvio>" + palavras + r")\b|&&|\|\||[{};]")
          for ling, palavras in DESVIO.items()}


def forma_por_chaves(corpo, ling):
    """(aninhamento, complexidade cognitiva) por blocos de controle, nao por indentacao: SQL quebrado
    em linhas, objeto literal e JSX indentam sem decidir nada. O ternario fica fora da conta, porque no
    texto ele se confunde com o `?` de tipo."""
    pilha, maximo, custo, operador = [], 0, 0, ""
    for m in SINAIS.get(ling, SINAIS["resto"]).finditer(corpo):
        sinal = m.group(0)
        if sinal in ("&&", "||"):
            custo += sinal != operador  # `a && b && c` custa 1
            operador = sinal
            continue
        operador = ""
        if sinal == "{":
            pilha.append(abre_bloco_de_controle(corpo, m.start(), ling))
            maximo = max(maximo, sum(pilha))
        elif sinal == "}":
            pilha = pilha[:-1]
        elif m["senao"]:
            custo += 1
        elif m["desvio"]:
            custo += 1 + sum(pilha)
    return maximo, custo


def nomes_dos_params(assinatura, ling):
    partes, saldo, atual = [], 0, ""
    for c in assinatura:
        saldo += (c in "([{<") - (c in ")]}>")
        if c == "," and saldo == 0:
            partes.append(atual)
            atual = ""
        else:
            atual += c
    partes = [p.split("=")[0].strip() for p in [*partes, atual] if p.strip()]
    if ling == "rust":
        partes = [p for p in partes if not re.search(r"^[&\w'\s]*\bself\b", p)]
    if ling == "php":
        achados = [re.search(r"\$(\w+)", p) for p in partes]
    elif ling == "csharp":
        achados = [re.search(r"(\w+)$", p) for p in partes]
    else:
        achados = [re.match(r"(?:\.\.\.|mut\s+)?(\w+)", p) for p in partes]
    return partes, [m.group(1) for m in achados if m]


def funcoes_por_chaves(src_mascarado, ling):
    """So sobre fonte ja mascarado. Nao ve metodo de classe de TS nem callback
    anonimo, mas o que ele ve tem inicio, fim e aninhamento de verdade."""
    out = []
    for rx in ASSINATURAS.get(ling, ()):
        corpo_rx = ATE_O_CORPO[ling if ling in ATE_O_CORPO else "arrow" if rx is JS_ARROW else "resto"]
        for m in rx.finditer(src_mascarado):
            fim_params = fecha_par(src_mascarado, m.end() - 1)
            corpo = corpo_rx.match(src_mascarado, fim_params) if fim_params else None
            if not corpo:
                continue  # arrow de uma expressao, metodo abstrato ou assinatura de interface
            inicio_corpo = src_mascarado.rindex("{", 0, corpo.end())
            fim = fecha_par(src_mascarado, inicio_corpo)
            if not fim:
                continue
            partes, nomes = nomes_dos_params(src_mascarado[m.end():fim_params - 1], ling)
            nest, cog = forma_por_chaves(src_mascarado[inicio_corpo + 1:fim - 1], ling)
            out.append({"nome": m.group(1), "ini": src_mascarado.count("\n", 0, m.start(1)),
                        "fim": src_mascarado.count("\n", 0, fim) + 1, "params": len(partes),
                        "nomes_params": nomes, "nest": nest, "cog": cog})
    return sorted(out, key=lambda f: f["ini"])


# ---------------------------------------------------------------- dispatcher
def analisar_lote(itens):
    """itens = [(chave, path, fonte)]. Devolve {chave: {ling, motor, funcoes, lacos_io,
    mascarado}}. Em lote porque o custo e subir o node, nao ler o arquivo."""
    detectados = [(chave, path, src, detectar_linguagem(path, src)) for chave, path, src in itens]
    por_ts = analisar_ts([(c, p, s) for c, p, s, ling in detectados
                          if ling in ("typescript", "javascript")])
    saida = {}
    for chave, _, src, ling in detectados:
        mascarado = mascarar_literais(src, ling)
        funcoes = funcoes_python(src) if ling == "python" else None
        if funcoes is not None:
            motor, lacos = "python-ast", lacos_io_python(src)
        elif chave in por_ts:
            motor, funcoes, lacos = "typescript-ast", por_ts[chave]["funcoes"], por_ts[chave]["lacos_io"]
        else:
            motor, funcoes, lacos = "chaves", funcoes_por_chaves(mascarado, ling), []
        saida[chave] = {"ling": ling, "motor": motor, "funcoes": funcoes,
                        "lacos_io": lacos, "mascarado": mascarado}
    return saida
