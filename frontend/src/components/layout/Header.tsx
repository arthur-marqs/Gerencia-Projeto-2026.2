import { useEffect, useRef, useState } from 'react'
import PerfilDialog from '../../features/auth/components/PerfilDialog'

type HeaderProps = {
  nome: string
  email: string
  perfis: string[]
  onLogout: () => void
  onHelp: () => void
}

export default function Header({ nome, email, perfis, onLogout, onHelp }: HeaderProps) {
  const [menu, setMenu] = useState(false)
  const [modal, setModal] = useState<'perfil' | 'senha' | null>(null)
  const area = useRef<HTMLDivElement>(null)
  const gatilho = useRef<HTMLButtonElement>(null)
  const initials = nome.trim().split(/\s+/).slice(0, 2).map(p => p[0]?.toUpperCase()).join('')

  useEffect(() => {
    if (!menu) return
    function fora(event: PointerEvent) {
      if (event.target instanceof Node && !area.current?.contains(event.target)) setMenu(false)
    }
    function teclado(event: KeyboardEvent) {
      if (event.key === 'Escape') { setMenu(false); gatilho.current?.focus() }
    }
    document.addEventListener('pointerdown', fora)
    document.addEventListener('keydown', teclado)
    return () => {
      document.removeEventListener('pointerdown', fora)
      document.removeEventListener('keydown', teclado)
    }
  }, [menu])

  const item = 'flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-600'
  function abrir(destino: 'perfil' | 'senha') { setMenu(false); setModal(destino) }

  return <>
    <header className="fixed top-0 right-0 left-0 z-30 h-20 border-b border-slate-200 bg-white/95 backdrop-blur lg:left-64">
      <div className="flex h-full items-center justify-end gap-1 pr-3 pl-28 sm:gap-3 sm:pr-7 lg:px-8">
        <button type="button" data-cy="abrir-ajuda" onClick={onHelp} className="flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-600" aria-label="Central de ajuda"><span aria-hidden="true" className="grid size-5 place-items-center rounded-full border border-current text-xs font-semibold">?</span><span className="hidden sm:inline">Ajuda</span></button>
        <div className="relative" ref={area}>
          <button ref={gatilho} type="button" data-cy="menu-conta" aria-label="Menu da conta" aria-expanded={menu} aria-controls={menu ? 'menu-conta-opcoes' : undefined}
            onClick={() => setMenu(v => !v)} className="flex items-center gap-1.5 rounded-xl px-2 py-2 sm:gap-3 sm:px-3 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-600">
            <span className="grid size-10 place-items-center rounded-full bg-blue-100 text-sm font-bold text-blue-700">{initials}</span>
            <span className="hidden max-w-44 truncate text-left text-sm font-semibold text-slate-900 sm:block">{nome}</span>
            <svg aria-hidden="true" viewBox="0 0 24 24" className={`size-4 text-slate-400 transition-transform ${menu ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="2"><path d="m6 9 6 6 6-6"/></svg>
          </button>
          {menu && <div id="menu-conta-opcoes" className="absolute right-0 top-full mt-2 w-56 max-w-[calc(100vw-1.5rem)] rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
            <button type="button" className={item} onClick={() => abrir('perfil')}><svg aria-hidden="true" className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>Meu perfil</button>
            <button type="button" className={item} onClick={() => abrir('senha')}><svg aria-hidden="true" className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>Alterar senha</button>
            <div className="my-1 h-px bg-slate-100"/>
            <button type="button" onClick={() => {setMenu(false); onLogout()}} className={`${item} text-red-600 hover:bg-red-50`}><svg aria-hidden="true" className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M10 17l5-5-5-5M15 12H3M21 19V5a2 2 0 0 0-2-2h-6"/></svg>Sair</button>
          </div>}
        </div>
      </div>
    </header>
    {modal && <PerfilDialog nome={nome} email={email} perfis={perfis} modo={modal} onSenha={() => setModal('senha')} onClose={() => {setModal(null); requestAnimationFrame(() => gatilho.current?.focus())}} />}
  </>
}
