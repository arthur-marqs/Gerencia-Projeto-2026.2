export type Maquina = {
  id_maquina: string
  codigo: string
  nome: string
  ativo: boolean
}

type Props = {
  maquinas: Maquina[]
  selecionadas: string[]
  onChange: (ids: string[]) => void
  bloqueado?: boolean
}

export default function CompatibilidadeMaquinas({ maquinas, selecionadas, onChange, bloqueado = false }: Props) {
  const inativas = maquinas.some(m => !m.ativo && selecionadas.includes(m.id_maquina))
  return <div className="space-y-2">
    <p className="text-xs text-slate-500">Selecione as máquinas que podem fabricar este produto. {selecionadas.length} selecionada(s).</p>
    <div className="max-h-48 space-y-2 overflow-y-auto rounded-xl border border-slate-200 p-2">
      {maquinas.length === 0 ? <p className="p-2 text-sm text-slate-500">Nenhuma máquina cadastrada.</p> : maquinas.map(m => {
        const marcada = selecionadas.includes(m.id_maquina)
        return <label key={m.id_maquina} className="flex items-center gap-3 rounded-lg p-2 hover:bg-slate-50">
          <input type="checkbox" data-cy={`compatibilidade-maquina-${m.id_maquina}`} checked={marcada} disabled={bloqueado || (!m.ativo && !marcada)} onChange={() => onChange(marcada ? selecionadas.filter(id => id !== m.id_maquina) : [...selecionadas, m.id_maquina])} className="size-4 accent-blue-600"/>
          <span className="flex-1 text-sm"><span className="font-medium text-slate-800">{m.codigo} — {m.nome}</span><span className="ml-2 text-xs text-slate-500">{m.ativo ? 'Ativa' : 'Inativa'}</span></span>
        </label>
      })}
    </div>
    {inativas && <p className="text-xs text-amber-700">Existem máquinas inativas vinculadas. Remova-as antes de alterar a compatibilidade.</p>}
    {!selecionadas.length && <p className="text-xs text-amber-700">Sem máquinas selecionadas. O produto poderá precisar dessa configuração antes do sequenciamento.</p>}
  </div>
}
