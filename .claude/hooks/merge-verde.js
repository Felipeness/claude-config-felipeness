#!/usr/bin/env node
// PreToolUse (Bash|PowerShell): "gh pr merge" so passa com todos os checks do PR verdes.
// Existe porque o GitHub Free nao deixa proteger branch de repositorio privado.
const fs = require('fs');
const { spawnSync } = require('child_process');

const ESPERA_CHECKS_APARECEREM_MS = 120000;
const CONTA_ALTERNATIVA = 'Felipeness';
const VERDE = new Set(['SUCCESS', 'SKIPPED', 'NEUTRAL']);
const RODANDO = new Set(['PENDING', 'EXPECTED']);
const FLAGS_COM_VALOR = new Set(['-R', '--repo', '-b', '--body', '-t', '--subject', '-F', '--body-file', '-A', '--author-email', '--match-head-commit']);

const HEREDOC = /<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n\s*\2(?=\n|$)/g;
const ASPAS = /"(?:\\.|[^"\\])*"|'[^']*'/g;
const MERGE = /(?:^|[;&|\n(])\s*(?:\w+=\S*\s+)*(?:rtk\s+(?:proxy\s+)?)?gh\s+pr\s+merge\b([^;&|\n)]*)/;
const ESPEROU = /gh\s+pr\s+checks\b[^|;&\n]*--watch[^|;&\n]*&&\s*(?:\w+=\S*\s+)*$/;

function acha(comando, cwd) {
  const textos = [];
  const limpo = comando
    .replace(HEREDOC, '')
    .replace(ASPAS, (t) => `Q${textos.push(t.slice(1, -1)) - 1}Q`)
    .replace(/\d?>&\d/g, '');
  const achado = MERGE.exec(limpo);
  if (!achado) return null;

  const volta = (t) => t.replace(/Q(\d+)Q/g, (_, i) => textos[Number(i)]);
  const antes = limpo.slice(0, achado.index + achado[0].indexOf('gh'));
  const args = achado[1].trim().split(/\s+/).filter(Boolean);
  if (args.includes('--disable-auto') || args.includes('--help') || ESPEROU.test(antes)) return null;

  const posRepo = args.findIndex((a) => a === '-R' || a === '--repo');
  const seletor = args.find((a, i) => !a.startsWith('-') && !/^[<>]/.test(a) && !FLAGS_COM_VALOR.has(args[i - 1]));
  const pasta = [...antes.matchAll(/(?:^|[;&\n])\s*cd\s+([^\s;&|]+)/g)].pop();
  return {
    seletor: seletor ? volta(seletor) : null,
    repo: posRepo >= 0 ? volta(args[posRepo + 1] ?? '') : null,
    cwd: pasta ? volta(pasta[1]).replace(/^\/([a-z])\//i, '$1:/') : cwd,
  };
}

function veredito(pr, agora) {
  const checks = pr.statusCheckRollup ?? [];
  if (checks.length === 0) {
    const recemAberto = agora - Date.parse(pr.createdAt) < ESPERA_CHECKS_APARECEREM_MS;
    return recemAberto ? 'os checks ainda nao apareceram' : null;
  }
  const estado = (c) => (c.state ? c.state : c.status === 'COMPLETED' ? c.conclusion : 'PENDING');
  const ruins = checks
    .map((c) => ({ nome: c.name ?? c.context, estado: estado(c) }))
    .filter((c) => !VERDE.has(c.estado));
  if (ruins.length === 0) return null;
  return ruins.map((c) => `${c.nome}: ${RODANDO.has(c.estado) ? 'ainda rodando' : c.estado}`).join('; ');
}

function le({ seletor, repo, cwd }) {
  const args = ['pr', 'view', ...(seletor ? [seletor] : []), ...(repo ? ['-R', repo] : []), '--json', 'number,createdAt,statusCheckRollup'];
  const roda = (env) => spawnSync('gh', args, { cwd, env, encoding: 'utf8', timeout: 20000 });
  const primeira = roda(process.env);
  if (primeira.status === 0) return JSON.parse(primeira.stdout);

  const token = spawnSync('gh', ['auth', 'token', '-u', CONTA_ALTERNATIVA], { encoding: 'utf8', timeout: 10000 }).stdout?.trim();
  const segunda = token ? roda({ ...process.env, GH_TOKEN: token }) : primeira;
  if (segunda.status === 0) return JSON.parse(segunda.stdout);
  throw new Error((segunda.stderr || segunda.error?.message || 'gh sem resposta').trim().split('\n')[0]);
}

function barra(motivo) {
  process.stderr.write(motivo);
  process.exitCode = 2;
}

function main() {
  const evento = JSON.parse(fs.readFileSync(0, 'utf8'));
  const alvo = acha(evento.tool_input?.command ?? '', evento.cwd);
  if (!alvo) return;
  try {
    const pr = le(alvo);
    const motivo = veredito(pr, Date.now());
    if (!motivo) return;
    barra(`PR #${pr.number} sem CI verde (${motivo}). Espere e mescle no mesmo comando: gh pr checks ${pr.number} --watch --fail-fast && gh pr merge ${pr.number} --merge`);
  } catch (erro) {
    barra(`Nao consegui ler os checks antes do merge: ${erro.message}`);
  }
}

if (require.main === module) main();
module.exports = { acha, veredito };
