# Driver09 — Desempenho com usuários simultâneos (SC-62)

**Release:** R3 · **Sprint:** 5 · **Driver:** DA-DES-I1-09
**Responsável:** Luiz Inácio Moura da Costa · **QA previsto:** Arthur de Souza Marques
**Data da medição:** 2026-12-20 · **Branch:** `feature/SC-62-driver09-desempenho-usuarios-simultaneos`

## Objetivo

Verificar se 20 usuários autenticados (10 planejadores e 10 operadores) conseguem
consultar e atualizar informações de produção sem falhas por sobrecarga. Os
fluxos contemplam US18 (sequência aprovada), US19 (início), US20 (finalização),
US21 (interrupção) e US22 (tempo real). A execução de carga utiliza 180 segundos
de VUs constantes e pausa de um segundo após cada ciclo. As ordens são
independentes para evitar conflitos artificiais.

## Ambiente e versão testada

- local; banco, API e gerador na mesma máquina; Windows-10-10.0.19045-SP0; 4 processadores lógicos.
- PostgreSQL 18.6, banco exclusivo `setupflow_driver09_test`.
- Python 3.12.10, k6.exe v2.4.0 (commit/dd9395906d, go1.26.11, windows/amd64); Uvicorn com 1 worker, HTTP de loopback.
- Massa inicial: 20 contas sintéticas, 10 aprovações, 10 máquinas, 2.005 ordens
  pendentes (2.000 reservadas à carga; cinco ao smoke).
- Base Git `5f27c239683f65155272256a8112b65a6021ddff`, **árvore modificada**. Fingerprint SHA-256 do código
  efetivamente testado: `53b0558c42c08efca65a32372297295f9bdbda1a4adacfc169f928137dbe0504`.
- SHA-256 do manifesto de massa: `aa2e8cdc5454c7ca844e1fc1bffb384fba81ba79b2fab4c4d1775a8c6a578ecc`.
- Carga iniciada em 2026-12-20T10:03:43.203806-03:00 e encerrada em 2026-12-20T10:06:53.000133-03:00; duração total k6
  184.5 s (inclui preparo, medição e encerramento).

A base Git não representa sozinha todos os arquivos avaliados, pois o roteiro
ainda estava sem commit. O fingerprint identifica backend, migrations, scripts
e testes da versão efetivamente medida. O smoke e a carga foram conferidos
contra o mesmo fingerprint e a mesma massa.

## Resultados reais

| Ensaio | VUs | Requisições válidas | Até 2 s | p95 k6 | Máximo | Erros técnicos | Conflitos | Respostas incorretas | Ordens concluídas |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| smoke | 2 | 10 | 100.00% | 208.2 ms | 228 ms | 0 | 0 | 0 | 1 |
| carga | 20 | 11042 | 100.00% | 337.0 ms | 1373 ms | 0 | 0 | 0 | 1004 |

**Resultado local:** aprovado. As 11042 tentativas da carga, inclusive
qualquer tentativa que apresentasse falha, foram contabilizadas. As
20 sessões distintas da carga foram conferidas no
banco e encerradas sem revogação corretiva. Os conflitos HTTP 409 são uma
categoria separada de erros técnicos e não são automaticamente atribuídos à
sobrecarga. Nesta execução, nenhum ocorreu.

### Métricas por operação (carga)

O percentil desta tabela usa o método da posição empírica no CSV, e não
necessariamente a interpolação utilizada pelo k6 no p95 global.

| Operação | Amostras | p95 empírico | Máximo |
| --- | ---: | ---: | ---: |
| `conferir_interrupcao` | 1004 | 218 ms | 794 ms |
| `conferir_sequencia` | 1004 | 302 ms | 1113 ms |
| `consultar_ordem` | 1338 | 250 ms | 814 ms |
| `finalizar` | 1004 | 316 ms | 929 ms |
| `iniciar` | 1004 | 375 ms | 1313 ms |
| `interrupcao` | 1004 | 264 ms | 890 ms |
| `resumos` | 1338 | 459 ms | 1373 ms |
| `sequencia` | 2342 | 443 ms | 1346 ms |
| `tempo_real` | 1004 | 241 ms | 870 ms |

## Rastreabilidade dos critérios

| Critério | Evidência local | Resultado local |
| --- | --- | --- |
| 20 usuários autenticados | Manifesto de execução, sessões e auditoria por VU | Atendido |
| Consultas e atualizações simultâneas | 180 s de VUs constantes; operações US18–US22 no CSV e conteúdo conferido | Atendido |
| Pelo menos 95% em até 2 s | p95 k6 e contagem de todas as tentativas em até 2 s | Atendido |
| Nenhuma requisição ultrapassa 5 s | Máximo de 1373 ms | Atendido |
| Nenhuma falha por sobrecarga | Zero falhas técnicas, conflitos e respostas incorretas | Atendido |

Os tempos customizados compreendem a chamada HTTP até o recebimento, inclusive
conexão e eventual timeout. Login, logout, preparação e conferência direta no
PostgreSQL ficam fora das latências de produção. A conferência detectou
1004 ordens finalizadas com
tempo e versão esperados, interrupção e horários válidos, sem alterações fora
da reserva nem estados parciais.

## Verificações isoladas e execução

- Preparação e auditoria: sete testes Python aprovados na execução local
  informada pelo autor.
- Validações de resposta: quatro testes JavaScript aprovados na execução local
  informada pelo autor.
- Smoke e carga: duas execuções k6 verificadas pelos artefatos reais abaixo.
  Não se inclui login/logout na contagem de requisições medidas.
- Nenhum módulo funcional do backend, frontend ou migration foi alterado pelo
  driver. Não foram criados cenários Cypress específicos: o requisito é de
  carga da API. As suítes gerais continuam no CI existente, com verificações
  isoladas do Driver09 acrescentadas; o resultado remoto não é declarado aqui.
- [Roteiro reproduzível e preparação](../../../../tests/performance/driver09/README.md).

## Evidências

- [smoke/manifesto.json](evidencias/driver09/smoke/manifesto.json).
- [smoke/resultados.json](evidencias/driver09/smoke/resultados.json).
- [smoke/auditoria.json](evidencias/driver09/smoke/auditoria.json).
- [smoke/persistencia.json](evidencias/driver09/smoke/persistencia.json).
- [smoke/latencias.csv](evidencias/driver09/smoke/latencias.csv).
- [carga/manifesto.json](evidencias/driver09/carga/manifesto.json).
- [carga/resultados.json](evidencias/driver09/carga/resultados.json).
- [carga/auditoria.json](evidencias/driver09/carga/auditoria.json).
- [carga/persistencia.json](evidencias/driver09/carga/persistencia.json).
- [carga/latencias.csv](evidencias/driver09/carga/latencias.csv).
- [Hashes SHA-256 das evidências selecionadas](evidencias/driver09/sha256.json).

Os arquivos acima são cópias das evidências reais da máquina do autor, conferidas
contra o resumo de cada ensaio, os hashes do código/massa e as latências
individuais. Massa privada, stream bruto, logs e credenciais não foram
versionados; não são necessários para reproduzir as contagens do CSV.

## Aceite do driver

**Atendeu? Parcial (validação local aprovada).** Os critérios quantitativos
foram satisfeitos no ambiente medido. A homologação especificada no cenário
arquitetural e a revisão independente do QA permanecem pendentes de confirmação.
Não se extrapola o resultado para outro ambiente, maior volume de dados ou
maior quantidade de usuários.
