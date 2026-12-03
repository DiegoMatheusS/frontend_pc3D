import test from 'node:test'
import assert from 'node:assert/strict'
import { browserSearchWarning, detectOfferExtension, searchOffersInBrowser } from '../src/admin/utils/browserOfferSearch.js'

function fakeWindow(onPost) {
  const listeners = new Set()
  const target = {
    location: { origin: 'https://criabyte.com.br' },
    addEventListener: (_type, fn) => listeners.add(fn),
    removeEventListener: (_type, fn) => listeners.delete(fn),
    postMessage(data) { queueMicrotask(() => onPost?.(data, reply)) },
  }
  const reply = (data, origin = 'https://criabyte.com.br', source = target) => {
    for (const fn of [...listeners]) fn({ data, origin, source })
  }
  return target
}

test('detecta a extensão que anuncia a busca de ofertas', async () => {
  const win = fakeWindow((data, reply) => {
    if (data.type === 'PING') reply({ source: 'criabyte-extension', type: 'READY', version: '0.5.0', recursos: ['BUSCA_OFERTAS'] })
  })
  assert.deepEqual(await detectOfferExtension(win, 50), { version: '0.5.0' })
})

test('sem extensão, ou versão antiga, a detecção expira', async () => {
  assert.equal(await detectOfferExtension(fakeWindow(), 20), null)
  const old = fakeWindow((data, reply) => reply({ source: 'criabyte-extension', type: 'READY', version: '0.4.2' }))
  assert.equal(await detectOfferExtension(old, 20), null)
})

test('ignora mensagens de outra origem e limpa os itens recebidos', async () => {
  const win = fakeWindow((data, reply) => {
    if (data.type !== 'SEARCH_OFFERS') return
    reply({ source: 'criabyte-extension', type: 'SEARCH_OFFERS_RESULT', requestId: data.requestId, result: { ok: true, itens: [{ url: 'https://evil' , titulo: 'x'.repeat(5) }] } }, 'https://evil.com')
    reply({ source: 'criabyte-extension', type: 'SEARCH_OFFERS_RESULT', requestId: data.requestId, result: { ok: true, itens: [
      { url: 'https://www.amazon.com.br/dp/B0C7W8GZMJ', titulo: ' RTX 4060 MSI ', preco: 3799.05, precoAnterior: 0, imagemUrl: 'http://inseguro' },
      { url: 'javascript:alert(1)', titulo: 'RTX 4060' },
    ] } })
  })
  const result = await searchOffersInBrowser({ loja: 'AMAZON', consulta: 'RTX 4060', limite: 12 }, win, 200)
  assert.equal(result.ok, true)
  assert.deepEqual(result.itens, [{ url: 'https://www.amazon.com.br/dp/B0C7W8GZMJ', titulo: 'RTX 4060 MSI', preco: 3799.05, precoAnterior: null, imagemUrl: null }])
})

test('explica login, verificação e tempo esgotado', async () => {
  assert.match(browserSearchWarning({ bloqueio: 'LOGIN' }, 'Mercado Livre'), /login/)
  assert.match(browserSearchWarning({ bloqueio: 'CAPTCHA' }, 'Magalu'), /verificação/)
  const timeout = await searchOffersInBrowser({ loja: 'MAGALU', consulta: 'RTX' }, fakeWindow(), 20)
  assert.equal(timeout.erro, 'TEMPO_ESGOTADO')
  assert.match(browserSearchWarning(timeout, 'Magalu'), /demorou/)
  assert.equal(browserSearchWarning({ ok: true, itens: [] }, 'Amazon'), null)
})
