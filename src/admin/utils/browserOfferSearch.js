// Conversa com a extensão Criabyte (admin-bridge.js) para buscar ofertas no
// Chrome do admin. As lojas bloqueiam a busca feita pelo servidor.
const SOURCE = 'criabyte-admin'
const EXTENSION = 'criabyte-extension'

function listen(target, predicate, timeoutMs) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => { target.removeEventListener('message', onMessage); resolve(null) }, timeoutMs)
    function onMessage(event) {
      if (event.source !== target || event.origin !== target.location.origin) return
      const data = event.data
      if (!data || data.source !== EXTENSION || !predicate(data)) return
      clearTimeout(timer)
      target.removeEventListener('message', onMessage)
      resolve(data)
    }
    target.addEventListener('message', onMessage)
  })
}

export async function detectOfferExtension(target = window, timeoutMs = 800) {
  const ready = listen(target, (data) => data.type === 'READY', timeoutMs)
  target.postMessage({ source: SOURCE, type: 'PING' }, target.location.origin)
  const data = await ready
  return Array.isArray(data?.recursos) && data.recursos.includes('BUSCA_OFERTAS') ? { version: data.version } : null
}

export async function searchOffersInBrowser({ loja, consulta, limite }, target = window, timeoutMs = 45000) {
  const requestId = `${Date.now()}-${Math.random().toString(36).slice(2)}`
  const reply = listen(target, (data) => data.type === 'SEARCH_OFFERS_RESULT' && data.requestId === requestId, timeoutMs)
  target.postMessage({ source: SOURCE, type: 'SEARCH_OFFERS', requestId, payload: { loja, consulta, limite } }, target.location.origin)
  const data = await reply
  if (!data) return { ok: false, erro: 'TEMPO_ESGOTADO', itens: [] }
  const result = data.result && typeof data.result === 'object' ? data.result : {}
  const itens = (Array.isArray(result.itens) ? result.itens : [])
    .filter((item) => typeof item?.url === 'string' && /^https:\/\//.test(item.url) && typeof item?.titulo === 'string' && item.titulo.trim().length >= 2)
    .slice(0, 120)
    .map((item) => ({
      url: item.url.slice(0, 2000),
      titulo: item.titulo.trim().slice(0, 500),
      preco: Number(item.preco) > 0 ? Number(item.preco) : null,
      precoAnterior: Number(item.precoAnterior) > 0 ? Number(item.precoAnterior) : null,
      imagemUrl: typeof item.imagemUrl === 'string' && /^https:\/\//.test(item.imagemUrl) ? item.imagemUrl.slice(0, 2000) : null,
    }))
  return { ok: result.ok !== false, bloqueio: result.bloqueio || null, erro: result.erro || null, itens }
}

export function browserSearchWarning(result, storeName) {
  if (!result) return null
  if (result.bloqueio === 'LOGIN') return `${storeName} pediu login. Entre na sua conta da loja neste Chrome e pesquise de novo.`
  if (result.bloqueio === 'CAPTCHA') return `${storeName} pediu uma verificação. Abra a loja neste Chrome, resolva a verificação e pesquise de novo.`
  if (result.erro === 'TEMPO_ESGOTADO') return `A busca no navegador demorou demais em ${storeName}. Tente de novo.`
  if (result.erro) return `A extensão não conseguiu pesquisar em ${storeName} (${result.erro}).`
  return null
}
