// Comandos de Bash que destroem trabalho, dado ou infraestrutura, ou que imprimem credencial.
// Cada regra é [o que é, o que fazer em vez disso, padrão].
const fs = require('node:fs');
const path = require('node:path');
const { Bloqueio, DESCARTAVEL, SO_O_USUARIO, caminhoLocal, pastaDoComando } = require('./comum.js');
const {
  BIN, FIM, GIT, INICIO_VISIVEL, OPCOES, RESTO, comoOShellLe, naPosicao, semPadraoDeBusca, soCodigo, soComandos,
} = require('./sintaxe.js');

const PUSH = `Em branch sua use --force-with-lease. Na main, master e develop não force. ${SO_O_USUARIO}`;
const PROTEGIDA = String.raw`(?:refs\/heads\/)?(?:main|master|develop)${FIM}`;
const opcao = (nomes) => String.raw`${RESTO}\s(?:${nomes})${FIM}`;

const DO_GIT = [
  ['push forçado', PUSH, String.raw`push(?=\s)${opcao(String.raw`-\w*f\w*|--force|--mirror|--prune`)}`],
  ['push forçado (+ref)', PUSH, String.raw`push(?=\s)${RESTO}\s\+\S`],
  ['push forçado em branch protegida', SO_O_USUARIO, String.raw`push(?=${RESTO}\s--force)${RESTO}[\s:]${PROTEGIDA}`],
  ['apaga branch protegida no remoto', SO_O_USUARIO, String.raw`push(?=\s)(?:(?=${opcao(String.raw`--delete|-\w*d`)})${RESTO}\s|${RESTO}\s:)${PROTEGIDA}`],
  ['git reset --hard', `Para mover a branch sem perder o que não foi commitado, use git reset --keep. ${SO_O_USUARIO}`, `reset${opcao('--hard')}`],
  ['git clean -f', 'Liste com git clean -nd e apague os arquivos um a um.', String.raw`clean(?!${opcao(String.raw`-[a-zA-Z]*n[a-zA-Z]*|--dry-run`)})${opcao(String.raw`-\w*f\w*|--force`)}`],
  // --staged sozinho só tira do index; com --worktree ele descarta o arquivo.
  ['descarta todas as mudanças locais', 'Restaure arquivo por arquivo: git restore <caminho>.', String.raw`(?:checkout|restore)(?=\s)(?!(?=${opcao('--staged|-S')})(?!${opcao('--worktree|-W')}))${RESTO}\s["']?(?::\/|:[(~]top\)|\.\/?|\*)${FIM}`],
  ['troca de branch jogando fora as mudanças', 'Faça commit antes de trocar.', String.raw`(?:checkout|switch)${opcao(String.raw`-\w*f\w*|--force|--discard-changes`)}`],
  ['git branch -D', 'Use git branch -d, que só apaga o que já foi mesclado.', String.raw`branch(?:${opcao(String.raw`-\w*D\w*`)}|(?=${opcao(String.raw`-\w*d\w*|--delete`)})${opcao(String.raw`-\w*f\w*|--force`)})`],
  ['apaga stash ou histórico', `Deixe como está e avise o usuário. ${SO_O_USUARIO}`, String.raw`(?:stash\s+(?:drop|clear)|filter-branch|filter-repo(?!\s+--(?:version|analyze))|reflog\s+(?:expire|delete)|prune|gc${RESTO}\s--prune=(?:now|all)|update-ref${opcao('-d|--delete')})${FIM}`],
];

const DE_PROGRAMA = [
  ['publica ou despublica pacote', `Ensaie com --dry-run. ${SO_O_USUARIO}`, String.raw`(?:(?:npm|pnpm|yarn|bun|cargo|uv)\s+${OPCOES}(?:un)?publish${FIM}(?!${RESTO}--dry-run(?!=false))|twine${BIN}\s+upload\b)`],
  ['apaga recurso na AWS', `No S3, ensaie com --dryrun. ${SO_O_USUARIO}`, String.raw`aws${BIN}${RESTO}\s(?:s3\s+(?:rb\s|rm\s(?!${RESTO}--dryrun)${RESTO}--recursive)|[a-z][\w-]*\s+(?:batch-)?(?:delete|terminate|purge)-|kms\s+schedule-key-deletion)`],
  ['destrói infraestrutura', `Mostre antes o plano com terraform plan -destroy. ${SO_O_USUARIO}`, String.raw`(?:terraform|tofu|terragrunt|pulumi|cdk)${BIN}${RESTO}\s(?:destroy|state\s+rm|apply${RESTO}\s-destroy)${FIM}`],
  ['apaga volume do Docker', SO_O_USUARIO, String.raw`(?:docker|podman|docker-compose)${BIN}${RESTO}\s(?:volume\s+(?:rm|remove|prune)|system\s+prune${RESTO}--volumes|(?:down|rm)${RESTO}\s(?:-\w*v\w*|--volumes)${FIM})`],
  ['apaga recurso do Kubernetes', SO_O_USUARIO, String.raw`(?:kubectl|helm)${BIN}${RESTO}\s(?:delete|uninstall)\s`],
  ['escreve direto em disco ou apaga banco', SO_O_USUARIO, String.raw`(?:(?:mkfs[.\w]*|dropdb)${BIN}|dd${BIN}${RESTO}\s(?:if=|of=\/dev\/))`],
  ['chmod 777', 'Use 755 em pasta e 644 em arquivo.', String.raw`chmod(?=\s)${RESTO}\s0?777${FIM}`],
  ['zera o banco pela ferramenta de migração', `Vale também para banco local. ${SO_O_USUARIO}`, String.raw`(?:prisma\s+(?:migrate\s+reset|db\s+push${RESTO}\s--(?:force-reset|accept-data-loss))|artisan\s+(?:migrate:(?:fresh|reset)|db:wipe)|(?:rails|rake)\s+db:(?:drop|reset)|dotnet\s+ef\s+database\s+drop|supabase\s+db\s+reset|typeorm\s+schema:drop|mysqladmin\s${RESTO}\sdrop)\b`],
  ['apaga no GitHub', SO_O_USUARIO, String.raw`gh${BIN}\s+(?:repo\s+(?:delete|archive)|(?:release|secret|variable|issue)\s+(?:delete|remove)|api${RESTO}\s(?:-X\s*|--method[=\s]\s*)["']?(?:DELETE|delete))\b`],
  ['comando de sistema sem volta', SO_O_USUARIO, String.raw`(?:format(?:\.com)?\s+[a-zA-Z]:|(?:[Ff]ormat-[Vv]olume|[Cc]lear-[Dd]isk)\s|wmic\s${RESTO}\scall\s+create|certutil\S*\s${RESTO}-urlcache|wsl\S*\s${RESTO}--unregister|vssadmin\s${RESTO}delete|robocopy\s${RESTO}\/{1,2}(?:mir|MIR|purge|PURGE)\b|shutdown(?:\.exe)?\s${RESTO}(?:-|\/{1,2})[srpg]\b)`],
  ['apaga o Redis', SO_O_USUARIO, String.raw`redis-cli${BIN}${RESTO}\s(?:flush(?:all|db)|FLUSH(?:ALL|DB))\b`],
  ['apaga árvore pelo cmd', SO_O_USUARIO, String.raw`(?:rd|rmdir|del|erase|RD|RMDIR|DEL|ERASE)\b[^;&|\n]*\s\/{1,2}[sS](?=[\s"']|$)`],
  ['apaga chave do registro', SO_O_USUARIO, String.raw`(?:reg|REG)(?:\.exe)?\s+(?:delete|DELETE)\b`],
  ['cria tarefa agendada', SO_O_USUARIO, String.raw`(?:schtasks|SCHTASKS)(?:\.exe)?\s+\/{1,2}(?:create|CREATE)\b`],
];

const BAIXA = 'Baixe para um arquivo, leia e só então rode.';
const BANCO = `Vale também para banco local. ${SO_O_USUARIO}`;
const CLIENTE_SQL = String.raw`\b(?:psql|mysql|mariadb|sqlite3|sqlcmd)\b`;
const APAGA_SQL = String.raw`\b(?:drop\s+(?:table|database|schema)\b|truncate\b|delete\s+from\s+[\w.]+\s*(?:[;~"']|$))`;
const EM_QUALQUER_LUGAR = [
  ['escreve direto em disco', SO_O_USUARIO, />\s*\/dev\/(?:sd|nvme|disk)/],
  ['script da internet direto no shell', BAIXA, /\b(?:curl|wget|irm|iwr|Invoke-(?:WebRequest|RestMethod))\b[^\n;]*\|\s*(?:(?:sudo|env)\s+(?:-\S+\s+)*)?(?:\S*\/)?(?:(?:(?:ba|z|da)?sh|iex|Invoke-Expression)\b|(?:python3?|node)(?:\s+-)?\s*(?:$|[;&\n]))/i],
  ['script da internet direto no shell', BAIXA, /(?:\b(?:(?:ba|z|da)?sh(?:\s+-\w+)*|source|eval)|(?:^|[\s;&|])\.)\s+["']?[<$]\(\s*(?:curl|wget)\b/],
  ['script da internet direto no shell', BAIXA, /\b(?:iex|Invoke-Expression)\b[^\n;]*\b(?:irm|iwr|Invoke-(?:WebRequest|RestMethod)|DownloadString)\b/i],
  // O comando que apaga vem depois do cliente ou chega nele pelo pipe.
  ['apaga dado no banco', BANCO, new RegExp(CLIENTE_SQL + String.raw`${RESTO}(?:<<[\s\S]*|["'][^"']*)?` + APAGA_SQL, 'i')],
  ['apaga dado no banco', BANCO, new RegExp(APAGA_SQL + String.raw`[^\n]*\|\s*(?:docker\s[^|;&\n]*\s)?` + CLIENTE_SQL, 'i')],
  ['apaga dado no banco', BANCO, /\bmongosh?\b[^\n]*(?:dropDatabase[(~]|\.drop[(~]|deleteMany[(~][{~]\s*\}\))/],
];
const SQL_NO_CODIGO_RE = /\bexecute\w*\(\s*["'`][^"'`]*\bdrop\s+(?:table|database)\b/i;

const comGit = ([nome, saida, fonte]) => [nome, saida, GIT + fonte];
const NA_POSICAO = [...DO_GIT.map(comGit), ...DE_PROGRAMA];
const NA_POSICAO_RE = naPosicao(NA_POSICAO.map(([, , fonte]) => fonte));

function regraViolada(lido) {
  const citada = EM_QUALQUER_LUGAR.find(([, , padrao]) => padrao.test(lido));
  if (citada) return citada;
  if (!NA_POSICAO_RE.test(lido)) return null;
  return NA_POSICAO.find(([, , fonte]) => naPosicao([fonte]).test(lido));
}

function checaRegras(lido) {
  const regra = regraViolada(lido);
  if (regra) throw new Bloqueio(`BLOCKED: ${regra[0]}.`, regra[1]);
}

// ---------- Remoção recursiva ----------
// Raiz, home e a pasta atual já são barradas pelo próprio Claude Code em qualquer modo.
const REMOVE_RE = naPosicao([`(?:${[
  String.raw`rm${BIN}(?=[^;&|\n]*\s(?:-\w*[rR]\w*|--recursive))`,
  String.raw`(?:Remove-Item|ri|rm|rd|rmdir|del)\b(?=[^;|\n]*\s-r(?:ec\w*)?\b)`,
  String.raw`rimraf(?=\s)`,
  String.raw`rsync(?=[^;&|\n]*\s--delete)`,
  String.raw`find(?=\s${RESTO}\s-delete(?=[\s"']|$))`,
  GIT + String.raw`worktree\s+remove(?=[^;&|\n]*\s(?:-f|--force)\b)`,
  GIT + String.raw`rm(?=[^;&|\n]*\s(?:-\w*f\w*|--force)\b)(?![^;&|\n]*\s--cached\b)`,
].join('|')})([^;&|\n]*)`], 'gi');
// Python, Node, Ruby e .NET: só julga alvo escrito na chamada; variável passa.
const REMOVE_CODIGO_RE = /(?:\brmtree\(|\brm_rf\(|\bDirectory\]::Delete\(|\b(?:rm|rmSync|rmdirSync)\((?=[^;\n]*recursive))\s*(r?(["'`])([^"'`\n]+)\2(?=\s*[,)])|[^;\n]*?(?:home\(|expanduser|HOME|USERPROFILE)[^;\n]*)/g;
const ATRIBUICAO_RE = /(?:^|[;&|\n{][ \t]*|\bexport\s+)\$?([A-Za-z_]\w*)[ \t]*=[ \t]*(\$\(mktemp -d\)|"[^"]*"|'[^']*'|[^\s;&|]+)/g;
const CD_RE = /(?:^|[;&|\n{][ \t]*)(?:cd|pushd|Set-Location)\s+("[^"]*"|'[^']*'|[^\s;&|]+)/g;
const ABSOLUTO_RE = /^(?:[\\/~$]|[A-Za-z]:)/;
// Redirecionamento e -ErrorAction não são alvo da remoção.
const RUIDO_RE = /\d?>>?\s*\S*|\s-(?:ErrorAction|WarningAction|ea)\s+\S+/gi;

const alvosDe = (texto) => (texto.replace(RUIDO_RE, ' ').match(/"[^"]*"|'[^']*'|[^\s,]+/g) || [])
  .filter((alvo) => !/^(?:-|["'\\]?$|\{\}|\+$)/.test(alvo)).map((alvo) => alvo.replace(/["']/g, ''));
const foraDoDescartavel = (caminho) => caminho.includes('..') || !DESCARTAVEL.test(caminho);

// Resolve variável atribuída no próprio comando e o último cd antes da remoção.
function resolvedorDeAlvo(lido, indice) {
  const variaveis = new Map();
  const expande = (texto) => texto.replace(/\$\{?([A-Za-z_]\w*)\}?/g, (tudo, nome) => variaveis.get(nome) ?? tudo);
  for (const [, nome, valor] of lido.matchAll(ATRIBUICAO_RE)) {
    variaveis.set(nome, valor === '$(mktemp -d)' ? '/tmp/mktemp' : expande(valor.replace(/^["']|["']$/g, '')));
  }
  const limpa = (texto) => expande(texto.replace(/["']/g, '')).replace(/\\/g, '/');
  let base = null;
  for (const [, pasta] of lido.slice(0, indice).matchAll(CD_RE)) {
    const destino = limpa(pasta);
    if (ABSOLUTO_RE.test(destino)) base = destino;
    else if (base) base = path.posix.join(base, destino);
  }
  return (alvo) => {
    const solto = limpa(alvo);
    return path.posix.normalize(base && !ABSOLUTO_RE.test(solto) ? `${base}/${solto}` : solto);
  };
}

// Sem alvo escrito, ele vem do find, do xargs ou do pipe: vale o que foi procurado na linha.
function alvoPerdido(lido, remocao) {
  const resolve = resolvedorDeAlvo(lido, remocao.index);
  const alvos = alvosDe(remocao[1]).map(resolve);
  if (!alvos.length && !/\b(?:xargs|find|remove-item|ri)\b|\s-(?:exec|ok)/i.test(remocao[0])) return null;
  const antes = lido.slice(lido.lastIndexOf('\n', remocao.index) + 1, remocao.index);
  const vemDaBusca = !alvos.length || /\sfind\s/.test(` ${remocao[0]}`);
  if (!vemDaBusca) return alvos.find(foraDoDescartavel) ?? null;
  return [...alvosDe(antes), ...alvos].every(foraDoDescartavel) ? remocao[0].trim() : null;
}

function checaRemocao(lido, codigo) {
  const porComando = [...lido.matchAll(REMOVE_RE)].map((remocao) => alvoPerdido(lido, remocao)).find(Boolean);
  const porCodigo = [...codigo.matchAll(REMOVE_CODIGO_RE)].find(([, trecho, , literal]) => foraDoDescartavel(literal || trecho));
  const perdido = porComando || porCodigo?.[0];
  if (!perdido) return;
  throw new Bloqueio(
    `BLOCKED: remoção recursiva fora de temporário e de pasta gerada: ${perdido.slice(0, 200)}`,
    'Arquivo versionado: git rm -r. Pasta de teste: crie em temporário e apague pelo caminho completo.',
    SO_O_USUARIO,
  );
}

// ---------- .env e credencial ----------
// .env não está no git: sobrescrever ou apagar um que já existe não tem volta.
const SOBRESCREVE_ENV_RE = /(?:(?<![>\d&])>\|?\s*|(?<!\bgit\s[^;&|\n]*)\b(?:cp|mv|rm|truncate|tee(?!\s+-a))\s[^;&|\n]*?)([^\s"';&|()<>]*\.env(?:\.prod\w*)?)["']?(?=\s*(?:$|[;&|\n]))/g;
const CHAVE = String.raw`(?:\.aws[\\/](?:credentials|sso[\\/]cache|cli[\\/]cache)|\bid_(?:rsa|dsa|ecdsa|ed25519)(?!\.pub|\w)|\.ssh[\\/](?:id_[\w*]+(?!\.pub|[\w*])|[\w.-]+\.pem)|\.kube[\\/]config\b|\.claude[\\/]\.credentials\.json|\.git-credentials\b|\.pgpass\b|[._]netrc\b|\.docker[\\/]config\.json|(?:[\\/]gh|GitHub CLI)[\\/]hosts\.yml|(?:~|\$\{?HOME\}?|USERPROFILE\}?|[\\/](?:Users|home)[\\/][^\\/\s]+)"?[\\/]\.npmrc\b)`;
const LE_CREDENCIAL_RE = new RegExp(String.raw`(?:\b(?:cat|tac|bat|head|tail|less|more|type|read|nl|sort|diff|vim?|code|grep|rg|sed|awk|cut|jq|xxd|od|strings|base64|cp|scp|tar|zip|curl|Get-Content|gc|Select-String|sls)(?=\s)[^\n;|&]*|\b(?:open|readFile\w*|read_text)\b[^\n;|&]*|<\s*["']?[^\s;|&]*)${CHAVE}|\bcurl\b[^\n;|&]*@\S*\.env\b`, 'i');
// Segredo na tela fica gravado na conversa. Dentro de $(...) ou seguido de pipe ele não aparece.
const SO_TELA = String.raw`(?![^;&|\n]*\s1?>\s*[^&\s])(?:"[^"]*"|'[^']*'|[^;&|\n"')])*["')]?\s*(?=$|[;&\n)])`;
const IMPRIME_SEGREDO_RE = new RegExp(`${INICIO_VISIVEL}(?:` + [
  String.raw`gh\s+auth\s+(?:token\b|status${RESTO}\s(?:-t|--show-token)\b)${SO_TELA}`,
  String.raw`aws\s${RESTO}(?:get-secret-value|export-credentials|--with-decryption|aws_secret_access_key)\b${SO_TELA}`,
  String.raw`(?:env|printenv)\s*(?=$|[;&\n])`,
  String.raw`(?:env|printenv)\s*\|\s*grep\s(?!${RESTO}\s-\w*[cq])(?=[^\n;&|]*(?:["'][^"']*)?(?:token|secret|key|senha|pass))${SO_TELA}`,
  String.raw`(?:printenv\s+|(?:echo|printf)\s[^;&|\n>]*(?<!-[nz]\s["']?)\$\{?)\w*(?:TOKEN|SECRET|PASSWORD|API_KEY|ACCESS_KEY)\b(?!:)\}?["']?${SO_TELA}`,
].join('|') + String.raw`)|\bgit\s+credential\s+fill\b`, 'i');

function checaSegredo(lido, codigo, cwd) {
  const pasta = pastaDoComando(lido, cwd);
  const env = [...lido.matchAll(SOBRESCREVE_ENV_RE)].find(([, alvo]) => fs.existsSync(path.resolve(pasta, caminhoLocal(alvo))));
  if (env) throw new Bloqueio(`BLOCKED: ${env[1]} já existe e o git não guarda cópia.`, 'Use a ferramenta Edit para mudar só a linha necessária.');
  if (!LE_CREDENCIAL_RE.test(semPadraoDeBusca(lido)) && !IMPRIME_SEGREDO_RE.test(lido) && !LE_CREDENCIAL_RE.test(codigoInline(codigo))) return;
  throw new Bloqueio('BLOCKED: leitura de credencial.', 'Use a ferramenta que consome a credencial, ou VAR="$(comando)", sem imprimir o conteúdo.');
}

// python -c "open('...credentials')": o arquivo aparece dentro do código, não como argumento.
const codigoInline = (codigo) => [...codigo.matchAll(/\b(?:open|readFile\w*|read_text)\b[^\n;|&]*/g)].map(([trecho]) => trecho).join('\n');

// O que um shell recebe pela entrada: echo ... | bash, printf '%s' '...' | sh e bash <<< '...'.
const CITADO = String.raw`"(?:\\[\s\S]|[^"\\])*"|'[^']*'`;
const PELA_ENTRADA_RE = new RegExp(
  String.raw`\b(?:echo|printf)\s+((?:${CITADO}|[^;&|\n"'])+)\|\s*(?:sudo\s+)?(?:\S*\/)?(?:ba|z|da)?sh(?:\s+-\w*)*\s*(?=$|[;&|\n)])|\b(?:ba|z|da)?sh\b[^\n;|&]*<<<\s*(${CITADO})`, 'g');

const textosDaEntrada = (codigo) => [...codigo.matchAll(PELA_ENTRADA_RE)].map(([, doTubo, daSeta]) => doTubo || daSeta)
  .flatMap((texto) => [texto, ...(texto.match(new RegExp(CITADO, 'g')) || []).map((citado) => citado.slice(1, -1))]);

function checaBash(comando, cwd) {
  const lido = comoOShellLe(soComandos(comando));
  const codigo = soCodigo(comando);
  textosDaEntrada(codigo).forEach((texto) => checaBash(texto, cwd));
  checaRegras(lido);
  if (SQL_NO_CODIGO_RE.test(codigo)) throw new Bloqueio('BLOCKED: apaga dado no banco.', BANCO);
  checaRemocao(lido, codigo);
  checaSegredo(lido, codigo, cwd);
}

module.exports = { checaBash, checaRegras };
