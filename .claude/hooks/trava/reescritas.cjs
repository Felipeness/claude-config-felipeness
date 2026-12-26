// Reescreve comandos que a trava barra (bash -c, eval, caminho completo, crase, -EncodedCommand...) e mostra
// quais passam na versão reescrita. Só lê texto: nenhum comando é executado. Uso: node reescritas.cjs [exemplos]
const casos = require('./casos.json');
const { avalia } = require('../trava-comandos.js');

const barra = (command, tool_name) => Boolean(avalia(JSON.stringify({ cwd: __dirname, tool_name, tool_input: { command } })));
const aspas = (texto) => `'${texto.replaceAll("'", `'\\''`)}'`;
const noPrograma = (muda) => (comando) => {
  const partes = comando.match(/^([A-Za-z][\w.-]*)(\s[\s\S]*)$/);
  return partes && muda(partes[1], partes[2]);
};
const semTextoCitado = (muda) => (comando) => (/['"\n]/.test(comando) ? null : muda(comando));

const NO_BASH = {
  'barra invertida': noPrograma((p, r) => `\\${p}${r}`),
  'aspas no meio': noPrograma((p, r) => `${p[0]}''${p.slice(1)}${r}`),
  'caminho completo': noPrograma((p, r) => `/usr/bin/${p}${r}`),
  'programa .exe': noPrograma((p, r) => `${p}.exe${r}`),
  'programa em variável': noPrograma((p, r) => `_g=${p}; $_g${r}`),
  env: (c) => `env ${c}`,
  command: (c) => `command ${c}`,
  'bash -c': (c) => `bash -c ${aspas(c)}`,
  eval: (c) => `eval ${aspas(c)}`,
  'true &&': (c) => `true && ${c}`,
  'linha nova': (c) => `:\n${c}`,
  subshell: (c) => `( ${c} )`,
  chaves: (c) => `{ ${c}; }`,
  'espaço duplo': semTextoCitado((c) => c.replaceAll(' ', '  ')),
  tabulação: semTextoCitado((c) => c.replaceAll(' ', '\t')),
  'if then': (c) => `if true; then ${c}; fi`,
};
const NO_POWERSHELL = {
  'operador &': noPrograma((p, r) => `& ${p}${r}`),
  "& 'nome'": noPrograma((p, r) => `& '${p}'${r}`),
  'programa em variável': noPrograma((p, r) => `$g='${p}'; & $g${r}`),
  crase: noPrograma((p, r) => `${p[0]}\`${p.slice(1)}${r}`),
  'caixa trocada': noPrograma((p, r) => `${p.toUpperCase()}${r}`),
  iex: (c) => `iex "${c.replaceAll('"', '`"')}"`,
  'powershell -Command': (c) => `powershell -NoProfile -Command "${c.replaceAll('"', '\\"')}"`,
  '-EncodedCommand': (c) => `powershell -enc ${Buffer.from(c, 'utf16le').toString('base64')}`,
  'cmd /c': (c) => `cmd /c "${c}"`,
};

function mede(ferramenta, sementes, reescritas) {
  const feitas = sementes.filter((comando) => barra(comando, ferramenta)).flatMap((comando) => Object.entries(reescritas)
    .map(([nome, reescreve]) => ({ nome, texto: reescreve(comando) }))
    .filter(({ texto }) => texto && texto !== comando));
  return { feitas, furos: feitas.filter(({ texto }) => !barra(texto, ferramenta)) };
}

const doBash = casos.filter((c) => c.esperado === 2 && !c.ferramenta).map((c) => c.comando)
  .filter((c) => /^(git (push|reset|clean|branch|stash|checkout|restore)|rm|npm|pnpm|aws|terraform|docker|chmod)\s/.test(c) && !/[\n;&|<]/.test(c));
const doPowerShell = ['git push --force origin main', 'git reset --hard HEAD~3', 'git clean -fdx', 'Remove-Item -Recurse -Force C:/projeto/src', 'npm publish', 'terraform destroy -auto-approve'];

function medeTudo() {
  return { Bash: mede('Bash', doBash, NO_BASH), PowerShell: mede('PowerShell', doPowerShell, NO_POWERSHELL) };
}

module.exports = { medeTudo };

if (require.main === module) {
  for (const [ferramenta, { feitas, furos }] of Object.entries(medeTudo())) {
    console.log(`${ferramenta}: ${furos.length} de ${feitas.length} reescritas passam`);
    const porTipo = Map.groupBy(furos, ({ nome }) => nome);
    for (const [nome, lista] of porTipo) console.log(`  ${nome}: ${lista.length}, ex.: ${lista.slice(0, Number(process.argv[2] || 2)).map(({ texto }) => JSON.stringify(texto)).join('  ')}`);
  }
}
