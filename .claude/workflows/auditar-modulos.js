export const meta = {
  name: 'auditar-modulos',
  description: 'Faz a mesma pergunta a cada módulo do repositório, um agente por módulo, e confere os achados antes de relatar.',
  whenToUse: 'Varredura por módulo (autorização, N+1, erro engolido, dívida). Argumento: a pergunta, ou { pergunta, modulos: [...] }.',
  phases: [{ title: 'Mapear' }, { title: 'Auditar' }, { title: 'Conferir' }],
}

const MAX_MODULOS = 12

const pedido = typeof args === 'string' ? { pergunta: args.trim() } : (args ?? {})
if (!pedido.pergunta) return { erro: 'Diga o que procurar. Ex.: /auditar-modulos rota sem verificação de autorização' }

const MODULOS = {
  type: 'object',
  required: ['modulos'],
  properties: { modulos: { type: 'array', items: { type: 'string' }, description: 'Pastas, das mais expostas à pergunta para as menos' } },
}

const ACHADOS = {
  type: 'object',
  required: ['lidos', 'achados'],
  properties: {
    lidos: { type: 'integer', description: 'Quantos arquivos abriu' },
    achados: {
      type: 'array',
      items: {
        type: 'object',
        required: ['arquivo', 'linha', 'problema', 'cenario', 'correcao'],
        properties: {
          arquivo: { type: 'string' },
          linha: { type: 'integer' },
          problema: { type: 'string' },
          cenario: { type: 'string' },
          correcao: { type: 'string' },
        },
      },
    },
  },
}

const VEREDITOS = {
  type: 'object',
  required: ['veredictos'],
  properties: {
    veredictos: {
      type: 'array',
      items: {
        type: 'object',
        required: ['id', 'sobrevive', 'prova'],
        properties: { id: { type: 'integer' }, sobrevive: { type: 'boolean' }, prova: { type: 'string' } },
      },
    },
  },
}

phase('Mapear')
const mapa = pedido.modulos ? { modulos: pedido.modulos } : await agent(
  `Liste as pastas de código deste repositório que precisam responder à pergunta "${pedido.pergunta}". Ignore dependências, build, gerado e fixture. Ordene das mais expostas para as menos.`,
  { label: 'mapear', agentType: 'pesquisa', model: 'sonnet', effort: 'low', schema: MODULOS },
)
if (!mapa?.modulos?.length) return { erro: 'não achei módulos para auditar' }
const modulos = mapa.modulos.slice(0, MAX_MODULOS)
const fora = mapa.modulos.slice(MAX_MODULOS)
if (fora.length) log(`Fora desta rodada (${fora.length}): ${fora.join(', ')}`)

const auditar = (modulo) => agent(
  `Audite o módulo ${modulo}. Pergunta: ${pedido.pergunta}
Só entra achado com cenário concreto e linha lida por você. Lista vazia é resposta válida.`,
  { label: `auditar:${modulo}`, phase: 'Auditar', agentType: 'pesquisa', model: 'sonnet', effort: 'medium', schema: ACHADOS },
)

const conferir = async (auditoria, modulo) => {
  if (!auditoria) return { modulo, falhou: true }
  const achados = auditoria.achados.map((achado, id) => ({ id, ...achado }))
  if (!achados.length) return { modulo, lidos: auditoria.lidos, confirmados: [], nao_conferidos: [] }
  const julgado = await agent(
    `Tente derrubar cada achado do módulo ${modulo} (pergunta: ${pedido.pergunta}). Procure a guarda em camada acima, o middleware ou o chamador que torna o cenário impossível. Sem prova de que acontece, sobrevive=false. Um veredicto por id.
${JSON.stringify(achados)}`,
    { label: `conferir:${modulo}`, phase: 'Conferir', agentType: 'pesquisa', model: 'opus', effort: 'high', schema: VEREDITOS },
  )
  const veredictos = new Map((julgado?.veredictos || []).map((v) => [v.id, v]))
  return {
    modulo,
    lidos: auditoria.lidos,
    confirmados: achados.filter((a) => veredictos.get(a.id)?.sobrevive).map((a) => ({ ...a, prova: veredictos.get(a.id).prova })),
    nao_conferidos: achados.filter((a) => !veredictos.has(a.id)),
  }
}

const porModulo = await pipeline(modulos, auditar, conferir)

return { pergunta: pedido.pergunta, modulos: porModulo.filter(Boolean), fora_da_rodada: fora }
