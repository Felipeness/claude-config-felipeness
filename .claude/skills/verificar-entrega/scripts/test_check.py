# -*- coding: utf-8 -*-
"""Casos do gate, cada um num repositorio de verdade em pasta temporaria.

Uso: python test_check.py                       testa o check.py ao lado
     python test_check.py antigo.sh [filtro]    roda os mesmos casos em outro gate
     python test_check.py --compara             tabela antigo.sh x check.py
Exit 0 = todos passaram.
"""
import os
import re
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from pathlib import Path

AQUI = Path(__file__).resolve().parent
BASH = r"C:\Program Files\Git\bin\bash.exe" if os.name == "nt" else "bash"
PACOTE = '{"name": "x", "engines": {"node": "%s"}}\n'
N22, N12 = {"package.json": PACOTE % ">=22"}, {"package.json": PACOTE % "12.22.1"}
OK_TS = {"src/a.ts": "export const soma = (a: number, b: number) => a + b\n"}
TESTE_OK = {"src/a.test.ts": "it('soma', () => {\n  expect(1).toBe(1)\n})\n"}
NET8 = {"A.csproj": "<TargetFramework>net8.0</TargetFramework>\n"}
RUST = {"Cargo.toml": '[package]\nrust-version = "1.70"\n'}
GO = {"go.mod": "module x\n\ngo 1.20\n"}


def cs(corpo):
    """Um metodo de C# com `corpo` dentro."""
    return "public class A\n{\n    public async Task Roda(List<string> ids)\n    {\n" + corpo + "    }\n}\n"


def teste_rs(miolo):
    """Arquivo de Rust com o teste unitario no fim, como a linguagem pede."""
    return "pub fn soma() -> u8 {\n    1\n}\n\n#[cfg(test)]\nmod tests {\n    #[test]\n" + miolo + "}\n"


ASSERT_RS = "    fn soma() {\n        assert_eq!(super::soma(), 1);\n    }\n"


def decide(nome, desvios, extra=""):
    """Funcao de TS com `desvios` ifs em fila, um ponto de complexidade cada, e `extra` no fim."""
    ifs = "".join(f"  if (caso === {n}) return envia({n})\n" for n in range(desvios))
    return f"export function {nome}(caso: number) {{\n{ifs}{extra}  return 0\n}}\n"


def rota(caminho, desvios):
    """Handler de rota sem nome, como o Hono e o Express pedem."""
    ifs = "".join(f"    if (c.id === {n}) return c.json({n})\n" for n in range(desvios))
    return f"  app.post('{caminho}', async (c) => {{\n{ifs}    return c.json(0)\n  }})\n"


GUARDA = "  if (!caso) return 0\n"
RAMO = "  if (caso > 50) {\n    if (caso > 90) return envia(9)\n  }\n"
ATALHO = "  // shortcut: tabela do convenio, dividir quando entrar o terceiro banco\n"
BUSCA = "export const ultima = (ms: M[]) => {\n  const achada = ms.findLast((m) => m.lida)\n  return achada?.id\n}\n"
LACO = """export const ultima = (ms: M[]) => {
  let achada: string | undefined
  for (const m of [...ms].reverse()) {
    if (m.lida) achada ??= m.id
  }
  return achada
}
"""


@dataclass
class Caso:
    nome: str
    muda: dict = field(default_factory=dict)       # caminho -> conteudo novo; None apaga
    regra: str = ""                                # regex procurada nas linhas FALHOU/ATENCAO
    deve: bool = True
    base: dict = field(default_factory=dict)
    renomeia: dict = field(default_factory=dict)
    suja: dict = field(default_factory=dict)       # escrito depois do commit, fica fora dele
    etapas: list = field(default_factory=list)     # commits extras: [(mensagem, muda)]
    mensagem: str = "feat: muda"
    branch: str = "feat/x"
    pasta: str = ""                                # de onde o gate e chamado
    saida: int = None
    argumento: str = None
    remotas: tuple = ("main",)                     # origin/<nome> que existem no clone
    ambiente: dict = field(default_factory=dict)
    diz: str = ""                                  # regex procurada na saida inteira


# Montado em pedacos para este arquivo nao ser, ele mesmo, um achado.
CHAVE = "AKIA" + "Q3EGR7TLXN5B2WVD"
SENHA = "Tr0ub4dor" + "&3xYz9"
COAUTOR = "Co-Authored-" + "By: Clau" + "de <noreply@" + "anthropic.com>"
IA = "Clau" + "de"

CASOS = {
    "RUNTIME": [
        Caso("?? em js com Node 12", {"src/a.js": "const v = a ?? b\n"}, "nullish", base=N12),
        Caso("?? em js com Node 22", {"src/a.js": "const v = a ?? b\n"}, "nullish", False, base=N22),
        Caso("?? so em comentario e string", {"src/a.js": "const v = 1 // usa ?? aqui\nconst t = 'a ?? b'\n"}, "nullish", False, base=N12),
        Caso("?? ja existia, diff mexe noutra linha", {"src/a.js": "const v = a ?? b\nconst z = 1\n"}, "nullish", False,
             base={**N12, "src/a.js": "const v = a ?? b\n"}),
        Caso("Object.hasOwn com Node 16 (existe desde 16.9)", {"src/a.js": "Object.hasOwn(a, 'b')\n"}, "hasOwn", False,
             base={"package.json": PACOTE % ">=16"}),
        Caso("Promise.withResolvers com Node 20", {"src/a.ts": "const p = Promise.withResolvers()\n"}, "withResolvers",
             base={"package.json": PACOTE % ">=20"}),
        Caso("le engines e nao o primeiro \"node\" do package.json", {"src/a.js": "const v = a ?? b\n"}, "nullish", False,
             base={"package.json": '{"exports": {"node": "./dist/v2.js"}, "engines": {"node": ">=22"}}\n'}),
        Caso("monorepo: engines na pasta do pacote", {"api/src/a.js": "const v = a ?? b\n"}, "nullish",
             base={"api/package.json": PACOTE % "12"}),
        Caso("js sem versao declarada", {"src/a.js": "const v = 1\n"}, "versao de Node"),
        Caso("projeto C# nao recebe aviso de Node", {"A.cs": "class A { }\n"}, "Node", False, base={"A.csproj": "<TargetFramework>net10.0</TargetFramework>\n"}),
        Caso("projeto Go nao recebe aviso de Node", {"a.go": "package a\n"}, "Node", False, base={"go.mod": "module x\n\ngo 1.24\n"}),
        Caso("projeto Python nao recebe aviso de Node", {"a.py": "A = 1\n"}, "Node", False, base={"pyproject.toml": '[project]\nrequires-python = ">=3.12"\n'}),
        Caso("Node local diferente do destino nao vira aviso", {"src/a.js": "const v = 1\n"}, "Node local", False, base=N22),
        Caso("match no Python 3.9", {"a.py": "def f(x):\n    match x:\n        case 1:\n            return 1\n"}, "Python 3.9",
             base={"pyproject.toml": 'requires-python = ">=3.9"\n'}),
        Caso("match no Python 3.12", {"a.py": "def f(x):\n    match x:\n        case 1:\n            return 1\n"}, "nao compila", False,
             base={"pyproject.toml": 'requires-python = ">=3.12"\n'}),
        Caso("Python que nao compila", {"a.py": "def f(:\n    pass\n"}, "nao compila", base={"pyproject.toml": 'requires-python = ">=3.12"\n'}),
        Caso("tomllib no Python 3.10", {"a.py": "import tomllib\n"}, "tomllib", base={"pyproject.toml": 'requires-python = ">=3.10"\n'}),
        Caso("imagem .NET mais velha que o projeto", {"A.csproj": "<TargetFramework>net10.0</TargetFramework>\n", "A.cs": "class A { }\n"}, r"usa \.NET 8",
             base={"Dockerfile": "FROM mcr.microsoft.com/dotnet/aspnet:8.0\n"}),
        Caso("imagem .NET igual ao projeto", {"A.cs": "class A { }\n"}, r"usa \.NET", False,
             base={"Dockerfile": "FROM mcr.microsoft.com/dotnet/aspnet:10.0\n", "A.csproj": "<TargetFramework>net10.0</TargetFramework>\n"}),
        Caso("imagem .NET final mais nova que o projeto", {"A.cs": "class A { }\n"}, r"usa \.NET 9",
             base={**NET8, "Dockerfile": "FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build\nFROM mcr.microsoft.com/dotnet/aspnet:9.0\n"}),
        Caso("so o sdk do build e mais novo", {"A.cs": "class A { }\n"}, r"usa \.NET", False,
             base={**NET8, "Dockerfile": "FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build\nFROM mcr.microsoft.com/dotnet/aspnet:8.0\n"}),
        Caso("imagem .NET mais nova com RollForward", {"A.cs": "class A { }\n"}, r"usa \.NET", False,
             base={"A.csproj": "<TargetFramework>net8.0</TargetFramework><RollForward>Major</RollForward>\n", "Dockerfile": "FROM mcr.microsoft.com/dotnet/aspnet:9.0\n"}),
        Caso("LazyLock no Rust 1.70", {"src/a.rs": "static A: LazyLock<u8> = LazyLock::new(|| 1);\n"}, "LazyLock.* exige Rust 1.80", base=RUST),
        Caso("let-else no Rust 1.60", {"src/a.rs": "fn f(a: Option<u8>) {\n    let Some(b) = a else { return };\n}\n"}, "let-else", base={"Cargo.toml": 'rust-version = "1.60"\n'}),
        Caso("if e else na mesma linha nao e let-else", {"src/a.rs": "fn f(a: bool) {\n    let b = if a { 1 } else { 2 };\n}\n"}, "let-else", False, base={"Cargo.toml": 'rust-version = "1.60"\n'}),
        Caso("Rust sem versao minima", {"src/a.rs": "fn f() {}\n"}, "versao minima de Rust"),
        Caso("Rust com versao no toolchain", {"src/a.rs": "fn f() {}\n"}, "versao minima de Rust", False, base={"rust-toolchain.toml": '[toolchain]\nchannel = "1.85"\n'}),
        Caso("pacote slices no Go 1.20", {"a.go": 'package a\n\nimport (\n\t"fmt"\n\t"slices"\n)\n'}, "slices.* exige Go 1.21", base=GO),
        Caso("a palavra slices num texto", {"a.go": 'package a\n\nvar A = f("slices")\n'}, "slices", False, base=GO),
        Caso("uniao com None no Python 3.9", {"a.py": "def f() -> dict | None:\n    return None\n"}, "uniao com", base={"pyproject.toml": 'requires-python = ">=3.9"\n'}),
        Caso("uniao com None e import de annotations", {"a.py": "from __future__ import annotations\n\n\ndef f() -> dict | None:\n    return None\n"}, "uniao com", False, base={"pyproject.toml": 'requires-python = ">=3.9"\n'}),
        Caso("imagem Go mais velha que o go.mod", {"go.mod": "module x\n\ngo 1.25\n", "a.go": "package a\n"}, "usa Go 1.23",
             base={"Dockerfile": "FROM golang:1.23-alpine\n", "go.mod": "module x\n\ngo 1.23\n"}),
    ],
    "TESTE": [
        Caso("codigo sem teste", OK_TS, "nao toca nenhum arquivo de teste", base=N22),
        Caso("codigo com teste", {**OK_TS, **TESTE_OK}, "nao toca nenhum", False, base=N22),
        Caso("C# sem teste", {"A.cs": "class A { }\n"}, "nao toca nenhum arquivo de teste"),
        Caso("Go sem teste", {"a.go": "package a\n"}, "nao toca nenhum arquivo de teste"),
        Caso("Python sem teste", {"a.py": "A = 1\n"}, "nao toca nenhum arquivo de teste"),
        Caso("it.skip", {"a.test.ts": "it.skip('x', () => {\n  expect(1).toBe(1)\n})\n"}, "teste desligado"),
        Caso("fdescribe do Jasmine", {"a.spec.ts": "fdescribe('x', () => {\n  it('y', () => expect(1).toBe(1))\n})\n"}, "teste desligado"),
        Caso("it.only.each", {"a.test.ts": "it.only.each([1])('x', () => {\n  expect(1).toBe(1)\n})\n"}, "teste desligado"),
        Caso("it.skip com nome na linha de baixo", {"a.test.ts": "it.skip(\n  'x', () => {\n  expect(1).toBe(1)\n})\n"}, "teste desligado"),
        Caso("test.skip condicional do Playwright", {"a.spec.ts": "test.skip(!process.env.E2E, 'so com E2E')\ntest('x', () => { expect(1).toBe(1) })\n"}, "teste desligado", False),
        Caso("it.skip antigo, diff mexe noutra linha", {"a.test.ts": "it.skip('x', () => { expect(1).toBe(1) })\nit('y', () => { expect(2).toBe(2) })\n"},
             "teste desligado", False, base={"a.test.ts": "it.skip('x', () => { expect(1).toBe(1) })\n"}),
        Caso("Fact(Skip) no xUnit", {"tests/ATests.cs": 'class ATests {\n  [Fact(Skip = "depois")]\n  public void Soma() => Assert.Equal(1, 1);\n}\n'}, "teste desligado"),
        Caso("Fact normal", {"tests/ATests.cs": "class ATests {\n  [Fact]\n  public void Soma() => Assert.Equal(1, 1);\n}\n"}, "teste desligado", False),
        Caso("t.Skip seco no Go", {"a_test.go": 'package a\n\nfunc TestA(t *testing.T) {\n\tt.Skip("depois")\n\tt.Error("x")\n}\n'}, "teste desligado"),
        Caso("t.Skip dentro de testing.Short()", {"a_test.go": 'package a\n\nfunc TestA(t *testing.T) {\n\tif testing.Short() {\n\t\tt.Skip("lento")\n\t}\n\tt.Error("x")\n}\n'}, "teste desligado", False),
        Caso("pytest.mark.skip", {"tests/test_a.py": "import pytest\n\n\n@pytest.mark.skip\ndef test_a():\n    assert 1 == 1\n"}, "teste desligado"),
        Caso("TestMethod com Ignore no MSTest", {"tests/ATests.cs": "class ATests {\n  [TestMethod, Ignore]\n  public void Soma() => Assert.AreEqual(1, 1);\n}\n"}, "teste desligado"),
        Caso("pytest.mark.xfail", {"tests/test_a.py": "import pytest\n\n\n@pytest.mark.xfail\ndef test_a():\n    assert 1 == 1\n"}, "teste desligado"),
        Caso("#[ignore] no Rust", {"src/a.rs": teste_rs("    #[ignore]\n" + ASSERT_RS)}, "teste desligado", base=RUST),
        Caso("Rust sem teste", {"src/a.rs": "pub fn f() {}\n"}, "nao toca nenhum arquivo de teste", base=RUST),
        Caso("Rust com o teste no proprio arquivo", {"src/a.rs": teste_rs(ASSERT_RS)}, "nao toca nenhum|sem nenhum expect", False, base=RUST),
        Caso("teste Rust sem assert", {"src/a.rs": teste_rs("    fn soma() {\n        super::soma();\n    }\n")}, "sem nenhum expect", base=RUST),
        Caso("sleep fora do teste no Rust", {"src/a.rs": "pub fn f() {\n    std::thread::sleep(D);\n}\n\n" + teste_rs(ASSERT_RS)}, "espera por", False, base=RUST),
        Caso("os.Setenv no Go", {"a_test.go": 'package a\n\nfunc TestA(t *testing.T) {\n\tos.Setenv("A", "1")\n\tt.Error("x")\n}\n'}, "estado global"),
        Caso("t.Setenv no Go", {"a_test.go": 'package a\n\nfunc TestA(t *testing.T) {\n\tt.Setenv("A", "1")\n\tt.Error("x")\n}\n'}, "estado global", False),
        Caso("SetEnvironmentVariable sem desfazer", {"tests/ATests.cs": 'class ATests {\n  [Fact]\n  public void A() { Environment.SetEnvironmentVariable("A", "1"); Assert.True(true); }\n}\n'}, "estado global"),
        Caso("pytest.mark.skipif", {"tests/test_a.py": "import pytest\n\n\n@pytest.mark.skipif(True, reason='x')\ndef test_a():\n    assert 1 == 1\n"}, "teste desligado", False),
        Caso("expect comentado", {"a.test.ts": "it('x', () => {\n  // expect(1).toBe(2)\n  expect(1).toBe(1)\n})\n"}, "comentado"),
        Caso("comentario em prosa que comeca com expect", {"a.test.ts": "it('x', () => {\n  // expect the user to exist\n  expect(1).toBe(1)\n})\n"}, "comentado", False),
        Caso("arquivo de teste sem assert", {"a.test.ts": "it('x', () => {\n  soma(1)\n})\n"}, "sem nenhum expect"),
        Caso("ajudante em __tests__ sem assert", {"__tests__/ajuda.ts": "export const cria = () => 1\n"}, "sem nenhum expect", False),
        Caso("teste C# sem assert", {"tests/ATests.cs": "class ATests {\n  [Fact]\n  public void Soma() { new A(); }\n}\n"}, "sem nenhum expect"),
        Caso("teste Go sem assert", {"a_test.go": "package a\n\nfunc TestA(t *testing.T) {\n\tSoma(1)\n}\n"}, "sem nenhum expect"),
        Caso("teste Python sem assert", {"tests/test_a.py": "def test_a():\n    soma(1)\n"}, "sem nenhum expect"),
        Caso("espera com setTimeout", {"a.test.ts": "it('x', async () => {\n  await new Promise((r) => setTimeout(r, 50))\n  expect(1).toBe(1)\n})\n"}, "espera por"),
        Caso("espera com Task.Delay", {"tests/ATests.cs": "class ATests {\n  [Fact]\n  public async Task A() { await Task.Delay(50); Assert.True(true); }\n}\n"}, "espera por"),
        Caso("setTimeout(r, 0) so cede a vez", {"a.test.ts": "it('x', async () => {\n  await new Promise((r) => setTimeout(r, 0))\n  expect(1).toBe(1)\n})\n"}, "espera por", False),
        Caso("describe.skip escolhido por condicao", {"a.test.ts": "const d = process.env.K ? describe : describe.skip\nd('x', () => { it('y', () => expect(1).toBe(1)) })\n"}, "teste desligado", False),
        Caso("asserts num contrato compartilhado (it.layer)", {"a.test.ts": "it.layer(Pg)('com postgres', (it) => {\n  contratoDaLoja(it)\n})\n"}, "sem nenhum expect", False),
        Caso("pytest.skip dentro de if", {"tests/test_a.py": "import pytest\n\n\ndef test_a(api):\n    if not api:\n        pytest.skip('sem api')\n    assert api\n"}, "teste desligado", False),
        Caso("sem espera", TESTE_OK, "espera por", False),
        Caso("process.env sem limpar", {"a.test.ts": "process.env.API_URL = 'x'\nit('x', () => { expect(1).toBe(1) })\n"}, "estado global"),
        Caso("process.env com afterEach", {"a.test.ts": "process.env.API_URL = 'x'\nafterEach(() => {})\nit('x', () => { expect(1).toBe(1) })\n"}, "estado global", False),
        Caso("teste apagado sozinho", {"src/a.test.ts": None}, "teste apagado", base={**N22, **OK_TS, **TESTE_OK}),
        Caso("teste apagado junto com o codigo", {"src/a.test.ts": None, "src/a.ts": None}, "teste apagado|nao toca nenhum", False, base={**N22, **OK_TS, **TESTE_OK}),
    ],
    "CONFIG": [
        Caso("variavel nova fora do modelo", {"src/a.ts": "const u = process.env.FILA_URL\n"}, "env.template", base={**N22, ".env.template": "PORTA=1\n"}),
        Caso("variavel nova no modelo", {"src/a.ts": "const u = process.env.FILA_URL\n", ".env.template": "PORTA=1\nFILA_URL=\n"}, "env.template", False, base={**N22, ".env.template": "PORTA=1\n"}),
        Caso("variavel que a base ja lia", {"src/b.ts": "const u = process.env.FILA_URL\n"}, "env.template", False, base={**N22, ".env.template": "PORTA=1\n", "src/a.ts": "const v = process.env.FILA_URL\n"}),
        Caso("repositorio sem modelo de env", {"src/a.ts": "const u = process.env.FILA_URL\n"}, "env.template", False, base=N22),
        Caso("NODE_ENV nao precisa de modelo", {"src/a.ts": "const u = process.env.NODE_ENV\n"}, "env.template", False, base={**N22, ".env.template": "PORTA=1\n"}),
        Caso("chave nova so no dev.yaml (CHAVE: valor)", {".deploy/values/dev.yaml": "env:\n  API_URL: a\n  API_NOVA: b\n"}, "nao tem: .*API_NOVA",
             base={".deploy/values/dev.yaml": "env:\n  API_URL: a\n", ".deploy/values/prd.yaml": "env:\n  API_URL: a\n"}),
        Caso("chave nova so no dev.yaml (- name:)", {".deploy/values/dev.yaml": "customEnvs:\n  - name: API_URL\n    value: a\n  - name: API_NOVA\n    value: b\n"}, "nao tem: .*API_NOVA",
             base={f".deploy/values/{a}.yaml": "customEnvs:\n  - name: API_URL\n    value: a\n" for a in ("dev", "prd")}),
        Caso("chave nova em todos", {f".deploy/values/{a}.yaml": "customEnvs:\n  - name: API_NOVA\n    value: b\n" for a in ("dev", "prd")}, "nao tem", False,
             base={f".deploy/values/{a}.yaml": "customEnvs: []\n" for a in ("dev", "prd")}),
        Caso("ambiente em pasta (dev/api.yaml x prd/api.yaml)", {".deploy/values/dev/api.yaml": "env:\n  - name: API_NOVA\n    value: b\n"}, "nao tem: .*API_NOVA",
             base={f".deploy/values/{a}/api.yaml": "env: []\n" for a in ("dev", "prd")}),
        Caso("diferenca antiga, diff nao mexe em config", OK_TS, "nao tem:", False,
             base={**N22, ".deploy/values/dev.yaml": "env:\n  API_URL: a\n  SO_DEV_X: b\n", ".deploy/values/prd.yaml": "env:\n  API_URL: a\n"}),
        Caso("chave de appsettings que ninguem le", {"src/appsettings.json": '{ "Limite": { "Usado": 1, "Morto": 5 } }\n'}, "nenhum codigo le.*",
             base={"src/Limite.cs": "public class App { public LimiteSettings Limite { get; set; } }\npublic class LimiteSettings\n{\n    public int Usado { get; set; }\n    public int Morto { get; set; }\n}\n",
                   "src/Le.cs": "public class Le { public int Soma(App a) => a.Limite.Usado; }\n", "src/appsettings.json": '{ "Limite": { "Usado": 1 } }\n'}, diz=r"src/appsettings\.json  Limite:Morto"),
        Caso("chave de appsettings com leitor", {"src/appsettings.json": '{ "Limite": { "Usado": 2 } }\n'}, "nenhum codigo le", False,
             base={"src/Limite.cs": "public class App { public LimiteSettings Limite { get; set; } }\npublic class LimiteSettings\n{\n    public int Usado { get; set; }\n}\n",
                   "src/Le.cs": "public class Le { public int Soma(App a) => a.Limite.Usado; }\n", "src/appsettings.json": '{ "Limite": { "Usado": 1 } }\n'}),
        Caso("flag ligada em prd", {".deploy/values/prd.yaml": "env:\n  LOGIN_ENABLED: true\n"}, "LIGADA"),
        Caso("flag ligada em prd (- name:)", {".deploy/values/prd.yaml": "customEnvs:\n  - name: LOGIN_ENABLED\n    value: \"true\"\n"}, "LIGADA"),
        Caso("flag ligada em appsettings.Production", {"appsettings.Production.json": '{\n  "LoginEnabled": true\n}\n'}, "LIGADA"),
        Caso("flag ligada em dev", {".deploy/values/dev.yaml": "env:\n  LOGIN_ENABLED: true\n"}, "LIGADA", False),
        Caso("'produto' no caminho nao e producao", {".deploy/values/hml-produto.yaml": "env:\n  LOGIN_ENABLED: true\n"}, "LIGADA", False),
    ],
    "TAMANHO": [
        Caso("arquivo com cabecalho DO NOT EDIT nao conta", {"api.go": "// Code generated by x. DO NOT EDIT.\n" + "var A = 1\n" * 500}, "acima de 400 linhas", False),
        Caso("401 linhas", {"a.md": "linha\n" * 401}, "acima de 400 linhas"),
        Caso("400 linhas", {"a.md": "linha\n" * 400}, "acima de 400 linhas", False),
        Caso("lock grande nao conta", {"package-lock.json": '{"a": 1,\n' + '"b": 1,\n' * 900 + '"c": 1}\n'}, "acima de 400 linhas", False),
        Caso("arquivo novo fora de commit conta", {"a.md": "x\n"}, "acima de 400 linhas", suja={"b.md": "linha\n" * 500}),
        Caso("21 arquivos", {f"d/{i}.md": "x\n" for i in range(21)}, "acima de 20 arquivos"),
        Caso("20 arquivos", {f"d/{i}.md": "x\n" for i in range(20)}, "acima de 20 arquivos", False),
        Caso("51 commits", {"a.md": "0\n"}, "acima de 50 commits", etapas=[(f"docs: passo {i}", {"a.md": f"{i}\n"}) for i in range(1, 51)]),
        Caso("201 commits: reprova sem ler o diff", {"a.md": "0\n"}, "base errada", saida=1,
             etapas=[(f"docs: passo {i}", {"a.md": f"{i}\n"}) for i in range(1, 201)]),
        Caso("so commitado: arquivo solto nao conta", {"a.md": "x\n"}, "acima de 400 linhas", False, suja={"b.md": "linha\n" * 500}, ambiente={"SO_COMMITADO": "1"}),
        Caso("risco pelo caminho", {"src/auth/login.ts": "export const a = 1\n"}, "nada", False, base=N22, diz=r"risco: arriscada \(src/auth/login\.ts\)"),
        Caso("teste e documento nao contam como risco", {"src/auth/login.test.ts": TESTE_OK["src/a.test.ts"], "docs/token.md": "x\n"}, "nada", False, base=N22, diz="risco: pequena"),
        Caso("risco normal pelo tamanho", {"a.js": "export const a = 1\n" * 31}, "nada", False, diz="risco: normal"),
        Caso("so codigo conta no tamanho", {"a.js": "export const a = 1\n" * 30, "b.md": "linha\n" * 200}, "nada", False, diz="risco: pequena"),
        Caso("mudanca so em sujeira de binario", {"a.bin": b"\x00\x01" * 900}, "acima", False),
    ],
    "SOBRAS": [
        Caso("debug: true", {"src/db.js": "module.exports = { debug: true }\n"}, "debug ligado", base=N22),
        Caso("DEBUG = True no Python", {"settings.py": "DEBUG = True\n"}, "debug ligado"),
        Caso("debug: true em comentario", {"src/db.js": "// debug: true so em dev\nconst v = 1\n"}, "debug ligado", False, base=N22),
        Caso("debug: true dentro de teste", {"src/db.test.js": "it('x', () => {\n  expect(cria({ debug: true })).toBe(1)\n})\n"}, "debug ligado", False, base=N22),
        Caso("debug: true antigo", {"src/db.js": "const a = { debug: true }\nconst b = 2\n"}, "debug ligado", False,
             base={**N22, "src/db.js": "const a = { debug: true }\n"}),
        Caso("console.log novo", {"src/a.js": "const a = 1\nconsole.log(a)\n"}, "console", base=N22),
        Caso("console.log antigo", {"src/a.js": "console.log(1)\nconst b = 2\n"}, "console", False, base={**N22, "src/a.js": "console.log(1)\n"}),
        Caso("console.log em scripts/", {"scripts/roda.js": "console.log(1)\n"}, "console", False, base=N22),
        Caso("Console.WriteLine no C#", {"src/A.cs": "class A { void B() { Console.WriteLine(1); } }\n"}, "console"),
        Caso("print no Python", {"app/a.py": "def f():\n    print(1)\n"}, "console"),
        Caso("print em script com __main__", {"app/a.py": "if __name__ == '__main__':\n    print(1)\n"}, "console", False),
        Caso("fmt.Println no Go", {"svc/a.go": "package a\n\nfunc B() {\n\tfmt.Println(1)\n}\n"}, "console"),
        Caso("debugger esquecido", {"src/a.js": "function f() {\n  debugger\n}\n"}, "depurador", base=N22),
        Caso("breakpoint() esquecido", {"app/a.py": "def f():\n    breakpoint()\n"}, "depurador"),
        Caso("dbg! esquecido", {"src/a.rs": "fn f() {\n    dbg!(1);\n}\n"}, "depurador", base=RUST),
        Caso("todo! esquecido", {"src/a.rs": "fn f() {\n    todo!()\n}\n"}, "por fazer", base=RUST),
        Caso("println! no Rust", {"src/a.rs": 'fn f() {\n    println!("x");\n}\n'}, "console", base=RUST),
        Caso("println! no main.rs", {"src/main.rs": 'fn main() {\n    println!("x");\n}\n'}, "console", False, base=RUST),
        Caso("panic no Go", {"svc/a.go": 'package a\n\nfunc B() {\n\tpanic("x")\n}\n'}, "panic novo"),
        Caso("aviso do compilador desligado no C#", {"src/A.cs": "#pragma warning disable CS8618\nclass A { }\n"}, "aviso do compilador"),
        Caso("print comentado no Python", {"app/a.py": "def f():\n    # print(1)\n    return 1\n"}, "console", False),
        Caso("TODO novo", {"src/a.js": "// TODO: arrumar\nconst a = 1\n"}, "TODO", base=N22),
        Caso("TODO em portugues no comentario", {"src/a.js": "// baixava TODO o historico\nconst a = 1\n"}, "TODO", False, base=N22),
        Caso("palavra TODOS em string", {"src/a.js": "const filtro = 'TODOS'\n"}, "TODO", False, base=N22),
        Caso("plano commitado", {"docs/superpowers/plans/x.md": "# plano\n"}, "plano de execucao"),
        Caso("plano apagado", {"docs/superpowers/plans/x.md": None}, "plano de execucao", False, base={"docs/superpowers/plans/x.md": "# plano\n"}),
        Caso("PLANOS no nome de codigo", {"src/PLANOS_TIPOS.ts": "export const PLANOS = ['a']\n"}, "plano de execucao", False, base=N22),
        Caso("new Error(e.message)", {"src/a.js": "try { f() } catch (e) { throw new Error(e.message) }\n"}, "stack|causa original", base=N22),
        Caso("new Error com cause", {"src/a.js": "try { f() } catch (e) { throw new Error('x', { cause: e }) }\n"}, "stack|causa original", False, base=N22),
        Caso("throw ex; no C#", {"src/A.cs": "class A { void B() { try { C(); } catch (Exception ex) { throw ex; } } }\n"}, "causa original"),
        Caso("throw; no C#", {"src/A.cs": "class A { void B() { try { C(); } catch (Exception ex) { throw; } } }\n"}, "causa original", False),
        Caso("%v com err no Go", {"svc/a.go": 'package a\n\nfunc B() error {\n\treturn fmt.Errorf("le: %v", err)\n}\n'}, "causa original"),
        Caso("%w com err no Go", {"svc/a.go": 'package a\n\nfunc B() error {\n\treturn fmt.Errorf("le: %w", err)\n}\n'}, "causa original", False),
    ],
    "SEGREDO": [
        Caso("password = 'valor'", {"src/a.js": f"const password = '{SENHA}'\n"}, "credencial", base=N22),
        Caso("chave em JSON", {"config/app.json": f'{{\n  "password": "{SENHA}"\n}}\n'}, "credencial"),
        Caso("token := no Go", {"svc/a.go": f'package a\n\nfunc B() {{\n\ttoken := "{SENHA}"\n}}\n'}, "credencial"),
        Caso("const token: string no TS", {"src/a.ts": f"const token: string = '{SENHA}'\n"}, "credencial", base=N22),
        Caso("senha sem aspas em yaml", {"config/a.yaml": f"db:\n  password: {SENHA}\n"}, "credencial"),
        Caso("- name: X_TOKEN / value: valor", {".deploy/values/dev.yaml": f"customEnvs:\n  - name: API_TOKEN\n    value: {SENHA}\n"}, "credencial"),
        Caso("Password= em connection string", {"appsettings.json": f'{{\n  "Db": "Server=db.x.com;User=sa;Password={SENHA};"\n}}\n'}, "credencial"),
        Caso("chave AWS solta", {"src/a.js": f"const id = '{CHAVE}'\n"}, "credencial", base=N22),
        Caso("arquivo novo fora de commit", {"a.md": "x\n"}, "credencial", suja={"src/a.js": f"const password = '{SENHA}'\n"}),
        Caso("segredo commitado e apagado no commit seguinte", {"src/a.js": f"const password = '{SENHA}'\n"}, "credencial", base=N22,
             etapas=[("fix: tira", {"src/a.js": "const password = process.env.DB\n"})]),
        Caso("variavel de CI", {".gitlab-ci.yml": "deploy:\n  token: $SONAR_TOKEN_99\n"}, "credencial", False),
        Caso("exemplo em bloco de documentacao", {"src/a.js": f"/**\n * {{ \"apiKey\": \"{SENHA}\" }}\n */\nconst a = 1\n"}, "credencial", False, base=N22),
        Caso("senha de .env.example", {".env.example": f"DB_PASSWORD={SENHA}\n"}, "credencial", False),
        Caso("process.env", {"src/a.js": "const password = process.env.DB_PASSWORD_LONGO\n"}, "credencial", False, base=N22),
        Caso("rotulo de formulario", {"src/a.js": "const textos = { password: 'Digite sua senha aqui' }\n"}, "credencial", False, base=N22),
        Caso("chave de traducao", {"src/a.js": "const textos = { token: 'auth.errors.token_expired' }\n"}, "credencial", False, base=N22),
        Caso("credencial falsa em teste", {"src/a.test.js": f"const password = '{SENHA}'\nit('x', () => {{ expect(1).toBe(1) }})\n"}, "credencial", False, base=N22),
    ],
    "DESENHO": [
        Caso("formatador quebrou a linha: `!` antigo nao e novo", {"src/a.ts": "export const f = (r: R) =>\n  envia(\n    r.token!,\n    r.id,\n  )\n"}, "non-null", False,
             base={**N22, "src/a.ts": "export const f = (r: R) => envia(r.token!, r.id)\n"}),
        Caso("formatador quebrou a linha: any antigo nao e novo", {"src/a.ts": "export const f = (\n  a: any,\n  b: string,\n) => a\n"}, "tipo `any`", False,
             base={**N22, "src/a.ts": "export const f = (a: any, b: string) => a\n"}),
        Caso("segundo `!` igual ao antigo e novo", {"src/a.ts": "export const f = (r: R) => envia(r.token!, r.id)\nexport const g = (r: R) =>\n  recebe(\n    r.token!,\n  )\n"}, "non-null",
             base={**N22, "src/a.ts": "export const f = (r: R) => envia(r.token!, r.id)\n"}),
        Caso("any trocado de parametro e novo", {"src/a.ts": "export const f = (a: string, b: any) => a\n"}, "tipo `any`",
             base={**N22, "src/a.ts": "export const f = (a: any, b: string) => a\n"}),
        Caso("console.log antigo so mudou de recuo", {"src/a.js": "if (ligado) {\n  console.log(1)\n}\n"}, "console", False,
             base={**N22, "src/a.js": "console.log(1)\n"}),
        Caso("C#: espera sincrona", {"src/A.cs": cs("        var a = B().GetAwaiter().GetResult();\n")}, "sync-over-async"),
        Caso("C#: catch vazio", {"src/A.cs": cs("        try { B(); } catch (Exception) { }\n")}, "catch vazio"),
        Caso("C#: catch vazio so em texto verbatim", {"src/A.cs": cs('        var a = @"c:\\";\n        var b = "catch { }";\n')}, "catch vazio", False),
        Caso("C#: chave em texto cru nao fecha o metodo", {"src/A.cs": cs('        var a = """\n            } catch { }\n            """;\n        B().Wait();\n')}, "catch vazio", False),
        Caso("C#: consulta que grava", {"src/A.cs": "public class A\n{\n    public User GetUser(string id)\n    {\n        _repo.Save(id);\n        return null;\n    }\n}\n"}, "CQS"),
        Caso("C#: await dentro do laco", {"src/A.cs": cs("        foreach (var id in ids)\n        {\n            await B(id);\n        }\n")}, r"I/O dentro de la"),
        Caso("C#: await depois do laco", {"src/A.cs": cs("        foreach (var id in ids)\n        {\n            C(id);\n        }\n        await B();\n")}, r"I/O dentro de la", False),
        Caso("C#: await no cabecalho do laco le um fluxo", {"src/A.cs": cs("        while (await leitor.ReadAsync())\n        {\n            C(leitor);\n        }\n")}, r"I/O dentro de la", False),
        Caso("C#: espera sincrona antiga", {"src/A.cs": cs("        var a = B().GetAwaiter().GetResult();\n        C();\n")}, "sync-over-async", False,
             base={"src/A.cs": cs("        var a = B().GetAwaiter().GetResult();\n")}),
        Caso("Go: erro descartado", {"a.go": 'package a\n\nfunc B() {\n\tv, _ := strconv.Atoi("1")\n}\n'}, "erro descartado", base=GO),
        Caso("Go: cliente sem timeout em comentario", {"a.go": "package a\n\n// http.Get(x) prende a goroutine\nfunc B() {}\n"}, "sem timeout", False, base=GO),
        Caso("Rust: unwrap em producao", {"src/a.rs": "pub fn f() -> u8 {\n    g().unwrap()\n}\n"}, "unwrap", base=RUST),
        Caso("Rust: unwrap no teste do proprio arquivo", {"src/a.rs": teste_rs("    fn soma() {\n        assert_eq!(g().unwrap(), 1);\n    }\n")}, "unwrap", False, base=RUST),
        Caso("Rust: lifetime nao abre literal", {"src/a.rs": "pub fn f<'a>(x: &'a str) -> &'a str {\n    static mut A: u8 = 0;\n    x\n}\n"}, "static mut", base=RUST),
        Caso("Rust: funcao longa com generico aninhado", {"src/a.rs": "pub fn f<T: Into<Option<u8>>>(a: T) -> impl Iterator<Item = u8> {\n" + "    g();\n" * 45 + "}\n"}, "linhas", base=RUST),
        Caso("Rust: self nao conta como parametro", {"src/a.rs": "impl A {\n    pub fn f(&self, a: u8, b: u8, c: u8) {\n        g();\n    }\n}\n"}, "param", False, base=RUST),
        Caso("funcao nova passa do limite de complexidade", {"src/a.ts": decide("taxa", 16)}, "FALHOU.*complexidade 16", base=N22, saida=1),
        Caso("funcao nova no limite de complexidade", {"src/a.ts": decide("taxa", 15)}, "complexidade", False, base=N22),
        Caso("funcao ja complexa ganha um ramo", {"src/a.ts": decide("taxa", 20, RAMO)}, "FALHOU.*complexidade 23, era 20", base={**N22, "src/a.ts": decide("taxa", 20)}),
        Caso("funcao ja complexa ganha so uma guarda", {"src/a.ts": decide("taxa", 20, GUARDA)}, "complexidade", False, base={**N22, "src/a.ts": decide("taxa", 20)}),
        Caso("funcao complexa que o diff nao toca", {"src/a.ts": decide("taxa", 20) + "export const versao = 2\n"}, "complexidade", False, base={**N22, "src/a.ts": decide("taxa", 20)}),
        Caso("motivo escrito no codigo vira aviso", {"src/a.ts": decide("taxa", 16, ATALHO)}, "FALHOU.*complexidade", False, base=N22, diz="ATENCAO.*complexidade 16"),
        Caso("ramo aninhado custa mais que ramo em fila", {"src/a.ts": decide("taxa", 10, RAMO * 2)}, "FALHOU.*complexidade 16", base=N22),
        Caso("mostrar ou nao no React nao e condicao composta", {"src/a.tsx": "export function Tela(p: P) {\n  return <div>" + "{p.a && <A />}" * 20 + "</div>\n}\n"}, "complexidade", False, base=N22),
        Caso("ternario em cadeia se le como else if", {"src/a.tsx": "export function Tela(p: P) {\n  return " + "".join(f"p.e === {n} ? <A{n} /> : (" for n in range(15)) + "null" + ")" * 15 + "\n}\n"}, "complexidade", False, base=N22),
        Caso("ternario dentro de ternario custa mais", {"src/a.tsx": "export function Tela(p: P) {\n  return " + "".join(f"p.e === {n} ? (" for n in range(6)) + "<A />" + ") : null" * 6 + "\n}\n"}, "FALHOU.*complexidade 21", base=N22),
        Caso("funcao no limite ganha so uma guarda", {"src/a.ts": decide("taxa", 15, GUARDA)}, "complexidade", False, base={**N22, "src/a.ts": decide("taxa", 15)}),
        Caso("rota sem nome se compara com ela mesma", {"src/a.ts": "export function rotas(app: App) {\n" + rota("/a", 24) + rota("/b", 30) + "}\n"}, "FALHOU.*complexidade 24, era 20",
             base={**N22, "src/a.ts": "export function rotas(app: App) {\n" + rota("/a", 20) + rota("/b", 30) + "}\n"}),
        Caso("busca que virou laco com let", {"src/a.ts": LACO}, "FALHOU.*laco com let", base={**N22, "src/a.ts": BUSCA}),
        Caso("funcao nova com laco e let", {"src/a.ts": LACO}, "laco com let", False, base=N22),
        Caso("let decidido dentro da propria volta", {"src/a.ts": BUSCA.replace("  return achada?.id\n", "  for (const m of ms) {\n    let cor = 'a'\n    if (m.lida) cor = 'b'\n    pinta(cor)\n  }\n")}, "laco com let", False,
             base={**N22, "src/a.ts": BUSCA}),
        Caso("Python: complexidade", {"a.py": "def taxa(caso):\n" + "".join(f"    if caso == {n} and ok:\n        return {n}\n" for n in range(8)) + "    return 0\n"}, "FALHOU.*complexidade 16"),
        Caso("Python: elif em fila no limite", {"a.py": "def taxa(caso):\n    if caso == 0:\n        return 0\n" + "".join(f"    elif caso == {n}:\n        return {n}\n" for n in range(1, 15))}, "complexidade", False),
        Caso("Python: ternario em cadeia", {"a.py": "def cor(e):\n    return " + "".join(f"{n} if e == {n} else " for n in range(15)) + "0\n"}, "complexidade", False),
        Caso("Go: complexidade", {"a.go": "package a\n\nfunc Taxa(caso int) int {\n" + "".join(f"\tif caso == {n} && ok {{\n\t\treturn {n}\n\t}}\n" for n in range(8)) + "\treturn 0\n}\n"}, "FALHOU.*complexidade 16", base=GO),
        Caso("C#: guarda sem chave tambem conta", {"src/A.cs": cs("".join(f"        if (ids.Count == {n}) return;\n" for n in range(16)))}, "FALHOU.*complexidade 16"),
        Caso("Rust: quatro parametros", {"src/a.rs": "pub fn f(a: u8, b: u8, c: u8, d: u8) {\n    g();\n}\n"}, "param", base=RUST),
    ],
    "ARQUIVO": [
        Caso("espaco no nome: any passa pelo desenho", {"src/meu arquivo.ts": "export const f = (a: any) => a\n"}, "tipo `any`", base=N22),
        Caso("acento no nome: debug ligado", {"src/configuração.js": "module.exports = { debug: true }\n"}, "debug ligado", base=N22),
        Caso("gate chamado de uma subpasta", {"api/src/db.js": "module.exports = { debug: true }\n"}, "debug ligado", base={**N22, "api/x.md": "x\n"}, pasta="api"),
        Caso("renomeado: any antigo nao e novo", {}, "tipo `any`", False,
             base={**N22, "src/velho.ts": "export const f = (a: any) => a\n" + "export const g = 1\n" * 9}, renomeia={"src/velho.ts": "src/novo.ts"}),
        Caso("renomeado: console.log antigo nao e novo", {}, "console", False,
             base={**N22, "src/velho.js": "console.log(1)\n" + "exports.g = 1\n" * 9}, renomeia={"src/velho.js": "src/novo.js"}),
        Caso("CRLF no blob: any novo", {"src/a.ts": b"export const a = 1\r\nexport const f = (x: any) => x\r\n"}, "tipo `any`",
             base={**N22, "src/a.ts": b"export const a = 1\r\n"}),
        Caso("CRLF no blob: debug ligado", {"src/a.js": b"const a = 1\r\nconst b = { debug: true }\r\n"}, "debug ligado", base={**N22, "src/a.js": b"const a = 1\r\n"}),
        Caso("arquivo apagado nao quebra", {"src/a.js": None}, "FALHOU", False, base={**N22, "src/a.js": "const a = 1\n"}, saida=0),
        Caso("linha que comeca com ++ b/", {"src/a.js": "++ b/x.js\nconst b = { debug: true }\n"}, "debug ligado", base=N22),
        Caso("linha de 400 mil colunas nao trava", {"src/a.js": "const d = '" + "#/a_1" * 80000 + "'\nconst b = { debug: true }\n"}, "debug ligado", base=N22),
        Caso("sem base pedida usa a main", {"a.md": "x\n"}, "FALHOU", False, diz="base: origin/main ", remotas=("main", "master")),
        Caso("so com master usa a master", {"a.md": "x\n"}, "FALHOU", False, diz="base: origin/master ", remotas=("master",)),
        Caso("base inexistente sai com 2", {"a.md": "x\n"}, "FALHOU", False, argumento="origin/nada", saida=2),
        Caso("limpo sai com 0", {"a.md": "x\n"}, "FALHOU|ATENCAO", False, saida=0),
        Caso("falha sai com 1", {"src/a.js": "const b = { debug: true }\n"}, "debug ligado", base=N22, saida=1),
        Caso("local da falha na linha recuada que o hook repassa", {"src/a.js": "const b = { debug: true }\n"}, r"^ {10,}src/a\.js:1 ", base=N22),
    ],
    "MENCAO": [
        Caso("coautoria no commit", {"a.md": "x\n"}, "cita IA", mensagem=f"feat: muda\n\n{COAUTOR}"),
        Caso("coautor humano", {"a.md": "x\n"}, "cita IA", False, mensagem="feat: muda\n\nCo-Authored-By: Ana <ana@x.com>"),
        Caso("mencao no titulo do commit", {"a.md": "x\n"}, "cita IA", mensagem=f"docs: ajusta regra do {IA}"),
        Caso("branch com o nome", {"a.md": "x\n"}, "cita IA", branch=IA.lower() + "/ajuste"),
        Caso("guia da ferramenta novo", {IA.upper() + ".md": "# regras\n"}, "cita IA"),
        Caso("linha nova com assinatura", {"README.md": f"# x\n\nGenerated with {IA} Code\n"}, "cita IA"),
        Caso("comentario de codigo com mencao", {"src/a.js": f"// sugerido pelo {IA}\nconst a = 1\n"}, "cita IA", base=N22),
        Caso("SDK importado em codigo", {"src/a.ts": "import Sdk from '@" + "anthropic-ai/sdk'\n"}, "cita IA", False, base=N22),
        Caso("mencao antiga nao acusa", {"README.md": f"{IA}\nnova linha\n"}, "cita IA", False, base={"README.md": f"{IA}\n"}),
        Caso("palavra parecida", {"src/a.js": "// cursor da paginacao e claudia\nconst a = 1\n"}, "cita IA", False, base=N22),
        Caso("diz qual trecho", {"a.md": "x\n"}, r"^ {10,}\[assunto\]", mensagem=f"docs: ajusta regra do {IA}"),
    ],
}


def git(pasta, *args):
    subprocess.run(["git", "-c", "core.autocrlf=false", "-c", "core.hooksPath=", "-c", "commit.gpgsign=false", "-c", "core.excludesFile=/dev/null", *args],
                   cwd=pasta, check=True, capture_output=True)


def escreve(pasta, arquivos):
    for nome, conteudo in arquivos.items():
        destino = Path(pasta, nome)
        if conteudo is None:
            destino.unlink()
            continue
        destino.parent.mkdir(parents=True, exist_ok=True)
        destino.write_bytes(conteudo if isinstance(conteudo, bytes) else conteudo.encode())


def monta(caso, pasta):
    git(pasta, "init", "-q", "-b", "main")
    for chave, valor in (("user.name", "Teste"), ("user.email", "teste@local"), ("core.autocrlf", "false")):
        git(pasta, "config", chave, valor)
    escreve(pasta, {"LEIA.md": "base\n", **caso.base})
    git(pasta, "add", "-A")
    git(pasta, "commit", "-qm", "chore: base")
    for remota in caso.remotas:
        git(pasta, "update-ref", f"refs/remotes/origin/{remota}", "HEAD")
    git(pasta, "switch", "-qc", caso.branch)
    for velho, novo in caso.renomeia.items():
        git(pasta, "mv", velho, novo)
    for mensagem, muda in [(caso.mensagem, caso.muda), *caso.etapas]:
        escreve(pasta, muda)
        git(pasta, "add", "-A")
        git(pasta, "commit", "-qm", mensagem)
    escreve(pasta, caso.suja)


def roda(gate, caso, pasta):
    motor = [BASH] if gate.suffix == ".sh" else [sys.executable]
    processo = subprocess.run([*motor, str(gate), *([caso.argumento] if caso.argumento else [])],
                              cwd=Path(pasta, caso.pasta), capture_output=True, timeout=120, env={**os.environ, **caso.ambiente})
    texto = re.sub(r"\x1b\[\d+m", "", (processo.stdout + processo.stderr).decode("utf-8", "replace"))
    recuada = caso.regra.startswith("^ ")
    acusacoes = [l for l in texto.splitlines() if re.match(r"\s{10,}" if recuada else r"\s+(FALHOU|ATENCAO)", l)]
    return processo.returncode, acusacoes, texto


def confere(caso, gate, pasta):
    codigo, acusacoes, texto = roda(gate, caso, pasta)
    if any(sinal in texto for sinal in ("Traceback", "command not found", "o gate quebrou")):
        return False, texto[-900:]
    acusou = any(re.search(caso.regra, l) for l in acusacoes)
    certo = acusou == caso.deve and caso.saida in (None, codigo) and bool(re.search(caso.diz, texto))
    return certo, f"saida {codigo}; " + (" | ".join(l.strip() for l in acusacoes) or "nada acusado")


def testa(item, gates):
    bloco, caso = item
    with tempfile.TemporaryDirectory(prefix="gate-", ignore_cleanup_errors=True) as pasta:
        monta(caso, pasta)
        return bloco, caso, [confere(caso, gate, pasta) for gate in gates]


def mostra(bloco, caso, conferidos):
    marcas = "  ".join("passou" if certo else "ERROU " for certo, _ in conferidos)
    print(f"{marcas}  {bloco:<8} {'acusa ' if caso.deve else 'cala  '} {caso.nome}", flush=True)
    if not conferidos[-1][0]:
        print(f"          {conferidos[-1][1]}")


def main(argumentos):
    sys.stdout.reconfigure(encoding="utf-8")
    comparando = argumentos[:1] == ["--compara"]
    gates = [AQUI / "antigo.sh", AQUI / "check.py"] if comparando else [AQUI / (argumentos or ["check.py"])[0]]
    filtro = argumentos[1] if len(argumentos) > 1 else ""
    itens = [(b, c) for b, casos in CASOS.items() for c in casos if filtro in b + " " + c.nome]
    with ThreadPoolExecutor(8) as grupo:
        futuros = grupo.map(lambda item: testa(item, gates), itens)
        resultados = []
        for resultado in futuros:
            resultados.append(resultado)
            mostra(*resultado)
    placar = [sum(r[2][i][0] for r in resultados) for i in range(len(gates))]
    print("\n" + "   ".join(f"{g.name}: {p}/{len(resultados)}" for g, p in zip(gates, placar)))
    return 0 if placar[-1] == len(resultados) else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
