---
name: verificar-entrega-python
description: Regras de Python do verificar-entrega: sintaxe acima do requires-python, skip e sleep em teste, breakpoint e print esquecidos e o desenho com AST real. Leia quando um achado de Python precisar de explicação ou ao criar regra nova.
disable-model-invocation: true
---

# Verificar entrega: Python

O `verificar-entrega` carrega estas regras sozinho quando o diff tem a linguagem. Boas práticas estão na skill `python`. Para rodar:

```bash
bash ~/.claude/skills/verificar-entrega/scripts/check.sh [base]
```

Arquivos deste módulo: `.py .pyi`. Teste é `test_*.py`, `*_test.py`, `conftest.py` ou o que
está em `test/`/`tests/`.

## RUNTIME

Versão do destino, nesta ordem: `requires-python` do `pyproject.toml` (o mínimo), `.python-version`, `FROM python:` do Dockerfile. Acima dela é FALHOU:

- **Sintaxe:** o arquivo é compilado com a gramática do destino. Pega `match`, `except*`, `type X = ...` e generics sem lista mantida à mão.
- **Anotação `X | None`:** exige Python 3.10, a menos que o arquivo tenha `from __future__ import annotations`.
- **Biblioteca:** `tomllib`, `StrEnum`, `asyncio.TaskGroup` e `datetime.UTC` (3.11), `itertools.batched` (3.12).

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
nomes, padrões de incidente, duplicação). A calibração está no `REFERENCIA.md` do
`verificar-entrega`.

## Regra nova

1. Versão, teste, config ou sobra: na tabela da linguagem, no `verificar-entrega/scripts/check.py`. Desenho: no `desenho.py` do `verificar-entrega`, no ramo `python`.
2. Um caso que acusa e um que cala no `test_check.py`. Se for defeito comum da linguagem, ponha também no `bateria/fixture_outras.sh` com a frase esperada no `rodar.sh`.
3. Rode os dois, na pasta `verificar-entrega/scripts`: `python test_check.py` e `bash bateria/rodar.sh python`.
