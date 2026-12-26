// uso: node comparar.mjs --base origin/main --sonda src/x.sonda.ts -- npx tsx src/x.sonda.ts
// A sonda imprime uma linha JSON por caso: {"caso":"...","saida":...} ou {"caso":"...","erro":"..."}
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';

const LIMITE_MS = 120_000;
const SAIDA = { igual: 0, mudou: 1, naoRodou: 2, semEvidencia: 3 };

const args = process.argv.slice(2);
const corte = args.indexOf('--');
if (corte < 0 || !args.includes('--base') || !args.includes('--sonda')) {
  console.error('uso: comparar.mjs --base <ref> --sonda <arquivo> -- <comando>');
  process.exit(SAIDA.naoRodou);
}
const opcao = nome => args[args.indexOf(nome) + 1];
const comando = args.slice(corte + 1).join(' ');
const sonda = opcao('--sonda');
const git = (...a) => execFileSync('git', a, { maxBuffer: 1 << 30 });
const raiz = git('rev-parse', '--show-toplevel').toString().trim();
const base = git('merge-base', opcao('--base'), 'HEAD').toString().trim();

function rodar(pasta, rotulo) {
  const r = spawnSync(comando, { cwd: pasta, shell: true, encoding: 'utf8', timeout: LIMITE_MS, maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(`${rotulo}: comando saiu com ${r.status ?? r.error?.code}\n${r.stderr.slice(-1500)}`);
  const casos = new Map();
  for (const linha of r.stdout.split(/\r?\n/).filter(l => l.startsWith('{"caso"'))) {
    const { caso, ...resultado } = JSON.parse(linha);
    if (casos.has(caso)) throw new Error(`${rotulo}: caso repetido "${caso}"`);
    casos.set(caso, JSON.stringify(resultado));
  }
  return casos;
}

// Dentro do repo de proposito: o Node sobe as pastas e acha o node_modules sem junction.
const copia = mkdtempSync(join(raiz, '.base-'));
let codigo = SAIDA.naoRodou;
try {
  execFileSync('tar', ['-xf', '-'], { cwd: copia, input: git('-C', raiz, 'archive', base) });
  mkdirSync(dirname(join(copia, sonda)), { recursive: true });
  copyFileSync(join(raiz, sonda), join(copia, sonda));

  const antes = rodar(copia, 'base 1');
  const antes2 = rodar(copia, 'base 2');
  const depois = rodar(raiz, 'head');

  const nomes = [...new Set([...antes.keys(), ...depois.keys()])];
  const instaveis = nomes.filter(n => antes.get(n) !== antes2.get(n));
  const mudaram = nomes.filter(n => !instaveis.includes(n) && antes.get(n) !== depois.get(n));
  for (const n of mudaram) console.log(`MUDOU ${n}\n  base ${antes.get(n)}\n  head ${depois.get(n)}`);
  for (const n of instaveis) console.log(`INSTAVEL ${n} (a base discorda de si mesma, nao comparado)`);
  const comparados = nomes.length - instaveis.length;
  console.log(`${comparados} comparados, ${mudaram.length} mudaram, ${instaveis.length} instaveis, base ${base.slice(0, 8)}`);
  codigo = comparados === 0 ? SAIDA.semEvidencia : mudaram.length ? SAIDA.mudou : SAIDA.igual;
} catch (e) {
  console.error(e.message);
} finally {
  rmSync(copia, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
process.exitCode = codigo;
