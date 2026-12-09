# Driver03 — Consistência em atualizações concorrentes (SC-60)

**Release 3 · Sprint 4**
**Data das execuções locais:** 09/12/2026
**Atributo de qualidade:** Confiabilidade
**Issue:** [SC-60](https://gerencia-team-arthur-leo-luiz.atlassian.net/browse/SC-60)
**Base:** `d23766b` (merge da PR #44)
**Branch:** `feature/SC-60-driver03-concorrencia`

## 1. Objetivo

Verificar se atualizações concorrentes de uma mesma ordem preservam os dados de produção, rejeitam conflitos incompatíveis e mantêm as operações válidas funcionando. O driver envolve US19, US20, US21 e US22. A meta é aprovação de pelo menos 20 testes concorrentes, sem perda silenciosa de atualizações confirmadas, estados inconsistentes ou conflitos sem mensagem adequada.

## 2. Ambiente e estratégia

- Windows, Python 3.12.10, Pytest 8.4.2; API FastAPI exercitada via `TestClient`, com PostgreSQL real isolado (`setupflow_test`).
- Dois operadores fictícios distintos e tokens independentes. `ThreadPoolExecutor` e `Barrier` sincronizam as requisições imediatamente antes do SQL crítico; a suíte verifica duas conexões independentes. Não há mock da persistência.
- Cada teste prepara uma ordem aprovada, executa as operações e compara respostas, estado e histórico no banco antes e depois. Também verifica as consultas da API após a gravação.
- Cinco rodadas por operação, quatro controles sem concorrência. No tempo real, são exercitados registros iniciais, edições e ordens concluídas.
- Cypress 16.3.0, Chrome 158 headless, Node 24.11.1, banco `setupflow_e2e_test`: três cenários direcionados ao feedback. Os conflitos desses cenários são simulados na camada de rede para testar a interface; a prova de concorrência real vem da integração.

## 3. Proteções verificadas

| Operação | Mecanismo | Resultado esperado |
|---|---|---|
| Iniciar (US19) | UPDATE condicional | Um HTTP 200 e um 409; início original preservado |
| Finalizar (US20) | UPDATE condicional | Um HTTP 200 e um 409; conclusão única e histórico preservado |
| Interrupções (US21) | Bloqueio compartilhado da ordem (`FOR SHARE`) e inserções independentes | Dois HTTP 201; ambos os motivos e horários armazenados |
| Tempo real (US22) | UPDATE condicional pela versão | Um HTTP 200 e um 409; valor vencedor e incremento único de versão |

## 4. Resultados locais

| Suíte | Inicial | Reteste |
|---|---:|---:|
| Driver03 — concorrente | 20/20 | 20/20 |
| Driver03 — controle | 4/4 | 4/4 |
| US19 | — | 6/6 |
| US20 | — | 7/7 |
| US21 | — | 10/10 |
| US22 | — | 14/14 |
| Total Pytest | 24/24 (29,65 s) | 61/61 (61,08 s) |

Em cada execução do Driver03, as 40 requisições concorrentes principais resultaram em 15 respostas HTTP 200, 10 respostas HTTP 201 e 15 respostas HTTP 409 esperadas. Os controles foram aprovados. Nenhuma atualização confirmada foi perdida nos cenários testados, e não foram encontrados estados inconsistentes.

A primeira execução confirmou a persistência correta, mas as mensagens de início e finalização não orientavam expressamente a nova consulta. Acrescentou-se a orientação “Atualize a consulta antes de tentar novamente.” às mensagens correspondentes, com atualização das expectativas nos testes de integração e nos steps Cypress. Nenhuma migration ou regra de concorrência precisou ser alterada. O reteste confirmou a mensagem nos 15 conflitos concorrentes e preservou os resultados funcionais.

| Cypress direcionado | Resultado |
|---|---|
| US19_04 — Ordem indisponível | Aprovado |
| US19_05 — Ordem já iniciada | Aprovado |
| US20_05 — Finalização rejeitada | Aprovado |
| Total | 3/3; 1 min 38 s; 3 capturas e 2 vídeos gerados |

## 5. Rastreabilidade dos critérios

| Critério SC-60 | Evidência | Resultado local |
|---|---|---|
| Cenário 1 — Atualizações concorrentes sem perda | 20 casos, snapshots e respostas | Atendido |
| Cenário 2 — Início simultâneo | 5 casos, sucesso único e conflito | Atendido |
| Cenário 3 — Interrupções distintas | 5 casos, ambos os registros preservados | Atendido |
| Cenário 4 — Operação sem concorrência | 4 controles | Atendido |
| Medida complementar — finalização e tempo real | 5 casos de cada operação | Atendido |
| Mensagem adequada e nova consulta | 15 conflitos no reteste; Cypress 3/3 | Atendido nos cenários executados |

## 6. Evidências

Arquivos em `evidencias/driver03/`:

- `pytest-driver03.xml`: JUnit da primeira execução (24 casos).
- `pytest-driver03-reteste.xml`: JUnit do reteste de integração (61 casos).
- `respostas-inicial.json` e `respostas-reteste.json`: registros JSON extraídos dos logs reais do terminal, com operação, rodada, respostas HTTP e snapshots antes/depois. São dados fictícios do teste, sem credenciais.
- `cypress-feedback/run-summary.json`, `cucumber-report.json`, `junit/` e `screenshots/`: evidências originais do Cypress copiadas do diretório de artefatos. Vídeos e relatório HTML permanecem nos artefatos locais em `frontend/artifacts/cypress/chrome/driver03-feedback/`.

## 7. Reprodução

Na raiz do backend, com o ambiente virtual ativo, definir `TEST_DATABASE_URL` apontando exclusivamente para um PostgreSQL de teste terminado em `_test`. A fixture de integração aplica as migrations e limpa os dados do banco de teste; nunca usar banco de desenvolvimento ou produção.

```sh
python -m pytest -v -s testes/integration/drivers/test_driver03_concorrencia_execucao.py testes/integration/test_us19_iniciar_ordem.py testes/integration/test_us20_finalizar_ordem.py testes/integration/test_us21_registrar_interrupcao.py testes/integration/test_us22_tempo_real.py
```

Para reproduzir o Cypress, iniciar backend e frontend com banco E2E isolado, configurar `E2E_DATABASE_URL`, `E2E_PYTHON` e `E2E_API_URL`, e executar na pasta `frontend`:

```sh
npm run test:e2e -- --browser chrome --tags "@US19_04 or @US19_05 or @US20_05" --suite driver03-feedback
```

## 8. Conclusão

Os critérios de aceite foram atendidos nos testes locais executados. Não se trata de uma garantia para todas as interações possíveis nem de uma medição de desempenho. A validação da regressão completa pelo GitHub Actions e a revisão formal do QA permanecem pendentes; o encerramento no Jira deve ocorrer após essas etapas.
