import type { Pagina } from '../../../components/layout/navigation'

type Passo = { titulo: string; texto: string; pagina: Pagina; acao: string }
const fluxos: { perfil: string; titulo: string; passos: Passo[] }[] = [
  { perfil: 'PLANEJADOR', titulo: 'Planejar a produção', passos: [
    { titulo: 'Prepare os cadastros', texto: 'Cadastre máquinas, famílias e produtos. Associe os produtos às máquinas compatíveis.', pagina: 'produtos', acao: 'Abrir produtos' },
    { titulo: 'Configure as trocas', texto: 'Informe os minutos de setup entre famílias diferentes, em cada direção necessária.', pagina: 'tempos-setup', acao: 'Abrir tempos de setup' },
    { titulo: 'Cadastre as ordens', texto: 'Informe produto, quantidade, prazo, prioridade e duração estimada.', pagina: 'ordens', acao: 'Abrir ordens' },
    { titulo: 'Planeje e compare', texto: 'Selecione ordens livres, atribua máquinas, salve e gere uma sugestão. Compare setup, conclusão e atrasos.', pagina: 'planejamentos', acao: 'Abrir planejamento' },
    { titulo: 'Aprove e acompanhe', texto: 'Escolha uma alternativa na comparação e confirme. A programação ficará disponível para execução.', pagina: 'execucao', acao: 'Consultar execução' },
  ] },
  { perfil: 'OPERADOR', titulo: 'Executar a produção', passos: [
    { titulo: 'Consulte as filas', texto: 'Selecione uma programação aprovada e confira as ordens de cada máquina.', pagina: 'execucao', acao: 'Abrir execução' },
    { titulo: 'Inicie e registre ocorrências', texto: 'Inicie a ordem quando começar a fabricar. Se houver interrupção, registre o motivo; isso não altera o status da ordem.', pagina: 'execucao', acao: 'Abrir execução' },
    { titulo: 'Registre o tempo real', texto: 'Informe os minutos efetivos de fabricação, sem as interrupções. É possível registrar ou editar o tempo em ordens iniciadas ou concluídas.', pagina: 'execucao', acao: 'Abrir execução' },
    { titulo: 'Finalize a ordem', texto: 'Confirme a finalização quando a produção terminar. O horário de conclusão será registrado.', pagina: 'execucao', acao: 'Abrir execução' },
  ] },
  { perfil: 'ADMINISTRADOR', titulo: 'Gerenciar acessos', passos: [
    { titulo: 'Cadastre contas', texto: 'Informe nome, e-mail, senha inicial e os perfis necessários.', pagina: 'usuarios', acao: 'Abrir usuários' },
    { titulo: 'Revise permissões', texto: 'Cada perfil libera ações específicas. Uma conta pode acumular perfis; administrador não recebe os demais automaticamente.', pagina: 'usuarios', acao: 'Gerenciar usuários' },
    { titulo: 'Desative quando necessário', texto: 'Desative contas que não devem mais acessar o sistema. O último administrador ativo é protegido.', pagina: 'usuarios', acao: 'Abrir usuários' },
  ] },
]
const termos = [
  ['Ordem de produção', 'Pedido de fabricação de um produto, com quantidade e informações de planejamento.'],
  ['Família', 'Grupo de produtos com características de fabricação semelhantes.'],
  ['Compatibilidade', 'Máquinas que conseguem fabricar um produto. Novas atribuições exigem máquinas ativas.'],
  ['Setup', 'Tempo de preparação entre famílias diferentes na mesma máquina. Zero indica nenhuma troca contabilizada; não inclui preparação inicial.'],
  ['Fabricação', 'Soma das durações estimadas das ordens, sem setup.'],
  ['Carga por máquina', 'Fabricação mais setup das ordens atribuídas àquela máquina.'],
  ['Tempo até conclusão', 'Maior carga entre as máquinas, supondo que comecem livres e trabalhem em paralelo, sem paradas.'],
  ['Prazo e prioridade', 'Data limite para conclusão e urgência da ordem.'],
  ['Manual e sugerida', 'Alternativa organizada pelo planejador e alternativa gerada pelo algoritmo.'],
  ['Aprovação', 'Libera a alternativa escolhida para execução e protege a programação.'],
  ['Multiperfil', 'União das permissões dos perfis atribuídos à conta.'],
]
export default function AjudaPage({ perfis, onNavigate }: { perfis: string[]; onNavigate: (pagina: Pagina) => void }) {
  const producao = perfis.includes('PLANEJADOR') || perfis.includes('OPERADOR')
  return <main className="px-4 pb-8 pt-[100px] sm:px-6 lg:px-7 xl:px-8">
    <div className="mx-auto max-w-[1200px] space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-bold text-slate-950">Central de ajuda</h1><p className="mt-1 text-sm text-slate-500">O que fazer e como interpretar os resultados.</p></div><button type="button" onClick={() => onNavigate('dashboard')} className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Voltar ao Dashboard</button></header>
      {fluxos.filter(f => perfis.includes(f.perfil)).map(f => <section key={f.perfil} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="text-lg font-semibold text-slate-900">{f.titulo}</h2><ol className="mt-4 divide-y divide-slate-100">{f.passos.map((p,i) => <li key={p.titulo} className="flex flex-wrap items-start gap-3 py-3"><span className="grid size-8 shrink-0 place-items-center rounded-lg bg-blue-50 text-sm font-semibold text-blue-700">{i+1}</span><div className="min-w-[120px] flex-1"><h3 className="text-sm font-semibold text-slate-900">{p.titulo}</h3><p className="mt-1 text-sm text-slate-600">{p.texto}</p></div><button type="button" onClick={() => onNavigate(p.pagina)} className="rounded-lg border border-blue-100 px-3 py-2 text-xs font-medium text-blue-700 hover:bg-blue-50">{p.acao} →</button></li>)}</ol></section>)}
      {producao && <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="text-lg font-semibold">Entenda os minutos</h2><p className="mt-1 text-sm text-slate-500">Exemplo ilustrativo: duas ordens de 120 min, com 30 min de troca na alternativa manual.</p><div className="mt-4 grid gap-3 sm:grid-cols-2">{[{titulo:'Manual: uma máquina', tempo:'270 min', texto:'120 + 30 de setup + 120', barras:[{n:'Máquina 1',partes:[['120','bg-blue-500',120],['30','bg-amber-400',30],['120','bg-blue-500',120]]}]},{titulo:'Sugerida: duas máquinas', tempo:'120 min',texto:'As duas ordens são fabricadas ao mesmo tempo.',barras:[{n:'Máquina 1',partes:[['120','bg-blue-500',120]]},{n:'Máquina 2',partes:[['120','bg-blue-500',120]]}]}].map(a => <article key={a.titulo} className="rounded-xl border border-slate-200 p-4"><h3 className="text-sm font-medium">{a.titulo}</h3><p className="mt-1 sf-metrica font-bold tabular-nums">{a.tempo}</p><p className="mt-1 text-xs text-slate-500">{a.texto}</p>{a.barras.map(b => <div key={b.n} className="mt-3"><p className="mb-1 text-xs text-slate-600">{b.n}</p><div className="flex h-3 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">{b.partes.map(([v,cor,n],i) => <div key={i} className={String(cor)} style={{width: `${Number(n)/270*100}%`}} title={`${v} min`}/>)}</div></div>)}</article>)}</div><p className="mt-3 text-xs text-slate-600">Azul: fabricação. Amarelo: setup. A fabricação soma 240 min em ambos. A conclusão diminui porque as máquinas trabalham em paralelo.</p></section>}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="text-lg font-semibold">Glossário</h2><div className="mt-3 divide-y divide-slate-100">{(producao ? termos : termos.filter(t => t[0] === 'Multiperfil')).map(([titulo,texto]) => <details key={titulo} className="py-3"><summary className="cursor-pointer text-sm font-medium text-slate-800">{titulo}</summary><p className="mt-2 text-sm text-slate-600">{texto}</p></details>)}</div></section>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="font-semibold">Minha conta</h2><p className="mt-2 text-sm text-slate-600">Use o menu do seu nome para consultar os perfis ou trocar a senha. Os símbolos de interrogação nas telas abrem explicações com mouse, teclado ou toque.</p></section>
    </div>
  </main>
}
