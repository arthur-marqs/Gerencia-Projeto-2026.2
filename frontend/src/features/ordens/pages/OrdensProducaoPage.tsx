import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { API_BASE_URL } from '../../../lib/apiConfig'
import { apiFetch } from '../../../lib/apiFetch'
import FormDialog from '../../../components/ui/FormDialog'
import HelpTip from '../../../components/ui/HelpTip'
import { notificar } from '../../../lib/notificacoes'

type Produto = { id_produto: string; codigo: string; nome: string; unidade: string; ativo: boolean; family_id: string | null; maquinas_ids: string[] }
type Familia = { id: string; code: string; name: string }
type Maquina = { id_maquina: string; nome: string; ativo: boolean }
type Ordem = { id_ordem: string; codigo: string; produto_id: string; quantidade: string | number; prazo: string | null; prioridade: string | null; duracao_estimada_minutos: number | null; status: string; iniciado_em: string | null; concluido_em: string | null }
type Campos = { codigo: string; produto_id: string; quantidade: string; prazo: string; prioridade: string; duracao_estimada_minutos: string }
type Vinculos = Record<string, string[]>
const vazio: Campos = { codigo: '', produto_id: '', quantidade: '', prazo: '', prioridade: '', duracao_estimada_minutos: '' }
const prioridades = ['Baixa', 'Média', 'Alta']
const API = `${API_BASE_URL}/ordens-producao`
const campo = 'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100 disabled:opacity-60'
const primario = 'rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50'
const secundario = 'rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50'
function hoje() { return new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10) }
function data(v: string | null) { return v ? v.split('-').reverse().join('/') : 'Não definido' }
function normalizar(v: string) { return v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase() }
function mensagem(e: unknown) { return e instanceof Error ? e.message : 'Não foi possível conectar ao servidor.' }
function statusLabel(s: string) { return ({ PENDENTE: 'Pendente', EM_EXECUCAO: 'Em execução', EM_PRODUCAO: 'Em execução', CONCLUIDA: 'Concluída' } as Record<string, string>)[s] ?? s }
function atraso(o: Ordem) { return ['PENDENTE', 'EM_EXECUCAO', 'EM_PRODUCAO'].includes(o.status) && !!o.prazo && o.prazo < hoje() }
function incompleta(o: Ordem) { return o.prazo === null || o.prioridade === null || o.duracao_estimada_minutos === null }
function paraCampos(o: Ordem): Campos { return { codigo: o.codigo, produto_id: o.produto_id, quantidade: String(o.quantidade), prazo: o.prazo ?? '', prioridade: o.prioridade ?? '', duracao_estimada_minutos: String(o.duracao_estimada_minutos ?? '') } }
function payload(c: Campos) { return { codigo: c.codigo.trim().toUpperCase(), produto_id: c.produto_id, quantidade: c.quantidade, prazo: c.prazo || null, prioridade: c.prioridade || null, duracao_estimada_minutos: c.duracao_estimada_minutos ? Number(c.duracao_estimada_minutos) : null } }
async function json<T>(r: Response): Promise<T> {
  if (!r.ok) {
    let msg = 'Não foi possível concluir a operação. Tente novamente.'
    try { const body = await r.json() as { detail?: unknown }; if (typeof body.detail === 'string') msg = body.detail; else if (r.status === 422) msg = 'Revise os campos informados.' } catch { /* resposta não JSON */ }
    throw new Error(msg)
  }
  return r.status === 204 ? undefined as T : await r.json() as T
}
async function carregar() {
  const [o,p,f,m,v] = await Promise.all([API, `${API_BASE_URL}/produtos`, `${API_BASE_URL}/families`, `${API_BASE_URL}/maquinas`, `${API}/vinculos`].map(url => apiFetch(url, { credentials: 'include' })))
  return Promise.all([json<Ordem[]>(o),json<Produto[]>(p),json<Familia[]>(f),json<Maquina[]>(m),json<Vinculos>(v)])
}

export default function OrdensProducaoPage({ abrirNovoInicial = false }: { abrirNovoInicial?: boolean }) {
  const [ordens,setOrdens] = useState<Ordem[]>([])
  const [produtos,setProdutos] = useState<Produto[]>([])
  const [familias,setFamilias] = useState<Familia[]>([])
  const [maquinas,setMaquinas] = useState<Maquina[]>([])
  const [vinculos,setVinculos] = useState<Vinculos>({})
  const [loading,setLoading] = useState(true)
  const [erroLista,setErroLista] = useState('')
  const [modo,setModo] = useState<'novo'|'editar'|'excluir'|null>(abrirNovoInicial ? 'novo' : null)
  const [alvo,setAlvo] = useState<Ordem|null>(null)
  const [campos,setCampos] = useState<Campos>(vazio)
  const [erros,setErros] = useState<Partial<Campos>>({})
  const [erroForm,setErroForm] = useState('')
  const [saving,setSaving] = useState(false)
  const envio = useRef(false)
  const operacao = useRef<{conteudo:string;chave:string}|null>(null)
  const [busca,setBusca] = useState('')
  const [filtroStatus,setFiltroStatus] = useState('all')
  const [filtroPrioridade,setFiltroPrioridade] = useState('all')
  const [filtroPrazo,setFiltroPrazo] = useState('all')
  const [filtroVinculo,setFiltroVinculo] = useState('all')
  const [pagina,setPagina] = useState(1)
  const load = useCallback(async () => {
    setLoading(true); setErroLista('')
    try { const [o,p,f,m,v] = await carregar(); setOrdens(o); setProdutos(p); setFamilias(f); setMaquinas(m); setVinculos(v) }
    catch(e) { setErroLista(mensagem(e)) } finally { setLoading(false) }
  }, [])
  useEffect(() => {
    let ativa = true
    void carregar().then(([o,p,f,m,v]) => { if (ativa) { setOrdens(o); setProdutos(p); setFamilias(f); setMaquinas(m); setVinculos(v) } }).catch(e => { if (ativa) setErroLista(mensagem(e)) }).finally(() => { if (ativa) setLoading(false) })
    return () => { ativa = false }
  }, [])
  const produtoPorId = new Map(produtos.map(p => [p.id_produto,p]))
  const familiaPorId = new Map(familias.map(f => [f.id,f]))
  const maquinaPorId = new Map(maquinas.map(m => [m.id_maquina,m]))
  const selecionado = produtoPorId.get(campos.produto_id)
  const maquinasAtivas = selecionado?.maquinas_ids.filter(id => maquinaPorId.get(id)?.ativo) ?? []
  const familia = selecionado?.family_id ? familiaPorId.get(selecionado.family_id) : undefined
  const editavel = (o: Ordem) => o.status === 'PENDENTE' && !o.iniciado_em && !o.concluido_em && !vinculos[o.id_ordem]?.length
  const pendentes = ordens.filter(o => o.status === 'PENDENTE').length
  const execucao = ordens.filter(o => ['EM_EXECUCAO','EM_PRODUCAO'].includes(o.status)).length
  const atrasadas = ordens.filter(atraso).length
  const filtradas = ordens.filter(o => {
    const p = produtoPorId.get(o.produto_id)
    return normalizar(`${o.codigo} ${p?.codigo ?? ''} ${p?.nome ?? ''}`).includes(normalizar(busca.trim())) &&
      (filtroStatus === 'all' || (filtroStatus === 'EM_EXECUCAO' ? ['EM_EXECUCAO','EM_PRODUCAO'].includes(o.status) : o.status === filtroStatus)) &&
      (filtroPrioridade === 'all' || (filtroPrioridade === 'none' ? !o.prioridade : o.prioridade === filtroPrioridade)) &&
      (filtroPrazo === 'all' || (filtroPrazo === 'atrasadas' ? atraso(o) : filtroPrazo === 'sem' ? !o.prazo : incompleta(o))) &&
      (filtroVinculo === 'all' || (filtroVinculo === 'livres' ? editavel(o) : filtroVinculo === 'aprovadas' ? vinculos[o.id_ordem]?.includes('Aprovação') : !!vinculos[o.id_ordem]?.length))
  })
  const totalPaginas = Math.max(1, Math.ceil(filtradas.length/20))
  const paginaAtual = Math.min(pagina,totalPaginas)
  const visiveis = filtradas.slice((paginaAtual-1)*20,paginaAtual*20)
  function abrir(m: 'novo'|'editar'|'excluir', o: Ordem|null = null) { setModo(m); setAlvo(o); setCampos(o ? paraCampos(o) : vazio); setErros({}); setErroForm('') }
  function fechar() { if (!envio.current) setModo(null) }
  function atualizar(k: keyof Campos, v: string) { setCampos(c => ({...c,[k]:v})); setErros(e => ({...e,[k]:undefined})) }
  async function salvar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (envio.current) return; setErroForm('')
    const invalidos: Partial<Campos> = {}
    if (!campos.codigo.trim()) invalidos.codigo = 'Informe o código da ordem.'
    if (!campos.produto_id) invalidos.produto_id = 'Selecione um produto.'
    if (!/^\d+(\.\d{1,3})?$/.test(campos.quantidade) || Number(campos.quantidade) <= 0 || Number(campos.quantidade) >= 100000000000) invalidos.quantidade = 'Informe uma quantidade positiva com até três casas decimais e onze dígitos inteiros.'
    if (alvo && (campos.prazo !== (alvo.prazo ?? '') || campos.prioridade !== (alvo.prioridade ?? ''))) {
      if (!campos.prazo) invalidos.prazo = 'O prazo é obrigatório.'
      if (!prioridades.includes(campos.prioridade)) invalidos.prioridade = 'Uma prioridade válida é obrigatória.'
    }
    if (campos.prazo && campos.prazo !== alvo?.prazo && campos.prazo < hoje()) invalidos.prazo = 'O prazo não pode estar no passado.'
    if (campos.duracao_estimada_minutos && (!/^[1-9]\d*$/.test(campos.duracao_estimada_minutos) || Number(campos.duracao_estimada_minutos) > 2147483647)) invalidos.duracao_estimada_minutos = 'Informe um número inteiro positivo de minutos.'
    setErros(invalidos); if (Object.keys(invalidos).length) return
    envio.current = true; setSaving(true)
    try {
      const dados = payload(campos)
      const headers: Record<string,string> = {'Content-Type':'application/json'}
      let body = JSON.stringify(dados)
      if (alvo) body = JSON.stringify({...dados, anterior:payload(paraCampos(alvo))})
      else { if (operacao.current?.conteudo !== body) operacao.current = {conteudo:body,chave:crypto.randomUUID()}; headers['Idempotency-Key'] = operacao.current.chave }
      const r = await json<Ordem>(await apiFetch(alvo ? `${API}/${alvo.id_ordem}/dados` : API, {method:alvo?'PUT':'POST',credentials:'include',headers,body}))
      operacao.current = null; setModo(null); setBusca(''); setFiltroStatus('all'); setFiltroPrioridade('all'); setFiltroPrazo('all'); setFiltroVinculo('all'); setPagina(1)
      notificar('success', alvo ? `Ordem ${r.codigo} atualizada com sucesso.` : `Ordem ${r.codigo} cadastrada com sucesso.`, 'ordem-sucesso')
      await load()
    } catch(e) { setErroForm(mensagem(e)) } finally { envio.current = false; setSaving(false) }
  }
  async function excluir() {
    if (!alvo || envio.current) return; envio.current = true; setSaving(true); setErroForm('')
    try { await json<void>(await apiFetch(`${API}/${alvo.id_ordem}`, {method:'DELETE',credentials:'include'})); setModo(null); notificar('success', `Ordem ${alvo.codigo} excluída com sucesso.`, 'ordem-sucesso'); await load() }
    catch(e) { setErroForm(mensagem(e)) } finally { envio.current = false; setSaving(false) }
  }
  const inputErro = (k: keyof Campos) => erros[k] && <p id={`ordem-${k}-erro`} className="mt-1 text-sm text-red-700">{erros[k]}</p>
  return <main className="px-4 py-5 pt-[100px] sm:px-6 lg:px-7 xl:px-8">
    <div className="mx-auto max-w-[1500px] space-y-6">
      <section className="flex flex-wrap items-center justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-blue-700">Produção</p><h1 className="text-2xl font-bold tracking-tight text-slate-950">Ordens de produção</h1><p className="mt-2 text-sm text-slate-500">Cadastre, acompanhe e prepare as ordens para o planejamento.</p></div><button className={primario} disabled={loading || !!erroLista || !produtos.some(p=>p.ativo)} onClick={()=>abrir('novo')}>+ Nova ordem</button></section>
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[{titulo:'Total de ordens',valor:ordens.length,texto:'Todas as ordens registradas.',cor:'text-slate-900'},{titulo:'Pendentes',valor:pendentes,texto:'Ordens ainda não iniciadas, incluindo as aprovadas.',cor:'text-blue-700'},{titulo:'Em execução',valor:execucao,texto:'Ordens iniciadas e ainda não concluídas.',cor:'text-amber-700'},{titulo:'Atrasadas',valor:atrasadas,texto:'Ordens pendentes ou em execução com prazo anterior à data de hoje.',cor:'text-red-700'}].map(i=><article key={i.titulo} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><div className="flex items-center gap-2 text-sm text-slate-500">{i.titulo}<HelpTip titulo={i.titulo} texto={i.texto}/></div><p className={`mt-2 sf-metrica font-semibold ${i.cor}`}>{loading || erroLista ? '—' : i.valor}</p></article>)}</section>
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-semibold">Ordens cadastradas</h2><p className="mt-1 text-sm text-slate-500">Ordens vinculadas a planejamentos ou execução são protegidas.</p></div><button className={secundario} disabled={loading} onClick={()=>void load()}>Atualizar lista</button></div>
        <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5"><input aria-label="Buscar ordem" placeholder="Buscar ordem ou produto..." className={campo} value={busca} onChange={e=>{setBusca(e.target.value);setPagina(1)}}/><select aria-label="Filtrar status" className={campo} value={filtroStatus} onChange={e=>{setFiltroStatus(e.target.value);setPagina(1)}}><option value="all">Todos os status</option><option value="PENDENTE">Pendentes</option><option value="EM_EXECUCAO">Em execução</option><option value="CONCLUIDA">Concluídas</option></select><select aria-label="Filtrar prioridade" className={campo} value={filtroPrioridade} onChange={e=>{setFiltroPrioridade(e.target.value);setPagina(1)}}><option value="all">Todas as prioridades</option>{['Alta','Média','Baixa'].map(p=><option key={p}>{p}</option>)}<option value="none">Sem prioridade</option></select><select aria-label="Filtrar prazo" className={campo} value={filtroPrazo} onChange={e=>{setFiltroPrazo(e.target.value);setPagina(1)}}><option value="all">Todos os prazos</option><option value="atrasadas">Atrasadas</option><option value="sem">Sem prazo</option><option value="incompletas">Dados incompletos</option></select><select aria-label="Filtrar planejamento" className={campo} value={filtroVinculo} onChange={e=>{setFiltroVinculo(e.target.value);setPagina(1)}}><option value="all">Todos os vínculos</option><option value="livres">Sem vínculos (pendentes)</option><option value="vinculadas">Com vínculos</option><option value="aprovadas">Aprovadas</option></select></div>
        {erroLista ? <p role="alert" className="mt-5 text-sm text-red-700">{erroLista} Atualize a lista para tentar novamente.</p> : loading ? <p className="py-10 text-center text-sm text-slate-500">Carregando ordens...</p> : !visiveis.length ? <p className="py-10 text-center text-sm text-slate-500">Nenhuma ordem encontrada. {ordens.length ? 'Revise a busca e os filtros.' : 'Clique em Nova ordem para começar.'}</p> : <div className="mt-5 overflow-x-auto [scrollbar-width:thin] [scrollbar-color:#cbd5e1_transparent]"><table className="w-full min-w-[900px] text-left text-sm"><thead className="border-b border-slate-200 bg-slate-50 text-slate-600"><tr>{['Código','Produto / quantidade','Prazo','Prioridade','Duração','Status','Planejamento','Ações'].map(h=><th scope="col" key={h} className="px-3 py-3 font-medium">{h}</th>)}</tr></thead><tbody>{visiveis.map(o=>{const p=produtoPorId.get(o.produto_id);const links=vinculos[o.id_ordem]??[];const livre=editavel(o);return <tr key={o.id_ordem} className="border-b border-slate-100 hover:bg-slate-50/70"><td className="px-3 py-4 font-semibold text-slate-900">{o.codigo}</td><td className="px-3 py-4"><p className="font-medium">{p?.nome ?? 'Produto não localizado'}</p><p className="mt-1 text-xs text-slate-500">{new Intl.NumberFormat('pt-BR',{maximumFractionDigits:3}).format(Number(o.quantidade))} {p?.unidade}{p && !p.ativo?' · Inativo':''}</p></td><td className="px-3 py-4"><span className={atraso(o)?'font-semibold text-red-700':'text-slate-600'}>{data(o.prazo)}</span>{atraso(o)&&<p className="text-xs text-red-700">Atrasada</p>}</td><td className="px-3 py-4"><span className={o.prioridade==='Alta'?'font-semibold text-amber-700':'text-slate-600'}>{o.prioridade??'Não definida'}</span></td><td className="px-3 py-4 text-slate-600">{o.duracao_estimada_minutos===null?'Não definida':`${o.duracao_estimada_minutos} min`}</td><td className="px-3 py-4"><span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${o.status==='CONCLUIDA'?'bg-emerald-50 text-emerald-700':o.status==='PENDENTE'?'bg-blue-50 text-blue-700':'bg-amber-50 text-amber-800'}`}>{statusLabel(o.status)}</span></td><td className="px-3 py-4 text-xs">{links.length ? <span className="font-medium text-blue-700">{links.join(' · ')}</span> : <span className="text-slate-500">Sem vínculo</span>}{incompleta(o)&&o.status==='PENDENTE'&&<p className="mt-1 text-amber-700">Dados incompletos</p>}</td><td className="px-3 py-4">{livre?<div className="flex flex-wrap gap-2"><button className="font-medium text-blue-700 hover:underline" onClick={()=>abrir('editar',o)}>Editar</button><button className="font-medium text-red-700 hover:underline" onClick={()=>abrir('excluir',o)}>Excluir</button></div>:<span className="inline-flex items-center gap-1 text-xs text-slate-500">Protegida <HelpTip titulo="Ordem protegida" texto="A edição e a exclusão estão bloqueadas porque a ordem possui vínculos ou já foi iniciada."/></span>}</td></tr>})}</tbody></table></div>}
        {!loading&&!erroLista&&<div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500"><p>Exibindo {visiveis.length} de {filtradas.length} ordens filtradas ({ordens.length} no total).</p><div className="flex items-center gap-2"><button className={secundario} disabled={paginaAtual===1} onClick={()=>setPagina(paginaAtual-1)}>Anterior</button><span>Página {paginaAtual} de {totalPaginas}</span><button className={secundario} disabled={paginaAtual===totalPaginas} onClick={()=>setPagina(paginaAtual+1)}>Próxima</button></div></div>}
        {!loading&&!erroLista&&!produtos.some(p=>p.ativo)&&<p className="mt-3 text-sm text-amber-700">Cadastre um produto ativo antes de criar uma ordem.</p>}
      </section>
    </div>
    {(modo==='editar'||(modo==='novo'&&!loading&&!erroLista&&produtos.some(p=>p.ativo)))&&<FormDialog titulo={alvo?`Editar ordem — ${alvo.codigo}`:'Cadastrar ordem'} descricao="Os campos com * são obrigatórios. Os dados de planejamento podem ser completados depois." bloqueado={saving} onClose={fechar}>
      <form className="space-y-4" onSubmit={salvar} noValidate>
        <div><label htmlFor="ordem-codigo" className="mb-1.5 block text-sm font-medium">Código *</label><input id="ordem-codigo" name="codigo" className={campo} maxLength={50} value={campos.codigo} onChange={e=>atualizar('codigo',e.target.value)} aria-invalid={!!erros.codigo} aria-describedby={erros.codigo?'ordem-codigo-erro':undefined} placeholder="Ex.: OP-001"/>{inputErro('codigo')}</div>
        <div><label htmlFor="ordem-produto" className="mb-1.5 block text-sm font-medium">Produto *</label><select id="ordem-produto" name="produto_id" className={campo} value={campos.produto_id} onChange={e=>atualizar('produto_id',e.target.value)} aria-invalid={!!erros.produto_id} aria-describedby={erros.produto_id?'ordem-produto_id-erro':undefined}><option value="">Selecione um produto</option>{produtos.filter(p=>p.ativo||p.id_produto===alvo?.produto_id).map(p=><option key={p.id_produto} value={p.id_produto}>{p.codigo} — {p.nome} ({p.unidade}){!p.ativo?' · Inativo':''}</option>)}</select>{inputErro('produto_id')}{selecionado&&<div className="mt-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-600"><p>Família: {familia?.name??'Sem família'}</p><p className="mt-1">Máquinas ativas compatíveis: {maquinasAtivas.length?maquinasAtivas.map(id=>maquinaPorId.get(id)?.nome).join(', '):'Nenhuma'}</p>{(!familia||!maquinasAtivas.length)&&<p className="mt-1 text-amber-700">Confira os vínculos do produto antes de planejar.</p>}</div>}</div>
        <div><label htmlFor="ordem-quantidade" className="mb-1.5 block text-sm font-medium">Quantidade * {selecionado?`(${selecionado.unidade})`:''}</label><input id="ordem-quantidade" name="quantidade" type="number" min="0.001" step="0.001" className={campo} value={campos.quantidade} onChange={e=>atualizar('quantidade',e.target.value)} aria-invalid={!!erros.quantidade} aria-describedby={erros.quantidade?'ordem-quantidade-erro':undefined} placeholder="Ex.: 5000"/>{inputErro('quantidade')}</div>
        <div className="grid gap-4 sm:grid-cols-2"><div><div className="mb-1.5 flex items-center gap-2"><label htmlFor="ordem-prazo" className="text-sm font-medium">Prazo</label><HelpTip titulo="Prazo" texto="Data prevista de conclusão. Ordens não concluídas com prazo anterior a hoje são destacadas como atrasadas."/></div><input id="ordem-prazo" type="date" name="prazo" className={campo} value={campos.prazo} onChange={e=>atualizar('prazo',e.target.value)} aria-invalid={!!erros.prazo} aria-describedby={erros.prazo?'ordem-prazo-erro':undefined}/>{inputErro('prazo')}</div><div><div className="mb-1.5 flex items-center gap-2"><label htmlFor="ordem-prioridade" className="text-sm font-medium">Prioridade</label><HelpTip titulo="Prioridade" texto="Grau de urgência usado pelo sequenciamento junto com o prazo e os tempos de setup."/></div><select id="ordem-prioridade" name="prioridade" className={campo} value={campos.prioridade} onChange={e=>atualizar('prioridade',e.target.value)} aria-invalid={!!erros.prioridade} aria-describedby={erros.prioridade?'ordem-prioridade-erro':undefined}><option value="">Não definida</option>{prioridades.map(p=><option key={p}>{p}</option>)}</select>{inputErro('prioridade')}</div></div>
        <div><div className="mb-1.5 flex items-center gap-2"><label htmlFor="ordem-duracao" className="text-sm font-medium">Duração estimada (min)</label><HelpTip titulo="Duração estimada" texto="Tempo previsto para fabricar a quantidade da ordem. Informe minutos inteiros positivos; não é o tempo de setup nem o tempo real de execução."/></div><input id="ordem-duracao" name="duracao_estimada_minutos" type="number" min="1" step="1" className={campo} value={campos.duracao_estimada_minutos} onChange={e=>atualizar('duracao_estimada_minutos',e.target.value)} aria-invalid={!!erros.duracao_estimada_minutos} aria-describedby={erros.duracao_estimada_minutos?'ordem-duracao_estimada_minutos-erro':undefined} placeholder="Ex.: 120"/>{inputErro('duracao_estimada_minutos')}</div>
        {(!campos.prazo||!campos.prioridade||!campos.duracao_estimada_minutos)&&<p className="text-xs text-amber-700">Prazo, prioridade e duração podem ser informados depois, mas são necessários para gerar a sequência sugerida.</p>}
        {erroForm&&<p role="alert" className="text-sm text-red-700">{erroForm}</p>}
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4"><button type="button" className={secundario} disabled={saving} onClick={fechar}>Cancelar</button><button type="submit" className={primario} disabled={saving}>{saving?'Salvando...':alvo?'Salvar alterações':'Cadastrar ordem'}</button></div>
      </form>
    </FormDialog>}
    {modo==='excluir'&&alvo&&<FormDialog titulo="Excluir ordem" descricao="Esta ação não poderá ser desfeita." bloqueado={saving} onClose={fechar}><p className="text-sm">Deseja excluir a ordem <strong>{alvo.codigo}</strong>? Somente ordens pendentes e sem vínculos podem ser excluídas.</p>{erroForm&&<p role="alert" className="mt-3 text-sm text-red-700">{erroForm}</p>}<div className="mt-5 flex justify-end gap-2"><button className={secundario} disabled={saving} onClick={fechar}>Cancelar</button><button className="rounded-lg bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50" disabled={saving} onClick={()=>void excluir()}>{saving?'Excluindo...':'Excluir ordem'}</button></div></FormDialog>}
  </main>
}
