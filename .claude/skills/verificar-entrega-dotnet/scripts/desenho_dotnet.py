# -*- coding: utf-8 -*-
"""Regras de desenho de C# do gate verificar-entrega.

Forma (tamanho, aninhamento, parametros) e duplicacao entre arquivos vem do
desenho.py compartilhado. Aqui ficam as regras que so fazem sentido em C#.

Uso: python desenho_dotnet.py <arquivo.cs> [...]   (DESENHO_BASE = merge base)
"""
import os
import re
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(
    os.path.abspath(__file__)))), "verificar-entrega", "scripts"))
from regras import rodar  # noqa: E402

# Prefixos de consulta em PascalCase. `Try` fica de fora: TryGetValue e afins
# devolvem bool e escrevem no out, e isso e o contrato do idioma.
QUERY = re.compile(r"^(Get|List|Find|Fetch|Is|Has|Can|Read|Load|Search|Resolve|Count|Select|Check)[A-Z]")
# Escrita que sobrevive ao metodo: banco, cache, fila, ou campo da instancia.
# `lista.Add(` em variavel local e acumulador, nao comando.
ESCRITA = re.compile(
    r"SaveChanges(Async)?\(|\.(Insert|Update|Replace|Delete)(One|Many)?(Async)?\(|ExecuteNonQuery|"
    r"StringSet(Async)?\(|KeyDelete(Async)?\(|HashSet(Async)?\(|ScriptEvaluate(Async)?\(|"
    r"\.Publish(Async)?\(|\.Send(Async)?\(|BasicPublish|"
    r"\b(_\w+|this\.\w+)\.(Add|Remove|Clear|Set\w*|Insert\w*|Delete\w*|Save\w*|Update\w*)\(")

CAMPO_STATIC_MUTAVEL = (
    r"^\s*(public|private|protected|internal)?\s*static\s+(?!readonly|class|void|async|extern|partial|"
    r"abstract|implicit|explicit|operator|record|struct|interface)[\w<>\[\],?.\s]+\s+\w+\s*(=[^>]|;)")


def linhas(arq, a):
    a.em_linhas(arq, r"\basync\s+void\s+\w+\s*\((?!\s*object\s+\w+\s*,)", "FALHOU",
                "async void fora de event handler: exceção derruba o processo e ninguém espera a task")
    a.em_linhas(arq, r"\.GetAwaiter\(\)\.GetResult\(\)|\.Wait\(\s*\)", "FALHOU",
                "sync-over-async: bloqueia thread do pool e, sob pico, trava o serviço inteiro")
    a.em_linhas(arq, r"\.Result\b(?!\s*=)", "ATENCAO",
                ".Result em Task bloqueia thread do pool (se não for Task, ignore)")
    a.em_linhas(arq, r"new\s+HttpClient\s*\(", "ATENCAO",
                "new HttpClient(): esgota socket sob carga. use IHttpClientFactory")
    a.em_linhas(arq, r"[\w\)\]]!(?=[.;,)\]\s])", "ATENCAO",
                "operador ! (null-forgiving) esconde o null em vez de tratar")
    a.em_linhas(arq, r"\bdynamic\b", "ATENCAO", "dynamic: perde o tipo no compilador")
    a.em_linhas(arq, r"\bDateTime\.Now\b", "ATENCAO",
                "DateTime.Now depende do fuso do pod e não é testável. use TimeProvider")
    a.em_linhas(arq, CAMPO_STATIC_MUTAVEL, "ATENCAO",
                "campo static mutável: estado global compartilhado entre requisições")


def catch_vazio(arq, a):
    for m in re.finditer(r"catch\s*(\([^)]*\))?\s*\{\s*\}", arq.mascarado):
        i = arq.linha_de(m.start())
        if arq.adicionada(i):
            a.falhou("catch vazio engole o erro: logue ou propague", f"{arq.path}:{i + 1}")


def jwt_sem_validar(arq, a):
    if "ValidateToken" in arq.mascarado:
        return
    a.em_linhas(arq, r"ReadJwtToken\(|new\s+JwtSecurityToken\(\s*\w", "ATENCAO",
                "lê JWT sem validar assinatura: só vale se o token acabou de vir do IAM nesta mesma chamada")


def io_em_laco(arq, a):
    a.io_em_laco(arq, r"\b(foreach|for|while)\s*\(", r"\bawait\s|\.Execute\w*\(|\.Query\w*\(",
                 "I/O dentro de laço (N+1): busque em lote ou use Task.WhenAll com limite")


def cqs(arq, a):
    for f in arq.funcs:
        if QUERY.match(f["nome"]) and arq.tocada(f):
            achou = ESCRITA.findall("\n".join(arq.ML[f["ini"]:f["fim"]]))
            if achou:
                a.falhou(f"CQS: nome de consulta executando escrita ({len(achou)}x)",
                         f"{arq.path}:{f['ini'] + 1} {f['nome']}")


if __name__ == "__main__":
    sys.exit(rodar([linhas, catch_vazio, jwt_sem_validar, io_em_laco, cqs], "C#"))
