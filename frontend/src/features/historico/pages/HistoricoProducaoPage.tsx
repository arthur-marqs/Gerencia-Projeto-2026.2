import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import FormDialog from '../../../components/ui/FormDialog'
import { API_BASE_URL } from '../../../lib/apiConfig'
import { apiFetch } from '../../../lib/apiFetch'

type Ordem = {
  id_ordem: string; codigo: string; produto_codigo: string; produto_nome: string
  produto_unidade: string; quantidade: string; maquina_codigo: string | null
  maquina_nome: string | null; prazo: string | null; prioridade: string | null
  iniciado_em: string | null; concluido_em: string | null
  duracao_estimada_minutos: number | null; tempo_real_execucao_minutos: string | null
}
type Detalhe = Ordem & {
  interrupcoes: { id_interrupcao: string; motivo: string; registrado_em: string }[]
}
type Pagina = { itens: Ordem[]; total: number; total_paginas: number }
const botao = 'rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50'
const numero = (valor: string | number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 }).format(Number(valor))
const minutos = (valor: string | number | null) => valor === null ? 'Indisponível' : `${numero(valor)} min`
const instante = (valor: string | null) => valor ? new Date(valor).toLocaleString('pt-BR') : 'Indisponível'
const data = (valor: string | null) => valor ? valor.split('-').reverse().join('/') : 'Indisponível'
const maquina = (ordem: Ordem) => ordem.maquina_codigo ? `${ordem.maquina_codigo} — ${ordem.maquina_nome}` : 'Indisponível'

function DetalhesOrdem({ id, onClose }: { id: string; onClose: () => void }) {
  const [detalhe, setDetalhe] = useState<Detalhe | null>(null)
  const [erro, setErro] = useState('')
  const [tentativa, setTentativa] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    async function carregar() {
      try {
        const resposta = await apiFetch(`${API_BASE_URL}/historico-producao/${id}`, { credentials: 'include', signal: controller.signal })
        if (!resposta.ok) throw new Error('Não foi possível consultar os detalhes da ordem.')
        const dados: Detalhe = await resposta.json()
        if (!controller.signal.aborted) setDetalhe(dados)
      } catch {
        if (!controller.signal.aborted) setErro('Não foi possível consultar os detalhes da ordem. Tente novamente.')
      }
    }
    void carregar()
    return () => controller.abort()
  }, [id, tentativa])
  const campos = detalhe ? [
    ['Código da ordem', detalhe.codigo],
    ['Produto', `${detalhe.produto_codigo} — ${detalhe.produto_nome}`],
    ['Quantidade planejada', `${numero(detalhe.quantidade)} ${detalhe.produto_unidade}`],
    ['Máquina utilizada', maquina(detalhe)],
    ['Prazo de produção', data(detalhe.prazo)],
    ['Prioridade', detalhe.prioridade ?? 'Indisponível'],
    ['Data e horário de início', instante(detalhe.iniciado_em)],
    ['Data e horário de conclusão', instante(detalhe.concluido_em)],
    ['Duração estimada', minutos(detalhe.duracao_estimada_minutos)],
    ['Tempo real de fabricação', detalhe.tempo_real_execucao_minutos === null ? 'Tempo real ainda não registrado.' : minutos(detalhe.tempo_real_execucao_minutos)],
  ] : []
  return <FormDialog titulo={detalhe ? `Detalhes da ordem ${detalhe.codigo}` : 'Detalhes da ordem'} descricao="Consulta dos dados registrados durante a fabricação." largo onClose={onClose}>
    {erro ? <div role="alert"><p className="text-sm text-red-700">{erro}</p><button className={`${botao} mt-3`} onClick={() => { setErro(''); setTentativa(tentativa + 1) }}>Tentar novamente</button></div> : !detalhe ? <p role="status">Carregando detalhes...</p> : <>
      <dl data-cy="historico-detalhes" className="grid gap-5 text-sm sm:grid-cols-2">
        {campos.map(([titulo, valor]) => <div key={titulo} className="min-w-0"><dt className="text-slate-500">{titulo}</dt><dd className="mt-1 break-words font-medium text-slate-900">{valor}</dd></div>)}
      </dl>
      <section className="mt-6 border-t border-slate-200 pt-5" aria-label="Interrupções registradas">
        <h3 className="text-lg font-semibold">Interrupções registradas</h3>
        {detalhe.interrupcoes.length ? <ol className="mt-3 space-y-3">{detalhe.interrupcoes.map(interrupcao => <li key={interrupcao.id_interrupcao} className="rounded-lg bg-slate-50 p-3 text-sm">
          <p className="text-xs text-slate-500">{instante(interrupcao.registrado_em)}</p>
          <p className="mt-1 whitespace-pre-wrap break-words">{interrupcao.motivo}</p>
        </li>)}</ol> : <p className="mt-2 text-sm text-slate-500">Nenhuma interrupção registrada.</p>}
      </section>
    </>}
    <div className="mt-6 flex justify-end"><button className={botao} onClick={onClose}>Fechar</button></div>
  </FormDialog>
}

export default function HistoricoProducaoPage() {
  const [busca, setBusca] = useState('')
  const [consulta, setConsulta] = useState({ codigo: '', pagina: 1, tentativa: 0 })
  const [resultado, setResultado] = useState<Pagina | null>(null)
  const [erro, setErro] = useState('')
  const [selecionada, setSelecionada] = useState<string | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    async function carregar() {
      try {
        const parametros = new URLSearchParams({ codigo: consulta.codigo, pagina: String(consulta.pagina) })
        const resposta = await apiFetch(`${API_BASE_URL}/historico-producao?${parametros}`, { credentials: 'include', signal: controller.signal })
        if (!resposta.ok) throw new Error('Falha ao carregar histórico')
        const dados: Pagina = await resposta.json()
        if (!controller.signal.aborted) setResultado(dados)
      } catch {
        if (!controller.signal.aborted) setErro('Não foi possível carregar o histórico da produção. Tente novamente.')
      }
    }
    void carregar()
    return () => controller.abort()
  }, [consulta])
  function consultar(codigo: string, pagina = 1) {
    setResultado(null)
    setErro('')
    setConsulta({ codigo, pagina, tentativa: consulta.tentativa + 1 })
  }
  function buscar(event: FormEvent) { event.preventDefault(); consultar(busca.trim()) }
  return <main className="min-w-0 px-4 py-5 pt-[100px] sm:px-6 lg:px-7 xl:px-8">
    <div className="mx-auto max-w-[1500px] space-y-6">
      <div><h1 className="text-2xl font-bold text-slate-950 sm:text-[28px]">Histórico da Produção</h1><p className="mt-2 text-sm text-slate-600">Consulte as ordens concluídas e acompanhe os resultados da fabricação.</p></div>
      <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6" aria-label="Ordens concluídas">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-semibold">Ordens concluídas</h2><p className="mt-1 text-sm text-slate-500">Informações disponíveis somente para consulta.</p></div><button className={botao} onClick={() => consultar(consulta.codigo, consulta.pagina)}>Atualizar histórico</button></div>
        <form className="mt-5 flex flex-wrap items-end gap-3" onSubmit={buscar} role="search">
          <div className="w-full sm:w-80"><label htmlFor="historico-busca" className="mb-1.5 block text-sm font-medium">Código da ordem</label><input id="historico-busca" data-cy="historico-busca" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder="Buscar pelo código da ordem..." maxLength={50} value={busca} onChange={event => setBusca(event.target.value)} /></div>
          <button className={botao} type="submit">Buscar</button>
          {consulta.codigo && <button type="button" className={botao} onClick={() => { setBusca(''); consultar('') }}>Limpar busca</button>}
        </form>
        {erro ? <p role="alert" className="mt-5 text-sm text-red-700">{erro}</p> : !resultado ? <p role="status" className="py-10 text-center text-sm text-slate-500">Carregando histórico...</p> : !resultado.itens.length ? <p role="status" data-cy="historico-vazio" className="py-10 text-center text-sm text-slate-500">{consulta.codigo ? 'Nenhuma ordem concluída encontrada para o código informado.' : 'Não existem registros disponíveis no histórico da produção.'}</p> : <>
          <div className="mt-5 overflow-x-auto"><table className="w-full min-w-[1000px] text-left text-sm"><thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600"><tr>{['Código', 'Produto / quantidade planejada', 'Máquina', 'Prazo / prioridade', 'Início', 'Conclusão', 'Duração estimada', 'Tempo real', 'Detalhes'].map(titulo => <th scope="col" className="px-3 py-3 font-medium" key={titulo}>{titulo}</th>)}</tr></thead>
            <tbody>{resultado.itens.map(ordem => <tr key={ordem.id_ordem} data-cy="historico-ordem" className="border-b border-slate-100 align-top hover:bg-slate-50/70">
              <td className="px-3 py-4 font-semibold">{ordem.codigo}</td>
              <td className="px-3 py-4"><p>{ordem.produto_codigo} — {ordem.produto_nome}</p><p className="mt-1 text-xs text-slate-500">{numero(ordem.quantidade)} {ordem.produto_unidade}</p></td>
              <td className="px-3 py-4">{maquina(ordem)}</td><td className="px-3 py-4"><p>{data(ordem.prazo)}</p><p className="mt-1 text-xs text-slate-500">{ordem.prioridade ?? 'Indisponível'}</p></td>
              <td className="px-3 py-4">{instante(ordem.iniciado_em)}</td><td className="px-3 py-4">{instante(ordem.concluido_em)}</td>
              <td className="px-3 py-4">{minutos(ordem.duracao_estimada_minutos)}</td><td className="px-3 py-4">{ordem.tempo_real_execucao_minutos === null ? 'Ainda não registrado' : minutos(ordem.tempo_real_execucao_minutos)}</td>
              <td className="px-3 py-4"><button className="font-medium text-blue-700 hover:underline" aria-label={`Ver detalhes da ordem ${ordem.codigo}`} onClick={() => setSelecionada(ordem.id_ordem)}>Ver detalhes</button></td>
            </tr>)}</tbody>
          </table></div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500"><p>{resultado.total} ordem(ns) concluída(s).</p><div className="flex items-center gap-2"><button className={botao} disabled={consulta.pagina <= 1} onClick={() => consultar(consulta.codigo, consulta.pagina - 1)}>Anterior</button><span>Página {consulta.pagina} de {resultado.total_paginas}</span><button className={botao} disabled={consulta.pagina >= resultado.total_paginas} onClick={() => consultar(consulta.codigo, consulta.pagina + 1)}>Próxima</button></div></div>
        </>}
      </section>
    </div>
    {selecionada && <DetalhesOrdem key={selecionada} id={selecionada} onClose={() => setSelecionada(null)} />}
  </main>
}
