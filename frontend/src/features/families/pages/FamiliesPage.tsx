import { API_BASE_URL } from '../../../lib/apiConfig'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { apiFetch } from '../../../lib/apiFetch'
import FormDialog from '../../../components/ui/FormDialog'
import HelpTip from '../../../components/ui/HelpTip'
import { notificar } from '../../../lib/notificacoes'

type Family = {
  id: string
  code: string
  name: string
  description: string | null
  is_active: boolean
  created_at: string
  updated_at: string
  version: number
  product_count: number
}

type FamilyPayload = {
  code: string
  name: string
  description: string | null
}

const API_URL = `${API_BASE_URL}/families`

async function readError(response: Response): Promise<string> {
  try {
    const body: { detail?: string | Array<{ loc?: (string | number)[]; msg?: string }> } =
      await response.json()

    if (typeof body.detail === 'string') {
      return body.detail
    }

    if (Array.isArray(body.detail)) {
      const campos = [...new Set(
        body.detail
          .map((item) => String(item.loc?.at(-1) ?? ''))
          .filter(Boolean),
      )]
      if (campos.length > 0) {
        return `Verifique os campos: ${campos.join(', ')}.`
      }
    }
  } catch {
    // Usa a mensagem padrão se a resposta não vier em JSON.
  }

  if (response.status === 401) return 'Sua sessão expirou. Entre novamente.'
  if (response.status === 403) return 'Somente o Planejador de Produção pode gerenciar famílias.'
  if (response.status === 409) return 'Não foi possível concluir a operação devido a um conflito de dados.'
  return 'Não foi possível concluir a operação. Tente novamente.'
}

const fieldClass = 'w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100'
const secondary = 'rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50'
const primary = 'rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50'

function FamiliesPage() {
  const [families, setFamilies] = useState<Family[]>([])
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [formError, setFormError] = useState('')
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Family | null>(null)
  const [deleting, setDeleting] = useState<Family | null>(null)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')

  const loadFamilies = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const response = await apiFetch(API_URL, { credentials: 'include' })
      if (!response.ok) throw new Error(await readError(response))
      setFamilies(await response.json() as Family[])
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível carregar as famílias.')
    } finally { setLoading(false) }
  }, [])

  useEffect(() => {
    let active = true
    async function initial() {
      try {
        const response = await apiFetch(API_URL, { credentials: 'include' })
        if (!response.ok) throw new Error(await readError(response))
        const data = await response.json() as Family[]
        if (active) setFamilies(data)
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'Não foi possível carregar as famílias.')
      } finally { if (active) setLoading(false) }
    }
    void initial()
    return () => { active = false }
  }, [])

  function showForm(family: Family | null) {
    setEditing(family); setCode(family?.code ?? ''); setName(family?.name ?? '')
    setDescription(family?.description ?? ''); setFormError(''); setOpen(true)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError('')
    const payload: FamilyPayload = { code: code.trim().toUpperCase(), name: name.trim(), description: description.trim() || null }
    if (!payload.code || !payload.name) { setFormError('Preencha os campos obrigatórios: código e nome.'); return }
    setSaving(true)
    try {
      const response = await apiFetch(editing ? `${API_URL}/${editing.id}` : API_URL, {
        method: editing ? 'PUT' : 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editing ? { ...payload, version: editing.version } : payload),
      })
      if (!response.ok) throw new Error(await readError(response))
      const saved = await response.json() as Family
      setOpen(false); setSearch(''); setFilter('all')
      notificar('success', `Família "${saved.name}" ${editing ? 'atualizada' : 'cadastrada'} com sucesso.`, 'familia-sucesso')
      await loadFamilies()
    } catch (cause) { setFormError(cause instanceof Error ? cause.message : 'Não foi possível salvar a família.') }
    finally { setSaving(false) }
  }

  async function confirmDelete() {
    if (!deleting) return
    setSaving(true); setFormError('')
    try {
      const response = await apiFetch(`${API_URL}/${deleting.id}`, { method: 'DELETE', credentials: 'include' })
      if (!response.ok) throw new Error(await readError(response))
      notificar('success', `Família "${deleting.name}" excluída com sucesso.`, 'familia-sucesso'); setDeleting(null)
      await loadFamilies()
    } catch (cause) { setFormError(cause instanceof Error ? cause.message : 'Não foi possível excluir a família.') }
    finally { setSaving(false) }
  }

  const visible = families.filter(f => {
    const term = search.trim().toLocaleLowerCase('pt-BR')
    return [f.code, f.name, f.description ?? ''].some(v => v.toLocaleLowerCase('pt-BR').includes(term)) &&
      (filter === 'all' || (filter === 'active' && f.is_active) || (filter === 'inactive' && !f.is_active) || (filter === 'empty' && f.product_count === 0))
  })
  const metrics = [
    { label: 'Total de famílias', value: families.length, help: 'Quantidade de famílias cadastradas.', color: 'text-slate-900' },
    { label: 'Produtos associados', value: families.reduce((sum, f) => sum + f.product_count, 0), help: 'Total de produtos vinculados às famílias, incluindo os inativos.', color: 'text-blue-700' },
    { label: 'Sem produtos', value: families.filter(f => f.product_count === 0).length, help: 'Famílias ainda sem produtos. Podem possuir tempos de setup vinculados.', color: 'text-slate-700' },
  ]
  return <div className="space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="text-2xl font-bold text-slate-950">Famílias de produtos</h1>
        <p className="mt-1 text-sm text-slate-500">Organize produtos com características semelhantes para facilitar o planejamento e configurar os tempos de setup.</p></div>
      <button type="button" className={primary} onClick={() => showForm(null)}>+ Nova família</button>
    </header>
    <section className="grid gap-3 sm:grid-cols-3" aria-label="Indicadores de famílias">
      {metrics.map(m => <div key={m.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-1 text-sm text-slate-500">{m.label}<HelpTip titulo={m.label} texto={m.help}/></div>
        <p className={`mt-2 sf-metrica font-bold ${m.color}`}>{loading || error ? '—' : m.value}</p>
      </div>)}
    </section>
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold">Famílias cadastradas</h2><p className="mt-1 text-sm text-slate-500">Consulte os vínculos antes de alterar ou excluir uma família.</p></div>
        <button type="button" className={secondary} disabled={loading || saving} onClick={() => void loadFamilies()}>Atualizar lista</button></div>
      <div className="my-4 flex flex-wrap gap-3"><input aria-label="Buscar família" placeholder="Buscar por código, nome ou descrição..." className={`${fieldClass} min-w-0 flex-1`} value={search} onChange={e => setSearch(e.target.value)}/>
        <select aria-label="Filtrar famílias" className={`${fieldClass} sm:w-auto`} value={filter} onChange={e => setFilter(e.target.value)}><option value="all">Todas as famílias</option><option value="active">Ativas</option><option value="inactive">Inativas</option><option value="empty">Sem produtos</option></select></div>
      {loading ? <p className="py-10 text-center text-sm text-slate-500">Carregando famílias...</p> : error ? <div role="alert" className="py-6 text-center text-sm text-red-700"><p>{error}</p><p className="mt-1 text-slate-500">Atualize a lista para tentar novamente.</p></div> : visible.length === 0 ? <div className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-sm text-slate-500">{families.length ? 'Nenhuma família encontrada com os filtros atuais.' : 'Nenhuma família cadastrada. Clique em Nova família para começar.'}</div> :
        <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm"><thead><tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500"><th className="p-3">Código / Nome</th><th className="p-3">Descrição</th><th className="p-3">Produtos</th><th className="p-3">Status</th><th className="p-3">Ações</th></tr></thead><tbody>
          {visible.map(f => <tr key={f.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50"><td className="p-3"><p className="font-semibold text-slate-900">{f.name}</p><p className="mt-1 font-mono text-xs text-slate-500">{f.code}</p></td><td className="max-w-xs whitespace-normal break-words p-3 text-slate-600">{f.description || '—'}</td><td className="p-3 tabular-nums">{f.product_count}</td><td className="p-3"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${f.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{f.is_active ? 'Ativa' : 'Inativa'}</span></td><td className="p-3"><div className="flex flex-wrap gap-2"><button type="button" className="rounded-lg px-2 py-1 font-medium text-blue-700 hover:bg-blue-50" onClick={() => showForm(f)}>Editar</button><button type="button" className="rounded-lg px-2 py-1 font-medium text-red-700 hover:bg-red-50" onClick={() => { setDeleting(f); setFormError('') }}>Excluir</button></div></td></tr>)}
        </tbody></table></div>}
      {!loading && !error && <p className="mt-4 text-xs text-slate-500">Exibindo {visible.length} de {families.length} famílias.</p>}
    </section>
    {open && <FormDialog titulo={editing ? 'Editar família' : 'Cadastrar família'} descricao="Os campos com * são obrigatórios." bloqueado={saving} onClose={() => setOpen(false)}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div><label htmlFor="family-code" className="mb-1 block text-sm font-medium">Código *</label><input id="family-code" name="code" required maxLength={50} value={code} onChange={e => setCode(e.target.value)} className={fieldClass} placeholder="Ex.: EMB-001"/></div>
        <div><label htmlFor="family-name" className="mb-1 block text-sm font-medium">Nome *</label><input id="family-name" name="name" required maxLength={150} value={name} onChange={e => setName(e.target.value)} className={fieldClass} placeholder="Ex.: Embalagens plásticas"/></div>
        <div><label htmlFor="family-description" className="mb-1 block text-sm font-medium">Descrição</label><textarea id="family-description" name="description" maxLength={5000} rows={4} value={description} onChange={e => setDescription(e.target.value)} className={fieldClass} placeholder="Características da família (opcional)"/></div>
        {formError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{formError}</p>}
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4"><button type="button" className={secondary} disabled={saving} onClick={() => setOpen(false)}>Cancelar</button><button type="submit" className={primary} disabled={saving}>{saving ? 'Salvando...' : editing ? 'Salvar alterações' : 'Cadastrar família'}</button></div>
      </form></FormDialog>}
    {deleting && <FormDialog titulo="Excluir família" descricao="Esta ação não pode ser desfeita." bloqueado={saving} onClose={() => setDeleting(null)}>
      <p className="text-sm">Deseja excluir <strong>{deleting.code} — {deleting.name}</strong>?</p>
      <p className="mt-2 text-sm text-slate-500">Famílias vinculadas a produtos ou tempos de setup não podem ser excluídas.</p>
      {formError && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{formError}</p>}
      <div className="mt-5 flex justify-end gap-2"><button type="button" className={secondary} disabled={saving} onClick={() => setDeleting(null)}>Cancelar</button><button type="button" className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50" disabled={saving} onClick={() => void confirmDelete()}>{saving ? 'Excluindo...' : 'Confirmar exclusão'}</button></div>
    </FormDialog>}
  </div>
}

export default FamiliesPage
