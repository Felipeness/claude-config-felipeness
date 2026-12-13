---
name: verificar-entrega-python
description: Módulo Python do gate verificar-entrega. Checa requires-python, .python-version ou imagem do Dockerfile contra a sintaxe do diff, skip/xfail e sleep em pytest/unittest, breakpoint e print esquecidos, e roda o desenho completo com AST real (CQS, Big-O, estado global, forma). Não se chama sozinho; use a skill verificar-entrega, que roteia para este módulo quando o diff tem .py. Leia quando um achado de Python precisar de explicação ou quando for criar ou ajustar uma regra de Python.
---

# Verificar entrega: Python

Módulo carregado pelo roteador `verificar-entrega`. Boas práticas da linguagem, com o porquê de cada regra, estão na skill `functional-programming`. Rodar o gate é sempre pelo roteador:

```bash
bash ~/.claude/skills/verificar-entrega/scripts/check.sh [base]
```

Arquivos deste módulo: `.py .pyi`. Teste é `test_*.py`, `*_test.py`, `conftest.py` ou o que
está em `test/`/`tests/`.

## RUNTIME

Versão do destino, nesta ordem: `requires-python` do `pyproject.toml` (o mínimo), `.python-version`,
`FROM python:` do Dockerfile.

| Recurso | Exige |
|---|---|
| `match`/`case`, `X \| None` em anotação | Python 3.10 |
| `except*`, `ExceptionGroup`, `tomllib`, `typing.Self` | Python 3.11 |
| `type X = ...`, generics PEP 695 (`def f[T]`), `itertools.batched` | Python 3.12 |

Python local abaixo do destino é ATENÇÃO; sintaxe acima do destino é FALHOU.

## TESTE

| Achado | Nível | Por quê |
|---|---|---|
| `@pytest.mark.skip`, `@pytest.mark.xfail`, `@unittest.skip`, `pytest.skip(` | FALHOU | teste desligado |
| `# assert`, `# self.assert` | FALHOU | assert comentado |
| arquivo com `def test_` sem `assert`, `self.assert*`, `pytest.raises` ou `.assert_called*` | FALHOU | teste que não afirma nada |
| `time.sleep`, `asyncio.sleep` | ATENÇÃO | instável sob carga |
| `os.environ[...] =` | ATENÇÃO | vaza entre testes; use `monkeypatch.setenv` |

`@pytest.mark.skipif` com condição passa: é pular de propósito numa plataforma, não desligar.

## SOBRAS

| Achado | Nível |
|---|---|
| `breakpoint()`, `pdb.set_trace()`, `import pdb` | FALHOU |
| `print(` novo | ATENÇÃO, use `logging` estruturado |
| `raise X(str(e))` | ATENÇÃO, perde a causa; use `raise X(...) from e` |

## DESENHO

Python é a linguagem em que o `desenho.py` compartilhado é mais preciso: usa o `ast` da stdlib
e roda todos os eixos (forma, CQS, Big-O, estado global, mutação de parâmetro, idempotência,
nomes, padrões de incidente, duplicação). A calibração está na Fase 1.1 da skill
`verificar-entrega`.

## Regra nova

1. Verificação no `scripts/modulo.sh`; desenho no `desenho.py` compartilhado, no ramo `python`.
2. Defeito em `verificar-entrega/scripts/bateria/fixture_outras.sh` (bloco `python`) e frase
   esperada no bloco `python` do `rodar.sh`, junto com um caso negativo.
3. `bash ~/.claude/skills/verificar-entrega/scripts/bateria/rodar.sh python`
