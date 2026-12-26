// Rodar: node --test pre-pr-gate.test.mjs
// Repositório descartável em pasta temporária, com a base remota inventada por update-ref. O check.sh e o
// gh são de mentira: o primeiro responde o que o teste mandar, o segundo só acusa se alguém o chamar.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { after, before, beforeEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const HOOK = fileURLToPath(new URL('./pre-pr-gate.js', import.meta.url));
const CHECK = 'sh suite.sh';
const CARD = 'Card: N/A (chore/infra)';
const CORPO = `${CARD}\n\nRodei: \`${CHECK}\`, passou neste commit.`;
const LIMPO = "echo '  ok      nada'; echo 'RESULTADO: LIMPO.'";
let pasta;
let casa;
let repo;

const barra = (p) => p.replaceAll('\\', '/');
const unix = (p) => barra(p).replace(/^([A-Za-z]):/, (_, letra) => `/${letra.toLowerCase()}`);
const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', stdio: 'pipe' }).trim();
const entrega = (script) => writeFileSync(join(casa, '.claude/skills/verificar-entrega/scripts/check.sh'), `echo x >> "${unix(pasta)}/entrega.log"\n${script}\n`);
const suite = (script) => writeFileSync(join(pasta, 'suite-real.sh'), `echo x >> "${unix(pasta)}/suite.log"\n${script}\n`);
const checks = (conteudo) => writeFileSync(join(casa, '.claude/checks.json'), conteudo);
const vezes = (log) => (existsSync(join(pasta, log)) ? readFileSync(join(pasta, log), 'utf8').split('\n').length - 1 : 0);

function roda(command, { tool_name = 'Bash', cwd = repo } = {}) {
  const env = { ...process.env, USERPROFILE: casa, HOME: casa, PATH: `${join(pasta, 'bin')}${delimiter}${process.env.PATH}` };
  const r = spawnSync('node', [HOOK], { input: JSON.stringify({ tool_name, cwd, tool_input: { command } }), encoding: 'utf8', env });
  const saida = r.stdout ? JSON.parse(r.stdout) : undefined;
  return { status: r.status, erro: r.stderr, rodou: Boolean(saida), aviso: saida?.systemMessage, ...saida?.hookSpecificOutput };
}
const nega = (r, motivo) => {
  assert.equal(r.permissionDecision, 'deny', JSON.stringify(r));
  assert.match(r.permissionDecisionReason, motivo);
};
const libera = (r) => assert.ok(r.rodou && !r.permissionDecision && r.status === 0, JSON.stringify(r));
const criaNoAzure = (extra = '', corpo = CORPO) => `az repos pr create --target-branch main --title "fix(api): corrige fuso" --description '${corpo}' ${extra}`;
const cria = (extra = '', corpo = CORPO) => `gh pr create --base main --title "fix(api): corrige fuso" --body '${corpo}' ${extra}`;

before(() => {
  pasta = mkdtempSync(join(tmpdir(), 'gate-pr-'));
  casa = join(pasta, 'casa');
  repo = join(pasta, 'repo');
  mkdirSync(join(casa, '.claude/skills/verificar-entrega/scripts'), { recursive: true });
  mkdirSync(join(pasta, 'bin'));
  mkdirSync(join(pasta, 'outro'));
  mkdirSync(repo);
  for (const nome of ['gh', 'gh.cmd']) writeFileSync(join(pasta, 'bin', nome), `echo x > "${barra(pasta)}/gh.log"\n`);
  git('init', '-q', '-b', 'main');
  for (const [chave, valor] of [['user.name', 'teste'], ['user.email', 'teste@exemplo.com'], ['core.hooksPath', 'nenhum'], ['commit.gpgsign', 'false']]) git('config', chave, valor);
  git('remote', 'add', 'origin', 'https://github.com/dono/projeto.git');
  writeFileSync(join(repo, 'a.txt'), 'a');
  writeFileSync(join(repo, 'suite.sh'), `. "${unix(pasta)}/suite-real.sh"\n`);
  git('add', '.');
  git('commit', '-q', '-m', 'chore: base');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  git('checkout', '-q', '-b', 'fix/fuso');
  writeFileSync(join(repo, 'a.txt'), 'b');
  git('commit', '-q', '-am', 'fix: fuso');
});
beforeEach(() => {
  for (const sobra of ['casa/.claude/.state', 'entrega.log', 'suite.log']) rmSync(join(pasta, sobra), { recursive: true, force: true });
  checks(JSON.stringify({ [barra(repo)]: CHECK }));
  entrega(LIMPO);
  suite('exit 0');
});
after(() => {
  const chamouGh = existsSync(join(pasta, 'gh.log'));
  rmSync(pasta, { recursive: true });
  assert.ok(!chamouGh, 'o gate chamou o gh');
});

describe('quando roda', () => {
  const formas = {
    'depois de cd no estilo Git Bash': () => [`cd "${unix(repo)}" && git push -q 2>&1 | tail -1; ${cria('2>&1 | tail -2')}`, { cwd: pasta }],
    'depois de cd por variavel': () => [`R=${barra(repo)}; cd "$R" && ${cria()}`, { cwd: pasta }],
    'com rtk na frente': () => [`rtk proxy ${cria()}`],
    'com GH_TOKEN na frente': () => [`GH_TOKEN="$(gh auth token -u alguem)" ${cria()}`],
    'com timeout na frente': () => [`timeout 60 ${cria()}`],
    'com -R antes de pr': () => [cria().replace('gh pr', 'gh -R dono/projeto pr')],
    'com o apelido gh pr new': () => [cria().replace('create', 'new')],
    'com caminho completo do executavel': () => [cria().replace('gh', '"/c/Program Files/GitHub CLI/gh.exe"')],
    'dentro de $( )': () => [`URL=$(${cria()}) && echo "$URL"`],
    'dentro de bash -c': () => [`bash -c "${cria().replaceAll('"', '\\"').replaceAll('`', '\\`')}"`],
    'no Azure DevOps': () => [criaNoAzure()],
    'no Azure DevOps com letra curta, ref completa e uma linha por texto': () => [`az repos pr create -t refs/heads/main -s refs/heads/fix/fuso --title "fix: x" -d "- item" ${CORPO.split('\n\n').map((linha) => `'${linha}'`).join(' ')} --draft`],
    'quebrado em linhas': () => [cria().replaceAll(' --', ' \\\n  --')],
    'no PowerShell depois de sl': () => [`sl '${barra(repo)}'; ${cria()}`, { tool_name: 'PowerShell', cwd: pasta }],
    'no PowerShell com here-string': () => [`gh pr create --base main \`\n --title 'fix: x' --body @'\n${CORPO}\n'@`, { tool_name: 'PowerShell' }],
  };
  for (const [nome, forma] of Object.entries(formas)) {
    it(nome, () => {
      libera(roda(...forma()));
      assert.equal(vezes('suite.log'), 1);
    });
  }
});

describe('quando fica calado', () => {
  const alheios = [
    'gh pr view 12',
    'gh pr create --help',
    'az repos pr list --status active',
    'grep -rn "gh pr create" docs',
    'echo "rode gh pr create --title x"',
    "cat > t.py <<'E'\ncasos = ['gh pr create --title x']\nE\npython t.py",
    'git commit -m "docs: explica\n\ngh pr create --fill"',
    'ls # gh pr create',
  ];
  for (const comando of alheios) it(comando.split('\n')[0], () => assert.equal(roda(comando).rodou, false));
});

describe('titulo e corpo', () => {
  const comCorpo = (parte) => `gh pr create -B main -t "fix: x" ${parte}`;
  it('le heredoc na substituicao', () => libera(roda(comCorpo(`--body "$(cat <<'EOF'\n${CORPO}\nusa (parenteses) e "aspas"\nEOF\n)"`))));
  it('le heredoc sem aspas com crase escapada', () => libera(roda(comCorpo(`-b "$(cat <<EOF\n${CORPO.replaceAll('`', '\\`')}\nEOF\n)"`))));
  it('le stdin por heredoc', () => libera(roda(comCorpo(`-F - <<'EOF'\n${CORPO}\nEOF`))));
  it('le arquivo no caminho do Git Bash, por variavel e por cat', () => {
    writeFileSync(join(pasta, 'pr.md'), CORPO);
    libera(roda(comCorpo(`--body-file "${unix(pasta)}/pr.md"`)));
    libera(roda(`S="${unix(pasta)}"\n${comCorpo('--body-file="$S/pr.md"')}`));
    libera(roda(comCorpo(`--body "$(cat ${unix(pasta)}/pr.md)"`)));
  });
  it('usa o texto gravado no mesmo comando, nao o arquivo velho do disco', () => {
    writeFileSync(join(pasta, 'velho.md'), CORPO);
    nega(roda(`cat > ${unix(pasta)}/velho.md <<'EOF'\nsem nada\nEOF\n${comCorpo(`-F ${unix(pasta)}/velho.md`)}`), /linha do card/);
  });
  it('nega arquivo que nao existe', () => nega(roda(comCorpo('-F nao-existe.md')), /Não consegui ler a descrição/));
  it('nega --fill, que nao mostra titulo nem corpo', () => nega(roda('gh pr create -B main --fill'), /--title[\s\S]*descrição/));
  it('nega titulo com variavel de laco', () => nega(roda(`for t in a b; do gh pr create -B main -t "$t" -b '${CORPO}'; done`), /texto literal/));
  for (const linha of ['**Jira:** [ABC-12](https://empresa.atlassian.net/browse/ABC-12)', 'Card: https://dev.azure.com/empresa/projeto/_workitems/edit/12']) {
    it(`aceita ${linha}`, () => libera(roda(cria('', CORPO.replace(CARD, linha)))));
  }
  it('nega card sem link e sem motivo', () => nega(roda(cria('', CORPO.replace(CARD, 'Card: ABC-12'))), /linha do card/));
  it('le a descricao do Azure por @arquivo', () => {
    writeFileSync(join(pasta, 'az.md'), CORPO);
    const comArquivo = (nome) => `az repos pr create -t main --title "fix: x" -d "@${unix(pasta)}/${nome}"`;
    libera(roda(comArquivo('az.md')));
    nega(roda(comArquivo('nao-existe.md')), /Não consegui ler a descrição/);
  });
  it('cobra titulo e corpo tambem no Azure', () => nega(roda('az repos pr create -t main --title "Ruim" -d "nada"'), /Título[\s\S]*card[\s\S]*Falta a prova/));
  it('nega assinatura de ferramenta', () => nega(roda(cria('', `${CORPO}\nGenerated with ${'Cla'}ude Code`)), /assinatura/));
  for (const titulo of ['Corrige fuso', 'fix: Corrige fuso', 'feature: x']) {
    it(`nega titulo "${titulo}"`, () => nega(roda(cria().replace('fix(api): corrige fuso', titulo)), /Título fora do padrão/));
  }
  it('nao cobra padrao da casa em contribuicao por fork', () => {
    git('update-ref', 'refs/remotes/origin/lib', 'HEAD');
    libera(roda(`gh pr create -B main -H alguem:lib -t "lib: Fix it" -b 'usa \`${CHECK}\`'`));
  });
  it('junta os problemas baratos numa resposta e nao roda nada pesado', () => {
    nega(roda('gh pr create -B main -t "Ruim" -b "nada"'), /Título[\s\S]*card[\s\S]*Falta a prova[\s\S]*Rodei: `sh suite\.sh`, passou neste commit\./);
    assert.equal(vezes('entrega.log') + vezes('suite.log'), 0);
  });
});

describe('falha fechada', () => {
  it('nega com o item e o arquivo quando verificar-entrega falha', () => {
    entrega("printf '  FALHOU  debug ligado:\\n            src/a.ts:3\\n'; echo 'RESULTADO: FALHOU.'; exit 1");
    nega(roda(cria()), /debug ligado:\n {12}src\/a\.ts:3/);
  });
  for (const [nome, script] of Object.entries({ 'quebra com 127': 'exit 127', 'sai 0 sem resultado': 'exit 0', 'base invalida': 'exit 2' })) {
    it(`nega quando o script ${nome}`, () => {
      entrega(script);
      nega(roda(cria()), /não chegou ao fim/);
    });
  }
  it('nega quando o check do repositorio falha, com o fim da saida', () => {
    suite('echo "1 teste falhou"; exit 1');
    nega(roda(cria()), /não passou em .*repo \(saída 1\):\n1 teste falhou/);
  });
  it('nega pasta sem git, base inexistente, remote desconhecido e branch sem commit novo', () => {
    nega(roda(cria(), { cwd: join(pasta, 'outro') }), /não é um repositório git/);
    nega(roda(cria().replace('--base main', '--base develop')), /origin\/develop não existe/);
    nega(roda(cria().replace('--base main', '')), /Passe --base/);
    nega(roda(cria('-R outro/projeto2')), /Nenhum remote/);
    git('update-ref', 'refs/remotes/origin/igual', 'HEAD');
    nega(roda(cria().replace('--base main', '--base igual')), /Nenhum commit a mais/);
  });
  it('nega --head de outra branch', () => nega(roda(cria('--head main')), /não é o commit desta pasta/));
  it('nega branch com commit ou comentario que mostra a ferramenta', () => {
    writeFileSync(join(repo, 'b.js'), '// ponytail: trava global\n');
    git('add', 'b.js');
    git('commit', '-q', '-m', 'docs: phase gate post-spec');
    const r = roda(cria());
    git('reset', '-q', '--hard', 'HEAD~1');
    nega(r, /A branch cita IA[\s\S]*post-spec[\s\S]*ponytail/);
  });
  it('nega arquivo rastreado sem commit', () => {
    writeFileSync(join(repo, 'a.txt'), 'esquecido');
    const r = roda(cria());
    git('checkout', '--', 'a.txt');
    nega(r, /mudança sem commit[\s\S]*a\.txt/);
  });
  it('barra com codigo 2 quando checks.json esta quebrado', () => {
    checks('{');
    const r = roda(cria());
    assert.equal(r.status, 2);
    assert.match(r.erro, /não conferiu nada/);
  });
});

describe('prova', () => {
  it('nao roda de novo na mesma arvore', () => {
    libera(roda(cria()));
    libera(roda(cria()));
    assert.deepEqual([vezes('entrega.log'), vezes('suite.log')], [1, 1]);
  });
  it('nao guarda falha', () => {
    suite('exit 1');
    nega(roda(cria()), /não passou/);
    suite('exit 0');
    libera(roda(cria()));
  });
  it('roda o check completo quando checks.json separa rapido e completo', () => {
    checks(JSON.stringify({ [barra(repo)]: { rapido: 'exit 1', completo: CHECK } }));
    libera(roda(cria()));
  });
  it('avisa que nenhum teste rodou quando o repositorio nao tem check', () => {
    checks('{}');
    const r = roda(cria('', CARD));
    libera(r);
    assert.match(r.aviso, /NENHUM teste rodou/);
  });
  it('entrega o aviso com arquivo e linha', () => {
    entrega("printf '  ATENCAO funcao longa\\n            src/a.ts:9\\n'; echo 'RESULTADO: PASSOU COM ATENCAO.'");
    const r = roda(cria());
    libera(r);
    assert.match(r.additionalContext, /funcao longa\n {12}src\/a\.ts:9/);
    assert.match(r.aviso, /1 aviso/);
  });
});
