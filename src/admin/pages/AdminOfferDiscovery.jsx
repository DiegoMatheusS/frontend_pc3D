import { OFFER_STORES, offerStore, affiliateUrl, withMagazineVoceAffiliate } from '../utils/offerSearchIntent.js'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AdminPageHeader } from '../components/AdminCommon'
import { useAdminToast } from '../components/AdminToast'
import { adminService } from '../services/adminService'
import { offerDiscoveryService } from '../services/offerDiscoveryService'
import { integrationPendencies, offerSourceWarnings } from '../utils/offerSearchDiagnostics.js'
import { browserSearchWarning, detectOfferExtension, searchOffersInBrowser } from '../utils/browserOfferSearch.js'
import { storeAiImportPreview } from '../utils/aiImportTransfer'
import { getAiOffer, getAiPayload, mergeAiImportPreview } from '../utils/aiImportContract'
import { resolveOfferRegistration } from '../utils/offerRegistration'
import { useDiscoverySession } from '../hooks/useDiscoverySession'
import { hardwareSchemaFor, productSchemaFor } from '../components/AdminTechnicalFields'
import { completeOfferDescription } from '../utils/offerDescription'
import TechnicalResearchEvidence from '../components/TechnicalResearchEvidence'
import './AdminOfferDiscovery.css'

const CATEGORY_RULES = [
  ['PC_MONTADO', /\b(pc\s*gamer|pc\s*montado|computador\s*gamer|computador\s*completo|desktop|kit\s*upgrade)\b/i],
  ['NOTEBOOK', /\b(notebook|laptop)\b/i],
  ['PLACA_VIDEO', /\b(placa\s*(de\s*)?v[ií]deo|gpu|rtx\s*\d|gtx\s*\d|radeon|rx\s*\d)\b/i],
  ['PROCESSADOR', /\b(processador|cpu|ryzen\s*\d|core\s*i[3579]|intel\s*i[3579])\b/i],
  ['PLACA_MAE', /\b(placa\s*m[aã]e|motherboard|b[45678]\d{2}|x[45678]\d{2}|a[3456]\d{2}|h[4567]\d{2})\b/i],
  ['MEMORIA_RAM', /\b(mem[oó]ria\s*ram|ram\s*ddr|ddr[345])\b/i],
  ['ARMAZENAMENTO', /\b(ssd|nvme|m\.2|hd\b|hdd)\b/i],
  ['FONTE', /\b(fonte\s*(atx|gamer|pc)?|psu|\d{3,4}\s*w)\b/i],
  ['GABINETE', /\b(gabinete|case\s*(gamer|atx|pc))\b/i],
  ['COOLER', /\b(water\s*cooler|air\s*cooler|cooler\s*(cpu|processador))\b/i],
  ['VENTOINHA', /\b(ventoinha|fan\s*(120|140|pc|argb|rgb))\b/i],
]

const HARDWARE_CATEGORIES = new Set([
  'PROCESSADOR', 'PLACA_MAE', 'MEMORIA_RAM', 'PLACA_VIDEO', 'ARMAZENAMENTO',
  'FONTE', 'GABINETE', 'COOLER', 'VENTOINHA',
])

const CATEGORY_LABELS = {
  PC_MONTADO: 'Computador / PC montado', NOTEBOOK: 'Notebook', PROCESSADOR: 'Processador',
  PLACA_MAE: 'Placa-mãe', MEMORIA_RAM: 'Memória RAM', PLACA_VIDEO: 'Placa de vídeo',
  ARMAZENAMENTO: 'Armazenamento', FONTE: 'Fonte', GABINETE: 'Gabinete',
  COOLER: 'Cooler', VENTOINHA: 'Ventoinha', PRODUTO: 'Produto',
  MONITOR: 'Monitor', MOUSE: 'Mouse', TECLADO: 'Teclado', HEADSET: 'Headset', CELULAR: 'Celular',
}

const COMPONENT_ONLY_START = /^\s*(?:kit\s+(?:de\s+)?upgrade|processador|cpu|placa\s*m[aã]e|motherboard|placa\s*(?:de\s*)?v[ií]deo|gpu|mem[oó]ria(?:\s+ram)?|ram|ssd|nvme|hdd|fonte|gabinete|cooler|ventoinha)\b/i
const PC_EQUIPMENT = /\b(?:pc|computador|desktop)\b/i
const STRONG_PC_TITLE = /\b(?:pc|computador|desktop)\s+(?:gamer|montado|completo|de\s+mesa|amd|intel|ryzen|core|celeron|pentium)\b/i
const PC_CONFIG_SIGNALS = [
  /\b(?:ryzen\s*[3579]?\s*\d{3,5}[a-z]{0,2}|(?:intel\s+)?core\s+i[3579][ -]?\d{3,5}[a-z]{0,2}|i[3579][ -]?\d{3,5}[a-z]{0,2})\b/i,
  /\b(?:4|8|12|16|24|32|48|64|96|128)\s*gb\b.{0,18}\b(?:ram|ddr[345])\b|\b(?:ram|ddr[345])\b.{0,18}\b(?:4|8|12|16|24|32|48|64|96|128)\s*gb\b/i,
  /\b(?:ssd|nvme|hdd|hd)\b.{0,18}\b\d+(?:[.,]\d+)?\s*(?:gb|tb)\b|\b\d+(?:[.,]\d+)?\s*(?:gb|tb)\b.{0,18}\b(?:ssd|nvme|hdd|hd)\b/i,
  /\b(?:rtx|gtx)\s*\d{3,4}(?:\s*ti|\s*super)?\b|\bradeon\s*(?:rx)?\s*\d{3,4}\b/i,
]

function clean(value) {
  return String(value ?? '').trim()
}

function money(value) {
  const number = Number(value)
  if (!Number.isFinite(number) || number <= 0) return 'Preço não informado'
  return number.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

function looksLikeCompletePc(value) {
  const title = clean(value).slice(0, 420)
  if (!title) return false
  if (/\b(?:mini[- ]?pc|mini\s+computador|notebook|laptop|ultrabook)\b/i.test(title)) return false
  if (COMPONENT_ONLY_START.test(title)) return false
  if (/\b(?:kit\s+(?:de\s+)?upgrade|combo\s+upgrade)\b/i.test(title)) return false
  if (STRONG_PC_TITLE.test(title)) return true
  if (!PC_EQUIPMENT.test(title)) return false
  return PC_CONFIG_SIGNALS.filter((pattern) => pattern.test(title)).length >= 2
}

function inferCategory(item) {
  const detected = clean(item?.categoriaDetectada).toUpperCase()
  if (detected && detected !== 'PRODUTO' && Object.hasOwn(CATEGORY_LABELS, detected)) return detected
  const title = clean(item?.nome)
  if (looksLikeCompletePc(title)) return 'PC_MONTADO'
  return CATEGORY_RULES.find(([, pattern]) => pattern.test(title))?.[0] || 'PRODUTO'
}

function expectedDestination(category) {
  if (category === 'PC_MONTADO') return 'PC_MONTADO'
  if (category === 'NOTEBOOK') return 'NOTEBOOK'
  if (HARDWARE_CATEGORIES.has(category)) return 'HARDWARE'
  return 'PRODUTO'
}

const QUICK_IMPORT_TIMEOUT_MS = 60000
const QUICK_RESEARCH_TIMEOUT_MS = 30000

function destinationRoute(destination) {
  if (destination === 'PC_MONTADO') return '/admin/montados/novo'
  if (destination === 'NOTEBOOK') return '/admin/notebooks/novo'
  // Produtos consulta a identidade da peça e reutiliza o Hardware existente.
  // Só abre Novo Hardware após confirmar que a peça não está no catálogo.
  if (destination === 'HARDWARE') return '/admin/produtos/novo'
  return '/admin/produtos/novo'
}

function fallbackPreview(item, category) {
  const destination = expectedDestination(category)
  return {
    status: 'PREVIA_DESCOBERTA',
    destinoSugerido: destination,
    categoriaDetectada: category,
    urlOrigem: clean(item?.urlOriginal || item?.urlAfiliada),
    normalizacao: {
      camposNormalizados: {
        ...item?.dadosTecnicos,
        nome: clean(item?.nome),
        ...(HARDWARE_CATEGORIES.has(category) ? { categoria: category } : {}),
        marca: clean(item?.marca),
        modelo: clean(item?.modelo),
        mpn: clean(item?.mpn),
        gtin: clean(item?.gtin),
        imagemUrl: clean(item?.imagemUrl),
        descricao: clean(item?.dadosTecnicos?.descricao || (category === 'PC_MONTADO' ? item?.descricao : '')),
      },
      alertas: ['Dados vieram da busca de ofertas. Revise a ficha antes de salvar.'],
    },
    ofertaColetada: {
      preco: item?.precoConfirmado === false ? undefined : Number(item?.preco ?? item?.precoMin) || undefined,
      precoAnterior: Number(item?.precoAnterior) || undefined,
      urlOriginal: clean(item?.urlOriginal || item?.urlAfiliada),
      urlAfiliada: clean(item?.urlAfiliada),
      parceiroNome: item.parceiroNome || OFFER_STORES[offerStore(item)],
      codigoMarketplace: clean(item?.itemId),
      vendedorNome: clean(item?.loja),
      vendedorIdentificador: clean(item?.shopId),
      disponivel: item?.disponivel ?? undefined,
    },
  }
}

function componentSuggestions(analysis) {
  if (!analysis || typeof analysis !== 'object') return []
  const candidates = [
    analysis.componentesDetectados,
    analysis.componentes,
    analysis.componentesSugeridos,
    analysis.vinculosSugeridos,
    analysis.hardwaresVinculados,
    analysis.itens,
  ].find(Array.isArray) || []
  return candidates.map((item) => ({
    id: Number(item?.hardwareId ?? item?.hardware?.id ?? item?.id) || null,
    nome: clean(item?.hardwareNome ?? item?.nome ?? item?.hardware?.nome ?? item?.modelo ?? item?.hardware?.modelo),
    categoria: clean(item?.categoria ?? item?.hardware?.categoria),
    confianca: item?.confianca ?? item?.score ?? null,
  })).filter((item) => item.id || item.nome)
}

function previewFields(preview) {
  const source = getAiPayload(preview)
  return {
    nome: clean(source.nome),
    descricao: clean(source.descricao),
    imagemUrl: clean(source.imagemUrl),
  }
}

function availabilityOf(preview, item) {
  return [
    preview?.resultadoProdutoIa?.ofertaColetada?.disponivel,
    preview?.ofertaColetada?.disponivel,
    item?.disponivel,
  ].find(value => typeof value === 'boolean') ?? null
}

export default function AdminOfferDiscovery({ embedded = false }) {
  const navigate = useNavigate()
  const toast = useAdminToast()
  const { state, setters } = useDiscoverySession('offers')
  const {
    store, storeSearchUrl, query, onlyPromotions, limit, results, loading, error, searchWarnings,
    analyzingId, analyses, checkingId, catalogReviews,
  } = state
  const {
    setStore, setStoreSearchUrl, setQuery, setOnlyPromotions, setLimit, setResults, setLoading, setError,
    setSearchWarnings, setAnalyzingId, setAnalyses, setCheckingId, setCatalogReviews,
  } = setters
  const [status, setStatus] = useState(null)

  useEffect(() => {
    let active = true
    offerDiscoveryService.status(store)
      .then((value) => { if (active) setStatus(value) })
      .catch(() => { if (active) setStatus(null) })
    return () => { active = false }
  }, [store])

  const normalizedResults = useMemo(() => results.map((item, index) => ({
    ...item,
    _key: `${offerStore(item)}-${item?.shopId || 'shop'}-${item?.itemId || item?.urlOriginal || index}`,
    _category: inferCategory(item),
  })), [results])

  async function search(event) {
    event?.preventDefault()
    const term = clean(query)
    if (term.length < 2) {
      setError('Digite pelo menos 2 caracteres para pesquisar.')
      return
    }
    setLoading(true)
    setError('')
    try {
      const extra = []
      let candidatosNavegador
      if (store !== 'SHOPEE') {
        // As lojas bloqueiam o servidor; com a extensão, a busca roda neste Chrome.
        const extension = await detectOfferExtension()
        if (extension) {
          const browser = await searchOffersInBrowser({ loja: store, consulta: term, limite: Math.min(Number(limit) || 24, 60) })
          const warning = browserSearchWarning(browser, OFFER_STORES[store])
          if (warning) extra.push(warning)
          if (browser.ok && !browser.erro) candidatosNavegador = browser.itens
        } else {
          extra.push('Instale ou atualize a extensão Criabyte (0.5.0+) para pesquisar pelo seu navegador: as lojas bloqueiam a busca feita pelo servidor.')
        }
      }
      const payload = await offerDiscoveryService.search({
        loja: store,
        consulta: term,
        limite: Number(limit) || 24,
        somentePromocoes: onlyPromotions,
        candidatosNavegador,
      })
      const items = Array.isArray(payload?.itens) ? payload.itens.map(withMagazineVoceAffiliate) : []
      setStoreSearchUrl(affiliateUrl(payload.urlBusca))
      setResults(items)
      setSearchWarnings([...extra, ...(Array.isArray(payload?.avisos) ? payload.avisos : []), ...offerSourceWarnings(payload?.diagnostico)])
      setAnalyses({})
      setCatalogReviews({})
      if (!items.length && !payload.avisos?.length) toast.show('Nenhum anúncio compatível com essa pesquisa.', 'alerta')
    } catch (cause) {
      setError(cause?.message || 'Não foi possível consultar a loja.')
    } finally {
      setLoading(false)
    }
  }

  // No "Cadastrar" o admin espera a coleta; limita o tempo para não travar a tela
  // quando a loja bloqueia a coleta ou a IA está indisponível.
  async function analyze(item, { quick = false } = {}) {
    const key = item._key
    const category = item._category
    const initialDestination = expectedDestination(category)
    const url = clean(item.urlOriginal || item.urlAfiliada)
    setAnalyzingId(key)
    setError('')
    try {
      let preview
      let collectionWarning = ''
      try {
        // Envia a categoria inferida quando ela é conhecida. Isso ativa o
        // enriquecimento técnico das peças e preserva PC/Notebook como destino.
        preview = url
          ? await adminService.ai.importLink(url, category !== 'PRODUTO' ? category : undefined, quick ? { timeoutMs: QUICK_IMPORT_TIMEOUT_MS } : {})
          : fallbackPreview(item, category)
        if (preview?.iaDisponivel === false) collectionWarning = 'A loja não confirmou todos os dados do anúncio. Revise o preço e as especificações antes de publicar.'
      } catch (cause) {
        collectionWarning = cause?.message || 'Não foi possível coletar os detalhes do anúncio.'
        preview = fallbackPreview(item, category)
      }

      const detectedCategory = clean(
        preview?.categoriaDetectada
        || preview?.normalizacao?.camposNormalizados?.categoria
        || category,
      ).toUpperCase()
      const previewDestination = clean(preview?.destinoSugerido).toUpperCase()
      let resolvedDestination = category === 'PC_MONTADO' ? 'PC_MONTADO' : previewDestination || expectedDestination(detectedCategory || category) || initialDestination
      const extracted = previewFields(preview)
      const listingTitle = extracted.nome || clean(item.nome)
      const listingDescription = clean(preview?.descricaoAnuncio || preview?.resultadoProdutoIa?.descricaoAnuncio || item.descricao)

      let buildAnalysis = preview?.analiseComputador || preview?.resultadoProdutoIa?.analiseComputador || null
      let buildWarning = ''
      if (resolvedDestination === 'PC_MONTADO' || detectedCategory === 'PC_MONTADO' || category === 'PC_MONTADO') {
        try {
          if (!buildAnalysis?.pesquisaTecnicaExecutada || !buildAnalysis?.componentesDetectados?.length) {
            buildAnalysis = await adminService.builds.analyzeListing({
              titulo: listingTitle,
              descricao: listingDescription || extracted.descricao,
              pesquisarEspecificacoes: true,
            })
          }
          if (buildAnalysis?.tipoSugerido === 'PC_MONTADO') resolvedDestination = 'PC_MONTADO'
        } catch (cause) {
          buildWarning = cause?.message || 'Não foi possível sugerir vínculos de componentes.'
        }
      }

      const fallback = fallbackPreview(item, category)
      const availability = availabilityOf(preview, item)
      let mergedPreview = {
        ...mergeAiImportPreview(fallback, preview),
        categoriaDetectada: detectedCategory || category,
        destinoSugerido: resolvedDestination,
        ...(buildAnalysis ? { analiseComputador: buildAnalysis } : {}),
      }
      const registrationCategory = resolvedDestination === 'PC_MONTADO' ? 'PC_MONTADO' : detectedCategory || category
      const completed = await completeOfferDescription(mergedPreview, {
        category: registrationCategory,
        schemaFor: (value) => hardwareSchemaFor(value) || productSchemaFor(value), buildAnalysis,
        listingVerified: Boolean(item.dadosTecnicos) || (preview?.iaDisponivel === true && !preview?.resultadoProdutoIa?.erro),
        researchSpecifications: HARDWARE_CATEGORIES.has(registrationCategory)
          ? (body) => adminService.hardwares.researchSpecifications(body, quick ? { timeoutMs: QUICK_RESEARCH_TIMEOUT_MS } : {})
          : null,
      })
      mergedPreview = completed.preview
      collectionWarning = [collectionWarning, completed.descriptionWarning].filter(Boolean).join(' ')
      const result = { preview: mergedPreview, availability, listingDescription, buildAnalysis, buildWarning, collectionWarning, descriptionNotice: completed.descriptionNotice }
      setAnalyses((current) => ({ ...current, [key]: result }))
      return result
    } catch (cause) {
      setError(cause?.message || 'Não foi possível analisar esta oferta.')
      return { preview: fallbackPreview(item, category), buildAnalysis: null, buildWarning: cause?.message || '' }
    } finally {
      setAnalyzingId(null)
    }
  }

  function openRegistration(preview, destination) {
    if (!storeAiImportPreview(preview)) throw new Error('Não foi possível transferir a prévia para o formulário de cadastro.')
    navigate(destination)
  }

  function openExistingProduct(preview, product) {
    openRegistration({ ...preview, produtoExistenteId: product.id }, `/admin/ofertas/novo?origem=descobrir-ofertas&produtoId=${product.id}`)
  }

  async function register(item) {
    if (!affiliateUrl(item.urlAfiliada)) { toast.show('Cole o seu link afiliado antes de cadastrar.', 'alerta'); return }
    setCheckingId(item._key)
    setError('')
    try {
      const analysis = analyses[item._key] || await analyze(item, { quick: true })
      if (analysis?.availability === false) {
        toast.show('A loja informou que este anúncio está indisponível.', 'alerta')
        return
      }
      const basePreview = analysis?.preview || fallbackPreview(item, item._category)
      const latest = mergeAiImportPreview(basePreview, { ofertaColetada: { ...basePreview.ofertaColetada, urlAfiliada: item.urlAfiliada, parceiroNome: item.parceiroNome || OFFER_STORES[offerStore(item)] } })
      const destination = clean(latest?.destinoSugerido).toUpperCase() || expectedDestination(item._category)
      // A consulta também funciona quando a coleta/IA só conseguiu retornar o título.
      const productMatch = await resolveOfferRegistration(latest, destination, adminService)
      if (analysis?.collectionWarning) toast.show(analysis.collectionWarning, 'alerta')
      if (productMatch.product) {
        openExistingProduct(latest, productMatch.product)
        return
      }
      if (productMatch.ambiguous.length) {
        setCatalogReviews(current => ({ ...current, [item._key]: { preview: latest, products: productMatch.ambiguous, destination } }))
        return
      }
      if (productMatch.hardware) {
        openRegistration({ ...latest, hardwareExistenteId: productMatch.hardware.id }, '/admin/produtos/novo')
        return
      }
      openRegistration(latest, destinationRoute(destination))
    } catch (cause) {
      setError(cause?.message || 'Não foi possível verificar o catálogo. Tente novamente antes de cadastrar.')
    } finally {
      setCheckingId(null)
    }
  }

  return <>
    {!embedded && <AdminPageHeader
      title="Descobrir Ofertas"
      description="Encontre anúncios na Shopee, no Mercado Livre, no Magalu e na Amazon e prepare o cadastro."
    />}

    <section className="admin-discovery-search admin-card">
      <form onSubmit={search}>
        <label className="admin-field"><span>Loja</span><select aria-label="Loja da busca" className="admin-select" value={store} disabled={loading || analyzingId !== null || checkingId !== null} onChange={event=>{setStore(event.target.value);setStoreSearchUrl('');setResults([]);setAnalyses({});setCatalogReviews({});setSearchWarnings([]);setError('')}}>{Object.entries(OFFER_STORES).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
        <label className="admin-field admin-discovery-query"><span>Pesquisar em {OFFER_STORES[store]}</span><input className="admin-input" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Ex.: pc gamer, computador, kit upgrade, RTX 4060, Ryzen 5600G..." /></label>
        <label className="admin-field"><span>Resultados</span><select className="admin-select" value={limit} onChange={(event) => setLimit(Number(event.target.value))}><option value={12}>12</option><option value={24}>24</option><option value={40}>40</option><option value={60}>60</option></select></label>
        <label className="admin-discovery-check"><input type="checkbox" checked={onlyPromotions} onChange={(event) => setOnlyPromotions(event.target.checked)} /> Somente promoções</label>
        <button className="btn btn-primario" type="submit" disabled={loading}>{loading ? 'Pesquisando...' : 'Pesquisar'}</button>
      </form>
      <div className="admin-discovery-status">
        <strong>{OFFER_STORES[store]}</strong>
        {storeSearchUrl && <a href={storeSearchUrl} target="_blank" rel="noopener noreferrer">Abrir busca na loja</a>}
        <span>{status?.projetoIaConfigurado ? 'Integração pronta para consulta.' : 'A busca precisa do ProjetoIA configurado no backend.'}</span>
      </div>
      {store !== 'SHOPEE' && integrationPendencies(status).length > 0 && <ul className="admin-inline-warning admin-discovery-pendencies" aria-label="Pendências do ProjetoIA">
        {integrationPendencies(status).map((item) => <li key={item}>{item}</li>)}
      </ul>}
    </section>

    {error && <div className="admin-form-error admin-discovery-error">{error}</div>}
    {searchWarnings.map((warning, index) => <p className="admin-inline-warning" key={index}>{warning}</p>)}

    <section className="admin-discovery-summary">
      <strong>{normalizedResults.length} resultado(s)</strong>
      <span>A busca considera o produto principal e os detalhes pesquisados, como modelo e capacidade.</span>
    </section>

    <section className="admin-discovery-grid">
      {normalizedResults.map((item) => {
        const analysis = analyses[item._key]
        const review = catalogReviews[item._key]
        const suggestions = componentSuggestions(analysis?.buildAnalysis)
        const listingDescription = analysis?.listingDescription || ''
        const destination = clean(analysis?.preview?.destinoSugerido).toUpperCase() || expectedDestination(item._category)
        const analyzedCategory = clean(analysis?.preview?.categoriaDetectada).toUpperCase() || item._category
        const availability = analysis?.availability ?? item.disponivel
        const checkedPrice = Number(getAiOffer(analysis?.preview)?.preco)
        const searchPrice = item.precoConfirmado === false ? null : item.preco ?? item.precoMin
        const currentPrice = checkedPrice > 0 ? checkedPrice : searchPrice
        return <article className="admin-discovery-card" key={item._key}>
          <div className="admin-discovery-image">
            {item.imagemUrl ? <img src={item.imagemUrl} alt="" loading="lazy" onError={(event) => { event.currentTarget.style.display = 'none' }} /> : <span>Sem imagem</span>}
          </div>
          <div className="admin-discovery-body">
            <div className="admin-discovery-tags"><span>{OFFER_STORES[offerStore(item)]}</span><span>{CATEGORY_LABELS[analyzedCategory] || 'Produto'}</span>{item.emPromocao && <span>Promoção</span>}</div>
            <h2>{item.nome || 'Produto sem nome'}</h2>
            <p className="admin-discovery-store">{item.loja || 'Loja não informada'}{item.vendas != null ? ` · ${item.vendas} venda(s)` : ''}{item.avaliacao != null ? ` · ★ ${item.avaliacao}` : ''}</p>
            <strong className="admin-discovery-price">{Number(currentPrice) > 0 ? money(currentPrice) : 'Preço a confirmar na loja'}</strong>
            <small className={availability === false ? 'admin-inline-warning' : 'admin-muted'}>{availability === true ? 'Em estoque' : availability === false ? 'Indisponível na loja' : 'Estoque a confirmar'}</small>
            {offerStore(item) !== 'SHOPEE' && <label className="admin-field"><span>Seu link afiliado</span><input className="admin-input" type="url" aria-label={`Link afiliado de ${item.nome}`} value={item.urlAfiliada || ''} placeholder="Cole o link gerado na sua conta" onChange={event=>setResults(current=>current.map((row,index)=> index===normalizedResults.indexOf(item) ? {...row,urlAfiliada:event.target.value} : row))} /></label>}
            <div className="admin-discovery-actions">
              {(item.urlAfiliada || item.urlOriginal) && <a className="btn btn-secundario btn-pequeno" href={affiliateUrl(item.urlAfiliada) || item.urlOriginal} target="_blank" rel="noopener noreferrer">Ver anúncio</a>}
              <button className="btn btn-secundario btn-pequeno" type="button" disabled={analyzingId !== null} onClick={() => analyze(item)}>{analyzingId === item._key ? 'Analisando...' : analysis ? 'Analisar novamente' : 'Analisar'}</button>
              <button className="btn btn-primario btn-pequeno" type="button" disabled={availability === false || analyzingId !== null || checkingId !== null} onClick={() => register(item)}>{checkingId === item._key ? (analyzingId === item._key ? 'Coletando dados...' : 'Verificando catálogo...') : 'Cadastrar'}</button>
            </div>

            {review && <div className="admin-discovery-analysis">
              <strong>Produtos encontrados no catálogo</strong>
              <small>Confirme o modelo e a variante para adicionar a oferta ao Produto existente.</small>
              {review.products.map(product => <div key={product.id}>
                <span>{product.nome} (#{product.id})</span>
                <button className="btn btn-secundario btn-pequeno" type="button" onClick={() => openExistingProduct(review.preview, product)}>Usar este Produto</button>
              </div>)}
              <button className="btn btn-secundario btn-pequeno" type="button" onClick={() => openRegistration(review.preview, destinationRoute(review.destination))}>Nenhum corresponde: revisar novo cadastro</button>
            </div>}

            {analysis && <div className="admin-discovery-analysis">
              {analysis.collectionWarning && <small className="admin-inline-warning">{analysis.collectionWarning}</small>}
              {listingDescription && listingDescription !== previewFields(analysis.preview).descricao && <details className="admin-discovery-description">
                <summary>Descrição do anúncio ({listingDescription.length.toLocaleString('pt-BR')} caracteres)</summary>
                <div>{listingDescription}</div>
              </details>}
              {analysis.descriptionNotice && <small>{analysis.descriptionNotice}</small>}
              {previewFields(analysis.preview).descricao && <details>
                <summary>Descrição para cadastro</summary>
                <p className="admin-discovery-description">{previewFields(analysis.preview).descricao}</p>
              </details>}
              {analysis.preview?.descricaoPesquisa && destination !== 'PC_MONTADO' && <TechnicalResearchEvidence preview={analysis.preview} />}
              <div><span>Destino sugerido</span><strong>{CATEGORY_LABELS[analyzedCategory] || destination}</strong></div>
              {destination === 'PC_MONTADO' && <>
                <div><span>Catálogo consultado</span><strong>{analysis.buildAnalysis?.catalogoConsultado ?? '—'}</strong></div>
                {suggestions.length > 0
                  ? <div className="admin-discovery-components"><span>Peças encontradas no CriaByte</span>{suggestions.map((part, index) => <small key={`${part.id || part.nome}-${index}`}>{part.categoria ? `${part.categoria}: ` : ''}{part.nome || `Hardware #${part.id}`}{part.id ? ` (#${part.id})` : ''}</small>)}</div>
                  : <small>Se alguma peça não puder ser confirmada, ela continuará apenas na descrição do PC/kit.</small>}
                {analysis.buildWarning && <small className="admin-inline-warning">{analysis.buildWarning}</small>}
              </>}
              {destination !== 'PC_MONTADO' && <small>A prévia será enviada para o cadastro correspondente para revisão antes de salvar.</small>}
            </div>}
          </div>
        </article>
      })}
      {!loading && !normalizedResults.length && <div className="admin-discovery-empty">
        <strong>{storeSearchUrl ? 'Nenhum anúncio disponível nesta busca.' : 'Pesquise pelo nome ou modelo do produto.'}</strong>
        <span>Ex.: RTX 4060 Ti 16 GB, Ryzen 5 5600G ou SSD NVMe 1 TB.</span>
        {(storeSearchUrl || error) && <Link to="/admin/produtos/novo">Importar anúncio pelo link</Link>}
      </div>}
    </section>
  </>
}
