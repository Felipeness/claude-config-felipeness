---
paths:
  - "**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs,go,py,rs,cs}"
---

# Preferências de código

Alvo: tipos de ponta a ponta, erro que aparece no monitoramento, teste automático e código fácil de ler.

Severidade:
- **Hard**, nunca quebrar: sem `any`, sem erro engolido, timeout em chamada externa.
- **Strong**, quebrar com justificativa: função com menos de 20 linhas, early return, composição em vez de herança.
- **Soft**, critério do time: nomes e nome de teste.

## Leitura
- Reduzir carga cognitiva decide o empate. O arquivo lê de cima para baixo, como jornal: manchete, depois detalhe.
- Um nível de abstração por função. Até 3 parâmetros; mais que isso, objeto. Strategy map, state machine e setup de teste podem passar de 20 linhas.
- Condição positiva (`isActive`, não `!isNotActive`). Três ou mais operandos viram predicado nomeado. A checagem barata vem primeiro.
- Variável declarada perto do uso. Nome concreto: `retryAfterMs`, não `timeout`; `userPayments`, não `data`.
- Comentário só para o porquê. Se precisa explicar o quê, renomear.
- Módulo fundo: interface simples que esconde complexidade. Teste, tipo e lógica juntos por feature, não por camada.
- Tell don't ask: `order.shippingCity()`, não `order.getCustomer().getAddress().getCity()`.
- O código grita o domínio, não o framework.

## Fluxo
- Guard clause e early return, caminho feliz no fim. Máximo de 2 níveis; no terceiro, extrair função.
- Hash map ou strategy map no lugar de switch e cadeia de if.
- Operações independentes em paralelo (`Promise.all`, `errgroup`), sempre com limite quando N varia (`p-limit`, buffered channel).
- Operação longa aceita cancelamento: `AbortController`, `context.Context`.
- Nada de goroutine ou promise solta sem tratar erro e encerrar.

## Tipos
- Nada de `interface{}` sem necessidade em Go. Type hints em Python.
- Sem `as` para forçar tipo e sem `!`: escrever o narrowing e tratar o `undefined`.
- Discriminated union em vez de flags booleanas. Branded type em vez de string solta (`UserId` não é `PostId`).
- Validar na boundary (Zod, pydantic) e confiar dentro. Parse, don't validate.
- Função total: o retorno mostra todos os casos. Switch de union é exaustivo (`never` ou ts-pattern).
- `as const` em vez de `enum`. Named export em vez de default, menos onde o framework exige.
- Import direto do arquivo, sem barrel, menos na API pública de um pacote.

## Estrutura
- Regra de negócio em função pura, side effect nas bordas.
- Composição em vez de herança, menos com Liskov genuíno ou exigência do framework.
- Imutável por padrão. Sem estado global mutável.
- CQS: ou lê ou altera. Exceção: operação atômica (`pop`, `getOrCreate`, `compareAndSwap`), onde separar criaria race condition.
- Declarativo: `.map` e `.filter` antes de `for`.
- Sem abstração para uso único: 3 linhas repetidas valem mais. Sem interface 1:1 por classe só para testar.
- Antes de criar, procurar o que já existe. Editar arquivo existente antes de criar outro.
- Substituir, não deprecar. Apagar o código antigo e o comentado.
- Não pôr docstring, comentário nem tipo em código que a mudança não tocou.
- Lib e API: conferir a versão atual antes de usar.

## Erros e dados
- Erro esperado do negócio é Result ou Either. Exception é para falha do sistema.
- Tratar o erro específico na boundary, sem try/catch genérico e sem cenário impossível. `catch {}` vazio é proibido: logar ou propagar.
- Mensagem com a operação, sem "failed to": `"create user: %w"`.
- Timeout e limite de retry explícitos, nunca o default da lib.
- Escrita idempotente: SET em vez de INCREMENT, idempotency key.
- Toda query com LIMIT. Sem N+1: buscar em lote.
- Nunca passar `req.body` direto para o banco: allowlist de campos.
- Chave de cache leva o nome da query que substitui, não da entidade. TTL curto para dado volátil, longo para referência, sem prazo e com invalidação explícita para agregado.
- Log em JSON com `requestId`, `userId`, `operation` e `durationMs`. ERROR acorda alguém, WARN é para investigar, INFO é evento de negócio, DEBUG é para dev. Nunca PII, token ou senha.

## Testes
- Nome com verbo na 3ª pessoa, sem "should": `rejectsInvalidPayment`.
- Teste ao lado do arquivo (`.test.ts`), não em `__tests__/`.
- Serviço: integração antes de unitário, com Testcontainers para o banco e zero estado compartilhado. Unitário para função pura com regra complexa.
- Mock do que não controla (API externa, relógio), fake do que controla (repositório em memória). Nunca mock do que está testando.
- Variação de entrada e saída vira table-driven. Invariante de negócio vira property-based (`@fast-check/vitest`).
