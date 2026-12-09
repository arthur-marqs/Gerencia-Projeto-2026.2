import HelpTip from '../../../components/ui/HelpTip'
import type { ComparacaoPlanejamento, IndicadoresComparacao } from '../types'

type Item = { ordem_id: string; posicao: number; maquina_id?: string | null }
type Props = {
  comparacao: ComparacaoPlanejamento
  codigoDaOrdem: (id: string) => string
  identificarMaquina: (id: string | null) => string
  duracaoDaOrdem: (id: string) => number | null
}

function ResumoIndicadores({ dados }: { dados: IndicadoresComparacao }) {
  const { manual: m, sugerida: s, recomendacao } = dados
  const linhas = [
    { nome: 'Fabricação', manual: m.fabricacao_minutos, sugerida: s.fabricacao_minutos, unidade: ' min', texto: 'Soma das durações de todas as ordens, sem setup.' },
    { nome: 'Tempo até conclusão', manual: m.conclusao_minutos, sugerida: s.conclusao_minutos, unidade: ' min', texto: 'Maior carga entre as máquinas, incluindo setup. Considera máquinas em paralelo.' },
    { nome: 'Ordens com atraso previsto', manual: m.ordens_atrasadas, sugerida: s.ordens_atrasadas, unidade: '', texto: 'Ordens cuja conclusão simulada ultrapassa o fim do dia do prazo cadastrado.' },
    { nome: 'Atrasadas de prioridade alta', manual: m.atrasadas_alta, sugerida: s.atrasadas_alta, unidade: '', texto: 'Subconjunto das ordens atrasadas com prioridade alta.' },
    { nome: 'Máquinas utilizadas', manual: m.maquinas.length, sugerida: s.maquinas.length, unidade: '', texto: 'Quantidade de máquinas com ordens atribuídas. Não é um critério isolado de eficiência.' },
  ]
  const mensagem = {
    EMPATE: ['Empate nos indicadores', 'As duas alternativas têm o mesmo setup, conclusão e quantidade de atrasos por prioridade.'],
    MANUAL: ['Manual recomendada', 'Melhora pelo menos um critério sem piorar setup, conclusão ou atrasos por prioridade.'],
    SUGERIDA: ['Sugestão recomendada', 'Melhora pelo menos um critério sem piorar setup, conclusão ou atrasos por prioridade.'],
    DECISAO: ['Alternativas com vantagens diferentes', 'Uma alternativa melhora algum critério e piora outro. Avalie as prioridades antes de escolher.'],
  }[recomendacao]
  const cor = recomendacao === 'EMPATE' ? 'bg-blue-50 text-blue-900' : recomendacao === 'DECISAO' ? 'bg-amber-50 text-amber-900' : 'bg-emerald-50 text-emerald-900'
  const inicio = new Date(dados.inicio_simulacao).toLocaleString('pt-BR', { timeZone: 'America/Recife', dateStyle: 'short', timeStyle: 'short' })
  return <div className="space-y-3" data-cy="indicadores-comparacao">
    <div className={`rounded-xl px-4 py-3 ${cor}`}>
      <p data-cy="recomendacao-comparacao" className="font-semibold">{mensagem[0]}</p>
      <p className="mt-1 text-xs">{mensagem[1]}</p>
    </div>
    <div className="overflow-x-auto rounded-xl border border-slate-200">
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-50 text-xs text-slate-600"><tr><th scope="col" className="p-3">Indicador</th><th scope="col" className="p-3 text-right">Manual</th><th scope="col" className="p-3 text-right">Sugerida</th></tr></thead>
        <tbody className="divide-y divide-slate-100">
          {linhas.map(l => <tr key={l.nome}>
            <th scope="row" className="p-3 font-medium text-slate-700"><span className="inline-flex items-center gap-1">{l.nome}<HelpTip titulo={l.nome} texto={l.texto} /></span></th>
            <td className={`p-3 text-right tabular-nums ${l.nome !== 'Máquinas utilizadas' && l.manual < l.sugerida ? 'font-semibold text-emerald-700' : 'text-slate-700'}`}>{l.manual}{l.unidade}</td>
            <td className={`p-3 text-right tabular-nums ${l.nome !== 'Máquinas utilizadas' && l.sugerida < l.manual ? 'font-semibold text-emerald-700' : 'text-slate-700'}`}>{l.sugerida}{l.unidade}</td>
          </tr>)}
        </tbody>
      </table>
    </div>
    <div className="flex flex-wrap items-center gap-1 text-xs text-slate-500">Simulação a partir de {inicio} (horário de Recife)<HelpTip titulo="Hipóteses da simulação" texto="Todas as máquinas começam livres nesse instante e trabalham continuamente em paralelo. Não considera turnos, paradas, ocupação por outros planejamentos ou setup inicial. Prazo até o fim do dia. Não é uma previsão de execução real." /></div>
    <details className="rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-600"><summary className="cursor-pointer font-medium">Atrasos por prioridade</summary><p className="mt-2">Alta: {m.atrasadas_alta} / {s.atrasadas_alta} · Média: {m.atrasadas_media} / {s.atrasadas_media} · Baixa: {m.atrasadas_baixa} / {s.atrasadas_baixa} (manual / sugerida)</p></details>
  </div>
}

export function ComparacaoSequencias({ comparacao, codigoDaOrdem, identificarMaquina, duracaoDaOrdem }: Props) {
  const { planejamento, sugestao, setup, indicadores } = comparacao
  const manualCompleto = planejamento.itens.every(i => !!i.maquina_id)
  const posicoesManuais = new Map(planejamento.itens.map(i => [i.ordem_id, i.posicao]))
  const posicoesSugeridas = new Map(sugestao.itens.map(i => [i.ordem_id, i.posicao]))
  const maquinaSugerida = new Map(sugestao.itens.map(i => [i.ordem_id, i.maquina_id]))
  const ordensMovidas = planejamento.itens.filter(i => posicoesSugeridas.get(i.ordem_id) !== i.posicao).length
  const maquinasAlteradas = planejamento.itens.filter(i => i.maquina_id && maquinaSugerida.get(i.ordem_id) !== i.maquina_id).length
  const ids = [...new Set([...planejamento.itens, ...sugestao.itens].map(i => i.maquina_id ?? null))]
  const duracao = (itens: Item[]) => {
    const valores = itens.map(i => duracaoDaOrdem(i.ordem_id))
    return valores.some(v => v === null) ? '—' : `${valores.reduce<number>((a, v) => a + (v ?? 0), 0)} min`
  }
  const cargaMaxima = Math.max(1, ...(indicadores ? [...indicadores.manual.maquinas, ...indicadores.sugerida.maquinas].map(m => m.carga_minutos) : []))
  const delta = setup?.diferenca_minutos ?? 0
  const corResultado = delta < 0 ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : delta > 0 ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-blue-100 bg-blue-50 text-blue-900'
  const max = setup ? Math.max(setup.manual_minutos, setup.sugerido_minutos, 1) : 1
  return (
    <section data-cy="comparacao-sequencias" aria-label={`Comparação de sequências · ${planejamento.nome}`} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1 font-semibold text-slate-900">Tempo de setup <HelpTip titulo="Tempo de setup" texto="Tempo de preparação entre famílias na mesma máquina. Menor é melhor. Setup inicial não é medido. Zero significa nenhuma troca contabilizada; não é o tempo de fabricação." /></h3>
        <span className="text-xs text-slate-500">{planejamento.nome}</span>
      </div>
      {setup ? <>
        <div className="grid grid-cols-2 gap-3">
          {([{ titulo: 'Manual', valor: setup.manual_minutos, seletor: 'setup-manual', cor: 'bg-slate-500' }, { titulo: 'Sugerido', valor: setup.sugerido_minutos, seletor: 'setup-sugerido', cor: 'bg-blue-600' }]).map(m => <div key={m.titulo} className="rounded-xl border border-slate-200 p-4">
            <p className="text-sm font-medium text-slate-600">{m.titulo}{m.titulo === 'Manual' && !manualCompleto && ' (referência)'}</p>
            <p data-cy={m.seletor} className="mt-1 sf-metrica font-bold tabular-nums text-slate-900">{m.valor} min</p>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden="true"><div className={`h-full rounded-full ${m.cor}`} style={{width: `${m.valor / max * 100}%`}} /></div>
          </div>)}
        </div>
        <div className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 ${corResultado}`}>
          <div><p className="font-semibold">{delta === 0 ? 'Empate no setup' : delta < 0 ? 'Sugestão com menor setup' : 'Manual com menor setup'}</p><p className="mt-1 text-xs">{delta === 0 ? setup.manual_minutos === 0 ? 'Nenhuma troca entre famílias contabilizada. Fabricação continua necessária.' : 'Mesmo tempo de preparação. Compare a conclusão e os atrasos.' : 'Compare também a carga de fabricação por máquina.'}</p></div>
          <strong data-cy="diferenca-setup" className="text-sm tabular-nums">{delta === 0 ? 'Sem diferença' : `${Math.abs(delta)} min a ${delta < 0 ? 'menos' : 'mais'}`}</strong>
        </div>
        {setup.manual_minutos > 0 && delta < 0 && <p className="text-right text-xs font-medium text-emerald-700">Redução de setup: {(((-delta) / setup.manual_minutos) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%</p>}
      </> : <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Setup não calculado. Confira máquinas, famílias e tempos de troca.</p>}
      {indicadores ? <ResumoIndicadores dados={indicadores} /> : manualCompleto && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">Indicadores de conclusão indisponíveis. Confira os prazos, durações, famílias e tempos de setup.</p>}
      {!manualCompleto && <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">Planejamento antigo sem máquinas completas. O setup manual é uma referência do algoritmo, não uma atribuição salva.</p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1 font-semibold text-slate-900">Filas por máquina <HelpTip titulo="Filas por máquina" texto="Posição dentro da máquina. A carga soma fabricação e setup. As barras usam a mesma escala nas duas alternativas." /></h3>
        <span className="text-xs text-slate-500">{maquinasAlteradas > 0 && `${maquinasAlteradas} ordem(ns) trocaram de máquina`}</span>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {([{ titulo: 'Manual', seletor: 'sequencia-manual', itens: planejamento.itens, outras: posicoesSugeridas, outra: 'sugerida' }, { titulo: 'Sugerida', seletor: 'sequencia-sugerida', itens: sugestao.itens, outras: posicoesManuais, outra: 'manual' }]).map(a => <section key={a.seletor} data-cy={a.seletor} className="min-w-0 space-y-2">
          <h4 className={`rounded-lg px-3 py-2 text-sm font-semibold ${a.titulo === 'Manual' ? 'bg-slate-100 text-slate-800' : 'bg-blue-50 text-blue-800'}`}>{a.titulo}</h4>
          {ids.map(id => {
            const fila = a.itens.filter(i => (i.maquina_id ?? null) === id).sort((x,y) => x.posicao-y.posicao)
            const carga = (a.titulo === 'Manual' ? indicadores?.manual : indicadores?.sugerida)?.maquinas.find(m => m.maquina_id === id)
            return <div key={id ?? 'sem-maquina'} className="rounded-xl border border-slate-200 p-3">
              <p className="break-words text-sm font-semibold text-slate-800">{identificarMaquina(id)}</p>
              <p className="mt-1 text-xs text-slate-500">{fila.length} ordem(ns) · Fabricação: {carga ? `${carga.fabricacao_minutos} min` : duracao(fila)}</p>
              {carga && <div className="mt-2 space-y-1" data-cy="carga-maquina">
                <div className="flex flex-wrap items-center justify-between gap-1 text-xs"><span className="font-medium text-slate-700">Carga: {carga.carga_minutos} min</span><span className="text-slate-500">Setup: {carga.setup_minutos} min</span></div>
                <div className="flex h-2 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`Carga de ${carga.carga_minutos} minutos: ${carga.fabricacao_minutos} de fabricação e ${carga.setup_minutos} de setup`}>
                  <div className="h-full bg-blue-500" style={{ width: `${carga.fabricacao_minutos / cargaMaxima * 100}%` }} /><div className="h-full bg-amber-400" style={{ width: `${carga.setup_minutos / cargaMaxima * 100}%` }} />
                </div>
                {carga.ordens_atrasadas > 0 && <p className="text-xs font-medium text-amber-700">{carga.ordens_atrasadas} com atraso previsto</p>}
              </div>}
              {fila.length ? <ol className="mt-2 space-y-1.5">{fila.map((i, pos) => <li key={i.ordem_id} data-posicao={i.posicao} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 px-2 py-2 text-xs">
                <span className="rounded bg-white px-1.5 py-1 font-semibold text-slate-500">{pos+1}º</span><span data-cy="ordem-comparada" className="break-all font-medium text-slate-900">{codigoDaOrdem(i.ordem_id)}</span>
                {a.outras.get(i.ordem_id) !== undefined && a.outras.get(i.ordem_id) !== i.posicao && <span data-cy="posicao-alternativa" title="Posição na sequência global" className="text-[11px] text-slate-500">{a.outras.get(i.ordem_id)}º na {a.outra}</span>}
              </li>)}</ol> : <p className="mt-2 text-xs text-slate-400">Sem ordens</p>}
            </div>
          })}
        </section>)}
      </div>
      {indicadores && <div className="flex flex-wrap gap-4 text-xs text-slate-500"><span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-blue-500" />Fabricação</span><span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-amber-400" />Setup</span></div>}
      <details className="rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-500">
        <summary className="cursor-pointer font-medium">Detalhes do cálculo</summary>
        <p role="status" className="mt-2">{ordensMovidas === 0 ? 'Nenhuma ordem mudou de posição.' : `${ordensMovidas} de ${planejamento.itens.length} ordens mudaram de posição.`}</p>
        <p className="mt-1">Posições globais não representam a ordem de início entre máquinas diferentes. {setup?.referencia === 'registrado' ? 'Setup registrado na geração.' : 'Setup recalculado com os cadastros atuais.'} Fabricação não inclui setup.</p>
      </details>
    </section>
  )
}
