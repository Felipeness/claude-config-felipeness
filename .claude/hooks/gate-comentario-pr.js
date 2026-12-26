#!/usr/bin/env node
/**
 * PreToolUse (Bash|PowerShell): texto publicado em PR exige as skills de voz na sessao.
 * Cobra na hora de publicar, nao adivinhando pelo pedido. Le o registro do skills-gate.js.
 * Vale a skill carregada por qualquer agente da sessao: quem escreve o texto nem sempre e quem publica.
 * Entrada ilegivel passa: regra de estilo nao trava comando.
 */
const fs = require('fs')
const path = require('path')
const os = require('os')

const VOZ = ['escrita-felipe', 'code-review-comments']
// A skill de voz pessoal nao esta no repositorio publico: so e cobrada na maquina que a tem.
const instalada = (skill) => fs.existsSync(path.join(os.homedir(), '.claude', 'skills', skill, 'SKILL.md'))

// `gh` em posicao de comando: aceita VAR=valor e `rtk [proxy]` na frente.
const GH = String.raw`(?:^|[;&|\n(]|\bthen\b|\bdo\b)\s*(?:\w+=(?:"[^"]*"|'[^']*'|[^\s"']*)\s+)*(?:rtk\s+(?:proxy\s+)?)?gh\s+`
const PR_COM_TEXTO = new RegExp(GH + String.raw`pr\s+(?:comment|review)\b[^\n]*?\s(?:--body|--body-file|-b|-F)(?=[\s=]|$)`)
const API_DE_COMENTARIO = new RegExp(GH + String.raw`api\b[^\n]*?(?:(?:pulls|issues)\/[^\s"'\/]+\/(?:comments|reviews)|pulls\/comments\/)`)
const API_ESCREVE = /\s(?:-f|-F|--field|--raw-field|--input)(?=[\s=])|(?:-X|--method)[\s=]*(?:POST|PATCH|PUT)\b/
const API_SO_LE = /(?:-X|--method)[\s=]*GET\b/

function publicaTexto(comando) {
  const linha = comando.replace(/[\\`]\r?\n\s*/g, ' ')
  if (PR_COM_TEXTO.test(linha)) return true
  return API_DE_COMENTARIO.test(linha) && API_ESCREVE.test(linha) && !API_SO_LE.test(linha)
}

// O skills-gate.js guarda um arquivo vazio por skill: skills-por-sessao/<sessao>/<agente>/<skill>.
function skillsDaSessao(sessao) {
  const pasta = path.join(os.homedir(), '.claude', '.state', 'skills-por-sessao', String(sessao || 'sem-sessao').replace(/[^\w-]/g, ''))
  if (!fs.existsSync(pasta)) return new Set()
  return new Set(fs.readdirSync(pasta, { recursive: true }).map((caminho) => path.basename(caminho)))
}

let bruto = ''
process.stdin.on('data', (c) => (bruto += c))
process.stdin.on('end', () => {
  let evento
  try {
    evento = JSON.parse(bruto)
  } catch {
    process.exit(0)
  }
  if (!publicaTexto(String(evento?.tool_input?.command || ''))) process.exit(0)

  const invocadas = skillsDaSessao(evento.session_id)
  const faltando = VOZ.filter((skill) => instalada(skill) && !invocadas.has(skill))
  if (!faltando.length) process.exit(0)

  process.stdout.write(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason:
        `Texto em PR sem a voz carregada. Invoque com a ferramenta Skill: ${faltando.join(', ')}. ` +
        'Depois reescreva o texto e publique. Vale uma vez por sessao.',
    },
  }))
  process.exit(0)
})
