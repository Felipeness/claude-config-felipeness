---
name: ralph-security
description: Autonomous security hardening loop. Maps the attack surface of a scope, turns it into a checklist of verifiable security checks, fixes one finding per iteration and proves each fix with a test, without breaking existing behavior. Loops with clean context. Input — scope (e.g., "endpoints de /api/payments", "diff da branch", "webhook da Meta").
---

# Ralph Loop v2 — Security

Loop autonomo de seguranca: mapeia a superficie → vira checklist verificavel → corrige 1 achado por iteracao → prova com teste → repete ate a checklist fechar.

E a camada de seguranca do fluxo (desempenho → seguranca → qualidade). Roda sozinha ou como fase `security` dentro do `ralph-implement`.

## Input

O usuario fornece:
- Escopo: "diff da branch", "endpoints de /api/payments", "modulo de webhooks"
- Alvos extras (opcional): "rate limit no login", "sem PII em log", "npm audit sem high/critical"
- Ferramentas disponiveis (opcional): `npm audit`, `semgrep`, `gitleaks`, `trivy`

## Primeira Iteracao (interativa — VOCE FAZ ISSO AGORA)

### 1. Criar branch
```bash
git checkout -b fix/security-<descricao-curta>
```

### 2. Mapear a superficie

Leia o escopo e liste, com arquivo e linha:
- **Entradas**: body, query, params, headers, webhooks, filas, uploads
- **Fronteiras de confianca**: onde a entrada vira query, comando, caminho de arquivo, HTML, chamada externa
- **Autenticacao e autorizacao**: quem pode chamar, como o tenant/usuario e checado em cada acesso a dado
- **Segredos e dados sensiveis**: onde ficam, o que vai para log, o que volta na resposta

Rode as ferramentas que existirem no projeto e registre a saida como baseline:
```bash
npm audit --audit-level=high      # dependencias (Node)
npx semgrep --config auto <escopo> # padroes inseguros, se disponivel
npx gitleaks detect --no-banner    # segredos no historico, se disponivel
```

### 3. Criar state files

Crie o diretorio: `.claude/ralph-state/security-<descricao-slug>/`

**progress.md:**
```markdown
# Progress — Security: <descricao>

## Security
Cada item e um check verificavel: um teste, um comando ou uma regra que da para conferir no codigo.

### Entrada e injecao
- [ ] Toda entrada validada no boundary por schema (Zod/pydantic), sem `req.body` espalhado no banco (mass assignment)
- [ ] Queries parametrizadas, sem concatenacao de string
- [ ] <achado especifico com arquivo:linha>

### Autenticacao e autorizacao
- [ ] Todo acesso a dado filtra por tenant/usuario dono (sem IDOR)
- [ ] Assinatura de webhook validada antes de processar
- [ ] <achado especifico>

### Segredos e dados sensiveis
- [ ] Nenhum segredo no codigo ou no historico
- [ ] Nenhuma PII, token ou senha em log ou em mensagem de erro

### Dependencias
- [ ] `npm audit --audit-level=high` sem achados (ou excecao justificada no journal)

### Resiliencia
- [ ] Timeout e limite de retry em toda chamada externa
- [ ] Rate limit nos endpoints sensiveis do escopo

## Invariantes (nao podem quebrar)
- Suite de testes existente continua verde
- Contrato publico da API nao muda sem estar no escopo
- Regras de negocio: <listar as que o escopo toca>

## Status
- Total: N | Feitos: 0 | Pendentes: N
```

Remova os itens que nao se aplicam ao escopo e acrescente os achados reais do mapeamento. Checklist generica sem achado real nao serve.

**journal.md:**
```markdown
# Ralph Journal — Security: <descricao>

Task: <descricao>
Tipo: security
Inicio: <data/hora>
Escopo: <escopo>
Baseline: <resumo da saida das ferramentas>
```

**prompt.md:**
```markdown
Voce esta endurecendo a seguranca de: <escopo>.

## Abordagem por iteracao
1. Leia progress.md e journal.md
2. Pegue o proximo item [ ] da secao Security, priorizando: injecao e autorizacao > segredos > dependencias > resiliencia
3. Escreva primeiro um teste que demonstra a falha (payload malicioso, acesso de outro tenant, segredo no log). Rode — deve FALHAR
4. Corrija no ponto certo (boundary, camada de acesso a dado, config). Rode — deve PASSAR
5. Rode a suite completa: as invariantes do progress.md continuam valendo
6. Commite: fix(<scope>): <o que foi corrigido>   (sem descrever o exploit no commit)
7. Marque [x], registre no journal o achado, a correcao e o teste que prova

## Regras
- Nunca marcar [x] sem teste ou comando que comprove
- Correcao que quebra invariante: reverta e tente outra abordagem
- Nao desabilitar check, lint ou teste para "passar"
- Nao ampliar escopo: achado fora do escopo vai para o journal como pendencia, sem corrigir
- Se um item nao tem correcao possivel agora (ex: lib sem patch), registre a excecao e o risco no journal

## Quando terminar
Quando todos os itens de Security estiverem [x] (ou com excecao registrada) E a suite estiver verde:
- Output: <promise>DONE</promise>
```

### 4. Corrigir o primeiro achado

Pegue o achado de maior risco, faca o ciclo teste falhando → correcao → teste passando → suite verde → commit, e atualize progress.md e journal.md.

### 5. Lancar o runner em background

```bash
node ~/.claude/scripts/ralph-runner.js \
  --task-type security \
  --task-id "security-<descricao-slug>" \
  --max-iterations 10 \
  --completion-promise "DONE" \
  --cwd "$(pwd)" &
```

Informe ao usuario:
- "Ralph Security lancado em background"
- "Monitore com: `tail -f .claude/ralph-state/security-<descricao-slug>/output.log`"
- "Cancele com: `/ralph-cancel`"

## Relacao com o resto do setup

- O plugin `security-guidance` (oficial) avisa durante a edicao. O `ralph-security` e o loop que fecha os achados com teste.
- `code-quality` e `verificar-entrega` (repo de config) cobrem segredo no diff e principios de codigo na camada de qualidade, depois desta.
