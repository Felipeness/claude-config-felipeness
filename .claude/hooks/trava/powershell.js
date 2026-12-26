// Lê a sintaxe em vez de procurar texto solto: here-string, comentário e texto citado não são
// comando. Sem spawn, porque abrir o pwsh para usar o parser dele custa perto de 1 s por chamada.
const fs = require('node:fs');
const path = require('node:path');
const { Bloqueio, DESCARTAVEL, SO_O_USUARIO, caminhoLocal } = require('./comum.js');
const { PREFIXO } = require('./sintaxe.js');
const { checaRegras } = require('./bash.js');
const { checaBranch, checaMensagem } = require('./git.js');

const PS_APELIDOS = {
  ri: 'remove-item', rm: 'remove-item', rd: 'remove-item', rmdir: 'remove-item', del: 'remove-item', erase: 'remove-item',
  gci: 'get-childitem', ls: 'get-childitem', dir: 'get-childitem', gi: 'get-item',
  gc: 'get-content', cat: 'get-content', type: 'get-content', sls: 'select-string', cp: 'copy-item', copy: 'copy-item', cpi: 'copy-item',
  sc: 'set-content', clc: 'clear-content', sp: 'set-itemproperty', rp: 'remove-itemproperty', ni: 'new-item', si: 'set-item',
  iex: 'invoke-expression', iwr: 'invoke-webrequest', curl: 'invoke-webrequest', wget: 'invoke-webrequest', irm: 'invoke-restmethod',
  saps: 'start-process', start: 'start-process', sl: 'set-location', cd: 'set-location', chdir: 'set-location', pushd: 'set-location',
  'push-location': 'set-location', echo: 'write-output', write: 'write-output', powershell: 'pwsh',
};
const PS_BAIXA = new Set(['invoke-webrequest', 'invoke-restmethod', 'start-bitstransfer']);
const PS_BAIXA_RE = /\.Download(?:String|File|Data)\w*$|\.GetStringAsync$/i;
const PS_LE = new Set(['get-content', 'select-string', 'copy-item']);
const PS_GRAVA = new Set(['set-content', 'clear-content', 'out-file']);
const PS_REGISTRO = new Set(['set-itemproperty', 'new-itemproperty', 'remove-itemproperty', 'clear-itemproperty', 'new-item', 'set-item', 'remove-item']);
const PS_SISTEMA = new Map([
  ...['format-volume', 'clear-disk', 'initialize-disk', 'remove-partition', 'diskpart', 'format'].map((n) => [n, 'apaga disco']),
  ...['stop-computer', 'restart-computer'].map((n) => [n, 'desliga ou reinicia a máquina']),
  ...['register-scheduledtask', 'new-service'].map((n) => [n, 'instala algo que roda sozinho']),
]);
const HKLM_RE = /^(?:Registry::)?(?:HKLM:|HKLM\\|HKEY_LOCAL_MACHINE)/i;
const PASTA_WINDOWS_RE = /^(?:[a-z]:[\\/]Windows|\$env:(?:windir|SystemRoot))[\\/]/i;
const CREDENCIAL_RE = /\.aws[\\/]credentials$|\.ssh[\\/](?:id_\w+|[\w.-]+\.pem)$|\.kube[\\/]config$|\.claude[\\/]\.credentials\.json$|^(?:~|\$HOME|\$env:USERPROFILE|(?:[a-z]:)?[\\/]Users[\\/][^\\/]+)[\\/]\.npmrc$/i;
const SEGREDO_IMPRESSO_RE = /(?<![\]!])\$env:\w*(?:KEY|TOKEN|SECRET|PASSWORD)(?![\w.([]|\s+-)/i;
const LIXO_RE = /^\*\.(?:log|tmp|bak|pyc)$/i;
const EXECUTAVEL_RE = /\.(?:exe|msi|ps1|bat|cmd)$/i;
const MAXIMO_DE_LEITURAS = 20;
const PS_CHAVES = ['recurse', 'force', 'confirm', 'whatif', 'verbose', 'debug', 'directory', 'file', 'hidden', 'name', 'raw', 'append', 'nonewline', 'passthru'];
const PS_CAMINHOS = ['path', 'literalpath', 'pspath', 'lp', 'destination', 'outfile', 'filepath'];

// As opções do powershell.exe que mudam a leitura. Ele também aceita barra no lugar do traço.
const opcaoDoHost = (nomes) => new RegExp(String.raw`^(?:--?|//?)(?:${nomes})$`, 'i');
const HOST_OPCAO_RE = opcaoDoHost(String.raw`[a-z]\w*`);
const HOST_CODIGO_RE = opcaoDoHost(String.raw`c(?:o|om\w*|wa)?`);
const HOST_CODIFICADO_RE = opcaoDoHost(String.raw`e(?:nc?\w*|c)?`);
const HOST_ARQUIVO_RE = opcaoDoHost('f(?:i|il|ile)?');

const SCRIPTBLOCK_RE = /\[(?:system\.management\.automation\.)?scriptblock\]::create$/;

// "powershell -Command '...'" dentro do Bash: quase todo PowerShell das sessões chega por aqui.
const PS_NO_BASH_RE = new RegExp(
  String.raw`(?:^|[;&|({\n][ \t]*)${PREFIXO}(?:"[^"\n]*[\\/]|[^\s;&|"']*[\\/])?(?:powershell|pwsh)(?:\.exe)?"?(?=\s)((?:"(?:[^"\\]|\\[\s\S])*"|'[^']*'|[^;&|\n"'])*)`, 'gi');

function checaPowerShell(texto, cwd, checaTexto, nivel = 0) {
  const lido = lePowerShell(texto);
  const risco = riscoDoScript(lido);
  if (risco) throw new Bloqueio(`BLOCKED: PowerShell, ${risco}`, SO_O_USUARIO);

  const linhas = emLinhas(lido);
  checaRegras(linhas);
  checaTexto(linhas, `${texto}\n${textoLidoNoPs(lido, cwd)}`);
  const commit = lido.comandos.find((c) => c.nome === 'git' && c.els.some((e) => e.v === 'commit'));
  if (commit) checaMensagem(linhas, mensagemDoCommit(lido, commit), cwd);
  checaBranch(linhas);
  if (nivel < 3) codigosInternos(lido).forEach((codigo) => checaPowerShell(codigo, cwd, checaTexto, nivel + 1));
}

// Texto que o tubo entrega: 'código' | iex, $codigo | pwsh -Command -
const textoDoTubo = ({ tubo = [] }, vars) => tubo.flatMap((c) => c.els).filter((e) => e.citado || /^\$\w/.test(e.v)).flatMap((e) => caminhosDe(e, vars));

// Código que o script manda outro programa executar: iex, scriptblock, powershell -Command, -EncodedCommand e cmd /c.
function codigosInternos({ comandos, vars }) {
  return comandos.flatMap((comando) => {
    if (comando.nome === 'start-process') return codigosDoStartProcess(comando.args, vars);
    if (SCRIPTBLOCK_RE.test(comando.nome)) return (comando.els[1]?.grupo || []).flatMap((c) => c.els).flatMap((e) => caminhosDe(e, vars));
    const args = (comando.args || []).filter((e) => !e.grupo).flatMap((e) => caminhosDe(e, vars));
    if (comando.nome === 'pwsh') return [...codigosEmbutidos(args), ...(args.at(-1) === '-' ? textoDoTubo(comando, vars) : [])];
    const linha = args.join(' ');
    if (comando.nome === 'invoke-expression') return [linha, ...textoDoTubo(comando, vars)];
    return comando.nome === 'cmd' ? [linha.replace(/^\/{1,2}[ck]\s+/i, '')] : [];
  });
}

function checaPowerShellNoBash(comando, cwd, checaTexto) {
  for (const [, doBash] of comando.matchAll(PS_NO_BASH_RE)) {
    for (const codigo of codigosEmbutidos(palavrasDoBash(doBash))) checaPowerShell(codigo, cwd, checaTexto);
  }
}

// O Bash junta palavra com aspas simples e duplas. A linha de comando do Windows, só com duplas.
const palavrasDoBash = (texto) => (texto.match(/(?:"(?:[^"\\]|\\[\s\S])*"|'[^']*'|[^\s"'])+/g) || []).map((palavra) =>
  palavra.replace(/"((?:[^"\\]|\\[\s\S])*)"|'([^']*)'/g, (_, duplas, simples) => simples ?? duplas.replace(/\\(["$`\\])/g, '$1')));
const palavrasDoWindows = (texto) => (texto.match(/(?:"(?:[^"\\]|\\[\s\S])*"|[^\s"])+/g) || []).map((palavra) =>
  palavra.replace(/"((?:[^"\\]|\\[\s\S])*)"/g, (_, duplas) => duplas.replace(/\\"/g, '"')));

// Código de dentro de "powershell -Command ..." ou "-EncodedCommand ...". Só olha as opções do começo: depois de
// -Command, "-File" e "-e" já são texto do script. O que vem depois de outra opção pode ser o valor dela ou o código:
// entra como código e a leitura segue.
function codigosEmbutidos(args) {
  const codigos = [];
  let i = 0;
  for (; HOST_OPCAO_RE.test(args[i]); i++) {
    if (HOST_ARQUIVO_RE.test(args[i])) return codigos;
    if (HOST_CODIFICADO_RE.test(args[i])) return [...codigos, Buffer.from(args[i + 1] || '', 'base64').toString('utf16le')];
    if (HOST_CODIGO_RE.test(args[i])) return [...codigos, args.slice(i + 1).join(' ')];
    if (i + 1 === args.length || HOST_OPCAO_RE.test(args[i + 1])) continue;
    i++;
    if (codigos.length < MAXIMO_DE_LEITURAS) codigos.push(args.slice(i).join(' '));
  }
  return [...codigos, args.slice(i).join(' ')];
}

// Separa o que o Start-Process recebeu. Valor de opção que não é o programa nem os argumentos fica com os soltos.
function partesDoStartProcess(args, vars) {
  const partes = { programas: [], argumentos: [], soltos: [] };
  let destino = 'soltos';
  let esperaValor = false;
  for (const el of args) {
    if (!el.citado && !el.grupo && /^-[a-z]\w*$/i.test(el.v)) {
      destino = /^-a/i.test(el.v) ? 'argumentos' : /^-(?:f|(?:ps)?path$)/i.test(el.v) ? 'programas' : 'soltos';
      esperaValor = true;
      continue;
    }
    if (!esperaValor && !el.virgula) destino = 'soltos';
    esperaValor = false;
    partes[destino].push(...caminhosDe(el, vars));
  }
  return partes;
}

// As linhas que o Start-Process pode executar. Um solto pode ser o programa, parte dos argumentos ou só o valor
// de uma opção (-WindowStyle Hidden): cada um conta como programa, e os argumentos são lidos a partir de cada um.
function codigosDoStartProcess(args, vars) {
  const { programas, argumentos, soltos } = partesDoStartProcess(args, vars);
  const partes = programas.length || soltos.length ? [...programas, ...soltos] : ['pwsh'];
  const linhas = partes.slice(0, MAXIMO_DE_LEITURAS).map((_, i) => [...argumentos, ...partes.slice(i + 1)].join(' '));
  const temPwsh = partes.some((parte) => nomeDoPrograma(parte) === 'pwsh');
  const temVariavel = partes.some((parte) => parte.startsWith('$'));
  const doPwsh = linhas.filter((linha) => temPwsh || (temVariavel && linha.startsWith('-')));
  return [
    ...linhas.map((linha, i) => `& '${partes[i].replace(/'/g, "''")}' ${linha}`),
    ...doPwsh.flatMap((linha) => codigosEmbutidos(palavrasDoWindows(linha))),
  ];
}

// { comandos: [{ nome, els, solto, tubo, posicao }], vars: Map(nome -> [els]) }
// els: { v, citado, virgula } | { v, grupo: [comandos] }. tubo: comandos anteriores do mesmo pipeline.
function lePowerShell(texto) {
  const comandos = [];
  const vars = new Map();
  let i = 0;
  const come = (re) => { re.lastIndex = i; const m = re.exec(texto); if (m) i = re.lastIndex; return m; };

  function bloco(fecha, tuboDeFora) {
    const daqui = [];
    let tubo = tuboDeFora;
    let atual = novo();
    function novo() { return { els: [], tubo, chaves: fecha !== ')' }; }
    function encerra() {
      if (atual.els.length) { nomeia(atual); comandos.push(atual); daqui.push(atual); }
      return atual.els.length ? [atual] : [];
    }
    function proximo(continuaTubo) {
      const feito = encerra();
      tubo = continuaTubo ? [...tubo, ...feito] : tuboDeFora;
      if (continuaTubo && feito[0]) feito[0].segue = true;
      atual = novo();
    }
    function poe(el) {
      if (atual.pulaDesvio) { atual.pulaDesvio = false; return; }
      if (atual.desvio) { atual.gravaEm = el; atual.desvio = false; return; }
      atual.els.push({ ...el, virgula: Boolean(atual.virgula) && atual.els.length > 0 });
      atual.virgula = false;
    }
    while (i < texto.length) {
      const espaco = come(/(?:[ \t\r]|,\s*|`\r?\n)+/y);
      if (espaco) { atual.virgula ||= espaco[0].includes(','); continue; }
      if (come(/<#[\s\S]*?(?:#>|$)|#[^\n]*/y)) continue;
      if (come(/&&|\|\||[;\n]/y)) { proximo(false); continue; }
      if (come(/\|/y)) { proximo(true); come(/\s+/y); continue; }
      if (come(/&/y)) { if (atual.els.length) proximo(false); else atual.chamada = true; continue; }
      if (come(/[)}]/y)) { if (texto[i - 1] === fecha) break; continue; }
      const atribui = !atual.els.length && come(/(?:\[[\w.[\]]+\]\s*)?\$(?:\w+:)?(\w+)(?:\s*[-+]?=(?!=)|\s+in\s)\s*/iy);
      if (atribui) {
        const nome = atribui[1].toLowerCase();
        atual.atribui = true;
        vars.set(nome, [...(vars.get(nome) || []), atual]);
        continue;
      }
      if (atual.els.length && come(/[-+]?=(?=\s)/y)) { atual.els = []; atual.atribui = true; continue; }
      const abre = come(/[@$]?([({])/y);
      if (abre) {
        const inicio = i;
        const grupo = bloco(abre[1] === '(' ? ')' : '}', abre[1] === '{' ? [...tubo] : []);
        poe({ v: texto.slice(inicio, i - 1), grupo });
        continue;
      }
      const literal = come(/@'[ \t]*\r?\n([\s\S]*?)\r?\n'@|@"[ \t]*\r?\n([\s\S]*?)\r?\n"@/y);
      if (literal) { poe({ v: literal[1] ?? literal[2], citado: true }); continue; }
      const desvio = come(/(?:[\d*]?>>?(?:&\d)?|<)/y);
      if (desvio) { atual.desvio = !/&/.test(desvio[0]) && !/^[2-6]/.test(desvio[0]); atual.pulaDesvio = !atual.desvio && !/&/.test(desvio[0]); continue; }
      const palavra = come(/(?:'(?:[^']|'')*'|"(?:[^"`]|`[\s\S]|"")*"|`[\s\S]|\$\{[^}]*\}|[^\s;|&(){}'"`,<>])+/y);
      if (palavra) { poe({ v: semAspas(palavra[0]), citado: /^(?:'(?:[^']|'')*'|"(?:[^"`]|`[\s\S]|"")*")$/.test(palavra[0]) }); continue; }
      i++;
    }
    encerra();
    return daqui;
  }

  bloco(null, []);
  comandos.forEach((comando) => resolvePrograma(comando, vars));
  return { comandos, vars };
}

function semAspas(palavra) {
  const troca = { n: '\n', t: '\t', r: '\r' };
  return palavra
    .replace(/'((?:[^']|'')*)'|"((?:[^"`]|`[\s\S]|"")*)"|`([\s\S])/g, (_, simples, duplas, solto) =>
      simples !== undefined ? simples.replace(/''/g, "'")
        : duplas !== undefined ? duplas.replace(/""/g, '"').replace(/`([\s\S])/g, (__, c) => troca[c] ?? c)
          : solto)
    .replace(/\$\{([\w:]+)\}/g, '$$$1');
}

function nomeia(comando) {
  const [primeiro, ...resto] = comando.els;
  if (/^(?:\.|return)$/i.test(primeiro.v) && resto.length) {
    comando.els = resto;
    comando.chamada = primeiro.v === '.';
    nomeia(comando);
    return;
  }
  if (primeiro.grupo || (primeiro.citado && !comando.chamada)) { comando.nome = ''; return; }
  comando.nome = nomeDoPrograma(primeiro.v);
  comando.args = resto;
}

function nomeDoPrograma(texto) {
  const base = texto.replace(/^.*[\\/]/, '').replace(/\.exe$/i, '').toLowerCase();
  return Object.hasOwn(PS_APELIDOS, base) ? PS_APELIDOS[base] : base;
}

// $g = 'git'; & $g push: o programa é o valor da variável.
function resolvePrograma(comando, vars) {
  if (!comando.chamada || !/^\$\w+$/.test(comando.nome || '')) return;
  const [valor] = caminhosDe({ v: comando.nome }, vars);
  if (!valor.startsWith('$')) comando.nome = nomeDoPrograma(valor);
}

// Separa as chaves (-Recurse) dos caminhos. Valor de -ErrorAction, -Filter e afins não é caminho.
function parametros(comando) {
  const chaves = new Set();
  const caminhos = [];
  let destino = caminhos;
  for (const el of comando.args || []) {
    const opcao = !el.citado && !el.grupo && /^-([a-z]\w*)(?::(.*))?$/i.exec(el.v);
    if (opcao) {
      const nome = opcao[1].toLowerCase();
      const chave = PS_CHAVES.find((c) => c.startsWith(nome));
      if (chave && !/^\$false$/i.test(opcao[2] || '')) chaves.add(chave);
      destino = chave || PS_CAMINHOS.some((c) => c.startsWith(nome)) ? caminhos : [];
      if (opcao[2] && !chave) { destino.push({ v: opcao[2] }); destino = caminhos; }
      continue;
    }
    if (!el.virgula && destino !== caminhos && destino.length) destino = caminhos;
    destino.push(el);
  }
  return { chaves, caminhos };
}

// Troca variável pelo valor que ela recebeu no mesmo script. Valor que não dá para saber fica como está.
function caminhosDe(el, vars, vistas = []) {
  if (el.grupo) return el.grupo.flatMap((c) => caminhosDoComando(c, vars, vistas));
  const usada = [...el.v.matchAll(/\$(\w+)(?!\w*:)/g)].find((m) => vars.has(m[1].toLowerCase()) && !vistas.includes(m[1].toLowerCase()));
  if (!usada || vistas.length > 3) return [el.v];
  const nome = usada[1].toLowerCase();
  const atribuicoes = vars.get(nome);
  if (atribuicoes.reduce((n, c) => n + c.els.length, 0) > 60) return [el.v];
  const valores = [...new Set(atribuicoes.flatMap((c) => caminhosDoComando(c, vars, [...vistas, nome])))];
  if (valores.length > 20) return [el.v];
  const inteira = /^\$\w+(?:\.\w+)?$/.test(el.v);
  return valores.flatMap((valor) => (inteira ? [valor] : caminhosDe({ v: el.v.replace(usada[0], () => valor) }, vars, [...vistas, nome])));
}

function caminhosDoComando(comando, vars, vistas = []) {
  const ehComando = /^[a-z][\w-]*$/.test(comando.nome || '');
  const els = ehComando ? parametros(comando).caminhos : comando.els;
  const partes = els.flatMap((el) => caminhosDe(el, vars, vistas));
  if (comando.nome === 'join-path') return [partes.join('\\')];
  return !ehComando && partes.includes('+') ? [partes.filter((v) => v !== '+').join('')] : partes;
}

const podeSumir = (caminho) => !caminho.includes('..') && (DESCARTAVEL.test(caminho) || /^\[(?:System\.)?IO\.Path\]::GetTempPath/i.test(caminho));

function riscoDoScript({ comandos, vars }) {
  const baixou = comandos.filter((c) => PS_BAIXA.has(c.nome) || c.els.some((e) => PS_BAIXA_RE.test(e.v)));
  for (const comando of comandos) {
    const { chaves, caminhos } = parametros(comando);
    const alvos = caminhos.flatMap((el) => caminhosDe(el, vars));
    const risco = PS_SISTEMA.get(comando.nome)
      || riscoDeRemocao(comando, chaves, alvos, vars)
      || riscoDeArquivo(comando, alvos, vars)
      || riscoDeExecucao(comando, baixou, vars);
    if (risco) return `${risco}: ${[comando.nome, ...comando.els.slice(1).map((e) => e.v)].join(' ').slice(0, 160)}`;
  }
  return null;
}

function riscoDeRemocao(comando, chaves, alvos, vars) {
  const fora = 'remoção recursiva fora de temporário';
  if (/\[(?:system\.)?io\.directory\]::delete$/.test(comando.nome)) {
    const [pasta] = comando.els[1]?.grupo || [];
    if (!pasta || !/\$true/i.test(comando.els[1].v)) return null;
    return caminhosDe(pasta.els[0], vars).every(podeSumir) ? null : fora;
  }
  const texto = comando.els.map((e) => e.v).join(' ');
  if (comando.nome === 'cmd') return /\b(?:rd|rmdir|del|erase)\b[^&|]*\s\/s\b/i.test(texto) ? 'remoção recursiva pelo cmd' : null;
  if (comando.nome === 'shutdown') return /[-/][srpg]\b/i.test(texto) ? 'desliga ou reinicia a máquina' : null;
  if (comando.nome !== 'remove-item' || chaves.has('whatif')) return null;

  const doTubo = !alvos.length || alvos.every((a) => /^\$(?:_|PSItem)\b/i.test(a));
  if (!doTubo) return !chaves.has('recurse') || alvos.every(podeSumir) ? null : fora;
  const fonte = comando.tubo[0];
  if (!fonte) return null;
  const daFonte = parametros(fonte);
  if (!chaves.has('recurse') && !daFonte.chaves.has('recurse')) return null;
  const origem = caminhosDoComando(fonte, vars);
  if (origem.length && origem.every(podeSumir)) return null;
  const filtros = comando.tubo.flatMap(valoresDeFiltro);
  return filtros.length && filtros.every((f) => podeSumir(f) || LIXO_RE.test(f)) ? null : fora;
}

// -Filter x, -Include x,y, Where Name -eq x, Where { $_.Name -in 'x','y' }
function valoresDeFiltro(comando) {
  const els = comando.els.flatMap((e) => (e.grupo ? e.grupo.flatMap((c) => c.els) : [e]));
  const valores = [];
  let lendo = false;
  for (const el of els) {
    if (/^-(?:fi\w*|inc?\w*|eq)$/i.test(el.v)) { lendo = 'primeiro'; continue; }
    if (lendo === 'primeiro' || (lendo && el.virgula)) { valores.push(el.v); lendo = 'lista'; } else lendo = false;
  }
  return valores;
}

function riscoDeArquivo(comando, alvos, vars) {
  const texto = comando.els.map((e) => e.v).join(' ');
  const dll = /\[(?:system\.)?io\.file\]::(read|open|copy|write)/.exec(comando.nome);
  const citados = dll ? (comando.els[1]?.grupo || []).flatMap((c) => c.els).flatMap((e) => caminhosDe(e, vars)) : alvos;
  if ((dll || PS_LE.has(comando.nome)) && citados.some((a) => CREDENCIAL_RE.test(a))) return 'leitura de arquivo de credencial';
  const gravados = [...(PS_GRAVA.has(comando.nome) ? alvos.slice(0, 1) : []), ...(comando.gravaEm ? caminhosDe(comando.gravaEm, vars) : [])];
  if (gravados.some((a) => CREDENCIAL_RE.test(a) || PASTA_WINDOWS_RE.test(a))) return 'sobrescreve credencial ou arquivo do Windows';
  if (PS_REGISTRO.has(comando.nome) && alvos.some((a) => HKLM_RE.test(a))) return 'altera o registro da máquina (HKLM)';
  if (comando.nome === 'reg' && /^\S+\s+(?:add|import|restore|copy)\s.*(?:HKLM|HKEY_LOCAL_MACHINE)\\/i.test(texto)) return 'altera o registro da máquina (HKLM)';
  const saida = comando.els.filter((e) => !e.grupo);
  const imprime = !comando.atribui && !comando.segue && (['write-output', 'write-host'].includes(comando.nome)
    || (comando.chaves && comando.els.length === 1 && (comando.els[0].citado || /^\$env:\w+$/i.test(comando.els[0].v))));
  if (imprime && saida.some((e) => SEGREDO_IMPRESSO_RE.test(e.v))) return 'imprime segredo do ambiente';
  return null;
}

function riscoDeExecucao(comando, baixou, vars) {
  const interpreta = comando.nome === 'invoke-expression' || SCRIPTBLOCK_RE.test(comando.nome);
  if (interpreta && (baixou.length || comando.els.some((e) => /\b(?:irm|iwr|Invoke-RestMethod|Invoke-WebRequest|DownloadString)\b/i.test(e.v)))) return 'executa código baixado';
  const arquivo = (p) => p.replace(/^.*[\\/]/, '').toLowerCase();
  const baixados = baixou.filter((b) => b !== comando).flatMap((b) => parametros(b).caminhos.flatMap((e) => caminhosDe(e, vars)))
    .filter((p) => !/^https?:/i.test(p) && EXECUTAVEL_RE.test(p)).map(arquivo);
  const executa = ['pwsh', 'start-process', 'msiexec', 'cmd'].includes(comando.nome)
    ? comando.args.flatMap((e) => caminhosDe(e, vars))
    : comando.nome && (comando.chamada || !comando.nome.startsWith('$')) ? caminhosDe(comando.els[0], vars) : [];
  return executa.some((p) => baixados.includes(arquivo(p))) ? 'executa programa baixado no mesmo comando' : null;
}

// Um comando por linha, com o texto citado sem separador: serve as regras de git, gh, aws, docker.
function emLinhas({ comandos }) {
  return comandos.map((c) => [c.nome || '""', ...c.els.slice(1).map((e) => (
    e.grupo || /[\s;&|(){}]/.test(e.v) ? `"${e.v.replace(/["\n;&|(){}]/g, ' ')}"` : e.v))].join(' ')).join('\n');
}

function mensagemDoCommit({ vars }, commit) {
  const de = (el) => {
    const nome = /^\$(\w+)$/.exec(el?.v || '')?.[1]?.toLowerCase();
    if (!nome) return el?.grupo ? null : el?.v;
    return vars.get(nome)?.at(-1).els.find((e) => e.citado)?.v;
  };
  const i = commit.els.findIndex((e) => !e.citado && /^(?:-[a-z]*m|--message)$/i.test(e.v));
  if (i > 0) return de(commit.els[i + 1])?.trim() || null;
  const junto = commit.els.find((e) => /^--message=/.test(e.v));
  if (junto) return junto.v.replace(/^--message=/, '');
  return commit.els.some((e) => e.v === '-') && commit.tubo[0] ? de(commit.tubo[0].els[0])?.trim() || null : null;
}

function textoLidoNoPs({ comandos, vars }, cwd) {
  const local = (p) => caminhoLocal(p.replace(/^(?:\$HOME|\$env:USERPROFILE)(?=[\\/]|$)/i, '~'));
  const mudou = comandos.filter((c) => c.nome === 'set-location').at(-1);
  const pasta = path.resolve(cwd, local((mudou && caminhosDoComando(mudou, vars)[0]) || '.'));
  const lidos = comandos.flatMap((c) => (c.nome === 'get-content'
    ? parametros(c).caminhos
    : c.els.flatMap((e, i) => (/^(?:-F|--file|--body-file|--notes-file)$/.test(c.els[i - 1]?.v) ? [e]
      : /^--(?:body-|notes-)?file=/.test(e.v) ? [{ v: e.v.replace(/^[^=]*=/, '') }] : []))));
  return lidos.flatMap((e) => caminhosDe(e, vars)).map((p) => path.resolve(pasta, local(p)))
    .filter((p) => fs.existsSync(p) && fs.statSync(p).isFile())
    .map((p) => fs.readFileSync(p, 'utf8')).join('\n');
}

module.exports = { checaPowerShell, checaPowerShellNoBash };
