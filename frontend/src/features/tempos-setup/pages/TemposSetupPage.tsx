import { API_BASE_URL } from '../../../lib/apiConfig'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { apiFetch } from '../../../lib/apiFetch'

import FormDialog from '../../../components/ui/FormDialog'
import HelpTip from '../../../components/ui/HelpTip'
import { notificar } from '../../../lib/notificacoes'

type Familia = {
  id: string
  code: string
  name: string
}

type TempoSetup = {
  id_tempo_setup: string
  familia_origem: Familia
  familia_destino: Familia
  tempo_setup_minutos: number
  criado_em: string
  atualizado_em: string
}

type ErroApi = {
  detail?: string | Array<{ loc?: (string | number)[]; msg?: string }>
}

const FAMILIAS_API_URL = `${API_BASE_URL}/families`
const TEMPOS_SETUP_API_URL = `${API_BASE_URL}/tempos-setup`

async function lerErro(response: Response): Promise<string> {
  try {
    const body = await response.json() as ErroApi

    if (typeof body.detail === 'string') {
      return body.detail
    }

    if (Array.isArray(body.detail)) {
      const mensagens = body.detail
        .map((item) => item.msg)
        .filter((mensagem): mensagem is string => Boolean(mensagem))

      if (mensagens.length > 0) {
        return mensagens.join(' ')
      }
    }
  } catch {
    // Usa a mensagem padrão se a resposta não vier em JSON.
  }

  if (response.status === 401) return 'Sua sessão expirou. Entre novamente.'
  if (response.status === 403) return 'Somente o Planejador de Produção pode configurar tempos de setup.'
  if (response.status === 404) return 'Uma das famílias selecionadas não foi encontrada.'
  if (response.status === 409) return 'Já existe um tempo de setup configurado para essa combinação.'
  return 'Não foi possível concluir a operação. Tente novamente.'
}

type Props = {
  transicaoInicial: { origem: string; destino: string } | null
  abrirMatriz: () => void
}
const field = 'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100 disabled:bg-slate-100'
const primary = 'rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50'
const secondary = 'rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50'

function TemposSetupPage({ transicaoInicial, abrirMatriz }: Props) {
  const [familias, setFamilias] = useState<Familia[]>([])
  const [temposSetup, setTemposSetup] = useState<TempoSetup[]>([])
  const [familiaOrigemId, setFamiliaOrigemId] = useState(transicaoInicial?.origem ?? '')
  const [familiaDestinoId, setFamiliaDestinoId] = useState(transicaoInicial?.destino ?? '')
  const [tempoMinutos, setTempoMinutos] = useState('')
  const [carregando, setCarregando] = useState(true)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const [erroForm, setErroForm] = useState('')
  const [aberto, setAberto] = useState(Boolean(transicaoInicial))
  const [edicao, setEdicao] = useState<TempoSetup | null>(null)
  const [exclusao, setExclusao] = useState<TempoSetup | null>(null)
  const [busca, setBusca] = useState('')
  const [filtroOrigem, setFiltroOrigem] = useState('')
  const [filtroDestino, setFiltroDestino] = useState('')

  const carregarDados = useCallback(async () => {
    setCarregando(true)
    setErro('')
    try {
      const [f, t] = await Promise.all([
        apiFetch(FAMILIAS_API_URL, { credentials: 'include' }),
        apiFetch(TEMPOS_SETUP_API_URL, { credentials: 'include' }),
      ])
      if (!f.ok) throw new Error(await lerErro(f))
      if (!t.ok) throw new Error(await lerErro(t))
      setFamilias(await f.json() as Familia[])
      const tempos = await t.json() as TempoSetup[]
      setTemposSetup(tempos)
      return tempos
    } catch (cause) {
      setErro(cause instanceof Error ? cause.message : 'Não foi possível carregar os dados de setup.')
      return null
    } finally { setCarregando(false) }
  }, [])

  useEffect(() => {
    let ativo = true
    void Promise.resolve().then(carregarDados).then(tempos => {
      if (!ativo || !transicaoInicial || !tempos) return
      const existente = tempos.find(t => t.familia_origem.id === transicaoInicial.origem && t.familia_destino.id === transicaoInicial.destino)
      if (existente) {
        setEdicao(existente)
        setTempoMinutos(String(existente.tempo_setup_minutos))
      }
    })
    return () => { ativo = false }
  }, [carregarDados, transicaoInicial])

  function abrirFormulario(tempo: TempoSetup | null = null) {
    setEdicao(tempo)
    setFamiliaOrigemId(tempo?.familia_origem.id ?? '')
    setFamiliaDestinoId(tempo?.familia_destino.id ?? '')
    setTempoMinutos(tempo ? String(tempo.tempo_setup_minutos) : '')
    setErroForm('')
    setAberto(true)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setErroForm('')
    const minutos = Number(tempoMinutos)
    if (!familiaOrigemId || !familiaDestinoId || familiaOrigemId === familiaDestinoId) {
      setErroForm('Selecione duas famílias diferentes.'); return
    }
    if (!Number.isSafeInteger(minutos) || minutos <= 0 || minutos > 2_147_483_647) {
      setErroForm('O tempo de setup informado é inválido. Informe um número inteiro de minutos maior que zero.'); return
    }
    setSalvando(true)
    try {
      const response = await apiFetch(edicao ? `${TEMPOS_SETUP_API_URL}/${edicao.id_tempo_setup}` : TEMPOS_SETUP_API_URL, {
        method: edicao ? 'PUT' : 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(edicao ? { tempo_setup_minutos: minutos, atualizado_em: edicao.atualizado_em } : {
          familia_origem_id: familiaOrigemId, familia_destino_id: familiaDestinoId, tempo_setup_minutos: minutos,
        }),
      })
      if (!response.ok) throw new Error(await lerErro(response))
      setAberto(false)
      notificar('success', edicao ? 'Tempo de setup atualizado com sucesso.' : 'Tempo de setup cadastrado com sucesso.')
      await carregarDados()
    } catch (cause) {
      setErroForm(cause instanceof Error ? cause.message : 'Não foi possível salvar o tempo de setup.')
    } finally { setSalvando(false) }
  }

  async function excluir() {
    if (!exclusao) return
    setSalvando(true)
    setErroForm('')
    try {
      const response = await apiFetch(`${TEMPOS_SETUP_API_URL}/${exclusao.id_tempo_setup}?atualizado_em=${encodeURIComponent(exclusao.atualizado_em)}`, { method: 'DELETE', credentials: 'include' })
      if (!response.ok) throw new Error(await lerErro(response))
      setExclusao(null)
      notificar('success', 'Tempo de setup excluído com sucesso.')
      await carregarDados()
    } catch (cause) {
      setErroForm(cause instanceof Error ? cause.message : 'Não foi possível excluir o tempo de setup.')
    } finally { setSalvando(false) }
  }

  const familiasPorId = new Map(familias.map(f => [f.id, f]))
  temposSetup.forEach(t => {
    if (!familiasPorId.has(t.familia_origem.id)) familiasPorId.set(t.familia_origem.id, t.familia_origem)
    if (!familiasPorId.has(t.familia_destino.id)) familiasPorId.set(t.familia_destino.id, t.familia_destino)
  })
  const todasFamilias = [...familiasPorId.values()].sort((a,b) => a.code.localeCompare(b.code))
  const possiveis = todasFamilias.length * Math.max(0, todasFamilias.length - 1)
  const filtrados = temposSetup.filter(t => (!filtroOrigem || t.familia_origem.id === filtroOrigem) && (!filtroDestino || t.familia_destino.id === filtroDestino) &&
    `${t.familia_origem.code} ${t.familia_origem.name} ${t.familia_destino.code} ${t.familia_destino.name}`.toLocaleLowerCase('pt-BR').includes(busca.trim().toLocaleLowerCase('pt-BR')))
  const indicadores = [
    { titulo: 'Transições configuradas', valor: temposSetup.length, ajuda: 'Quantidade de trocas direcionais cadastradas.', cor: 'text-slate-900' },
    { titulo: 'Transições sem configuração', valor: Math.max(0, possiveis - temposSetup.length), ajuda: 'Combinações distintas sem tempo cadastrado. Nem todas são necessárias para todo planejamento.', cor: 'text-amber-700' },
    { titulo: 'Tempo médio', valor: temposSetup.length ? `${(temposSetup.reduce((s,t) => s + t.tempo_setup_minutos, 0) / temposSetup.length).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} min` : '—', ajuda: 'Média simples dos tempos cadastrados, sem considerar a frequência das trocas.', cor: 'text-blue-700' },
  ]
  return (
    <main className="px-4 py-5 pt-[100px] sm:px-6 lg:px-7 xl:px-8">
      <div className="mx-auto max-w-[1500px] space-y-6">
        <section className="flex flex-wrap items-center justify-between gap-4">
          <div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-blue-700">Configurações</p>
            <h1 className="text-2xl font-bold tracking-tight text-slate-950">Tempos de setup entre famílias</h1>
            <p className="mt-2 text-sm text-slate-500">Gerencie o tempo necessário para preparar a máquina ao trocar de família.</p></div>
          <div className="flex flex-wrap gap-2"><button type="button" className={secondary} onClick={abrirMatriz}>Ver matriz</button><button type="button" className={primary} disabled={carregando || Boolean(erro) || familias.length < 2} onClick={() => abrirFormulario()}>+ Novo tempo de setup</button></div>
        </section>
        <div className="grid gap-3 sm:grid-cols-3">{indicadores.map(i => <div key={i.titulo} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><div className="flex items-center gap-1 text-sm text-slate-500">{i.titulo}<HelpTip titulo={i.titulo} texto={i.ajuda}/></div><p className={`mt-2 sf-metrica font-bold ${i.cor}`}>{carregando || erro ? '—' : i.valor}</p></div>)}</div>
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold">Tempos cadastrados</h2><p className="mt-1 text-sm text-slate-500">A troca de A para B pode ter duração diferente da troca de B para A.</p></div><button type="button" className={secondary} disabled={carregando} onClick={() => void carregarDados()}>Atualizar lista</button></div>
          <div className="mt-4 grid gap-3 md:grid-cols-3"><input aria-label="Buscar transição" className={field} placeholder="Buscar por família..." value={busca} onChange={e => setBusca(e.target.value)}/><select aria-label="Filtrar origem" className={field} value={filtroOrigem} onChange={e => setFiltroOrigem(e.target.value)}><option value="">Todas as origens</option>{todasFamilias.map(f => <option key={f.id} value={f.id}>{f.code} — {f.name}</option>)}</select><select aria-label="Filtrar destino" className={field} value={filtroDestino} onChange={e => setFiltroDestino(e.target.value)}><option value="">Todos os destinos</option>{todasFamilias.map(f => <option key={f.id} value={f.id}>{f.code} — {f.name}</option>)}</select></div>
          {carregando ? <p className="py-10 text-center text-sm text-slate-500">Carregando configurações...</p> : erro ? <p role="alert" className="py-5 text-sm text-red-700">{erro}</p> : <>
            {familias.length < 2 && <p className="mt-4 text-sm text-amber-700">Cadastre pelo menos duas famílias para configurar novos tempos.</p>}
            {filtrados.length === 0 ? <p className="py-10 text-center text-sm text-slate-500">{temposSetup.length ? 'Nenhuma transição encontrada. Revise os filtros.' : 'Nenhum tempo de setup cadastrado. Use Novo tempo de setup ou configure uma célula na matriz.'}</p> : <div className="mt-5 overflow-x-auto [scrollbar-width:thin] [scrollbar-color:#cbd5e1_transparent]"><table className="w-full min-w-[560px] text-left text-sm"><thead><tr className="border-b border-slate-200 text-xs uppercase text-slate-500"><th className="px-3 py-3">Origem</th><th className="px-3 py-3">Destino</th><th className="px-3 py-3">Tempo</th><th className="px-3 py-3 text-right">Ações</th></tr></thead><tbody>{filtrados.map(t => <tr key={t.id_tempo_setup} className="border-b border-slate-100 last:border-0"><td className="px-3 py-4"><p className="font-semibold">{t.familia_origem.name}</p><p className="text-xs text-slate-500">{t.familia_origem.code}</p></td><td className="px-3 py-4"><p className="font-semibold">{t.familia_destino.name}</p><p className="text-xs text-slate-500">{t.familia_destino.code}</p></td><td className="px-3 py-4 font-semibold tabular-nums">{t.tempo_setup_minutos} min</td><td className="px-3 py-4 text-right"><div className="flex justify-end gap-2"><button type="button" className={secondary} onClick={() => abrirFormulario(t)}>Editar</button><button type="button" className="rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50" onClick={() => {setErroForm('');setExclusao(t)}}>Excluir</button></div></td></tr>)}</tbody></table></div>}
            <p className="mt-4 text-xs text-slate-500">Exibindo {filtrados.length} de {temposSetup.length} transições.</p>
          </>}
        </section>
        {aberto && <FormDialog titulo={edicao ? 'Editar tempo de setup' : 'Configurar tempo de setup'} descricao="Informe o tempo em minutos para uma troca direcionada entre famílias." bloqueado={salvando} onClose={() => setAberto(false)}>
          <form className="space-y-4" onSubmit={handleSubmit}>
            <div><div className="mb-1.5 flex items-center gap-1"><label htmlFor="familia-origem" className="text-sm font-medium">Família de origem *</label><HelpTip titulo="Origem" texto="Família produzida imediatamente antes da troca."/></div><select id="familia-origem" name="familia_origem_id" required className={field} disabled={carregando || salvando || Boolean(edicao)} value={familiaOrigemId} onChange={e => {setFamiliaOrigemId(e.target.value); if (e.target.value === familiaDestinoId) setFamiliaDestinoId('')}}><option value="">Selecione a família de origem</option>{todasFamilias.map(f => <option key={f.id} value={f.id}>{f.code} — {f.name}</option>)}</select></div>
            <div><div className="mb-1.5 flex items-center gap-1"><label htmlFor="familia-destino" className="text-sm font-medium">Família de destino *</label><HelpTip titulo="Destino" texto="Família que será produzida após a troca."/></div><select id="familia-destino" name="familia_destino_id" required className={field} disabled={carregando || salvando || Boolean(edicao) || !familiaOrigemId} value={familiaDestinoId} onChange={e => setFamiliaDestinoId(e.target.value)}><option value="">Selecione a família de destino</option>{todasFamilias.filter(f => f.id !== familiaOrigemId).map(f => <option key={f.id} value={f.id}>{f.code} — {f.name}</option>)}</select></div>
            <div><div className="mb-1.5 flex items-center gap-1"><label htmlFor="tempo-setup-minutos" className="text-sm font-medium">Tempo de setup (minutos) *</label><HelpTip titulo="Tempo de setup" texto="Informe um número inteiro maior que zero. Trocas dentro da mesma família têm setup zero por convenção."/></div><input id="tempo-setup-minutos" name="tempo_setup_minutos" type="number" step="any" className={field} placeholder="Ex.: 45" disabled={salvando} value={tempoMinutos} onChange={e => setTempoMinutos(e.target.value)}/></div>
            <p className="text-xs text-slate-500">A transição inversa é independente. Alterações afetam novos cálculos de planejamento.</p>
            {(erroForm || erro) && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{erroForm || erro}</p>}
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4"><button type="button" className={secondary} disabled={salvando} onClick={() => setAberto(false)}>Cancelar</button><button type="submit" className={primary} disabled={salvando || carregando || Boolean(erro)}>{salvando ? 'Salvando...' : edicao ? 'Salvar alterações' : 'Cadastrar tempo de setup'}</button></div>
          </form></FormDialog>}
        {exclusao && <FormDialog titulo="Excluir tempo de setup" descricao="Confirme a remoção desta configuração." bloqueado={salvando} onClose={() => setExclusao(null)}><div className="space-y-4"><p className="text-sm">Excluir a troca <strong>{exclusao.familia_origem.name} → {exclusao.familia_destino.name}</strong> de {exclusao.tempo_setup_minutos} min?</p><p className="text-sm text-amber-700">A transição ficará sem configuração e poderá impedir novos cálculos que dependam dela.</p>{erroForm && <p role="alert" className="text-sm text-red-700">{erroForm}</p>}<div className="flex justify-end gap-2"><button type="button" className={secondary} disabled={salvando} onClick={() => setExclusao(null)}>Cancelar</button><button type="button" className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50" disabled={salvando} onClick={() => void excluir()}>{salvando ? 'Excluindo...' : 'Excluir tempo'}</button></div></div></FormDialog>}
      </div>
    </main>
  )
}

export default TemposSetupPage
