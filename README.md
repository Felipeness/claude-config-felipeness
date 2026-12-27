# Claude Code Configuration by FelipeNess

> Configuracao profissional para Claude Code com foco em qualidade, type-safety, observabilidade e boas praticas de engenharia de software.

**Autor:** FelipeNess
**Data:** 23 de Fevereiro de 2026
**GitHub:** [github.com/Felipeness](https://github.com/Felipeness)

---

## Guidelines, SDD ou so pedir

O mesmo pedido, feito dos tres jeitos: nove pedidos diferentes, duas vezes cada. **O acerto quase empata, o preco nao.**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/comparacao-escuro.svg">
  <img src="docs/img/comparacao-claro.svg" width="480" alt="Testes escondidos que passaram: Só pedir 182 de 186, Guidelines 186 de 186, SDD 184 de 186. Custo por pedido: Só pedir US$ 0,42, Guidelines US$ 0,33, SDD US$ 1,04. Tempo por pedido: Só pedir 89 s, Guidelines 72 s, SDD 3 min 57. Linhas de plano para ler: Só pedir 0, Guidelines 2, SDD 339.">
</picture>

- **Guidelines**, a skill deste repositorio, foi a unica que passou em todos os testes escondidos, com o menor preco e o menor tempo.
- **SDD** (Spec Kit) custou e demorou o triplo. Escreveu 339 linhas de plano por pedido, e na pratica ninguem le isso.
- **So pedir** chega perto porque o `CLAUDE.md` daqui ja manda testar e abrir PR.

Escreva o pedido do seu jeito, ou mande so a chave do card: a skill entra sozinha e vai ate a PR aberta.

**[Os nove pedidos, as respostas inteiras e qual usar em cada caso](docs/guidelines-na-pratica.md)**

---

## Novidades (Dezembro 2026)

- **Fluxo `guidelines` refeito** — do pedido a PR aberta, sem spec antes do codigo, inclusive em tarefa pequena. O que decide se ele para e o estrago (reverter o commit conserta tudo?), nao o assunto. Medido contra o pedido puro, contra o fluxo com spec e contra o Spec Kit oficial: [docs/sdd-vs-guideline.md](docs/sdd-vs-guideline.md).
- **Trava de comandos reescrita** — `hooks/trava-comandos.js` le o comando como o shell leria, com aspas, variavel e `&&`, em vez de procurar texto. Nos 1.207 comandos de teste (`hooks/trava/casos.json`), a anterior deixava passar 519 perigosos e barrava 92 inocentes. Esta acerta todos.
- **Copia antes do estrago** — `hooks/rede-git.js` guarda o que nao foi commitado em `refs/resgate/` antes de `reset`, `clean`, `checkout` e `rm`.
- **Check do repositorio antes de encerrar** — `hooks/stop-check.js` roda o comando que voce escolheu em `~/.claude/checks.json`, e o gate de PR roda o completo.
- **Codigo que piora avisa na hora** — `hooks/piora-do-codigo.js` compara cada funcao com ela mesma antes da edicao, inclusive a feita pelo shell. No teste com o mesmo pedido, sem ele a funcao foi de 13 para 34 de complexidade; com ele, saiu dividida, com no maximo 7.
- **CI vigiado** — `hooks/vigia-ci.js` acompanha o CI depois do push e avisa se ficar vermelho. `hooks/merge-verde.js` so deixa passar merge com tudo verde.
- **`verificar-entrega` com regra por linguagem** — C#, Go, Rust, Python e Node, so nas linhas novas do diff.
- **Tres workflows** — `/revisar-pr`, `/investigar-bug` e `/auditar-modulos`, com um agente que tenta derrubar cada achado.
- **`rules/codigo.md`** — as regras de codigo carregam so quando um arquivo de codigo e aberto. O `CLAUDE.md` ficou com o jeito de trabalhar.
- **Menos plugin ligado** — `ponytail` entrou, `superpowers` passou a vir do marketplace do autor e oito plugins ficaram desligados por falta de uso.

---

## Novidades (Junho 2026)

Afinacao com base no que mudou no Claude Code (v2.1.x) e ganhos de qualidade:

- **Hooks de typecheck/lint com auto-correcao** — em vez de so imprimir no stderr, agora devolvem os erros do `tsc`/linter como `additionalContext` (via `hookSpecificOutput`), entao o modelo corrige na mesma rodada. Continuam nao-bloqueantes.
- **`ralph-implement` dual-mode** — funciona com card Jira (`PROJ-1234`) OU descricao livre (sem Jira). No modo freeform, um gate de Definition-of-Done extrai criterios testaveis antes de lancar o loop. Nova fase **review** (`/code-review --fix`) antes do PR. Pipeline: implement → test → perf → docs → review → pr.
- **Skills read-only blindadas** — `ultrathink-review` e `pre-implementation-audit` usam `disallowed-tools: Edit, Write, NotebookEdit` no frontmatter; read-only deixa de ser confianca e vira garantia.
- **`pyright-lsp` ativado** — diagnostico de tipos Python em tempo real, par do `typescript-lsp`.
- **MCP `alwaysLoad`** — servidores usados o tempo todo (ex: `nous`, `atlassian`) carregam sem o round-trip de tool-search.
- **Timeouts de hook 5s → 10s** — evita falha silenciosa de typecheck/lint em repos grandes.
- **`cleanup-temp-files.sh` corrigido** — agora varre `~/.claude` (nao so `~`), onde os temp de agente realmente caem.

---

## Sumario

- [Guidelines, SDD ou so pedir](#guidelines-sdd-ou-so-pedir)
- [Novidades (Dezembro 2026)](#novidades-dezembro-2026)
- [Novidades (Junho 2026)](#novidades-junho-2026)
- [Estrutura](#estrutura)
- [Instalacao](#instalacao)
- [Skills](#skills)
- [Commands](#commands)
- [Workflows](#workflows)
- [Fluxos de Trabalho](#fluxos-de-trabalho)
- [MCP Servers](#mcp-servers)
- [Permissoes](#permissoes-wildcards)
- [Configuracoes](#configuracoes)
- [Principios de Codigo](#principios-de-codigo)

---

## Estrutura

```
.claude/
├── CLAUDE.md                 # Instrucoes globais (< 150 linhas)
├── CLAUDE-expanded.md        # Versao completa (todas as regras inline)
├── settings.json             # Configuracoes do Claude Code
├── RTK.md                    # Uso do RTK, importado pelo CLAUDE.md
├── loop.md                   # O que o /loop faz sem argumento: cuidar da PR ate ficar verde
├── songs/
│   └── duolingo-correct.mp3  # Notificacao sonora
├── commands/                 # Slash commands customizados
│   ├── new-feat.md           # /new-feat - Criar features
│   ├── create-feature.md     # /create-feature - Feature com branch
│   ├── review.md             # /review - Revisar codigo
│   ├── review-staged.md      # /review-staged - Revisar staged
│   ├── ultrathink-review.md  # /ultrathink-review - Review profundo
│   ├── open-pr.md            # /open-pr - Abrir PR
│   ├── investigate.md        # /investigate - Investigar
│   ├── investigate-batch.md  # /investigate-batch - Investigar (batch)
│   ├── trim.md               # /trim - Reduzir PR description
│   ├── fp-audit.md           # /fp-audit - Violacoes de FP
│   └── readme.md             # /readme - Gerar README
├── agents/
│   └── pesquisa.md           # Pesquisa so de leitura, em modelo barato
├── workflows/
│   ├── revisar-pr.js         # /revisar-pr
│   ├── investigar-bug.js     # /investigar-bug
│   └── auditar-modulos.js    # /auditar-modulos
├── scripts/
│   ├── ralph-runner.js       # Motor dos Ralph Loops
│   ├── play-notification.ps1 # Som
│   └── statusline.ps1        # Status line antiga
├── skills/                   # Skills customizadas (47 skills)
│   ├── api-design/           # REST/webhook API patterns
│   ├── architecture-patterns/ # CQRS, Event Sourcing, Saga, etc.
│   ├── code-quality/         # CUPID/SOLID/DRY/KISS/YAGNI
│   ├── code-review-comments/ # Tom de code review em PRs
│   ├── codebase-analysis/    # Analise multi-agente de repos
│   ├── constitution/         # Principios do projeto, opcional
│   ├── csharp/               # Standards C#/.NET para quem vem de Node/TS
│   ├── debugging/            # Investigacao estruturada de bugs
│   ├── excalidraw-arquitetura/ # Diagrama de arquitetura em Excalidraw
│   ├── fastify/              # Servico Node novo, estilo funcional
│   ├── figma-code-connect/   # Figma Code Connect mappings
│   ├── figma-to-code/        # Pipeline pixel-perfect Figma
│   ├── functional-programming/ # FP, ROP, imutabilidade
│   ├── go/                   # Standards Go idiomatico
│   ├── guidelines/           # Do pedido a PR aberta, sem spec antes do codigo
│   ├── guidelines-jira/      # Atalho: guidelines a partir de um card
│   ├── holonomic-systems/    # SCS, holarchy, Koestler
│   ├── mirror-pr/            # PR espelho master → develop
│   ├── nestjs/               # So para servico que ja usa NestJS
│   ├── observability/        # Logging, tracing, monitoring
│   ├── phase-gate/           # Checklist entre fases, opcional
│   ├── planning/             # Planejamento e arquitetura
│   ├── pr-jira-review/       # PR review + Jira cross-ref
│   ├── pre-implementation-audit/ # Confere o plano contra o codigo, depois do ok
│   ├── python/               # Standards Python 3.13/3.14
│   ├── ralph-cancel/         # Cancelar Ralph Loop
│   ├── ralph-debug/          # Loop autonomo de debug
│   ├── ralph-docs/           # Loop autonomo de docs
│   ├── ralph-implement/      # Loop autonomo Jira OU freeform → PR
│   ├── ralph-migrate/        # Loop autonomo de migracao
│   ├── ralph-perf/           # Loop autonomo de performance
│   ├── ralph-refactor/       # Loop autonomo de refactoring
│   ├── ralph-review/         # Loop autonomo de PR review
│   ├── ralph-security/       # Loop autonomo de seguranca
│   ├── ralph-test/           # Loop autonomo TDD
│   ├── react/                # Best practices React 19/Next.js
│   ├── refactoring/          # Refatoracao segura
│   ├── rust/                 # Standards Rust para quem vem de Node/TS
│   ├── typescript/           # Standards TypeScript/JS
│   ├── ultrathink-review/    # Deep review SOLID/DRY/KISS
│   ├── ux-persona-design/    # Persona e jornada antes da tela
│   ├── verificar-entrega/    # Gate antes de abrir PR: roteador + blocos comuns + bateria
│   ├── verificar-entrega-dotnet/ # Modulo C#: TFM x Dockerfile, appsettings orfao, sync-over-async
│   ├── verificar-entrega-go/     # Modulo Go: go.mod x imagem, erro descartado, goroutine solta
│   ├── verificar-entrega-node/   # Modulo JS/TS/PHP: versao de Node, teste desligado, desenho completo
│   ├── verificar-entrega-python/ # Modulo Python: requires-python, skip, breakpoint, desenho por AST
│   └── verificar-entrega-rust/   # Modulo Rust: MSRV, unwrap em producao, bloqueio em async
├── hooks/                      # Git/CLI hooks (Node-based for Windows-safe spawn)
│   ├── trava-comandos.js        # Barra comando destrutivo, segredo na tela e commit fora do padrao
│   ├── trava/                   # Leitor de shell, regras e 1.207 casos de teste
│   ├── rede-git.js              # Copia do trabalho nao commitado antes do estrago
│   ├── pre-pr-gate.js           # PR so abre com titulo, corpo e check verdes
│   ├── merge-verde.js           # Merge so com CI verde
│   ├── stop-check.js            # Check do repositorio antes de encerrar
│   ├── piora-do-codigo.js       # Avisa quando a edicao deixa a funcao pior
│   ├── vigia-ci.js              # Acompanha o CI depois do push
│   └── ...                      # A lista completa esta em Hooks
└── rules/
    └── codigo.md             # Regras de codigo, carregadas ao abrir arquivo de codigo
```

Fora do `.claude/`, a pasta [`experimental/`](experimental/README.md) guarda 12 skills em teste. Elas nao entram na instalacao: copie a que quiser usar.

---

## Instalacao

### Global (Recomendado)

Guarde uma copia antes: o `settings.json` e o `CLAUDE.md` daqui entram no lugar dos seus.

```bash
# Linux/Mac/Git Bash
mkdir -p ~/.claude && cp -r ~/.claude ~/.claude-antes
cp -r .claude/. ~/.claude/

# Windows PowerShell
New-Item -ItemType Directory -Force "$HOME\.claude" | Out-Null
Copy-Item -Recurse "$HOME\.claude" "$HOME\.claude-antes"
Copy-Item -Recurse -Force ".claude\*" "$HOME\.claude"
```

Quem quer so mesclar o `settings.json` com o que ja tem pode usar o instalador do [dotfiles](https://github.com/Felipeness/dotfiles).

### Por Projeto

```bash
mkdir -p /caminho/do/seu/projeto/.claude && cp -r .claude/. /caminho/do/seu/projeto/.claude/
```

---

## Skills

Skills sao regras carregadas sob demanda para economizar tokens. O Claude Code carrega automaticamente quando necessario.

### Implementacao

| Skill | Descricao | Quando Usar |
|-------|-----------|-------------|
| `guidelines` | Do pedido a PR aberta: entende, prova, commita e abre, sem spec antes do codigo | Qualquer mudanca de codigo, da pequena a arriscada |
| `guidelines-jira` | O mesmo, a partir de um card | `/guidelines-jira ABC-123` |
| `typescript` | Standards TypeScript/JavaScript | Codigo TS/JS especifico |
| `react` | Best practices React 19/Next.js | Componentes, hooks, data fetching |
| `go` | Go idiomatico, concorrencia, error handling | APIs e servicos em Go |
| `csharp` | C# 14 e .NET 10, analisador como erro de build | APIs e servicos em .NET |
| `rust` | Rust idiomatico para quem vem de Node/TS | CLIs e servicos em Rust |
| `python` | Python 3.13/3.14, FastAPI, ruff, pyright | APIs, workers e scripts em Python |
| `fastify` | Fastify funcional com Effect | Servico Node novo |
| `nestjs` | Controllers, services, guards | So servico que ja usa NestJS |
| `api-design` | REST/webhook patterns, validacao, idempotencia | Projetando endpoints, webhooks, contratos |
| `architecture-patterns` | CQRS, Event Sourcing, Saga, Circuit Breaker | Desenhando arquitetura de sistemas |
| `holonomic-systems` | SCS, holarchy, Koestler, Conway's Law | System-of-systems, service boundaries |
| `functional-programming` | FP, ROP, imutabilidade, composicao | Regras de negocio, pipelines de dados |
| `code-quality` | CUPID/SOLID/DRY/KISS/YAGNI completo | Escrevendo ou revisando qualquer codigo |
| `observability` | Structured logging, tracing, error tracking | Adicionando monitoring a servicos |
| `figma-to-code` | Pipeline pixel-perfect Figma → codigo | Implementando designs do Figma |
| `figma-code-connect` | Figma Code Connect (.figma.tsx) | Mapeando componentes Figma → codebase |

### Qualidade

| Skill | Descricao | Quando Usar |
|-------|-----------|-------------|
| `ultrathink-review` | Deep review SOLID/DRY/KISS/YAGNI/CUPID | PRs criticas ou complexas |
| `pr-jira-review` | PR review + Jira cross-reference | PRs com card Jira associado |
| `code-review-comments` | Tom e vocabulario de review | Escrevendo comentarios em PRs |
| `codebase-analysis` | Analise multi-agente de repositorio | Auditoria completa de codebase |
| `refactoring` | Refatoracao segura e incremental | Aplicando melhorias pos-review |
| `debugging` | Investigacao estruturada de bugs | Bugs, erros runtime, comportamento inesperado |
| `mirror-pr` | PR espelho master → develop | Repos com dual-branch (projeto-x) |
| `verificar-entrega` | Gate em duas camadas, roteado por linguagem: verificacao (runtime, teste desligado, config orfa ou com drift, tamanho, sobras, segredo) e desenho (CQS, Big-O, imutabilidade, idempotencia, tipos, nomeacao). Chama o modulo de cada linguagem do diff: `-node`, `-dotnet`, `-go`, `-python`, `-rust` | Antes de toda PR e antes de escrever "verificado" |

### Ralph Loops (Agentes Autonomos)

| Skill | Descricao | Quando Usar |
|-------|-----------|-------------|
| `ralph-implement` | Jira card OU descricao livre → impl (TDD) → test → perf → security → docs → review → PR | Implementar card OU tarefa sem Jira |
| `ralph-review` | PR review autonomo com fix loop | Review e correcao automatica |
| `ralph-security` | Superficie de ataque → checklist → um conserto por volta, com teste | Endurecer endpoint, webhook ou diff |
| `ralph-refactor` | Refactoring incremental com testes | Refatoracao autonoma |
| `ralph-test` | TDD loop: testes primeiro | Desenvolvimento test-first |
| `ralph-debug` | Debug autonomo: reproduzir → fix → regressao | Investigar e corrigir bugs |
| `ralph-docs` | Gerar/atualizar documentacao | Cobertura de docs |
| `ralph-migrate` | Migracoes incrementais com rollback | DB, API, framework, lib |
| `ralph-perf` | Benchmark → otimizar → re-benchmark | Performance targets |
| `ralph-cancel` | Cancelar loop ativo | Parar qualquer Ralph Loop |

### Planejamento e Comunicacao

| Skill | Descricao | Quando Usar |
|-------|-----------|-------------|
| `planning` | Planejamento e arquitetura completa | Novos projetos, escolha de tecnologias |
| `pre-implementation-audit` | Leitor novo confere o plano contra o codigo real | Depois do ok, quando reverter o commit nao conserta |
| `constitution` | Principios que o projeto nao negocia, opcional | Quando o time quer isso escrito |
| `phase-gate` | Checklist entre desenho, plano e execucao, opcional | Quem ainda usa o fluxo por fases |
| `ux-persona-design` | Persona, jornada e criterio antes da tela | Tela nova |
| `excalidraw-arquitetura` | Diagrama de arquitetura em Excalidraw | Desenhar como o sistema funciona |

---

## Plugins Instalados

Alem das skills acima, este setup usa plugins, que o Claude Code baixa e atualiza sozinho, por isso **nao estao neste repo**. Ligados hoje:

| Plugin | Marketplace | Para que |
|--------|-------------|----------|
| `superpowers` | `obra/superpowers-marketplace` | Desenho e plano de produto novo, depuracao e revisao |
| `ponytail` | `DietrichGebert/ponytail` | Solucao mais simples que funciona |
| `frontend-design` | `claude-plugins-official` | Tela com cara propria |
| `security-guidance` | `claude-plugins-official` | Aviso de seguranca durante a edicao |
| `typescript-lsp`, `gopls-lsp`, `pyright-lsp` | `claude-plugins-official` | Diagnostico e navegacao no codigo |

Instalados e desligados, por pouco uso: `claude-code-setup`, `claude-md-management`, `commit-commands`, `feature-dev`, `hookify`, `playground`, `pr-review-toolkit` e `skill-creator`.

### Para instalar

```bash
claude plugin marketplace add obra/superpowers-marketplace
claude plugin marketplace add DietrichGebert/ponytail
claude plugin install superpowers@superpowers-marketplace
claude plugin install ponytail@ponytail
for p in frontend-design security-guidance typescript-lsp gopls-lsp pyright-lsp; do
  claude plugin install "$p@claude-plugins-official"
done
```

### Skills de plugins (nao incluidas neste repo)

| Plugin | Skills/Commands | Descricao |
|--------|----------------|-----------|
| **superpowers** | `brainstorming`, `writing-plans`, `executing-plans`, `verification-before-completion`, `test-driven-development`, `systematic-debugging`, `receiving-code-review`, `requesting-code-review`, `using-git-worktrees`, `subagent-driven-development`, `finishing-a-development-branch`, `dispatching-parallel-agents`, `writing-skills` | Framework completo de workflow — brainstorm, planos, TDD, debug, worktrees, code review |
| **frontend-design** | `frontend-design` | UI/UX design com alta qualidade visual, evita estetica generica de AI |
| **commit-commands** | `/commit`, `/commit-push-pr`, `/clean_gone` | Git commit, push+PR, limpar branches gone |
| **pr-review-toolkit** | `/review-pr`, agents: `code-reviewer`, `code-simplifier`, `comment-analyzer`, `pr-test-analyzer`, `type-design-analyzer`, `silent-failure-hunter` | Suite completa de review com 6 agentes especializados |
| **feature-dev** | `feature-dev`, agents: `code-explorer`, `code-architect`, `code-reviewer` | Desenvolvimento guiado de features com agentes de exploracao e arquitetura |
| **hookify** | `/hookify`, `/hookify help`, `/hookify configure`, `/hookify list`, `writing-rules` | Criar hooks para prevenir comportamentos indesejados |
| **playground** | `playground` | Criar playgrounds HTML interativos single-file |
| **skill-creator** | `skill-creator` | Criar, modificar e testar skills com evals |
| **claude-code-setup** | `claude-automation-recommender` | Analisa codebase e recomenda automacoes |
| **claude-md-management** | `claude-md-improver`, `/revise-claude-md` | Auditar e melhorar CLAUDE.md |
| **security-guidance** | *(security rules)* | Orientacoes de seguranca automaticas |

### LSP Plugins (Language Server Protocol)

| Plugin | Linguagem | Funcionalidade |
|--------|-----------|----------------|
| **typescript-lsp** | TypeScript/JavaScript | Autocomplete, go-to-definition, diagnostics |
| **gopls-lsp** | Go | Autocomplete, type checking, diagnostics |
| **pyright-lsp** | Python | Type checking, diagnostics |

### Nota sobre `defuddle`

A skill `defuddle` e instalada como symlink via plugin e extrai markdown limpo de paginas web. Nao esta neste repo por ser um link simbolico gerenciado pelo plugin.

---

### Como as skills se conectam

```
Planejar       →  planning + api-design
Conduzir       →  guidelines (do pedido a PR)
Implementar    →  code-quality + typescript/react/go/csharp/python
Observar       →  observability (logs, tracing, metrics)
Debugar        →  debugging (quando algo quebra)
Revisar        →  /code-review ou ultrathink-review
Refatorar      →  refactoring (aplica as melhorias do review)
Publicar       →  verificar-entrega + open-pr
```

---

## Commands

| Command | Descricao | Uso |
|---------|-----------|-----|
| `/investigate` | Investiga antes de planejar | `/investigate auth flow` |
| `/investigate-batch` | Investiga com perguntas em batch (max 5) | `/investigate-batch auth flow` |
| `/new-feat` | Planeja + implementa feature | `/new-feat Add user auth` |
| `/create-feature` | Branch + implementacao + QA checks | `/create-feature Add OAuth` |
| `/review` | Revisa alteracoes contra guidelines | `/review` |
| `/review-staged` | Revisa apenas alteracoes staged | `/review-staged` |
| `/ultrathink-review` | Review profundo SOLID/DRY/KISS/YAGNI/CUPID | `/ultrathink-review` |
| `/open-pr` | Cria PR com summary e test plan | `/open-pr Add OAuth` |
| `/trim` | Reduz PR description em 70% | `/trim` |
| `/fp-audit` | Audita codigo por violacoes de FP | `/fp-audit` |
| `/readme` | Gera README com diagrama e tabela | `/readme` |

---

## Workflows

| Workflow | Descricao | Uso |
|----------|-----------|-----|
| `/revisar-pr` | Quatro angulos de revisao e um cetico que tenta derrubar cada achado. Nao comenta no GitHub | `/revisar-pr 123` |
| `/investigar-bug` | Ate quatro causas testadas em paralelo e um juiz para a vencedora | `/investigar-bug o webhook responde 200 e nao grava` |
| `/auditar-modulos` | A mesma pergunta em cada modulo, com os achados conferidos | `/auditar-modulos rota sem autorizacao` |

---

## Fluxos de Trabalho

### Fluxo padrao: guidelines

**Quando**: Qualquer mudanca de codigo, do ajuste de uma linha a tarefa de varios dias.

Escreva o pedido do seu jeito, ou so a chave do card: ela entra sozinha, sem comando. `/guidelines <pedido ou link do card>` faz o mesmo, para quando voce quer ter certeza. Vai do pedido ate a PR aberta. Antes do codigo, so duas linhas: o que vai mudar e o comando que prova. Depois: a prova falhando, o codigo, commit, PR e CI.

Uma pergunta escolhe o caminho: **se eu errar, reverter o commit conserta tudo?**

| Caminho | Quando | Antes do codigo | Exemplo |
|---|---|---|---|
| Direto | Reverter conserta | Duas linhas | Arredondar parcela, criar cupom, mudar o login |
| Em blocos | Reverter conserta, mas a tarefa passa da conversa | Duas linhas e arquivo de estado | Card em dois repositorios |
| Com ok | O estrago continua depois de reverter | O desenho numa mensagem, e espera | Juntar cadastro repetido, trocar o formato que o parceiro le |

"Continua" numa conversa nova retoma do arquivo em `~/.claude/guidelines/`. A comparacao com SDD, pedido por pedido, esta em [docs/guidelines-na-pratica.md](docs/guidelines-na-pratica.md).

Os fluxos abaixo continuam valendo para quem prefere chamar cada skill na mao.

---

### Fluxo 1: Feature nova (do zero)

**Quando**: Precisa implementar algo novo (endpoint, componente, servico).

```
1. Plan Mode (Shift+Tab)
   → Claude analisa o codebase e propoe um plano
   → Voce aprova, ajusta ou recusa

2. /investigate [feature]
   → Faz perguntas focadas antes de codar
   → Mapeia dependencias e pontos de integracao

3. /create-feature [descricao]
   → Cria branch automaticamente (feat/nome)
   → Implementa seguindo guidelines
   → Roda QA checks automaticos

4. /ultrathink-review
   → Review profundo (SOLID, DRY, KISS, YAGNI, CUPID)
   → Identifica problemas e sugere melhorias

5. Aplique as melhorias sugeridas
   → Claude usa a skill 'refactoring' para aplicar com seguranca

6. /open-pr [titulo]
   → Cria PR com summary e test plan
   → /trim se a descricao ficou grande
```

**Skills envolvidas**: `planning` → `api-design`/`code-quality` → `refactoring` → `verificar-entrega`

---

### Fluxo 2: Code review de uma PR separada

**Quando**: Alguem abriu uma PR e voce precisa revisar o codigo.

```
1. Abra o projeto no terminal

2. Faca checkout da branch da PR
   → git fetch origin && git checkout nome-da-branch

3. /review
   → Review completo contra todas as guidelines
   → Retorna: Critical, Major, Minor issues + Approval status

   OU

   /ultrathink-review
   → Review profundo com SOLID, DRY, KISS, YAGNI, CUPID
   → Retorna: codigo otimizado + resumo tecnico + perguntas ao autor

4. Copie o output e cole como comentario na PR
```

**Skills envolvidas**: `pr-jira-review` ou `ultrathink-review`

**Dica**: Use `/review` para reviews rapidos do dia-a-dia. Use `/ultrathink-review` para PRs criticas ou complexas.

---

### Fluxo 3: Bug fix

**Quando**: Algo quebrou e precisa investigar e corrigir.

```
1. Plan Mode (Shift+Tab)
   → Descreva o bug (comportamento esperado vs real)

2. Claude investiga usando skill 'debugging'
   → Reproduz o bug
   → Isola a camada (API, DB, frontend, network)
   → Busca root cause (nao sintoma)

3. Se for frontend, use MCP tools:
   → Playwright ou Chrome para inspecionar console/network/DOM
   → Screenshots para capturar estado visual

4. Claude escreve teste que FALHA (reproduz o bug)

5. Claude implementa o fix

6. Teste passa → bug corrigido com garantia de nao-regressao

7. /review-staged
   → Revisa apenas as mudancas staged antes de commitar
```

**Skills envolvidas**: `debugging` → `code-quality` → `verificar-entrega`

**Regra**: Sempre escreva um teste para o bug ANTES de corrigir. Voce nunca vai ter que corrigir o mesmo bug duas vezes.

---

### Fluxo 4: Refactoring / Tech debt

**Quando**: Codigo funciona mas precisa melhorar (pos-review, limpeza, simplificacao).

```
1. /ultrathink-review
   → Identifica todos os problemas no codigo atual
   → Prioriza: Critical → High → Medium → Low

2. Claude aplica melhorias usando skill 'refactoring'
   → Um refactoring por commit
   → Roda testes apos cada mudanca
   → Nunca muda comportamento (so estrutura)

3. /review-staged
   → Verifica se o refactoring esta limpo

4. Commit com mensagem clara
   → refactor: extract webhook signature verification
   → refactor: flatten nested conditionals in payment handler
```

**Skills envolvidas**: `ultrathink-review` → `refactoring` → `verificar-entrega`

**Regra**: Nao refatore durante feature work. Commits separados. Se nao tem testes, escreva testes primeiro.

---

### Fluxo 5: Projetar API / Webhook

**Quando**: Precisa desenhar endpoints, contratos entre servicos, ou webhook handlers.

```
1. Plan Mode (Shift+Tab)
   → Descreva o dominio e os requisitos

2. /investigate [api/webhook]
   → Mapeia servicos envolvidos
   → Identifica contratos existentes

3. Claude usa skill 'api-design' para projetar:
   → URL structure (nouns, plural, kebab-case)
   → Request/response types (Zod validation)
   → Error format padronizado
   → Webhook: signature verification, idempotency, retry logic
   → Correlation IDs para tracing entre servicos

4. Claude usa skill 'observability' para adicionar:
   → Structured logging nos endpoints
   → Health checks
   → Metricas de latencia e error rate

5. Implementacao + testes + PR
```

**Skills envolvidas**: `planning` → `api-design` → `observability` → `code-quality`

---

### Fluxo 6: Adicionar observabilidade a servico existente

**Quando**: Servico em producao sem monitoring adequado.

```
1. /investigate [servico]
   → O que ja tem de logging/monitoring?
   → Quais sao os pontos criticos?

2. Claude usa skill 'observability' para adicionar:
   → Structured logging (JSON, levels corretos)
   → Correlation IDs em todas as requests
   → Error tracking (Sentry/Rollbar)
   → Health check endpoints (/health, /health/detailed)
   → Higher Order Functions para timing automatico
   → Metricas de negocio (pagamentos, webhooks, etc.)

3. /review → /open-pr
```

**Skills envolvidas**: `observability` → `api-design` → `verificar-entrega`

---

### Fluxo 7: Projeto novo (do zero)

**Quando**: Comecando um projeto ou microservico novo.

```
1. Plan Mode (Shift+Tab)
   → Descreva o problema, usuarios, constraints

2. Claude usa skill 'planning' para:
   → Definir success criteria
   → Escolher tech stack (com justificativa)
   → Desenhar arquitetura (KISS, YAGNI)
   → Planejar file structure
   → Definir testing strategy
   → Planejar observabilidade e seguranca

3. /create-feature [setup inicial]
   → Scaffolding do projeto
   → Configs, CI/CD, linting, pre-commit hooks

4. Iterar com fluxos 1-6 conforme necessario
```

**Skills envolvidas**: `planning` → `api-design` → `observability` → `code-quality`

---

### Fluxo 8: Tarefa simples (typo, ajuste rapido)

**Quando**: Mudanca trivial que nao precisa de planejamento.

```
Implementa direto → Commita → Pronto
(sem plan mode, sem review, sem PR)
```

**Regra**: Se cabe em 1-3 linhas e voce tem certeza do que esta fazendo, nao precisa de fluxo.

---

### Resumo dos fluxos

| Situacao | Fluxo | Commands |
|----------|-------|----------|
| Mudanca de codigo, do pedido a PR | Fluxo padrao | `/guidelines <pedido>` |
| Feature nova | Fluxo 1 | `/investigate` → `/create-feature` → `/ultrathink-review` → `/open-pr` |
| Review de PR | Fluxo 2 | `/review` ou `/ultrathink-review` |
| Bug fix | Fluxo 3 | Plan Mode → debug → test → fix → `/review-staged` |
| Refactoring | Fluxo 4 | `/ultrathink-review` → refactor → `/review-staged` |
| API/Webhook design | Fluxo 5 | `/investigate` → Plan Mode → implement → `/open-pr` |
| Observabilidade | Fluxo 6 | `/investigate` → implement → `/review` → `/open-pr` |
| Projeto novo | Fluxo 7 | Plan Mode → `/create-feature` → iterate |
| Tarefa simples | Fluxo 8 | Implementa direto |

---

### Dicas Gerais

- **Plan Mode primeiro**: Sempre comece tarefas nao-triviais em plan mode (Shift+Tab)
- **50% Context**: Use `/compact` antes de atingir 50% do context window
- **Subtasks**: Quebre tarefas para caber em 50% do context window
- **Git Worktrees**: Trabalhe em multiplas features simultaneamente
- **Staged vs Unstaged**: Deixe implementacao em staged e melhorias em unstaged para comparar
- **Vanilla > Complexo**: Claude Code com tarefas bem definidas supera workflows fragmentados
- **Economize contexto**: Nao use Claude como terminal, copie apenas erros relevantes
- **Commit imediato**: Commite assim que completar uma tarefa (nao acumule)

---

## MCP Servers

| Server | Pacote | Uso |
|--------|--------|-----|
| **Context7** | `@upstash/context7-mcp` | Docs atualizadas de bibliotecas (evita alucinacoes de API) |
| **DeepWiki** | `mcp-deepwiki` | Wiki estruturada de repos GitHub (arquitetura, APIs) |
| **Playwright** | `@playwright/mcp` | Automacao de browser, screenshots, testes visuais |
| **Claude in Chrome** | Extension | Debug console/network/DOM em Chrome real |

### Estrategia MCP

```
Research (Context7/DeepWiki) → Debug (Playwright/Chrome) → Document (Excalidraw)
```

> Nao exagere: 4 MCPs diarios e mais efetivo que 15.

### Quando usar cada MCP

| Necessidade | MCP |
|-------------|-----|
| Docs de uma biblioteca (React Query, Zod, etc.) | Context7 |
| Entender arquitetura de repo externo | DeepWiki |
| Testar UI, capturar screenshots | Playwright |
| Debug console errors, network, DOM | Claude in Chrome |

---

## Permissoes (Wildcards)

Consolidadas de ~130 entradas para ~47 usando wildcards:

```json
"Bash(git:*)",    // cobre git add, commit, push, reset, etc.
"Bash(gh:*)",     // cobre gh pr, gh repo, gh api, etc.
"Bash(npm:*)",    // cobre npm install, npm run, etc.
"Bash(pnpm:*)",   // cobre pnpm install, pnpm run, etc.
"Bash(claude:*)", // cobre claude mcp, claude config, etc.
"Bash(start:*)",  // cobre todos os start commands
```

---

## Configuracoes

### settings.json

O arquivo inteiro esta em `.claude/settings.json`. O que costuma interessar:

```json
{
  "env": {
    "CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS": "1",
    "CLAUDE_CODE_NO_FLICKER": "1",
    "CLAUDE_CODE_SUBAGENT_MODEL": "sonnet",
    "MAX_MCP_OUTPUT_TOKENS": "100000"
  },
  "attribution": { "commit": "", "pr": "", "sessionUrl": false },
  "worktree": { "baseRef": "head" },
  "statusLine": { "type": "command", "command": "claude-statusline render" }
}
```

### Scripts

| Script | Descricao |
|--------|-----------|
| `ralph-runner.js` | Roda `claude -p` em laco, com contexto limpo a cada volta. E o motor dos Ralph Loops |
| `play-notification.ps1` | Toca som (duolingo-correct.mp3). Nao esta ligado a nenhum hook hoje |
| `statusline.ps1` | Status line antiga: `dir branch* \| model exit_code time`. A atual e a [claude-statusline](https://github.com/Felipeness/claude-statusline) |

### Hooks

| Hook | Quando roda | O que faz |
|------|-------------|-----------|
| `trava-comandos.js` (+ `trava/`) | antes de Bash e PowerShell | Barra comando destrutivo, credencial na tela, commit e branch fora do padrao. Le o comando como o shell leria |
| `rede-git.js` | antes de `reset`, `clean`, `checkout`, `restore` e `rm` | Guarda o que nao foi commitado em `refs/resgate/` por 14 dias. Nunca bloqueia |
| `pre-pr-gate.js` | antes de `gh pr create` e `az repos pr create` | PR so abre com titulo e corpo no padrao, `verificar-entrega` sem falha e o check completo do repositorio verde |
| `merge-verde.js` | antes de `gh pr merge` | Merge so com o CI verde |
| `gate-comentario-pr.js` | antes de comentar em PR | Pede a skill de tom antes do primeiro comentario |
| `trava/mencao.js` | antes de escrever por MCP | A mesma regra de mencao dos commits, para card, pagina e mensagem |
| `despacho.js` | antes de abrir subagente | Completa o pedido com as skills que faltam, em vez de negar |
| `skills-gate.js` | antes de editar codigo | Pede a skill da linguagem antes da primeira edicao |
| `pipeline-precheck.js` | antes de executar plano | Plano arriscado so executa depois da auditoria |
| `piora-do-codigo.js` | depois de editar, pelo shell tambem, e antes de encerrar | Compara cada funcao com ela mesma antes da edicao. Ficou complexa demais ou trocou busca por laco: o aviso volta na hora, e o que continuar pior segura o fim do turno, uma vez |
| `lint-after-edit.js` | depois de editar | Biome, oxlint ou ESLint so nos arquivos editados |
| `csharp-after-edit.js` | depois de editar `.cs` | Aponta espera sincrona, `catch` vazio e configuracao que nenhum codigo le. Nunca bloqueia |
| `stop-check.js` | antes de encerrar | Roda o comando `rapido` do repositorio, so se algo mudou |
| `lembretes.js` | depois de ler documento, editar e receber revisao | Repete a regra na hora em que ela decide: quem vence quando documento e codigo discordam, nada de calar teste para passar, achado de revisao so vira edicao depois de falhar. Uma vez por agente. Nunca bloqueia |
| `fechamento.js` | antes de encerrar | Cobra uma vez o link da PR, a tela que ninguem olhou, o docker esquecido e o "passou" de quem editou depois do ultimo teste |
| `vigia-ci.js` | depois do push | Acompanha o CI em segundo plano e avisa se ficar vermelho |
| `mirror-pr-reminder.js` | depois de abrir PR | Lembra da PR espelho em repositorio com `master` e `develop` |
| `estado-apos-compactar.js` | depois do `/compact` | Mede o estado do git de novo e entrega medido |
| `trabalho-sem-push.js` | ao abrir uma conversa | Uma vez por semana, lista o que ficou sem push |

Os testes ficam na mesma pasta (`node --test .claude/hooks/*.test.mjs .claude/hooks/*.test.cjs .claude/hooks/trava/*.test.mjs`).

### checks.json

Dois hooks leem `~/.claude/checks.json`, um arquivo seu, fora do repositorio, com os comandos que provam cada projeto:

```json
{
  "/caminho/do/projeto": {
    "rapido": "pnpm lint && pnpm test --changed",
    "completo": "pnpm lint && pnpm typecheck && pnpm test && pnpm build",
    "prova": "`pnpm test` e `pnpm build`"
  }
}
```

O `rapido` roda antes de encerrar o turno e o `completo` antes da PR. Projeto fora do arquivo nao trava nada.

---

## Principios de Codigo

### Type Safety
- Nunca use `any`
- Quase nunca use `as`
- E2E type-safety (API → Database → UI)
- Use query-builders (nao SQL puro)

### Clareza
- Nomes descritivos (sem abreviacoes)
- Early returns (codigo flat)
- Sem magic strings/numbers
- `camelCase` funcoes, `kebab-case` arquivos, `SNAKE_CAPS` constantes

### React
- Componentes puros (nao declare constantes dentro)
- React Query para data fetching (nao useEffect)
- Suspense + Error Boundaries
- Cache keys com enums (nao strings)

### Go
- Explicit over implicit
- Errors are values (sempre trate com `if err != nil`)
- Accept interfaces, return structs
- Small interfaces (1-3 methods)

### Engenharia de Software
- KISS (Keep It Simple)
- YAGNI (You Aren't Gonna Need It)
- Testes de comportamento (nao implementacao)
- Observabilidade e monitoring

---

## Code Review Ultrathink

O command `/ultrathink-review` implementa um review profundo baseado em:

### Principios Analisados

| Principio | Descricao |
|-----------|-----------|
| **SOLID** | Single Responsibility, Open/Closed, Liskov, Interface Segregation, Dependency Inversion |
| **DRY** | Don't Repeat Yourself (3+ ocorrencias = abstrair) |
| **KISS** | Keep It Simple, Stupid (um junior entende em 5 min?) |
| **YAGNI** | You Aren't Gonna Need It (sem future-proofing) |
| **CUPID** | Composable, Unix Philosophy, Predictable, Idiomatic, Domain-based |

### Verificacoes Adicionais

- **Defensive Programming**: Validacao de inputs, edge cases, null/undefined
- **Early Return**: Max 2 niveis de aninhamento
- **Short-Circuit**: Operacoes caras por ultimo
- **Funcoes**: < 20 linhas, max 3 parametros

### Ciclo Review → Refactoring

```
/ultrathink-review          →  Identifica problemas
skill 'refactoring'         →  Guia como corrigir
/review-staged              →  Verifica se ficou limpo
commit                      →  Um refactoring por commit
```

---

## Economizando Tokens

| Abordagem | Tokens no comeco da conversa |
|-----------|--------|
| Sem skills (tudo no CLAUDE.md) | ~89.000 |
| Com skills (47 customizadas, so nome e descricao) | ~3.300 |

O texto inteiro de uma skill so entra quando ela e usada.

---

## Referencias

- **Claude Code Best Practices:** [github.com/shanraisshan/claude-code-best-practice](https://github.com/shanraisshan/claude-code-best-practice)
- **Claude Code in Action (Curso):** [anthropic.skilljar.com/claude-code-in-action](https://anthropic.skilljar.com/claude-code-in-action)
- **Claude Code Docs:** [docs.anthropic.com](https://docs.anthropic.com)
- **OWASP Top 10:** [owasp.org](https://owasp.org)
- **WCAG 2.0:** [w3.org/WAI/WCAG21/quickref](https://www.w3.org/WAI/WCAG21/quickref)

---

## Licenca

MIT License - Use e modifique livremente.

---

**Criado por FelipeNess** | **Atualizado em 26/12/2026**

> *"Code is reference, history, and functionality - it must be readable as a journal."*

> *"De um certo ponto adiante nao ha volta. Esse e o ponto que deve ser alcancado."*
> -- Franz Kafka
