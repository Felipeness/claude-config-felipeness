---
name: ralph-implement
description: Autonomous implementation loop with phase orchestration. Works WITH a Jira card OR a free-form description. Implements with TDD, runs extra tests, optimizes perf if needed, hardens security, updates docs, self-reviews, and opens PR. Each phase is a sub-loop with clean context. Input — Jira ticket ID (e.g., PROJ-1234) OR a free-form task description.
---

# Ralph Loop v2 — Implement (Orquestrador Master)

Loop autonomo com **7 fases sequenciais**, agrupadas em tres camadas:

| Camada | Fases | Pergunta que fecha a camada |
|---|---|---|
| **Desempenho e negocio** | implement, test, perf | Entrega a regra de negocio e bate as metricas? |
| **Seguranca** | security | Resiste a entrada maliciosa, acesso indevido e vazamento? |
| **Qualidade** | docs, review | Esta legivel, documentado e dentro dos principios do projeto? |

1. **implement** — Implementar criterios de aceite com TDD
2. **test** — Garantir coverage e testes extras
3. **perf** — Otimizar performance (se houver target)
4. **security** — Fechar a checklist de seguranca do escopo (se houver)
5. **docs** — Atualizar documentacao (se houver gaps)
6. **review** — Self-review com `/code-review --fix` antes do PR
7. **pr** — Abrir PR com resumo completo

Em todas as camadas vale a mesma regra: **toda meta vem com invariantes**. Bater a metrica, fechar um achado de seguranca ou limpar codigo nunca justifica quebrar teste, consistencia de dado ou regra de negocio.

## Input — dois modos

O runner aceita qualquer identificador como `--task-id`. Detecte o modo pelo input:

| | **Modo Jira** | **Modo Freeform (sem card)** |
|---|---|---|
| Trigger | Input casa `^[A-Z]+-\d+$` (ex: `PROJ-1234`) ou URL do Jira | Qualquer outra descricao livre |
| `TASK_ID` | `PROJ-1234` | slug kebab-case (ex: `add-csv-export`) |
| Criterios de aceite | Extraidos do card | **Definidos com o usuario ANTES de lançar** (gate abaixo) |
| Branch | `feat/PROJ-1234-descricao-curta` | `feat/add-csv-export` |
| Commit | `feat(PROJ-1234): descricao` | `feat: descricao` (sem scope) |
| Titulo do PR | `feat(PROJ-1234): titulo` | `feat: titulo` |
| Linha Jira no PR | `Jira: https://empresa.atlassian.net/browse/PROJ-1234` | `Jira: N/A (freeform)` |

> Daqui pra frente, `<TASK_ID>` = ticket OU slug, e `<SCOPE>` = `(PROJ-1234)` no modo Jira ou **vazio** no freeform. Sempre respeite as convencoes de commit/branch da CLAUDE.md (hook valida).

## Arquitetura

Este skill usa o **loop externo com fases** (ralph-runner.js):
- Primeira iteracao roda AQUI (Claude interativo) — tem acesso a MCP, browser, Jira
- O runner executa fases sequencialmente, cada uma com seu proprio prompt e completion criteria
- Fases opcionais (perf, security, docs) sao puladas automaticamente se nao aplicaveis
- Todo estado persiste em `.claude/ralph-state/<TASK_ID>/`

## Primeira Iteracao (interativa — VOCE FAZ ISSO AGORA)

### 0. Determinar modo e Definition of Done

**Modo Jira:**
- Use browser MCP (ou Atlassian MCP / `gh`) para acessar o card
- Extraia TODOS os criterios de aceite, descricao, comentarios, links
- Identifique requisitos de performance (ex: "resposta < 200ms"), de seguranca (ex: "so o dono acessa", "validar assinatura do webhook") e de documentacao (ex: "atualizar Swagger")

**Modo Freeform — GATE OBRIGATORIO:**
Ralph nao consegue loopar sem um alvo de conclusao testavel. Antes de criar qualquer state file:
1. Derive da descricao do usuario uma lista curta de **criterios de aceite testaveis** (3-7 itens, cada um verificavel por um teste ou comando)
2. Gere o `slug` kebab-case a partir da descricao (ex: "exportar relatorio em CSV" → `add-csv-export`)
3. **Confirme com o usuario** os criterios e o slug em uma unica mensagem antes de prosseguir. Se a descricao for vaga demais para criterios testaveis, faca 1-2 perguntas de clarificacao (nao mais)
4. So lance o loop apos o "ok" — esses criterios viram o `progress.md` e sao a unica fonte de "done"

### 1. Criar branch
```bash
# Jira:      git checkout -b feat/PROJ-1234-descricao-curta
# Freeform:  git checkout -b feat/add-csv-export
git checkout -b feat/<TASK_ID-ou-slug>-<descricao-curta>
```

### 2. Criar state files

Crie o diretorio: `.claude/ralph-state/<TASK_ID>/`

**phases.json** (o runner le isso para orquestrar as fases):
```json
[
  { "name": "implement", "status": "pending", "maxIterations": 10, "completionPromise": "IMPLEMENT_DONE" },
  { "name": "test", "status": "pending", "maxIterations": 5, "completionPromise": "TESTS_DONE", "skipIf": "no_test_gaps" },
  { "name": "perf", "status": "pending", "maxIterations": 5, "completionPromise": "PERF_DONE", "skipIf": "no_perf_target" },
  { "name": "security", "status": "pending", "maxIterations": 5, "completionPromise": "SECURITY_DONE", "skipIf": "no_security_scope" },
  { "name": "docs", "status": "pending", "maxIterations": 3, "completionPromise": "DOCS_DONE", "skipIf": "no_doc_gaps" },
  { "name": "review", "status": "pending", "maxIterations": 3, "completionPromise": "REVIEW_DONE" },
  { "name": "pr", "status": "pending", "maxIterations": 1, "completionPromise": "DONE" }
]
```

**progress.md:**
```markdown
# Progress — <TASK_ID>

## Criterios de Aceite
(modo Jira: extraidos do card | modo freeform: confirmados com o usuario no gate)
- [ ] Criterio 1: <descricao>
- [ ] Criterio 2: <descricao>
- [ ] ...

## Test Coverage
(se aplicavel — se NAO tiver gaps, a fase test sera pulada)
- [ ] Testes para criterio 1
- [ ] Edge cases: <lista>
- Coverage target: <N>%

## Performance Target
(se aplicavel — se NAO tiver target, a fase perf sera pulada)
- Metrica: <nome> | Target: <valor> | Baseline: <a medir>

## Security
(inclua sempre que a task toca entrada externa, autorizacao, dado sensivel ou dependencia nova — se NAO tocar nada disso, omita e a fase security sera pulada)
- [ ] Entrada nova validada no boundary por schema
- [ ] Acesso a dado filtrado por tenant/usuario dono
- [ ] Nenhum segredo ou PII em log/resposta
- [ ] <achado especifico da task>

## Invariantes (nao podem quebrar em nenhuma fase)
- Suite de testes verde
- <regras de negocio e contratos que a task toca>

## Documentation
(se aplicavel — se NAO tiver gaps, a fase docs sera pulada)
- [ ] JSDoc para funcoes publicas novas
- [ ] Swagger para endpoints novos
- [ ] README se necessario

## Status
- Total criterios: N | Feitos: 0 | Pendentes: N
```

**journal.md:**
```markdown
# Ralph Journal — <TASK_ID>

Task: <titulo do card OU descricao do usuario>
Modo: jira | freeform
Tipo: implement (orchestrated)
Fases: implement → test → perf → security → docs → review → pr
Inicio: <data/hora>
```

**prompt-implement.md** (fase 1 — implementacao com TDD):
```markdown
Voce esta na FASE IMPLEMENT da task <TASK_ID>: <titulo>.

## Contexto
<modo Jira: descricao completa do card | modo freeform: descricao do usuario + criterios confirmados>

## Abordagem por criterio
Para CADA criterio de aceite, siga TDD:
1. **Red**: Escreva um teste que valida o criterio. Rode — deve FALHAR
2. **Green**: Implemente o minimo para o teste passar. Rode — deve PASSAR
3. **Refactor**: Limpe se necessario, mantendo testes verdes

## Regras de debug
Se um criterio FALHAR em 2+ iteracoes (verifique no journal.md):
1. Leia as tentativas anteriores no journal
2. NAO repita a mesma abordagem — tente uma completamente diferente
3. Registre no journal: por que a nova abordagem, o que mudou

## Regras
- Rode `tsc --noEmit` (TS) / `go build ./...` (Go) / typecheck da linguagem antes de commitar
- Rode a suite de testes completa
- Commits: feat<SCOPE>: descricao   (Jira: feat(PROJ-1234): ... | freeform: feat: ...)
- 1 criterio por iteracao

## Quando terminar esta fase
Quando TODOS os criterios estiverem [x] no progress.md E testes passarem:
- Output: <promise>IMPLEMENT_DONE</promise>
```

**prompt-test.md** (fase 2 — testes extras e coverage):
```markdown
Voce esta na FASE TEST da task <TASK_ID>.
A implementacao ja esta feita. Agora garanta qualidade dos testes.

1. Leia o progress.md — secao "Test Coverage"
2. Identifique testes faltando: edge cases, error paths, integracao
3. Escreva os testes faltantes
4. Rode a suite completa — tudo deve passar
5. Verifique coverage (se target definido)
6. Commite: test<SCOPE>: add tests for <descricao>
7. Atualize progress.md e journal.md

## Quando terminar
Quando todos os items em "Test Coverage" estiverem [x] E coverage >= target:
- Output: <promise>TESTS_DONE</promise>
```

**prompt-perf.md** (fase 3 — performance):
```markdown
Voce esta na FASE PERF da task <TASK_ID>.
Implementacao e testes feitos. Agora otimize performance.

1. Leia o progress.md — secao "Performance Target"
2. Rode benchmark baseline (mesmo comando que sera usado para medir depois)
3. Identifique bottlenecks no codigo implementado
4. Aplique otimizacao
5. Re-benchmark — comparar antes/depois
6. Melhorou E as invariantes do progress.md continuam valendo: commite perf<SCOPE>: <descricao>
7. Piorou, igual ou quebrou invariante (teste, consistencia, regra de negocio): reverta e tente outra abordagem
8. Atualize journal.md com metricas antes/depois

Nao vale bater o target com atalho que viola invariante: cache servindo dado velho fora da tolerancia, validacao pulada, otimizacao que so acerta o caso do benchmark.

## Quando terminar
Quando metrica atual <= target E testes continuam passando E invariantes intactas:
- Output: <promise>PERF_DONE</promise>
```

**prompt-security.md** (fase 4 — seguranca):
```markdown
Voce esta na FASE SECURITY da task <TASK_ID>.
Implementacao, testes e perf feitos. Agora feche a checklist de seguranca.

1. Leia o progress.md — secoes "Security" e "Invariantes"
2. Pegue o proximo item [ ] de Security
3. Escreva um teste que demonstra a falha (payload malicioso, acesso de outro tenant, segredo em log). Rode — deve FALHAR
4. Corrija no ponto certo (boundary, acesso a dado, config). Rode — deve PASSAR
5. Rode a suite completa — invariantes intactas
6. Commite: fix<SCOPE>: <o que foi endurecido>   (sem descrever o exploit)
7. Marque [x] e registre no journal o achado, a correcao e o teste que prova

## Regras
- Nunca marcar [x] sem teste ou comando que comprove
- Nao desabilitar check, lint ou teste para passar
- Achado fora do escopo da task vai para o journal como pendencia, sem corrigir

## Quando terminar
Quando todos os itens de Security estiverem [x] E testes verdes:
- Output: <promise>SECURITY_DONE</promise>
```

**prompt-docs.md** (fase 5 — documentacao):
```markdown
Voce esta na FASE DOCS da task <TASK_ID>.
Implementacao, testes, perf e seguranca feitos. Agora atualize documentacao.

1. Leia o progress.md — secao "Documentation"
2. Para cada item pendente:
   - JSDoc/TSDoc: descricao, @param, @returns, @throws, @example
   - Swagger/OpenAPI: path, method, params, responses, examples
   - README: secao relevante com exemplos
3. Commite: docs<SCOPE>: <descricao>
4. Atualize progress.md e journal.md

## Quando terminar
Quando todos os items em "Documentation" estiverem [x]:
- Output: <promise>DOCS_DONE</promise>
```

**prompt-review.md** (fase 6 — self-review antes do PR):
```markdown
Voce esta na FASE REVIEW da task <TASK_ID>.
Implementacao, testes, perf, seguranca e docs feitos. Faca self-review antes de abrir o PR.

1. Rode `/code-review high --fix` no diff da branch — caca bugs e aplica correcoes seguras no working tree
2. Issues que o --fix nao resolveu sozinho: corrija manualmente, 1 por vez, rodando testes apos cada
3. Se as skills `code-quality` e `verificar-entrega` estiverem instaladas, aplique as duas no diff (principios de codigo, sobras, config orfa, segredo)
4. Rode a suite completa — tudo verde
5. Confirme no progress.md que todos os criterios continuam [x] e as invariantes intactas
6. Se houve mudanca, commite: refactor<SCOPE>: address self-review findings
7. Atualize journal.md com os findings e o que foi corrigido

## Quando terminar
Quando nao restar issue bloqueante E testes verdes:
- Output: <promise>REVIEW_DONE</promise>
```

**prompt-pr.md** (fase 7 — abrir PR):
```markdown
Voce esta na FASE PR da task <TASK_ID>.
TUDO esta feito. Abra o PR final.

1. Leia o journal.md — resuma o que foi implementado
2. Leia o progress.md — confirme que tudo esta [x]
3. Rode testes uma ultima vez (sanity check)
4. Abra o PR:
   ```bash
   gh pr create \
     --title "feat<SCOPE>: <titulo da task, em minuscula>" \
     --body "$(cat <<'EOF'
   ## Summary
   <resumo baseado no journal — o que foi implementado, decisoes tomadas>

   ## Acceptance Criteria
   <lista dos criterios com ✅>

   ## Test plan
   - <testes adicionados>
   - Coverage: <N>%

   ## Security
   <itens de seguranca fechados, ou "fora do escopo desta task">

   Jira: <modo Jira: https://empresa.atlassian.net/browse/PROJ-1234 | freeform: N/A (freeform)>
   Rodei: `<comando do passo 3>`, passou neste commit.
   EOF
   )"
   ```
5. Output: <promise>DONE</promise>
```

### 3. Implementar o primeiro criterio

Siga o fluxo TDD para o primeiro criterio: teste (Red) → roda (falha) → implementa (Green) → roda (passa) → commita → atualiza progress.md e journal.md.

### 4. Lancar o runner em background

Apos completar o primeiro criterio, lance o loop externo:

```bash
node ~/.claude/scripts/ralph-runner.js \
  --task-type implement \
  --task-id <TASK_ID> \
  --max-iterations 30 \
  --cwd "$(pwd)" &
```

Informe ao usuario:
- "Ralph Loop lancado em background com 7 fases: implement → test → perf → security → docs → review → pr"
- "Modo: <jira PROJ-1234 | freeform: add-csv-export>"
- "Monitore com: `tail -f .claude/ralph-state/<TASK_ID>/output.log`"
- "Cancele com: `/ralph-cancel`"
- "Fases perf, security e docs sao puladas automaticamente se nao forem aplicaveis"

## Como o Runner Trabalha

```
Pipeline:
  ┌─ Fase 1: IMPLEMENT (max 10 iter) ──────────────┐
  │ Para cada criterio: Red → Green → Refactor      │
  │ Se falhou 2x: muda abordagem                    │
  │ Promise: IMPLEMENT_DONE                          │
  └──────────────────────────────────────────────────┘
       │ ✅
  ┌─ Fase 2: TEST (max 5 iter, skip se sem gaps) ──┐
  │ Edge cases, error paths, integracao / coverage   │
  │ Promise: TESTS_DONE                              │
  └──────────────────────────────────────────────────┘
       │ ✅
  ┌─ Fase 3: PERF (max 5 iter, skip se sem target) ┐
  │ Benchmark → otimiza → re-benchmark               │
  │ Promise: PERF_DONE                               │
  └──────────────────────────────────────────────────┘
       │ ✅
  ┌─ Fase 4: SECURITY (max 5 iter, skip se sem escopo) ┐
  │ Teste que falha → corrige → suite verde          │
  │ Promise: SECURITY_DONE                           │
  └──────────────────────────────────────────────────┘
       │ ✅
  ┌─ Fase 5: DOCS (max 3 iter, skip se sem gaps) ──┐
  │ JSDoc, Swagger, README                           │
  │ Promise: DOCS_DONE                               │
  └──────────────────────────────────────────────────┘
       │ ✅
  ┌─ Fase 6: REVIEW (max 3 iter) ──────────────────┐
  │ /code-review high --fix → corrige → testes verdes │
  │ Promise: REVIEW_DONE                             │
  └──────────────────────────────────────────────────┘
       │ ✅
  ┌─ Fase 7: PR (1 iter) ──────────────────────────┐
  │ Abre PR com resumo do journal                    │
  │ Promise: DONE                                    │
  └──────────────────────────────────────────────────┘
```

## Journal Adaptativo

**Sucesso na primeira tentativa (2-3 linhas):**
```markdown
## Iteracao 2 ✅ [fase: implement]
- Criterio: "criar endpoint POST /users"
- Resultado: Sucesso na primeira tentativa
- Commit: feat(PROJ-1234): add POST /users endpoint   (freeform: feat: add POST /users endpoint)
```

**Falha seguida de correcao (detalhe completo):**
```markdown
## Iteracao 3 ⚠️ [fase: implement]
- Criterio: "validar CPF no cadastro"
- Tentativa 1: Schema Zod flat → TypeError: Cannot read property 'parse'
- Tentativa 2: z.object() com nested validation → testes passaram
- Decisao: Usei cpf-cnpj-validator lib (ja existia no projeto)
- Licao: Checar deps existentes antes de implementar validacao custom
- Commit: feat(PROJ-1234): add CPF validation
- Testes: 18 passed, 0 failed
```

**Transicao de fase:**
```markdown
## Fase implement CONCLUIDA ✅
- Criterios implementados: 5/5
- Testes: 42 passed, 0 failed
- Iniciando fase: test
```
