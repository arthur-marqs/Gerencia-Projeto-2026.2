import { useEffect, useRef, useState } from 'react'
import FormDialog from '../../../components/ui/FormDialog'
import { API_BASE_URL } from '../../../lib/apiConfig'
import { apiFetch } from '../../../lib/apiFetch'
import { notificar } from '../../../lib/notificacoes'

type Proposta = {
  id_replanejamento: string
  aprovacao_id: string
  motivos: string[]
  pendentes: {
    ordem_id: string
    codigo_ordem: string
    posicao_anterior: number
    posicao: number
    maquina_anterior_id: string | null
    codigo_maquina: string
    prazo: string | null
    prioridade: string | null
    duracao_estimada_minutos: number | null
    setup_minutos: number
  }[]
  preservadas: { ordem_id: string; codigo_ordem: string; posicao: number; maquina_id: string | null; status: string }[]
}
type Aprovacoes = {
  total_paginas: number
  itens: { id_aprovacao: string; nome: string; total_ordens: number; aprovado_em: string }[]
}

const base = `${API_BASE_URL}/planejamentos/aprovacoes`
const rotaPropostas = (id: string) => `${base}/${id}/replanejamentos`
const botao = 'rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50'
const primario = 'rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50'

async function ler<T>(resposta: Response, mensagem: string): Promise<T> {
  const dados = await resposta.json().catch(() => null)
  if (!resposta.ok) throw new Error(typeof dados?.detail === 'string' ? dados.detail : mensagem)
  return dados as T
}

export default function ReplanejamentoDialog({ plano, identificarMaquina, onClose, onAprovar }: {
  plano?: { id_planejamento: string; nome: string }
  identificarMaquina: (id: string | null) => string
  onClose: () => void
  onAprovar: () => void
}) {
  const [pagina, setPagina] = useState(1)
  const [lista, setLista] = useState<{ pagina: number; dados?: Aprovacoes; erro?: string } | null>(null)
  const [aprovacaoId, setAprovacaoId] = useState('')
  const [proposta, setProposta] = useState<Proposta | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const envio = useRef(false)
  const consulta = lista?.pagina === pagina ? lista : null

  useEffect(() => {
    if (plano) return
    const controller = new AbortController()
    apiFetch(`${base}/resumos?pagina=${pagina}`, { credentials: 'include', signal: controller.signal })
      .then(r => ler<Aprovacoes>(r, 'Não foi possível carregar as programações.'))
      .then(dados => { if (!controller.signal.aborted) setLista({ pagina, dados }) })
      .catch(e => { if (!controller.signal.aborted) setLista({ pagina, erro: e.message }) })
    return () => controller.abort()
  }, [pagina, plano])

  async function agir(acao: 'gerar' | 'aprovar' | 'cancelar') {
    if (envio.current) return
    if (acao === 'cancelar' && !proposta) { onClose(); return }
    envio.current = true
    setOcupado(true)
    setErro('')
    try {
      if (acao === 'gerar') {
        let id = proposta?.aprovacao_id || aprovacaoId
        if (!id && plano) {
          const r = await apiFetch(`${base}/por-planejamento/${plano.id_planejamento}`, { credentials: 'include' })
          id = (await ler<{ id_aprovacao: string }>(r, 'Não foi possível consultar a aprovação.')).id_aprovacao
        }
        if (!id) return
        const r = await apiFetch(rotaPropostas(id), { method: 'POST', credentials: 'include' })
        setProposta(await ler<Proposta>(r, 'Não foi possível gerar o replanejamento.'))
      } else if (proposta) {
        const url = `${rotaPropostas(proposta.aprovacao_id)}/${proposta.id_replanejamento}`
        const r = await apiFetch(acao === 'aprovar' ? `${url}/aprovar` : url, {
          method: acao === 'aprovar' ? 'POST' : 'DELETE', credentials: 'include',
        })
        if (acao === 'cancelar' && r.status === 409) {
          notificar('warning', 'Esta proposta já foi aprovada. Consulte a programação vigente.')
          onClose()
          return
        }
        await ler<Proposta>(r, 'Não foi possível confirmar a operação. Tente novamente.')
        if (acao === 'aprovar') {
          notificar('success', 'Programação atualizada e disponível para os operadores.')
          onAprovar()
        }
        onClose()
      }
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Não foi possível concluir a operação.')
    } finally {
      envio.current = false
      setOcupado(false)
    }
  }

  return <FormDialog largo titulo="Replanejar produção" descricao={plano?.nome} bloqueado={ocupado} onClose={() => void agir('cancelar')}>
    <div className="space-y-4">
      {!proposta && !plano && <>
        {consulta?.erro && <p role="alert" className="text-sm text-red-700">{consulta.erro}</p>}
        {!consulta && <p role="status" className="text-sm text-slate-600">Carregando programações aprovadas...</p>}
        {consulta?.dados && (consulta.dados.itens.length ? <>
          <label className="block text-sm font-semibold text-slate-700">Programação aprovada
            <select className="mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2" value={aprovacaoId} disabled={ocupado} onChange={e => { setAprovacaoId(e.target.value); setErro('') }}>
              <option value="">Selecione uma programação</option>
              {consulta.dados.itens.map(item => <option key={item.id_aprovacao} value={item.id_aprovacao}>
                {item.nome} · {new Date(item.aprovado_em).toLocaleString('pt-BR')} · {item.total_ordens} ordens
              </option>)}
            </select>
          </label>
          {consulta.dados.total_paginas > 1 && <div className="flex items-center gap-3 text-sm">
            <button type="button" className={botao} disabled={ocupado || pagina === 1} onClick={() => { setAprovacaoId(''); setPagina(pagina - 1) }}>Anterior</button>
            <span>Página {pagina} de {consulta.dados.total_paginas}</span>
            <button type="button" className={botao} disabled={ocupado || pagina === consulta.dados.total_paginas} onClick={() => { setAprovacaoId(''); setPagina(pagina + 1) }}>Próxima</button>
          </div>}
        </> : <p className="text-sm text-slate-600">Nenhuma programação aprovada foi encontrada.</p>)}
      </>}
      <p className="text-sm text-slate-600">A programação vigente permanece disponível para execução até a aprovação da proposta.</p>
      {proposta && <>
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700" aria-label="Alterações identificadas">
          {proposta.motivos.map(motivo => <li key={motivo}>{motivo}</li>)}
        </ul>
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-left text-sm">
            <caption className="px-3 py-2 text-left font-semibold text-slate-900">Sequência proposta para ordens pendentes</caption>
            <thead className="bg-slate-50 text-slate-700"><tr>{['Ordem', 'Posição', 'Máquina', 'Prazo e prioridade', 'Duração', 'Setup previsto'].map(titulo => <th key={titulo} scope="col" className="p-3">{titulo}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-200">{proposta.pendentes.map(item => <tr key={item.ordem_id}>
              <th scope="row" className="p-3">{item.codigo_ordem}</th>
              <td className="p-3">{item.posicao_anterior} → {item.posicao}</td>
              <td className="p-3"><span className="block font-medium">{item.codigo_maquina}</span><span className="text-xs text-slate-600">Anterior: {identificarMaquina(item.maquina_anterior_id)}</span></td>
              <td className="p-3"><span className="block">{item.prazo?.split('-').reverse().join('/') ?? 'Sem prazo'}</span><span className="text-xs text-slate-600">{item.prioridade ?? 'Sem prioridade'}</span></td>
              <td className="p-3">{item.duracao_estimada_minutos == null ? 'Não definida' : `${item.duracao_estimada_minutos} min`}</td>
              <td className="p-3">{item.setup_minutos} min</td>
            </tr>)}</tbody>
          </table>
        </div>
        {!!proposta.preservadas.length && <section className="rounded-lg bg-slate-50 p-3 text-sm">
          <h3 className="font-semibold">Ordens preservadas</h3>
          <ul className="mt-2 space-y-1">{proposta.preservadas.map(item => <li key={item.ordem_id}>{item.posicao}º · {item.codigo_ordem} · {item.status === 'CONCLUIDA' ? 'Concluída' : item.status === 'EM_EXECUCAO' ? 'Em execução' : item.status} · {identificarMaquina(item.maquina_id)}</li>)}</ul>
        </section>}
      </>}
      {erro && <p role="alert" data-cy="erro-replanejamento" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{erro}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className={botao} disabled={ocupado} data-cy="cancelar-replanejamento" onClick={() => void agir('cancelar')}>Cancelar</button>
        {(!proposta || erro) && <button type="button" className={proposta ? botao : primario} disabled={ocupado || (!plano && !aprovacaoId)} data-cy="gerar-replanejamento" onClick={() => void agir('gerar')}>{proposta ? 'Gerar outra proposta' : 'Gerar proposta'}</button>}
        {proposta && <button type="button" className={primario} disabled={ocupado} data-cy="aprovar-replanejamento" onClick={() => void agir('aprovar')}>Aprovar replanejamento</button>}
      </div>
      {ocupado && <p role="status" className="text-right text-sm text-slate-600">Processando replanejamento...</p>}
    </div>
  </FormDialog>
}
