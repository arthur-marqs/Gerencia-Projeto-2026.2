import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { API_BASE_URL } from '../../../lib/apiConfig'
import { apiFetch } from '../../../lib/apiFetch'
import FormDialog from '../../../components/ui/FormDialog'
import HelpTip from '../../../components/ui/HelpTip'
import { notificar } from '../../../lib/notificacoes'
import CompatibilidadeMaquinas, { type Maquina } from '../components/CompatibilidadeMaquinas'

type Produto = { id_produto: string; codigo: string; nome: string; unidade: string; family_id: string | null; ativo: boolean; criado_em: string; maquinas_ids: string[] }
type Family = { id: string; code: string; name: string; is_active: boolean }
type Campos = { codigo: string; nome: string; unidade: string }
type Modo = 'novo' | 'editar' | 'compatibilidade' | 'excluir' | 'status'
const inicial: Campos = { codigo: '', nome: '', unidade: '' }
const API = `${API_BASE_URL}/produtos`
const campo = 'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100 disabled:opacity-60'
const primario = 'rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50'
const secundario = 'rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50'
const acao = 'rounded-lg px-2 py-1 text-sm font-medium hover:bg-slate-100 disabled:opacity-50'

async function json<T>(response: Response): Promise<T> {
  if (!response.ok) {
    let mensagem = 'Não foi possível concluir a operação. Tente novamente.'
    try {
      const body = await response.json() as { detail?: unknown }
      if (typeof body.detail === 'string') mensagem = body.detail
      else if (response.status === 422) mensagem = 'Verifique os campos e as opções informadas.'
    } catch { /* Usa a mensagem padrão. */ }
    throw new Error(mensagem)
  }
  return response.status === 204 ? undefined as T : await response.json() as T
}
async function carregarDados() {
  const [p, f, m] = await Promise.all([API, `${API_BASE_URL}/families`, `${API_BASE_URL}/maquinas`].map(url => apiFetch(url, { credentials: 'include' })))
  return Promise.all([json<Produto[]>(p), json<Family[]>(f), json<Maquina[]>(m)])
}
function mensagem(cause: unknown) { return cause instanceof Error ? cause.message : 'Não foi possível conectar ao servidor.' }
function normalizar(v: string) { return v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR') }

export default function ProdutosPage() {
  const [produtos, setProdutos] = useState<Produto[]>([])
  const [familias, setFamilias] = useState<Family[]>([])
  const [maquinas, setMaquinas] = useState<Maquina[]>([])
  const [loading, setLoading] = useState(true)
  const [erroLista, setErroLista] = useState('')
  const [saving, setSaving] = useState(false)
  const [modo, setModo] = useState<Modo | null>(null)
  const [alvo, setAlvo] = useState<Produto | null>(null)
  const [campos, setCampos] = useState<Campos>(inicial)
  const [familyId, setFamilyId] = useState('')
  const [familiasPendentes, setFamiliasPendentes] = useState<Partial<Record<string, string>>>({})
  const [ids, setIds] = useState<string[]>([])
  const [erros, setErros] = useState<Partial<Campos>>({})
  const [erroForm, setErroForm] = useState('')
  const [busca, setBusca] = useState('')
  const [filtro, setFiltro] = useState('all')
  const [filtroFamilia, setFiltroFamilia] = useState('all')
  const load = useCallback(async () => {
    setLoading(true); setErroLista('')
    try {
      const [p, f, m] = await carregarDados()
      setProdutos(p); setFamilias(f); setMaquinas(m)
      setFamiliasPendentes(pendentes => {
        const restantes = { ...pendentes }
        for (const produtoId of Object.keys(restantes)) {
          const produto = p.find(item => item.id_produto === produtoId)
          const familiaId = restantes[produtoId]
          if (!produto || familiaId === (produto.family_id ?? '') ||
              (familiaId && !f.some(familia => familia.id === familiaId && familia.is_active))) {
            delete restantes[produtoId]
          }
        }
        return restantes
      })
    }
    catch (cause) { setErroLista(mensagem(cause)) }
    finally { setLoading(false) }
  }, [])
  useEffect(() => {
    let ativo = true
    void carregarDados().then(([p,f,m]) => { if (ativo) { setProdutos(p); setFamilias(f); setMaquinas(m) } }).catch(cause => { if (ativo) setErroLista(mensagem(cause)) }).finally(() => { if (ativo) setLoading(false) })
    return () => { ativo = false }
  }, [])
  function abrir(tipo: Modo, produto: Produto | null = null) {
    setAlvo(produto); setModo(tipo); setCampos(produto ? { codigo: produto.codigo, nome: produto.nome, unidade: produto.unidade } : inicial)
    setFamilyId(produto?.family_id ?? ''); setIds(produto?.maquinas_ids ?? []); setErros({}); setErroForm('')
  }
  const ativos = new Set(maquinas.filter(m => m.ativo).map(m => m.id_maquina))
  const qtdAtivas = (p: Produto) => p.maquinas_ids.filter(id => ativos.has(id)).length
  const temInativas = ids.some(id => !ativos.has(id))
  function opcoesFamilias(atual: string) {
    return <><option value="">Sem família</option>{familias.filter(f => f.is_active || f.id === atual).map(f => <option key={f.id} value={f.id} disabled={!f.is_active}>{f.code} - {f.name}{f.is_active ? '' : ' (inativa)'}</option>)}</>
  }
  async function salvar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setErroForm('')
    const invalidos: Partial<Campos> = {}
    if (!campos.codigo.trim()) invalidos.codigo = 'Informe o código do produto.'
    if (!campos.nome.trim()) invalidos.nome = 'Informe o nome do produto.'
    if (!campos.unidade.trim()) invalidos.unidade = 'Informe a unidade do produto.'
    setErros(invalidos)
    if (Object.keys(invalidos).length) return
    const mudouIds = !alvo || [...ids].sort().join(',') !== [...alvo.maquinas_ids].sort().join(',')
    if (mudouIds && temInativas) { setErroForm('Remova as máquinas inativas antes de salvar.'); return }
    setSaving(true)
    try {
      const payload = { codigo: campos.codigo.trim(), nome: campos.nome.trim(), unidade: campos.unidade.trim(), family_id: familyId || null, maquinas_ids: ids }
      await json<Produto>(await apiFetch(alvo ? `${API}/${alvo.id_produto}` : API, { method: alvo ? 'PUT' : 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }))
      if (alvo && familyId !== (alvo.family_id ?? '')) {
        setFamiliasPendentes(pendentes => {
          const restantes = { ...pendentes }
          delete restantes[alvo.id_produto]
          return restantes
        })
      }
      setModo(null); setBusca(''); setFiltro('all'); setFiltroFamilia('all')
      notificar('success', alvo ? 'Produto atualizado com sucesso.' : 'Produto cadastrado com sucesso.', 'produto-sucesso')
      await load()
    } catch (cause) { setErroForm(mensagem(cause)) }
    finally { setSaving(false) }
  }
  function familiaSelecionada(p: Produto) {
    return familiasPendentes[p.id_produto] ?? p.family_id ?? ''
  }
  function selecionarFamilia(p: Produto, id: string) {
    setFamiliasPendentes(pendentes => ({ ...pendentes, [p.id_produto]: id }))
  }
  function confirmarAssociacao(p: Produto) {
    const id = familiaSelecionada(p)
    if (!id) {
      notificar('error', 'Selecione uma família para associar ao produto.', 'produto-associacao-erro')
      return
    }
    void associar(p, id)
  }
  async function associar(p: Produto, id: string) {
    setSaving(true)
    try {
      const atualizado = await json<Produto>(await apiFetch(`${API}/${p.id_produto}/familia`, { method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ family_id: id || null }) }))
      setProdutos(lista => lista.map(item => item.id_produto === p.id_produto ? atualizado : item))
      setFamiliasPendentes(pendentes => {
        const restantes = { ...pendentes }
        delete restantes[p.id_produto]
        return restantes
      })
      notificar('success', id ? 'Família associada ao produto com sucesso.' : 'Associação de família removida com sucesso.', 'produto-associacao-sucesso')
    } catch (cause) { notificar('error', mensagem(cause), 'produto-associacao-erro') }
    finally { setSaving(false) }
  }
  async function confirmarAcao() {
    if (!alvo || !modo) return
    setErroForm(''); setSaving(true)
    try {
      const base = `${API}/${alvo.id_produto}`
      if (modo === 'compatibilidade') {
        await json(await apiFetch(`${base}/maquinas`, { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ maquinas_ids: ids }) }))
        notificar('success', 'Compatibilidades salvas com sucesso.', 'compatibilidade-sucesso')
      } else if (modo === 'excluir') {
        await json(await apiFetch(base, { method: 'DELETE', credentials: 'include' }))
        notificar('success', 'Produto excluído com sucesso.', 'produto-sucesso')
      } else if (modo === 'status') {
        await json(await apiFetch(`${base}/status`, { method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ativo: !alvo.ativo }) }))
        notificar('success', alvo.ativo ? 'Produto inativado com sucesso.' : 'Produto reativado com sucesso.', 'produto-sucesso')
      }
      setModo(null); await load()
    } catch (cause) { setErroForm(mensagem(cause)) }
    finally { setSaving(false) }
  }
  const visiveis = produtos.filter(p => [p.codigo,p.nome,p.unidade].some(v => normalizar(v).includes(normalizar(busca.trim()))) &&
    (filtroFamilia === 'all' || (filtroFamilia === 'none' ? !p.family_id : p.family_id === filtroFamilia)) &&
    (filtro === 'all' || (filtro === 'active' && p.ativo) || (filtro === 'inactive' && !p.ativo) || (filtro === 'no-machines' && qtdAtivas(p) === 0)))
  const indicadores = [
    { n: 'Total de produtos', v: produtos.length, h: 'Todos os produtos cadastrados, incluindo os inativos.', cor: 'text-slate-900' },
    { n: 'Ativos', v: produtos.filter(p => p.ativo).length, h: 'Produtos disponíveis para novas ordens de produção.', cor: 'text-emerald-700' },
    { n: 'Sem família', v: produtos.filter(p => !p.family_id).length, h: 'Produtos sem vínculo com uma família. Configure a família para utilizar os tempos de setup.', cor: 'text-amber-700' },
    { n: 'Sem máquina ativa', v: produtos.filter(p => qtdAtivas(p) === 0).length, h: 'Produtos sem nenhuma máquina compatível ativa, incluindo os produtos inativos.', cor: 'text-amber-700' },
  ]
  return <main className="px-4 py-5 pt-[100px] sm:px-6 lg:px-7 xl:px-8"><div className="mx-auto max-w-[1500px] space-y-6">
    <header className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-bold text-slate-950">Produtos</h1><p className="mt-1 text-sm text-slate-500">Gerencie os produtos da fábrica, suas famílias e as máquinas que podem fabricá-los.</p></div><button type="button" data-cy="produto-novo" className={primario} disabled={loading || saving || !!erroLista} onClick={() => abrir('novo')}>+ Novo produto</button></header>
    <section className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label="Indicadores de produtos">{indicadores.map(i => <div key={i.n} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><div className="flex items-center gap-1 text-sm text-slate-500">{i.n}<HelpTip titulo={i.n} texto={i.h}/></div><p className={`mt-2 sf-metrica font-bold ${i.cor}`}>{loading || erroLista ? '—' : i.v}</p></div>)}</section>
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold">Produtos cadastrados</h2><p className="mt-1 text-sm text-slate-500">Confira os vínculos e o status de cada produto.</p></div><button className={secundario} type="button" disabled={loading || saving} onClick={() => void load()}>Atualizar lista</button></div>
      <div className="my-4 flex flex-wrap gap-3"><input aria-label="Buscar produto" placeholder="Buscar por código, nome ou unidade..." className={`${campo} min-w-0 flex-1`} value={busca} onChange={e => setBusca(e.target.value)}/><select aria-label="Filtrar por status ou compatibilidade" className={`${campo} sm:w-auto`} value={filtro} onChange={e => setFiltro(e.target.value)}><option value="all">Todos os produtos</option><option value="active">Ativos</option><option value="inactive">Inativos</option><option value="no-machines">Sem máquina ativa</option></select><select aria-label="Filtrar por família" className={`${campo} sm:w-auto`} value={filtroFamilia} onChange={e => setFiltroFamilia(e.target.value)}><option value="all">Todas as famílias</option><option value="none">Sem família</option>{familias.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></div>
      {loading ? <p className="py-10 text-center text-sm text-slate-500">Carregando produtos...</p> : erroLista ? <p role="alert" className="py-8 text-center text-sm text-red-700">{erroLista} Atualize a lista para tentar novamente.</p> : !visiveis.length ? <p className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-sm text-slate-500">{produtos.length ? 'Nenhum produto encontrado com os filtros atuais.' : 'Nenhum produto cadastrado. Clique em Novo produto para começar.'}</p> : <div className="overflow-x-auto"><table data-cy="produtos-tabela" className="w-full min-w-[850px] text-left text-sm"><thead><tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">{['Código','Nome','Unidade','Família','Status','Compatibilidade','Ações'].map(t => <th key={t} scope="col" className="p-3">{t}</th>)}</tr></thead><tbody>{visiveis.map(p => <tr key={p.id_produto} data-cy="produto-item" className="border-b border-slate-100 last:border-0 hover:bg-slate-50"><td className="p-3 font-semibold text-slate-900">{p.codigo}</td><td className="p-3">{p.nome}</td><td className="p-3">{p.unidade}</td><td className="min-w-[190px] p-3">
        <select aria-label={`Família de ${p.codigo}`} data-cy={`produto-familia-${p.id_produto}`} className={`${campo} !py-2 ${!familiaSelecionada(p) ? 'border-amber-300' : ''}`} value={familiaSelecionada(p)} disabled={saving} onChange={e => selecionarFamilia(p, e.target.value)}>{opcoesFamilias(p.family_id ?? '')}</select>
        <div className="mt-2 flex flex-wrap gap-1">
          <button type="button" aria-label={`Confirmar família de ${p.codigo}`} data-cy={`produto-familia-confirmar-${p.id_produto}`} className="rounded-lg border border-blue-200 px-2 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50" disabled={saving} onClick={() => confirmarAssociacao(p)}>Confirmar</button>
          {p.family_id && <button type="button" aria-label={`Remover família de ${p.codigo}`} data-cy={`produto-familia-remover-${p.id_produto}`} className="rounded-lg px-2 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50" disabled={saving} onClick={() => void associar(p, '')}>Remover</button>}
        </div>
        {familiaSelecionada(p) !== (p.family_id ?? '') && <p className="mt-1 text-xs text-amber-700">Alteração não salva.</p>}
      </td><td className="p-3"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${p.ativo ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{p.ativo ? 'Ativo' : 'Inativo'}</span></td><td className="p-3"><button type="button" data-cy={`produto-compatibilidade-${p.id_produto}`} className="rounded-lg border border-blue-200 px-2 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50" disabled={saving} onClick={() => abrir('compatibilidade',p)}>Máquinas compatíveis</button><p className={`mt-1 text-xs ${qtdAtivas(p) ? 'text-slate-500' : 'text-amber-700'}`}>{qtdAtivas(p)} ativa(s) de {p.maquinas_ids.length} vinculada(s)</p></td><td className="p-3"><div className="flex flex-wrap gap-1"><button type="button" className={`${acao} text-blue-700`} disabled={saving} onClick={() => abrir('editar',p)}>Editar</button><button type="button" className={`${acao} text-slate-600`} disabled={saving} onClick={() => abrir('status',p)}>{p.ativo ? 'Inativar' : 'Reativar'}</button><button type="button" className={`${acao} text-red-700`} disabled={saving} onClick={() => abrir('excluir',p)}>Excluir</button></div></td></tr>)}</tbody></table></div>}
      {!loading && !erroLista && <p className="mt-4 text-xs text-slate-500">Exibindo {visiveis.length} de {produtos.length} produtos.</p>}
    </section>
    {(modo === 'novo' || modo === 'editar') && <FormDialog titulo={modo === 'novo' ? 'Cadastrar produto' : 'Editar produto'} descricao="Os campos com * são obrigatórios. Família e máquinas podem ser configuradas depois." bloqueado={saving} onClose={() => setModo(null)}><form noValidate onSubmit={salvar} className="space-y-4">
      {([{ k: 'codigo', n: 'Código', ph: 'Ex.: PRD-001', max: 50 }, { k: 'nome', n: 'Nome', ph: 'Ex.: Tampa plástica', max: 150 }, { k: 'unidade', n: 'Unidade', ph: 'Ex.: un', max: 20 }] as const).map(i => <div key={i.k}><label htmlFor={i.k} className="mb-1 block text-sm font-medium">{i.n} *</label><input id={i.k} data-cy={`produto-${i.k}`} className={campo} required maxLength={i.max} value={campos[i.k]} aria-invalid={!!erros[i.k]} aria-describedby={erros[i.k] ? `${i.k}-erro` : undefined} disabled={saving} placeholder={i.ph} onChange={e => setCampos(c => ({...c,[i.k]:e.target.value}))}/>{erros[i.k] && <p id={`${i.k}-erro`} className="mt-1 text-sm text-red-700">{erros[i.k]}</p>}</div>)}
      <div><div className="mb-1 flex items-center gap-1"><label htmlFor="produto-form-familia" className="text-sm font-medium">Família</label><HelpTip titulo="Família" texto="Agrupa produtos para configurar as trocas de setup."/></div><select id="produto-form-familia" className={campo} value={familyId} disabled={saving} onChange={e => setFamilyId(e.target.value)}>{opcoesFamilias(familyId)}</select></div>
      <div><div className="mb-1 flex items-center gap-1 text-sm font-medium">Máquinas compatíveis<HelpTip titulo="Compatibilidade" texto="Define quais máquinas podem fabricar este produto. Somente máquinas ativas podem receber novos vínculos."/></div><CompatibilidadeMaquinas maquinas={maquinas} selecionadas={ids} onChange={setIds} bloqueado={saving}/></div>
      {modo === 'editar' && <p className="text-xs text-slate-500">Código, nome e unidade de produtos com ordens vinculadas são protegidos. Alterações de compatibilidade e família podem afetar novos planejamentos.</p>}
      {erroForm && <p data-cy="produto-erro" role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{erroForm}</p>}
      <div className="flex justify-end gap-2 border-t border-slate-100 pt-4"><button type="button" className={secundario} disabled={saving} onClick={() => setModo(null)}>Cancelar</button><button data-cy="produto-salvar" className={primario} type="submit" disabled={saving}>{saving ? 'Salvando...' : modo === 'novo' ? 'Cadastrar produto' : 'Salvar alterações'}</button></div>
    </form></FormDialog>}
    {modo === 'compatibilidade' && alvo && <FormDialog titulo="Máquinas compatíveis" descricao={`${alvo.codigo} — ${alvo.nome}`} bloqueado={saving} onClose={() => setModo(null)}><div data-cy="compatibilidade-modal" className="space-y-4"><CompatibilidadeMaquinas maquinas={maquinas} selecionadas={ids} onChange={setIds} bloqueado={saving}/>{erroForm && <p role="alert" data-cy="compatibilidade-erro" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{erroForm}</p>}<div className="flex justify-end gap-2 border-t border-slate-100 pt-4"><button type="button" className={secundario} disabled={saving} onClick={() => setModo(null)}>Cancelar</button><button type="button" data-cy="compatibilidade-salvar" className={primario} disabled={saving || temInativas} onClick={() => void confirmarAcao()}>{saving ? 'Salvando...' : 'Salvar compatibilidade'}</button></div></div></FormDialog>}
    {(modo === 'excluir' || modo === 'status') && alvo && <FormDialog titulo={modo === 'excluir' ? 'Excluir produto' : alvo.ativo ? 'Inativar produto' : 'Reativar produto'} descricao={modo === 'excluir' ? 'Esta ação não pode ser desfeita.' : 'O histórico será preservado.'} bloqueado={saving} onClose={() => setModo(null)}><p className="text-sm">Confirma a ação para <strong>{alvo.codigo} — {alvo.nome}</strong>?</p><p className="mt-2 text-sm text-slate-500">{modo === 'excluir' ? 'Produtos vinculados a ordens não podem ser excluídos.' : alvo.ativo ? 'O produto deixará de estar disponível para novas ordens. Ordens existentes não serão canceladas.' : 'O produto voltará a estar disponível para novas ordens.'}</p>{erroForm && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{erroForm}</p>}<div className="mt-5 flex justify-end gap-2"><button type="button" className={secundario} disabled={saving} onClick={() => setModo(null)}>Cancelar</button><button type="button" className={modo === 'excluir' ? 'rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50' : primario} disabled={saving} onClick={() => void confirmarAcao()}>{saving ? 'Processando...' : modo === 'excluir' ? 'Confirmar exclusão' : alvo.ativo ? 'Confirmar inativação' : 'Confirmar reativação'}</button></div></FormDialog>}
  </div></main>
}
