# -*- coding: utf-8 -*-
"""Fase de desenho do gate verificar-entrega.

check.sh cobre verificacao (runtime, teste desligado, drift, tamanho, sobras).
Este script cobre DESENHO: CQS, estado mutavel, Big-O, tipos, nomeacao, e os
padroes especificos que ja causaram incidente.

Uso: python desenho.py <arquivo> [<arquivo> ...]
Saida: linhas "FALHOU"/"ATENCAO"/"ok". Exit 1 se houver FALHOU.
"""
import re
import sys
import os
import subprocess
from collections import Counter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lang  # noqa: E402  deteccao de linguagem + parser por linguagem
import regras  # noqa: E402  regras de C#, Go e Rust, nas skills verificar-entrega-<nome>

LIMITE_LINHAS = 40       # a meta ao escrever e 20; o gate so para no dobro
CRESCIMENTO_LINHAS = 10  # funcao que ja era grande so volta a aviso se crescer isto
LIMITE_NEST = 2
LIMITE_PARAMS = 3
LIMITE_COMPLEXIDADE = 15  # cognitiva; acima disso ninguem entende a funcao numa leitura
FOLGA_COMPLEXIDADE = 2    # funcao que ja estava no limite pode ganhar uma guarda, nao um ramo novo

FAIL, WARN = [], []


def falhou(msg, ref=""):
    FAIL.append((msg, ref))


def atencao(msg, ref=""):
    WARN.append((msg, ref))


# ---------------------------------------------------------------- helpers
NOMES_CURTOS_OK = {"i", "j", "k", "n", "x", "y", "id", "db", "ok", "fn", "cb",
                   "el", "ev", "kv", "_", "c", "e", "t", "q", "on", "up", "to", "df",
                   "vm", "fs", "os", "io", "pr", "at", "ts", "ws", "tx"}

# `(?![a-z])`: sem a fronteira, `hashToken` casava com `has` e `cancelar` com `can`.
PREFIXOS_QUERY = (r"(?:get|list|find|fetch|is|has|can|should|read|load|search|resolve|count|select)"
                  r"(?-i:(?![a-z]))")
# `push` sai da lista geral: em JS/TS `.push(` é, na esmagadora maioria,
# acumulador LOCAL (`const chunks = []; chunks.push(c)`), que não é comando
# no sentido de CQS. Fica coberto abaixo, exigindo receptor qualificado
# (`this.x.push(`, `store.items.push(`) — aí sim é estado que sobrevive.
ESCRITA = (r"\.(set|delete|save|insert|update|remove|write|add|create|del)\("
           r"|(?:this|\w+)\.\w+\.push\("
           r"|_cache_set|_cache_delete|INSERT |UPDATE |DELETE |\.commit\("
           r"|localStorage\.setItem|sessionStorage\.setItem")


def saida_git(args, entrada=None):
    """Saida do git em bytes, ou None se ele recusou ou nao respondeu."""
    try:
        r = subprocess.run(["git", "-c", "core.quotepath=false", *args], input=entrada,
                           capture_output=True, timeout=60)
    except (OSError, subprocess.TimeoutExpired):
        return None
    return r.stdout if r.returncode == 0 else None


def linhas_da_entrega(base, paths):
    """{path: indices das linhas adicionadas} do merge-base ate a arvore de trabalho.
    None = sem contexto git. So para o uso direto na linha de comando: o check.py ja
    leu o diff e entrega os indices prontos."""
    diff = saida_git(["diff", "-U0", "--no-renames", "--relative", "--no-color", "--no-ext-diff",
                      base, "--", *paths])
    if diff is None:
        return None
    linhas, atual = {}, None
    for linha in diff.decode("utf-8", "replace").split("\n"):
        if linha.startswith("+++ "):
            atual = linhas.setdefault(linha.rstrip("\r\t")[6:], set())
        elif atual is not None and (m := re.match(r"@@ -\S+ \+(\d+)(?:,(\d+))? @@", linha)):
            inicio, tamanho = int(m.group(1)), int(m.group(2) or 1)
            atual.update(range(inicio - 1, inicio - 1 + tamanho))
    return linhas


def normaliza(conteudo):
    return conteudo.decode("utf-8", "replace").replace("\r\n", "\n")


def fontes_na_base(base, paths):
    """{path: fonte} de como cada arquivo era na base, com um `cat-file --batch` so."""
    if not paths:
        return {}
    pedido = "\n".join(f"{base}:./{path}" for path in paths).encode("utf-8")
    saida, fontes, pos = saida_git(["cat-file", "--batch"], pedido) or b"", {}, 0
    for path in paths:
        if pos >= len(saida):
            break
        fim = saida.index(b"\n", pos)
        cabecalho = saida[pos:fim].split()
        pos = fim + 1
        if cabecalho[-1] == b"missing":
            continue  # arquivo novo
        tamanho = int(cabecalho[-1])
        fontes[path] = normaliza(saida[pos:pos + tamanho])
        pos += tamanho + 1
    return fontes


# Extracao de funcao mora em lang.py: deteccao de linguagem primeiro, depois o
# melhor parser que existir (ast do Python, compilador do TypeScript do projeto,
# tokenizador com mascara de literais como ultimo recurso).


# ---------------------------------------------------------------- eixos gerais
def linhas_proprias(func, funcs, ML):
    """Linhas com codigo da funcao, sem o corpo das funcoes internas, que sao medidas a
    parte. Sem isso fabrica, hook do React e `Effect.gen` contam duas vezes."""
    proprias = {i for i in range(func["ini"], func["fim"]) if ML[i].strip()}
    for f in funcs:
        if f is not func and func["ini"] <= f["ini"] and f["fim"] <= func["fim"]:
            proprias -= set(range(f["ini"] + 1, f["fim"] - 1))
    return len(proprias)


def medidas(analise):
    """As funcoes de uma analise, com o tamanho e o texto que permitem comparar duas versoes."""
    ML, funcs = analise["mascarado"].split("\n"), analise["funcoes"]
    codigo = [{i for i in range(f["ini"], f["fim"]) if re.search(r"\w", ML[i])} for f in funcs]
    return [{**f, "linhas": linhas_proprias(f, funcs, ML), "codigo": linhas, "texto": {ML[i].strip() for i in linhas}}
            for f, linhas in zip(funcs, codigo)]


def versao_antiga(f, antigas):
    """A funcao como era antes: a de mesmo nome ou, se ela e anonima, foi renomeada ou saiu de outra, a mais
    parecida entre as que ja tinham metade das linhas dela."""
    homonimas = [a for a in antigas if a["nome"] == f["nome"] != "(anonima)"]
    parentes = homonimas or [a for a in antigas if 2 * len(a["texto"] & f["texto"]) >= len(f["texto"])]
    return max(parentes, key=lambda a: len(a["texto"] & f["texto"]) / len(a["texto"] | f["texto"]), default=None)


def veio_de_outro_arquivo(f, path, L, base):
    """As tres linhas mais longas dela ja viviam juntas noutro arquivo: foi mudanca de lugar."""
    longas = sorted((L[i].strip() for i in f["codigo"]), key=len)[-3:]
    padroes = [parte for linha in longas for parte in ("-e", linha)]
    return saida_git(["grep", "-qF", "--all-match", *padroes, base, "--", ":/*" + os.path.splitext(path)[1]]) is not None


def piora_que_reprova(f, antiga):
    """O que torna a funcao mais dificil de ler do que era. `antiga` None = nasceu neste diff."""
    antes = antiga["cog"] if antiga else 0
    if f["cog"] > max(LIMITE_COMPLEXIDADE, antes + FOLGA_COMPLEXIDADE):
        era = f", era {antes}" if antes else ""
        yield f"funcao com complexidade {f['cog']}{era} (limite {LIMITE_COMPLEXIDADE}: extraia funcao, use guard clause ou mapa)"
    if antiga and f.get("acumula") and not antiga["acumula"]:
        yield ("virou laco com let (volte para find, filter, some ou reduce; se o TypeScript recusou o metodo, "
               "suba o `lib` do tsconfig)")


def eixo_piora(path, L, base, f, antiga):
    """Reprova, a nao ser que o motivo esteja escrito na funcao ou na linha de cima, num comentario `shortcut:`."""
    pioras = list(piora_que_reprova(f, antiga))
    if not pioras or (not antiga and veio_de_outro_arquivo(f, path, L, base)):
        return
    justificada = any("shortcut:" in linha for linha in L[max(0, f["ini"] - 1):f["fim"]])
    for piora in pioras:
        (atencao if justificada else falhou)(piora, f"{path}:{f['ini']+1} {f['nome']}")


def eixo_forma(path, L, base, funcs, indices, antigas):
    """So acusa o que ESTE diff criou ou piorou. Medido em 30 PRs mescladas: dois
    tercos dos avisos eram de funcao que a entrega nem tocou."""
    for f in funcs:
        tocadas = len(f["codigo"] & indices)
        if not tocadas:
            continue
        antiga = versao_antiga(f, antigas)
        # Boa parte dela ja existia e nada na base se parece: sem com quem comparar, nao acusa.
        if not antiga and tocadas < 0.8 * len(f["codigo"]):
            continue
        eixo_piora(path, L, base, f, antiga)
        antes = antiga or {"linhas": 0, "nest": 0, "params": 0}
        ref = f"{path}:{f['ini']+1} {f['nome']}"
        era = f", era {antes['linhas']}" if antes["linhas"] else ""
        teto = LIMITE_LINHAS if antes["linhas"] <= LIMITE_LINHAS else antes["linhas"] + CRESCIMENTO_LINHAS - 1
        if f["linhas"] > teto:
            atencao(f"funcao com {f['linhas']} linhas{era} (o gate avisa acima de {LIMITE_LINHAS})", ref)
        if f["nest"] > max(LIMITE_NEST, antes["nest"]):
            atencao(f"aninhamento {f['nest']} (limite {LIMITE_NEST}, extraia funcao)", ref)
        # Construtor com injecao de dependencia (Angular, Nest) nao tem como virar objeto.
        if f["nome"] != "constructor" and f["params"] > max(LIMITE_PARAMS, antes["params"]):
            atencao(f"{f['params']} parametros (limite {LIMITE_PARAMS}, use objeto)", ref)


# `counts.set(k, v)` em cima de Map/Set criado na propria funcao e acumulador
# LOCAL (mesma logica do push): `countIncoming` montando um Map e devolvendo
# e query pura, nao comando. So .set/.delete/.add contam, e so quando o
# receptor e um nome declarado com `new Map/Set` no corpo da funcao.
COLECAO_LOCAL = re.compile(
    r"\b(?:const|let|var)\s+(\w+)\s*=\s*new\s+(?:Map|Set|WeakMap|WeakSet)\b")


def escrita_em_colecao_local(corpo, m, locais):
    if not locais or not re.match(r"\.(set|delete|add)\(", m.group(0)):
        return False
    receptor = re.search(r"(\w+)$", corpo[:m.start()])
    return bool(receptor) and receptor.group(1) in locais


# Builders imutaveis do Angular: `.set`/`.delete` de HttpParams, HttpHeaders e
# HttpContext devolvem instancia nova e nao tocam estado nenhum. Vale para a cadeia
# que nasce no `new` (`new HttpParams().set(...).set(...)`) e para a variavel local
# reatribuida com o resultado (`params = params.set(...)`). Caso real: o all_msgs da
# ficha (contact.service.ts, 2026-10-02) reprovado por montar HttpParams numa query.
BUILDER_IMUTAVEL = r"new\s+(?:HttpParams|HttpHeaders|HttpContext)\s*\("
BUILDER_LOCAL = re.compile(
    r"\b(?:const|let|var)\s+(\w+)\s*(?::\s*[\w<>]+\s*)?=\s*" + BUILDER_IMUTAVEL)


def escrita_em_builder_imutavel(corpo, m, builders):
    if not re.match(r"\.(set|delete)\(", m.group(0)):
        return False
    antes = corpo[:m.start()]
    expressao = antes[max(antes.rfind(c) for c in ";{}") + 1:]
    if re.search(BUILDER_IMUTAVEL, expressao):
        return True
    receptor = re.search(r"(\w+)\s*$", antes)
    if receptor:
        return receptor.group(1) in builders
    # Cadeia (`params = params\n .set(...)\n .set(...)`): o receptor e o resultado
    # da chamada anterior, entao quem decide e a raiz da expressao.
    raiz = re.match(r"\s*(?:return\s+)?(?:[\w.]+\s*=\s*)?(\w+)\s*\.", expressao)
    return bool(raiz) and raiz.group(1) in builders


def eixo_cqs(path, L, ML, funcs, indices):
    for f in funcs:
        if not re.match("^" + PREFIXOS_QUERY, f["nome"], re.I):
            continue
        # `getOrCreate` e `findOrCreateProtocol` ja dizem no nome que escrevem.
        if re.search(r"Or[A-Z]|_or_", f["nome"]):
            continue
        # FALHOU so pra funcao que o diff tocou. Query legada com escrita em
        # arquivo de delecao pura nao e a entrega (remocao de 9
        # linhas reprovada por um getEndpoint* de 95 linhas intocado).
        tocada = any(
            i in indices and re.search(r"\w", L[i])
            for i in range(f["ini"], min(f["fim"], len(L)))
        )
        if not tocada:
            continue
        corpo = "\n".join(ML[f["ini"]:f["fim"]])
        locais = set(COLECAO_LOCAL.findall(corpo))
        builders = set(BUILDER_LOCAL.findall(corpo))
        achou = [m for m in re.finditer(ESCRITA, corpo)
                 if not escrita_em_colecao_local(corpo, m, locais)
                 and not escrita_em_builder_imutavel(corpo, m, builders)]
        if achou:
            falhou(f"CQS: nome de query executando escrita ({len(achou)}x)",
                   f"{path}:{f['ini']+1} {f['nome']}")


def eixo_io_em_laco(path, lacos_io, indices):
    for laco, chamada in lacos_io:
        if laco in indices or chamada in indices:
            atencao("banco ou rede aguardado dentro de laco (N+1, busque em lote)",
                    f"{path}:{chamada+1}")


# Propriedades de window cuja escrita e API nativa legitima. Handlers de evento
# (onerror, onmessage, onbeforeunload...) entram pelo padrao on<evento>, porque
# enumerar todos seria correr atras do DOM. Qualquer outro nome e estado custom
# pendurado no global.
ESCRITAS_NATIVAS_WINDOW = {"location", "name", "status", "opener"}


def escrita_em_window(mascarada, crua):
    """Nome da propriedade custom atribuida em `window` na linha, ou None.
    Pura: linha entra, veredito sai. Decide sobre a linha MASCARADA (atribuicao
    dentro de string ou comentario nao acusa) e le o nome na crua, porque a
    mascara apaga o conteudo de `window['nome']` preservando colunas.
    So o primeiro nivel acusa: `window.location.href =` e escrita nativa, e o
    `window.x` de um `window.x.y =` ja foi acusado onde nasceu."""
    m = re.search(r"(?<![\w$.])window\s*(?:\.\s*(\w+)|\[\s*['\"][^'\"\]]*['\"]\s*\])\s*"
                  r"(?:[+\-*/%]?=|\|\|=|&&=|\?\?=)(?!=)", mascarada)
    if not m:
        return None
    nome = m.group(1)
    if nome is None:
        lit = re.search(r"\[\s*['\"]([^'\"]+)['\"]", crua[m.start():])
        nome = lit.group(1) if lit else "?"
    if nome in ESCRITAS_NATIVAS_WINDOW or re.fullmatch(r"on[a-z]+", nome):
        return None
    return nome


def eixo_estado(path, L, ML, ext, indices):
    src = "\n".join(ML)
    if ext == "py":
        for m in re.finditer(r"^\s*global\s+([\w, ]+)", src, re.M):
            linha = src.count("\n", 0, m.start(1))
            if linha in indices:
                atencao(f"estado global mutavel: {m.group(1).strip()}", f"{path}:{linha+1}")
    if ext == "ts":
        # flag pendurada em window (caso real: __handlersRegistrados)
        for i, crua in enumerate(L):
            if i not in indices:
                continue
            nome = escrita_em_window(ML[i], crua)
            if nome:
                atencao(f"estado global mutavel em window.{nome} "
                        f"(encapsule no modulo/classe dona)", f"{path}:{i+1}")


def eh_comentario(l):
    t = l.strip()
    return t.startswith(("//", "*", "/*", "#", "<!--"))


TIPO_ANY = re.compile(r"(?:[:<,|&(]|\bas|=>)\s*any\b(?=\s*(?:[>\[\],;)|&={]|$))")
NAO_NULO = re.compile(r"[A-Za-z0-9_$)\]]!(?=[.\)\],;\[])")


def eixo_tipos(path, ML, indices):
    """No fonte mascarado: `any` dentro de string ou comentario e prosa."""
    if not path.endswith((".ts", ".tsx")):
        return
    for i in sorted(indices):
        if TIPO_ANY.search(ML[i]):
            falhou("tipo `any` (regra dura do projeto)", f"{path}:{i+1}")
        if NAO_NULO.search(ML[i]):
            falhou("non-null assertion `!` (trate o caso undefined)", f"{path}:{i+1}")


def eixo_let_sem_reatribuicao(path, L, ML, indices):
    """`let` cuja variavel nunca e reatribuida no arquivo: era `const`.

    So olha linha adicionada, e usa o fonte MASCARADO pra procurar a
    reatribuicao (senao o proprio nome dentro de string ou comentario conta
    como escrita e o detector fica mudo). `let` legitimo existe: contador de
    laco, flag de once-guard, variavel atribuida depois por referencia
    circular. O eixo acusa so quem nunca recebe outro valor.
    """
    src_mascarado = "\n".join(ML)
    for i, l in enumerate(L):
        if i not in indices or eh_comentario(l):
            continue
        m = re.search(r"\blet\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=", l)
        if not m:
            continue
        nome = re.escape(m.group(1))
        # reatribuicao simples, composta (+=, -=...), ou incremento
        reatribui = re.compile(
            r"(?<![.\w$])" + nome + r"\s*(?:=(?!=)|\+=|-=|\*=|/=|%=|\|\|=|&&=|\?\?=)"
            r"|(?<![.\w$])" + nome + r"\s*(?:\+\+|--)"
            r"|(?:\+\+|--)\s*" + nome + r"(?![\w$])"
        )
        # a propria declaracao casa: exige uma ocorrencia ALEM dela
        if len(reatribui.findall(src_mascarado)) > 1:
            continue
        # for/while com `of`/`in` na mesma linha reatribuem por iteracao
        if re.search(r"\bfor\s*\(", l):
            continue
        atencao(f"`let {m.group(1)}` nunca e reatribuido (use `const`)",
                f"{path}:{i+1}")


ALIAS_ABRE = re.compile(r"^\s*(?:import|export)\s+(?:type\s+)?(?:\w+\s*,\s*)?[{*]")


def eixo_cast(path, ML, indices):
    """`as X` forcado. `as const` e `as unknown` sao legitimos. `import { X as Y }` e
    alias: pula a clausula inteira, ate fechar a chave."""
    em_clausula = False
    for i, l in enumerate(ML):
        em_clausula = em_clausula or bool(ALIAS_ABRE.search(l))
        if em_clausula:
            em_clausula = "}" not in l and "*" not in l
            continue
        if i not in indices:
            continue
        for m in re.finditer(r"\bas\s+([A-Z][\w.<>\[\]]*)", l):
            if m.group(1) != "Error":
                atencao(f"cast forcado `as {m.group(1)}` (escreva um type guard)", f"{path}:{i+1}")


def eixo_await_sequencial(path, L, funcs, indices):
    """3+ awaits em sequencia sem um usar o resultado do outro cabem em Promise.all."""
    for f in funcs:
        corpo = L[f["ini"]:f["fim"]]
        bloco = []
        for idx, l in enumerate(corpo):
            m = re.match(r"\s*(?:const|let|var)\s+(\w+)\s*=\s*await\s+(.+)", l)
            if m:
                bloco.append((idx, m.group(1), m.group(2)))
            elif l.strip() and not eh_comentario(l):
                if len(bloco) >= 3 and any(f["ini"] + b[0] in indices for b in bloco):
                    nomes = [b[1] for b in bloco]
                    # independente = nenhuma chamada cita variavel de uma anterior
                    dep = any(any(re.search(r"\b" + re.escape(n) + r"\b", ch) for n in nomes[:k])
                              for k, (_, _, ch) in enumerate(bloco))
                    if not dep:
                        atencao(f"{len(bloco)} awaits independentes em sequencia "
                                f"(use Promise.all)", f"{path}:{f['ini']+bloco[0][0]+1}")
                bloco = []


def eixo_exports(path, L, indices):
    for i, l in enumerate(L):
        if i not in indices or eh_comentario(l):
            continue
        if re.match(r"\s*export\s+default\b", l) and not re.search(r"pages?/|app/|layout|route|\.config\.", path):
            atencao("export default (prefira named export)", f"{path}:{i+1}")
        if re.search(r"from\s+['\"][^'\"]*/index['\"]|from\s+['\"]\.{1,2}['\"]", l):
            atencao("import de barrel file (importe do arquivo fonte)", f"{path}:{i+1}")


ROTA_DE_ESCRITA = re.compile(r"(?:app|router|r)\.post\(")
ESCREVE = re.compile(r"insert|create|add_|\.add\(|\.save\(|redeem|charge|send", re.I)
GUARDA_DE_REENVIO = re.compile(r"idempot|ON CONFLICT|upsert|unique|tryAcquire|lock|dedup", re.I)


def eixo_idempotencia(path, L, ML, indices):
    """POST novo que grava sem nenhuma guarda contra reenvio. Aviso, nao falha:
    nem toda escrita precisa, mas quem decide isso e uma pessoa."""
    src = "\n".join(ML)
    inicios = [m.start() for m in re.finditer(r"(?:app|router|r)\.(?:get|post|put|patch|delete)\(", src)]
    for m in ROTA_DE_ESCRITA.finditer(src):
        ini = src.count("\n", 0, m.start())
        if ini not in indices:
            continue
        # Ate a rota seguinte: a janela fixa de 60 linhas lia o handler do vizinho.
        fim = next((src.count("\n", 0, p) for p in inicios if p > m.start()), len(L))
        trecho = "\n".join(ML[ini:min(fim, ini + 60)])
        if ESCREVE.search(trecho) and not GUARDA_DE_REENVIO.search("\n".join(L[ini:min(fim, ini + 60)])):
            atencao("handler de escrita sem guarda de reenvio (chave de idempotencia, "
                    "constraint unica ou lock)", f"{path}:{ini+1}")


def eixo_nomes(path, L, indices):
    for i, l in enumerate(L):
        if i not in indices or eh_comentario(l):
            continue
        for m in re.finditer(r"\b(?:const|let|var|val)\s+([A-Za-z_$][A-Za-z0-9_$]?)\s*=", l):
            if m.group(1).lower() not in NOMES_CURTOS_OK:
                atencao(f"nome de 1 a 2 caracteres: `{m.group(1)}`", f"{path}:{i+1}")


# ---------------------------------------------------------------- padroes locais
# Cada um destes ja custou incidente nesta organizacao.
def padroes_conhecidos(path, L, codigo, indices):
    # Zera linha que e so comentario ou literal, senao o detector acusa a propria
    # documentacao. Ja aconteceu duas vezes: a tabela da SKILL.md que descreve o
    # detector de debug reprovou o proprio arquivo, e depois o comentario que
    # explicava a correcao. Falar de uma coisa nao e faze-la.
    src = "\n".join(l if i in codigo else "" for i, l in enumerate(L))

    def na_entrega(m):
        # Achado so vale ancorado em linha que o diff adicionou. Legado vizinho
        # de um edit de 1 linha nao e a entrega (troca de uma linha num
        # .phtml reprovada por `echo` cru de anos atras no mesmo arquivo).
        return src.count("\n", 0, m.start()) in indices

    # 1. listener de postMessage sem checar origem
    for m in re.finditer(r"addEventListener\(\s*['\"]message['\"]", src):
        if not na_entrega(m):
            continue
        jan = src[max(0, m.start() - 900):m.start() + 900]
        if "origin" not in jan:
            falhou("listener de `message` sem checar `event.origin`",
                   f"{path}:{src[:m.start()].count(chr(10))+1}")

    # 2. postMessage com targetOrigin curinga
    for m in re.finditer(r"postMessage\([^;]{0,300}?,\s*['\"]\*['\"]\s*\)", src, re.S):
        if not na_entrega(m):
            continue
        falhou("postMessage com targetOrigin `*` (fixe a origem)",
               f"{path}:{src[:m.start()].count(chr(10))+1}")

    # 3. endpoint devolvendo o proprio token do chamador
    #    Exige registro de rota + leitura do header authorization + resposta cujo CORPO
    #    carrega o token. Um 401 `{error: 'No token'}` nao conta: sem esse filtro todo
    #    middleware de auth vira falso positivo.
    rota = re.compile(r"(?:app|router|r)\.(?:get|post)\(|@(?:app|router)\.(?:get|post)\(")
    corpo_token = re.compile(r"(?:json|send|jsonify)\s*\(\s*\{\s*[^}]{0,80}\b(jwt|token|access_token)\b")
    for m in rota.finditer(src):
        ini = src[:m.start()].count(chr(10))
        # O handler pode ser legado com so o corpo mexido: basta 1 linha da
        # janela ter vindo do diff.
        if not any(i in indices for i in range(ini, ini + 20)):
            continue
        trecho = "\n".join(L[ini:ini + 20])
        if not re.search(r"authorization", trecho, re.I):
            continue
        # Percorre TODAS as respostas do handler. A primeira costuma ser o 401
        # `{error: 'No token'}`, e parar nela esconderia o `{jwt}` logo abaixo.
        for achado in corpo_token.finditer(trecho):
            alvo = trecho[achado.start():achado.start() + 120]
            if re.search(r"\b(error|message|success|detail)\b", alvo):
                continue
            falhou("endpoint devolvendo o bearer do proprio chamador: transforma credential "
                   "de header em string legivel por qualquer JS da pagina", f"{path}:{ini+1}")
            break

    # 4. literal sensivel montado por join/concat para escapar de detector
    for m in re.finditer(r"\[\s*['\"](Bearer|Basic|Authorization|apikey|secret)['\"]\s*,"
                         r"[^\]]*\]\s*\.join\(", src, re.I):
        if not na_entrega(m):
            continue
        falhou("literal sensivel montado por `join` (isso engana o detector, "
               "nao corrige a causa)", f"{path}:{src[:m.start()].count(chr(10))+1}")

    # 5. valor PHP interpolado dentro de literal JS
    for m in re.finditer(r"['\"]\s*<\?(php)?\s*echo", src):
        if not na_entrega(m):
            continue
        falhou("valor PHP dentro de literal JS por `echo` cru (use `json_encode`)",
               f"{path}:{src[:m.start()].count(chr(10))+1}")

    # 6. jwt.decode sem verificacao de assinatura
    for m in re.finditer(r"jwt\.decode\(|jwtDecode\(|decode\(\s*token", src):
        if not na_entrega(m):
            continue
        jan = src[max(0, m.start() - 400):m.start() + 400]
        if not re.search(r"verify|jwks|JWKS|public_key|secret", jan):
            atencao("token decodificado sem verificar assinatura (`decode` nao valida nada)",
                    f"{path}:{src[:m.start()].count(chr(10))+1}")

    # 7. multiplas fontes de verdade para allowlist
    for m in re.finditer(r"^\s*([A-Z][A-Z0-9_]*(?:USERS|ALLOWLIST|WHITELIST|ADMINS))\s*=\s*[\[\(]",
                         src, re.M):
        if not na_entrega(m):
            continue
        atencao(f"allowlist hardcoded `{m.group(1)}`: garanta fonte unica e teste que falha "
                f"se divergir", f"{path}:{src[:m.start()].count(chr(10))+1}")

    # 8. flag escrita e nunca lida
    for m in re.finditer(r"\[['\"](\w{8,})['\"]\]\s*=\s*(True|true)", src):
        if not na_entrega(m):
            continue
        chave = m.group(1)
        try:
            r = subprocess.run(["git", "grep", "-c", chave], capture_output=True, timeout=30)
            ocor = sum(int(x.split(":")[-1]) for x in r.stdout.decode("utf-8", "replace").split("\n") if ":" in x)
            if ocor <= 1:
                falhou(f"flag `{chave}` escrita e nunca lida no repositorio",
                       f"{path}:{src[:m.start()].count(chr(10))+1}")
        except Exception:
            pass


LIMIAR_IRMAOS = 0.6       # razao de linhas identicas que caracteriza par irmao
FOLGA_IRMAOS = 0.02       # gemeos pre-existentes so falham se o diff subiu alem disso
LINHAS_FOLGA_IRMAOS = 2   # em arquivo pequeno 1 linha ja move a razao alem de 2pp:
                          # a folga real e o maior entre 2pp e 2 linhas comuns liquidas


def linhas_comparaveis(fonte):
    """Linhas com conteudo suficiente para comparar irmaos. Pura: fonte entra,
    conjunto sai."""
    return {l.strip() for l in fonte.split("\n") if len(l.strip()) > 15}


def similaridade_irmaos(linhas_a, linhas_b):
    """Razao de linhas identicas entre dois arquivos (0 a 1). Pura. Arquivo com
    menos de 20 linhas comparaveis nao caracteriza par."""
    if len(linhas_a) < 20 or len(linhas_b) < 20:
        return 0.0
    return len(linhas_a & linhas_b) / min(len(linhas_a), len(linhas_b))


CACHE_BASE_IRMAOS = {}


def linhas_na_base(base, path):
    """Linhas comparaveis do arquivo na base do diff. None = nao existia la
    (arquivo novo, ou sem contexto git). Chamado so para pares que ja passaram
    do limiar no head, para nao pagar um git show por par do diff."""
    chave = (base, path)
    if chave in CACHE_BASE_IRMAOS:
        return CACHE_BASE_IRMAOS[chave]
    rel = os.path.relpath(path).replace("\\", "/")
    try:
        r = subprocess.run(["git", "show", f"{base}:./{rel}"],
                           capture_output=True, timeout=30)
        fonte = r.stdout.decode("utf-8", "replace") if r.returncode == 0 else None
    except Exception:
        fonte = None
    CACHE_BASE_IRMAOS[chave] = None if fonte is None else linhas_comparaveis(fonte)
    return CACHE_BASE_IRMAOS[chave]


def avaliar_par_irmaos(base, item_a, item_b):
    """O par so falha quando o diff INTRODUZ ou AUMENTA a semelhanca. Gemeos
    pre-existentes por arquitetura recebem patch paralelo legitimo, com similaridade
    estavel."""
    (pa, la), (pb, lb) = item_a, item_b
    agora = similaridade_irmaos(la, lb)
    if agora < LIMIAR_IRMAOS:
        return
    ref = f"{os.path.basename(pa)} <-> {os.path.basename(pb)}"
    na_base_a, na_base_b = linhas_na_base(base, pa), linhas_na_base(base, pb)
    if na_base_a is None or na_base_b is None:
        falhou(f"{int(agora*100)}% de linhas identicas entre dois arquivos do mesmo diff "
               f"(similaridade introduzida): extraia o componente comum", ref)
        return
    antes = similaridade_irmaos(na_base_a, na_base_b)
    folga = max(FOLGA_IRMAOS, LINHAS_FOLGA_IRMAOS / min(len(la), len(lb)))
    if agora <= antes + folga:
        return
    falhou(f"similaridade entre arquivos do mesmo diff aumentou de {int(antes*100)}% "
           f"para {int(agora*100)}%: extraia o componente comum", ref)


def duplicacao_entre_arquivos(paths, base):
    """Arquivos irmaos quase identicos no mesmo diff."""
    conteudo = {}
    for p in paths:
        if not os.path.isfile(p):
            continue
        try:
            linhas = linhas_comparaveis(open(p, encoding="utf-8", errors="replace").read())
        except Exception:
            continue
        if len(linhas) >= 20:
            conteudo[p] = linhas
    itens = list(conteudo.items())
    for a in range(len(itens)):
        for b in range(a + 1, len(itens)):
            avaliar_par_irmaos(base, itens[a], itens[b])


# ---------------------------------------------------------------- main
def ler(path):
    with open(path, "rb") as arquivo:
        return normaliza(arquivo.read())


def verificar_arquivo(path, fonte, indices, analise, analise_base, base):
    ling, funcs = analise["ling"], analise["funcoes"]
    L, ML = fonte.split("\n"), analise["mascarado"].split("\n")
    # Linha cujo conteudo sumiu na mascara era so comentario ou literal.
    # Os detectores que precisam do fonte cru (procuram texto dentro de string)
    # usam isso pra nao acusar a propria documentacao.
    codigo = {i for i, m in enumerate(ML) if m.strip()}
    indices = codigo if indices is None else codigo & indices

    eixo_forma(path, L, base, medidas(analise), indices, medidas(analise_base) if analise_base else [])
    eixo_io_em_laco(path, analise["lacos_io"], indices)
    if ling in regras.MODULOS:
        for nivel, mensagem, local in regras.aplica(regras.regras_de(ling), path, fonte, analise, indices):
            (falhou if nivel == "FALHOU" else atencao)(mensagem, local)
        return  # o resto e do compilador: go vet, clippy, e warning como erro no dotnet build

    eixo_cqs(path, L, ML, funcs, indices)
    eixo_idempotencia(path, L, ML, indices)
    eixo_nomes(path, L, indices)
    if ling == "python":
        eixo_estado(path, L, ML, "py", indices)
    elif ling in ("typescript", "javascript"):
        eixo_estado(path, L, ML, "ts", indices)
        eixo_tipos(path, ML, indices)
        eixo_cast(path, ML, indices)
        eixo_let_sem_reatribuicao(path, L, ML, indices)
        eixo_await_sequencial(path, ML, funcs, indices)
        eixo_exports(path, L, indices)
    padroes_conhecidos(path, L, codigo, indices)


def verificar(linhas, base, antes=None):
    """Achados de desenho em [(nivel, mensagem, local)] e a contagem de parser usado.
    `linhas` = {path: indices (base 0) das linhas novas, ou None para o arquivo todo}.
    `antes` = {path: fonte} para comparar com outra versao que nao a da base."""
    FAIL.clear()
    WARN.clear()
    fontes = {path: ler(path) for path in linhas}
    na_base = fontes_na_base(base, list(linhas)) if antes is None else {p: normaliza(f.encode()) for p, f in antes.items() if p in linhas}
    analises = lang.analisar_lote(
        [("agora:" + path, path, fonte) for path, fonte in fontes.items()]
        + [("base:" + path, path, fonte) for path, fonte in na_base.items()])
    motores = Counter()
    for path, fonte in fontes.items():
        analise = analises["agora:" + path]
        if analise["ling"] in ("desconhecida", "html"):
            continue
        motores[f"{analise['ling']}/{analise['motor']}"] += 1
        verificar_arquivo(path, fonte, linhas[path], analise, analises.get("base:" + path), base)
    if antes is None:  # numa edicao so nao ha par de arquivos para comparar
        duplicacao_entre_arquivos(list(linhas), base)
    return ([("FALHOU", *achado) for achado in FAIL]
            + [("ATENCAO", *achado) for achado in WARN]), motores


def linhas_pedidas(pedidos):
    """({path: indices das linhas novas, ou None para o arquivo todo}, base) do uso na linha de comando.
    O nome vai relativo a pasta atual, como o git responde: o hook de edicao manda caminho absoluto."""
    aqui = os.path.realpath(".")
    paths = [os.path.relpath(os.path.realpath(p), aqui).replace("\\", "/") for p in pedidos if os.path.isfile(p)]
    if not paths:
        return {}, ""
    # Base inexistente (repo sem remoto): sobra o que ainda nao foi commitado.
    pedida = os.environ.get("DESENHO_BASE")
    comuns = (saida_git(["merge-base", ref, "HEAD"]) for ref in ([pedida] if pedida else ["origin/main", "origin/master"]))
    base = next(filter(None, comuns), b"HEAD").decode().strip()
    entrega = linhas_da_entrega(base, paths)
    # Arquivo fora do diff e ainda nao rastreado, ou pasta sem git: tudo e linha nova.
    rastreados = (saida_git(["ls-files", "--", *paths]) or b"").decode("utf-8", "replace").split("\n")
    return {p: (entrega or {}).get(p, set() if entrega is not None and p in rastreados else None)
            for p in paths}, base


def main():
    linhas, base = linhas_pedidas(sys.argv[1:])
    if not linhas:
        print("  ok      nenhum arquivo de codigo no diff")
        return 0
    achados, motores = verificar(linhas, base)
    print("  leitura " + ", ".join(f"{motor}: {n}" for motor, n in motores.most_common()))
    for nivel, mensagem, local in achados:
        print(f"  {nivel:<7} {mensagem}\n            {local}")
    if not achados:
        print("  ok      desenho limpo nos eixos verificados")
    return 1 if FAIL else 0


if __name__ == "__main__":
    sys.exit(main())
