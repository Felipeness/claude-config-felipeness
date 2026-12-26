#!/usr/bin/env node
/**
 * PreToolUse (Agent|Task) — completa o pedido em vez de negar.
 *
 * Substitui guard-skills-dispatch.js e guard-fork-dispatch.js. Um hook só, porque
 * dois hooks reescrevendo a mesma chamada não têm ordem garantida.
 *
 * A frase das skills é condicional de propósito: a versão que tentava adivinhar
 * "tarefa de código" por regex negou 19 despachos, todos de pesquisa ou texto.
 * Quem cobra de verdade é o skills-gate.js, quando o agente edita código.
 *
 * Entrada ilegível deixa passar: hook de qualidade não derruba despacho legítimo.
 */
const fs = require('fs')
const path = require('path')
const os = require('os')

const SOMENTE_LEITURA = new Set([
  'Explore', 'Plan', 'pesquisa', 'web-fetch', 'claude-code-guide', 'statusline-setup',
])
// Ignoram CLAUDE_CODE_SUBAGENT_MODEL e sairiam no modelo caro.
const SEM_MODELO_PADRAO = new Set(['Explore', 'Plan'])
const MARCA_FORK = '[herda-contexto]'

const SKILL_POR_SINAL = [
  ['react', /\.[jt]sx\b|\b(react|next\.?js)\b/i],
  ['typescript', /\.[mc]?[jt]sx?\b|\b(typescript|node\.?js|fastify|nestjs|react|next\.js)\b/i],
  ['go', /\.go\b|\bgo\.mod\b|\bgolang\b|\bgo (test|build|vet)\b/i],
  ['rust', /\.rs\b|\b(rust|cargo)\b/i],
  ['csharp', /\.cs(proj)?\b|\bC#|\.NET\b|\bdotnet\b/i],
  ['python', /\.py\b|\b(python|pytest|fastapi)\b/i],
  ['java', /\.java\b|\bspring boot\b/i],
]

function existeSkill(nome) {
  return fs.existsSync(path.join(os.homedir(), '.claude', 'skills', nome, 'SKILL.md'))
}

function linhaDasSkills(prompt) {
  const detectadas = SKILL_POR_SINAL.filter(([, sinal]) => sinal.test(prompt)).map(([nome]) => nome)
  const linguagens = detectadas.filter(existeSkill).map((nome) => `\`${nome}\``)
  const semSkillPropria = detectadas.length > 0 && linguagens.length === 0
  const daLinguagem = semSkillPropria ? '' : ` e a da linguagem do arquivo${linguagens.length ? ` (${linguagens.join(', ')})` : ''}`
  return (
    `\n\nSe esta tarefa escrever ou alterar código de repositório, invoque antes, com a ferramenta Skill, ` +
    `\`code-quality\`${daLinguagem}. Para pesquisa, leitura ou texto, não carregue essas skills.`
  )
}

function completa(pedido) {
  const { subagent_type: tipo, model: modelo, prompt } = pedido
  if (SEM_MODELO_PADRAO.has(tipo) && !modelo) return { ...pedido, model: 'sonnet' }
  if (SOMENTE_LEITURA.has(tipo) || tipo === 'fork' || /code-quality/i.test(prompt)) return null
  return { ...pedido, prompt: prompt + linhaDasSkills(prompt) }
}

function responde(decisao) {
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', ...decisao } }))
}

function trata(evento) {
  const pedido = evento?.tool_input
  if (typeof pedido?.prompt !== 'string') return

  if (pedido.subagent_type === 'fork' && !pedido.prompt.includes(MARCA_FORK)) {
    responde({
      permissionDecision: 'deny',
      permissionDecisionReason:
        'Fork relê a conversa inteira no modelo principal. Use general-purpose com só o contexto necessário. ' +
        `Se herdar tudo for indispensável, repita com ${MARCA_FORK} no prompt.`,
    })
    return
  }

  const completo = completa(pedido)
  if (completo) responde({ updatedInput: completo })
}

let bruto = ''
process.stdin.on('data', (parte) => (bruto += parte))
process.stdin.on('end', () => {
  try {
    trata(JSON.parse(bruto))
  } catch (erro) {
    process.stderr.write(`despacho.js: ${erro.message}\n`)
  }
})
