import SequenciasAprovadas from '../components/SequenciasAprovadas'

type Props = { podeAprovar: boolean; podeIniciar: boolean; voltarAoDashboard: () => void }

export default function AprovacoesPlanejamentoPage({ podeIniciar, voltarAoDashboard }: Props) {
  return (
    <main className="px-4 py-5 pt-[100px] sm:px-6 lg:px-7 xl:px-8">
      <div className="mx-auto max-w-[1500px] space-y-6">
        <button type="button" onClick={voltarAoDashboard} className="text-sm font-semibold text-blue-700 lg:hidden">Voltar ao dashboard</button>
        <header><h1 className="text-2xl font-bold text-slate-950">Execução da produção</h1><p className="mt-1 text-sm text-slate-500">{podeIniciar ? 'Acompanhe as filas e execute as ordens aprovadas.' : 'Acompanhe o andamento das programações aprovadas.'}</p></header>
        <SequenciasAprovadas podeIniciar={podeIniciar} />
      </div>
    </main>
  )
}
