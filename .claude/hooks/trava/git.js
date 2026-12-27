// Padrão de mensagem de commit e de nome de branch.
const { spawnSync } = require('node:child_process');
const { Bloqueio, caminhoLocal, pastaDoComando } = require('./comum.js');
const { GIT, INICIO } = require('./sintaxe.js');

const TIPOS_DE_COMMIT = ['feat', 'fix', 'chore', 'refactor', 'docs', 'test', 'style', 'perf', 'ci', 'build', 'revert'];
const TIPOS_DE_BRANCH = ['feat', 'fix', 'chore', 'refactor', 'docs', 'test', 'perf', 'ci'];
const BRANCHES_FIXAS = ['main', 'master', 'develop', 'staging', 'HEAD'];
const TIPOS = TIPOS_DE_COMMIT.join('|');
const COMMIT_RE = new RegExp(`^(${TIPOS})(\\([a-zA-Z0-9_./-]+\\))?!?: (.+)`);
const BRANCH_RE = new RegExp(`^(${TIPOS_DE_BRANCH.join('|')})\\/([A-Z]+-\\d+-)?[a-z0-9-]+$`);
const CHAMA_COMMIT_RE = new RegExp(INICIO + GIT + String.raw`commit\b`);
// O nome vem na mesma linha: na de baixo de `git branch` ja e outro comando.
const CRIA_BRANCH_RE = new RegExp(INICIO + GIT + String.raw`(?:checkout\s+-b|switch\s+(?:-c|--create)|branch(?!\s+(?:-|\d?[<>])))[ \t]+(?:"([^"]+)"|'([^']+)'|([^\s"';&|)<>]+))`);
const MAXIMO_DA_PRIMEIRA_LINHA = 72;

function mensagemDoCommit(trecho) {
  const heredoc = trecho.match(/\s(?:(?:-[a-zA-Z]*m|--message)[=\s]*"\$\(cat|(?:-F|--file)[=\s]*-)\s*<<-?\s*['"]?(\w+)['"]?\s*\n([\s\S]*?)\n\s*\1/);
  if (heredoc) return heredoc[2].trim();
  const citada = trecho.match(/\s(?:-[a-zA-Z]*m|--message)[=\s]*(?:"([^"]+)"|'([^']+)')/);
  return citada ? citada[1] ?? citada[2] : null;
}

function branchAtual(comando, cwd) {
  const pasta = comando.match(/git\s+-C\s+(?:"([^"]+)"|'([^']+)'|(\S+))\s/);
  const alvo = pasta ? ['-C', caminhoLocal(pasta[1] || pasta[2] || pasta[3])] : [];
  const { status, stdout } = spawnSync('git', [...alvo, 'rev-parse', '--abbrev-ref', 'HEAD'], {
    cwd: pastaDoComando(comando, cwd), encoding: 'utf8', timeout: 2000,
  });
  return status === 0 ? (stdout || '').trim() : '';
}

function checaPrimeiraLinha(linha) {
  const partes = linha.match(COMMIT_RE);
  if (!partes) {
    throw new Bloqueio(
      'BLOCKED: mensagem de commit fora do padrão.',
      `Formato: tipo(escopo): descrição em minúscula. Tipos: ${TIPOS_DE_COMMIT.join(', ')}.`,
      'Exemplos: feat(ABC-1234): add gamification scoring  |  chore: update dependencies',
      `Recebido: ${linha}`,
    );
  }
  if (/^[A-Z]/.test(partes[3])) {
    throw new Bloqueio(
      'BLOCKED: a descrição do commit começa com letra minúscula.',
      `Sugestão: ${linha.replace(/: ([A-Z]{2,}|.)/, (inicio) => inicio.toLowerCase())}`,
    );
  }
  if (linha.length > MAXIMO_DA_PRIMEIRA_LINHA) {
    throw new Bloqueio(
      `BLOCKED: primeira linha do commit com ${linha.length} caracteres, máximo ${MAXIMO_DA_PRIMEIRA_LINHA}.`,
      'Encurte a primeira linha e leve o detalhe para um segundo -m.',
      `Recebido: ${linha}`,
    );
  }
}

function checaTicket(linha, branch) {
  const ticket = branch.match(/[A-Z]+-\d+/)?.[0];
  if (!ticket || linha.includes(ticket)) return;
  throw new Bloqueio(
    `BLOCKED: a branch ${branch} é do ticket ${ticket} e o commit não cita.`,
    `Sugestão: ${linha.replace(new RegExp(`^(${TIPOS})(\\([^)]*\\))?(!?:)`), `$1(${ticket})$3`)}`,
  );
}

function checaMensagem(comando, mensagem, cwd) {
  // Mensagem em variável ou substituição só existe na hora de rodar.
  if (!mensagem || mensagem.startsWith('$')) return;
  const primeiraLinha = mensagem.split('\n')[0].trim();
  checaPrimeiraLinha(primeiraLinha);
  checaTicket(primeiraLinha, branchAtual(comando, cwd));
}

// "shell" é o comando sem o que é só texto: commit citado num heredoc não conta.
function checaCommit(comando, shell, cwd) {
  if (!/\bcommit\b/.test(shell)) return;
  const indice = shell.search(CHAMA_COMMIT_RE);
  if (indice < 0) return;
  const trecho = comando.slice(indice);
  if (/--amend/.test(trecho) && !/\s(?:-[a-zA-Z]*m|--message)[=\s]/.test(trecho)) return;
  checaMensagem(comando, mensagemDoCommit(trecho), cwd);
}

function sugereBranch(nome) {
  const [tipo, ...resto] = nome.includes('/') ? nome.split('/') : ['', nome];
  const certo = TIPOS_DE_BRANCH.find((t) => t === tipo || (tipo.length > 2 && (t.startsWith(tipo.slice(0, 3)) || tipo.startsWith(t.slice(0, 3)))));
  const palpite = /bug|fix|erro/i.test(nome) ? 'fix' : 'feat';
  const [, ticket = '', descricao] = resto.join('-').match(/^([A-Z]+-\d+-)?(.*)$/);
  return `${certo || palpite}/${ticket}${descricao.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
}

function checaBranch(shell) {
  if (!/\b(?:checkout|switch|branch)\b/.test(shell)) return;
  const nome = shell.match(CRIA_BRANCH_RE)?.slice(1).find(Boolean);
  if (!nome || nome.startsWith('$') || BRANCHES_FIXAS.includes(nome) || BRANCH_RE.test(nome)) return;
  throw new Bloqueio(
    `BLOCKED: nome de branch fora do padrão: ${nome}`,
    `Formato: tipo/TICKET-descricao-curta ou tipo/descricao-curta. Tipos: ${TIPOS_DE_BRANCH.join(', ')}.`,
    `Sugestão: ${sugereBranch(nome)}`,
  );
}

module.exports = { checaBranch, checaCommit, checaMensagem };
