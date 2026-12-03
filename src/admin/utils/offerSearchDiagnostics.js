// Traduz o diagnóstico do ProjetoIA em avisos que dizem qual etapa falhou.
const ORIGINS = {
  API_MERCADO_LIVRE: 'API do Mercado Livre',
  NAVEGADOR_LOJA: 'Busca no seu navegador',
  LISTAGEM_LOJA: 'Busca na loja',
  INDICE_WEB: 'Índice web',
  DETALHE: 'Leitura do anúncio',
}

const STATUS = {
  BLOQUEADO: 'bloqueou o servidor (IP ou captcha)',
  TEMPO_LIMITE: 'não respondeu a tempo',
  FALHA_TEMPORARIA: 'falhou temporariamente',
  NAO_CONFIGURADA: 'não está configurada no ProjetoIA',
}

export function offerSourceWarnings(diagnostico) {
  const sources = Array.isArray(diagnostico?.fontes) ? diagnostico.fontes : []
  if (Number(diagnostico?.confirmados) > 0) return []
  const seen = new Set()
  const warnings = []
  for (const source of sources) {
    const origin = ORIGINS[source?.origem]
    const status = STATUS[source?.status]
    const key = `${source?.origem}:${source?.status}`
    if (!origin || !status || seen.has(key)) continue
    seen.add(key)
    warnings.push(`${origin}: ${status}.`)
  }
  return warnings
}

export function integrationPendencies(status) {
  const items = status?.projetoIa?.pendencias
  if (Array.isArray(items)) return items.filter((item) => typeof item === 'string' && item.trim())
  const error = status?.projetoIa?.erro
  return typeof error === 'string' && error.trim() ? [error] : []
}
