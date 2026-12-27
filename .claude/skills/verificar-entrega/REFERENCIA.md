# Referência dos detectores

Leia antes de mexer no `check.py`, no `desenho.py` ou no `lang.py`. No dia a dia não precisa.

## Como o gate roda

`check.sh` só chama o `check.py`, que lê o diff uma vez e passa por oito blocos. Sai com 0 (limpo ou só avisos), 1 (falhou) ou 2 (não conseguiu rodar, e aí ninguém conferiu nada).

- `SO_COMMITADO=1` ignora arquivo que ainda não está no git. O gate de PR usa assim, porque arquivo solto na pasta não vai na PR.
- O bloco MENCAO não tem regra própria: chama `~/.claude/hooks/trava/mencao.js --diff`, a mesma regra da trava de comandos.
- O risco sai do tamanho e do caminho dos arquivos. A lista de caminhos arriscados é a `RISCO_RE` do `check.py`.

Antes de instalar qualquer mudança:

```bash
python ~/.claude/skills/verificar-entrega/scripts/test_check.py
```

São mais de 200 casos, cada um num repositório de verdade em pasta temporária, em cerca de um minuto. Passe um filtro para rodar só um bloco: `test_check.py check.py "SOBRAS "`. **Toda regra nova entra com um caso que acusa e um que cala.**

## O bloco DESENHO

Mora no `scripts/desenho.py`. Só olha o diff, não o legado.

Complexidade, tamanho, aninhamento e número de parâmetros são medidos também na base: só vira
achado o que este diff criou ou piorou. Função que já passava de 40 linhas só volta a aviso se
crescer 10 ou mais. O par da função é a de mesmo nome; sem ela, a que tem metade das linhas
iguais. Código que só mudou de arquivo não conta como novo.

### Como ele lê o código: linguagem primeiro, parser depois

`scripts/lang.py` segue sempre a mesma ordem:

1. **Detecta a linguagem.** Extensão, depois shebang, depois conteúdo. `.phtml` sem `<?`
   é HTML, não PHP, e sai da análise.
2. **Escolhe o motor mais preciso que existir**, e registra qual usou:

| Linguagem | Motor | Disponibilidade |
|---|---|---|
| Python | `ast` da stdlib | sempre |
| TypeScript, JavaScript | compilador do TypeScript **do projeto analisado** | quando há `node_modules/typescript` subindo a partir do arquivo |
| resto, e TS sem a lib | tokenizador com máscara de literais | sempre |

3. **Mascara os literais** antes de qualquer contagem. Uma máquina de estados por
   caractere apaga comentário de linha e de bloco, string com escape, template literal
   com `${}` aninhado, regex de JS e heredoc de PHP, preservando linhas e colunas.

Sem isso, chave dentro de string conta igual a chave de bloco. Num teste, um trecho com
5 `{` no fonte tinha só 1 real; os outros 4 estavam em regex, string, template e
comentário.

**A máscara também serve de filtro de comentário.** Linha cujo conteúdo sumiu na máscara
era comentário ou literal, e os detectores que precisam do fonte cru (os que procuram
texto dentro de string) a ignoram. É isso que impede o gate de reprovar a própria
documentação.

### Por que não medir aninhamento por indentação

Indentação conta continuação de linha, dict multilinha e chamada encadeada como se fossem
aninhamento. Medindo um arquivo de políticas de acesso de um projeto real:

| Método | Funções | > 20 linhas | nesting ≥ 3 |
|---|---|---|---|
| indentação | 45 | 22 | **34** |
| `python-ast` | 45 | 20 | **7** |

O 34 era artefato. O número real de funções com aninhamento de controle de fluxo ≥ 3 é 7.
Qualquer relatório que tenha usado o primeiro número está errado nesse ponto.

**Forma.** Vale para toda linguagem. Função acima de 40 linhas, aninhamento ≥ 3 e mais de 3 parâmetros são aviso.
Complexidade cognitiva acima de 15 reprova, se a função nasceu assim ou subiu mais de 2 pontos neste diff: cabe
uma guarda a mais, não um ramo novo. Cada `if`, laço, `catch` e ternário soma 1 mais o nível em que está; `else if`
e ternário em cadeia somam 1. É exata em TypeScript, JavaScript e Python, e aproximada pelas chaves nas outras.

**Busca que virou laço.** Só em TypeScript e JavaScript. Função que já existia e passou a acumular num `let` dentro de
um `for` reprova: `find`, `filter`, `some` e `reduce` dizem o mesmo sem estado. Laço com `await` e `while` ficam de
fora. Nasceu de uma troca de `findLast` por laço, feita porque o `lib` do tsconfig era antigo. O conserto era o `lib`.

Nessas duas, a saída é escrever o motivo na função, num comentário `shortcut:`. A reprovação vira aviso.

**A mesma régua a cada edição.** O hook `~/.claude/hooks/piora-do-codigo.js` chama `check.py --edicao` depois de todo
Edit, Write e comando de shell que mudou código, mesmo o que terminou em erro, e compara cada função com ela mesma antes
da edição. O que reprovaria a PR volta na hora, e o que continuar pior segura o fim do turno, uma vez. Ficam só para o
gate: edição pelo PowerShell, que não traz o diff; o que chega por `git pull`, `merge`, `rebase` ou `stash pop`, que pode
ser código de outra pessoa; e mais de 30 arquivos de uma vez.

**C#, Go e Rust.** As regras próprias ficam em `verificar-entrega-<dotnet|go|rust>/scripts/desenho_<nome>.py`, e o
porquê de cada uma no `SKILL.md` da mesma pasta. O `regras.py` carrega e aplica só em linha nova; sem a pasta, a
linguagem fica com a forma e a duplicação. O resto dos eixos abaixo é de JS, TS, PHP e Python. Mexeu numa dessas regras,
rode também `bash scripts/bateria/rodar.sh <dotnet|go|node|python|rust>`.

**Tipos.** `any`, `!` non-null, `as X` forçado (`as const`, `as unknown` e `as Error` passam).

**Imutabilidade.** Mutação de parâmetro recebido (`param.push`, `param.campo =`), e
reatribuição no-op depois de mutar in place (`dados["itens"] = itens` logo após um `append`).

**Estado.** `global` e estado mutável de módulo. Em JS/TS, linha adicionada que atribui
propriedade custom em `window` (`window.__flag = true`, `window['flag'] = 1`, incluindo
`+=` e afins) sai como ATENÇÃO — escrita nativa passa (`location`, `name`, `status`,
`opener` e handlers `on*`), e só o primeiro nível acusa, porque o `window.x` de um
`window.x.y =` já foi acusado onde nasceu. Veio de um caso real, a flag
`__handlersRegistrados` que o gate deixou passar.

**Big-O.** `await` dentro de laço, e três ou mais `await` independentes em sequência que
caberiam num `Promise.all`. Awaits encadeados, em que um usa o resultado do anterior, são
ignorados de propósito.

**Idempotência.** Handler `POST`/`PUT` que insere sem nenhuma guarda contra reenvio: sem
chave de idempotência, sem constraint única, sem `ON CONFLICT`, sem lock. Sai como aviso e
não como falha, porque nem toda escrita precisa, mas quem decide isso é uma pessoa.

**Nomeação e organização.** Variável de 1 ou 2 caracteres fora de laço, número mágico,
`export default` e import de barrel file.

**CQS.** Função com nome de query (`get`, `list`, `find`, `fetch`, `is`, `has`, `resolve`)
executando escrita. Isso é `FALHOU`, não aviso: `get_permissions` fazendo cinco escritas de
cache é o motivo de ninguém conseguir prever o efeito colateral de uma função chamada "get".

**Padrões locais.** Os sete da tabela da SKILL.md, cada um saído de um incidente real. Mais dois estruturais: **flag escrita e nunca lida** no repositório (uma
`somente_interno` prometia uma garantia que o código não implementava) e
**arquivos irmãos com 60%+ de linhas idênticas no mesmo diff, quando o diff introduz ou
aumenta essa semelhança** (duas páginas quase iguais recebendo o mesmo patch,
PR após PR, sem ninguém apontar). O par também é medido na base do diff:
gêmeos que já nasceram assim, recebendo patch paralelo com
similaridade estável não reportam nada — a folga é o maior entre 2 pontos percentuais e
2 linhas comuns líquidas no lado menor do par.

### Calibração

A regra de token exige registro de rota **mais** leitura de `authorization` **mais** corpo
de resposta carregando o token, e ignora respostas com `error`/`message`. Sem isso todo
middleware de auth que devolve `401 {error: 'No token'}` viraria falso positivo.

`!` só é checado em `.ts`/`.tsx`, e comentários são ignorados em todos os eixos de linha.
JavaScript não tem non-null assertion, e `// janela baixa!)` não é código.

Os eixos por linha distinguem diff vazio de contexto ausente: arquivo tocado só com
remoção fica em silêncio (o legado não é do diff), enquanto arquivo novo, untracked ou
fora de repo é analisado inteiro. Sem essa distinção, uma PR que só removia código
acusava uma flag de `window` que estava no arquivo desde sempre.

**Um gate que grita errado é um gate que ninguém lê.** Se aparecer falso positivo, aperte a
regra no `desenho.py` e rode a bateria antes de commitar. Ela vive no fim deste arquivo.

### Se o RUNTIME não tiver como ser detectado

O script procura, nessa ordem: `engines.node` no `package.json`, `.nvmrc`, `FROM node:` no
Dockerfile, tag de imagem em `.deploy/values/*.yaml`. Se não achar nenhum, ele avisa e você
descobre e anota. Rodar `node --check` com a versão local não prova nada se produção roda outra.

## Higiene de PRs abertas

Semanal, 5 minutos:

```bash
gh search prs --owner <org> --author <você> --state open --limit 300 \
  --json number,repository,title,createdAt,updatedAt \
  --jq '.[]|select(.updatedAt < (now-60*86400|todate))|"\(.updatedAt[0:10]) \(.repository.nameWithOwner)#\(.number) :: \(.title)"'
```

Para cada uma: mergeia, refatia ou fecha. Não existe quarta opção.

Ao fechar, comenta o motivo. A branch continua no remoto e reabrir é um clique, então
fechar não perde nada — mas fechar em silêncio confunde quem acompanhava.

Duplicatas do mesmo trabalho (mesmo título, PRs diferentes) fecham todas menos a mais
recente, e a que fica referencia as outras.

## Bateria de regressão dos detectores

Antes de mexer no `desenho.py`, garanta que estes casos continuam com o resultado esperado.
Os fixtures são o código real dos incidentes. Os casos de irmãos (7, 7b e 7c) rodam
sozinhos: `bash scripts/bateria_irmaos.sh`. O caso 15 também, com o commit real como
fixture: `bash scripts/bateria_estado_window.sh`.

| # | Caso | Esperado |
|---|---|---|
| 1 | handler `GET /token` devolvendo `c.json({ jwt })` | 1 FALHOU |
| 2 | middleware de auth devolvendo `401 {error:'No token'}` | 0 (falso positivo) |
| 3 | comentário JS com `janela baixa!)` | 0 (falso positivo) |
| 4 | `['Bearer',' '].join('')` | 1 FALHOU |
| 5 | `addEventListener('message')` sem `event.origin` | 1 FALHOU |
| 6 | `var L = '<?php echo ... ?>'` | 1 FALHOU |
| 7 | dois arquivos NOVOS com 90%+ de linhas iguais | 1 FALHOU |
| 7b | gêmeos pré-existentes na base recebendo patch paralelo idêntico | 0 (falso positivo) |
| 7c | par a 50% na base que o diff eleva acima do limiar | 1 FALHOU |
| 8 | `as Usuario` | 1 ATENÇÃO |
| 9 | `as const`, `as Error`, `as unknown` | 0 (falso positivo) |
| 10 | 3 awaits independentes seguidos | 1 ATENÇÃO |
| 11 | 3 awaits encadeados (um usa o anterior) | 0 (falso positivo) |
| 12 | `param.push(...)` e `param.campo = ...` | 1 ATENÇÃO cada |
| 13 | `POST` que insere sem guarda de reenvio | 1 ATENÇÃO |
| 14 | arquivo limpo do `src/features` | 0 FALHOU |
| 15 | `window.__flag = true` adicionado (negativos: `location`, `on*`, método, leitura, comentário, diff só de remoção) | 1 ATENÇÃO |
| 16 | query montando `Map`/`Set` local e devolvendo (`countIncoming`) | 0 (falso positivo, caso 7 da bateria de padrões) |
| 17 | `Set` local mais `registry.set(` externo na mesma query | 1 FALHOU (caso 8) |
| 18 | `import { X as Y }` / `export { X as Y }` (alias, inclusive multi-linha) mais um `value as Tipo` real | 1 ATENÇÃO (caso 9) |
| 19 | query montando `new HttpParams().set(...)` em cadeia, `params = params.set(...)` e `new HttpContext().set(...)` | 0 (falso positivo, caso 10 da bateria de padrões) |
| 20 | builder local mais `cache.set(` externo na mesma query | 1 FALHOU (caso 11) |

Os casos 2, 3, 7b, 9, 11 e 14 são negativos, e existem porque eu já quebrei cada um deles. A
primeira regra de token casava com qualquer middleware que lesse `authorization`; a de `!`
casava com prosa em português; e uma versão dos eixos por linha ficava muda quando não havia
contexto git, porque `adds` vinha vazio e eu pulava tudo. **Toda regra nova precisa de um
caso negativo junto.**

