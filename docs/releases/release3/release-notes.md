# SetupFlow — Release 3

**Versão** [v0.3.0](https://github.com/arthur-marqs/Gerencia-Projeto-2026.2/tree/v0.3.0) · **Sprints** 4 e 5 · **Commit da versão** [c93992d](https://github.com/arthur-marqs/Gerencia-Projeto-2026.2/commit/c93992d2c482592a9cf594da0e78a98da5a45fc1)

## Visão geral

A Release 3 permite acompanhar a produção desde a aprovação da sequência até a conclusão das ordens. O operador registra o que aconteceu durante a execução. Com esses dados, o planejador pode rever as ordens pendentes, consultar o histórico e avaliar o cumprimento dos prazos.

## Funcionalidades incluídas

### Sprint 4 — Execução da produção

| História | O que o operador pode fazer |
| --- | --- |
| [US18](sprint4/relatorio-testes-us18.md) | Consultar a sequência aprovada e a situação de cada ordem. |
| [US19](sprint4/relatorio-testes-us19.md) | Iniciar uma ordem pendente e registrar o horário de início. |
| [US20](sprint4/relatorio-testes-us20.md) | Finalizar a ordem em execução e registrar o horário de conclusão. |
| [US21](sprint4/relatorio-testes-us21.md) | Registrar interrupções durante a produção. |
| [US22](sprint4/relatorio-testes-us22.md) | Informar o tempo real de fabricação da ordem. |

### Sprint 5 — Replanejamento e análise da produção

- **[US23 — Replanejamento](../../../backend/testes/integration/test_us23_replanejamento.py)**. Após uma interrupção ou mudança que justifique o replanejamento, o planejador pode gerar uma proposta para as ordens pendentes. O sistema preserva as ordens concluídas e em execução. A programação anterior continua válida até a aprovação da proposta.
- **[US24 — Histórico da produção](../../../backend/testes/integration/test_us24_historico_producao.py)**. O planejador pode buscar ordens concluídas pelo código e consultar horários, máquina, duração estimada, tempo real informado e interrupções. A tela identifica quando o operador ainda não informou o tempo real.
- **[US25 — Indicadores](sprint5/relatorio-testes-us25.md)**. O planejador pode filtrar um período, comparar o setup previsto nas sequências manual e sugerida e acompanhar ordens concluídas no prazo ou em atraso. A redução prevista considera apenas planejamentos com as duas estimativas disponíveis. A economia real de setup não foi medida por esse indicador.

## Requisitos de qualidade incluídos

| Driver | Objetivo | Evidência da versão |
| --- | --- | --- |
| Driver03 | Preservar a consistência dos dados em atualizações concorrentes. | [Relatório e reteste](sprint4/relatorio-testes-driver03.md) |
| Driver07 | Avaliar o tempo de geração da sequência com 100 ordens e até 10 produtos. | [Relatório de geração](sprint5/relatorio-testes-driver07.md) |
| Driver08 | Avaliar o tempo de consulta paginada da sequência aprovada. | [Relatório de consulta](sprint4/relatorio-driver08.md) |
| Driver09 | Avaliar consultas e atualizações com 20 usuários simultâneos. | [Relatório de carga](sprint5/relatorio-testes-driver09.md) |

## Verificação

A equipe ampliou a cobertura Cypress das US02 a US05 na [Sprint 4](sprint4/) e das US06 e US08 na [Sprint 5](sprint5/). Os resultados abaixo correspondem às execuções descritas nos relatórios da versão.

- **Driver03** — o reteste de QA registrou 63 testes aprovados após duas falhas na primeira execução.
- **Driver07** — o checklist registra uma nova execução de 30 iterações aprovada, mas a conclusão do relatório ainda aponta a revalidação como pendente. A equipe deve conciliar esses registros antes do aceite definitivo.
- **Drivers08 e 09** — os cenários de desempenho atingiram os limites no ambiente local medido. Os relatórios registram aceite parcial e indicam as verificações pendentes em homologação.
- **US25** — o reteste local no Chrome registrou 9 de 15 cenários aprovados. Os outros 6 excederam o tempo limite na preparação dos dados, deixando a regressão local inconclusiva.

Para conferir o resultado da integração contínua, consulte o [GitHub Actions](https://github.com/arthur-marqs/Gerencia-Projeto-2026.2/actions) e identifique a execução correspondente ao commit da versão.

## Pendências e evolução

Duas tarefas de automação Cypress passaram da Sprint 5 para a Sprint 6, totalizando **6 SP**.

| Issue | Cobertura pendente | SP |
| --- | --- | ---: |
| [SC-88](https://gerencia-team-arthur-leo-luiz.atlassian.net/browse/SC-88) | US07 — cadastro de ordens de produção | 3 |
| [SC-95](https://gerencia-team-arthur-leo-luiz.atlassian.net/browse/SC-95) | US09 — duração estimada das ordens | 3 |

A implantação e a demonstração em homologação ainda precisam de evidência específica para o fechamento da DoD da Release 3.

Para a Release 4, o backlog prevê o vínculo lógico entre terminais e máquinas, a fila por posto, a atualização automática da programação, o controle de execução por máquina e a rastreabilidade das ações dos operadores.

## Execução local

Para reproduzir a versão em uma pasta separada, execute o comando abaixo na raiz do repositório para obter as tags e criar a cópia da versão.

```bash
git fetch origin --tags
git worktree add --detach ../SetupFlow-v0.3.0 v0.3.0
```

Na nova pasta, siga as instruções do [README principal](../../../README.md), do [backend](../../../backend/README.md) e do [frontend](../../../frontend/README.MD). Use bancos exclusivos para os testes de integração e para os [cenários Cypress](../../../frontend/cypress/README.md#ambiente-local).
