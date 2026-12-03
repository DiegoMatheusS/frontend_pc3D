import test from 'node:test'
import assert from 'node:assert/strict'
import { integrationPendencies, offerSourceWarnings } from '../src/admin/utils/offerSearchDiagnostics.js'

test('explica quais etapas falharam quando nada foi confirmado', () => {
  const warnings = offerSourceWarnings({
    confirmados: 0,
    fontes: [
      { origem: 'API_MERCADO_LIVRE', status: 'NAO_CONFIGURADA' },
      { origem: 'LISTAGEM_LOJA', status: 'BLOQUEADO' },
      { origem: 'INDICE_WEB', status: 'ENCONTRADO' },
      { origem: 'DETALHE', status: 'FALHA_TEMPORARIA' },
      { origem: 'DETALHE', status: 'FALHA_TEMPORARIA' },
    ],
  })
  assert.deepEqual(warnings, [
    'API do Mercado Livre: não está configurada no ProjetoIA.',
    'Busca na loja: bloqueou o servidor (IP ou captcha).',
    'Leitura do anúncio: falhou temporariamente.',
  ])
})

test('não polui a tela quando há ofertas confirmadas ou diagnóstico ausente', () => {
  assert.deepEqual(offerSourceWarnings({ confirmados: 3, fontes: [{ origem: 'LISTAGEM_LOJA', status: 'BLOQUEADO' }] }), [])
  assert.deepEqual(offerSourceWarnings(undefined), [])
})

test('lista pendências do ambiente ou o erro de status', () => {
  assert.deepEqual(integrationPendencies({ projetoIa: { pendencias: ['BRAVE_SEARCH_API_KEY ausente', ''] } }), ['BRAVE_SEARCH_API_KEY ausente'])
  assert.deepEqual(integrationPendencies({ projetoIa: { erro: 'O ProjetoIA não respondeu ao status.' } }), ['O ProjetoIA não respondeu ao status.'])
  assert.deepEqual(integrationPendencies({ projetoIaConfigurado: true }), [])
})
