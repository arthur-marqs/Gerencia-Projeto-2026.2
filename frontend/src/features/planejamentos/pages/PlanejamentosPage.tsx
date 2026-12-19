import AprovacaoLegadaDialog from '../components/AprovacaoLegadaDialog'
import ReplanejamentoDialog from '../components/ReplanejamentoDialog'
import FormDialog from '../../../components/ui/FormDialog'
import { notificar } from '../../../lib/notificacoes'
import HelpTip from '../../../components/ui/HelpTip'
import { API_BASE_URL } from '../../../lib/apiConfig'
import { useEffect, useRef, useState } from 'react'
import { apiFetch } from '../../../lib/apiFetch'
import { ComparacaoSequencias } from '../components/ComparacaoSequencias'
import type { AprovacaoPlanejamento, ComparacaoPlanejamento, OrigemAprovacao, Planejamento, SugestaoPlanejamento } from '../types'

type OrdemProducao = {
  id_ordem: string
  codigo: string
  status: string
  produto_id: string
  prazo: string | null
  prioridade: string | null
  duracao_estimada_minutos: number | null
}

type Maquina = {
  id_maquina: string
  codigo: string
  nome: string
  ativo: boolean
}
type Produto = { id_produto: string; codigo: string; nome: string; family_id: string | null; maquinas_ids: string[]; ativo: boolean }
type Familia = { id: string; name: string }
type Vinculos = Record<string, string[]>
const normalizar = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const campo = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500'
const botao = 'rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50'
const primario = 'rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50'

type PedidoSugestao =
  | { acao: 'gerar'; plano?: Planejamento }
  | { acao: 'consultar' | 'comparar'; planejamentoId: string }

const ERROS_SUGESTAO = {
  gerar: 'Não foi possível gerar a sequência sugerida.',
  consultar: 'Não foi possível consultar a sequência sugerida.',
  comparar: 'Não foi possível comparar as sequências.',
}

const API_URL = API_BASE_URL

function PlanejamentosPage({ abrirExecucao, abrirNovoInicial = false }: { abrirExecucao: () => void; abrirNovoInicial?: boolean }) {
  const [legadoAberto, setLegadoAberto] = useState(false)
  const [replanejamento, setReplanejamento] = useState<{ plano?: Planejamento } | null>(null)
  const [formAberto, setFormAberto] = useState(abrirNovoInicial)
  const [escolha, setEscolha] = useState<OrigemAprovacao | null>(null)
  const [aprovando, setAprovando] = useState(false)
  const [consultandoAprovacao, setConsultandoAprovacao] = useState(false)
  const [aprovacao, setAprovacao] = useState<AprovacaoPlanejamento | null>(null)
  const [erroAprovacao, setErroAprovacao] = useState('')
  const [situacoes, setSituacoes] = useState<Record<string, string>>({})
  const [planoExcluir, setPlanoExcluir] = useState<Planejamento | null>(null)
  const [excluindo, setExcluindo] = useState(false)
  const [busca, setBusca] = useState('')
  const [buscaPlano, setBuscaPlano] = useState('')
  const [filtroPlano, setFiltroPlano] = useState('todos')
  const [filtroOrdem, setFiltroOrdem] = useState('todas')
  const [produtos, setProdutos] = useState<Produto[]>([])
  const [familias, setFamilias] = useState<Familia[]>([])
  const [vinculos, setVinculos] = useState<Vinculos | null>(null)
  const [catalogosOk, setCatalogosOk] = useState(false)
  const [contexto, setContexto] = useState('')
  const [planoResultado, setPlanoResultado] = useState<string | null>(null)
  const [nome, setNome] = useState('')
  const [ordens, setOrdens] = useState<OrdemProducao[]>([])
  const [maquinas, setMaquinas] = useState<Maquina[]>([])
  const [catalogoIndisponivel, setCatalogoIndisponivel] = useState(false)
  const [maquinasOk, setMaquinasOk] = useState(false)
  const [vinculosConsultados, setVinculosConsultados] = useState(false)
  const [selecionadas, setSelecionadas] = useState<OrdemProducao[]>([])
  const [maquinasManuais, setMaquinasManuais] = useState<Record<string, string>>({})
  const [planejamentos, setPlanejamentos] = useState<Planejamento[]>([])
  const [planejamentoEmEdicao, setPlanejamentoEmEdicao] = useState<string | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [salvando, setSalvando] = useState(false)
  const [pedidoSugestao, setPedidoSugestao] = useState<PedidoSugestao | null>(null)
  const [sugestao, setSugestao] = useState<SugestaoPlanejamento | null>(null)
  const [comparacao, setComparacao] = useState<ComparacaoPlanejamento | null>(null)
  const [erroSugestao, setErroSugestao] = useState('')
  const [erro, setErro] = useState('')
  const enviando = useRef(false)
  const ocupado = salvando || excluindo || aprovando || consultandoAprovacao || pedidoSugestao !== null
  const resultadoAberto = !!(sugestao || comparacao || aprovacao || erroSugestao)

  useEffect(() => {
    let ativo = true

    async function carregarDados() {
      try {
        const [respostaOrdens, respostaPlanejamentos] = await Promise.all([
          apiFetch(`${API_URL}/ordens-producao`, { credentials: 'include' }),
          apiFetch(`${API_URL}/planejamentos`, { credentials: 'include' }),
        ])

        if (!respostaOrdens.ok || !respostaPlanejamentos.ok) {
          throw new Error('Não foi possível carregar os dados.')
        }

        const dadosOrdens: OrdemProducao[] = await respostaOrdens.json()
        const dadosPlanejamentos: Planejamento[] = await respostaPlanejamentos.json()

        if (ativo) {
          setOrdens(dadosOrdens)
          setPlanejamentos(dadosPlanejamentos)
        }
      } catch (error) {
        if (ativo) {
          setErro(error instanceof Error ? error.message : 'Erro ao carregar os dados.')
        }
      } finally {
        if (ativo) setCarregando(false)
      }
    }

    async function carregarMaquinas() {
      try {
        const resposta = await apiFetch(`${API_URL}/maquinas`, { credentials: 'include' })
        if (!resposta.ok) {
          throw new Error(`Catálogo de máquinas retornou HTTP ${resposta.status}.`)
        }

        const dados: Maquina[] = await resposta.json()
        if (ativo) { setMaquinas(dados); setMaquinasOk(true) }
      } catch {
        if (ativo) setCatalogoIndisponivel(true)
      }
    }

    async function carregarContexto() {
      try {
        const respostas = await Promise.all(['produtos', 'families'].map(rota => apiFetch(`${API_URL}/${rota}`, { credentials: 'include' })))
        if (respostas.some(r => !r.ok)) throw new Error('Catálogos indisponíveis')
        const [p, f] = await Promise.all(respostas.map(r => r.json()))
        if (ativo) { setProdutos(p); setFamilias(f); setCatalogosOk(true) }
      } catch { /* informações complementares indisponíveis */ }
    }
    async function carregarVinculos() {
      try {
        const r = await apiFetch(`${API_URL}/ordens-producao/vinculos`, { credentials: 'include' })
        if (!r.ok) throw new Error('Vínculos indisponíveis')
        const v: Vinculos = await r.json()
        if (ativo) setVinculos(v)
      } catch { /* estado desconhecido: não permitir novas mutações */ } finally { if (ativo) setVinculosConsultados(true) }
    }
    async function carregarSituacoesIniciais() {
      try {
        const r = await apiFetch(`${API_URL}/planejamentos/situacoes`, { credentials: 'include' })
        if (r.ok) { const dados = await r.json(); if (ativo) setSituacoes(dados) }
      } catch { /* Estado não consultado. */ }
    }
    void carregarSituacoesIniciais()
    void carregarDados()
    void carregarMaquinas()
    void carregarContexto()
    void carregarVinculos()

    return () => {
      ativo = false
    }
  }, [])

  async function carregarPlanejamentos() {
    const resposta = await apiFetch(`${API_URL}/planejamentos`, {
      credentials: 'include',
    })

    if (!resposta.ok) {
      throw new Error('Não foi possível atualizar os planejamentos.')
    }

    const dados: Planejamento[] = await resposta.json()
    setPlanejamentos(dados)
    await carregarSituacoes()
  }

  async function carregarSituacoes() {
    try {
      const r = await apiFetch(`${API_URL}/planejamentos/situacoes`, { credentials: 'include' })
      if (!r.ok) throw new Error('Situações indisponíveis')
      setSituacoes(await r.json())
    } catch { setSituacoes({}); notificar('warning', 'Não foi possível atualizar a situação dos planejamentos.') }
  }

  async function excluirPlanejamento() {
    if (!planoExcluir || ocupado || enviando.current) return
    enviando.current = true
    setExcluindo(true)
    try {
      const r = await apiFetch(`${API_URL}/planejamentos/${planoExcluir.id_planejamento}`, { method: 'DELETE', credentials: 'include' })
      if (!r.ok) {
        const dados = await r.json().catch(() => null)
        throw new Error(typeof dados?.detail === 'string' ? dados.detail : 'Não foi possível excluir o planejamento.')
      }
      setPlanejamentos(p => p.filter(x => x.id_planejamento !== planoExcluir.id_planejamento))
      setPlanoExcluir(null)
      notificar('success', 'Planejamento excluído. As ordens foram liberadas.')
      try {
        const v = await apiFetch(`${API_URL}/ordens-producao/vinculos`, { credentials: 'include' })
        if (!v.ok) throw new Error('Vínculos indisponíveis')
        setVinculos(await v.json())
        await carregarPlanejamentos()
      } catch { setVinculos(null); notificar('warning', 'Atualize a página para consultar os vínculos.') }
    } catch (e) { notificar('error', e instanceof Error ? e.message : 'Não foi possível excluir.') }
    finally { enviando.current = false; setExcluindo(false) }
  }

  const rotulosSituacao: Record<string, string> = { RASCUNHO: 'Rascunho', SUGESTAO_GERADA: 'Sugestão gerada', DESATUALIZADO: 'Desatualizado', APROVADO: 'Aprovado', PROTEGIDO: 'Ordens protegidas' }
  function situacao(p: Planejamento) { return situacoes[p.id_planejamento] ?? 'DESCONHECIDO' }


  function limparSugestao() {
    setEscolha(null)
    setAprovacao(null)
    setErroAprovacao('')
    setSugestao(null)
    setComparacao(null)
    setErroSugestao('')
    setContexto('')
    setPlanoResultado(null)
  }

  function selecionarOrdem(ordem: OrdemProducao) {
    if (ocupado) return
    limparSugestao()
    setSelecionadas((atual) =>
      atual.some((item) => item.id_ordem === ordem.id_ordem)
        ? atual.filter((item) => item.id_ordem !== ordem.id_ordem)
        : [...atual, ordem],
    )
  }

  function moverOrdem(indice: number, direcao: number) {
    if (ocupado) return
    limparSugestao()
    setSelecionadas((atual) => {
      const destino = indice + direcao
      if (destino < 0 || destino >= atual.length) return atual

      const novaLista = [...atual]
      ;[novaLista[indice], novaLista[destino]] = [
        novaLista[destino],
        novaLista[indice],
      ]
      return novaLista
    })
  }

  function editarPlanejamento(planejamento: Planejamento) {
    const itensOrdenados = [...planejamento.itens].sort((a, b) => a.posicao - b.posicao)
    const ordensEdicao = itensOrdenados
      .map((item) => ordens.find((ordem) => ordem.id_ordem === item.ordem_id))
      .filter((ordem): ordem is OrdemProducao => ordem !== undefined)

    if (ordensEdicao.length !== itensOrdenados.length) {
      setErro('Não foi possível carregar todas as ordens do planejamento.')
      return
    }

    setFormAberto(true)
    setBusca('')
    setFiltroOrdem('todas')
    setPlanejamentoEmEdicao(planejamento.id_planejamento)
    setNome(planejamento.nome)
    setSelecionadas(ordensEdicao)
    setMaquinasManuais(Object.fromEntries(itensOrdenados.map(i => [i.ordem_id, i.maquina_id ?? ''])))
    limparSugestao()
    setErro('')
  }

  function cancelarEdicao() {
    setFormAberto(false)
    setBusca('')
    setFiltroOrdem('todas')
    setPlanejamentoEmEdicao(null)
    setNome('')
    setSelecionadas([])
    setMaquinasManuais({})
    limparSugestao()
    setErro('')
  }

  async function salvarPlanejamento() {
    if (!nome.trim() || selecionadas.length === 0 || ocupado || carregando || enviando.current || !vinculos || !atribuicoesValidas) return
    enviando.current = true

    setSalvando(true)
    setErro('')

    const editando = planejamentoEmEdicao !== null
    const url = editando
      ? `${API_URL}/planejamentos/${planejamentoEmEdicao}`
      : `${API_URL}/planejamentos`

    try {
      const resposta = await apiFetch(url, {
        method: editando ? 'PUT' : 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nome: nome.trim(),
          ordens_ids: selecionadas.map((ordem) => ordem.id_ordem),
          maquinas_por_ordem: Object.fromEntries(selecionadas.map(o => [o.id_ordem, maquinasManuais[o.id_ordem]])),
        }),
      })

      if (!resposta.ok) {
        const dadosErro = await resposta.json().catch(() => null)
        throw new Error(
          typeof dadosErro?.detail === 'string'
            ? dadosErro.detail
            : 'Não foi possível salvar o planejamento.',
        )
      }

      const salvo: Planejamento = await resposta.json()
      cancelarEdicao()
      setBuscaPlano('')
      setFiltroPlano('todos')
      setPlanejamentos(atual => [salvo, ...atual.filter(p => p.id_planejamento !== salvo.id_planejamento)])
      notificar('success', editando ? 'Planejamento atualizado com sucesso!' : 'Planejamento salvo com sucesso!')

      try {
        await carregarPlanejamentos()
      } catch {
        notificar('warning', 'Alterações salvas, mas não foi possível atualizar a listagem.')
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Erro ao salvar planejamento.'
      setErro(msg)
      notificar('error', msg)
    } finally {
      enviando.current = false
      setSalvando(false)
    }
  }

  async function solicitarSugestao(pedido: PedidoSugestao) {
    if (ocupado || carregando || enviando.current) return
    limparSugestao()
    const plano = pedido.acao === 'gerar' ? pedido.plano : planejamentos.find(p => p.id_planejamento === pedido.planejamentoId)
    const ids = pedido.acao === 'gerar' && pedido.plano
      ? [...pedido.plano.itens].sort((a,b) => a.posicao-b.posicao).map(i => i.ordem_id)
      : selecionadas.map(o => o.id_ordem)
    setContexto(plano ? plano.nome : 'Seleção atual (sugestão avulsa)')
    setPlanoResultado(plano?.id_planejamento ?? null)

    if (pedido.acao === 'gerar' && ids.length === 0) {
      setErroSugestao('Selecione pelo menos uma ordem para gerar a sugestão.')
      return
    }

    enviando.current = true
    setPedidoSugestao(pedido)
    const erroPadrao = ERROS_SUGESTAO[pedido.acao]

    try {
      const resposta = pedido.acao === 'gerar'
        ? await apiFetch(`${API_URL}/planejamentos/sugestoes`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ordens_ids: ids, ...(pedido.plano ? { planejamento_id: pedido.plano.id_planejamento } : {}) }),
        })
        : await apiFetch(
          `${API_URL}/planejamentos/${pedido.planejamentoId}/${pedido.acao === 'comparar' ? 'comparacao' : 'sugestao'}`,
          { credentials: 'include' },
        )

      if (!resposta.ok) {
        const dadosErro = await resposta.json().catch(() => null)
        setErroSugestao(typeof dadosErro?.detail === 'string' ? dadosErro.detail : erroPadrao)
        if (plano) await carregarSituacoes()
        return
      }

      if (pedido.acao === 'comparar') {
        const resultado: ComparacaoPlanejamento = await resposta.json()
        setComparacao(resultado)
        if (plano && !resultado.sugestao.planejamento_id) setContexto(`${plano.nome} · comparação legada`)
      } else {
        const resultado: SugestaoPlanejamento = await resposta.json()
        setSugestao(resultado)
        if (plano && !resultado.planejamento_id) setContexto(`${plano.nome} · sugestão avulsa legada`)
        if (pedido.acao === 'gerar' && pedido.plano) await carregarSituacoes()
      }
    } catch {
      setErroSugestao(erroPadrao)
    } finally {
      enviando.current = false
      setPedidoSugestao(null)
    }
  }

  async function consultarAprovacao(plano: Planejamento) {
    if (ocupado || enviando.current) return
    limparSugestao()
    setContexto(plano.nome)
    setPlanoResultado(plano.id_planejamento)
    enviando.current = true
    setConsultandoAprovacao(true)
    try {
      const r = await apiFetch(`${API_URL}/planejamentos/aprovacoes/por-planejamento/${plano.id_planejamento}`, { credentials: 'include' })
      if (!r.ok) {
        const falha = await r.json().catch(() => null)
        throw new Error(typeof falha?.detail === 'string' ? falha.detail : 'Não foi possível consultar a aprovação.')
      }
      setAprovacao(await r.json())
    } catch (e) { setErroSugestao(e instanceof Error ? e.message : 'Não foi possível consultar a aprovação.') }
    finally { enviando.current = false; setConsultandoAprovacao(false) }
  }

  async function confirmarAprovacao() {
    if (!escolha || !comparacao || !podeAprovarComparacao || ocupado || enviando.current) return
    enviando.current = true
    setAprovando(true)
    setErroAprovacao('')
    const origem = escolha
    const planoId = comparacao.planejamento.id_planejamento
    const fonte = origem === 'manual' ? comparacao.planejamento : comparacao.sugestao
    try {
      const r = await apiFetch(`${API_URL}/planejamentos/aprovacoes`, {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ origem, origem_id: origem === 'manual' ? planoId : comparacao.sugestao.id_sugestao,
          ordens_ids: [...fonte.itens].sort((a,b) => a.posicao-b.posicao).map(i => i.ordem_id),
          comparacao_sugestao_id: comparacao.sugestao.id_sugestao }),
      })
      if (!r.ok) {
        const falha = await r.json().catch(() => null)
        throw new Error(typeof falha?.detail === 'string' ? falha.detail : 'Não foi possível aprovar o planejamento.')
      }
      const salvo: AprovacaoPlanejamento = await r.json()
      limparSugestao()
      setSituacoes(atual => ({...atual, [planoId]: 'APROVADO'}))
      setVinculos(atual => atual ? {...atual, ...Object.fromEntries(salvo.itens.map(i => [i.ordem_id, [...new Set([...(atual[i.ordem_id] ?? []), 'Aprovação'])]]))} : atual)
      notificar('success', 'Planejamento aprovado e disponível para execução.')
      try {
        const v = await apiFetch(`${API_URL}/ordens-producao/vinculos`, { credentials: 'include' })
        if (!v.ok) throw new Error('Vínculos indisponíveis')
        setVinculos(await v.json())
        await carregarPlanejamentos()
      } catch { notificar('warning', 'Aprovação registrada. Atualize a página para consultar os dados.') }
    } catch (e) {
      setEscolha(null)
      setErroAprovacao(e instanceof Error ? e.message : 'Não foi possível aprovar o planejamento.')
      await carregarSituacoes()
    } finally { enviando.current = false; setAprovando(false) }
  }

  const ordensPlanejadasEmOutros = new Set(
    planejamentos
      .filter((planejamento) => planejamento.id_planejamento !== planejamentoEmEdicao)
      .flatMap((planejamento) => planejamento.itens.map((item) => item.ordem_id)),
  )

  const ordensDisponiveis = ordens.filter(
    (ordem) =>
      ordem.status === 'PENDENTE' &&
      !ordensPlanejadasEmOutros.has(ordem.id_ordem) &&
      !vinculos?.[ordem.id_ordem]?.includes('Aprovação'),
  )

  const naoPendentes = ordens.filter(o => o.status !== 'PENDENTE').length
  const jaAprovadas = ordens.filter(o => o.status === 'PENDENTE' && vinculos?.[o.id_ordem]?.includes('Aprovação')).length
  const outrosPlanos = ordens.filter(o => o.status === 'PENDENTE' && !vinculos?.[o.id_ordem]?.includes('Aprovação') && ordensPlanejadasEmOutros.has(o.id_ordem)).length

  const produtoPorId = new Map(produtos.map(p => [p.id_produto,p]))
  const familiaPorId = new Map(familias.map(f => [f.id,f]))
  const maquinaPorId = new Map(maquinas.map(m => [m.id_maquina,m]))
  function maquinasElegiveis(o: OrdemProducao) {
    const ids = produtoPorId.get(o.produto_id)?.maquinas_ids ?? []
    return maquinas.filter(m => m.ativo && ids.includes(m.id_maquina))
  }
  const atribuicoesValidas = catalogosOk && maquinasOk && selecionadas.length > 0 && selecionadas.every(o => maquinasElegiveis(o).some(m => m.id_maquina === maquinasManuais[o.id_ordem]))
  function pendencias(o: OrdemProducao) {
    const p = produtoPorId.get(o.produto_id)
    const lista: string[] = []
    if (catalogosOk && p) {
      if (!p.family_id) lista.push('Sem família')
      if (!p.ativo) lista.push('Produto inativo')
      if (maquinasOk && !p.maquinas_ids.some(id => maquinaPorId.get(id)?.ativo)) lista.push('Sem máquina ativa')
    }
    if (!o.prazo || !o.prioridade || o.duracao_estimada_minutos == null) lista.push('Dados de planejamento incompletos')
    return lista
  }
  const ordensFiltradas = ordensDisponiveis.filter(o => {
    const p = produtoPorId.get(o.produto_id)
    return normalizar(`${o.codigo} ${p?.codigo ?? ''} ${p?.nome ?? ''} ${familiaPorId.get(p?.family_id ?? '')?.name ?? ''}`).includes(normalizar(busca.trim())) &&
      (filtroOrdem === 'todas' || (filtroOrdem === 'pendencias' ? pendencias(o).length > 0 : !pendencias(o).length))
  })
  function protegido(p: Planejamento) {
    return ['APROVADO', 'PROTEGIDO'].includes(situacao(p)) || p.itens.some(i => vinculos?.[i.ordem_id]?.includes('Aprovação') || ordens.find(o => o.id_ordem === i.ordem_id)?.status !== 'PENDENTE')
  }
  const podeAprovarComparacao = !!(comparacao && vinculos && !protegido(comparacao.planejamento) && !erroAprovacao &&
    situacao(comparacao.planejamento) === 'SUGESTAO_GERADA' &&
    comparacao.sugestao.planejamento_id === comparacao.planejamento.id_planejamento &&
    comparacao.planejamento.itens.every(i => !!i.maquina_id) && comparacao.sugestao.itens.every(i => !!i.maquina_id))
  const planosFiltrados = planejamentos.filter(p => normalizar(`${p.nome} ${p.itens.map(i => codigoDaOrdem(i.ordem_id)).join(' ')}`).includes(normalizar(buscaPlano.trim())) && (filtroPlano === 'todos' || situacao(p) === filtroPlano))
  function novo() { cancelarEdicao(); setFormAberto(true) }
  function selecionarVisiveis() {
    if (ocupado || !vinculos) return
    limparSugestao()
    setSelecionadas(atual => [...atual, ...ordensFiltradas.filter(o => !atual.some(a => a.id_ordem === o.id_ordem))])
  }
  const idsSelecionados = new Set(selecionadas.map((ordem) => ordem.id_ordem))

  function codigoDaOrdem(ordemId: string) {
    return ordens.find((ordem) => ordem.id_ordem === ordemId)?.codigo ?? ordemId.slice(0, 8)
  }

  function identificarMaquina(maquinaId: string | null) {
    if (!maquinaId) return 'Máquina não atribuída'

    const maquina = maquinas.find(
      (item) => item.id_maquina === maquinaId,
    )

    return maquina
      ? `${maquina.codigo} — ${maquina.nome}`
      : `Máquina ${maquinaId.slice(0, 8)}`
  }

  return (
    <main className="px-4 py-5 pt-[100px] sm:px-6 lg:px-7 xl:px-8">
      <div className="mx-auto max-w-[1500px] space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div><h1 className="text-2xl font-bold text-slate-950">Planejamento da produção</h1><p className="mt-1 text-sm text-slate-500">Organize as ordens, gere alternativas e compare as sequências antes da aprovação.</p></div>
          <div className="flex flex-wrap gap-2"><button type="button" data-cy="abrir-aprovacao-legada" className={botao} disabled={ocupado || formAberto || resultadoAberto} onClick={() => setLegadoAberto(true)}>Aprovações legadas</button><button type="button" className={botao} disabled={ocupado || formAberto || resultadoAberto} onClick={() => setReplanejamento({})}>Replanejar programação aprovada</button><button type="button" className={botao} disabled={ocupado || formAberto} onClick={abrirExecucao}>Consultar execução →</button><button type="button" data-cy="novo-planejamento" disabled={ocupado || carregando || !vinculos || formAberto} onClick={novo} className={primario}>+ Novo planejamento</button></div>
        </header>
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            ['Planejamentos salvos', planejamentos.length, 'Quantidade de planejamentos manuais registrados.'],
            ['Ordens disponíveis', vinculos ? ordensDisponiveis.length : '—', 'Ordens pendentes sem aprovação e fora de outros planejamentos.'],
            ['Com ordens protegidas', vinculos ? planejamentos.filter(protegido).length : '—', 'Planejamentos contendo ordem aprovada ou não pendente.'],
          ].map(([titulo, valor, texto]) => <section key={titulo} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><div className="flex items-center gap-1 text-sm text-slate-500">{titulo}<HelpTip titulo={String(titulo)} texto={String(texto)} /></div><p className="mt-2 sf-metrica font-bold text-slate-900">{carregando ? '—' : valor}</p></section>)}
        </div>
        <section className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600 shadow-sm">
          <div className="flex flex-wrap items-center gap-2 font-semibold text-slate-800"><span>1. Selecionar e organizar</span><span aria-hidden="true">→</span><span>2. Salvar planejamento</span><span aria-hidden="true">→</span><span>3. Gerar e comparar</span><span aria-hidden="true">→</span><span>4. Aprovar</span></div>

          {!carregando && vinculosConsultados && !vinculos && <p className="mt-3 text-amber-800">Não foi possível consultar vínculos das ordens. Atualize a página antes de cadastrar ou editar.</p>}
          {!catalogosOk && !carregando && <p className="mt-3 text-amber-800">Detalhes de produtos e famílias ainda indisponíveis.</p>}
          {erro && !formAberto && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-red-700">{erro}</p>}
          {catalogoIndisponivel && (
            <p
              role="status"
              data-cy="aviso-catalogo-maquinas"
              className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900"
            >
              Catálogo de máquinas indisponível. As máquinas atribuídas são exibidas pelo identificador.
            </p>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">Planejamentos cadastrados</h2>
          <p className="mt-1 text-sm text-slate-500">
            Gerencie os rascunhos e as alternativas de produção.
          </p>

          <div className="mt-4 flex flex-wrap gap-2">
            <input aria-label="Buscar planejamento" className={`${campo} min-w-0 flex-1`} value={buscaPlano} onChange={e => setBuscaPlano(e.target.value)} placeholder="Buscar por nome ou código de ordem..." />
            <button type="button" className={botao} disabled={ocupado || formAberto} onClick={() => void carregarSituacoes()}>Atualizar situações</button>
            <select aria-label="Filtrar planejamentos" className={campo} value={filtroPlano} onChange={e => setFiltroPlano(e.target.value)}><option value="todos">Todos</option>{Object.entries(rotulosSituacao).map(([v, label]) => <option key={v} value={v}>{label}</option>)}</select>
          </div>
          {carregando ? (
            <p className="mt-5 text-sm text-slate-500">Carregando planejamentos...</p>
          ) : planosFiltrados.length === 0 ? (
            <p className="mt-5 text-sm text-slate-500">Nenhum planejamento encontrado. {planejamentos.length ? 'Revise a busca e o filtro.' : 'Clique em Novo planejamento para começar.'}</p>
          ) : (
            <div className="mt-5 space-y-3">
              {planosFiltrados.map((planejamento) => (
                <div
                  key={planejamento.id_planejamento}
                  data-cy="planejamento-card"
                  className="rounded-xl border border-slate-200 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold text-slate-900">{planejamento.nome}</h3><span className={`rounded-full px-2.5 py-1 text-xs font-medium ${situacao(planejamento) === 'DESATUALIZADO' ? 'bg-amber-100 text-amber-800' : situacao(planejamento) === 'APROVADO' ? 'bg-emerald-100 text-emerald-800' : situacao(planejamento) === 'SUGESTAO_GERADA' ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-700'}`}>{rotulosSituacao[situacao(planejamento)] ?? 'Situação indisponível'}</span><HelpTip titulo="Situação do planejamento" texto={({RASCUNHO:'Salvo, sem sugestão vinculada. Gere uma sugestão para comparar.', SUGESTAO_GERADA:'Sugestão vinculada disponível. Compare as alternativas antes de aprovar.', DESATUALIZADO:'Dados usados na sugestão mudaram. Gere novamente antes de comparar ou aprovar.', APROVADO:'Programação liberada para execução. Edição e exclusão bloqueadas.', PROTEGIDO:'Contém ordens comprometidas com outra aprovação ou execução.'} as Record<string,string>)[situacao(planejamento)] ?? 'Atualize as situações para consultar o estado atual.'}/></div>
                      <p className="mt-1 text-xs text-slate-500">
                        {planejamento.itens.length} ordem(ns) de produção · {planejamento.itens.every(i => i.maquina_id) ? 'Máquinas atribuídas' : 'Sem atribuição completa de máquinas'}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="text-xs text-slate-500">
                        {new Date(planejamento.criado_em).toLocaleDateString('pt-BR')}
                      </span>
                      {situacao(planejamento) === 'APROVADO' ? <>
                        <button type="button" data-cy="consultar-aprovacao" className={botao} disabled={ocupado || formAberto} onClick={() => void consultarAprovacao(planejamento)}>Consultar aprovação</button>
                        <button type="button" data-cy="replanejar-producao" className={primario} disabled={ocupado || formAberto || resultadoAberto} onClick={() => setReplanejamento({ plano: planejamento })}>Replanejar produção</button>
                      </> : <>
                      <button type="button" data-cy="gerar-sugestao-plano" disabled={ocupado || carregando || !vinculos || protegido(planejamento) || formAberto} onClick={() => void solicitarSugestao({ acao: 'gerar', plano: planejamento })} className={primario}>{['SUGESTAO_GERADA', 'DESATUALIZADO'].includes(situacao(planejamento)) ? 'Gerar novamente' : 'Gerar sugestão'}</button>
                      <button
                        type="button"
                        onClick={() => void solicitarSugestao({
                          acao: 'consultar', planejamentoId: planejamento.id_planejamento,
                        })}
                        disabled={ocupado || carregando || formAberto || situacao(planejamento) === 'DESATUALIZADO' || (situacao(planejamento) === 'RASCUNHO' && planejamento.itens.some(i => i.maquina_id))}
                        className="rounded-lg border border-blue-200 px-4 py-2 text-sm font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                      >
                        Consultar sugestão
                      </button>
                      <button
                        type="button"
                        data-cy="comparar-sequencias"
                        onClick={() => void solicitarSugestao({
                          acao: 'comparar', planejamentoId: planejamento.id_planejamento,
                        })}
                        disabled={ocupado || carregando || formAberto || situacao(planejamento) === 'DESATUALIZADO' || (situacao(planejamento) === 'RASCUNHO' && planejamento.itens.some(i => i.maquina_id))}
                        className="rounded-lg border border-blue-200 px-4 py-2 text-sm font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                      >
                        {pedidoSugestao?.acao === 'comparar'
                          && pedidoSugestao.planejamentoId === planejamento.id_planejamento
                          ? 'Comparando...' : 'Comparar sequências'}
                      </button>
                      <button
                        type="button"
                        onClick={() => editarPlanejamento(planejamento)}
                        disabled={ocupado || carregando || !vinculos || protegido(planejamento) || formAberto}
                        className="rounded-lg border border-blue-200 px-4 py-2 text-sm font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                      >
                        Editar
                      </button>
                      <button type="button" data-cy="excluir-planejamento" className="rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50" disabled={ocupado || carregando || !vinculos || protegido(planejamento) || formAberto} onClick={() => setPlanoExcluir(planejamento)}>Excluir</button></>}
                    </div>
                  </div>

                  {situacao(planejamento) === 'APROVADO' && <p className="mt-4 text-xs font-medium text-slate-600">Sequência manual original</p>}
                  <div className={`${situacao(planejamento) === 'APROVADO' ? 'mt-2' : 'mt-4'} flex flex-wrap gap-2`}>
                    {[...planejamento.itens]
                      .sort((a, b) => a.posicao - b.posicao)
                      .map((item) => (
                        <span
                          key={item.id_item}
                          className="rounded-lg bg-blue-50 px-3 py-2 text-xs font-medium text-blue-700"
                        >
                          {item.posicao}º — {codigoDaOrdem(item.ordem_id)}
                        </span>
                      ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {replanejamento && <ReplanejamentoDialog plano={replanejamento.plano} identificarMaquina={identificarMaquina}
          onClose={() => setReplanejamento(null)} onAprovar={() => void carregarSituacoes()} />}
        {planoExcluir && <FormDialog titulo="Excluir planejamento" descricao={planoExcluir.nome} bloqueado={excluindo} onClose={() => setPlanoExcluir(null)}>
          <p className="text-sm text-slate-700">As ordens voltarão a ficar disponíveis. As sugestões vinculadas a este rascunho serão removidas.</p>
          <div className="mt-5 flex justify-end gap-2"><button type="button" className={botao} disabled={excluindo} onClick={() => setPlanoExcluir(null)}>Cancelar</button><button type="button" className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50" disabled={excluindo} onClick={() => void excluirPlanejamento()}>{excluindo ? 'Excluindo...' : 'Excluir planejamento'}</button></div>
        </FormDialog>}
        {formAberto && !resultadoAberto && <FormDialog largo titulo={planejamentoEmEdicao ? 'Editar planejamento' : 'Novo planejamento'} descricao="Selecione as ordens, atribua as máquinas, organize a sequência e salve." bloqueado={ocupado} onClose={cancelarEdicao}>
        <div className="space-y-4">
        <section className="rounded-xl border border-slate-200 bg-white p-4">
          {planejamentoEmEdicao && (
            <p className="mt-1 text-sm text-blue-700">
              Você está editando um planejamento cadastrado.
            </p>
          )}

          {erro && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{erro}</p>}
          <label htmlFor="nome-planejamento" className="mt-5 block text-sm font-medium text-slate-700">
            Nome do planejamento
          </label>
          <input
            id="nome-planejamento"
            type="text"
            data-cy="nome-planejamento"
            value={nome}
            maxLength={150}
            disabled={ocupado}
            onChange={(evento) => setNome(evento.target.value)}
            placeholder="Ex.: Planejamento de segunda-feira"
            className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-blue-500 disabled:opacity-60"
          />
        </section>

        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center gap-1"><h2 className="text-lg font-semibold text-slate-900">Ordens disponíveis</h2><HelpTip titulo="Ordens disponíveis" texto="Uma ordem precisa estar pendente, sem aprovação e fora de outros planejamentos. Excluir um rascunho libera suas ordens."/></div>
            <p className="mt-1 text-sm text-slate-500">
              Selecione as ordens para incluir na fila.
            </p>

            <div className="mt-3 flex flex-wrap gap-2">
              <input aria-label="Buscar ordens disponíveis" value={busca} onChange={e => setBusca(e.target.value)} className={`${campo} min-w-0 flex-1`} placeholder="Buscar ordem, produto ou família..." />
              <select aria-label="Filtrar ordens" value={filtroOrdem} onChange={e => setFiltroOrdem(e.target.value)} className={campo}><option value="todas">Todas</option><option value="pendencias">Com pendências</option><option value="prontas">Sem pendências identificadas</option></select>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2"><button type="button" className={botao} disabled={ocupado || !vinculos || !ordensFiltradas.length} onClick={selecionarVisiveis}>Selecionar resultados</button><button type="button" className={botao} disabled={ocupado || !selecionadas.length} onClick={() => { setSelecionadas([]); limparSugestao() }}>Limpar seleção</button><span className="text-xs text-slate-500">{ordensFiltradas.length} disponíveis no filtro</span></div>
            {carregando ? (
              <p className="mt-5 text-sm text-slate-500">Carregando ordens...</p>
            ) : ordensFiltradas.length === 0 ? (
              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
                {ordensDisponiveis.length > 0 ? <p>Nenhuma ordem corresponde à busca ou ao filtro. Limpe os filtros para ver as ordens disponíveis.</p> : <>
                  <p className="font-semibold">Nenhuma ordem disponível para este planejamento.</p>
                  {vinculos && <ul className="mt-2 space-y-1 text-xs"><li>Total de ordens cadastradas: {ordens.length}</li><li>Já aprovadas (pendentes): {jaAprovadas}</li><li>Pendentes em outros planejamentos, sem aprovação: {outrosPlanos}</li><li>Em execução, concluídas ou não pendentes: {naoPendentes}</li></ul>}
                  <p className="mt-3 text-xs">Cadastre novas ordens ou exclua um rascunho para liberar as ordens vinculadas.</p>
                </>}
              </div>
            ) : (
              <div className="mt-5 space-y-2">
                {ordensFiltradas.map((ordem) => (
                  <label
                    key={ordem.id_ordem}
                    className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 p-3 hover:bg-slate-50"
                  >
                    <input
                      type="checkbox"
                      checked={idsSelecionados.has(ordem.id_ordem)}
                      disabled={ocupado || !vinculos}
                      onChange={() => selecionarOrdem(ordem)}
                      className="h-4 w-4 accent-blue-600"
                    />
                    <div className="min-w-0 flex-1"><span data-cy="ordem-disponivel" className="text-sm font-medium text-slate-800">{ordem.codigo}</span>
                      <p className="text-xs text-slate-600">{produtoPorId.get(ordem.produto_id)?.nome ?? 'Produto não consultado'} · {familiaPorId.get(produtoPorId.get(ordem.produto_id)?.family_id ?? '')?.name ?? 'Família não informada'}</p>
                      <p className="text-xs text-slate-500">Prazo: {ordem.prazo ? ordem.prazo.split('-').reverse().join('/') : '—'} · {ordem.prioridade ?? 'Sem prioridade'} · {ordem.duracao_estimada_minutos == null ? 'Sem duração' : `${ordem.duracao_estimada_minutos} min`}</p>
                      {pendencias(ordem).length > 0 && <p className="mt-1 text-xs text-amber-800">{pendencias(ordem).join(' · ')}</p>}</div>
                  </label>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-900">Sequência de execução</h2>
            <p className="mt-1 text-sm text-slate-500">Atribua as máquinas e organize a fila. <HelpTip titulo="Atribuição de máquinas" texto="As opções vêm do cadastro de Produtos. Várias ordens podem usar a mesma máquina, uma após a outra. As setas alteram a ordem relativa da fila."/></p>

            {selecionadas.length === 0 ? (
              <p className="mt-5 text-sm text-slate-500">Nenhuma ordem selecionada.</p>
            ) : (
              <div className="mt-5 space-y-2">
                {selecionadas.map((ordem, indice) => (
                  <div
                    key={ordem.id_ordem}
                    className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 p-3"
                  >
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-sm font-semibold text-blue-700">
                      {indice + 1}
                    </span>
                    <div className="min-w-0 flex-1"><span className="text-sm font-medium text-slate-800">{ordem.codigo}</span><p className="truncate text-xs text-slate-500">{produtoPorId.get(ordem.produto_id)?.nome ?? ''}</p></div>
                    <button type="button" aria-label={`Remover ${ordem.codigo}`} disabled={ocupado} onClick={() => selecionarOrdem(ordem)} className="rounded-lg border px-2 py-2 text-sm text-slate-600 disabled:opacity-30">×</button>
                    <button
                      type="button"
                      aria-label={`Subir ${ordem.codigo}`}
                      disabled={indice === 0 || ocupado}
                      onClick={() => moverOrdem(indice, -1)}
                      className="rounded-lg border px-3 py-2 text-sm disabled:opacity-30"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      aria-label={`Descer ${ordem.codigo}`}
                      disabled={indice === selecionadas.length - 1 || ocupado}
                      onClick={() => moverOrdem(indice, 1)}
                      className="rounded-lg border px-3 py-2 text-sm disabled:opacity-30"
                    >
                      ↓
                    </button>
                    <label className="w-full text-xs font-medium text-slate-700">
                      Máquina de {ordem.codigo}
                      <select data-cy="maquina-manual" aria-label={`Máquina de ${ordem.codigo}`} className={`${campo} mt-1 w-full`} disabled={ocupado || !catalogosOk || !maquinasOk} value={maquinasElegiveis(ordem).some(m => m.id_maquina === maquinasManuais[ordem.id_ordem]) ? maquinasManuais[ordem.id_ordem] : ''} onChange={e => setMaquinasManuais(atual => ({...atual, [ordem.id_ordem]: e.target.value}))}>
                        <option value="">{maquinasElegiveis(ordem).length ? 'Selecione a máquina' : 'Nenhuma máquina ativa compatível'}</option>
                        {maquinasElegiveis(ordem).map(m => <option key={m.id_maquina} value={m.id_maquina}>{m.codigo} — {m.nome}</option>)}
                      </select>
                    </label>
                  </div>
                ))}
              </div>
            )}
            {selecionadas.some(o => maquinasManuais[o.id_ordem]) && <div className="mt-4 space-y-2 rounded-xl bg-slate-50 p-3">
              <h3 className="text-sm font-semibold text-slate-900">Filas por máquina</h3>
              <p className="text-xs text-slate-500">Cada máquina executa sua própria fila; máquinas distintas podem trabalhar em paralelo.</p>
              {[...new Set(selecionadas.map(o => maquinasManuais[o.id_ordem]).filter(Boolean))].map(id => (
                <div key={id} className="rounded-lg border border-slate-200 bg-white p-2">
                  <p className="text-xs font-semibold text-slate-700">{identificarMaquina(id)}</p>
                  <p className="mt-1 break-words text-xs text-blue-800">{selecionadas.filter(o => maquinasManuais[o.id_ordem] === id).map((o,i) => `${i+1}º ${o.codigo}`).join(' → ')}</p>
                </div>
              ))}
            </div>}
            {selecionadas.length > 0 && !atribuicoesValidas && <p className="mt-3 text-xs text-amber-800">Para salvar, atribua uma máquina compatível ativa a todas as ordens. Se não houver opções, confira os cadastros de produtos e máquinas.</p>}
          </section>
        </div>

        <div className="flex flex-wrap justify-end gap-3">
          {(formAberto) && (
            <button
              type="button"
              onClick={cancelarEdicao}
              disabled={ocupado}
              className="rounded-xl border border-slate-300 px-6 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancelar
            </button>
          )}
          <button
            type="button"
            data-cy="gerar-sugestao"
            onClick={() => void solicitarSugestao({ acao: 'gerar' })}
            disabled={ocupado || carregando || !vinculos}
            className="rounded-xl border border-blue-200 px-6 py-3 text-sm font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50"
          >
            {pedidoSugestao?.acao === 'gerar' ? 'Gerando sugestão...' : 'Gerar sequência sugerida (avulsa)'}
          </button>
          <button
            type="button"
            data-cy="salvar-planejamento"
            onClick={() => void salvarPlanejamento()}
            disabled={!nome.trim() || selecionadas.length === 0 || ocupado || carregando || !vinculos || !atribuicoesValidas}
            className="rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            {salvando
              ? 'Salvando...'
              : planejamentoEmEdicao
                ? 'Salvar alterações'
                : 'Salvar planejamento'}
          </button>
        </div>

        <p className="text-xs text-slate-500">Salve primeiro para comparar e aprovar pelo planejamento. <HelpTip titulo="Sugestão avulsa" texto="Gera uma alternativa independente, sem vínculo com um planejamento salvo. Use o fluxo normal para manter as alternativas juntas."/></p>
        </div></FormDialog>}
        {resultadoAberto && (
          <FormDialog largo titulo={aprovacao ? 'Programação aprovada' : escolha ? 'Confirmar aprovação' : comparacao ? 'Comparar alternativas' : 'Resultado da sugestão'} descricao={contexto} bloqueado={ocupado} onClose={() => escolha ? setEscolha(null) : limparSugestao()}>
          <div className="space-y-3">
            {planoResultado && sugestao && <div className="flex justify-end"><button type="button" className={primario} disabled={ocupado} onClick={() => void solicitarSugestao({ acao: 'comparar', planejamentoId: planoResultado })}>Comparar com manual</button></div>}
            {erroSugestao && (
              <p role="alert" className="whitespace-pre-line rounded-xl bg-red-50 p-4 text-sm text-red-700">
                {erroSugestao}
              </p>
            )}
            {aprovacao && <section className="space-y-4" data-cy="aprovacao-consultada">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900"><div><p className="font-semibold">Alternativa {aprovacao.origem === 'manual' ? 'manual' : 'sugerida'} aprovada</p><p className="text-xs">{new Date(aprovacao.aprovado_em).toLocaleString('pt-BR')}</p></div><span className="text-sm font-semibold">{aprovacao.itens.length} ordens</span></div>
              <h3 className="font-semibold">Filas aprovadas</h3>
              <div className="grid gap-3 sm:grid-cols-2">{[...new Set(aprovacao.itens.map(i => i.maquina_id))].map(id => <section key={id ?? 'sem-maquina'} className="rounded-xl border border-slate-200 p-3"><h4 className="text-sm font-semibold">{id ? identificarMaquina(id) : 'Sem máquina registrada (legado)'}</h4><ol className="mt-3 space-y-2">{aprovacao.itens.filter(i => i.maquina_id === id).sort((a,b) => a.posicao-b.posicao).map((i,pos) => <li key={i.ordem_id} className="rounded-lg bg-slate-50 p-2 text-sm">{pos+1}º — {i.codigo_ordem}</li>)}</ol></section>)}</div>
            </section>}
            {comparacao && escolha && <section className="space-y-4" aria-label="Confirmar aprovação">
              <div className="rounded-xl border border-blue-200 bg-blue-50 p-4"><p className="text-sm font-semibold text-blue-900">Alternativa {escolha === 'manual' ? 'manual' : 'sugerida'}</p><p className="mt-1 text-sm text-blue-800">{comparacao.planejamento.itens.length} ordens serão liberadas para execução.</p></div>
              {comparacao.indicadores && <div className="grid grid-cols-2 gap-3">{[['Setup total', comparacao.indicadores[escolha].setup_minutos], ['Tempo até conclusão', comparacao.indicadores[escolha].conclusao_minutos]].map(([label,valor]) => <div key={label} className="rounded-xl border border-slate-200 p-4"><p className="text-xs text-slate-500">{label}</p><p className="text-xl font-semibold">{valor} min</p></div>)}</div>}
              <p className="text-sm text-slate-600">Após aprovar, não será possível editar ou excluir este planejamento.</p>
              <div className="flex flex-wrap justify-end gap-2"><button type="button" className={botao} disabled={ocupado} onClick={() => setEscolha(null)}>Voltar à comparação</button><button type="button" data-cy="confirmar-aprovacao" className={primario} disabled={ocupado} onClick={() => void confirmarAprovacao()}>{aprovando ? 'Aprovando...' : 'Confirmar aprovação'}</button></div>
            </section>}
            {comparacao && !escolha && <>
              <ComparacaoSequencias
                comparacao={comparacao}
                codigoDaOrdem={codigoDaOrdem}
                identificarMaquina={identificarMaquina}
                duracaoDaOrdem={id => ordens.find(o => o.id_ordem === id)?.duracao_estimada_minutos ?? null}
              />
              {erroAprovacao && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{erroAprovacao} Feche o resultado e consulte novamente.</p>}
              {podeAprovarComparacao ? <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm"><span className="inline-flex items-center gap-1 text-sm font-semibold">Escolha a programação <HelpTip titulo="Aprovação" texto="Libera a alternativa escolhida para o Operador. Você pode escolher a manual mesmo quando a sugestão é recomendada."/></span><div className="flex flex-wrap gap-2"><button type="button" data-cy="aprovar-manual-comparacao" className={comparacao.indicadores?.recomendacao === 'MANUAL' ? primario : botao} disabled={ocupado} onClick={() => setEscolha('manual')}>Aprovar manual</button><button type="button" data-cy="aprovar-sugerida-comparacao" className={comparacao.indicadores?.recomendacao === 'SUGERIDA' ? primario : botao} disabled={ocupado} onClick={() => setEscolha('sugerida')}>Aprovar sugerida</button></div></div> : !erroAprovacao && <p className="text-xs text-slate-500">{protegido(comparacao.planejamento) ? 'Planejamento protegido. Consulte a programação aprovada na execução.' : 'Para aprovar por aqui, salve as máquinas manuais e gere uma sugestão vinculada e atualizada.'}</p>}
            </>}
            {sugestao && (
              <section aria-labelledby="titulo-sugestao" className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-blue-100 bg-blue-50 p-4">
                    <h3 id="titulo-sugestao" className="flex items-center gap-1 text-sm font-medium text-blue-900">Setup total <HelpTip titulo="Setup total" texto="Tempo de preparação registrado na geração da sugestão, sem fabricação. Zero significa nenhuma troca contabilizada entre ordens. O setup inicial não é medido." /></h3>
                    <p role="status" className="mt-1 sf-metrica font-bold text-blue-900">{sugestao.tempo_setup_total_minutos} minutos</p>
                    <p className="mt-1 text-xs text-blue-800">{sugestao.tempo_setup_total_minutos === 0 ? 'Sem trocas contabilizadas' : 'Tempo de preparação'}</p>
                  </div>
                  <div className="rounded-xl border border-slate-200 p-4"><p className="text-sm text-slate-500">Ordens</p><p className="mt-1 sf-metrica font-bold">{sugestao.itens.length}</p></div>
                  <div className="rounded-xl border border-slate-200 p-4"><p className="text-sm text-slate-500">Máquinas utilizadas</p><p className="mt-1 sf-metrica font-bold">{new Set(sugestao.itens.map(i => i.maquina_id).filter(Boolean)).size}</p></div>
                </div>
                <h3 className="flex items-center gap-1 font-semibold text-slate-900">Filas sugeridas <HelpTip titulo="Filas sugeridas" texto="Cada máquina possui sua própria fila. A sugestão reflete os cadastros no momento da geração; mudanças posteriores podem exigir nova geração." /></h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  {[...new Set(sugestao.itens.map(i => i.maquina_id))].map(id => {
                    const itens = sugestao.itens.filter(i => i.maquina_id === id).sort((a,b) => a.posicao-b.posicao)
                    return <div key={id ?? 'sem-maquina'} className="rounded-xl border border-slate-200 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="break-words text-sm font-semibold">{identificarMaquina(id)}</h4><span className="rounded-md bg-blue-50 px-2 py-1 text-xs font-medium text-blue-800">{itens.reduce((a,i) => a+i.setup_minutos,0)} min setup</span></div>
                      <ol className="mt-3 space-y-2">{itens.map((item, pos) => <li key={item.ordem_id} data-posicao={item.posicao} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-2 text-sm">
                        <span className="rounded-md bg-white px-2 py-1 text-xs font-semibold text-slate-500">{pos+1}º</span>
                        <div className="min-w-0 flex-1"><span data-cy="sugestao-ordem" className="break-all font-medium">{codigoDaOrdem(item.ordem_id)}</span><span data-cy="sugestao-maquina" className="sr-only">{identificarMaquina(item.maquina_id)}</span></div>
                        <span className="text-xs tabular-nums text-slate-600">{item.setup_minutos} min setup</span>
                      </li>)}</ol>
                    </div>
                  })}
                </div>
              </section>
            )}
          </div>
          </FormDialog>
        )}


        {legadoAberto && <AprovacaoLegadaDialog onClose={() => setLegadoAberto(false)} onAprovado={() => {
          setLegadoAberto(false)
          setVinculos(null)
          notificar('success', 'Planejamento aprovado e disponível para execução.')
          abrirExecucao()
        }} />}
      </div>
    </main>
  )
}

export default PlanejamentosPage
