# Relatório de testes — US02: Controle de acesso por perfil

| Informação | Detalhe |
|---|---|
| Projeto | SetupFlow |
| Release / Sprint | Release 3 / Sprint 4 |
| Responsável | Luiz Inácio Moura da Costa |
| Data | 01/12/2026 |
| História de usuário | US02 (SC-19) |
| Task | SC-85 |
| Branch | `feature/SC-85-us02-cypress-controle-acesso` |
| Commit base | `0c662c1` |
| Situação da entrega | Validação local realizada; PR e CI pendentes |

## 1. Objetivo e escopo

Validar o controle de acesso do SetupFlow conforme os perfis de planejador, operador e administrador, incluindo usuários com mais de um perfil. Os testes verificam os menus disponíveis, o acesso às funcionalidades, o bloqueio de operações não autorizadas pela API e o retorno à tela de login quando não existe sessão válida.

## 2. Implementação

- Criação da feature `frontend/cypress/e2e/controle-acesso.feature`, com seis cenários, sendo um parametrizado com cinco exemplos (dez casos de teste ao todo).
- Implementação dos steps em `frontend/cypress/support/step_definitions/controle-acesso.js`.
- Ajuste do seed `backend/scripts/seed_e2e.py` para disponibilizar um administrador exclusivo na massa de controle de acesso e permitir a inspeção dos dados relacionados às operações testadas.
- Ajuste de `frontend/cypress.config.cjs` para registrar a tarefa de inspeção da massa de dados.
- Sincronização do login com as respostas da API nos novos steps.
- Inclusão da feature na regressão existente pela tag `@regressao`.

As alterações foram restritas aos testes, à configuração do Cypress e ao script de massa de testes. O código funcional da aplicação não foi modificado.

## 3. Validação funcional

| Caso | Cenário | Resultado esperado | Resultado |
|---|---|---|---|
| SC85-01 | Planejador | Acessar as páginas de planejamento e execução sem visualizar o menu Usuários | Aprovado |
| SC85-02 | Operador | Consultar a execução sem acessar os menus exclusivos dos demais perfis nem aprovar planejamento | Aprovado |
| SC85-03 | Administrador exclusivo | Acessar o gerenciamento de usuários sem acessar os menus de planejamento e execução | Aprovado |
| SC85-04 | Administrador e planejador | Acumular as permissões dos dois perfis | Aprovado |
| SC85-05.1 | Operador consulta produtos | HTTP 403 | Aprovado |
| SC85-05.2 | Operador cadastra produto | HTTP 403 | Aprovado |
| SC85-05.3 | Operador aprova planejamento | HTTP 403 | Aprovado |
| SC85-05.4 | Planejador consulta usuários | HTTP 403 | Aprovado |
| SC85-05.5 | Administrador exclusivo consulta produtos | HTTP 403 | Aprovado |
| SC85-06 | Remoção do cookie de sessão e recarga | Retorno ao login, ausência de navegação autenticada e HTTP 401 na consulta de produtos | Aprovado |

Os identificadores acima representam os cenários e exemplos da feature. Nos cinco exemplos do cenário SC85-05, também foram verificadas a preservação dos dados inspecionados e a continuidade da sessão do usuário após o bloqueio.

### Evidências

- [Screenshots da US02](evidencias/us02/testes-especificos/screenshots/)
- [Resumo Cypress US02](evidencias/us02/testes-especificos/run-summary.json)
- [JUnit Cypress US02](evidencias/us02/testes-especificos/junit/results-5ee2554923914a5d9ed4d1f6552389b8.xml)

## 4. Testes automatizados

### 4.1. Ambiente

| Item | Versão / configuração |
|---|---|
| Sistema operacional | Windows |
| Python | 3.12.10 |
| Node.js | 24.11.1 |
| Cypress | 16.3.0 |
| Navegador | Chrome 158 (headless) |
| Banco de dados | PostgreSQL (`setupflow_e2e_test`) |
| Migration | `8d17b4f2c306` (head) |

Os testes foram executados em ambiente local, com banco exclusivo para testes E2E. Os resumos do Cypress registram o commit base e a condição da árvore de trabalho no momento de cada execução, antes do commit da SC-85.

### 4.2. Resultados

| Validação | Executados | Aprovados | Reprovados | Duração |
|---|---:|---:|---:|---|
| Cypress US02 | 10 | 10 | 0 | 3min 46s |
| Regressão Cypress Chrome | 77 | 76 | 1 | 29min 47s |
| Reteste isolado US16 | 1 | 1 | 0 | 19s |

Os dez casos específicos também fazem parte da regressão e não devem ser somados ao total de casos distintos. A regressão inicial teve uma falha (76/77, aproximadamente 98,7% de aprovação). Após o reteste, todos os 77 casos distintos tiveram ao menos uma execução aprovada, sem que isso represente uma regressão integral de 77/77 em uma única execução.

### 4.3. Regressão por feature

| Feature | Executados | Aprovados | Reprovados |
|---|---:|---:|---:|
| Aprovação | 3 | 3 | 0 |
| Comparação | 4 | 3 | 1 |
| Compatibilidade | 5 | 5 | 0 |
| Controle de acesso | 10 | 10 | 0 |
| Matriz de setup | 4 | 4 | 0 |
| Prazos e prioridades | 6 | 6 | 0 |
| Sugestão | 13 | 13 | 0 |
| Usuários | 32 | 32 | 0 |
| **Total** | **77** | **76** | **1** |

- [Resumo da regressão](evidencias/us02/regressao/run-summary.json)
- [Relatórios JUnit da regressão](evidencias/us02/regressao/junit/)

### 4.4. Verificações adicionais

| Verificação | Resultado |
|---|---|
| Build do frontend durante a preparação | Aprovado |
| ESLint (`npm run lint`) | Aprovado |
| `git diff --check` dos arquivos rastreados | Sem erros de whitespace; avisos LF/CRLF |
| Cypress Electron / CI | Pendente |

## 5. Ocorrências durante a validação

Durante a preparação, o CT33 falhou inicialmente ao aguardar o painel após o login. A API respondeu com HTTP 200 em uma verificação direta e o CT33 passou em nova execução sem alteração no código. A causa inicial não foi confirmada. Na regressão, os 32 cenários de gerenciamento de usuários passaram.

Na regressão, houve uma falha no cenário preexistente da US16, "Comparar o planejamento quando o catálogo de máquinas responde 503" (`@US16_Catalogo`). O Cypress atingiu o limite de 4.000 ms ao aguardar a habilitação de um botão na função `navegarAoPlanejamento`.

O cenário passou no reteste isolado, sem alterações no código. O comportamento é compatível com uma falha intermitente de sincronização ou lentidão, mas a causa não foi comprovada e não foi realizada uma correção definitiva. Não foi estabelecida relação causal entre a falha e as alterações da SC-85. A ocorrência deve ser acompanhada no CI e comunicada ao responsável pela US16.

- [Resumo do reteste](evidencias/us02/reteste-us16/run-summary.json)
- [JUnit do reteste](evidencias/us02/reteste-us16/junit/results-693161e2534490ef40137eaa2f3509d0.xml)

Os resultados da regressão original foram preservados. Os vídeos e relatórios HTML permanecem nos artefatos locais e não integram a documentação versionada.

## 6. Conclusão

Os dez casos da SC-85 passaram na execução específica e novamente na regressão. Os cenários verificaram as permissões por perfil, as permissões acumuladas, as respostas HTTP 403 e 401 e a preservação da sessão e dos dados inspecionados nas operações rejeitadas.

A validação local da task foi satisfatória dentro do escopo testado. A ocorrência na US16 permanece registrada para acompanhamento. A entrega ainda depende da abertura do Pull Request, revisão e resultado do CI.
