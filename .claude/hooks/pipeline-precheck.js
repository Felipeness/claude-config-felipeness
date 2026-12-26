#!/usr/bin/env node

/**
 * PreToolUse em Skill. Uma regra só: plano arriscado não entra em execução sem
 * auditoria daquele plano, com data igual ou posterior à dele.
 *
 * O plano é o que a chamada cita; sem citação, o último que esta conversa abriu ou
 * gravou; sem isso, o mais novo de docs/superpowers/plans. A ordem importa porque a
 * pasta corrente da sessão muda no meio do trabalho e muitas vezes é outro repositório.
 *
 * Na dúvida libera: sem plano à vista ou com erro de leitura, este hook não opina.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

const EXECUTORES = new Set(['subagent-driven-development', 'executing-plans']);
const PLANO_NOVO = /\/\.claude\/guidelines\/[^/]+\/[^/]*plano[^/]*\.md$/i;
const PLANO_ANTIGO = /\/docs\/superpowers\/plans\/[^/]+\.md$/i;
const CAMINHO_MD = /(?:[A-Za-z]:|~)?[\w.\-\\/]*[\w-]\.md\b/g;
const ARQUIVO_DA_FERRAMENTA = /"file_path":"((?:[^"\\]|\\.)+\.md)"/g;
const RISCO_BAIXO = /^[>*\s-]*risco\**\s*:\**\s*(pequena|normal)\b/im;
const REPROVADA = /^[>*\s-]*resultado\**\s*:\**\s*corrigir antes/im;
const FIM_DO_TRANSCRIPT = 16 * 1024 * 1024;
const NIVEIS_ACIMA = 6;

if (require.main === module) {
  let bruto = '';
  process.stdin.on('data', (parte) => (bruto += parte));
  process.stdin.on('end', () => process.stdout.write(JSON.stringify(respostaPara(bruto))));
}

function respostaPara(bruto) {
  try {
    return decide(JSON.parse(bruto));
  } catch (erro) {
    return { systemMessage: `[Pipeline] conferência do plano pulada: ${erro.message}` };
  }
}

function decide(entrada) {
  const skill = String(entrada.tool_input?.skill || '').split(':').pop();
  if (!EXECUTORES.has(skill)) return {};

  const plano = planoEmExecucao(entrada);
  if (!plano) return {};

  const risco = fs.readFileSync(plano, 'utf8').slice(0, 4000).match(RISCO_BAIXO);
  if (risco) {
    return { systemMessage: `[Pipeline] ${path.basename(plano)} sem auditoria: risco declarado "${risco[1]}".` };
  }

  const auditoria = auditoriaDo(plano);
  if (!auditoria) return nega(plano, 'não achei auditoria deste plano com data igual ou posterior à dele.');
  if (REPROVADA.test(auditoria.texto)) {
    return nega(plano, `a auditoria ${path.basename(auditoria.arquivo)} terminou em "corrigir antes".`);
  }
  return {};
}

function planoEmExecucao(entrada) {
  const cwd = barras(entrada.cwd || process.cwd());
  return (
    planoCitado(String(entrada.tool_input?.args || ''), cwd) ||
    ultimoPlanoDaConversa(entrada.transcript_path) ||
    planoMaisNovoDoRepositorio(cwd)
  );
}

function planoCitado(argumentos, cwd) {
  const citados = argumentos.match(CAMINHO_MD) || [];
  return citados.map((citado) => resolve(citado, cwd)).find(ehPlano) || null;
}

// O argumento costuma vir relativo ao repositório ou à pasta que contém os repositórios.
function resolve(citado, cwd) {
  const caminho = barras(citado).replace(/^~(?=\/)/, barras(os.homedir())).replace(/^\/([a-z])\//i, '$1:/');
  if (path.isAbsolute(caminho)) return fs.existsSync(caminho) ? caminho : '';
  const base = ancestrais(cwd).find((pasta) => fs.existsSync(path.join(pasta, caminho)));
  return base ? barras(path.join(base, caminho)) : '';
}

function ultimoPlanoDaConversa(transcript) {
  if (!transcript || !fs.existsSync(transcript)) return null;
  const abertos = [...fimDoArquivo(transcript).matchAll(ARQUIVO_DA_FERRAMENTA)]
    .map((achado) => barras(JSON.parse(`"${achado[1]}"`)))
    .filter((arquivo) => ehPlano(arquivo) && fs.existsSync(arquivo));
  return abertos.pop() || null;
}

function fimDoArquivo(arquivo) {
  const tamanho = fs.statSync(arquivo).size;
  const inicio = Math.max(0, tamanho - FIM_DO_TRANSCRIPT);
  const pedaco = Buffer.alloc(tamanho - inicio);
  const aberto = fs.openSync(arquivo, 'r');
  try {
    fs.readSync(aberto, pedaco, 0, pedaco.length, inicio);
  } finally {
    fs.closeSync(aberto);
  }
  return pedaco.toString('utf8');
}

function planoMaisNovoDoRepositorio(cwd) {
  const pasta = ancestrais(cwd)
    .map((base) => path.join(base, 'docs', 'superpowers', 'plans'))
    .find((candidata) => fs.existsSync(candidata));
  if (!pasta) return null;
  const planos = markdownsDe(pasta).sort((a, b) => dataDe(a).localeCompare(dataDe(b)));
  return planos.pop() || null;
}

function auditoriaDo(plano) {
  const dataDoPlano = dataDe(plano);
  const nome = path.basename(plano, '.md');
  return (
    candidatasDe(plano)
      .filter((arquivo) => dataDe(arquivo) >= dataDoPlano)
      .sort((a, b) => dataDe(b).localeCompare(dataDe(a)))
      .map((arquivo) => ({ arquivo, texto: fs.readFileSync(arquivo, 'utf8') }))
      .find(({ texto }) => texto.includes(nome)) || null
  );
}

function candidatasDe(plano) {
  const pasta = path.dirname(plano);
  if (PLANO_NOVO.test(plano)) return markdownsDe(pasta).filter((arquivo) => /auditoria/i.test(path.basename(arquivo)));
  return markdownsDe(path.join(pasta, '..', 'audits'));
}

function markdownsDe(pasta) {
  if (!fs.existsSync(pasta)) return [];
  return fs.readdirSync(pasta).filter((nome) => nome.endsWith('.md')).map((nome) => barras(path.join(pasta, nome)));
}

// A data vem do nome: checkout e caixinha marcada mudam a data do arquivo em disco.
function dataDe(arquivo) {
  const noNome = path.basename(arquivo).match(/^\d{4}-\d{2}-\d{2}/);
  return noNome ? noNome[0] : fs.statSync(arquivo).mtime.toLocaleDateString('sv-SE');
}

function ehPlano(arquivo) {
  return PLANO_NOVO.test(arquivo) || PLANO_ANTIGO.test(arquivo);
}

function ancestrais(cwd) {
  const pastas = [cwd];
  while (pastas.length < NIVEIS_ACIMA && path.dirname(pastas.at(-1)) !== pastas.at(-1)) {
    pastas.push(path.dirname(pastas.at(-1)));
  }
  return pastas;
}

function barras(caminho) {
  return caminho.replace(/\\/g, '/');
}

function nega(plano, motivo) {
  return {
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason:
        `[Pipeline] Execução de ${plano} segurada: ${motivo}\n` +
        `Chame a skill pre-implementation-audit com o caminho do plano, corrija o que ela apontar e tente de novo. ` +
        `Não precisa perguntar nada ao usuário.\n` +
        `Se reverter o commit conserta tudo, escreva "Risco: normal" no começo do plano.`,
    },
  };
}

module.exports = { decide, respostaPara, auditoriaDo, planoEmExecucao };
