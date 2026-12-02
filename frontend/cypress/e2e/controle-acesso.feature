# language: pt
@US02 @SC85 @R3 @S4 @regressao
Funcionalidade: Controlar o acesso conforme o perfil do usuário
  Como usuário autenticado do SetupFlow
  Quero acessar apenas as funcionalidades permitidas ao meu perfil
  Para utilizar o sistema de acordo com minhas responsabilidades

  @SC85-01 @smoke
  Cenário: Acessar o sistema como planejador de produção
    Dado que um usuário possui exclusivamente o perfil de planejador
    Quando realizar o login no SetupFlow
    Então deve visualizar os menus permitidos ao planejador
    E deve conseguir acessar as páginas de planejamento
    E não deve visualizar o menu Usuários

  @SC85-02 @smoke
  Cenário: Acessar o sistema como operador
    Dado que um usuário possui exclusivamente o perfil de operador
    Quando realizar o login no SetupFlow
    Então deve visualizar os menus permitidos ao operador
    E deve conseguir consultar a execução da produção
    E não deve visualizar a opção de aprovar planejamento
    E não deve visualizar os menus exclusivos dos demais perfis

  @SC85-03
  Cenário: Acessar o sistema como administrador
    Dado que um usuário possui exclusivamente o perfil de administrador
    Quando realizar o login no SetupFlow
    Então deve visualizar os menus permitidos ao administrador
    E deve conseguir acessar o gerenciamento de usuários
    E não deve visualizar os menus de planejamento e execução

  @SC85-04
  Cenário: Acumular permissões de múltiplos perfis
    Dado que um usuário possui os perfis de administrador e planejador
    Quando realizar o login no SetupFlow
    Então deve visualizar os menus permitidos aos dois perfis
    E deve conseguir acessar produtos e o gerenciamento de usuários

  @SC85-05 @excecao
  Esquema do Cenário: Bloquear operações não autorizadas pela API
    Dado que um usuário está autenticado exclusivamente como "<perfil>"
    Quando solicitar a operação protegida "<operacao>" diretamente pela API
    Então a operação deve ser rejeitada com status 403
    E os dados relacionados à operação devem permanecer inalterados
    E a sessão do usuário deve continuar válida

    Exemplos:
      | perfil        | operacao              |
      | operador      | consultar produtos    |
      | operador      | cadastrar produto     |
      | operador      | aprovar planejamento  |
      | planejador    | consultar usuários    |
      | administrador | consultar produtos    |

  @SC85-06 @excecao
  Cenário: Retornar ao login quando não existir sessão válida
    Dado que um usuário está autenticado exclusivamente como "planejador"
    Quando sua sessão for removida do navegador
    E a aplicação for recarregada
    Então deve retornar para a tela de login
    E não deve visualizar a navegação autenticada
    E a consulta de produtos pela API deve retornar 401
