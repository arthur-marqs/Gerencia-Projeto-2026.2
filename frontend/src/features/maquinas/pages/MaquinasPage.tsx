import { API_BASE_URL } from '../../../lib/apiConfig'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { apiFetch } from '../../../lib/apiFetch'
import FormDialog from '../../../components/ui/FormDialog'
import HelpTip from '../../../components/ui/HelpTip'
import { notificar } from '../../../lib/notificacoes'

type ErrosFormulario = {
  codigo?: string
  nome?: string
}

type Maquina = {
  id_maquina: string
  codigo: string
  nome: string
  descricao: string | null
  ativo: boolean
  criado_em: string
}

function MaquinasPage() {
  const [formularioAberto, setFormularioAberto] = useState(false)
  const [busca, setBusca] = useState('')
  const [filtroStatus, setFiltroStatus] = useState('todos')
  const [codigo, setCodigo] = useState('')
  const [nome, setNome] = useState('')
  const [descricao, setDescricao] = useState('')
  const [erros, setErros] = useState<ErrosFormulario>({})
  const [mensagemErro, setMensagemErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [maquinas, setMaquinas] = useState<Maquina[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erroListagem, setErroListagem] = useState('')
  const [maquinaEmEdicao, setMaquinaEmEdicao] = useState<string | null>(null)
  const [maquinaEmAcao, setMaquinaEmAcao] = useState<string | null>(null)

  const [confirmacao, setConfirmacao] = useState<{ maquina: Maquina; tipo: 'status' | 'excluir' } | null>(null)

  async function carregarMaquinas() {
    setCarregando(true)
    setErroListagem('')

    try {
      const response = await apiFetch(`${API_BASE_URL}/maquinas`, {
        credentials: 'include',
      })

      if (!response.ok) {
        setErroListagem('Não foi possível carregar as máquinas.')
        return
      }

      const data: Maquina[] = await response.json()
      setMaquinas(data)
    } catch {
      setErroListagem('Não foi possível conectar ao servidor.')
    } finally {
      setCarregando(false)
    }
  }

  useEffect(() => {
    let ativa = true

    async function carregarMaquinasIniciais() {
      try {
        const response = await apiFetch(`${API_BASE_URL}/maquinas`, {
          credentials: 'include',
        })

        if (!response.ok) {
          if (ativa) {
            setErroListagem('Não foi possível carregar as máquinas.')
          }
          return
        }

        const data: Maquina[] = await response.json()

        if (ativa) {
          setMaquinas(data)
        }
      } catch {
        if (ativa) {
          setErroListagem('Não foi possível conectar ao servidor.')
        }
      } finally {
        if (ativa) {
          setCarregando(false)
        }
      }
    }

    void carregarMaquinasIniciais()

    return () => {
      ativa = false
    }
  }, [])

  function validarFormulario() {
    const novosErros: ErrosFormulario = {}

    if (!codigo.trim()) {
      novosErros.codigo = 'Informe o código da máquina.'
    }

    if (!nome.trim()) {
      novosErros.nome = 'Informe o nome da máquina.'
    }

    setErros(novosErros)
    return Object.keys(novosErros).length === 0
  }

  function cancelarEdicao() {
    setFormularioAberto(false)
    setMaquinaEmEdicao(null)
    setCodigo('')
    setNome('')
    setDescricao('')
    setErros({})
    setMensagemErro('')
  }

  function novaMaquina() {
    cancelarEdicao()
    setFormularioAberto(true)
  }

  function editarMaquina(maquina: Maquina) {
    setFormularioAberto(true)
    setMaquinaEmEdicao(maquina.id_maquina)
    setCodigo(maquina.codigo)
    setNome(maquina.nome)
    setDescricao(maquina.descricao ?? '')
    setErros({})
    setMensagemErro('')
  }

  async function salvarMaquina(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMensagemErro('')

    if (!validarFormulario()) {
      return
    }

    setSalvando(true)

    try {
      const endpoint = maquinaEmEdicao
        ? `${API_BASE_URL}/maquinas/${maquinaEmEdicao}`
        : `${API_BASE_URL}/maquinas`
      const response = await apiFetch(endpoint, {
        method: maquinaEmEdicao ? 'PUT' : 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ codigo, nome, descricao }),
      })

      if (response.status === 409) {
        const data = await response.json()
        setMensagemErro(data.detail)
        return
      }

      if (response.status === 422) {
        const data = await response.json()
        const campos = new Set<string>(
          data.detail.flatMap((erro: { loc: string[] }) =>
            erro.loc.filter((campo) => campo === 'codigo' || campo === 'nome'),
          ),
        )
        const novosErros: ErrosFormulario = {}

        if (campos.has('codigo')) {
          novosErros.codigo = 'Informe um código válido para a máquina.'
        }

        if (campos.has('nome')) {
          novosErros.nome = 'Informe um nome válido para a máquina.'
        }

        setErros(novosErros)
        setMensagemErro('Revise os campos obrigatórios da máquina.')
        return
      }

      if (!response.ok) {
        setMensagemErro(
          maquinaEmEdicao
            ? 'Não foi possível atualizar a máquina.'
            : 'Não foi possível cadastrar a máquina.',
        )
        return
      }

      const estavaEditando = Boolean(maquinaEmEdicao)
      cancelarEdicao()
      notificar('success', estavaEditando
        ? 'Máquina atualizada com sucesso.'
        : 'Máquina cadastrada com sucesso.', 'maquina-sucesso')
      await carregarMaquinas()
    } catch {
      setMensagemErro('Não foi possível conectar ao servidor.')
    } finally {
      setSalvando(false)
    }
  }

  async function alterarStatus(maquina: Maquina) {
    const novoStatus = !maquina.ativo
    setMaquinaEmAcao(maquina.id_maquina)
    setMensagemErro('')
    try {
      const response = await apiFetch(
        `${API_BASE_URL}/maquinas/${maquina.id_maquina}/status`,
        {
          method: 'PATCH',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ativo: novoStatus }),
        },
      )
      if (!response.ok) {
        notificar('error', novoStatus
          ? 'Não foi possível ativar a máquina.'
          : 'Não foi possível inativar a máquina.', 'maquina-erro')
        return
      }

      notificar('success', novoStatus
        ? 'Máquina ativada com sucesso.'
        : 'Máquina inativada com sucesso.', 'maquina-sucesso')
      await carregarMaquinas()
    } catch {
      notificar('error', 'Não foi possível conectar ao servidor.', 'maquina-erro')
    } finally {
      setMaquinaEmAcao(null)
    }
  }

  async function excluirMaquina(maquina: Maquina) {
    setMaquinaEmAcao(maquina.id_maquina)
    setMensagemErro('')
    try {
      const response = await apiFetch(
        `${API_BASE_URL}/maquinas/${maquina.id_maquina}`,
        { method: 'DELETE', credentials: 'include' },
      )
      if (response.status === 409) {
        const data = await response.json()
        notificar('error', data.detail, 'maquina-erro')
        return
      }
      if (!response.ok) {
        notificar('error', 'Não foi possível excluir a máquina.', 'maquina-erro')
        return
      }

      notificar('success', 'Máquina excluída com sucesso.', 'maquina-sucesso')
      await carregarMaquinas()
    } catch {
      notificar('error', 'Não foi possível conectar ao servidor.', 'maquina-erro')
    } finally {
      setMaquinaEmAcao(null)
    }
  }

  const totalAtivas = maquinas.filter(maquina => maquina.ativo).length
  const termo = busca.trim().toLocaleLowerCase('pt-BR')
  const maquinasFiltradas = maquinas.filter(maquina => {
    const corresponde = [maquina.codigo, maquina.nome, maquina.descricao ?? ''].some(valor => valor.toLocaleLowerCase('pt-BR').includes(termo))
    return corresponde && (filtroStatus === 'todos' || (filtroStatus === 'ativas' ? maquina.ativo : !maquina.ativo))
  })

  return (
    <main className="px-4 py-5 pt-[100px] sm:px-6 lg:px-7 xl:px-8">
      <div className="mx-auto max-w-[1500px] space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div><h1 className="text-2xl font-bold text-slate-950">Máquinas</h1>
            <p className="mt-1 text-sm text-slate-500">Gerencie os equipamentos disponíveis para o planejamento da produção.</p></div>
          <button data-cy="maquina-nova" type="button" onClick={novaMaquina} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"><span aria-hidden="true" className="text-lg leading-none">+</span> Nova máquina</button>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {[{ titulo: 'Total de máquinas', valor: maquinas.length, cor: 'text-slate-900' }, { titulo: 'Ativas', valor: totalAtivas, cor: 'text-emerald-700' }, { titulo: 'Inativas', valor: maquinas.length - totalAtivas, cor: 'text-slate-600' }].map(item => (
            <div key={item.titulo} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center gap-1 text-sm text-slate-500">{item.titulo}{item.titulo === 'Ativas' && <HelpTip titulo="Máquinas ativas" texto="Máquinas ativas podem ser consideradas em novos planejamentos, desde que sejam compatíveis com o produto." />}{item.titulo === 'Inativas' && <HelpTip titulo="Máquinas inativas" texto="Máquinas inativas ficam fora de novos planejamentos, mas seus registros históricos permanecem disponíveis." />}</div>
              <p className={`mt-2 sf-metrica font-semibold ${item.cor}`}>{carregando || erroListagem ? '—' : item.valor}</p>
            </div>
          ))}
        </div>
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 p-4 sm:p-5">
            <div><h2 className="text-lg font-semibold text-slate-900">Máquinas cadastradas</h2><p className="mt-1 text-sm text-slate-500">Consulte, edite e gerencie a disponibilidade.</p></div>
            <button type="button" disabled={carregando} onClick={() => void carregarMaquinas()} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">Atualizar lista</button>
            <div className="flex w-full flex-wrap items-end gap-3">
              <div className="min-w-[180px] flex-1"><label htmlFor="maquina-busca" className="mb-1 block text-xs font-medium text-slate-600">Buscar máquina</label><input id="maquina-busca" type="search" value={busca} onChange={event => setBusca(event.target.value)} placeholder="Código, nome ou descrição" className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm" /></div>
              <div><label htmlFor="maquina-filtro-status" className="mb-1 block text-xs font-medium text-slate-600">Status</label><select id="maquina-filtro-status" value={filtroStatus} onChange={event => setFiltroStatus(event.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm"><option value="todos">Todos</option><option value="ativas">Ativas</option><option value="inativas">Inativas</option></select></div>
              <button type="button" onClick={() => { setBusca(''); setFiltroStatus('todos') }} className="rounded-lg px-3 py-2.5 text-sm font-medium text-blue-700 hover:bg-blue-50">Limpar filtros</button>
            </div>
          </div>
            {carregando ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Carregando máquinas...
              </div>
            ) : erroListagem ? (
              <div className="p-6">
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
                >
                  {erroListagem}
                </div>
              </div>
            ) : maquinas.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-sm font-medium text-slate-700">
                  Nenhuma máquina cadastrada.
                </p>
                <p className="mt-1 text-sm text-slate-500">
                  Clique em Nova máquina para começar.
                </p>
              </div>
            ) : maquinasFiltradas.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">Nenhuma máquina corresponde à busca ou ao filtro.</div>
            ) : (
              <div className="overflow-x-auto">
                <table
                  data-cy="maquinas-tabela"
                  className="w-full min-w-[690px] text-left text-sm"
                >
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Código</th>
                      <th className="px-4 py-3 font-semibold">Nome</th>
                      <th className="px-4 py-3 font-semibold">Descrição</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {maquinasFiltradas.map((maquina) => (
                      <tr
                        key={maquina.id_maquina}
                        data-cy="maquina-item"
                        className="text-slate-700 transition-colors hover:bg-slate-50"
                      >
                        <td className="px-4 py-3 font-semibold text-slate-900">
                          {maquina.codigo}
                        </td>
                        <td className="px-4 py-3">{maquina.nome}</td>
                        <td className="px-4 py-3">
                          {maquina.descricao || '—'}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={
                              maquina.ativo
                                ? 'inline-flex rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700'
                                : 'inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600'
                            }
                          >
                            {maquina.ativo ? 'Ativa' : 'Inativa'}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => editarMaquina(maquina)}
                              className="cursor-pointer rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              disabled={maquinaEmAcao !== null}
                              onClick={() => setConfirmacao({ maquina, tipo: 'status' })}
                              className="cursor-pointer rounded-lg border border-blue-200 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                            >
                              {maquina.ativo ? 'Inativar' : 'Ativar'}
                            </button>
                            <button
                              type="button"
                              disabled={maquinaEmAcao !== null}
                              onClick={() => setConfirmacao({ maquina, tipo: 'excluir' })}
                              className="cursor-pointer rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                            >
                              Excluir
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

          {!carregando && !erroListagem && <p className="border-t border-slate-100 px-4 py-3 text-xs text-slate-500">Exibindo {maquinasFiltradas.length} de {maquinas.length} máquinas.</p>}
        </section>
        {confirmacao && <FormDialog titulo={confirmacao.tipo === 'excluir' ? 'Excluir máquina' : confirmacao.maquina.ativo ? 'Inativar máquina' : 'Ativar máquina'} descricao={`${confirmacao.maquina.codigo} — ${confirmacao.maquina.nome}`} onClose={() => setConfirmacao(null)}>
          <p data-cy="maquina-confirmacao-texto" className="text-sm text-slate-700">{confirmacao.tipo === 'excluir' ? `Deseja excluir definitivamente a máquina ${confirmacao.maquina.codigo}?` : confirmacao.maquina.ativo ? `Deseja inativar a máquina ${confirmacao.maquina.codigo}? Ela não será disponibilizada para novos planejamentos.` : `Deseja ativar a máquina ${confirmacao.maquina.codigo}?`}</p>
          <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4">
            <button type="button" data-cy="maquina-cancelar-acao" onClick={() => setConfirmacao(null)} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancelar</button>
            <button type="button" data-cy="maquina-confirmar-acao" className={`rounded-lg px-4 py-2.5 text-sm font-semibold text-white ${confirmacao.tipo === 'excluir' ? 'bg-red-700 hover:bg-red-800' : 'bg-blue-600 hover:bg-blue-700'}`} onClick={() => { const { maquina, tipo } = confirmacao; setConfirmacao(null); if (tipo === 'excluir') void excluirMaquina(maquina); else void alterarStatus(maquina) }}>{confirmacao.tipo === 'excluir' ? 'Excluir máquina' : confirmacao.maquina.ativo ? 'Inativar máquina' : 'Ativar máquina'}</button>
          </div>
        </FormDialog>}
        {formularioAberto && <FormDialog titulo={maquinaEmEdicao ? 'Editar máquina' : 'Nova máquina'} descricao="Informe o código e o nome da máquina. Campos com * são obrigatórios." bloqueado={salvando} onClose={cancelarEdicao}>
            <form className="space-y-5" onSubmit={salvarMaquina} noValidate>
              <div>
                <label
                  htmlFor="maquina-codigo"
                  className="mb-2 block text-sm font-medium text-slate-700"
                >
                  Código <span className="text-red-600">*</span>
                </label>
                <input
                  id="maquina-codigo"
                  data-cy="maquina-codigo"
                  type="text"
                  value={codigo}
                  onChange={(event) => setCodigo(event.target.value)}
                  placeholder="Ex.: MAQ-001"
                  aria-required="true"
                  aria-invalid={Boolean(erros.codigo)}
                  className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
                {erros.codigo && (
                  <p className="mt-1.5 text-sm text-red-600">{erros.codigo}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="maquina-nome"
                  className="mb-2 block text-sm font-medium text-slate-700"
                >
                  Nome <span className="text-red-600">*</span>
                </label>
                <input
                  id="maquina-nome"
                  data-cy="maquina-nome"
                  type="text"
                  value={nome}
                  onChange={(event) => setNome(event.target.value)}
                  placeholder="Ex.: Cortadora"
                  aria-required="true"
                  aria-invalid={Boolean(erros.nome)}
                  className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
                {erros.nome && (
                  <p className="mt-1.5 text-sm text-red-600">{erros.nome}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="maquina-descricao"
                  className="mb-2 block text-sm font-medium text-slate-700"
                >
                  Descrição{' '}
                  <span className="font-normal text-slate-400">(opcional)</span>
                </label>
                <textarea
                  id="maquina-descricao"
                  data-cy="maquina-descricao"
                  value={descricao}
                  onChange={(event) => setDescricao(event.target.value)}
                  rows={3}
                  placeholder="Detalhes sobre a máquina"
                  className="w-full resize-y rounded-xl border border-slate-300 px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
              </div>

              {mensagemErro && (
                <div
                  data-cy="maquina-erro"
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
                >
                  {mensagemErro}
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
                <button type="button" disabled={salvando} onClick={cancelarEdicao} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">{maquinaEmEdicao ? 'Cancelar edição' : 'Cancelar'}</button>
              <button
                data-cy="maquina-salvar"
                type="submit"
                disabled={salvando}
                className="cursor-pointer rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {salvando
                  ? 'Salvando...'
                  : maquinaEmEdicao
                    ? 'Salvar alterações'
                    : 'Cadastrar máquina'}
              </button>
              </div>
            </form>
        </FormDialog>}
      </div>
    </main>
  )
}

export default MaquinasPage
