# Relatório de testes — US06: Associação de produto a família

| Informação | Detalhe |
|---|---|
| Projeto | SetupFlow |
| Release / Sprint | Release 3 / Sprint 5 |
| Responsável | Luiz Inácio Moura da Costa |
| Data | 16/12/2026 |
| História de usuário | [US06 (SC-23)](https://gerencia-team-arthur-leo-luiz.atlassian.net/browse/SC-23) |
| Task | [SC-87](https://gerencia-team-arthur-leo-luiz.atlassian.net/browse/SC-87) |
| Branch | `feature/SC-87-us06-cypress-associacao-produto-familia` |
| Commit base final | `cfeacd0cc207f4f0c6debab1afff47403a16517c` |
| Situação | Correção P2 validada localmente (4/4 US06 e 13/13 regressão); novo CI e revisão pendentes |

## 1. Objetivo e escopo

Complementar a cobertura ponta a ponta da US06, validando a associação de um produto existente a uma família cadastrada e a rejeição da confirmação sem família selecionada. O fluxo original associava a família imediatamente ao selecionar a opção. Para atender ao critério de confirmação explícita, ajustou-se a interface de produtos, preservando a possibilidade de manter o produto sem família e remover uma associação existente.

As US04 (SC-21) e US05 (SC-22) são pré-requisitos para a associação e fazem parte da regressão direcionada. A remoção foi incluída como cenário de regressão porque seu fluxo na interface também foi alterado.

## 2. Implementação

- `frontend/src/features/produtos/pages/ProdutosPage.tsx`: gerencia a seleção pendente separadamente da associação persistida, apresenta a indicação de alteração não salva, exige confirmação explícita, rejeita a confirmação sem família e oferece a remoção explícita de uma associação.
- `frontend/cypress/e2e/associacao-familia.feature`: quatro cenários Gherkin, com tags `@US06`, `@SC87` e `@regressao`.
- `frontend/cypress/support/step_definitions/associacao-familia.js`: preparação independente por cenário, login real do Planejador, interação pela interface, observação de requisições PATCH sem simular a resposta, consultas à API e screenshots.
- Reutilização de `cy.task('e2e:reset', 'matriz-vazia')`: prepara o produto existente `PROD-E2E` sem família e as famílias cadastradas, incluindo `FAM-A`. Não foram necessárias novas fixtures, migrations ou alterações no backend.
- A remoção de associação continua utilizando o contrato existente do endpoint PATCH, enviando `family_id: null` apenas pela ação explícita de remoção. O cadastro e a edição geral dos produtos continuam permitindo família opcional.

## 3. Critérios de aceite e cobertura

| Caso | Cenário | Validação | Resultado local na base final |
|---|---|---|---|
| SC87-01 | Associar produto existente a uma família cadastrada | Seleção não grava antes da confirmação; PATCH com ID correto e HTTP 200; mensagem de sucesso; família persistida na interface e API após recarga | Aprovado |
| SC87-02 | Rejeitar confirmação sem família selecionada | Mensagem “Selecione uma família para associar ao produto.”; nenhuma requisição PATCH; produto e associação inalterados | Aprovado |
| SC87-03 | Remover uma associação de família existente | PATCH com `family_id: null` e HTTP 200; mensagem de remoção; produto preservado e sem família após recarga | Aprovado |
| SC87-04 | Preservar seleção pendente ao salvar compatibilidade de outro produto | Compatibilidade persistida; seleção pendente preservada sem gravação antecipada; associação confirmada e persistida após recarga | Aprovado |

Os dois primeiros casos atendem aos critérios de aceite da SC-87. O terceiro protege o comportamento de remoção já existente. O quarto cobre o apontamento P2 da revisão.

## 4. Ambiente de validação

- Windows 10 (build 19045); Node.js 24.11.1; npm 11.6.2; Cypress 16.3.0.
- Chrome 159.0.8154.59 em modo headless e Python do ambiente virtual do backend.
- PostgreSQL local, banco exclusivo `setupflow_e2e_test`, migration `34f8a2c6e901` correspondente à head local.
- API FastAPI na porta 8000 e Vite Preview na porta 5173. Conexões da API e do runner verificadas como idênticas e direcionadas ao banco isolado, sem registrar credenciais.
- ESLint e build aprovados antes e após a atualização da base. Build final concluído em 6,74 s.

A base inicial `d23766b` foi atualizada por fast-forward para `cfeacd0` após a chegada de dez commits à `main`. As três alterações da SC-87 foram preservadas por stash e reaplicadas sem conflito; lint e build foram reexecutados antes de reiniciar os servidores.

O runner registrou a execução integrada e o reteste isolado sobre a mesma base final, com árvore de trabalho modificada (`dirty: true`). O hash das fontes em ambos os resumos foi:

`93b720df5c88380435e742bf6032f0e43435955275f47404553ef5fa9aef1641`

Esse hash representa o conteúdo efetivamente testado naquele momento, antes da adição da documentação e do commit da SC-87.

## 5. Execuções locais

Com os servidores ativos, banco isolado e variáveis E2E configurados, os comandos executados a partir de `frontend` foram:

```cmd
npm run test:e2e -- --browser chrome --tags @SC87 --suite sc87-us06
npm run test:e2e -- --browser chrome --tags "@US04 or @US05" --suite sc87-regressao-cadastros
npm run test:e2e -- --browser chrome --tags "@SC87 or @US04 or @US05" --suite sc87-validacao-final
npm run test:e2e -- --browser chrome --tags @SC93-04 --suite sc87-reteste-us04-duplicado
```

| Execução | Base | Testes | Aprovados | Falhas | Duração |
|---|---|---:|---:|---:|---:|
| US06 específica | Inicial | 3 | 3 | 0 | 01:45 |
| Regressão direcionada US04/US05 | Inicial | 9 | 9 | 0 | 02:47 |
| Validação integrada US06/US04/US05 | Final | 12 | 11 | 1 | 05:42 |
| Reteste isolado SC93-04 | Final | 1 | 1 | 0 | 00:20 |

Nenhum cenário ficou pendente ou foi ignorado nas quatro execuções. Os três cenários da US06 passaram na execução específica e na integrada. A primeira tentativa antes da execução específica não iniciou os testes por indisponibilidade do frontend na porta 5173; o servidor foi iniciado e a suíte foi executada novamente. O resumo original dessa tentativa foi sobrescrito pelo uso do mesmo identificador de suíte, portanto não integra as evidências selecionadas.

### Regressão direcionada na base final

| Feature | Validação integrada | Reteste complementar |
|---|---:|---:|
| associacao-familia (US06/SC-87) | 3/3 | — |
| familias (US05) | 3/3 | — |
| produtos (US04) | 5/6 | 1/1 (SC93-04) |
| **Total** | **11/12** | **1/1** |

O cenário SC93-04 (“Impedir cadastro de produto com código duplicado”) falhou antes da validação funcional, no hook de preparação do banco: `cy.task('e2e:reset')` excedeu 60 segundos. O script de seed foi executado isoladamente e concluiu em 2,33 segundos. O cenário então passou em nova execução, sem alteração no código ou no timeout. Os hashes das fontes da validação integrada e do reteste são iguais.

Os doze casos distintos foram aprovados ao considerar as duas execuções complementares; não se trata de uma regressão integrada única com 12/12 aprovados. O timeout sugere instabilidade pontual na preparação local, mas sua causa específica não foi comprovada. A regressão global em Chrome e Electron permanece sujeita à execução no CI. Não foram executadas novas suítes Pytest nesta task, pois o contrato da API não foi alterado.

## 6. Evidências

| Execução | Resumo | JUnit | Screenshots selecionados |
|---|---|---|---|
| US06 específica | [JSON](evidencias/us06/sc87-us06/run-summary.json) | [1 XML](evidencias/us06/sc87-us06/junit/) | — |
| Regressão US04/US05 | [JSON](evidencias/us06/sc87-regressao-cadastros/run-summary.json) | [2 XML](evidencias/us06/sc87-regressao-cadastros/junit/) | — |
| Validação integrada | [JSON](evidencias/us06/sc87-validacao-final/run-summary.json) | [3 XML](evidencias/us06/sc87-validacao-final/junit/) | [5 imagens](evidencias/us06/sc87-validacao-final/screenshots/) |
| Reteste SC93-04 | [JSON](evidencias/us06/sc87-reteste-us04-duplicado/run-summary.json) | [1 XML](evidencias/us06/sc87-reteste-us04-duplicado/junit/) | [1 imagem](evidencias/us06/sc87-reteste-us04-duplicado/screenshots/) |

A seleção para o repositório contém quatro resumos JSON, sete relatórios JUnit XML e seis screenshots, incluindo a mensagem de rejeição da US06, a captura da falha por timeout e a captura do reteste aprovado. Vídeos e demais artefatos gerados pelo runner permanecem localmente em `frontend/artifacts/cypress/`, sem versionamento.

Os arquivos devem passar por revisão de conteúdo antes do commit para confirmar a ausência de dados sensíveis e a integridade dos links.

### Complemento após revisão — apontamento P2 (16/12/2026)

Base da correção: `90be893`. A recarga automática da página descartava seleções pendentes de outros produtos. O ajuste preserva rascunhos válidos por produto e mantém a confirmação explícita. Foi acrescentado o cenário SC87-04 com dois produtos e uma máquina, sem alteração no backend.

O build do frontend passou em 5,84 s. A primeira execução do novo cenário falhou por acesso prematuro ao identificador do segundo produto (3/4); a segunda repetiu o erro porque o patch de ajuste ainda não havia sido aplicado. Após aplicar o ajuste de sincronização Cypress, os quatro cenários passaram.

| Suíte | Testes | Aprovados | Falhas | Duração |
|---|---:|---:|---:|---:|
| sc87-us06 | 4 | 3 | 1 | 01:25 |
| sc87-us06-reteste | 4 | 3 | 1 | 01:10 |
| sc87-us06-reteste-02 | 4 | 4 | 0 | 01:21 |
| sc87-regressao-final | 13 | 13 | 0 | 04:09 |

```cmd
npm run test:e2e -- --browser chrome --tags "@SC87" --suite sc87-us06-reteste-02
npm run test:e2e -- --browser chrome --tags "@US04 or @US05 or @SC87" --suite sc87-regressao-final
```

A regressão final em Chrome 159, Cypress 16.3.0 e Node 24.11.1 aprovou US04 (6/6), US05 (3/3) e US06 (4/4), sem pendências ou cenários ignorados. Não foram executadas novas suítes Pytest nem a regressão global local. Os resultados e hashes anteriores permanecem como histórico, não como identificação das fontes corrigidas.

| Evidência da correção | Arquivo |
|---|---|
| Reteste US06 | [Resumo](evidencias/us06/sc87-us06-reteste-02/run-summary.json) · [JUnit](evidencias/us06/sc87-us06-reteste-02/junit/) |
| Regressão final | [Resumo](evidencias/us06/sc87-regressao-final/run-summary.json) · [JUnit](evidencias/us06/sc87-regressao-final/junit/) · [Screenshots US06](evidencias/us06/sc87-regressao-final/screenshots/) |

As evidências anteriores são preservadas. As tentativas com falha do novo teste permanecem nos artefatos locais. O novo CI e a revisão independente da correção ainda estão pendentes.

## 7. Situação da entrega

- [x] Cenários Gherkin e steps Cypress implementados.
- [x] Associação válida, rejeição sem família e remoção validadas localmente.
- [x] Banco E2E isolado confirmado e utilizado.
- [x] Regressão direcionada às US04/US05 realizada com reteste complementar aprovado.
- [x] Evidências das execuções copiadas para a estrutura de documentação.
- [x] README Cypress atualizado com as tags e os comandos da US06.
- [x] Correção P2 e regressão direcionada final aprovadas localmente (13/13).
- [ ] Revisão do conteúdo das evidências antes do commit.
- [ ] Commit e push da branch SC-87.
- [ ] PR vinculada à SC-87 no Jira.
- [ ] Regressão global em Chrome e Electron e demais verificações do CI aprovadas.
- [ ] Revisão independente e integração conforme o fluxo da equipe.

A validação local e o reteste não substituem a aprovação do pipeline nem a revisão de outro integrante.
