import { API_BASE_URL } from '../../../lib/apiConfig'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { apiFetch } from '../../../lib/apiFetch'
import { notificar } from '../../../lib/notificacoes'
import FormDialog from '../../../components/ui/FormDialog'
import HelpTip from '../../../components/ui/HelpTip'

const API = `${API_BASE_URL}/planejamentos/aprovacoes`
const TIPOS = { manual: 'Manual', sugerida: 'Sugerida' }
const STATUS: Record<string, string> = {
  PENDENTE: 'Pendente', EM_EXECUCAO: 'Em execução', EM_PRODUCAO: 'Em produção',
  CONCLUIDA: 'Concluída', CANCELADA: 'Cancelada',
}
type Pagina<T> = {
  itens: T[]; total: number; pagina: number; tamanho_pagina: number; total_paginas: number
}
type Resumo = {
  id_aprovacao: string; nome: string; origem: 'manual' | 'sugerida'; aprovado_em: string; total_ordens: number
}
type Ordem = {
  ordem_id: string; codigo_ordem: string; posicao: number; maquina_id: string | null; codigo_maquina: string | null; nome_maquina: string | null
  status_ordem: string; iniciado_em: string | null; concluido_em: string | null
  codigo_produto: string; nome_produto: string; unidade: string; quantidade: string | number
  prazo: string | null; prioridade: string | null; duracao_estimada_minutos: number | null
  tempo_real_execucao_minutos: string | number | null; versao_tempo_real: number
}

type Indicadores = { total: number; estados: Record<string, number>; maquinas: { maquina_id: string | null; codigo: string | null; nome: string | null; total: number }[] }
const SEM_MAQUINA = 'sem-maquina'
const botao = 'rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50'
const campo = 'mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm'
const statusCor: Record<string, string> = { PENDENTE: 'bg-blue-50 text-blue-700', EM_EXECUCAO: 'bg-amber-50 text-amber-800', CONCLUIDA: 'bg-emerald-50 text-emerald-800' }
const dataHora = (valor: string | null) => valor ? new Date(valor).toLocaleString('pt-BR') : '—'
const prazoFormatado = (valor: string | null) => valor ? valor.split('-').reverse().join('/') : 'Não definido'
const nomeMaquina = (item: Ordem) => item.codigo_maquina ? `${item.codigo_maquina}${item.nome_maquina ? ` — ${item.nome_maquina}` : ''}` : 'Sem máquina registrada (legado)'

function useConsulta<T>(
  url: string | null,
  revisao: number,
  mensagemErro = 'Não foi possível consultar a sequência aprovada. Tente atualizar novamente.',
) {
  const chave = `${url}:${revisao}`
  const [resultado, setResultado] = useState<{ chave: string; dados?: T; erro?: string } | null>(null)
  useEffect(() => {
    if (!url) return
    const controle = new AbortController()
    async function consultar() {
      try {
        const resposta = await apiFetch(url!, { credentials: 'include', signal: controle.signal })
        if (!resposta.ok) throw new Error('Falha na consulta.')
        const dados: T = await resposta.json()
        if (!controle.signal.aborted) setResultado({ chave, dados })
      } catch {
        if (!controle.signal.aborted) setResultado({ chave, erro: mensagemErro })
      }
    }
    void consultar()
    return () => controle.abort()
  }, [url, chave, mensagemErro])
  return resultado?.chave === chave ? resultado : null
}

const tempoFormatado = (valor: string | number | null) => valor == null ? 'Não informado' : `${Number(valor).toLocaleString('pt-BR', { maximumFractionDigits: 3 })} min`
const podeRegistrarTempo = (ordem: Ordem) => ['EM_EXECUCAO', 'CONCLUIDA'].includes(ordem.status_ordem) && Boolean(ordem.iniciado_em)

function validarTempoReal(valor: string): { normalizado: string; erro?: never } | { erro: string; normalizado?: never } {
  const texto = valor.trim()
  if (!texto) return { erro: 'Informe o tempo real de execução.' }
  if (!/^\d+(?:[.,]\d+)?$/.test(texto)) return { erro: 'Informe um número positivo, sem separador de milhares.' }
  const [inteiro, decimal = ''] = texto.replace(',', '.').split('.')
  const parteInteira = inteiro.replace(/^0+(?=\d)/, '')
  const parteDecimal = decimal.replace(/0+$/, '')
  if (parteInteira === '0' && !parteDecimal) return { erro: 'O tempo real deve ser maior que zero.' }
  if (parteInteira.length > 11 || parteDecimal.length > 3) return { erro: 'Informe até 11 dígitos inteiros e 3 casas decimais.' }
  return { normalizado: parteInteira + (parteDecimal ? `.${parteDecimal}` : '') }
}

function TempoRealOrdem({ ordem, onSalvando, onConcluir, onConflito, onCancelar }: {
  ordem: Ordem; onSalvando: (valor: boolean) => void; onConcluir: () => void; onConflito: (mensagem: string) => void; onCancelar: () => void
}) {
  const [valor, setValor] = useState(() => ordem.tempo_real_execucao_minutos == null ? '' : String(ordem.tempo_real_execucao_minutos).replace('.', ','))
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const envio = useRef(false)

  async function salvar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    if (envio.current) return
    setErro('')
    const validacao = validarTempoReal(valor)
    if (validacao.erro !== undefined) { setErro(validacao.erro); return }
    if (!Number.isSafeInteger(ordem.versao_tempo_real) || ordem.versao_tempo_real < 0) {
      onConflito('Não foi possível verificar a versão do registro. Atualize a sequência e tente novamente.')
      return
    }
    envio.current = true
    setSalvando(true)
    onSalvando(true)
    try {
      const resposta = await apiFetch(`${API_BASE_URL}/ordens-producao/${ordem.ordem_id}/tempo-real`, {
        method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tempo_real_execucao_minutos: validacao.normalizado, versao_tempo_real: ordem.versao_tempo_real }),
      })
      if (!resposta.ok) {
        const dados = await resposta.json().catch(() => null) as { detail?: unknown } | null
        if (resposta.status === 409 || resposta.status === 404) {
          onConflito(typeof dados?.detail === 'string' ? dados.detail : 'A ordem foi alterada. Consulte a sequência atualizada.')
          return
        }
        throw new Error(typeof dados?.detail === 'string' ? dados.detail : 'Não foi possível salvar o tempo real. Confira o valor e tente novamente.')
      }
      onConcluir()
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Não foi possível salvar o tempo real.')
    } finally {
      envio.current = false
      setSalvando(false)
      onSalvando(false)
    }
  }

  return <form onSubmit={salvar} noValidate className="space-y-4">
    <div className="grid grid-cols-2 gap-3 text-sm">
      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3"><p className="text-xs text-slate-500">Duração estimada</p><p className="mt-1 font-semibold text-slate-800">{ordem.duracao_estimada_minutos == null ? 'Não definida' : tempoFormatado(ordem.duracao_estimada_minutos)}</p></div>
      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3"><p className="text-xs text-slate-500">Tempo real registrado</p><p className="mt-1 font-semibold text-slate-800">{tempoFormatado(ordem.tempo_real_execucao_minutos)}</p></div>
    </div>
    <label className="block text-sm font-semibold text-slate-700">Tempo real de execução (minutos)
      <input type="text" inputMode="decimal" autoComplete="off" value={valor} onChange={e => { setValor(e.target.value); setErro('') }} disabled={salvando} aria-required="true" aria-invalid={Boolean(erro)} aria-describedby={erro ? 'tempo-real-ajuda tempo-real-erro' : 'tempo-real-ajuda'} data-cy="tempo-real-input" placeholder="Ex.: 105,5" className={campo + ' font-normal'} />
    </label>
    <p id="tempo-real-ajuda" className="text-xs text-slate-500">Informe apenas o tempo efetivo de fabricação, sem as interrupções.</p>
    {erro && <p id="tempo-real-erro" role="alert" data-cy="tempo-real-erro" className="text-sm text-red-700">{erro}</p>}
    <div className="flex flex-wrap justify-end gap-2"><button type="button" className={botao} disabled={salvando} onClick={onCancelar}>Cancelar</button><button type="submit" data-cy="salvar-tempo-real" disabled={salvando} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">{salvando ? 'Salvando…' : 'Salvar tempo real'}</button></div>
  </form>
}

type Interrupcao = { id_interrupcao: string; motivo: string; registrado_em: string }

function InterrupcoesOrdem({ ordem, onSalvando, onConflito }: { ordem: Ordem; onSalvando: (valor: boolean) => void; onConflito: (mensagem: string) => void }) {
  const [motivo, setMotivo] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const [sucesso, setSucesso] = useState(false)
  const [revisao, setRevisao] = useState(0)
  const url = `${API_BASE_URL}/ordens-producao/${ordem.ordem_id}/interrupcoes`
  const historico = useConsulta<Interrupcao[]>(url, revisao, 'Não foi possível consultar as interrupções.')

  async function registrar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    setSucesso(false)
    setErro('')
    if (!motivo.trim()) {
      setErro('O preenchimento do motivo é obrigatório.')
      return
    }

    setSalvando(true)
    onSalvando(true)
    try {
      const resposta = await apiFetch(url, {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ motivo: motivo.trim() }),
      })
      if (!resposta.ok) {
        const dados = await resposta.json().catch(() => null) as { detail?: unknown } | null
        if (resposta.status === 409) {
          onConflito(typeof dados?.detail === 'string' ? dados.detail : 'A ordem foi alterada. Consulte a sequência atualizada.')
          return
        }
        throw new Error(typeof dados?.detail === 'string' ? dados.detail : 'Não foi possível registrar a interrupção.')
      }
      setMotivo('')
      setSucesso(true)
      setRevisao(valor => valor + 1)
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Não foi possível registrar a interrupção.')
    } finally {
      setSalvando(false)
      onSalvando(false)
    }
  }

  return (
    <section aria-label={`Interrupções da ordem ${ordem.codigo_ordem}`} className="space-y-4">
      {ordem.status_ordem === 'EM_EXECUCAO' && (
        <form onSubmit={registrar} className="space-y-2">
          <label className="block text-sm font-semibold text-slate-700">
            Motivo da interrupção
            <textarea value={motivo} onChange={evento => setMotivo(evento.target.value)} disabled={salvando}
              rows={2} aria-required="true" placeholder="Ex.: falta de material" className="mt-1 block w-full rounded-lg border border-slate-300 bg-white p-3 text-sm font-normal" />
          </label>
          <button type="submit" disabled={salvando} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
            {salvando ? 'Registrando…' : 'Salvar interrupção'}
          </button>
        </form>
      )}
      {erro && <p role="alert" className="text-red-800">{erro}</p>}
      {sucesso && <p role="status" className="text-sm font-medium text-emerald-700">✓ Interrupção registrada.</p>}
      <h3 className="flex items-center gap-1 font-semibold text-slate-900">Histórico de interrupções <HelpTip titulo="Interrupções" texto="Registra motivo e horário de uma ocorrência. Não pausa a ordem nem calcula o tempo parado."/></h3>
      {historico?.erro ? (
        <p role="alert" className="text-red-800">{historico.erro}{' '}
          <button type="button" className="underline" onClick={() => setRevisao(valor => valor + 1)}>Tentar novamente</button>
        </p>
      ) : !historico?.dados ? <p role="status">Carregando histórico…</p>
        : historico.dados.length === 0 ? <p>Nenhuma interrupção registrada.</p>
          : <ul className="space-y-2">{historico.dados.map(item => (
            <li key={item.id_interrupcao} className="rounded-lg border border-slate-200 bg-white p-2">
              <time dateTime={item.registrado_em} className="text-xs text-slate-600">
                {new Date(item.registrado_em).toLocaleString('pt-BR')}
              </time>
              <p className="whitespace-pre-wrap wrap-anywhere">{item.motivo}</p>
            </li>
          ))}</ul>}
    </section>
  )
}

function Paginacao({ pagina, total, nome, mudar }: {
  pagina: number; total: number; nome: string; mudar: (pagina: number) => void
}) {
  if (total <= 1) return null
  return (
    <nav aria-label={`Paginação de ${nome}`} className="mt-4 flex flex-wrap items-center gap-4 text-sm">
      <button type="button" disabled={pagina <= 1} onClick={() => mudar(pagina - 1)}
        className="rounded-lg border border-slate-300 bg-white px-4 py-2 disabled:opacity-50">Anterior</button>
      <span aria-live="polite">Página {pagina} de {total}</span>
      <button type="button" disabled={pagina >= total} onClick={() => mudar(pagina + 1)}
        className="rounded-lg border border-slate-300 bg-white px-4 py-2 disabled:opacity-50">Próxima</button>
    </nav>
  )
}

export default function SequenciasAprovadas({ podeIniciar }: { podeIniciar: boolean }) {
  const [revisao, setRevisao] = useState(0)
  const [revisaoResumos, setRevisaoResumos] = useState(0)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [paginaPlanos, setPaginaPlanos] = useState(1)
  const [idSelecionado, setIdSelecionado] = useState<string | null>(null)
  const [paginaOrdens, setPaginaOrdens] = useState(1)
  const [filtroStatus, setFiltroStatus] = useState('')
  const [filtroMaquina, setFiltroMaquina] = useState('')
  const [visualizacao, setVisualizacao] = useState<'maquina' | 'sequencia'>('maquina')
  const [modal, setModal] = useState<{ tipo: 'detalhes' | 'interrupcoes' | 'finalizar' | 'tempo-real'; ordem: Ordem } | null>(null)
  const [salvandoModal, setSalvandoModal] = useState(false)
  const resumos = useConsulta<Pagina<Resumo>>(`${API}/resumos?pagina=${paginaPlanos}`, revisaoResumos)
  const aprovado = resumos?.dados?.itens.find(item => item.id_aprovacao === idSelecionado) ?? resumos?.dados?.itens[0]
  const parametros = new URLSearchParams({ pagina: String(paginaOrdens) })
  if (filtroStatus) parametros.set('status_ordem', filtroStatus)
  if (filtroMaquina === SEM_MAQUINA) parametros.set('sem_maquina', 'true')
  else if (filtroMaquina) parametros.set('maquina_id', filtroMaquina)
  const sequencia = useConsulta<Pagina<Ordem>>(
    aprovado ? `${API}/${aprovado.id_aprovacao}/itens?${parametros}` : null, revisao,
  )
  const indicadores = useConsulta<Indicadores>(aprovado ? `${API}/${aprovado.id_aprovacao}/indicadores` : null, revisao, 'Não foi possível atualizar os indicadores.')
  const ordens = sequencia?.dados?.itens ?? []
  const grupos = [...new Set(ordens.map(o => o.maquina_id ?? SEM_MAQUINA))].map(id => ({ id, ordens: ordens.filter(o => (o.maquina_id ?? SEM_MAQUINA) === id) }))
  const bloqueado = ocupado !== null || salvandoModal

  function limparFiltros() {
    setFiltroStatus(''); setFiltroMaquina(''); setPaginaOrdens(1)
  }
  function atualizar() {
    setRevisaoResumos(valor => valor + 1)
    setRevisao(valor => valor + 1)
    setPaginaOrdens(1)
  }
  async function executar(ordem: Ordem, acao: 'iniciar' | 'finalizar') {
    if (!podeIniciar || ocupado !== null || !aprovado) return
    setOcupado(ordem.ordem_id)
    setModal(null)
    try {
      const resposta = await apiFetch(`${API_BASE_URL}/ordens-producao/${ordem.ordem_id}/${acao}`, {
        method: 'POST',
        credentials: 'include',
        ...(acao === 'iniciar' ? {
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ programacao: {
            aprovacao_id: aprovado.id_aprovacao, posicao: ordem.posicao, maquina_id: ordem.maquina_id,
          } }),
        } : {}),
      })
      if (!resposta.ok) {
        const dados = await resposta.json().catch(() => null) as { detail?: unknown } | null
        if (resposta.status === 409) { setPaginaOrdens(1); setRevisao(v => v + 1) }
        throw new Error(typeof dados?.detail === 'string' ? dados.detail : `Não foi possível ${acao} a ordem.`)
      }
      if (filtroStatus) setPaginaOrdens(1)
      setRevisao(v => v + 1)
      notificar('success', `${ordem.codigo_ordem}: ${acao === 'iniciar' ? 'produção iniciada' : 'produção finalizada'} com sucesso.`)
    } catch (erro) {
      notificar('error', erro instanceof Error ? erro.message : `Não foi possível ${acao} a ordem.`)
    } finally {
      setOcupado(null)
    }
  }

  function renderOrdem(item: Ordem) {
    return <li key={item.ordem_id} value={item.posicao} data-posicao={item.posicao} data-cy="ordem-aprovada" className="rounded-xl border border-slate-200 bg-white p-3 text-sm">
      <div className="flex flex-wrap items-start gap-3">
        <span data-cy="posicao-ordem" className="rounded-md bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-600">{item.posicao}º</span>
        <div className="min-w-0 flex-1"><strong data-cy="ordem-sequenciada" className="text-slate-950">{item.codigo_ordem}</strong>
          <p className="mt-0.5 break-words text-sm text-slate-700">{item.nome_produto}</p>
          <p className="mt-1 text-xs text-slate-500">{Number(item.quantidade).toLocaleString('pt-BR', { maximumFractionDigits: 3 })} {item.unidade} · {item.duracao_estimada_minutos == null ? 'Duração não definida' : `${item.duracao_estimada_minutos} min`}</p>
          {(podeRegistrarTempo(item) || item.tempo_real_execucao_minutos != null) && <p data-cy="tempo-real-valor" className="mt-1 text-xs text-slate-600">Tempo real: <span className="font-semibold">{tempoFormatado(item.tempo_real_execucao_minutos)}</span></p>}
          {podeIniciar && item.status_ordem === 'PENDENTE' && <p data-cy="tempo-real-orientacao" className="mt-1 text-xs text-slate-600">A ordem ainda não foi iniciada. Inicie a execução para registrar o tempo real.</p>}
          {visualizacao === 'sequencia' && <p className="mt-1 text-xs text-slate-600">{nomeMaquina(item)}</p>}
        </div>
        <span data-cy="status-ordem" className={`rounded-md px-2 py-1 text-xs font-medium ${statusCor[item.status_ordem] ?? 'bg-slate-100 text-slate-700'}`}>{STATUS[item.status_ordem] ?? item.status_ordem}</span>
      </div>
      {(item.iniciado_em || item.concluido_em) && <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
        {item.iniciado_em && <span>Iniciada em {dataHora(item.iniciado_em)}</span>}{item.concluido_em && <span>Concluída em {dataHora(item.concluido_em)}</span>}
      </div>}
      <div className="mt-3 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
        <button type="button" className={botao} disabled={bloqueado} data-cy="detalhes-ordem" onClick={() => setModal({ tipo: 'detalhes', ordem: item })}>Ver detalhes</button>
        {podeIniciar && item.iniciado_em && <button type="button" className={botao} disabled={bloqueado} onClick={() => setModal({ tipo: 'interrupcoes', ordem: item })}>{item.status_ordem === 'EM_EXECUCAO' ? 'Registrar interrupção' : 'Ver interrupções'}</button>}
        {podeIniciar && podeRegistrarTempo(item) && <button type="button" className={botao} disabled={bloqueado} data-cy="registrar-tempo-real" onClick={() => setModal({ tipo: 'tempo-real', ordem: item })}>{item.tempo_real_execucao_minutos == null ? 'Registrar tempo real' : 'Editar tempo real'}</button>}
        {podeIniciar && item.status_ordem === 'PENDENTE' && <button type="button" data-cy="iniciar-ordem" disabled={bloqueado} onClick={() => void executar(item, 'iniciar')} className="rounded-lg bg-blue-600 px-3 py-2 font-semibold text-white hover:bg-blue-700 disabled:opacity-50">{ocupado === item.ordem_id ? 'Iniciando…' : 'Iniciar ordem'}</button>}
        {podeIniciar && item.status_ordem === 'EM_EXECUCAO' && <button type="button" data-cy="finalizar-ordem" disabled={bloqueado} onClick={() => setModal({ tipo: 'finalizar', ordem: item })} className="rounded-lg bg-emerald-700 px-3 py-2 font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">{ocupado === item.ordem_id ? 'Finalizando…' : 'Finalizar ordem'}</button>}
      </div>
    </li>
  }

  return (
    <div className="space-y-4">
      <section aria-labelledby="titulo-aprovados" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="titulo-aprovados" className="text-lg font-semibold text-slate-900">Planejamentos aprovados</h2>
          <button type="button" onClick={atualizar} disabled={bloqueado} data-cy="atualizar-sequencia" className={botao}>Atualizar sequência</button>
        </div>
        {resumos?.erro ? <p role="alert" className="mt-3 text-sm text-red-800">{resumos.erro}</p>
          : !resumos?.dados ? <p role="status" className="mt-3 text-sm text-slate-600">Carregando planejamentos…</p>
          : !aprovado ? <p role="status" className="mt-3 text-sm text-slate-600">Não existe uma sequência aprovada disponível. Aguarde a aprovação pelo Planejador.</p>
          : <>
            <label className="mt-4 block text-sm font-semibold text-slate-700">Planejamento aprovado
              <select value={aprovado.id_aprovacao} data-cy="selecionar-aprovacao" disabled={bloqueado} onChange={e => { setIdSelecionado(e.target.value); limparFiltros() }} className={campo}>
                {resumos.dados.itens.map(item => <option key={item.id_aprovacao} value={item.id_aprovacao}>{item.nome} · {TIPOS[item.origem]} · {dataHora(item.aprovado_em)}</option>)}
              </select>
            </label>
            <Paginacao pagina={paginaPlanos} total={resumos.dados.total_paginas} nome="planejamentos" mudar={p => { setPaginaPlanos(p); setIdSelecionado(null); limparFiltros() }} />
          </>}
      </section>
      {aprovado && <>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {([['Total de ordens', indicadores?.dados?.total, 'text-slate-900', 'Todas as ordens deste planejamento aprovado.'],
            ['Pendentes', indicadores?.dados ? indicadores.dados.estados.PENDENTE ?? 0 : undefined, 'text-blue-700', 'Ordens ainda não iniciadas.'],
            ['Em execução', indicadores?.dados ? indicadores.dados.estados.EM_EXECUCAO ?? 0 : undefined, 'text-amber-700', 'Ordens iniciadas e ainda não finalizadas.'],
            ['Concluídas', indicadores?.dados ? indicadores.dados.estados.CONCLUIDA ?? 0 : undefined, 'text-emerald-700', 'Ordens finalizadas.']] as const).map(([titulo, valor, cor, ajuda]) =>
            <section key={titulo} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><div className="flex items-center gap-1 text-sm text-slate-500">{titulo}<HelpTip titulo={titulo} texto={ajuda} /></div><p data-cy={`indicador-${titulo === 'Total de ordens' ? 'total' : titulo === 'Pendentes' ? 'pendentes' : titulo === 'Em execução' ? 'execucao' : 'concluidas'}`} className={`mt-2 sf-metrica font-bold ${cor}`}>{valor ?? '—'}</p></section>)}
        </div>
        {indicadores?.erro && <p className="text-sm text-red-700">{indicadores.erro}</p>}
        <article data-cy="planejamento-aprovado" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-semibold text-slate-950">{aprovado.nome}</h3><p className="text-xs text-slate-500">{TIPOS[aprovado.origem]} · {dataHora(aprovado.aprovado_em)}</p></div><span className="rounded-md bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-800">Aprovado</span></div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="text-sm font-medium text-slate-700">Máquina<select className={campo} value={filtroMaquina} disabled={bloqueado || !indicadores?.dados} data-cy="filtro-maquina-execucao" onChange={e => { setFiltroMaquina(e.target.value); setPaginaOrdens(1) }}><option value="">Todas as máquinas</option>{indicadores?.dados?.maquinas.map(m => <option key={m.maquina_id ?? SEM_MAQUINA} value={m.maquina_id ?? SEM_MAQUINA}>{m.codigo ? `${m.codigo} — ${m.nome}` : 'Sem máquina registrada'}</option>)}</select></label>
            <label className="text-sm font-medium text-slate-700">Status<select className={campo} value={filtroStatus} disabled={bloqueado} data-cy="filtro-status-execucao" onChange={e => { setFiltroStatus(e.target.value); setPaginaOrdens(1) }}><option value="">Todos os status</option>{Object.entries(STATUS).map(([valor, nome]) => <option key={valor} value={valor}>{nome}</option>)}</select></label>
            <label className="text-sm font-medium text-slate-700">Visualização<select className={campo} value={visualizacao} data-cy="visualizacao-execucao" onChange={e => setVisualizacao(e.target.value === 'sequencia' ? 'sequencia' : 'maquina')}><option value="maquina">Por máquina</option><option value="sequencia">Sequência aprovada</option></select></label>
          </div>
          {sequencia?.erro ? <p role="alert" className="mt-3 text-sm text-red-800">{sequencia.erro}</p>
            : !sequencia?.dados ? <p role="status" className="mt-4 text-sm text-slate-600">Carregando ordens…</p>
            : <>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2"><p className="text-sm text-slate-600" aria-live="polite" data-cy="resumo-sequencia">{sequencia.dados.total} ordens · Página {sequencia.dados.pagina} de {Math.max(1, sequencia.dados.total_paginas)}</p>{(filtroStatus || filtroMaquina) && <button className={botao} onClick={limparFiltros}>Limpar filtros</button>}</div>
              {ordens.length === 0 ? <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Nenhuma ordem corresponde aos filtros nesta página. Use Limpar filtros.</p> : visualizacao === 'sequencia' ? <ol className="mt-3 space-y-2" aria-label="Sequência de execução">{ordens.map(renderOrdem)}</ol> :
                <div className="mt-4 grid gap-3 xl:grid-cols-2">{grupos.map(grupo => <section key={grupo.id} className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-3"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h4 className="text-sm font-semibold text-slate-900">{nomeMaquina(grupo.ordens[0])}</h4><span className="text-xs text-slate-500">{grupo.ordens.length} nesta página</span></div><ol className="space-y-2" aria-label={`Fila de ${nomeMaquina(grupo.ordens[0])}`}>{grupo.ordens.map(renderOrdem)}</ol></section>)}</div>}
              <Paginacao pagina={paginaOrdens} total={sequencia.dados.total_paginas} nome="ordens" mudar={setPaginaOrdens} />
              {visualizacao === 'maquina' && sequencia.dados.total_paginas > 1 && <p className="mt-3 text-xs text-slate-500">As filas mostram as ordens da página atual. Filtre por máquina para consultar sua fila em todas as páginas.</p>}
            </>}
        </article>
      </>}
      {modal && <FormDialog titulo={modal.tipo === 'detalhes' ? 'Detalhes da ordem' : modal.tipo === 'interrupcoes' ? 'Interrupções da ordem' : modal.tipo === 'tempo-real' ? (modal.ordem.tempo_real_execucao_minutos == null ? 'Registrar tempo real' : 'Editar tempo real') : 'Confirmar finalização'} descricao={modal.ordem.codigo_ordem} bloqueado={bloqueado} onClose={() => setModal(null)}>
        {modal.tipo === 'tempo-real' ? <TempoRealOrdem ordem={modal.ordem} onSalvando={setSalvandoModal} onCancelar={() => setModal(null)} onConcluir={() => { setModal(null); setRevisao(v => v + 1); notificar('success', 'Tempo real de execução salvo com sucesso.', 'tempo-real-sucesso') }} onConflito={mensagem => { setModal(null); setPaginaOrdens(1); setRevisao(v => v + 1); notificar('warning', mensagem, 'tempo-real-conflito') }} /> : modal.tipo === 'interrupcoes' ? <InterrupcoesOrdem ordem={modal.ordem} onSalvando={setSalvandoModal} onConflito={mensagem => { setModal(null); setPaginaOrdens(1); setRevisao(v => v + 1); notificar('warning', mensagem, 'interrupcao-conflito') }} /> : modal.tipo === 'finalizar' ? <div className="space-y-4"><p className="text-sm text-slate-700">Confirma a conclusão da ordem {modal.ordem.codigo_ordem}? O sistema registrará o horário de término.</p><div className="flex justify-end gap-2"><button type="button" className={botao} onClick={() => setModal(null)}>Cancelar</button><button type="button" data-cy="confirmar-finalizacao" className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white" onClick={() => void executar(modal.ordem, 'finalizar')}>Confirmar finalização</button></div></div> :
          <div className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{modal.ordem.codigo_produto} — {modal.ordem.nome_produto}</p><span className={`rounded-md px-2 py-1 text-xs font-medium ${statusCor[modal.ordem.status_ordem] ?? 'bg-slate-100 text-slate-700'}`}>{STATUS[modal.ordem.status_ordem] ?? modal.ordem.status_ordem}</span></div><dl className="grid grid-cols-2 gap-3 text-sm">{[
            ['Máquina', nomeMaquina(modal.ordem)], ['Quantidade', `${Number(modal.ordem.quantidade).toLocaleString('pt-BR', { maximumFractionDigits: 3 })} ${modal.ordem.unidade}`], ['Prazo', prazoFormatado(modal.ordem.prazo)], ['Prioridade', modal.ordem.prioridade ?? 'Não definida'], ['Duração estimada', modal.ordem.duracao_estimada_minutos == null ? 'Não definida' : `${modal.ordem.duracao_estimada_minutos} min`], ['Tempo real de execução', tempoFormatado(modal.ordem.tempo_real_execucao_minutos)], ['Posição aprovada', `${modal.ordem.posicao}º`], ['Início registrado', dataHora(modal.ordem.iniciado_em)], ['Conclusão registrada', dataHora(modal.ordem.concluido_em)],
          ].map(([titulo, valor]) => <div key={titulo} className="rounded-lg border border-slate-200 bg-slate-50 p-3"><dt className="text-xs text-slate-500">{titulo}</dt><dd className="mt-1 break-words font-medium text-slate-800">{valor}</dd></div>)}</dl></div>}
      </FormDialog>}
    </div>
  )
}
