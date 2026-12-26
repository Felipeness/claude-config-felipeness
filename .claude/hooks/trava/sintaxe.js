// Separa o que o Bash executa do que é só texto: corpo de heredoc, comentário, busca e texto entre aspas.

const VALOR = String.raw`(?:"\$\([^()]*\)"|"[^"]*"|'[^']*'|[^\s"'])+`;
const RESTO = String.raw`(?:"[^"]*"|'[^']*'|[^;&|\n"'])*`;
const FIM = String.raw`(?=[\s;&|"')]|$)`;
const OPCOES = String.raw`(?:-\S+\s+(?:[^\s-]\S*\s+)??)*`;
const PREFIXO = String.raw`(?:(?:(?:then|do|else|if|elif|while|until|!|rtk|proxy|bypass|sudo|env|command|exec|eval|nohup|time|nice|busybox|xargs|npx|bunx|pnpm|yarn|dlx|php|bundle|uv|run)(?:\s+-(?:u\s+\w+|\S+(?:\s+(?:\d+|\{\}|%)(?=\s))?))*|timeout\s+\S+|[A-Za-z_]\w*=(?:${VALOR})?)\s+)*`;

// Comando que recebe outro comando: o que vem depois é posição de comando de novo.
const PORTA = [
  String.raw`\b(?:ba|z|da)?sh\s+(?:-\w+\s+)*-\w*c\s+`,
  String.raw`\beval\s+`,
  String.raw`\b(?:powershell|pwsh)(?:\.exe)?\s+(?:-\w+\s+(?:\w+\s+)??)*`,
  String.raw`\bcmd(?:\.exe)?\s+\/{1,2}[ck]\s+`,
  String.raw`\bssh\s+${OPCOES}\S+\s+`,
  String.raw`\bwsl(?:\.exe)?\s+(?:-d\s+\S+\s+)?(?:(?:--|-e)\s+)?`,
  String.raw`\bdocker[\s-](?:(?!\bdocker\b)[^;&|\n]){0,200}?\b(?:exec|run)\s+${OPCOES}\S+\s+`,
  String.raw`\s-(?:exec|ok)(?:dir)?\s+`,
  String.raw`\b(?:system|exec(?:File)?Sync)\(\s*`,
].join('|');
// Quebra de linha já é separador: com \s* no lugar de [ \t]*, arquivo grande em branco custava segundos.
const INICIO = String.raw`(?:^|[;&|({)\n]["']?[ \t]*|(?:${PORTA})["']?(?:&\s*)?(?:\{\s*)?)` + PREFIXO;
// Igual ao INICIO, menos $(...): ali a saída vai para uma variável e não aparece na tela.
const INICIO_VISIVEL = String.raw`(?:^|[;&|{\n][ \t]*|(?<!\$)\([ \t]*|(?:${PORTA})["']?)` + PREFIXO;
const CAMINHO = String.raw`(?:"[^"\n]*[\\/]|[^\s"';&|()]*[\\/])?`;
const BIN = String.raw`(?:\.exe|\.cmd)?"?(?=\s|$)`;
const GIT = String.raw`git${BIN}\s+(?:(?:-[cC]\s+${VALOR}|--(?:git-dir|work-tree)\s+${VALOR}|-[pP]|--[\w-]+(?:=${VALOR})?)\s+)*`;

// Uma regex só por grupo: o prefixo é caro de compilar e o processo nasce a cada comando.
const naPosicao = (fontes, flags) => new RegExp(`${INICIO}${CAMINHO}(?:${fontes.join('|')})`, flags);

const HEREDOC_RE = /^([^\n]*?)((?<!<)<<(?!<)-?[ \t]*(['"]?)(\w+)\3)([^\n]*\n)([\s\S]*?)(?=^[ \t]*\4[ \t]*$)/gm;
const LE_COMO_SHELL_RE = /(?:^|[\s;&|(])(?:(?:ba|z|da)?sh|pwsh|powershell(?:\.exe)?|ssh|wsl(?:\.exe)?|psql|mysql|mariadb|sqlite3|sqlcmd|mongosh?|iex|Invoke-Expression)(?=[\s;&|)<]|$)/i;
const LE_COMO_CODIGO_RE = /(?:^|[\s;&|(])(?:python3?|py|node|bun|deno|ruby|php|perl)(?=[\s;&|)<]|$)/i;
// Argumento entre aspas que vai ser executado, e não só citado.
const EXECUTA_ARGUMENTO_RE = new RegExp(String.raw`(?:` + [
  String.raw`\b(?:(?:ba|z|da)?sh|su|pwsh|powershell(?:\.exe)?)\b[^\n;|&]*\s-(?:\w*c|command)`,
  String.raw`\bcmd(?:\.exe)?\s+\/{1,2}[ck]`,
  String.raw`\beval`,
  String.raw`\b(?:ssh|wsl(?:\.exe)?)\s[^\n;|&]*`,
  String.raw`\bdocker[\s-][^\n;|&]*\b(?:exec|run)\s[^\n;|&]*`,
  String.raw`\b(?:node|bun|deno|ruby|perl)\s[^\n;|&]*-e`,
  String.raw`\b(?:python3?|py)\s[^\n;|&]*-c`,
  String.raw`\bphp\s[^\n;|&]*-r`,
].join('|') + String.raw`)\s*$`, 'i');
const TRECHO_RE = /(?<=^|\s)#[^\n]*|\\[\s\S]|"(?:\\[\s\S]|[^"\\])*"|'[^']*'/g;
// O padrão procurado pelo grep não é arquivo lido nem texto publicado.
const PADRAO_DE_BUSCA_RE = /(\b(?:grep|rg)\s+(?:-\S+\s+)*)(?:"[^"]*"|'[^']*'|[^\s;&|]+)/g;

const semPadraoDeBusca = (texto) => texto.replace(PADRAO_DE_BUSCA_RE, '$1_');
const emBranco = (texto) => texto.replace(/[^\n]/g, ' ');

function semHeredocDeTexto(comando, quemExecuta) {
  return comando.replace(HEREDOC_RE, (tudo, antes, marca, aspa, _fim, resto, corpo) => {
    const linha = antes.split(/&&|\|\||;/).pop() + resto;
    const expande = !aspa && /\$\(|`/.test(corpo);
    return expande || quemExecuta.some((re) => re.test(linha)) ? tudo : antes + marca + resto + emBranco(corpo);
  });
}

function mascara(trecho, indice, texto) {
  if (trecho[0] === '#') return emBranco(trecho);
  if (trecho[0] !== '"' && trecho[0] !== "'") return trecho;
  if (trecho[0] === '"' && trecho.includes('$(')) return trecho;
  if (EXECUTA_ARGUMENTO_RE.test(texto.slice(Math.max(0, indice - 200), indice))) return trecho;
  return trecho.replace(/[;&|(\n]|(?<!\$)\{/g, '~');
}

// O tamanho do texto se mantém, então o índice achado aqui vale no comando original.
const soComandos = (comando) => semHeredocDeTexto(comando, [LE_COMO_SHELL_RE]).replace(TRECHO_RE, mascara);
// Texto que chega a um interpretador, com as aspas intactas: serve para achar rmtree, rmSync e DROP em código.
const soCodigo = (comando) => semHeredocDeTexto(comando, [LE_COMO_SHELL_RE, LE_COMO_CODIGO_RE]);

// Lê como o shell lê: junta linha terminada em barra, tira aspas e escapes que não mudam a palavra
// e troca variável pelo valor. Só troca variável atribuída uma vez, com valor literal.
function comoOShellLe(comando) {
  const texto = comando
    .replace(/\\\r?\n\s*/g, ' ')
    .replace(/'\\''/g, '"')
    .replace(/(^|[;&|({\n][ \t]*)\\(?=[a-z])/gi, '$1')
    .replace(/(^|[;&|({\n][ \t]*)\/(?:usr\/)?(?:local\/)?s?bin\/(?=\w)/g, '$1')
    .replace(/(^|[;&|({\n][ \t]*)([\w-]+)\.(?:exe|cmd)(?=\s)/gi, '$1$2')
    .replace(/([A-Za-z])(?:''|"")(?=[A-Za-z])/g, '$1')
    .replace(/(["'])([\w@%+=:,./~*$-]+)\1/g, '$2');
  const vezes = new Map();
  for (const [, a, b] of texto.matchAll(/(?:^|[\s;&|(])(?:(?:for|read(?:\s+-\w+)*)\s+([A-Za-z_]\w*)|([A-Za-z_]\w*)\+?=)/g)) {
    vezes.set(a || b, (vezes.get(a || b) || 0) + 1);
  }
  const valores = new Map([...texto.matchAll(/(?:^|[\s;&|(])([A-Za-z_]\w*)=("[^"$`]{1,300}"|'[^']{1,300}'|[^\s"'$`;&|()]{1,300})(?=[\s;&|)]|$)/g)]
    .filter(([, nome]) => vezes.get(nome) === 1)
    .map(([, nome, valor]) => [nome, valor.replace(/["']/g, '')]));
  return texto.replace(/\$\{?([A-Za-z_]\w*)\}?/g, (inteiro, nome) => valores.get(nome) ?? inteiro);
}

module.exports = {
  BIN, CAMINHO, FIM, GIT, INICIO, INICIO_VISIVEL, OPCOES, PREFIXO, RESTO, comoOShellLe, naPosicao, semPadraoDeBusca, soCodigo, soComandos,
};
