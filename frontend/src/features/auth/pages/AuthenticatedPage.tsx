
import { useState } from 'react'
import Header from '../../../components/layout/Header'
import AjudaPage from '../../ajuda/pages/AjudaPage'
import Sidebar from '../../../components/layout/Sidebar'
import Dashboard from '../../../components/layout/Dashboard'
import type { Pagina } from '../../../components/layout/navigation'
import FamiliesPage from '../../families/pages/FamiliesPage'
import MaquinasPage from '../../maquinas/pages/MaquinasPage'
import OrdensProducaoPage from '../../ordens/pages/OrdensProducaoPage'
import HistoricoProducaoPage from '../../historico/pages/HistoricoProducaoPage'
import IndicadoresPage from '../../indicadores/pages/IndicadoresPage'
import PlanejamentosPage from '../../planejamentos/pages/PlanejamentosPage'
import ProdutosPage from '../../produtos/pages/ProdutosPage'
import TemposSetupPage from '../../tempos-setup/pages/TemposSetupPage'
import UsuariosPage from '../../usuarios/pages/UsuariosPage'
import MatrizSetupPage from '../../matriz-setup/pages/MatrizSetupPage'
import AprovacoesPlanejamentoPage from '../../planejamentos/pages/AprovacoesPlanejamentoPage'

type AuthenticatedPageProps = {
  nome: string
  email: string
  perfis: string[]
  onLogout: () => void
  onSessionChange: () => Promise<void>
}

function AuthenticatedPage({
  nome,
  email,
  perfis,
  onLogout,
  onSessionChange,
}: AuthenticatedPageProps) {
  const [paginaAtual, setPaginaAtual] = useState<Pagina>('dashboard')
  const [transicaoSetup, setTransicaoSetup] = useState<{ origem: string; destino: string } | null>(null)
  const [novoRegistro, setNovoRegistro] = useState(false)
  function navegar(pagina: Pagina, novo = false) {
    setNovoRegistro(novo)
    setTransicaoSetup(null)
    setPaginaAtual(pagina)
  }
  const ehPlanejador = perfis.includes('PLANEJADOR')
  const podeConsultarExecucao = ehPlanejador || perfis.includes('OPERADOR')

  return (
    <div className="sf-app min-h-screen bg-slate-100">
      <Sidebar
        perfis={perfis}
        paginaAtual={paginaAtual}
        onNavigate={navegar}
      />

      <div className="sf-content lg:pl-64">
        <Header nome={nome} email={email} perfis={perfis} onLogout={onLogout} onHelp={() => navegar('ajuda')} />

        {paginaAtual === 'ajuda' ? (
          <AjudaPage perfis={perfis} onNavigate={navegar} />
        ) : paginaAtual === 'usuarios' && perfis.includes('ADMINISTRADOR') ? (
          <UsuariosPage onSessionChange={onSessionChange} />
        ) : paginaAtual === 'produtos' && ehPlanejador ? (
          <ProdutosPage />
        ) : paginaAtual === 'familias' && ehPlanejador ? (
          <main className="px-4 py-5 pt-[100px] sm:px-6 lg:px-7 xl:px-8">
            <div className="mx-auto max-w-[1500px]">
              <FamiliesPage />
            </div>
          </main>
        ) : paginaAtual === 'maquinas' && ehPlanejador ? (
          <MaquinasPage />
        ) : paginaAtual === 'ordens' && ehPlanejador ? (
          <OrdensProducaoPage abrirNovoInicial={novoRegistro} />
        ) : paginaAtual === 'historico' && ehPlanejador ? (
          <HistoricoProducaoPage />
        ) : paginaAtual === 'indicadores' && ehPlanejador ? (
          <IndicadoresPage />
        ) : paginaAtual === 'tempos-setup' && ehPlanejador ? (
          <TemposSetupPage transicaoInicial={transicaoSetup} abrirMatriz={() => navegar('matriz-setup')} />
        ) : paginaAtual === 'matriz-setup' && ehPlanejador ? (
          <MatrizSetupPage abrirTempos={(transicao) => {
            setTransicaoSetup(transicao ?? null)
            setPaginaAtual('tempos-setup')
          }} />
        ) : paginaAtual === 'planejamentos' && ehPlanejador ? (
          <PlanejamentosPage abrirNovoInicial={novoRegistro} abrirExecucao={() => navegar('execucao')} />
        ) : paginaAtual === 'execucao' && podeConsultarExecucao ? (
          <AprovacoesPlanejamentoPage
            podeAprovar={ehPlanejador}
            podeIniciar={perfis.includes('OPERADOR')}
            voltarAoDashboard={() => navegar('dashboard')}
          />
        ) : (
          <Dashboard nome={nome} perfis={perfis} onNavigate={navegar} />
        )}
      </div>
    </div>
  )
}

export default AuthenticatedPage
