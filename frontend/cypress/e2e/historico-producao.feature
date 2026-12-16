# language: pt
@US24 @regressao
Funcionalidade: Histórico da Produção
  Como Planejador de Produção
  Quero consultar as ordens concluídas e seus registros de fabricação

  Cenário: Visualizar somente as ordens concluídas
    Dado que o Planejador acessou o histórico da US24
    Então o histórico da US24 deve listar somente as ordens concluídas
    E o histórico da US24 deve oferecer somente consulta

  Cenário: Consultar registros reais e motivos das interrupções
    Dado que uma ordem foi executada com interrupção e tempo real para a US24
    Quando o Planejador consultar essa ordem no histórico da US24
    Então os detalhes da US24 devem corresponder aos registros da execução
    E o histórico da US24 deve oferecer somente consulta

  Cenário: Buscar pelo código da ordem
    Dado que o Planejador acessou o histórico da US24
    Quando buscar o código de uma ordem concluída no histórico da US24
    Então o histórico da US24 deve apresentar somente a ordem buscada
    Quando limpar a busca do histórico da US24
    Então o histórico da US24 deve listar somente as ordens concluídas

  Cenário: Busca sem correspondências
    Dado que o Planejador acessou o histórico da US24
    Quando buscar um código inexistente no histórico da US24
    Então a busca da US24 deve informar que nenhuma ordem foi encontrada

  Cenário: Informações de execução não registradas
    Dado que o Planejador acessou o histórico da US24
    Quando consultar uma ordem sem tempo real no histórico da US24
    Então os detalhes da US24 devem informar os dados indisponíveis

  Cenário: Histórico sem registros
    Dado que o Planejador acessou o histórico vazio da US24
    Então o histórico da US24 deve informar que não existem registros disponíveis

  Cenário: Operador sem acesso ao histórico
    Dado que o Operador acessou o sistema para a US24
    Então o menu e a API do histórico da US24 devem impedir seu acesso

  Cenário: Falha ao carregar o histórico e nova tentativa
    Dado que a consulta do histórico da US24 falhou
    Então o histórico da US24 deve exibir o erro de carregamento
    Quando atualizar a consulta do histórico da US24
    Então o histórico da US24 deve listar somente as ordens concluídas

  Cenário: Falha nos detalhes e nova tentativa
    Dado que o Planejador acessou o histórico da US24
    Quando a consulta dos detalhes da US24 falhar
    Então o modal da US24 deve exibir o erro dos detalhes
    Quando tentar consultar novamente os detalhes da US24
    Então os detalhes da US24 devem informar os dados indisponíveis

  Esquema do Cenário: Consulta em diferentes tamanhos de tela
    Dado que o Planejador acessou o histórico da US24
    Quando consultar o histórico da US24 com largura de <largura> pixels
    Então o histórico e seus detalhes devem caber na tela da US24

    Exemplos:
      | largura |
      | 360     |
      | 768     |
      | 1440    |
