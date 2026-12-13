---
name: verificar-entrega-node
description: Módulo Node (JS/TS, e PHP do front legado) do gate verificar-entrega. Checa versão de Node do destino contra a sintaxe do diff, teste desligado em Jest/Vitest, console.log, stack perdido, e roda o desenho completo (CQS, tipos, window, exports, padrões de incidente). Não se chama sozinho; use a skill verificar-entrega, que roteia para este módulo quando o diff tem .js/.ts/.php. Leia quando um achado de Node precisar de explicação ou quando for criar ou ajustar uma regra de Node.
---

# Verificar entrega: Node

Módulo carregado pelo roteador `verificar-entrega`. Boas práticas da linguagem, com o porquê de cada regra, estão na skill `typescript`. Rodar o gate é sempre pelo roteador:

```bash
bash ~/.claude/skills/verificar-entrega/scripts/check.sh [base]
```

Arquivos deste módulo: `.js .jsx .ts .tsx .mjs .cjs`, e `.php .phtml` do front legado (o
`desenho.py` compartilhado sabe ler PHP e os padrões de incidente dele são de lá). Teste é
`*.test.*`, `*.spec.*` ou `__tests__/`.

## RUNTIME

Versão do destino, nesta ordem: `engines.node` do `package.json`, `.nvmrc`, `FROM node:` do
Dockerfile, tag `node:` em `.deploy/`. Achando, compara com o Node local e procura no diff
sintaxe e API acima do destino:

| Recurso | Exige |
|---|---|
| `??`, `?.` | Node 14 |
| `crypto.randomUUID()`, `.replaceAll()`, `\|\|=` e `&&=` | Node 15 |
| `Object.hasOwn()`, `structuredClone()`, `.at(-1)` | Node 17 |

Por que existe: `??` em Node 12 é `SyntaxError` no boot do módulo, não warning. O serviço nem
sobe.

Se não achar a versão, o gate avisa e **você tem que descobrir e anotar**. Rodar
`node --check` com a versão local não prova nada se produção roda outra. O jeito
definitivo, quando existir Docker:

```bash
docker run --rm -v "$PWD":/app -w /app node:12.22 \
  sh -c 'for f in $(git diff --name-only origin/master...HEAD | grep "\.js$"); do node --check "$f" || echo "QUEBRA: $f"; done'
```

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

Roda o `desenho.py` compartilhado com todos os eixos: forma, CQS, Big-O, estado mutável e
`window.*`, tipos (`any`, `!`, `as X`), `await` sequencial, `export default` e barrel,
mutação de parâmetro, idempotência de `POST`, nomes, os padrões de incidente e a duplicação
entre arquivos irmãos. A explicação de cada eixo e a calibração estão na Fase 1.1 da skill
`verificar-entrega`.

## Regra nova

1. Escreva a regra no `scripts/modulo.sh` (verificação) ou no `desenho.py` compartilhado
   (desenho).
2. Acrescente o defeito em `verificar-entrega/scripts/bateria/fixture_node.sh` e a frase
   esperada no bloco `node` do `rodar.sh`, junto com um caso negativo.
3. `bash ~/.claude/skills/verificar-entrega/scripts/bateria/rodar.sh node`
