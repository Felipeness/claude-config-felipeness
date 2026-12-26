---
name: python
description: Padrões de Python 3.13 e 3.14 para APIs FastAPI, workers, cálculo e scripts. Use ao escrever, revisar ou corrigir arquivo .py ou pyproject.toml, e ao rodar uv, ruff, pyright, mypy, pytest ou alembic. Cobre tipos estritos, dataclass congelada, pydantic na borda, erro engolido, event loop bloqueado, fuso, Decimal, SQLAlchemy, testes e o check que prova.
---

# Python

Vale junto com `code-quality`. O `pyproject.toml` do repositório manda sobre esta página.
Regra marcada com um código do ruff ou com "pyright" é cobrada pela ferramenta: conserte, não silencie.

## Provar que funciona

```bash
uv run ruff check . && uv run pyright && uv run pytest
```

- Tudo por `uv run`: usa a versão travada no `uv.lock`. O ruff e o pyright globais da máquina são outros e dão outra contagem.
- O check é o do repositório. Se ele usa `mypy`, é `mypy`; se tem catraca de tipos, rode a catraca. Um verificador só por projeto.
- `ruff format` só onde já se usa. Em repositório que não usa, ele reescreve tudo e esconde o diff.
- Não passe `-q` se o `addopts` já tem: o segundo `-q` apaga a linha de resumo. Teste pulado não é verde: rode com `-ra` e leia o motivo.
- Pipe perde o código de saída: `set -o pipefail` antes.
- Dependência nova é `uv add <pacote>` (ou `uv add --dev`), nunca `pip install`. O `uv.lock` vai no commit.

## Versões

- Projeto novo: `requires-python = ">=3.14"`. O que já está em 3.13 fica até alguém pedir.
- O 3.15 saiu em outubro de 2026. Antes de subir, confira se toda dependência com binário tem pacote para ele.
- No 3.14, anotação já é avaliada tarde: não escreva `from __future__ import annotations` em arquivo novo. `uuid.uuid7()` é da biblioteca padrão.
- `except A, B:` sem parênteses só compila no 3.14. Mantenha os parênteses.

## Tipos

- Assinatura completa em toda função. Nunca `Any` (ANN401): o desconhecido é `object`, e você estreita com `isinstance` ou pydantic.
- Nunca `cast` (TID251) nem `# type: ignore` sem código (PGH003). Com código, explique o porquê na mesma linha.
- Valor de domínio é `@dataclass(frozen=True, slots=True)`. Estado fechado é `StrEnum` ou união de dataclasses, nunca par de booleanos.
- `Protocol` só com duas implementações de verdade. Para uma função trocável, receba um `Callable` por parâmetro.
- Constante de módulo que é mapa: `Mapping[...]` com `MappingProxyType`.
- `match` lista todos os casos. Sem `case _`, o pyright estrito acusa o caso novo; precisando do ramo, `assert_never(x)`.

```python
def rotulo(tipo: Tipo) -> str:
    match tipo:
        case Tipo.DATA:
            return "data"
        case Tipo.TEXTO | Tipo.TEXTO_LONGO:
            return "texto"
        case _:
            assert_never(tipo)
```

## Borda e núcleo

- Pydantic na borda: requisição, resposta de fora, variável de ambiente (`pydantic-settings`, com `SecretStr` em segredo). Para dentro vai dataclass já válida.
- O núcleo de cálculo não tem banco, rede nem relógio: a data de hoje entra por argumento.
- Dependência vem por parâmetro com padrão de produção (`sessoes: Callable[[], Session] = Sessao`). O teste passa outra, sem remendar módulo.

## Erros

- `except Exception` só na borda de laço de trabalho, com `log.exception` e destino para o item (BLE001, TRY400). Fora dali, a exceção que você espera, pelo nome.
- Devolver `None`, `[]` ou zero no `except` é esconder defeito: a tela mostra "sem dado" quando o certo era erro. Se é esperado, o tipo de retorno diz isso e o log também.

```python
# Ruim: erro de programação vira "ticker desconhecido"
except Exception:
    ticker = None

# Bom
except AtivoNaoEncontrado:
    ticker = None
```

- Erro traduzido leva `from erro`. Capture ids antes do `rollback()`: depois dele, ler atributo do objeto dispara outra exceção.
- O corpo do `try` tem uma linha ou duas. Try longo pega erro que não era dele.

## Async

- Rota `async def` só com driver async. Com SQLAlchemy síncrono a rota é `def`, e o FastAPI põe numa thread.
- Nada bloqueia o loop: `time.sleep`, `requests`, `subprocess`, leitura grande (ASYNC210, ASYNC251).
- Cálculo acima de uns 200 ms sai do loop com `await asyncio.to_thread(...)`, ou com o executor que o projeto já tem. O ruff não vê isso. Já derrubou `/health` e o deploy junto.
- Paralelo é `asyncio.TaskGroup` com `Semaphore`. Nunca `gather` sobre lista sem teto.
- `create_task` guarda a referência (RUF006), senão o coletor pode matar a tarefa.
- Toda chamada externa leva `timeout` explícito: `httpx`, `urlopen`, `subprocess.run`.

## Tempo e dinheiro

- `datetime.now(UTC)` sempre com fuso. `utcnow()` e `now()` vazio não passam (DTZ003, DTZ005).
- "Hoje" no Brasil é `datetime.now(ZoneInfo("America/Sao_Paulo")).date()`. `date.today()` (DTZ011) num contêiner em UTC vira amanhã às 21h.
- Agendador recebe o fuso explícito. Prazo comparado com coluna do banco usa o relógio do banco (`func.now()`) nas duas pontas.
- Dinheiro é `Decimal` nascido de texto, com `quantize` e arredondamento declarado. `Decimal(0.1)` já nasce errado. `float` só em estatística.

## FastAPI e SQLAlchemy

- Em código novo, `Annotated`: some o alarme B008 e a dependência vira tipo reaproveitável (FAST002).

```python
Banco = Annotated[Session, Depends(sessao)]

@rotas.get("/{caso_id}")
def ler(caso_id: UUID, db: Banco) -> CasoSaida: ...
```

- Rota antiga com `= Depends(...)` fica como está. Trocar todas é outra tarefa.
- SQLAlchemy 2: `select()`, `Mapped[...]`, nunca `query()`. Lista tem `limit`. Relação lida em laço leva `selectinload`.
- Modelo mudou: migration no mesmo commit e `alembic check` limpo. Teste sobe o esquema pela migration, não por `create_all`.

## Log e arquivos

- `log = logging.getLogger(__name__)`, ou o `structlog` do projeto. `print` só em script (T201). Nunca token nem dado pessoal.
- `encoding="utf-8"` em todo `open`, `read_text`, `write_text` e `subprocess.run(text=True)`. No Windows o padrão é outro até o 3.14.
- Caminho com `pathlib`. Gravou caminho no banco? `as_posix()`: a barra do Windows quebra no Linux.

## Testes

- Teste ao lado do código, `calculo_test.py`. Repositório que usa `tests/` continua em `tests/`.
- Quebre o alvo de propósito e veja o teste falhar. Pergunte que implementação errada também passaria: se achar uma, o cenário é pequeno.
- Função A grava e B lê: tem um teste que roda A e B na ordem real, com o `rollback` no meio.
- Postgres de verdade, no banco de teste. Dinheiro e serialização ganham `hypothesis`.
- Serviço pago é bloqueado por fixture `autouse` que esvazia a chave. O teste nunca depende do `.env` da raiz: no CI ele não existe.
- `parametrize` no lugar de teste copiado, e nunca mock do que está sendo testado.

## Configuração que cobra isso

`config/pyproject.toml`, ao lado desta página, para projeto novo: ruff, pyright estrito, pytest estrito e espera de 7 dias para versão recém-publicada.

- Use `extend-select`, nunca `select`: o ruff 0.16 em diante liga 413 regras sozinho, e `select` joga todas fora.
- `strict = true` do pytest precisa da versão 9 e vai em `[tool.pytest]`.
- Projeto com dívida não liga tudo de uma vez: conte os erros de hoje, grave o número e deixe só cair.
