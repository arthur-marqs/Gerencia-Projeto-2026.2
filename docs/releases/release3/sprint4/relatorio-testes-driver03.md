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
- Cinco rodadas por operação, quatro controles sem concorrência; após a revisão QA, dois casos adicionais com operações diferentes (seção 8). No tempo real, são exercitados registros iniciais, edições e ordens concluídas.
- Cypress 16.3.0, Chrome 158 headless, Node 24.11.1, banco `setupflow_e2e_test`: três cenários direcionados ao feedback. Os conflitos desses cenários são simulados na camada de rede para testar a interface; a prova de concorrência real vem da integração.

## 3. Proteções verificadas

| Operação | Mecanismo | Resultado esperado |
|---|---|---|
| Iniciar (US19) | UPDATE condicional | Um HTTP 200 e um 409; início original preservado |
| Finalizar (US20) | Bloqueio exclusivo (`FOR UPDATE`) antes do UPDATE condicional (após revisão QA) | Um HTTP 200 e um 409; conclusão única e histórico preservado |
| Interrupções (US21) | Bloqueio compartilhado da ordem (`FOR SHARE`) e inserções independentes | Dois HTTP 201; ambos os motivos e horários armazenados |
| Tempo real (US22) | UPDATE condicional pela versão | Um HTTP 200 e um 409; valor vencedor e incremento único de versão |

## 4. Resultados locais — execução original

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

A primeira execução confirmou a persistência correta, mas as mensagens de início e finalização não orientavam expressamente a nova consulta. Acrescentou-se a orientação “Atualize a consulta antes de tentar novamente.” às mensagens correspondentes, com atualização das expectativas nos testes de integração e nos steps Cypress. Nessa primeira etapa, nenhuma migration ou regra de concorrência precisou ser alterada; a revisão QA posterior exigiu reforço do bloqueio da finalização (seção 8). O reteste confirmou a mensagem nos 15 conflitos concorrentes e preservou os resultados funcionais.

| Cypress direcionado | Resultado |
|---|---|
| US19_04 — Ordem indisponível | Aprovado |
| US19_05 — Ordem já iniciada | Aprovado |
| US20_05 — Finalização rejeitada | Aprovado |
| Total | 3/3; 1 min 38 s; 3 capturas e 2 vídeos gerados |

## 5. Rastreabilidade dos critérios — execução original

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

## 8. Revisão QA e correções

A revisão da PR #45 solicitou cobrir a concorrência entre finalização e interrupção, complementar o HTTP 409 da US21, atualizar a programação após o conflito e registrar a situação do CI. A revisão foi feita sobre o commit `925e1c2`, cujo [CI #278](https://github.com/arthur-marqs/Gerencia-Projeto-2026.2/actions/runs/48393173291) concluiu com sucesso. Essa aprovação pertence ao commit anterior às correções desta seção.

### 8.1. Cobertura complementar e falhas encontradas

Foram adicionados dois testes determinísticos: interrupção adquire primeiro o bloqueio compartilhado e finalização adquire primeiro o bloqueio exclusivo. Dois operadores e conexões distintas executam as operações, com sincronização e uma terceira conexão que confirma a espera real por meio de `pg_blocking_pids`. O estado da ordem, o histórico e as consultas posteriores são verificados.

Na primeira execução complementar, 61 testes passaram e dois falharam (69,80 s):

- Interrupção primeiro: a interrupção foi registrada às 17:51:31.784776, depois do horário de conclusão 17:51:31.687334. O `UPDATE` podia avaliar `clock_timestamp()` antes de adquirir o bloqueio necessário.
- US21: a comparação entre o relógio do Python e o horário do PostgreSQL apresentou diferença de 8,255 ms. O teste foi ajustado para usar `SELECT clock_timestamp()` antes e depois da requisição, no mesmo relógio do banco, sem relaxar as verificações.

A finalização agora adquire `FOR UPDATE` antes do `UPDATE` condicional e da avaliação do timestamp. A US21 mantém `FOR SHARE`. A mensagem de conflito passou a incluir “Atualize a consulta antes de tentar novamente.”. A interface fecha o modal, apresenta o aviso e atualiza a consulta da programação. Não houve alteração de schema ou migration.

### 8.2. Reteste do backend

| Validação | Primeira execução QA | Reteste QA |
|---|---:|---:|
| Operações iguais | 20/20 | 20/20 |
| Operações diferentes | 1/2 | 2/2 |
| Controles sem concorrência | 4/4 | 4/4 |
| US19 | 6/6 | 6/6 |
| US20 | 7/7 | 7/7 |
| US21 | 9/10 | 10/10 |
| US22 | 14/14 | 14/14 |
| Total | 61/63 (69,80 s) | 63/63 (64,02 s) |

| Ordem de aquisição do bloqueio | Interrupção | Finalização | Estado final e histórico |
|---|---|---|---|
| Interrupção primeiro | 201 | 200 | CONCLUIDA, histórico anterior preservado e nova interrupção persistida |
| Finalização primeiro | 409 | 200 | CONCLUIDA, histórico anterior preservado, sem nova interrupção |

No reteste, os dois casos confirmaram a espera pelo bloqueio. No primeiro, o horário de registro da interrupção foi 18:12:58.955184 e o de conclusão 18:12:58.958758 (UTC−03:00), na ordem correta. No segundo, o HTTP 409 orientou a atualizar a consulta.

Dos 22 testes concorrentes, as 44 requisições principais retornaram 17 HTTP 200, 11 HTTP 201 e 16 HTTP 409 esperados. Não houve atualização confirmada perdida nem inconsistência nos cenários aprovados; os quatro controles também passaram.

### 8.3. Validação Cypress após revisão

| Cenário | Execução direcionada | Reteste isolado |
|---|---|---|
| US19_04 | Aprovado | — |
| US19_05 | Aprovado | — |
| US20_05 | Falha na espera de login (`us20Login`, 30 s) | Aprovado |
| US21_02 | Aprovado | — |
| Total | 3/4 (5 min 7 s) | 1/1 (35 s) |

Os quatro cenários distintos foram aprovados considerando as duas execuções. O reteste da US20_05 passou sem alteração de código ou timeout; a causa da falha inicial de login não foi confirmada. O Cypress valida o feedback e a atualização da interface; a prova do bloqueio concorrente vem dos testes de integração PostgreSQL.

### 8.4. Evidências complementares

Em `evidencias/driver03/`:

- `pytest-driver03-qa-falhas.xml`: JUnit da primeira execução QA (61 aprovados, 2 falhas).
- `pytest-driver03-qa-reteste.xml`: JUnit do reteste (63 aprovados).
- `respostas-qa-falhas.json`: 25 registros emitidos pela suíte Driver03 na primeira execução QA; o cenário de interrupção primeiro falhou antes de emitir seu JSON e está documentado no JUnit.
- `respostas-qa-reteste.json`: 26 registros extraídos do reteste real, incluindo os dois casos mistos.
- `cypress-qa-feedback/` e `cypress-qa-feedback-reteste/`: resumos, relatórios JUnit/Cucumber e capturas de tela dos cenários aprovados. A falha de login permanece registrada nos relatórios; sua captura, os vídeos e os HTMLs permanecem nos artefatos locais do Cypress.

Para reproduzir a validação da interface após as correções:

```sh
npm run test:e2e -- --browser chrome --tags "@US19_04 or @US19_05 or @US20_05 or @US21_02" --suite driver03-qa-feedback
```

## 9. Conclusão

Os critérios do Driver03 foram atendidos nos cenários locais executados, incluindo os dois casos de operações diferentes solicitados pelo QA. A revisão identificou uma inconsistência temporal e uma comparação instável entre relógios; ambas foram corrigidas e retestadas. Os resultados originais e as falhas foram preservados para rastreabilidade.

O CI do commit anterior (`925e1c2`) foi aprovado. A regressão completa no CI do novo commit e a reavaliação formal do QA ainda devem ser confirmadas antes do encerramento da SC-60. A suíte não pretende garantir todas as possíveis interações concorrentes.
