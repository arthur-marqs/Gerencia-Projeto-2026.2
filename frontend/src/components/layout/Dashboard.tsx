import { useEffect, useState } from 'react'
import { API_BASE_URL } from '../../lib/apiConfig'
import { apiFetch } from '../../lib/apiFetch'
import HelpTip from '../ui/HelpTip'
import NavIcon from './NavIcon'
import type { Pagina } from './navigation'

type Estados = { total: number; pendentes: number; em_execucao: number; concluidas: number }
type Planejador = Estados & { atrasadas: number; incompletas: number; planejamentos: number; a_planejar_aprovacao: number; produtos_ativos: number; sem_familia_ativa: number; sem_maquina_ativa: number; maquinas_ativas: number }
type Fila = Estados & { maquina_id: string | null; codigo: string | null; nome: string | null }
type Proxima = { ordem: string; produto: string; planejamento: string; codigo_maquina: string | null; maquina: string | null; posicao: number }
type Execucao = Estados & { filas: Fila[]; mais_filas: boolean; proximas: Proxima[] }
type Admin = { total: number; ativos: number; inativos: number }
type Dados = { periodo: string; atualizado_em: string; planejador?: Planejador; execucao?: Execucao; administrador?: Admin }
type Resultado = { chave: string; dados?: Dados; erro?: string }
type Props = { nome: string; perfis: string[]; onNavigate: (pagina: Pagina, novo?: boolean) => void }
const numero = new Intl.NumberFormat('pt-BR')
const painel = 'rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5'
const botao = 'rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50'
const primario = 'rounded-lg bg-blue-600 px-3.5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50'

function Indicador({ titulo, valor, texto, cor = 'text-slate-900' }: { titulo: string; valor: number; texto: string; cor?: string }) {
  return <article className={painel}><div className="flex items-center gap-1.5 text-sm text-slate-500">{titulo}<HelpTip titulo={titulo} texto={texto}/></div><p className={`mt-2 sf-metrica font-semibold tabular-nums ${cor}`}>{numero.format(valor)}</p></article>
}
function Barra({ dados }: { dados: Estados }) {
  const segmentos = [{ nome: 'Pendentes', valor: dados.pendentes, classe: 'bg-blue-600' }, { nome: 'Em execução', valor: dados.em_execucao, classe: 'bg-amber-500' }, { nome: 'Concluídas', valor: dados.concluidas, classe: 'bg-emerald-500' }]
  return <div className="space-y-2"><div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">{segmentos.map(s => <span key={s.nome} className={s.classe} style={{ width: `${dados.total ? 100*s.valor/dados.total : 0}%` }}/>)}</div><div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">{segmentos.map(s => <span key={s.nome} className="inline-flex items-center gap-1.5"><span className={`size-2 rounded-sm ${s.classe}`}/>{s.nome}: {numero.format(s.valor)}</span>)}</div></div>
}
function Atalho({ titulo, icone, acao }: { titulo: string; icone: string; acao: () => void }) {
  return <button type="button" onClick={acao} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-left text-sm font-semibold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50"><span className="text-blue-600"><NavIcon nome={icone}/></span>{titulo}<span className="ml-auto text-slate-400" aria-hidden="true">→</span></button>
}

export default function Dashboard({ nome, perfis, onNavigate }: Props) {
  const planejador = perfis.includes('PLANEJADOR'), operador = perfis.includes('OPERADOR'), admin = perfis.includes('ADMINISTRADOR')
  const [periodo, setPeriodo] = useState('todos')
  const [tentativa, setTentativa] = useState(0)
  const [resultado, setResultado] = useState<Resultado | null>(null)
  const chave = `${[...perfis].sort().join(',')}:${periodo}:${tentativa}`
  const atual = resultado?.chave === chave ? resultado : null
  const dados = atual?.dados
  useEffect(() => {
    const controller = new AbortController()
    async function carregar() {
      try {
        const resposta = await apiFetch(`${API_BASE_URL}/dashboard?periodo=${periodo}`, { credentials: 'include', signal: controller.signal })
        if (!resposta.ok) throw new Error('Não foi possível consultar os indicadores.')
        const novo: Dados = await resposta.json()
        if (!controller.signal.aborted) setResultado({ chave, dados: novo })
      } catch {
        if (!controller.signal.aborted) setResultado({ chave, erro: 'Não foi possível carregar os indicadores. Tente atualizar.' })
      }
    }
    void carregar()
    return () => controller.abort()
  }, [chave, periodo])
  const p = planejador ? dados?.planejador : undefined
  const e = operador ? dados?.execucao : undefined
  const a = admin ? dados?.administrador : undefined
  return <main className="px-4 py-5 pt-[100px] sm:px-6 lg:px-7 xl:px-8">
    <div className="mx-auto max-w-[1500px] space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-blue-700">Visão geral</p><h1 className="text-2xl font-bold tracking-tight text-slate-950">Bem-vindo, {nome}.</h1><div className="mt-2 flex flex-wrap gap-2">{perfis.map(perfil => <span key={perfil} className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700">{perfil}</span>)}</div></div><div className="flex flex-wrap items-end gap-2">{(planejador || operador) && <label className="block text-xs font-medium text-slate-600">Período da produção<select aria-label="Período da produção" className="mt-1 block rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm" value={periodo} onChange={ev=>setPeriodo(ev.target.value)}><option value="todos">Todo o período</option><option value="hoje">Hoje</option><option value="7">Últimos 7 dias</option><option value="30">Últimos 30 dias</option></select></label>}<button type="button" className={botao} disabled={!atual} onClick={()=>setTentativa(v=>v+1)}>Atualizar painel</button></div></div>
      {(planejador || operador) && <p className="flex items-center gap-1.5 text-xs text-slate-500">{planejador && operador ? 'Período: cadastro das ordens e planos; aprovação das filas.' : planejador ? 'Período: data de cadastro das ordens e planejamentos.' : 'Período: data de aprovação da programação.'}<HelpTip titulo="Período" texto="Os estados exibidos são os atuais dos registros do período escolhido, no horário de Brasília (UTC−3), não um histórico de estados. Cadastros de configuração e usuários mostram a situação atual."/></p>}
      <section className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4" aria-label="Atalhos rápidos">
        {planejador && <><Atalho titulo="Nova ordem" icone="orders" acao={()=>onNavigate('ordens',true)}/><Atalho titulo="Novo planejamento" icone="planning" acao={()=>onNavigate('planejamentos',true)}/></>}
        {(planejador || operador) && <Atalho titulo="Execução da produção" icone="play" acao={()=>onNavigate('execucao')}/>}
        {admin && <Atalho titulo="Gerenciar usuários" icone="users" acao={()=>onNavigate('usuarios')}/>}
      </section>
      {!atual && <p role="status" className={`${painel} text-sm text-slate-500`}>Carregando indicadores...</p>}
      {atual?.erro && <div role="alert" className={`${painel} flex flex-wrap items-center justify-between gap-3`}><p className="text-sm text-red-700">{atual.erro}</p><button className={botao} onClick={()=>setTentativa(v=>v+1)}>Tentar novamente</button></div>}
      {p && <section aria-label="Visão do planejador" className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold text-slate-900">Visão da produção</h2><button className={botao} onClick={()=>onNavigate('ordens')}>Consultar ordens →</button></div><div className="grid grid-cols-2 gap-3 xl:grid-cols-5"><Indicador titulo="Total de ordens" valor={p.total} texto="Todas as ordens cadastradas no período."/><Indicador titulo="Pendentes" valor={p.pendentes} texto="Ordens ainda não iniciadas, inclusive aprovadas." cor="text-blue-700"/><Indicador titulo="Em execução" valor={p.em_execucao} texto="Ordens iniciadas e ainda não concluídas." cor="text-amber-700"/><Indicador titulo="Concluídas" valor={p.concluidas} texto="Ordens do período já finalizadas." cor="text-emerald-700"/><Indicador titulo="Atrasadas" valor={p.atrasadas} texto="Ordens pendentes ou em execução cujo prazo é anterior à data de hoje." cor={p.atrasadas?'text-red-700':'text-slate-900'}/></div>
        <div className="grid gap-3 xl:grid-cols-2"><article className={painel}><h3 className="mb-3 font-semibold">Distribuição das ordens</h3><Barra dados={p}/>{!p.total && <p className="mt-3 text-sm text-slate-500">Nenhuma ordem no período. Cadastre uma ordem ou altere o filtro.</p>}</article><article className={painel}><div className="flex items-center justify-between gap-2"><h3 className="font-semibold">Planejamentos</h3><button className={botao} onClick={()=>onNavigate('planejamentos')}>Consultar →</button></div><div className="mt-3 grid grid-cols-2 gap-3"><div><p className="text-sm text-slate-500">Salvos</p><p className="sf-metrica font-semibold">{numero.format(p.planejamentos)}</p></div><div><div className="flex items-center gap-1.5 text-sm text-slate-500">Aguardando aprovação<HelpTip titulo="Aguardando aprovação" texto="Planejamentos com ordens pendentes, sem aprovação e sem ordens comprometidas. Podem precisar de ajustes antes de aprovar."/></div><p className="sf-metrica font-semibold text-blue-700">{numero.format(p.a_planejar_aprovacao)}</p></div></div></article></div>
        <article className={painel}><div className="flex items-center gap-2"><h3 className="font-semibold">Atenção aos cadastros</h3><HelpTip titulo="Pendências de configuração" texto="Produtos ativos sem família ativa ou máquina compatível ativa e ordens pendentes sem prazo, prioridade ou duração. Um produto pode aparecer em mais de uma categoria. Os totais de catálogo não mudam com o período."/></div><div className="mt-3 grid gap-2 sm:grid-cols-3">{[{n:'Ordens com dados incompletos',v:p.incompletas,pagina:'ordens' as const},{n:'Produtos sem família ativa',v:p.sem_familia_ativa,pagina:'produtos' as const},{n:'Produtos sem máquina ativa compatível',v:p.sem_maquina_ativa,pagina:'produtos' as const}].map(item=><button key={item.n} onClick={()=>onNavigate(item.pagina)} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-left hover:bg-slate-50"><span className="text-sm text-slate-700">{item.n}</span><span className={`text-lg font-semibold ${item.v?'text-amber-700':'text-slate-500'}`}>{numero.format(item.v)}</span></button>)}</div><p className="mt-3 text-xs text-slate-500">{numero.format(p.produtos_ativos)} produtos ativos · {numero.format(p.maquinas_ativas)} máquinas ativas</p>{!p.produtos_ativos && <button className={`${primario} mt-3`} onClick={()=>onNavigate('produtos')}>Cadastrar produtos</button>}</article>
      </section>}
      {e && <section aria-label="Visão do operador" className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold text-slate-900">Programação aprovada</h2><button className={botao} onClick={()=>onNavigate('execucao')}>Abrir execução →</button></div>
        {!planejador ? <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><Indicador titulo="Ordens aprovadas" valor={e.total} texto="Ordens pertencentes a programações aprovadas no período."/><Indicador titulo="Pendentes" valor={e.pendentes} texto="Ordens aprovadas que ainda não foram iniciadas." cor="text-blue-700"/><Indicador titulo="Em execução" valor={e.em_execucao} texto="Ordens aprovadas em andamento." cor="text-amber-700"/><Indicador titulo="Concluídas" valor={e.concluidas} texto="Ordens aprovadas já finalizadas." cor="text-emerald-700"/></div> : <p className="text-sm text-slate-500">{numero.format(e.total)} ordens em programações aprovadas no período.</p>}
        <div className="grid gap-3 xl:grid-cols-2"><article className={painel}><h3 className="font-semibold">Filas por máquina</h3><p className="mt-1 text-xs text-slate-500">Ordens aprovadas por situação, não estado físico da máquina.</p><div className="mt-3 divide-y divide-slate-100">{e.filas.map(f=><div key={f.maquina_id??'sem'} className="space-y-2 py-3"><div className="flex items-center justify-between gap-2"><span className="text-sm font-medium">{f.codigo ? `${f.codigo} — ${f.nome}` : 'Sem máquina atribuída'}</span><span className="text-xs text-slate-500">{numero.format(f.total)} ordens</span></div><Barra dados={f}/></div>)}</div>{!e.filas.length&&<p className="py-4 text-sm text-slate-500">Nenhuma programação aprovada no período.</p>}{e.mais_filas&&<p className="mt-2 text-xs text-slate-500">Exibindo 10 filas. Consulte as demais em Execução da produção.</p>}</article><article className={painel}><h3 className="font-semibold">Próximas ordens pendentes</h3><p className="mt-1 text-xs text-slate-500">Até 5 ordens, por data de aprovação e posição.</p><div className="mt-3 divide-y divide-slate-100">{e.proximas.map(o=><button key={o.ordem} className="block w-full rounded-lg px-2 py-3 text-left hover:bg-slate-50" onClick={()=>onNavigate('execucao')}><span className="block text-sm font-semibold text-slate-900">{o.ordem} · {o.produto}</span><span className="mt-1 block text-xs text-slate-500">{o.planejamento} · {o.maquina??'Sem máquina atribuída'} · posição {o.posicao}</span></button>)}</div>{!e.proximas.length&&<p className="py-4 text-sm text-slate-500">Nenhuma ordem pendente nas programações do período.</p>}</article></div>
      </section>}
      {a && <section aria-label="Visão do administrador" className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold text-slate-900">Contas de acesso</h2><button className={botao} onClick={()=>onNavigate('usuarios')}>Consultar usuários →</button></div><div className="grid grid-cols-2 gap-3 lg:grid-cols-3"><Indicador titulo="Total de usuários" valor={a.total} texto="Todas as contas cadastradas no sistema, independentemente do período."/><Indicador titulo="Usuários ativos" valor={a.ativos} texto="Contas habilitadas para acessar o sistema." cor="text-emerald-700"/><Indicador titulo="Usuários inativos" valor={a.inativos} texto="Contas desabilitadas pelo administrador."/></div></section>}
      {dados && <p className="text-xs text-slate-500">Atualizado em {new Date(dados.atualizado_em).toLocaleString('pt-BR')}</p>}
    </div>
  </main>
}
