import { useState, type FormEvent } from 'react'
import FormDialog from '../../../components/ui/FormDialog'
import { API_BASE_URL } from '../../../lib/apiConfig'
import { apiFetch, SESSION_EXPIRED_EVENT } from '../../../lib/apiFetch'
import { notificar } from '../../../lib/notificacoes'

type Props = { nome: string; email: string; perfis: string[]; modo: 'perfil' | 'senha'; onSenha: () => void; onClose: () => void }
const nomes: Record<string, string> = { ADMINISTRADOR: 'Administrador', PLANEJADOR: 'Planejador', OPERADOR: 'Operador' }
const input = 'w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50'
const primary = 'rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50'
const secondary = 'rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50'

function CampoSenha({ id, titulo, value, onChange, atual, ocupado }: { id: string; titulo: string; value: string; onChange: (v: string) => void; atual?: boolean; ocupado: boolean }) {
  const [visivel, setVisivel] = useState(false)
  return <div className="space-y-1.5">
    <label htmlFor={id} className="text-sm font-medium text-slate-700">{titulo}</label>
    <div className="relative">
      <input id={id} data-cy={id} type={visivel ? 'text' : 'password'} autoComplete={atual ? 'current-password' : 'new-password'} value={value} onChange={e => onChange(e.target.value)} disabled={ocupado} required maxLength={atual ? 4096 : 128} className={`${input} pr-20`} />
      <button type="button" aria-label={`${visivel ? 'Ocultar' : 'Mostrar'} ${titulo.toLowerCase()}`} aria-pressed={visivel} onClick={() => setVisivel(v => !v)} className="absolute inset-y-1 right-1 rounded-md px-2 text-xs font-medium text-blue-700 hover:bg-blue-50">{visivel ? 'Ocultar' : 'Mostrar'}</button>
    </div>
  </div>
}

export default function PerfilDialog({ nome, email, perfis, modo, onSenha, onClose }: Props) {
  const [atual, setAtual] = useState('')
  const [nova, setNova] = useState('')
  const [confirmacao, setConfirmacao] = useState('')
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)

  async function salvar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (ocupado) return
    setErro('')
    if (!atual) {setErro('Informe sua senha atual.'); return}
    if (nova.length < 8 || nova.length > 128) {setErro('A nova senha deve ter de 8 a 128 caracteres.'); return}
    if (nova === atual) {setErro('A nova senha deve ser diferente da atual.'); return}
    if (nova !== confirmacao) {setErro('As novas senhas não coincidem.'); return}
    setOcupado(true)
    try {
      const resposta = await apiFetch(`${API_BASE_URL}/auth/me/senha`, {
        method: 'POST', credentials: 'include', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({senha_atual: atual, nova_senha: nova, confirmacao}),
      })
      if (!resposta.ok) {
        const dados = await resposta.json().catch(() => null)
        setErro(typeof dados?.detail === 'string' ? dados.detail : 'Não foi possível alterar a senha. Confira os campos.')
        return
      }
      setAtual(''); setNova(''); setConfirmacao('')
      notificar('success', 'Senha alterada com sucesso. Entre novamente com a nova senha.')
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT))
    } catch {
      setErro('Não foi possível conectar ao servidor. Tente novamente.')
    } finally {setOcupado(false)}
  }

  return <FormDialog titulo={modo === 'perfil' ? 'Meu perfil' : 'Alterar senha'} bloqueado={ocupado} onClose={onClose}>
    {modo === 'perfil' ? <div className="space-y-5">
      <div className="flex items-center gap-4 rounded-xl bg-slate-50 p-4">
        <span className="grid size-14 shrink-0 place-items-center rounded-full bg-blue-100 text-lg font-bold text-blue-700">{nome.trim().split(/\s+/).slice(0,2).map(n => n[0]?.toUpperCase()).join('')}</span>
        <div className="min-w-0"><p className="break-words font-semibold text-slate-900">{nome}</p><p className="mt-1 break-all text-sm text-slate-500">{email}</p></div>
      </div>
      <div><h3 className="mb-2 text-sm font-semibold">Perfis de acesso</h3><div className="flex flex-wrap gap-2">{perfis.map(p => <span key={p} className={`rounded-md px-3 py-1.5 text-sm font-medium ${p === 'ADMINISTRADOR' ? 'bg-violet-50 text-violet-700' : p === 'OPERADOR' ? 'bg-teal-50 text-teal-700' : 'bg-blue-50 text-blue-700'}`}>{nomes[p] ?? p}</span>)}</div><p className="mt-2 text-xs text-slate-500">Os dados e as permissões são gerenciados pelo administrador.</p></div>
      <div className="flex justify-end border-t border-slate-200 pt-4"><button className={primary} type="button" onClick={onSenha}>Alterar senha</button></div>
    </div> : <form onSubmit={salvar} noValidate className="space-y-4">
      <CampoSenha id="senha-atual" titulo="Senha atual" atual value={atual} onChange={setAtual} ocupado={ocupado}/>
      <CampoSenha id="nova-senha" titulo="Nova senha" value={nova} onChange={setNova} ocupado={ocupado}/>
      <p className="text-xs text-slate-500">De 8 a 128 caracteres. Use uma senha exclusiva.</p>
      <CampoSenha id="confirmar-senha" titulo="Confirmar nova senha" value={confirmacao} onChange={setConfirmacao} ocupado={ocupado}/>
      {erro && <p data-cy="senha-erro" role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{erro}</p>}
      <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">Ao salvar, todas as sessões desta conta serão encerradas.</div>
      <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4">
        <button type="button" className={secondary} disabled={ocupado} onClick={onClose}>Cancelar</button>
        <button type="submit" className={primary} disabled={ocupado}>{ocupado ? 'Salvando...' : 'Salvar nova senha'}</button>
      </div>
    </form>}
  </FormDialog>
}
