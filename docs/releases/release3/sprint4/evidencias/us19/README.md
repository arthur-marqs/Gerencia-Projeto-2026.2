# Evidências da US19

Execução local realizada em 07/12/2026.

## Testes automatizados

- Pytest: 6 testes aprovados, 0 falhas.
- Cypress/Chrome: 5 cenários aprovados, 0 falhas.
- Total: 11 testes aprovados.

## Capturas de tela

| Arquivo | Cenário |
|---|---|
| 01-iniciar-ordem-pendente.png | Iniciar ordem pendente |
| 02-impedir-reinicio.png | Impedir reinício |
| 03-ocultar-acao-planejador.png | Ocultar ação para Planejador |
| 04-erro-ordem-indisponivel.png | Erro de ordem indisponível |
| 05-erro-ordem-ja-iniciada.png | Erro de ordem já iniciada |

## Relatórios Cypress

- run-summary.json
- cucumber-report.html
- cucumber-report.json

As capturas estão em `screenshots/`.

O vídeo completo permanece nos artefatos locais em `frontend/artifacts/cypress/chrome/us19/videos/`.

Relatório consolidado: [relatorio-testes-us19.md](../../relatorio-testes-us19.md).


Nota sobre as capturas: os arquivos 04 e 05 possuem conteudo identico. As mensagens distintas dos cenarios US19_04 e US19_05 sao verificadas pelas assercoes Cypress e pelos relatorios Cucumber.
