# language: pt
@US25 @regressao
Funcionalidade: Indicadores de setup e atraso
  Como Planejador de Produção
  Quero avaliar as previsões de setup e os resultados reais das ordens concluídas

  Cenário: Calcular os tempos a partir de uma sequência gerada e aprovada
    Dado que o Planejador gerou e aprovou uma sequência para a US25
    Quando o Planejador acessar os indicadores da US25
    Então a US25 deve apresentar 50 minutos manuais, 20 sugeridos, 20 aprovados, 30 de diferença e "60%" de redução
    E a US25 deve mostrar uma comparação completa sem avisos de cobertura parcial

  Cenário: Recuperar a previsão manual de uma comparação legada válida
    Dado que existe uma comparação legada válida para a US25
    Quando o Planejador acessar os indicadores da US25
    Então a US25 deve apresentar 50 minutos manuais, 20 sugeridos, 20 aprovados, 30 de diferença e "60%" de redução
    E a US25 deve mostrar uma comparação completa sem avisos de cobertura parcial

  Cenário: Contabilizar uma aprovação manual sem sugestão
    Dado que o Planejador aprovou diretamente uma sequência manual para a US25
    Quando o Planejador acessar os indicadores da US25
    Então a US25 deve mostrar 50 minutos manuais e aprovados sem comparação

  Cenário: Contabilizar a aprovação manual de uma sugestão sem previsão manual
    Dado que o Planejador gerou uma sugestão sem setup manual e depois aprovou a fila manual para a US25
    Quando o Planejador acessar os indicadores da US25
    Então a US25 deve mostrar 50 minutos manuais e aprovados e zero sugerido sem comparação

  Cenário: Separar o total manual da base comparável
    Dado que existe uma comparação legada válida para a US25
    E o Planejador aprovou outra sequência manual sem sugestão para a US25
    Quando o Planejador acessar os indicadores da US25
    Então a US25 deve mostrar o total manual de 100 minutos sem distorcer a comparação de 50 e 20 minutos

  Cenário: Avaliar prazo, atraso e ordem sem prazo sem distorcer os percentuais
    Dado que existem registros históricos completos e legados para a US25
    Quando o Planejador acessar os indicadores da US25
    Então a US25 deve apresentar 3 no total de concluídas, 1 dentro do prazo e 1 com atraso
    E a US25 deve mostrar 2 no total de avaliáveis, 1 sem prazo, "50%" no prazo e "50%" de atraso
    E a US25 deve informar a cobertura parcial das previsões

  Cenário: Filtrar registros por período e limpar o filtro
    Dado que existem registros históricos completos e legados para a US25
    Quando o Planejador acessar os indicadores da US25
    E selecionar o período de "2024-06-10" a "2024-06-10" na US25
    Então a US25 deve apresentar 50 minutos manuais, 20 sugeridos, 20 aprovados, 30 de diferença e "60%" de redução
    E a US25 deve apresentar 1 no total de concluídas, 1 dentro do prazo e 0 com atraso
    E a US25 deve mostrar 1 no total de avaliáveis, 0 sem prazo, "100%" no prazo e "0%" de atraso
    Quando selecionar o período de "2024-06-11" a "2024-06-11" na US25
    Então a US25 deve apresentar somente a previsão sugerida de zero minutos
    E a US25 deve apresentar 2 no total de concluídas, 0 dentro do prazo e 1 com atraso
    E a US25 deve mostrar 1 no total de avaliáveis, 1 sem prazo, "0%" no prazo e "100%" de atraso
    Quando limpar o filtro da US25
    Então a US25 deve apresentar 3 no total de concluídas, 1 dentro do prazo e 1 com atraso
    E a US25 deve informar a cobertura parcial das previsões

  Cenário: Atualizar os indicadores após uma conclusão real
    Dado que existem registros históricos completos e legados para a US25
    Quando o Planejador acessar os indicadores da US25
    Então a US25 deve apresentar 3 no total de concluídas, 1 dentro do prazo e 1 com atraso
    Quando o Operador concluir a ordem em execução e o Planejador atualizar a US25
    Então a US25 deve apresentar 4 no total de concluídas, 1 dentro do prazo e 2 com atraso
    E a US25 deve mostrar 3 no total de avaliáveis, 1 sem prazo, "33,33%" no prazo e "66,67%" de atraso

  Cenário: Tratar ausência de registros
    Dado que não existem registros de produção para a US25
    Quando o Planejador acessar os indicadores da US25
    Então a US25 deve informar dados insuficientes sem apresentar percentuais incorretos

  Cenário: Distinguir setup zero de previsão indisponível
    Dado que o Planejador aprovou uma sequência sem trocas de família para a US25
    Quando o Planejador acessar os indicadores da US25
    Então a US25 deve mostrar setup zero e redução indisponível

  Cenário: Impedir intervalo invertido
    Dado que existem registros históricos completos e legados para a US25
    Quando o Planejador acessar os indicadores da US25
    E informar um intervalo invertido na US25
    Então a US25 deve informar o erro sem mudar o período aplicado

  Esquema do Cenário: Restringir o acesso ao perfil de Planejador
    Dado que o usuário "<perfil>" acessou o sistema para a US25
    Então o menu e a API dos indicadores da US25 devem impedir o acesso

    Exemplos:
      | perfil          |
      | operador        |
      | admin_exclusivo |

  Cenário: Permitir acesso a usuário com múltiplos perfis incluindo Planejador
    Dado que o usuário "admin" acessou o sistema para a US25
    Quando acessar o menu de indicadores da US25
    Então a US25 deve apresentar 3 no total de concluídas, 1 dentro do prazo e 1 com atraso

  Cenário: Recuperar a consulta após indisponibilidade
    Dado que existem registros históricos completos e legados para a US25
    Quando a primeira consulta dos indicadores da US25 falhar
    Então a US25 deve exibir o erro de carregamento
    Quando tentar novamente a consulta da US25
    Então a US25 deve apresentar 3 no total de concluídas, 1 dentro do prazo e 1 com atraso
