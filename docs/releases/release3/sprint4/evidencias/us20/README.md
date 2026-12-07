# Evidências da US20

**Data das execuções:** 07/12/2026.

## Resultados

| Execução | Testes aprovados | Falhas |
|---|---:|---:|
| Pytest — integração | 6 | 0 |
| Cypress — US20 | 5 | 0 |
| Cypress — regressão US19 | 5 | 0 |
| **Total** | **16** | **0** |

## Capturas de tela

As capturas estão na pasta `screenshots/`.

| Arquivo | Cenário |
|---|---|
| `01-finalizar-ordem-em-execucao.png` | Finalização de ordem em execução |
| `02-impedir-nova-finalizacao.png` | Bloqueio de nova finalização |
| `03-ocultar-acao-ordem-pendente.png` | Ação oculta para ordem pendente |
| `04-ocultar-acao-planejador.png` | Ação oculta para Planejador |
| `05-erro-finalizacao-rejeitada.png` | Mensagem de erro em conflito HTTP 409 |

## Relatórios

- `pytest-us20.txt` — resultado dos testes de integração.
- `run-summary.json` — resumo da execução Cypress da US20.
- `run-summary-us19-regressao.json` — resumo da regressão da US19.
- `cucumber-report.html` e `cucumber-report.json` — relatórios Cucumber.
- `junit/results-us20.xml` — execução final aprovada (5 testes, 0 falhas).
- `junit/results-us20-screenshot-timeout.xml` — execução intermediária com timeout no hook de captura (5 testes, 1 falha no hook).

Uma execução intermediária registrou timeout no hook `cy.screenshot()`. A execução posterior aprovou os cinco cenários. Os registros das duas tentativas foram preservados.

O vídeo da execução da US20 permanece nos artefatos locais ignorados pelo Git, em `frontend/artifacts/cypress/electron/us20/videos/`.

O vídeo da regressão US19 permanece em `frontend/artifacts/cypress/electron/us19/videos/`.

Consulte o [relatório consolidado da US20](../../relatorio-testes-us20.md).
