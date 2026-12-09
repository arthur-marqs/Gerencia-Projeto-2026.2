# Padrão visual SetupFlow

- Fonte: Inter quando disponível, com fallback para a fonte do sistema.
- Título de página: 28 px (24 px no celular); seção: 18 px; texto de interface: 14 px; legenda: 12 px; indicador: 28 px. Use `.sf-metrica` para números dos indicadores.
- Fundo slate-100, superfície branca, texto slate-950, descrição slate-600, borda slate-200. Azul para ação primária e pendente; âmbar para execução e atenção; verde esmeralda para concluído/ativo; vermelho para erro/exclusão; cinza para inativo. Perfis: violeta administrador, azul planejador, teal operador.
- Tabelas: cabeçalho de 12 px, células 14 px, preenchimento de 12 px; matriz preserva seu layout próprio. Rolagem horizontal localizada.
- Modais: `FormDialog` com título, um X, foco inicial no título e rolagem no corpo. Use `HelpTip` para detalhes. Não use `window.confirm`.
- Ações: botões com texto claro; feedback de ação via `notificar`, erros corrigíveis no formulário. Não abra toast de sucesso junto com modal de resultado.
- Responsividade: verificar 360, 768 e 1440 px; evitar rolagem horizontal da página inteira.

Não alterar significado de indicadores, permissões ou contratos de API em ajustes visuais.
