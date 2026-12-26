// Rodar: node --test stop-check.test.mjs   (HOOK=caminho testa outra versao do hook)
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, describe, it } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const HOOK = process.env.HOOK || fileURLToPath(new URL('./stop-check.js', import.meta.url));
const EXIGE_OK = 'test -f ok.txt || { echo "FAIL falta ok.txt"; false; }';
const barra = (caminho) => caminho.replaceAll('\\', '/');

let base;
let repo;
let sessao;
let numero = 0;

const ambiente = (extra) => ({ ...process.env, CHECKS_JSON: join(base, 'checks.json'), CHECKS_STATE: join(base, `estado-${numero}`), ...extra });
const manda = (evento, extra = {}) =>
  spawnSync('node', [HOOK], { input: JSON.stringify({ session_id: sessao, cwd: base, ...evento }), encoding: 'utf8', env: ambiente(extra) });
const edita = (arquivo = 'a.go', evento = {}) =>
  manda({ hook_event_name: 'PostToolUse', tool_name: 'Edit', tool_input: { file_path: join(repo, arquivo) }, ...evento });
const shell = (command, evento = {}) =>
  manda({ hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command }, tool_response: {}, duration_ms: 500, ...evento });
const para = (evento = {}, extra = {}) => manda({ hook_event_name: 'Stop', stop_hook_active: false, background_tasks: [], ...evento }, extra);
const continua = (evento = {}) => para({ stop_hook_active: true, ...evento });
const checks = (valor) => writeFileSync(join(base, 'checks.json'), typeof valor === 'string' ? valor : JSON.stringify(valor));
const git = (pasta, ...args) => {
  const r = spawnSync('git', ['-C', pasta, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.hooksPath=nenhum', ...args], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
};
const saida = (r) => (r.stdout.trim().startsWith('{') ? JSON.parse(r.stdout) : {});
// Mesma regra do Claude Code: exit 2 com "No such file" no stderr nao segura o turno.
const segurou = (r) => saida(r).decision === 'block' || (r.status === 2 && !/no such file|can't open/i.test(r.stderr));
const motivo = (r) => saida(r).reason ?? r.stderr;
const aviso = (r) => saida(r).systemMessage ?? '';

const segura = (r) => assert.ok(segurou(r), `devia segurar o turno: ${r.status} ${r.stdout} ${r.stderr}`);
const solta = (r) => {
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!segurou(r), `devia soltar o turno: ${r.stdout}`);
};

before(() => {
  base = realpathSync.native(mkdtempSync(join(tmpdir(), 'Stop-')));
});
after(() => rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

beforeEach(() => {
  numero += 1;
  sessao = `s${numero}`;
  repo = join(base, `Repo${numero}`);
  mkdirSync(repo);
  git(repo, 'init', '-q');
  writeFileSync(join(repo, 'a.go'), 'antes');
  utimesSync(join(repo, 'a.go'), 1000, 1000);
  git(repo, 'add', '.');
  git(repo, 'commit', '-qm', 'inicio');
  checks({ [barra(repo)]: { rapido: EXIGE_OK, completo: 'false' } });
});

describe('o que conta como mudanca', () => {
  it('nao cobra repo que a sessao nao tocou', () => solta(para()));

  it('devolve a falha com comando e arquivo, e solta quando fica verde', () => {
    edita();
    const vermelho = para();
    segura(vermelho);
    assert.match(motivo(vermelho), /falta ok\.txt/);
    assert.match(motivo(vermelho), /a\.go/);
    writeFileSync(join(repo, 'ok.txt'), '');
    edita();
    solta(continua());
  });

  it('nao roda de novo sem mudanca nova depois do verde', () => {
    checks({ [barra(repo)]: 'echo x >> rodadas.log' });
    edita();
    para();
    para();
    assert.deepEqual(readdirSync(repo).filter((nome) => nome === 'rodadas.log').length, 1);
    renameSync(join(repo, 'rodadas.log'), join(repo, 'primeira.log'));
    para();
    assert.ok(!readdirSync(repo).includes('rodadas.log'));
  });

  it('ignora quando so mudou documento', () => {
    edita('README.md');
    solta(para());
  });

  it('acha edicao de shell sem lista de arquivos, com a sessao aberta fora do repo', () => {
    writeFileSync(join(repo, 'a.go'), 'depois');
    shell(`cd ${barra(repo)} && sed -i s/a/b/ a.go`);
    segura(para());
  });

  it('acha edicao de shell no formato /c/ e ja commitada', () => {
    writeFileSync(join(repo, 'a.go'), 'depois');
    git(repo, 'commit', '-qam', 'muda');
    shell(`cd ${barra(repo).replace(/^([A-Z]):/, (_, letra) => `/${letra.toLowerCase()}`)} && sed -i s/a/b/ a.go && git commit -am x`);
    segura(para());
  });

  it('acha edicao de comando que terminou com erro', () => {
    writeFileSync(join(repo, 'a.go'), 'depois');
    manda({ hook_event_name: 'PostToolUseFailure', tool_name: 'Bash', tool_input: { command: `cd ${barra(repo)} && sed -i s/a/b/ a.go && go test` }, error: 'Exit code 1', duration_ms: 500 });
    segura(para());
  });

  it('usa a lista de arquivos do shell quando ela vem', () => {
    shell('sed -i s/a/b/ x', { tool_response: { bashEditDiff: { changedFiles: [join(repo, 'b.go')] } } });
    segura(para());
  });

  it('nao cobra leitura num repo que ja estava sujo', () => {
    writeFileSync(join(repo, 'a.go'), 'mexido ontem');
    utimesSync(join(repo, 'a.go'), 5000, 5000);
    shell(`cd ${barra(repo)} && git status`);
    solta(para());
  });
});

describe('onde o repo esta', () => {
  it('cobra worktree em outro caminho e roda la dentro', () => {
    const outro = join(base, `Fora${numero}`);
    git(repo, 'worktree', 'add', '-q', outro);
    writeFileSync(join(repo, 'ok.txt'), '');
    manda({ hook_event_name: 'PostToolUse', tool_input: { file_path: join(outro, 'a.go') } });
    const r = para();
    segura(r);
    assert.match(motivo(r).toLowerCase(), new RegExp(`fora${numero}`));
  });

  it('avisa em vez de cobrar worktree sem node_modules', () => {
    const outro = join(base, `SemModulos${numero}`);
    git(repo, 'worktree', 'add', '-q', outro);
    mkdirSync(join(repo, 'node_modules'));
    manda({ hook_event_name: 'PostToolUse', tool_input: { file_path: join(outro, 'a.go') } });
    const r = para();
    solta(r);
    assert.match(aviso(r), /sem node_modules/);
  });

  it('ignora maiuscula, barra invertida e barra no fim da chave', { skip: process.platform === 'linux' && 'disco diferencia maiuscula' }, () => {
    checks({ [`${repo.toUpperCase()}\\`]: { rapido: EXIGE_OK } });
    edita();
    segura(para());
  });

  it('aceita pasta de monorepo como chave e escolhe a mais especifica', () => {
    mkdirSync(join(repo, 'apps', 'web'), { recursive: true });
    checks({ [barra(repo)]: 'true', [`${barra(repo)}/apps/web`]: EXIGE_OK });
    edita('a.go');
    solta(para());
    edita('apps/web/b.ts');
    segura(para());
  });
});

describe('sessoes e agentes', () => {
  it('espera agente em background, mas nao servidor de dev', () => {
    edita();
    solta(para({ background_tasks: [{ type: 'workflow' }] }));
    segura(para({ background_tasks: [{ type: 'shell' }] }));
  });

  it('nao perde toque de subagentes gravando ao mesmo tempo', async () => {
    const repos = Array.from({ length: 12 }, (_, i) => join(base, `Par${numero}-${i}`));
    repos.forEach((pasta) => mkdirSync(join(pasta, '.git'), { recursive: true }));
    checks(Object.fromEntries(repos.map((pasta) => [barra(pasta), 'echo FAIL; false'])));
    await Promise.all(repos.map((pasta) => new Promise((resolve) => {
      const filho = spawn('node', [HOOK], { env: ambiente(), stdio: ['pipe', 'ignore', 'ignore'] });
      filho.on('close', resolve);
      filho.stdin.end(JSON.stringify({ session_id: sessao, agent_id: 'x', hook_event_name: 'PostToolUse', tool_input: { file_path: join(pasta, 'a.go') } }));
    })));
    const texto = motivo(para()).toLowerCase();
    repos.forEach((pasta) => assert.ok(texto.includes(barra(pasta).toLowerCase()), pasta));
  });

  it('nao cobra de uma sessao o que a outra mudou', () => {
    edita();
    solta(para({ session_id: 'outra' }));
  });

  it('cobra ao retomar a sessao interrompida antes do fim do turno', () => {
    edita();
    segura(para({ prompt_id: 'dia-seguinte' }));
  });
});

describe('quando parar de cobrar', () => {
  it('solta e avisa se o modelo parou sem mudar nada', () => {
    edita();
    segura(para());
    const r = continua();
    solta(r);
    assert.match(aviso(r), /VERMELHO/);
  });

  it('nao cobra de novo falha que ja existia, mas cobra a nova', () => {
    const regra = (falhas) => checks({ [barra(repo)]: `printf -- '${falhas}'; false` });
    regra('--- FAIL: TestVelho (0.01s)\\n1 failed\\n');
    edita();
    segura(para());
    solta(continua());
    regra('--- FAIL: TestVelho (0.90s)\\n1 failed\\n');
    edita();
    const antiga = para();
    solta(antiga);
    assert.match(aviso(antiga), /ja existiam/);
    regra('--- FAIL: TestVelho (0.01s)\\n--- FAIL: TestNovo (0.01s)\\n2 failed\\n');
    edita();
    segura(para());
  });

  it('nao trata como antiga a falha de repo que ja ficou verde', () => {
    writeFileSync(join(repo, 'ok.txt'), '');
    edita();
    solta(para());
    rmSync(join(repo, 'ok.txt'));
    edita();
    segura(para());
    solta(continua());
    edita();
    segura(para());
  });

  it('desiste depois de 3 tentativas e recomeca no pedido seguinte', () => {
    edita();
    segura(para());
    for (const _ of [2, 3]) {
      edita();
      segura(continua());
    }
    edita();
    const ultima = continua();
    solta(ultima);
    assert.match(aviso(ultima), /3 tentativas/);
    edita();
    segura(para());
  });
});

describe('check com defeito', () => {
  it('segura mesmo quando a falha diz "No such file"', () => {
    checks({ [barra(repo)]: "echo 'open x.json: No such file or directory'; false" });
    edita();
    segura(para());
  });

  it('avisa checks.json invalido sem quebrar', () => {
    checks('{ "C:/x": ');
    assert.equal(edita().status, 0);
    const r = para();
    solta(r);
    assert.match(aviso(r), /invalido/);
  });

  it('le checks.json gravado com BOM', () => {
    checks(`\uFEFF${JSON.stringify({ [barra(repo)]: EXIGE_OK })}`);
    edita();
    segura(para());
  });

  it('sai calado sem checks.json', () => {
    rmSync(join(base, 'checks.json'));
    edita();
    const r = para();
    solta(r);
    assert.equal(r.stdout, '');
  });

  it('avisa, sem cobrar, comando que nao existe', () => {
    checks({ [barra(repo)]: 'comando-que-nao-existe-xyz' });
    edita();
    const r = para();
    solta(r);
    assert.match(aviso(r), /nao existe/);
  });

  it('corta check lento, avisa e nao deixa processo orfao', async () => {
    checks({ [barra(repo)]: `node -e "require('child_process').execSync('node pulso.js',{stdio:'inherit'})"; true` });
    writeFileSync(join(repo, 'pulso.js'), "const fs=require('fs');setInterval(()=>fs.writeFileSync('pulso.txt',String(Date.now())),100);setTimeout(()=>process.exit(),15000)");
    edita();
    const inicio = Date.now();
    const r = para({}, { CHECKS_SEGUNDOS: '4' });
    assert.ok(Date.now() - inicio < 11000);
    solta(r);
    assert.match(aviso(r), /cortado/);
    const pulso = () => readFileSync(join(repo, 'pulso.txt'), 'utf8');
    await setTimeout(500);
    const ultimo = pulso();
    await setTimeout(1000);
    assert.equal(pulso(), ultimo, 'o node neto continua vivo');
  });

  it('entrega arquivos e pasta na grafia do disco', () => {
    checks({ [barra(repo)]: 'echo "FAIL visto=$CHECK_ARQUIVOS em $(basename "$PWD")"; false' });
    mkdirSync(join(repo, 'Src'));
    writeFileSync(join(repo, 'Src', 'Tela.tsx'), '');
    edita('Src/Tela.tsx');
    assert.match(motivo(para()), new RegExp(`visto=Src/Tela\\.tsx em Repo${numero}`));
  });

  it('apaga estado de sessao velha', () => {
    const sessoes = join(base, `estado-${numero}`, 'sessoes');
    mkdirSync(sessoes, { recursive: true });
    appendFileSync(join(sessoes, 'antiga.jsonl'), '');
    utimesSync(join(sessoes, 'antiga.jsonl'), 1000, 1000);
    edita();
    para();
    assert.deepEqual(readdirSync(sessoes), [`${sessao}.jsonl`]);
  });
});
