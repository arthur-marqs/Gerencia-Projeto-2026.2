import { useState } from 'react'
import { gruposNavegacao, type Pagina } from './navigation'
import NavIcon from './NavIcon'

type SidebarProps = { perfis: string[]; paginaAtual: Pagina; onNavigate: (pagina: Pagina) => void }

function Sidebar({ perfis, paginaAtual, onNavigate }: SidebarProps) {
  const [aberto, setAberto] = useState(false)
  return (
    <>
      <button type="button" className={`${aberto ? 'hidden' : ''} fixed left-4 top-5 z-40 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 shadow-sm lg:hidden`} aria-expanded={aberto} aria-controls="menu-lateral" onClick={() => setAberto(!aberto)}>
        {aberto ? 'Fechar menu' : '☰ Menu'}
      </button>
      {aberto && <button type="button" aria-label="Fechar navegação" className="fixed inset-0 z-30 bg-slate-950/50 lg:hidden" onClick={() => setAberto(false)} />}
      <aside id="menu-lateral" className={`${aberto ? 'flex' : 'hidden'} fixed inset-y-0 left-0 z-40 w-64 max-w-[85vw] flex-col bg-slate-950 text-white lg:flex`}>
        <div className="flex h-16 shrink-0 items-center justify-between px-6">
          <img src="/images/setupflow-wordmark-branco.png" alt="SetupFlow" className="w-32 object-contain" />
          <button type="button" aria-label="Fechar menu" className="rounded p-2 text-xl text-slate-300 lg:hidden" onClick={() => setAberto(false)}>×</button>
        </div>
        <nav aria-label="Navegação principal" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-2 [scrollbar-width:thin] [scrollbar-color:#334155_transparent]" tabIndex={0}>
          {gruposNavegacao(perfis).map(grupo => (
            <div key={grupo.titulo} className="mb-3 last:mb-0">
              <p className="mb-1 px-3 text-[11px] font-semibold uppercase tracking-widest text-slate-400">{grupo.titulo}</p>
              <div className="space-y-0.5">
                {grupo.itens.map(item => (
                  <button key={item.pagina} type="button" data-cy={item.seletor} aria-current={paginaAtual === item.pagina ? 'page' : undefined} onClick={() => { onNavigate(item.pagina); setAberto(false) }} className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm leading-5 font-medium transition-colors ${paginaAtual === item.pagina ? 'bg-blue-600 text-white' : 'text-slate-300 hover:bg-slate-800 hover:text-white'}`}>
                    <NavIcon nome={item.icone} />{item.titulo}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </nav>
      </aside>
    </>
  )
}
export default Sidebar
