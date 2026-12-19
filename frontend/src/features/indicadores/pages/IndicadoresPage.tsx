import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import HelpTip from '../../../components/ui/HelpTip'
import { API_BASE_URL } from '../../../lib/apiConfig'
import { apiFetch } from '../../../lib/apiFetch'

type Setup = {
  planejamentos_com_sugestao: number
  planejamentos_comparaveis: number
  planejamentos_com_previsao_manual: number
  aprovacoes_total: number
  aprovacoes_com_setup: number
  manual_minutos: number | null
  manual_comparavel_minutos: number | null
  sugerido_minutos: number | null
  sugerido_comparavel_minutos: number | null
  aprovado_minutos: number | null
  diferenca_minutos: number | null
  reducao_percentual: number | null
}

type Prazos = {
  total_concluidas: number
  dentro_prazo: number
  com_atraso: number
  sem_prazo: number
  sem_data_conclusao: number
  total_avaliavel: number
  percentual_dentro_prazo: number | null
  percentual_com_atraso: number | null
}

type ResultadoIndicadores = {
  data_inicio: string | null
  data_fim: string | null
  setup: Setup
  prazos: Prazos
}

type Consulta = { inicio: string; fim: string; revisao: number }
type Resultado =
  | { chave: string; dados: ResultadoIndicadores; consultadoEm: string }
  | { chave: string; erro: string }

const numero = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })
const percentual = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })
const indisponivel = 'Não disponível'
const comoMinutos = (valor: number | null) => valor === null ? indisponivel : `${numero.format(valor)} min`
const comoPercentual = (valor: number | null) => valor === null ? indisponivel : `${percentual.format(valor)}%`
const dataBr = (valor: string) => valor.split('-').reverse().join('/')
const painel = 'min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5'
const secundario = 'min-h-10 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50'
const primario = 'rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50'
const campo = 'block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900'

function descricaoPeriodo(inicio: string, fim: string) {
  if (inicio && fim) return `${dataBr(inicio)} a ${dataBr(fim)}`
  if (inicio) return `A partir de ${dataBr(inicio)}`
  if (fim) return `Até ${dataBr(fim)}`
  return 'Todo o período'
}

function Metrica({ titulo, valor, seletor, nota, cor = 'text-slate-950' }: {
  titulo: string; valor: string; seletor: string; nota?: string; cor?: string
}) {
  return <article className="min-w-0 rounded-xl border border-slate-200 bg-white p-4">
    <h3 className="text-sm font-medium text-slate-600">{titulo}</h3>
    <p data-cy={seletor} className={`mt-2 ${valor === indisponivel ? 'text-base font-semibold text-slate-500' : `sf-metrica ${cor}`}`}>{valor}</p>
    {nota && <p className="mt-2 text-xs leading-relaxed text-slate-500">{nota}</p>}
  </article>
}

function GraficoSetup({ setup }: { setup: Setup }) {
  const manual = setup.manual_comparavel_minutos
  const sugerido = setup.sugerido_comparavel_minutos
  const disponivel = manual !== null && sugerido !== null
  const escala = Math.max(1, manual ?? 0, sugerido ?? 0)
  const barras = [
    { nome: 'Manual', valor: manual, cor: 'bg-slate-400' },
    { nome: 'Sugerida', valor: sugerido, cor: 'bg-blue-600' },
  ]
  return <div className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:p-5">
    <div className="flex flex-wrap items-center gap-1">
      <h3 className="text-sm font-semibold text-slate-800">Comparação de setup previsto</h3>
      <HelpTip titulo="Base da comparação" texto="Somente a última geração de cada planejamento no período é considerada. O gráfico, a diferença e a redução usam apenas planejamentos em que os dois tempos previstos são conhecidos." />
    </div>
    <p className="mt-1 text-xs text-slate-500" data-cy="indicadores-base-comparacao">
      {numero.format(setup.planejamentos_comparaveis)} de {numero.format(setup.planejamentos_com_sugestao)} planejamentos com comparação completa
    </p>
    {disponivel ? <div data-cy="indicadores-grafico-setup" className="mt-5 space-y-5">
      {barras.map(barra => <div key={barra.nome}>
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-medium text-slate-700">{barra.nome}</span>
          <span className="text-sm font-semibold tabular-nums text-slate-900">{comoMinutos(barra.valor)}</span>
        </div>
        <div className="h-3 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
          <div className={`h-full rounded-full ${barra.cor}`} style={{ width: `${100 * (barra.valor ?? 0) / escala}%` }} />
        </div>
      </div>)}
    </div> : <p data-cy="indicadores-comparacao-indisponivel" className="mt-5 rounded-lg border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-600">
      Não há dados suficientes para comparar as sequências no período.
    </p>}
  </div>
}

function SecaoSetup({ setup }: { setup: Setup }) {
  const variacao = setup.diferenca_minutos
  const corVariacao = variacao === null || variacao === 0 ? 'text-slate-950' : variacao > 0 ? 'text-emerald-700' : 'text-amber-700'
  const textoVariacao = variacao === null ? 'É necessário ter as duas previsões.' : variacao > 0
    ? 'Economia de tempo prevista na sugestão.' : variacao < 0
      ? 'A sugestão aumenta o tempo previsto de setup.' : 'Os tempos previstos são iguais.'
  return <section className={painel} aria-labelledby="indicadores-titulo-setup" data-cy="indicadores-setup">
    <div className="flex flex-wrap items-center gap-1">
      <h2 id="indicadores-titulo-setup" className="text-lg font-semibold text-slate-950">Tempos de setup previstos</h2>
      <HelpTip titulo="Setup previsto" texto="Os minutos são estimativas das transições entre famílias na mesma máquina, calculadas pelo planejamento. Não representam tempos reais medidos nas máquinas." />
    </div>
    <p className="mt-1 text-sm text-slate-600">Previsões registradas no planejamento, não tempos reais medidos na produção.</p>
    <div className="mt-4 grid gap-3 sm:grid-cols-3">
      <Metrica titulo="Sequência manual" valor={comoMinutos(setup.manual_minutos)} seletor="indicadores-setup-manual" nota={`${numero.format(setup.planejamentos_com_previsao_manual)} planejamentos com previsão manual`} />
      <Metrica titulo="Sequência sugerida" valor={comoMinutos(setup.sugerido_minutos)} seletor="indicadores-setup-sugerido" nota={`${numero.format(setup.planejamentos_com_sugestao)} planejamentos com sugestão`} cor="text-blue-700" />
      <Metrica titulo="Sequência aprovada" valor={comoMinutos(setup.aprovado_minutos)} seletor="indicadores-setup-aprovado" nota={`${numero.format(setup.aprovacoes_com_setup)} de ${numero.format(setup.aprovacoes_total)} aprovações com previsão`} />
    </div>
    {setup.planejamentos_comparaveis < setup.planejamentos_com_sugestao && <p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs leading-relaxed text-amber-900" data-cy="indicadores-cobertura-parcial">
      Alguns planejamentos com sugestão não possuem previsão manual verificável. A comparação e a redução consideram somente os planejamentos com as duas previsões.
    </p>}
    {setup.planejamentos_com_previsao_manual > setup.planejamentos_comparaveis && <p className="mt-2 text-xs text-slate-600" data-cy="indicadores-manuais-sem-sugestao">
      O total manual inclui aprovações manuais sem sugestão. Elas não entram na comparação.
    </p>}
    {setup.aprovacoes_com_setup < setup.aprovacoes_total && <p className="mt-2 text-xs text-slate-600" data-cy="indicadores-aprovacoes-parciais">Há aprovações sem setup previsto registrado; elas não entram no total aprovado em minutos.</p>}
    <div className="mt-4 grid gap-3 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <GraficoSetup setup={setup} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Metrica titulo="Diferença de setup" valor={comoMinutos(variacao)} seletor="indicadores-setup-diferenca" nota={textoVariacao} cor={corVariacao} />
        <Metrica titulo="Redução prevista" valor={comoPercentual(setup.reducao_percentual)} seletor="indicadores-setup-reducao" nota={setup.reducao_percentual === null ? 'Requer comparação completa e setup manual maior que zero.' : 'Diferença em relação ao setup manual comparável.'} cor={corVariacao} />
      </div>
    </div>
  </section>
}

function SecaoPrazos({ prazos }: { prazos: Prazos }) {
  const temBase = prazos.total_avaliavel > 0
  const proporcao = temBase ? 100 * prazos.dentro_prazo / prazos.total_avaliavel : 0
  const segmentos = [
    { nome: 'Dentro do prazo', quantidade: prazos.dentro_prazo, valor: prazos.percentual_dentro_prazo, cor: 'bg-emerald-600', texto: 'text-emerald-700', seletor: 'indicadores-percentual-dentro' },
    { nome: 'Com atraso', quantidade: prazos.com_atraso, valor: prazos.percentual_com_atraso, cor: 'bg-red-500', texto: 'text-red-700', seletor: 'indicadores-percentual-atraso' },
  ]
  return <section className={painel} aria-labelledby="indicadores-titulo-prazos" data-cy="indicadores-prazos">
    <div className="flex flex-wrap items-center gap-1">
      <h2 id="indicadores-titulo-prazos" className="text-lg font-semibold text-slate-950">Cumprimento dos prazos</h2>
      <HelpTip titulo="Cumprimento dos prazos" texto="Uma ordem concluída até o final do dia do prazo, no horário de Brasília, é considerada dentro do prazo. Ordens sem prazo ou sem data de conclusão não entram nos percentuais." />
    </div>
    <p className="mt-1 text-sm text-slate-600">Resultados reais das ordens concluídas no período.</p>
    <div className="mt-4 grid gap-3 sm:grid-cols-3">
      <Metrica titulo="Total de ordens concluídas" valor={numero.format(prazos.total_concluidas)} seletor="indicadores-total-concluidas" />
      <Metrica titulo="Dentro do prazo" valor={numero.format(prazos.dentro_prazo)} seletor="indicadores-dentro-prazo" cor="text-emerald-700" />
      <Metrica titulo="Com atraso" valor={numero.format(prazos.com_atraso)} seletor="indicadores-com-atraso" cor="text-red-700" />
    </div>
    <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:p-5">
      <h3 className="text-sm font-semibold text-slate-800">Distribuição das ordens avaliáveis</h3>
      <div className="mt-4 flex flex-col items-center gap-5 sm:flex-row sm:gap-8">
        <div className="relative grid size-36 shrink-0 place-items-center rounded-full sm:size-40" aria-hidden="true" data-cy="indicadores-grafico-prazos"
          style={{ background: temBase ? `conic-gradient(#059669 0% ${proporcao}%, #ef4444 ${proporcao}% 100%)` : '#e2e8f0' }}>
          <div className="grid size-[76%] place-content-center rounded-full bg-white text-center">
            <span className="text-xl font-bold tabular-nums text-slate-900">{temBase ? comoPercentual(prazos.percentual_dentro_prazo) : '—'}</span>
            <span className="text-xs text-slate-500">no prazo</span>
          </div>
        </div>
        <dl className="w-full min-w-0 flex-1 divide-y divide-slate-200">
          {segmentos.map(segmento => <div key={segmento.nome} className="flex flex-wrap items-center justify-between gap-2 py-3">
            <dt className="flex items-center gap-2 text-sm font-medium text-slate-700"><span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${segmento.cor}`} />{segmento.nome} <span className="text-xs font-normal text-slate-500">({numero.format(segmento.quantidade)} ordens)</span></dt>
            <dd className={`text-sm font-semibold tabular-nums ${segmento.valor === null ? 'text-slate-500' : segmento.texto}`} data-cy={segmento.seletor}>{comoPercentual(segmento.valor)}</dd>
          </div>)}
        </dl>
      </div>
      {!temBase && <p data-cy="indicadores-prazos-indisponiveis" className="mt-3 text-sm text-slate-600">Não há ordens concluídas com prazo e data de conclusão suficientes para calcular os percentuais.</p>}
      <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 border-t border-slate-200 pt-3 text-xs text-slate-600">
        <span data-cy="indicadores-ordens-avaliaveis"><strong className="text-slate-800">{numero.format(prazos.total_avaliavel)}</strong> ordens avaliáveis</span>
        <span data-cy="indicadores-sem-prazo"><strong className="text-slate-800">{numero.format(prazos.sem_prazo)}</strong> sem prazo</span>
        <span data-cy="indicadores-sem-data-conclusao"><strong className="text-slate-800">{numero.format(prazos.sem_data_conclusao)}</strong> com prazo, sem data de conclusão</span>
      </div>
    </div>
  </section>
}

export default function IndicadoresPage() {
  const [inicio, setInicio] = useState('')
  const [fim, setFim] = useState('')
  const [erroFiltro, setErroFiltro] = useState('')
  const [consulta, setConsulta] = useState<Consulta>({ inicio: '', fim: '', revisao: 0 })
  const [resultado, setResultado] = useState<Resultado | null>(null)
  const chave = `${consulta.inicio}:${consulta.fim}:${consulta.revisao}`
  const atual = resultado?.chave === chave ? resultado : null
  const dados = atual && 'dados' in atual ? atual.dados : null
  const erro = atual && 'erro' in atual ? atual.erro : null

  useEffect(() => {
    const controller = new AbortController()
    async function carregar() {
      try {
        const params = new URLSearchParams()
        if (consulta.inicio) params.set('data_inicio', consulta.inicio)
        if (consulta.fim) params.set('data_fim', consulta.fim)
        const query = params.toString()
        const resposta = await apiFetch(`${API_BASE_URL}/indicadores${query ? `?${query}` : ''}`, {
          credentials: 'include', signal: controller.signal,
        })
        if (!resposta.ok) throw new Error('Falha na consulta dos indicadores')
        const dados: ResultadoIndicadores = await resposta.json()
        if (!controller.signal.aborted) setResultado({ chave, dados, consultadoEm: new Date().toLocaleString('pt-BR') })
      } catch {
        if (!controller.signal.aborted) setResultado({ chave, erro: 'Não foi possível carregar os indicadores. Tente novamente.' })
      }
    }
    void carregar()
    return () => controller.abort()
  }, [chave, consulta.inicio, consulta.fim])

  function aplicarFiltro(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (inicio && fim && inicio > fim) {
      setErroFiltro('A data inicial não pode ser posterior à data final.')
      return
    }
    setErroFiltro('')
    setConsulta(anterior => ({ inicio, fim, revisao: anterior.revisao + 1 }))
  }

  function limparFiltro() {
    setInicio('')
    setFim('')
    setErroFiltro('')
    setConsulta(anterior => ({ inicio: '', fim: '', revisao: anterior.revisao + 1 }))
  }

  function atualizar() {
    setConsulta(anterior => ({ ...anterior, revisao: anterior.revisao + 1 }))
  }

  return <main className="min-w-0 px-4 py-5 pt-[100px] sm:px-6 lg:px-7 xl:px-8">
    <div className="mx-auto max-w-[1500px] space-y-5" data-cy="indicadores-pagina">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-950 sm:text-[28px]">Indicadores</h1>
          <p className="mt-1.5 text-sm text-slate-600">Avalie o desempenho do planejamento e acompanhe os prazos da produção.</p>
        </div>
        <button type="button" className={secundario} data-cy="indicadores-atualizar" onClick={atualizar} disabled={!atual}>Atualizar indicadores</button>
      </header>
      <section className={painel} aria-labelledby="indicadores-titulo-filtro">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <h2 id="indicadores-titulo-filtro" className="text-lg font-semibold">Período de análise</h2>
            <HelpTip titulo="Período de análise" texto="Os filtros consideram a data de geração das sugestões, a data de aprovação das sequências e a data de conclusão das ordens. Deixe as datas em branco para consultar todo o período." />
          </div>
          <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800" data-cy="indicadores-periodo-aplicado">{descricaoPeriodo(consulta.inicio, consulta.fim)}</span>
        </div>
        <form onSubmit={aplicarFiltro} noValidate className="mt-4 grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto_auto]">
          <div className="min-w-0">
            <label htmlFor="indicadores-inicio" className="mb-1.5 block text-sm font-medium text-slate-700">Data inicial</label>
            <input id="indicadores-inicio" data-cy="indicadores-data-inicio" type="date" className={campo} value={inicio} onChange={e => { setInicio(e.target.value); setErroFiltro('') }} aria-invalid={Boolean(erroFiltro)} aria-describedby={erroFiltro ? 'indicadores-erro-filtro' : undefined} />
          </div>
          <div className="min-w-0">
            <label htmlFor="indicadores-fim" className="mb-1.5 block text-sm font-medium text-slate-700">Data final</label>
            <input id="indicadores-fim" data-cy="indicadores-data-fim" type="date" className={campo} value={fim} onChange={e => { setFim(e.target.value); setErroFiltro('') }} aria-invalid={Boolean(erroFiltro)} aria-describedby={erroFiltro ? 'indicadores-erro-filtro' : undefined} />
          </div>
          <button type="submit" className={primario} data-cy="indicadores-aplicar-filtro">Aplicar filtro</button>
          <button type="button" className={secundario} data-cy="indicadores-limpar-filtro" onClick={limparFiltro}>Limpar filtro</button>
        </form>
        {erroFiltro && <p id="indicadores-erro-filtro" data-cy="indicadores-erro-filtro" role="alert" className="mt-3 text-sm text-red-700">{erroFiltro}</p>}
      </section>
      <div aria-busy={!atual} className="space-y-5">
        {!atual && <p role="status" data-cy="indicadores-carregando" className={`${painel} py-10 text-center text-sm text-slate-600`}>Carregando indicadores...</p>}
        {erro && <div role="alert" data-cy="indicadores-erro" className={`${painel} flex flex-wrap items-center justify-between gap-3`}><p className="text-sm text-red-700">{erro}</p><button type="button" className={secundario} onClick={atualizar}>Tentar novamente</button></div>}
        {dados && <>
          <SecaoSetup setup={dados.setup} />
          <SecaoPrazos prazos={dados.prazos} />
          <p className="text-xs text-slate-500" data-cy="indicadores-consultado-em">Consulta realizada em {atual && 'consultadoEm' in atual ? atual.consultadoEm : ''}.</p>
        </>}
      </div>
    </div>
  </main>
}
