# Relatório de testes da US21 — Registrar interrupção na produção

**Data da execução** — 08/12/2026.

**Versão testada** — alterações locais da branch `feature/US21---Registrar-interrupção-na-produção`, sobre o commit `e31895a`. O resumo Cypress registra o hash dos arquivos usados na execução.

## Resultados

| Execução local | Aprovados | Falhas |
|---|---:|---:|
| Cypress — US21 | 5 | 0 |
| Pytest — integração das US19, US20 e US21 | 23 | 0 |

O Cypress 16.3.0 executou os cinco cenários em Electron 150 com a aplicação, a API e um banco PostgreSQL 18.6 dedicado à execução. O primeiro ensaio apontou uma falha na preparação do teste ao consultar a ordem antes do carregamento. A preparação foi corrigida e a execução final passou com zero cenários pendentes ou ignorados.

## Cobertura dos critérios de aceite

| Cenário Cypress | Critério | Comportamento verificado |
|---|---|---|
| `US21_01` | Cenário 1 | O operador registra o motivo. A API associa o registro à ordem e a tela exibe a data e a hora persistidas. A ordem continua em execução. |
| `US21_02` | Cenário 2 | A ordem é concluída com o formulário aberto. A tentativa retorna HTTP 409, exibe a mensagem prevista e mantém o histórico vazio. |
| `US21_03` | Cenário 3 | A tela informa que o motivo é obrigatório. Nenhum POST é enviado e o histórico permanece vazio. |
| `US21_04` | Cenário 4 | Os dois registros ficam disponíveis ao reabrir o histórico após concluir a ordem e recarregar a página. |
| `US21_05` | US02 | O planejador recebe HTTP 403 da API e a tela oculta a ação de registro. |

## Reexecução

Com o ambiente de testes E2E configurado, execute na pasta `frontend`.

```bash
npm run test:e2e -- --browser electron --tags "@US21" --suite us21
```

A tag `@regressao` inclui a funcionalidade na seleção da regressão do CI. Os resultados deste relatório correspondem à execução local.

As cinco capturas e os relatórios gerados estão reunidos no [índice de evidências da US21](evidencias/us21/README.md).
