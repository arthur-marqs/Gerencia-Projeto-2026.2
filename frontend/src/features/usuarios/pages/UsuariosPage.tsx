import { API_BASE_URL } from '../../../lib/apiConfig'
import { useEffect, useState, type FormEvent } from 'react'
import { apiFetch } from '../../../lib/apiFetch'
import FormDialog from '../../../components/ui/FormDialog'
import HelpTip from '../../../components/ui/HelpTip'
import { notificar } from '../../../lib/notificacoes'

type Usuario = { id: string; nome: string; email: string; perfis: string[]; ativo: boolean }
type Formulario = { nome: string; email: string; senha: string; perfis: string[] }
type Acao = 'excluir' | 'desativar' | 'reativar'
type Erros = Record<string, string>
type Falha = { mensagem: string; campos: Erros; podeDesativar: boolean }

const API = `${API_BASE_URL}/usuarios`
const PERFIS = ['ADMINISTRADOR', 'PLANEJADOR', 'OPERADOR']
const nomePerfil = (perfil: string) => perfil === 'ADMINISTRADOR' ? 'Administrador' : perfil === 'PLANEJADOR' ? 'Planejador' : 'Operador'
const vazio = (): Formulario => ({ nome: '', email: '', senha: '', perfis: [] })
const inputClass = 'mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100'
const buttonClass = 'rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50'

async function lerFalha(response: Response): Promise<Falha> {
  const falha: Falha = { mensagem: 'Não foi possível concluir a operação.', campos: {}, podeDesativar: false }
  if (response.status === 401) falha.mensagem = 'Sua sessão expirou. Entre novamente.'
  if (response.status === 403) falha.mensagem = 'Somente administradores podem gerenciar usuários.'
  try {
    const { detail } = await response.json()
    if (typeof detail === 'string') falha.mensagem = detail
    else if (Array.isArray(detail)) {
      for (const erro of detail) {
        const campo = String(erro.loc?.[1] ?? '')
        falha.campos[campo] = campo === 'perfis' ? 'Selecione pelo menos um perfil válido.'
          : campo === 'senha' ? 'A senha deve ter pelo menos 8 caracteres.'
            : campo === 'nome' ? 'Informe um nome de 1 a 150 caracteres.' : 'Informe um e-mail válido de até 254 caracteres.'
      }
      falha.mensagem = 'Confira os campos indicados.'
    } else if (detail) {
      falha.campos = detail.campos ?? {}
      falha.mensagem = detail.mensagem ?? Object.values(falha.campos).join(' ')
      falha.podeDesativar = detail.pode_desativar === true
    }
  } catch { /* Mantém a mensagem correspondente ao status. */ }
  return falha
}

export default function UsuariosPage({ onSessionChange }: { onSessionChange: () => Promise<void> }) {
  const [usuarios, setUsuarios] = useState<Usuario[]>([])
  const [selecionado, setSelecionado] = useState<Usuario | null>(null)
  const [form, setForm] = useState<Formulario>(vazio)
  const [modo, setModo] = useState<'novo' | 'consulta' | 'edicao'>('novo')
  const [carregando, setCarregando] = useState(true)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const [campos, setCampos] = useState<Erros>({})
  const [aberto, setAberto] = useState(false)
  const [busca, setBusca] = useState('')
  const [perfilFiltro, setPerfilFiltro] = useState('')
  const [statusFiltro, setStatusFiltro] = useState('')
  const [confirmacao, setConfirmacao] = useState<Acao | null>(null)
  const [oferecerDesativacao, setOferecerDesativacao] = useState(false)

  useEffect(() => {
    let ativo = true
    async function carregar() {
      try {
        const response = await apiFetch(API, { credentials: 'include' })
        if (!response.ok) {
          const falha = await lerFalha(response)
          if (ativo) setErro(falha.mensagem)
          return
        }
        const lista = await response.json() as Usuario[]
        if (ativo) setUsuarios(lista)
      } catch {
        if (ativo) setErro('Não foi possível carregar os usuários.')
      } finally {
        if (ativo) setCarregando(false)
      }
    }
    void carregar()
    return () => { ativo = false }
  }, [])

  function limparAvisos() {
    setErro(''); setCampos({}); setOferecerDesativacao(false)
  }

  function preencher(usuario: Usuario) {
    setSelecionado(usuario)
    setForm({ nome: usuario.nome, email: usuario.email, perfis: usuario.perfis, senha: '' })
    setModo('consulta')
  }

  async function consultar(usuario: Usuario) {
    limparAvisos(); setOcupado(true)
    try {
      const response = await apiFetch(`${API}/${usuario.id}`, { credentials: 'include' })
      if (!response.ok) { setErro((await lerFalha(response)).mensagem); return }
      preencher(await response.json() as Usuario)
      setAberto(true)
    } catch { setErro('Não foi possível consultar o usuário.') }
    finally { setOcupado(false) }
  }

  function atualizarLista(usuario: Usuario) {
    setUsuarios((atual) => [...atual.filter((item) => item.id !== usuario.id), usuario]
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')))
    preencher(usuario)
  }

  async function salvar(event: FormEvent) {
    event.preventDefault(); limparAvisos()
    const invalidos: Erros = {}
    if (!form.nome.trim() || form.nome.trim().length > 150) invalidos.nome = 'Informe um nome de 1 a 150 caracteres.'
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()) || form.email.trim().length > 254) invalidos.email = 'Informe um e-mail válido de até 254 caracteres.'
    if (form.perfis.length === 0) invalidos.perfis = 'Selecione pelo menos um perfil.'
    if ((modo === 'novo' || form.senha !== '') && form.senha.length < 8) invalidos.senha = 'A senha deve ter pelo menos 8 caracteres.'
    if (Object.keys(invalidos).length) { setCampos(invalidos); setErro('Confira os campos indicados.'); return }
    setOcupado(true)
    try {
      const response = await apiFetch(modo === 'novo' ? API : `${API}/${selecionado!.id}`, {
        method: modo === 'novo' ? 'POST' : 'PUT', credentials: 'include',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form),
      })
      if (!response.ok) {
        const falha = await lerFalha(response); setErro(falha.mensagem); setCampos(falha.campos); return
      }
      const usuario = await response.json() as Usuario
      atualizarLista(usuario)
      setAberto(false)
      notificar('success', modo === 'novo' ? 'Usuário cadastrado com sucesso.' : 'Usuário atualizado com sucesso.', 'usuario-sucesso')
      await onSessionChange()
    } catch { setErro('Não foi possível salvar o usuário. Tente novamente.') }
    finally { setOcupado(false) }
  }

  async function executarAcao() {
    if (!selecionado || !confirmacao) return
    const acao = confirmacao
    limparAvisos(); setOcupado(true)
    try {
      const response = await apiFetch(`${API}/${selecionado.id}${acao === 'excluir' ? '' : '/status'}`, {
        method: acao === 'excluir' ? 'DELETE' : 'PATCH', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        ...(acao === 'excluir' ? {} : { body: JSON.stringify({ ativo: acao === 'reativar' }) }),
      })
      if (!response.ok) {
        const falha = await lerFalha(response)
        setErro(falha.mensagem); setOferecerDesativacao(falha.podeDesativar); return
      }
      if (acao === 'excluir') {
        setUsuarios((atual) => atual.filter((item) => item.id !== selecionado.id))
        setSelecionado(null); setForm(vazio()); setModo('novo')
      } else atualizarLista(await response.json() as Usuario)
      setAberto(false)
      notificar('success', `Usuário ${acao === 'excluir' ? 'excluído' : acao === 'desativar' ? 'desativado' : 'reativado'} com sucesso.`, 'usuario-sucesso')
      await onSessionChange()
    } catch { setErro('Não foi possível concluir a operação. Tente novamente.') }
    finally { setOcupado(false); setConfirmacao(null) }
  }

  function fechar() {
    if (ocupado) return
    setAberto(false); setConfirmacao(null); setForm(vazio()); setSelecionado(null); limparAvisos()
  }
  const consulta = modo === 'consulta'
  const ativos = usuarios.filter(u => u.ativo).length
  const filtrados = usuarios.filter(u => {
    const termo = busca.trim().toLocaleLowerCase('pt-BR')
    return (!termo || `${u.nome} ${u.email}`.toLocaleLowerCase('pt-BR').includes(termo))
      && (!perfilFiltro || u.perfis.includes(perfilFiltro))
      && (!statusFiltro || u.ativo === (statusFiltro === 'ativo'))
  })
  return (
    <main className="space-y-6 px-4 pb-8 pt-[100px] sm:px-6 lg:px-7 xl:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div><h1 className="text-2xl font-bold text-slate-950">Usuários</h1>
          <p className="mt-1 text-sm text-slate-500">Gerencie contas e permissões de acesso.</p></div>
        <button data-cy="usuario-novo" className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50" disabled={ocupado} onClick={() => {
          limparAvisos(); setSelecionado(null); setForm(vazio()); setModo('novo'); setAberto(true)
        }}>+ Novo usuário</button>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {[{titulo:'Total de usuários', valor:usuarios.length, ajuda:'Todas as contas cadastradas.', cor:'text-slate-900'}, {titulo:'Ativos', valor:ativos, ajuda:'Contas que podem acessar o sistema.', cor:'text-emerald-700'}, {titulo:'Inativos', valor:usuarios.length-ativos, ajuda:'Contas com acesso bloqueado.', cor:'text-slate-500'}].map(item => <div key={item.titulo} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-2 text-sm text-slate-500">{item.titulo}<HelpTip titulo={item.titulo} texto={item.ajuda}/></div>
          <p className={`mt-2 sf-metrica font-bold ${item.cor}`}>{carregando ? '—' : item.valor}</p>
        </div>)}
      </div>
      {!aberto && erro && <p data-cy="usuario-erro" role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{erro}</p>}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-label="Lista de usuários">
        <h2 className="text-lg font-semibold">Usuários cadastrados</h2>
        <div className="my-4 grid gap-3 md:grid-cols-3">
          <input aria-label="Buscar usuário" placeholder="Buscar por nome ou e-mail..." className={inputClass} value={busca} onChange={e => setBusca(e.target.value)}/>
          <select aria-label="Filtrar por perfil" className={inputClass} value={perfilFiltro} onChange={e => setPerfilFiltro(e.target.value)}><option value="">Todos os perfis</option>{PERFIS.map(p => <option key={p} value={p}>{nomePerfil(p)}</option>)}</select>
          <select aria-label="Filtrar por situação" className={inputClass} value={statusFiltro} onChange={e => setStatusFiltro(e.target.value)}><option value="">Todos os status</option><option value="ativo">Ativos</option><option value="inativo">Inativos</option></select>
        </div>
        {carregando ? <p className="py-4 text-sm text-slate-500">Carregando usuários...</p> : filtrados.length === 0 ? <p className="py-4 text-sm text-slate-500">Nenhum usuário encontrado. Revise a busca e os filtros.</p> : <div className="overflow-x-auto [scrollbar-width:thin] [scrollbar-color:#cbd5e1_transparent]">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead><tr className="border-b text-slate-500"><th className="py-3">Nome / E-mail</th><th>Perfis</th><th>Situação</th><th>Ações</th></tr></thead>
            <tbody>{filtrados.map(usuario => <tr data-cy="usuario-linha" data-usuario-id={usuario.id} key={usuario.id} className="border-b border-slate-100">
              <td className="py-4 pr-3"><div className="flex items-center gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-full bg-blue-50 text-xs font-semibold text-blue-700">{usuario.nome.trim().split(/\s+/).slice(0,2).map(n => n[0]?.toUpperCase()).join('')}</span><div><p className="font-semibold">{usuario.nome}</p><p className="mt-1 break-all text-xs text-slate-500">{usuario.email}</p></div></div></td>
              <td className="pr-3"><div className="flex flex-wrap gap-1">{usuario.perfis.map(p => <span key={p} className={`rounded-md px-2 py-1 text-xs ${p === 'ADMINISTRADOR' ? 'bg-violet-50 text-violet-700' : p === 'PLANEJADOR' ? 'bg-blue-50 text-blue-700' : 'bg-teal-50 text-teal-700'}`}>{nomePerfil(p)}</span>)}</div></td>
              <td><span className={`rounded-full px-2 py-1 text-xs ${usuario.ativo ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{usuario.ativo ? 'Ativo' : 'Inativo'}</span></td>
              <td><button disabled={ocupado} className={buttonClass} onClick={() => void consultar(usuario)}>Gerenciar</button></td>
            </tr>)}</tbody>
          </table>
        </div>}
        <p className="mt-4 text-xs text-slate-500">Exibindo {filtrados.length} de {usuarios.length} usuários.</p>
      </section>
      {aberto && <FormDialog titulo={confirmacao ? 'Confirmar operação' : modo === 'novo' ? 'Cadastrar usuário' : consulta ? 'Dados do usuário' : 'Editar usuário'} bloqueado={ocupado} onClose={fechar}>
        {erro && <p data-cy="usuario-erro" role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{erro}</p>}
        {oferecerDesativacao && selecionado && !confirmacao && <button data-cy="usuario-oferecer-desativacao" disabled={ocupado} className={`${buttonClass} mb-3`} onClick={() => { limparAvisos(); setConfirmacao('desativar') }}>Desativar usuário</button>}
        {!confirmacao ? (
        <section data-cy="usuario-detalhes">
          {selecionado && <p className="mt-2 text-sm text-slate-500">Situação: {selecionado.ativo ? 'Ativo' : 'Inativo'}</p>}
          <form className="mt-5 space-y-5" noValidate onSubmit={(event) => void salvar(event)}>
            <fieldset disabled={ocupado || consulta} className="space-y-5 disabled:opacity-80">
              {(['nome', 'email'] as const).map((campo) => <div key={campo}>
                <label htmlFor={`usuario-${campo}`} className="text-sm font-medium">{campo === 'nome' ? 'Nome' : 'E-mail'} *</label>
                <input data-cy={`usuario-${campo}`} id={`usuario-${campo}`} name={campo} type={campo === 'email' ? 'email' : 'text'} autoComplete={campo === 'email' ? 'off' : 'name'}
                  value={form[campo]} maxLength={campo === 'nome' ? 150 : 254} required className={inputClass}
                  aria-invalid={Boolean(campos[campo])} aria-describedby={campos[campo] ? `erro-${campo}` : undefined}
                  onChange={(event) => setForm({ ...form, [campo]: event.target.value })} />
                {campos[campo] && <p id={`erro-${campo}`} className="mt-1 text-sm text-red-700">{campos[campo]}</p>}
              </div>)}
              {!consulta && <div><label htmlFor="usuario-senha" className="text-sm font-medium">{modo === 'novo' ? 'Senha inicial *' : 'Nova senha'}</label>
                <input data-cy="usuario-senha" id="usuario-senha" name="senha" type="password" autoComplete="new-password" value={form.senha} minLength={8} required={modo === 'novo'} className={inputClass}
                  aria-invalid={Boolean(campos.senha)} aria-describedby="ajuda-senha erro-senha" onChange={(event) => setForm({ ...form, senha: event.target.value })} />
                <p id="ajuda-senha" className="mt-1 text-xs text-slate-500">Mínimo de 8 caracteres.{modo === 'edicao' && ' Deixe em branco para manter a senha atual. Ao substituir, as sessões abertas serão encerradas.'}</p>
                {campos.senha && <p id="erro-senha" className="mt-1 text-sm text-red-700">{campos.senha}</p>}</div>}
              <fieldset aria-describedby={campos.perfis ? 'erro-perfis' : undefined}>
                <legend className="mb-2 text-sm font-medium">Perfis de acesso *</legend><p className="mb-2 text-xs text-slate-500">Selecione os perfis necessários. <HelpTip titulo="Permissões" texto="Administrador gerencia contas; Planejador organiza e aprova; Operador executa ordens. Multiperfil reúne as permissões selecionadas."/></p>
                {PERFIS.map((perfil) => <label key={perfil} className="mb-2 flex items-center gap-2 text-sm">
                  <input data-cy={`usuario-perfil-${perfil}`} type="checkbox" checked={form.perfis.includes(perfil)} onChange={(event) => setForm({ ...form,
                    perfis: event.target.checked ? [...form.perfis, perfil] : form.perfis.filter((p) => p !== perfil),
                  })} />{perfil === 'ADMINISTRADOR' ? 'Administrador' : perfil === 'PLANEJADOR' ? 'Planejador' : 'Operador'}
                </label>)}
                {campos.perfis && <p id="erro-perfis" className="text-sm text-red-700">{campos.perfis}</p>}
              </fieldset>
            </fieldset>
            <div className="flex flex-wrap gap-2">
              {!consulta && <button data-cy="usuario-salvar" disabled={ocupado} type="submit" className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">{ocupado ? 'Salvando...' : 'Salvar usuário'}</button>}
              {consulta && <button data-cy="usuario-editar" disabled={ocupado} type="button" className={buttonClass} onClick={() => { limparAvisos(); setModo('edicao') }}>Editar</button>}
              {modo === 'novo' && <button type="button" className={buttonClass} disabled={ocupado} onClick={fechar}>Cancelar</button>}
              {modo === 'edicao' && <button data-cy="usuario-cancelar-edicao" disabled={ocupado} type="button" className={buttonClass} onClick={() => { limparAvisos(); preencher(selecionado!) }}>Cancelar edição</button>}
              {consulta && selecionado && <>
                <button data-cy="usuario-status" disabled={ocupado} type="button" className={buttonClass} onClick={() => setConfirmacao(selecionado.ativo ? 'desativar' : 'reativar')}>{selecionado.ativo ? 'Desativar' : 'Reativar'}</button>
                <button data-cy="usuario-excluir" disabled={ocupado} type="button" className={`${buttonClass} text-red-700`} onClick={() => setConfirmacao('excluir')}>Excluir</button>
              </>}
            </div>
          </form>
        </section>
        ) : selecionado && (
        <section data-cy="usuario-confirmacao">
          <h2 id="confirmacao-titulo" className="text-xl font-semibold">{confirmacao === 'excluir' ? 'Excluir' : confirmacao === 'desativar' ? 'Desativar' : 'Reativar'} usuário?</h2>
          <p className="mt-4 font-semibold">{selecionado.nome}</p><p className="break-all text-slate-600">{selecionado.email}</p>
          <p id="confirmacao-descricao" className="mt-4 text-sm text-slate-600">{confirmacao === 'excluir' ? 'A conta será removida permanentemente. Contas com vínculos de produção devem ser desativadas.' : confirmacao === 'desativar' ? 'As sessões serão encerradas e novos logins serão bloqueados. O histórico de produção será preservado.' : 'A conta poderá fazer um novo login. As sessões anteriores continuarão inválidas.'}</p>
          <div className="mt-6 flex justify-end gap-3">
            <button data-cy="usuario-cancelar" disabled={ocupado} className={buttonClass} onClick={() => setConfirmacao(null)}>Cancelar</button>
            <button data-cy="usuario-confirmar" disabled={ocupado} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" onClick={() => void executarAcao()}>{ocupado ? 'Aguarde...' : 'Confirmar'}</button>
          </div>
        </section>
        )}
      </FormDialog>}
    </main>
  )
}
