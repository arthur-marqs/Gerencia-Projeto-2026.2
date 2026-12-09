# Evidências da US21

**Data da execução** — 08/12/2026.

## Resultados

| Execução local | Testes aprovados | Falhas |
|---|---:|---:|
| Cypress — US21 | 5 | 0 |
| Pytest — integração das US19, US20 e US21 | 23 | 0 |

## Capturas de tela

| Cenário | Evidência |
|---|---|
| Registro com data e hora e ordem em execução | [01 — Registrar interrupção](screenshots/01-registrar-interrupcao.png) |
| Mensagem de erro ao enviar após a conclusão da ordem | [02 — Bloquear registro em ordem concluída](screenshots/02-bloquear-ordem-concluida.png) |
| Mensagem de motivo obrigatório | [03 — Exigir motivo](screenshots/03-exigir-motivo.png) |
| Dois registros recuperados após recarregar a ordem concluída | [04 — Preservar o histórico](screenshots/04-preservar-historico.png) |
| Ordem exibida ao planejador sem ação de registro | [05 — Restringir o registro ao operador](screenshots/05-restringir-ao-operador.png) |

## Relatórios

- Resumo Cypress com navegador, versão testada e resultado por cenário. [JSON](run-summary.json)
- Relatório Cucumber com os passos de cada cenário. [HTML](cucumber-report.html) e [JSON](cucumber-report.json)
- Resultado Cypress em formato JUnit. [XML](junit/results-us21.xml)
- Resumo da execução dos testes de integração. [Pytest](pytest-us21.txt)

O vídeo da execução permanece nos artefatos locais do Cypress em `frontend/artifacts/cypress/electron/us21/videos/`.

Consulte o [relatório consolidado da US21](../../relatorio-testes-us21.md).
