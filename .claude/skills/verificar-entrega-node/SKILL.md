---
name: verificar-entrega-node
description: Regras de JS, TS e PHP do front legado no verificar-entrega: sintaxe acima do Node do destino, teste desligado, console.log, stack perdido e o desenho completo. Leia quando um achado de Node precisar de explicação ou ao criar regra nova.
disable-model-invocation: true
---

# Verificar entrega: Node

O `verificar-entrega` carrega estas regras sozinho quando o diff tem a linguagem. Boas práticas estão na skill `typescript`. Para rodar:

```bash
bash ~/.claude/skills/verificar-entrega/scripts/check.sh [base]
```

Arquivos deste módulo: `.js .jsx .ts .tsx .mjs .cjs`, e `.php .phtml` do front legado (o
`desenho.py` compartilhado sabe ler PHP e os padrões de incidente dele são de lá). Teste é
`*.test.*`, `*.spec.*` ou `__tests__/`.

## RUNTIME

Versão do destino, nesta ordem: `engines.node` do `package.json`, `.nvmrc`, `.node-version`, `FROM node:` do Dockerfile, tag `node:` em `.deploy/`. O gate procura no diff o que passa dela:

| Recurso | Exige |
|---|---|
| `??`, `?.` (só em JS: TS passa por transpilador) | Node 14 |
| `crypto.randomUUID()` | Node 14.17 |
| `.replaceAll()`, `\|\|=`, `&&=`, `??=` | Node 15 |
| `.at(-1)`, `Object.hasOwn()` | Node 16.6 e 16.9 |
| `structuredClone()`, `.findLast()` | Node 17 e 18 |
| `.toSorted()`, `Object.groupBy()`, `Promise.withResolvers()` | Node 20, 21 e 22 |

Por que existe: `??` em Node 12 é `SyntaxError` no boot do módulo, não aviso. O serviço nem sobe.

Se o gate não achar a versão, ele avisa e **você tem que descobrir e anotar**. Rodar `node --check` com a versão local não prova nada se produção roda outra.

## TESTE

| Achado | Nível | Por quê |
|---|---|---|
| `.skip`, `.only`, `xit`, `xdescribe` | FALHOU | teste desligado passa no CI e cria confiança falsa |
| `// expect`, `// assert` | FALHOU | idem, com a aparência de teste |
| arquivo de teste sem `expect`/`assert` | FALHOU | teste que não afirma nada |
| `setTimeout` como espera | ATENÇÃO | instável sob carga; use `vi.waitFor`/`waitFor` |
| `process.env.X =` ou patch de `require` sem `afterAll`/`afterEach` | ATENÇÃO | vaza entre suítes |
| código no diff sem nenhum teste tocado | ATENÇÃO | |

## SOBRAS

`console.log`/`console.debug` novo (use o logger estruturado) e `new Error(err.message)`, que
perde o stack original (use `throw error` ou `{ cause }`).

## DESENHO

Roda o `desenho.py` do `verificar-entrega` inteiro. A explicação de cada eixo e a calibração estão no `REFERENCIA.md` dele.

## Regra nova

1. Versão, teste, config ou sobra: na tabela da linguagem, no `verificar-entrega/scripts/check.py`. Desenho: no `desenho.py` do `verificar-entrega`.
2. Um caso que acusa e um que cala no `test_check.py`. Se for defeito comum da linguagem, ponha também no `bateria/fixture_node.sh` com a frase esperada no `rodar.sh`.
3. Rode os dois, na pasta `verificar-entrega/scripts`: `python test_check.py` e `bash bateria/rodar.sh node`.
