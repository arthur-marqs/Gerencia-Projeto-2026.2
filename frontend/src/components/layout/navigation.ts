export type Pagina = 'dashboard' | 'produtos' | 'familias' | 'maquinas' | 'ordens' | 'tempos-setup' | 'matriz-setup' | 'planejamentos' | 'execucao' | 'historico' | 'indicadores' | 'usuarios' | 'ajuda'

type Item = { pagina: Pagina; titulo: string; descricao: string; icone: string; seletor?: string }
type Grupo = { titulo: string; itens: Item[] }

export function gruposNavegacao(perfis: string[]): Grupo[] {
  const planejador = perfis.includes('PLANEJADOR')
  const operador = perfis.includes('OPERADOR')
  const admin = perfis.includes('ADMINISTRADOR')
  const grupos: Grupo[] = [{ titulo: 'Início', itens: [
    { pagina: 'dashboard', titulo: 'Dashboard', descricao: 'Visão geral e orientações.', icone: 'home' },
  ] }]
  if (planejador || operador) grupos.push({ titulo: 'Produção', itens: [
    ...(planejador ? [
      { pagina: 'ordens', titulo: 'Ordens de produção', descricao: 'Cadastre pedidos, prazos, prioridades e durações.', icone: 'orders' },
      { pagina: 'planejamentos', titulo: 'Planejamento da produção', descricao: 'Organize as ordens, gere sugestões e compare sequências.', icone: 'planning', seletor: 'menu-planejamentos' },
    ] as Item[] : []),
    { pagina: 'execucao', titulo: 'Execução da produção', descricao: planejador && !operador ? 'Acompanhe as programações aprovadas.' : 'Consulte a programação aprovada e execute as ordens conforme suas permissões.', icone: 'play', seletor: 'menu-execucao' },
    ...(planejador ? [
      { pagina: 'historico', titulo: 'Histórico da Produção', descricao: 'Consulte as ordens concluídas e os registros de fabricação.', icone: 'clock', seletor: 'menu-historico' },
      { pagina: 'indicadores', titulo: 'Indicadores', descricao: 'Analise os tempos de setup previstos e o cumprimento dos prazos.', icone: 'chart', seletor: 'menu-indicadores' },
    ] as Item[] : []),
  ] })
  if (planejador) grupos.push({ titulo: 'Cadastros', itens: [
    { pagina: 'maquinas', titulo: 'Máquinas', descricao: 'Gerencie os recursos de fabricação.', icone: 'machine', seletor: 'menu-maquinas' },
    { pagina: 'familias', titulo: 'Famílias de produtos', descricao: 'Agrupe produtos semelhantes.', icone: 'layers' },
    { pagina: 'produtos', titulo: 'Produtos', descricao: 'Gerencie produtos, famílias e máquinas compatíveis.', icone: 'box', seletor: 'menu-produtos' },
  ] }, { titulo: 'Configurações', itens: [
    { pagina: 'tempos-setup', titulo: 'Tempos de setup', descricao: 'Configure tempos de preparação entre famílias.', icone: 'clock' },
    { pagina: 'matriz-setup', titulo: 'Matriz de setup', descricao: 'Consulte as transições configuradas.', icone: 'grid', seletor: 'menu-matriz-setup' },
  ] })
  if (admin) grupos.push({ titulo: 'Administração', itens: [
    { pagina: 'usuarios', titulo: 'Usuários', descricao: 'Gerencie contas, perfis e acessos.', icone: 'users', seletor: 'menu-usuarios' },
  ] })
  return grupos
}
