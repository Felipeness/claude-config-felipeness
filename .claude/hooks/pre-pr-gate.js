#!/usr/bin/env node
// PreToolUse (Bash|PowerShell): criar PR, no GitHub (`gh pr create`) ou no Azure DevOps (`az repos pr create`),
// só roda com título e corpo no padrão, verificar-entrega sem FALHOU e o check do repositório
// (~/.claude/checks.json) verde. O que não deu para conferir, nega.
// Emergência: o usuário digita `! gh pr create ...` no prompt, que não passa por hook.
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { BASH, COM_PRAZO, NO_WINDOWS } = require('./trava/comum.js');
const { achadosDaBranch } = require('./trava/mencao.js');
const { descreve } = require('./trava/mencao-regras.js');

const RAIZ = path.join(os.homedir(), '.claude');
const ENTREGA = path.join(RAIZ, 'skills', 'verificar-entrega', 'scripts', 'check.sh');
const CHECKS = path.join(RAIZ, 'checks.json');
const PROVAS = path.join(RAIZ, '.state', 'provas-pr');
const ENTREGA_MAX_MS = 120_000;
const CHECK_MAX_MS = 420_000;
const SAIDA_MAX_BYTES = 50 * 1024 * 1024;

const TITULO_RE = /^(?:feat|fix|chore|refactor|docs|test|style|perf|ci|build|revert)(?:\([\w./-]+\))?!?: (?![A-Z])\S/;
const CARD_RE = /(?:Card|Jira):[^\n]*(?:https?:\/\/\S+|N\/A)/;
const ASSINATURA_RE = /claude-session:|co-authored-by:\s*claude|generated with \[?claude|claude\.ai\/code|noreply@anthropic/i;

// Cada ferramenta tem as suas letras: `-t` é o título no gh e a branch de destino no az.
const OPCOES = {
  gh: { t: 'title', b: 'body', F: 'body-file', B: 'base', H: 'head', R: 'repo' },
  az: { t: 'base', 'target-branch': 'base', s: 'head', 'source-branch': 'head', d: 'body', description: 'body' },
};
const COM_VALOR = new Set(['title', ...Object.values(OPCOES.gh), ...Object.values(OPCOES.az)]);
const PREFIXOS = new Set(['rtk', 'proxy', 'command', 'env', 'time', 'nohup', 'sudo', 'if', 'then', 'else', 'while', 'do', '!', '{']);
const ATRIBUICAO_RE = /^([A-Za-z_]\w*)=([\s\S]*)$/;
// Marca o pedaço que só o shell sabe resolver (variável de laço, saída de outro comando).
const OPACO = '\uFFFC';

// Quebra do próprio gate nega a PR, em vez de deixar passar calado.
process.on('uncaughtException', (erro) => {
  process.stderr.write(`Gate de PR quebrou e não conferiu nada: ${erro.stack}`);
  process.exit(2);
});

const evento = JSON.parse(fs.readFileSync(0, 'utf8'));
const texto = evento.tool_input?.command ?? '';
if (/\bpr[\s\\`]+(?:create|new)\b/.test(texto)) {
  const comandos = leComandos(texto, { powershell: evento.tool_name === 'PowerShell', pasta: evento.cwd });
  const criacoes = comandos.filter(ferramentaDaPr);
  if (criacoes.length > 0) responde(criacoes.map((criacao) => avalia(criacao, comandos)));
}

// Qual ferramenta cria a PR neste comando: 'gh', 'az' ou nenhuma.
function ferramentaDaPr({ palavras }) {
  const pr = palavras.findIndex((p, i) => p === 'pr' && ['create', 'new'].includes(palavras[i + 1]));
  if (pr < 1 || palavras.some((p) => ['--dry-run', '--help', '-h'].includes(p))) return undefined;
  return /(?:^|[\\/])(gh|az)(?:\.exe|\.cmd)?$/i.exec(palavras[0])?.[1].toLowerCase();
}

// Primeiro o que é barato, tudo de uma vez; o check pesado só roda quando o resto já está certo.
function avalia(criacao, comandos) {
  const opcao = leOpcoes(criacao.palavras, ferramentaDaPr(criacao));
  const raiz = git(criacao.pasta, 'rev-parse', '--show-toplevel');
  if (!raiz) return { problemas: [`${criacao.pasta} não é um repositório git que eu consiga ler. Entre no clone com cd e repita.`] };

  const { base, problemas } = achaBase(raiz, opcao);
  const checks = checksDoRepositorio(raiz, base);
  problemas.push(...problemasDaBranch(raiz, opcao.head), ...problemasDoTexto(opcao, corpoDaPr(opcao, criacao, comandos), checks), ...problemasDeMencao(raiz, base));
  if (problemas.length > 0) return { problemas };
  return { raiz, checks, ...confere(raiz, base, checks) };
}

function responde(resultados) {
  const problemas = resultados.flatMap((r) => r.problemas ?? []);
  if (problemas.length > 0) {
    return escreve({ permissionDecision: 'deny', permissionDecisionReason: `PR não criada. Corrija e repita o comando:\n\n${problemas.map((p) => `- ${p}`).join('\n')}` });
  }
  const resumo = resultados.map((r) => `verificar-entrega sem falha; ${r.checks.length > 0 ? `check verde: ${provas(r.checks)}` : `NENHUM teste rodou, ${CHECKS} não tem check para o que mudou em ${clonePrincipal(r.raiz)}`}`);
  const avisos = resultados.flatMap((r) => r.avisos);
  const cobranca = avisos.length > 0 ? `\nAvisos: corrija o que for defeito do seu diff; o que ficar, conte ao usuário na conversa, não na descrição.\n${avisos.join('\n')}` : '';
  escreve({ additionalContext: `Gate de PR: ${resumo.join(' | ')}.${cobranca}` }, `Gate de PR: ${resumo.join(' | ')}. ${avisos.length} aviso(s).`);
}

function escreve(decisao, systemMessage) {
  process.stdout.write(JSON.stringify({ systemMessage, hookSpecificOutput: { hookEventName: 'PreToolUse', ...decisao } }));
}

// ---------- título e corpo ----------

function problemasDoTexto({ title, head }, corpo, checks) {
  const problemas = [];
  // Fork (`--head dono:branch`) segue o padrão do projeto alheio.
  const daCasa = !head?.includes(':');
  if (!title || title.includes(OPACO)) problemas.push('Passe --title com o texto literal, não consegui ler o título.');
  else if (daCasa && !TITULO_RE.test(title)) problemas.push(`Título fora do padrão "tipo(escopo): descrição em minúscula": ${title}`);

  if (corpo === undefined) return [...problemas, 'Não consegui ler a descrição. Grave num arquivo que já exista antes deste comando e passe --body-file com o caminho literal.'];
  if (daCasa && !CARD_RE.test(corpo)) problemas.push('Falta a linha do card na descrição: "Card: <link do card>" ou "Card: N/A (motivo)".');
  if (ASSINATURA_RE.test(`${title}\n${corpo}`)) problemas.push('Tire a assinatura de ferramenta do título ou da descrição.');
  const semProva = checks.filter(({ prova }) => !semCrase(corpo).includes(semCrase(prova)));
  if (semProva.length > 0) problemas.push(`Falta a prova. Cole esta linha no fim da descrição (eu rodo agora e só libero se passar):\nRodei: ${provas(checks)}, passou neste commit.`);
  return problemas;
}

function semCrase(texto) {
  return texto.replace(/`/g, '');
}

function provas(checks) {
  return checks.map(({ prova }) => prova).join(' e ');
}

function corpoDaPr(opcao, criacao, comandos) {
  const arquivo = opcao['body-file'];
  if (!arquivo) return opcao.body;
  if (arquivo === '-') return criacao.corpo ?? leArquivo(criacao.pasta, criacao.entrada);
  const caminho = resolve(criacao.pasta, arquivo);
  const gravador = comandos.findLast((c) => c.saidas.some((saida) => mesmoCaminho(resolve(c.pasta, saida), caminho)));
  // Gravado neste mesmo comando: o que está no disco agora é velho.
  if (gravador) return gravador.palavras[0] === 'cat' ? gravador.corpo : undefined;
  return leArquivo(criacao.pasta, arquivo);
}

function leOpcoes(palavras, ferramenta) {
  const lidas = {};
  const curta = ferramenta === 'az' ? /^-([tsd])=?([\s\S]+)?$/ : /^-([tbFBHR])=?([\s\S]+)?$/;
  for (let i = 0; i < palavras.length; i++) {
    const [, longa, colado] = /^--([\w-]+)(?:=([\s\S]*))?$/.exec(palavras[i]) ?? curta.exec(palavras[i]) ?? [];
    const nome = OPCOES[ferramenta][longa] ?? longa;
    if (!COM_VALOR.has(nome)) continue;
    lidas[nome] = colado ?? palavras[++i];
    // No az cada texto depois de --description é uma linha. "- item" tem espaço e ainda é texto.
    while (ferramenta === 'az' && nome === 'body' && i + 1 < palavras.length && !/^-\S*$/.test(palavras[i + 1])) lidas.body += `\n${palavras[++i]}`;
  }
  return ferramenta === 'az' ? comoNoGh(lidas) : lidas;
}

// O az lê arquivo por `@caminho` e aceita a branch pelo nome completo da ref.
function comoNoGh({ body, base, head, ...resto }) {
  const nomeCurto = (ref) => ref?.replace(/^refs\/heads\//, '');
  const texto = body?.startsWith('@') ? { 'body-file': body.slice(1) } : { body };
  return { ...resto, ...texto, base: nomeCurto(base), head: nomeCurto(head) };
}

// Título e corpo a trava de comandos já lê. Aqui é o que a branch leva junto: nome, commits, arquivos novos e linhas somadas.
function problemasDeMencao(raiz, base) {
  const achados = base ? achadosDaBranch(raiz, base) : [];
  return achados.length > 0 ? [`A branch cita IA ou mostra como o trabalho foi feito:\n${descreve(achados)}`] : [];
}

// ---------- git ----------

function git(pasta, ...args) {
  const r = spawnSync('git', ['-C', pasta, ...args], { encoding: 'utf8', timeout: 15_000 });
  return r.status === 0 ? r.stdout.trim() : undefined;
}

function achaBase(raiz, { repo, base }) {
  const remoto = repo ? remotoDe(raiz, repo) : 'origin';
  if (!remoto) return { problemas: [`Nenhum remote deste clone aponta para ${repo}. Rode de dentro do clone certo.`] };
  const ref = base ? `${remoto}/${base}` : git(raiz, 'rev-parse', '--abbrev-ref', `${remoto}/HEAD`);
  if (!ref) return { problemas: ['Passe --base: não sei qual é a branch padrão deste repositório.'] };
  const adiante = git(raiz, 'rev-list', '--count', `${ref}..HEAD`);
  if (adiante === undefined) return { problemas: [`A base ${ref} não existe aqui. Rode git fetch ${remoto} e passe --base com o nome literal.`] };
  if (adiante === '0') return { problemas: [`Nenhum commit a mais que ${ref} em ${raiz}. Pasta, branch ou base errada.`] };
  return { base: ref, problemas: [] };
}

function remotoDe(raiz, repo) {
  const alvo = repo.replace(/\.git$/, '').split('/').slice(-2).join('/').toLowerCase();
  const linha = git(raiz, 'remote', '-v')?.split('\n').find((l) => l.toLowerCase().replace(/(?:\.git)? \(\w+\)$/, '').endsWith(alvo));
  return linha?.split('\t')[0];
}

function problemasDaBranch(raiz, head) {
  const problemas = [];
  const sujos = git(raiz, 'status', '--porcelain', '--untracked-files=no');
  if (sujos !== '') problemas.push(`Há mudança sem commit, então o que eu testaria não é o que vai na PR:\n${sujos?.split('\n').slice(0, 5).join('\n')}`);

  const branch = head?.split(':').pop();
  const commit = git(raiz, 'rev-parse', 'HEAD');
  const estaNela = !branch || [branch, `origin/${branch}`].some((ref) => git(raiz, 'rev-parse', '--verify', '-q', `${ref}^{commit}`) === commit);
  if (!estaNela) problemas.push(`--head ${branch} não é o commit desta pasta. Rode de onde essa branch está aberta e já enviada.`);
  return problemas;
}

// ---------- prova ----------

function clonePrincipal(raiz) {
  return path.dirname(git(raiz, 'rev-parse', '--path-format=absolute', '--git-common-dir'));
}

// Toda chave do checks.json que mora neste repositório: a raiz, ou a subpasta que o diff toca.
// Worktree usa o check do clone principal. "prova" é o texto que entra na descrição no lugar do comando.
function checksDoRepositorio(raiz, base) {
  if (!fs.existsSync(CHECKS)) return [];
  const casas = [raiz, clonePrincipal(raiz)];
  const mudados = base && git(raiz, 'diff', '--name-only', `${base}...HEAD`)?.split('\n');
  return Object.entries(JSON.parse(fs.readFileSync(CHECKS, 'utf8'))).flatMap(([chave, valor]) => {
    const { completo: comando, prova = `\`${comando}\`` } = typeof valor === 'string' ? { completo: valor } : valor;
    const dentro = casas.map((casa) => path.relative(casa, chave).replace(/\\/g, '/')).find((d) => !/^(?:\.\.|[a-z]:)/i.test(d));
    const vale = dentro === '' || (dentro && (!mudados || mudados.some((arquivo) => arquivo.startsWith(`${dentro}/`))));
    return vale && comando ? [{ pasta: path.join(raiz, dentro), comando, prova }] : [];
  });
}

// Só sucesso é guardado: vermelho pode ser banco fora do ar, e aí repetir faz sentido.
function confere(raiz, base, checks) {
  const chave = [git(raiz, 'rev-parse', 'HEAD^{tree}'), git(raiz, 'merge-base', base, 'HEAD'), JSON.stringify(checks)].join('\n');
  const prova = path.join(PROVAS, `${createHash('sha1').update(chave).digest('hex')}.json`);
  if (fs.existsSync(prova)) return JSON.parse(fs.readFileSync(prova, 'utf8'));

  const entrega = roda([ENTREGA, base], raiz, ENTREGA_MAX_MS, { SO_COMMITADO: '1' });
  if (entrega.status === 1) return { problemas: [`verificar-entrega falhou:\n${itens(entrega.saida, 'FALHOU').join('\n') || cauda(entrega.saida)}`] };
  // Só vale como verde se o script chegou ao fim: status 0 sem RESULTADO é script que não conferiu.
  if (entrega.status !== 0 || !entrega.saida.includes('RESULTADO:')) return { problemas: [`verificar-entrega não chegou ao fim (${entrega.motivo}):\n${cauda(entrega.saida)}`] };

  const acaba = Date.now() + CHECK_MAX_MS;
  for (const { pasta, comando } of checks) {
    const teste = roda(['-c', comando], pasta, Math.max(1000, acaba - Date.now()));
    if (teste.status !== 0) return { problemas: [`\`${comando}\` não passou em ${pasta} (${teste.motivo}):\n${cauda(teste.saida)}`] };
  }

  const resultado = { avisos: itens(entrega.saida, 'ATENCAO') };
  fs.mkdirSync(PROVAS, { recursive: true });
  fs.writeFileSync(prova, JSON.stringify({ raiz, base, checks, ...resultado }));
  return resultado;
}

function roda(args, cwd, limite, env = {}) {
  const r = spawnSync(BASH, ['-c', COM_PRAZO, String(Math.ceil(limite / 1000)), ...args], { cwd, encoding: 'utf8', maxBuffer: SAIDA_MAX_BYTES, env: { ...process.env, ...env } });
  const saida = `${r.stdout ?? ''}${r.stderr ?? ''}`.replace(/\x1b\[[0-9;]*m/g, '').replace(/\r/g, '');
  return { status: r.status, saida, motivo: r.error?.code ?? (r.status === 124 || r.status === 137 ? `passou de ${limite / 1000} s` : `saída ${r.status}`) };
}

// A linha do item e as linhas recuadas logo abaixo, que dizem arquivo e linha.
function itens(saida, nivel) {
  return saida.match(new RegExp(`^ {2}${nivel} .*(?:\\n {10,}.*)*`, 'gm')) ?? [];
}

function cauda(saida) {
  return saida.trimEnd().split('\n').slice(-40).join('\n');
}

// ---------- caminhos ----------

function resolve(pasta, caminho) {
  const local = caminho.replace(/^~(?=[\\/]|$)/, os.homedir());
  return path.resolve(pasta, NO_WINDOWS ? local.replace(/^\/tmp(?=\/|$)/, os.tmpdir()).replace(/^\/([a-zA-Z])(?=\/|$)/, '$1:/') : local);
}

function mesmoCaminho(a, b) {
  return path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
}

function leArquivo(pasta, arquivo) {
  const caminho = arquivo && resolve(pasta, arquivo);
  return caminho && fs.existsSync(caminho) ? fs.readFileSync(caminho, 'utf8') : undefined;
}

// ---------- leitura do comando ----------

// Lê a linha como o shell leria e devolve os comandos simples, com aspas, heredoc, variável e cd
// resolvidos. Assim texto que só cita `gh pr create` (heredoc de script, grep, echo) não conta.
function leComandos(linha, { powershell, pasta }) {
  const escape = powershell ? '`' : '\\';
  const comandos = [];
  const variaveis = {};
  let pastaAtual = pasta;
  let i = 0;

  bloco();
  return comandos;

  function casa(regex) {
    regex.lastIndex = i;
    const achado = regex.exec(linha);
    if (achado) i = regex.lastIndex;
    return achado;
  }

  // Lê até `fim` (o parêntese que fecha a substituição) e devolve os comandos desse trecho.
  function bloco(fim) {
    const doBloco = [];
    const heredocs = [];
    let atual = { palavras: [], saidas: [] };
    const fecha = () => {
      if (atual.palavras.length > 0 || atual.entrada) doBloco.push(registra(atual));
      atual = { palavras: [], saidas: [] };
    };
    while (i < linha.length && linha[i] !== fim) {
      if (casa(/\r?\n/y)) {
        fecha();
        for (const heredoc of heredocs.splice(0)) heredoc.comando.corpo = corpoDoHeredoc(heredoc);
      } else if (casa(/[ \t\r]+|#[^\n]*/y)) continue;
      else if (casa(/[;&|)]/y)) fecha();
      else if (casa(/\(/y)) subshell();
      else if (casa(/<<</y)) atual.corpo = proximaPalavra();
      else if (/[<>]/.test(linha[i])) redireciona(atual, heredocs);
      else atual.palavras.push(palavra());
    }
    fecha();
    return doBloco;
  }

  function subshell() {
    const pastaDeFora = pastaAtual;
    const internos = bloco(')');
    i++;
    pastaAtual = pastaDeFora;
    return internos;
  }

  function redireciona(comando, heredocs) {
    if (/^\d$/.test(comando.palavras.at(-1)) && /\d/.test(linha[i - 1])) comando.palavras.pop();
    const heredoc = casa(/<<-?[ \t]*(\\|["'])?(\w+)["']?/y);
    if (heredoc) return heredocs.push({ comando, literal: Boolean(heredoc[1]), fim: heredoc[2] });
    if (casa(/[<>]\(/y)) return subshell();
    if (casa(/</y)) return (comando.entrada = proximaPalavra());
    casa(/>>?[&|]?/y);
    comando.saidas.push(proximaPalavra());
  }

  function corpoDoHeredoc({ fim, literal }) {
    const [, corpo] = casa(new RegExp(`([\\s\\S]*?)(?:^\\t*${fim}[ \\t\\r]*(?=\\n|$(?![\\s\\S])|\\))|$(?![\\s\\S]))`, 'my'));
    return literal ? corpo : corpo.replace(/\\([$`\\])/g, '$1');
  }

  function proximaPalavra() {
    casa(/[ \t]+/y);
    return palavra();
  }

  function palavra() {
    const inicio = i;
    let valor = '';
    while (i < linha.length && !/[\s;&|<>()]/.test(linha[i])) {
      const blocoPs = powershell && casa(/@(["'])\r?\n([\s\S]*?)\r?\n\1@/y);
      const ansi = !powershell && casa(/\$'((?:[^'\\]|\\[\s\S])*)'/y);
      if (blocoPs) valor += blocoPs[2];
      else if (ansi) valor += ansi[1].replace(/\\n/g, '\n').replace(/\\(.)/g, '$1');
      else if (casa(/'/y)) valor += ate("'");
      else if (casa(/"/y)) valor += entreAspas();
      else valor += pedaco();
    }
    // Caractere que não abre palavra (parêntese solto) não pode prender o laço.
    if (i === inicio) i++;
    return valor;
  }

  function ate(fim) {
    const corte = linha.indexOf(fim, i);
    const trecho = linha.slice(i, corte < 0 ? undefined : corte);
    i += trecho.length + 1;
    return trecho;
  }

  function entreAspas() {
    let valor = '';
    while (i < linha.length && linha[i] !== '"') valor += pedaco(true);
    i++;
    return valor;
  }

  function pedaco(entreAspasDuplas = false) {
    if (linha[i] === escape) return escapado(entreAspasDuplas);
    if (linha[i] === '$') return cifrao();
    if (casa(/`[^`]*`?/y)) return OPACO;
    return linha[i++];
  }

  function escapado(entreAspasDuplas) {
    const seguinte = linha[i + 1] ?? '';
    i += 2;
    if (seguinte === '\n') return '';
    if (powershell) return seguinte === 'n' ? '\n' : seguinte;
    return entreAspasDuplas && !/["\\$`]/.test(seguinte) ? `\\${seguinte}` : seguinte;
  }

  function cifrao() {
    if (casa(/\$\(\([^\n]*?\)\)/y)) return OPACO;
    if (casa(/\$\(/y)) return valorDe(subshell());
    const variavel = casa(/\$(?:env:)?(\w+)|\$\{(?:env:)?(\w+)\}/iy);
    if (variavel) return valorDaVariavel(variavel[1] ?? variavel[2]);
    if (casa(/\$\{[^}]*\}|\$[?!@*#]/y)) return OPACO;
    i++;
    return '$';
  }

  function valorDaVariavel(nome) {
    return variaveis[nome] ?? process.env[nome] ?? OPACO;
  }

  // `$(cat <<'EOF' ...)`, `$(cat arquivo)` e `$(< arquivo)` têm valor conhecido; o resto não.
  function valorDe(internos) {
    const [comando, ...outros] = internos;
    if (!comando || outros.length > 0 || !['cat', 'Get-Content', undefined].includes(comando.palavras[0])) return OPACO;
    const alvo = comando.entrada ?? comando.palavras.slice(1).find((p) => !p.startsWith('-'));
    return (comando.corpo ?? leArquivo(comando.pasta, alvo) ?? OPACO).trimEnd();
  }

  function registra(comando) {
    const palavras = comando.palavras;
    const atribuicoes = (palavras[0] === 'export' ? palavras.slice(1) : palavras).map((p) => ATRIBUICAO_RE.exec(p));
    if (atribuicoes.every(Boolean)) for (const [, nome, valor] of atribuicoes) variaveis[nome] = valor;
    else tiraPrefixos(palavras);

    if (/^(?:cd|chdir|sl|pushd|Set-Location|Push-Location)$/i.test(palavras[0])) pastaAtual = resolve(pastaAtual, palavras[1] ?? '~');
    if (/^(?:ba|z)?sh$/.test(palavras[0]) && /^-\w*c$/.test(palavras[1])) comandos.push(...leComandos(palavras[2] ?? '', { powershell: false, pasta: pastaAtual }));
    comando.pasta = pastaAtual;
    comandos.push(comando);
    return comando;
  }

  function tiraPrefixos(palavras) {
    while (PREFIXOS.has(palavras[0]) || ATRIBUICAO_RE.test(palavras[0] ?? '')) palavras.shift();
    if (palavras[0] !== 'timeout') return;
    palavras.splice(0, palavras.findIndex((p) => /^\d/.test(p)) + 1);
    tiraPrefixos(palavras);
  }
}
