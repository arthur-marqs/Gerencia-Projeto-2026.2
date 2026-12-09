# [US21] Registrar interrupção na produção

### Metadados

* **Autor** — @leonardo-istamilo
* **Revisores** — a definir
* **Issue relacionada** — US21, número da issue a confirmar
* **Fluxo de branch** — `feature/US21---Registrar-interrupção-na-produção` → `main`

---

### O que foi feito

- [x] Adicionado o registro de interrupção na tela **Execução da produção**, com motivo obrigatório e data e hora geradas automaticamente.
- [x] Criada a persistência do histórico por ordem, com suporte a múltiplas interrupções e consulta após a conclusão.
- [x] Restringido o registro ao Operador e às ordens em execução. O registro preserva o status da ordem.
- [x] Incluídos testes de integração, cinco cenários Cypress e a documentação da execução local.

---

### Por que foi feito

A US21 permite registrar ocorrências durante a execução de uma ordem e consultar o histórico para saber o que aconteceu na produção.

---

### Tipo de alteração

- [x] Nova funcionalidade (US)
- [ ] Correção de bug
- [ ] Refatoração
- [x] Documentação
- [ ] Configuração / CI / Infraestrutura

---

### Como testar

1. Aplique as migrações com `alembic upgrade head`. Entre como Operador e abra **Execução da produção** com uma ordem em execução.
2. Abra **Registrar interrupção** e tente salvar com o motivo vazio. A tela deve exibir a mensagem de campo obrigatório e o histórico deve permanecer vazio.
3. Registre dois motivos distintos. O histórico deve exibir os dois motivos com as respectivas datas e horas, e a ordem deve continuar em execução.
4. Conclua a ordem, recarregue a página e abra **Ver interrupções**. Os dois registros devem continuar disponíveis. O formulário de registro deve estar indisponível.
5. Execute os testes E2E no ambiente Cypress configurado. A suíte também verifica a rejeição de uma tentativa após a conclusão da ordem com o formulário aberto (HTTP 409) e a restrição ao perfil Planejador (HTTP 403).

Execute o Cypress na pasta `frontend`.

```bash
npm run test:e2e -- --browser electron --tags "@US21" --suite us21
```

Execute o Pytest na pasta `backend` com o banco de integração configurado.

```bash
python -m pytest testes/integration/test_us19_iniciar_ordem.py testes/integration/test_us20_finalizar_ordem.py testes/integration/test_us21_registrar_interrupcao.py
```

---

### Evidências

Execução local de 08/12/2026 com **5 cenários Cypress aprovados no Electron** e **23 testes de integração aprovados**. As duas suítes selecionadas terminaram com zero falhas. [Relatório de testes][relatorio] · [Índice de capturas e relatórios][evidencias]

| Cenário | Captura |
|---|---|
| US21_01 — Registro com data e hora e status preservado | [Registrar interrupção][captura-01] |
| US21_02 — Bloqueio após sair de execução | [Exibir mensagem de conflito][captura-02] |
| US21_03 — Motivo obrigatório | [Exibir mensagem de validação][captura-03] |
| US21_04 — Múltiplas interrupções preservadas | [Consultar histórico][captura-04] |
| US21_05 — Acesso restrito ao Operador | [Visualizar ordem como Planejador][captura-05] |

[relatorio]: https://github.com/arthur-marqs/Gerencia-Projeto-2026.2/blob/feature/US21---Registrar-interrup%C3%A7%C3%A3o-na-produ%C3%A7%C3%A3o/docs/releases/release3/sprint4/relatorio-testes-us21.md
[evidencias]: https://github.com/arthur-marqs/Gerencia-Projeto-2026.2/blob/feature/US21---Registrar-interrup%C3%A7%C3%A3o-na-produ%C3%A7%C3%A3o/docs/releases/release3/sprint4/evidencias/us21/README.md
[captura-01]: https://github.com/arthur-marqs/Gerencia-Projeto-2026.2/blob/feature/US21---Registrar-interrup%C3%A7%C3%A3o-na-produ%C3%A7%C3%A3o/docs/releases/release3/sprint4/evidencias/us21/screenshots/01-registrar-interrupcao.png
[captura-02]: https://github.com/arthur-marqs/Gerencia-Projeto-2026.2/blob/feature/US21---Registrar-interrup%C3%A7%C3%A3o-na-produ%C3%A7%C3%A3o/docs/releases/release3/sprint4/evidencias/us21/screenshots/02-bloquear-ordem-concluida.png
[captura-03]: https://github.com/arthur-marqs/Gerencia-Projeto-2026.2/blob/feature/US21---Registrar-interrup%C3%A7%C3%A3o-na-produ%C3%A7%C3%A3o/docs/releases/release3/sprint4/evidencias/us21/screenshots/03-exigir-motivo.png
[captura-04]: https://github.com/arthur-marqs/Gerencia-Projeto-2026.2/blob/feature/US21---Registrar-interrup%C3%A7%C3%A3o-na-produ%C3%A7%C3%A3o/docs/releases/release3/sprint4/evidencias/us21/screenshots/04-preservar-historico.png
[captura-05]: https://github.com/arthur-marqs/Gerencia-Projeto-2026.2/blob/feature/US21---Registrar-interrup%C3%A7%C3%A3o-na-produ%C3%A7%C3%A3o/docs/releases/release3/sprint4/evidencias/us21/screenshots/05-restringir-ao-operador.png

---

### Checklist do Autor

- [x] A branch está atualizada com a base `origin/main` disponível no clone.
- [x] O código segue o padrão do projeto.
- [x] Testes novos executados e aprovados localmente.
- [ ] Pipeline de CI sem falhas.
- [x] Critérios de aceite da US atendidos na execução local.
- [x] Documentação e README atualizados.
- [x] Sem segredos, senhas reais ou dados sensíveis no código e nas evidências.

---

### Checklist do Revisor (QA)

- [ ] Li o código e não encontrei problemas.
- [ ] Executei os passos de “Como testar”.
- [ ] Critérios de aceite validados.
- [ ] Sem regressões visíveis.

**Observações para o revisor** — As atribuições de supervisão já fazem parte do perfil Operador. A feature tem a tag `@regressao` e a confirmação do pipeline fica pendente até a publicação da branch. Os links do GitHub para as evidências também ficam disponíveis após a publicação.
