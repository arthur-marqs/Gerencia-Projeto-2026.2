# Relatório do pipeline — Release 3

A execução [CI #329](https://github.com/arthur-marqs/Gerencia-Projeto-2026.2/actions/runs/51143332526) foi concluída com sucesso nos **5 jobs** da versão [v0.3.0](https://github.com/arthur-marqs/Gerencia-Projeto-2026.2/tree/v0.3.0) do SetupFlow.

- **Data da execução:** 22/12/2026
- **Evento:** push da tag `v0.3.0`
- **Commit testado:** [`c93992d`](https://github.com/arthur-marqs/Gerencia-Projeto-2026.2/commit/c93992d2c482592a9cf594da0e78a98da5a45fc1) — integração da PR [#51](https://github.com/arthur-marqs/Gerencia-Projeto-2026.2/pull/51)
- **Configuração:** [workflow de CI da versão avaliada](https://github.com/arthur-marqs/Gerencia-Projeto-2026.2/blob/v0.3.0/.github/workflows/ci.yml)

## Resultados

| Job e log de execução | Resultado | Verificação |
| --- | --- | --- |
| [Backend pytest](https://github.com/arthur-marqs/Gerencia-Projeto-2026.2/actions/runs/51143332526/job/157944507298) | Sucesso | 593 de 593 testes aprovados em 162,12 segundos. |
| [Frontend lint and build](https://github.com/arthur-marqs/Gerencia-Projeto-2026.2/actions/runs/51143332526/job/157944506783) | Sucesso | Lint e build de produção concluídos. |
| [Frontend Cypress BDD](https://github.com/arthur-marqs/Gerencia-Projeto-2026.2/actions/runs/51143332526/job/157944506950) | Sucesso | 17 de 17 testes de login aprovados no Chrome. |
| [Acceptance BDD - regressão (chrome)](https://github.com/arthur-marqs/Gerencia-Projeto-2026.2/actions/runs/51143332526/job/157944507081) | Sucesso | 173 de 173 testes aprovados no Chrome. |
| [Acceptance BDD - regressão (electron)](https://github.com/arthur-marqs/Gerencia-Projeto-2026.2/actions/runs/51143332526/job/157944506904) | Sucesso | 173 de 173 testes aprovados no Electron. |

A regressão de aceite executou os mesmos 173 testes em dois navegadores. As contagens por navegador representam execuções da mesma suíte e não devem ser somadas como cenários distintos.

## Relatórios e evidências

O GitHub Actions publicou três artefatos na [execução #329](https://github.com/arthur-marqs/Gerencia-Projeto-2026.2/actions/runs/51143332526). O acesso aos arquivos depende das permissões e do prazo de retenção do repositório.

- [backend-junit-report](https://github.com/arthur-marqs/Gerencia-Projeto-2026.2/actions/runs/51143332526/artifacts/17582613464) — relatório JUnit do Pytest.
- [acceptance-bdd-chrome](https://github.com/arthur-marqs/Gerencia-Projeto-2026.2/actions/runs/51143332526/artifacts/17582623520) — evidências da regressão no Chrome.
- [acceptance-bdd-electron](https://github.com/arthur-marqs/Gerencia-Projeto-2026.2/actions/runs/51143332526/artifacts/17585340104) — evidências da regressão no Electron.

## Alcance da validação

O resultado se refere ao commit da tag `v0.3.0`. As alterações posteriores do README e das notas da release têm execuções próprias na branch `main`. A implantação, a demonstração e os testes de carga em homologação exigem evidências específicas desse ambiente.
