import { API_BASE_URL } from '../../../lib/apiConfig'
import { useEffect, useState } from 'react'
import { apiFetch } from '../../../lib/apiFetch'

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
  ordem_id: string; codigo_ordem: string; posicao: number; codigo_maquina: string | null; status_ordem: string; iniciado_em: string | null; concluido_em: string | null
}

function useConsulta<T>(url: string | null, revisao: number) {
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
        if (!controle.signal.aborted) setResultado({ chave, erro: 'Não foi possível consultar a sequência aprovada. Tente atualizar novamente.' })
      }
    }
    void consultar()
    return () => controle.abort()
  }, [url, chave])
  return resultado?.chave === chave ? resultado : null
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
  const [iniciandoId, setIniciandoId] = useState<string | null>(null)
  const [erroInicio, setErroInicio] = useState('')
  const [finalizandoId, setFinalizandoId] = useState<string | null>(null)
  const [erroFinalizacao, setErroFinalizacao] = useState('')
  const [paginaPlanos, setPaginaPlanos] = useState(1)
  const [idSelecionado, setIdSelecionado] = useState<string | null>(null)
  const [paginaOrdens, setPaginaOrdens] = useState(1)
  const resumos = useConsulta<Pagina<Resumo>>(`${API}/resumos?pagina=${paginaPlanos}`, revisao)
  const aprovado = resumos?.dados?.itens.find(item => item.id_aprovacao === idSelecionado) ?? resumos?.dados?.itens[0]
  const sequencia = useConsulta<Pagina<Ordem>>(
    aprovado ? `${API}/${aprovado.id_aprovacao}/itens?pagina=${paginaOrdens}` : null, revisao,
  )

  function atualizar() {
    setPaginaPlanos(1)
    setIdSelecionado(null)
    setPaginaOrdens(1)
    setRevisao(valor => valor + 1)
  }

  async function iniciarOrdem(ordemId: string) {
    setIniciandoId(ordemId)
    setErroInicio('')
    try {
      const resposta = await apiFetch(
        `${API_BASE_URL}/ordens-producao/${ordemId}/iniciar`,
        { method: 'POST', credentials: 'include' },
      )
      if (!resposta.ok) {
        const dados = await resposta.json().catch(() => null) as { detail?: unknown } | null
        throw new Error(
          typeof dados?.detail === 'string'
            ? dados.detail
            : 'Não foi possível iniciar a ordem.'
        )
      }
      setRevisao(valor => valor + 1)
    } catch (erro) {
      setErroInicio(erro instanceof Error ? erro.message : 'Falha ao iniciar a ordem.')
    } finally {
      setIniciandoId(null)
    }
  }


  async function finalizarOrdem(ordemId: string) {
    setFinalizandoId(ordemId)
    setErroFinalizacao('')
    try {
      const resposta = await apiFetch(
        `${API_BASE_URL}/ordens-producao/${ordemId}/finalizar`,
        { method: 'POST', credentials: 'include' },
      )
      if (!resposta.ok) {
        const dados = await resposta.json().catch(() => null) as { detail?: unknown } | null
        if (resposta.status === 409) {
          setRevisao(valor => valor + 1)
        }
        throw new Error(
          typeof dados?.detail === 'string'
            ? dados.detail
            : '\u004e\u00e3o foi poss\u00edvel finalizar a ordem.'
        )
      }
      setRevisao(valor => valor + 1)
    } catch (erro) {
      setErroFinalizacao(erro instanceof Error ? erro.message : 'Falha ao finalizar a ordem.')
    } finally {
      setFinalizandoId(null)
    }
  }

  return (
    <section aria-labelledby="titulo-aprovados" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="titulo-aprovados" className="text-lg font-semibold text-slate-900">Planejamentos aprovados</h2>
        <button type="button" onClick={atualizar} data-cy="atualizar-sequencia"
          className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Atualizar sequência</button>
      </div>
      {resumos?.erro ? <p role="alert" className="mt-3 text-red-800">{resumos.erro}</p>
        : !resumos?.dados ? <p role="status" className="mt-3 text-slate-600">Carregando planejamentos…</p>
          : !aprovado ? <p role="status" className="mt-3 text-slate-600">Não existe uma sequência aprovada disponível.</p>
            : <>
              <label className="mt-4 block text-sm font-semibold text-slate-700">
                Planejamento aprovado
                <select value={aprovado.id_aprovacao} data-cy="selecionar-aprovacao"
                  onChange={evento => { setIdSelecionado(evento.target.value); setPaginaOrdens(1) }}
                  className="mt-2 block w-full rounded-lg border border-slate-300 bg-white p-3">
                  {resumos.dados.itens.map(item => <option key={item.id_aprovacao} value={item.id_aprovacao}>
                    {item.nome} · {TIPOS[item.origem]} · {new Date(item.aprovado_em).toLocaleString('pt-BR')}
                  </option>)}
                </select>
              </label>
              <Paginacao pagina={paginaPlanos} total={resumos.dados.total_paginas} nome="planejamentos" mudar={pagina => {
                setPaginaPlanos(pagina); setIdSelecionado(null); setPaginaOrdens(1)
              }} />
              <article data-cy="planejamento-aprovado" className="mt-5 rounded-xl bg-slate-50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold text-slate-900">{aprovado.nome}</h3>
                  <span className="rounded-md bg-green-100 px-2 py-1 text-xs font-semibold text-green-800">Aprovado</span>
                </div>
                <p className="mt-1 text-sm text-slate-600">{TIPOS[aprovado.origem]} · {new Date(aprovado.aprovado_em).toLocaleString('pt-BR')}</p>
                {sequencia?.erro ? <p role="alert" className="mt-3 text-red-800">{sequencia.erro}</p>
                  : !sequencia?.dados ? <p role="status" className="mt-3 text-slate-600">Carregando ordens…</p>
                    : <>
                      <p className="mt-3 text-sm text-slate-600" aria-live="polite" data-cy="resumo-sequencia">
                        {sequencia.dados.total} ordens · Página {sequencia.dados.pagina} de {Math.max(1, sequencia.dados.total_paginas)}
                      </p>
                      {erroInicio && <p role="alert" className="mt-3 text-sm text-red-800">{erroInicio}</p>}
                      {erroFinalizacao && <p role="alert" className="mt-3 text-sm text-red-800">{erroFinalizacao}</p>}
                      <ol className="mt-3 space-y-2" aria-label="Sequência de execução" start={(paginaOrdens - 1) * 50 + 1}>
                        {sequencia.dados.itens.map(item => <li key={item.ordem_id} value={item.posicao} data-cy="ordem-aprovada"
                          className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white p-3 text-sm">
                          <span data-cy="posicao-ordem" className="rounded-md bg-slate-100 px-2 py-1 text-slate-700">{item.posicao}º</span>
                          <strong data-cy="ordem-sequenciada" className="text-slate-900">{item.codigo_ordem}</strong>
                          <span className="text-slate-600">{item.codigo_maquina ?? 'Sem máquina atribuída'}</span>
                          <span data-cy="status-ordem" className="rounded-md bg-blue-50 px-2 py-1 text-blue-800">
                            {STATUS[item.status_ordem] ?? item.status_ordem}
                          </span>
                          {item.iniciado_em && (
                            <span className="text-xs text-slate-500">
                              Iniciada em {new Date(item.iniciado_em).toLocaleString('pt-BR')}
                            </span>
                          )}
                          {item.concluido_em && (
                            <span className="text-xs text-slate-500">
                              {'\u0043onclu\u00edda em '}
                              {new Date(item.concluido_em).toLocaleString('pt-BR')}
                            </span>
                          )}
                          {podeIniciar && item.status_ordem === 'PENDENTE' && (
                            <button
                              type="button"
                              data-cy="iniciar-ordem"
                              disabled={iniciandoId !== null || finalizandoId !== null}
                              onClick={() => void iniciarOrdem(item.ordem_id)}
                              className="rounded-lg bg-blue-700 px-3 py-2 font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {iniciandoId === item.ordem_id ? 'Iniciando...' : 'Iniciar ordem'}
                            </button>
                          )}
                          {podeIniciar && item.status_ordem === 'EM_EXECUCAO' && (
                            <button
                              type="button"
                              data-cy="finalizar-ordem"
                              disabled={iniciandoId !== null || finalizandoId !== null}
                              onClick={() => void finalizarOrdem(item.ordem_id)}
                              className="rounded-lg bg-green-700 px-3 py-2 font-semibold text-white hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {finalizandoId === item.ordem_id ? 'Finalizando...' : 'Finalizar ordem'}
                            </button>
                          )}
                        </li>)}
                      </ol>
                      <Paginacao pagina={paginaOrdens} total={sequencia.dados.total_paginas} nome="ordens" mudar={setPaginaOrdens} />
                    </>}
              </article>
            </>}
    </section>
  )
}
