// As regras da menção proibida: funções puras, sem disco nem git. Quem lê comando e repositório é mencao.js.
//
// Tres camadas:
//   assinatura  autoria e selo de ferramenta            barrada em todo repositório
//   processo    rastro de como o trabalho foi feito     liberada so em 'ferramenta'
//   assunto     o texto fala de IA                      liberada em 'produto' e 'ferramenta'
//
// Tipo do repositorio: git config --local mencao.tipo comum|produto|ferramenta. Sem chave, 'comum'.

const CAMADAS_BARRADAS = {
  comum: ['assinatura', 'processo', 'assunto'],
  produto: ['assinatura', 'processo'],
  ferramenta: ['assinatura'],
};
const TIPOS = Object.keys(CAMADAS_BARRADAS);
const TIPO_PADRAO = 'comum';

const FERRAMENTA = String.raw`(?:claude(?:\s+(?:code|opus|sonnet|haiku|fable))?|anthropic|(?:github\s+)?copilot|cursor(?:\s?agent)?|codex|chatgpt|gpt-?\d[\w.]*|gemini|devin(?:\s?ai)?|aider|windsurf|coderabbit|an?\s+(?:ai|llm)|ia|uma?\s+(?:ia|llm))`;
const TRABALHO = String.raw`(?:c[oó]digo|commit|pr|pull request|patch|teste|texto|descri[cç][aã]o|mensagem|coment[aá]rio|resumo|relat[oó]rio|documento|doc|code|test|description|message|comment|summary|report)s?`;
const REVISAO = String.raw`(?:revis\w+|review\w*|auditoria|audit\w*|refuta\w+|pesquisa|varredura|migra[cç][aã]o|an[aá]lise|investiga\w+)`;
const NOME_DE_SKILL = String.raw`(?:code-quality|functional-programming|holonomic-systems|architecture-patterns|api-design|refactoring|debugging|observability|planning|brainstorming|typescript|fastify|nestjs)`;

// troca: texto que entra no lugar do termo. '' apaga o termo. null = precisa reescrever a frase.
// linha: true quando a linha inteira e o selo e some junto.
const REGRAS = [
  // ---------- assinatura ----------
  { camada: 'assinatura', linha: true, re: /^[ \t>*_-]*claude-session\s*:.*$/gim },
  { camada: 'assinatura', linha: true, re: new RegExp(String.raw`^[ \t>*_-]*(?:co-authored-by|assisted-by|generated-by|made-with|written-by|reviewed-by|signed-off-by)\s*:\s*(?:${FERRAMENTA}\b(?!\s+[A-Z][a-z]+\s*<(?!noreply@anthropic))|[^\n]*(?:@anthropic\.com|cursoragent@|copilot@|\+copilot@|devin-ai-integration|aider\.chat)).*$`, 'gim') },
  { camada: 'assinatura', linha: true, re: new RegExp(String.raw`^[^\n\p{L}\p{N}]*(?:generated|created|made|written|built|sent|posted|gerad[oa]|feit[oa]|criad[oa]|escrit[oa]|enviad[oa])\s+(?:automaticamente\s+)?(?:with|by|using|via|com|por|pel[oa])\W{0,4}(?:o\s+|a\s+)?@?${FERRAMENTA}(?![\p{L}\p{N}]).*$`, 'gimu') },
  { camada: 'assinatura', re: /https?:\/\/(?:www\.)?claude\.ai\/(?:code|chat|share|artifact|public)\/\S*|claude\.ai\/code\/session_\w*/gi, troca: '' },
  { camada: 'assinatura', re: /<?noreply@anthropic\.com>?/gi, troca: '' },
  { camada: 'assinatura', linha: true, re: /^.*<!--[^>]*\b(?:claude|cursor_summary|copilot|coderabbit|codex)\b[^>]*-->.*$/gim },
  { camada: 'assinatura', re: /\p{Extended_Pictographic}\s*(?=generated\b|gerado\b)/giu, troca: '' },

  // ---------- processo ----------
  { camada: 'processo', re: /[\w./-]*\.?superpowers\/[\w./-]*/gi, troca: 'documento de desenho' },
  { camada: 'processo', re: /\bsuperpowers\b/gi, troca: 'desenho' },
  { camada: 'processo', re: /\b(?:CLAUDE|AGENTS|GEMINI)(?:\.local)?\.md\b/gi, troca: 'guia do repositório' },
  { camada: 'processo', re: /(?:~\/|\B)\.(?:claude|cursor|codex|agents)\/[\w./-]*|\.cursorrules\b|\bcopilot-instructions(?:\.md)?\b/gi, troca: 'configuração local' },
  { camada: 'processo', re: /\bclaude\s+(?:code|design|desktop|in\s+chrome|cowork)\b/gi, troca: null },
  { camada: 'processo', re: /\bponytail(?=:)/gi, troca: 'shortcut' },
  { camada: 'processo', re: /\b(?:ponytail|ultrathink(?:[ -](?:code[ -])?review)?)\b/gi, troca: 'revisão' },
  { camada: 'processo', re: /\bralph(?:-(?:implement|review|refactor|cancel|debug|test|migrate|perf|docs)|[ -]loop)\b/gi, troca: null },
  { camada: 'processo', re: /\b(?:verificar-entrega|escrita-felipe|pr-jira-review|guidelines-jira|slack-code-review|explicacao-suporte|mirror-pr|subagent-driven-development|writing-plans|executing-plans|verification-before-completion)\b/gi, troca: null },
  { camada: 'processo', re: new RegExp(String.raw`\b(?:skills?\s+(?:d[eo]\s+)?[\x60"']?${NOME_DE_SKILL}\b[\x60"']?|[\x60"']?${NOME_DE_SKILL}\b[\x60"']?\s+skill\b|padr[aã]o\s+code-quality)`, 'gi'), troca: 'padrão de código' },
  { camada: 'processo', re: /\b(?:pre-pr-gate|bash-pre-checks|skills-gate|skills-obrigatorias|pipeline-(?:pre)?(?:gate|check)|guard-(?:skills|fork)-dispatch|enforce-design-first|stop-check)(?:\.js)?\b/gi, troca: null },
  { camada: 'processo', re: /\b(?:phase[ -]gate\s+)?(?:gate\s+)?post-spec(?:\s+(?:phase[ -])?gate)?\b/gi, troca: 'revisão do desenho' },
  { camada: 'processo', re: /\b(?:phase[ -]gate\s+)?(?:gate\s+)?post-plan(?:\s+(?:phase[ -])?gate)?\b/gi, troca: 'revisão do plano' },
  { camada: 'processo', re: /\bphase[ -]gates?\b/gi, troca: 'revisão de etapa' },
  { camada: 'processo', re: /\bpre-implementation[ -]audit\b/gi, troca: 'conferência do plano' },
  { camada: 'processo', re: /\bproject constitution\b|\bconstitution\.md\b|\bconstitution(?=\s+[IVX]+\b)/gi, troca: 'princípios do projeto' },
  // Subagente solto pode ser recurso do produto (cai em assunto). Com verbo de trabalho e rastro.
  { camada: 'processo', re: /\b(?:via|por|com|pel[oa]s?|by|with|using)\s+(?:\d+\s+)?sub-?agent(?:es|e|s)?\b|\bsub-?agent(?:es|e|s)?\s+(?:de\s+(?:review|revis[aã]o|pesquisa|implementa\w+)|revis\w+|implement\w+|reviewed)\b/gi, troca: null },
  { camada: 'processo', re: new RegExp(String.raw`\b(?:via\s+|com\s+|por\s+)?\d+\+?\s+(?:research\s+|review\s+)?agent(?:e)?s\s+(?:em\s+paralelo|paralelos|independentes|espelho|de\s+(?:review|revis[aã]o|pesquisa)|in\s+parallel)\b`, 'gi'), troca: '' },
  { camada: 'processo', re: new RegExp(String.raw`(?<=\b${REVISAO}\b[^\n.;]{0,30})\s*\(?(?:de|com|por|with)?\s*\d+\+?\s+agent(?:e)?s\b(?:\s*\+[^)\n]{0,30})?\)?`, 'gi'), troca: '' },
  { camada: 'processo', re: /\b\d+-agent\s+/gi, troca: '' },
  { camada: 'processo', re: /\bagentes?\s+(?:espelho|revisor(?:es)?|advers[aá]ri[ao]s?)\b|\b(?:audit|review|research)\s+agents?\b/gi, troca: 'revisão' },
  { camada: 'processo', re: /\b(?:auditoria|review|revis[aã]o|pesquisa)\s+multi-?agente?\b/gi, troca: 'auditoria' },
  { camada: 'processo', re: /\bworktree-agent-[0-9a-f]{6,}\b|(?<=^|\s|origin\/)claude\/[\w./-]+/gim, troca: null },
  { camada: 'processo', re: new RegExp(String.raw`\b${TRABALHO}\s+(?:foi\s+|foram\s+|was\s+)?(?:gerad|escrit|feit|produzid|generated|written|created)(?:[oa]s?)?\s+(?:automaticamente\b(?!\s+(?:a\s+partir|de|do|da|pel[oa])\b)|automatically\b(?!\s+from\b)|(?:por|pel[oa]|com|by|with)\s+${FERRAMENTA}\b)`, 'gi'), troca: null },
  { camada: 'processo', linha: true, re: /^[^\n\p{L}\p{N}]*(?:gerad[oa]|escrit[oa])\s+automaticamente[^\n\p{L}\p{N}]*$|^[^\n\p{L}\p{N}]*(?:automatically|auto-)\s*generated[^\n\p{L}\p{N}]*$/gimu },
  { camada: 'processo', re: new RegExp(String.raw`\b(?:com\s+(?:a\s+)?ajuda\s+d[aeo]|assistid[oa]\s+por|usei\s+(?:o|a)|pedi\s+(?:pr[oa]|ao|à|para\s+[oa])|with\s+(?:the\s+)?help\s+(?:of|from)|assisted\s+by)\s+${FERRAMENTA}\b|\bAI-(?:assisted|generated)\b`, 'gi'), troca: null },
  { camada: 'processo', re: /\u{1F916}/gu, troca: '' },

  // ---------- assunto ----------
  { camada: 'assunto', re: /(?<!\bjean[ -])claude(?!bot\b|-user\b|-web\b|-searchbot\b|\s+(?:monet|debussy|shannon|bernard|l[eé]vi)\b)/gi, troca: null, ignoraSe: eTrailerDePessoa },
  { camada: 'assunto', re: /anthropic(?!-ai\b)/gi, troca: null },
  { camada: 'assunto', re: /(?<![a-z])llms?(?![a-z])/gi, troca: null },
  { camada: 'assunto', re: /\bintelig[eê]ncia\s+artificial\b|\bgenerative\s+ai\b/gi, troca: null },
  { camada: 'assunto', re: /(?<![\w.])(?:IA|AI)(?![\w.]*\w)(?!-(?:32|64)\b)/g, troca: null, ignoraSe: emCaixaAlta },
  // "ia" minusculo so conta depois de preposicao: "bloco de ia" entra, "o logout ia pro Angular" nao.
  { camada: 'assunto', re: /(?<=\b(?:de|da|pela|por|com|via)\s)ia\b(?!\s+(?:\w+[aei]r|embora|pr[oa]s?|para|ao?s?|d(?:ireto|e))\b)/g, troca: null },
  { camada: 'assunto', re: /(?<=[\w]-)ia(?=-[\w])/g, troca: null, soBranch: true },
  { camada: 'assunto', re: /\bsub-?agent(?:es|e|s)?\b|\bvibe[ -]cod\w+/gi, troca: null },
  { camada: 'assunto', re: /openai|chatgpt|(?<![a-z])gpt-?\d[\w.]*|github\s+copilot|(?<![a-z])copilot(?![a-z])|langchain|langgraph/gi, troca: null },
  { camada: 'assunto', re: /\b(?:opus|sonnet|haiku|fable)[ -]\d(?:[.-]\d+)*\b/gi, troca: null, ignoraSe: falaDeAudio },
  { camada: 'assunto', re: /\bgemini\b/gi, troca: null, ignoraSe: falaDeSigno },
  { camada: 'assunto', re: /\bcodex\b/gi, troca: null },
  // "cursor" solto e cursor de banco, de paginacao ou de texto. So o produto conta.
  { camada: 'assunto', re: /\bCursor\s+(?:IDE|AI|Agent|Editor|Rules)\b|\bcursor\.(?:com|sh)\b|\bcursoragent\b/g, troca: null },
];

function emCaixaAlta(linha) {
  const letras = linha.replace(/[^\p{L}]/gu, '');
  return letras.length > 12 && letras.replace(/[^\p{Lu}]/gu, '').length / letras.length > 0.7;
}
// Trailer que sobrou da camada de assinatura e de gente chamada Claude.
function eTrailerDePessoa(linha) {
  return /^\s*(?:co-authored|reviewed|signed-off)-by\s*:/i.test(linha);
}
function falaDeAudio(linha) {
  return /\b(?:codec|[aá]udio|ogg|webm|kbps|k?hz|libopus|ffmpeg|bitrate|whisper)\b/i.test(linha);
}
function falaDeSigno(linha) {
  return /\b(?:signos?|zod[ií]ac\w+|hor[oó]scopo|astrolog\w+|taurus|aquarius|scorpio)\b/i.test(linha);
}

const normalizaTipo = (tipo) => (TIPOS.includes(tipo) ? tipo : TIPO_PADRAO);

// Janela da linha em volta do achado: linha minificada de 200 KB nao pode custar 200 KB por achado.
const JANELA = 200;
function contextoDe(texto, inicio, fim) {
  const de = Math.max(0, inicio - JANELA);
  const antes = texto.slice(de, inicio);
  const depois = texto.slice(fim, fim + JANELA);
  return antes.slice(antes.lastIndexOf('\n') + 1) + texto.slice(inicio, fim) + depois.split('\n', 1)[0];
}

function achadosDaRegra(regra, texto) {
  return [...texto.matchAll(regra.re)].flatMap((m) => {
    const inicio = m.index + (m[0].length - m[0].trimStart().length);
    const termo = m[0].trim();
    const fim = inicio + termo.length;
    const contexto = contextoDe(texto, inicio, fim);
    if (!termo || regra.ignoraSe?.(contexto)) return [];
    return [{
      camada: regra.camada,
      termo,
      inicio,
      fim,
      trecho: contexto.trim(),
      troca: regra.linha ? '' : regra.troca,
      linhaInteira: Boolean(regra.linha),
    }];
  });
}

// O mesmo pedaco pode casar em duas regras. Fica a primeira, que e a camada mais grave.
function semSobreposicao(achados, tamanho) {
  const ocupado = new Uint8Array(tamanho);
  return achados.filter(({ inicio, fim }) => {
    if (ocupado.subarray(inicio, fim).includes(1)) return false;
    ocupado.fill(1, inicio, fim);
    return true;
  });
}

/** @returns {{camada:string, termo:string, inicio:number, fim:number, trecho:string, sugestao:string}[]} */
function achaMencoes(texto, tipo = TIPO_PADRAO, { branch = false } = {}) {
  const barradas = CAMADAS_BARRADAS[normalizaTipo(tipo)];
  // Todas as camadas entram antes do corte: "Claude Code" liberado como processo nao volta como assunto.
  const brutos = REGRAS.filter((r) => branch || !r.soBranch).flatMap((r) => achadosDaRegra(r, texto));
  return semSobreposicao(brutos, texto.length)
    .filter((a) => barradas.includes(a.camada))
    .sort((a, b) => a.inicio - b.inicio)
    .map((a) => ({ ...a, sugestao: sugere(a) }));
}

function sugere(achado) {
  if (achado.linhaInteira) return 'apague a linha';
  if (achado.troca === null) return DICA[achado.camada];
  return arruma(achado.trecho.replace(achado.termo, achado.troca)) || 'apague a linha';
}

const DICA = {
  assinatura: 'apague',
  processo: 'conte o que mudou e o que foi conferido, sem dizer qual ferramenta, agente ou etapa interna fez',
  assunto: 'diga o efeito ou o nome do componente, sem o termo',
};

const arruma = (s) => s
  .replace(/\(\s*\)/g, '')
  .replace(/[ \t]{2,}/g, ' ')
  .replace(/ +([,.;:)])/g, '$1')
  .replace(/[ \t]+$/gm, '');

/** Aplica so o que e mecanico. O que sobra em `pendentes` pede reescrita de verdade. */
function reescreve(texto, tipo = TIPO_PADRAO) {
  const achados = achaMencoes(texto, tipo);
  const mecanicos = achados.filter((a) => a.troca !== null);
  const trocado = [...mecanicos].reverse()
    .reduce((t, a) => t.slice(0, a.inicio) + a.troca + t.slice(a.fim), texto);
  const novo = mecanicos.length ? arruma(trocado).replace(/\n{3,}/g, '\n\n').trimEnd() : texto;
  return { texto: novo, pendentes: achaMencoes(novo, tipo) };
}

/** Texto curto para o stderr do hook. */
function descreve(achados, limite = 5) {
  const linhas = achados.slice(0, limite)
    .map((a) => `- [${a.camada}] "${a.termo}" em: ${a.trecho.slice(0, 120)}\n  sugestao: ${a.sugestao}`);
  const resto = achados.length - limite;
  return [...linhas, ...(resto > 0 ? [`- e mais ${resto}`] : [])].join('\n');
}

module.exports = { achaMencoes, reescreve, descreve, normalizaTipo, TIPOS, TIPO_PADRAO };
