# Driver09 — Desempenho com usuários simultâneos (SC-62)

Release 3, Sprint 5. Este diretório prepara o ensaio de carga da API para 20 usuários
autenticados (10 planejadores e 10 operadores). As metas do driver são no mínimo
95% das requisições em até 2 segundos, máximo de 5 segundos e ausência de falhas
por sobrecarga. A execução local é uma verificação controlada; não substitui a
validação no ambiente de homologação.

## Preparação local da massa

Crie um PostgreSQL exclusivo e vazio chamado `setupflow_driver09_test`, cujo
proprietário seja o usuário local usado pelo backend. O preparador utiliza a
conexão local configurada no backend, mas fixa o nome desse banco no próprio
processo. Não altera o arquivo `.env` nem apaga registros. Recusa um banco
fora do loopback, tabelas desconhecidas ou tabelas de aplicação não vazias
(excetuando perfis e o controle de migrations).

Na raiz do projeto, em Windows CMD:

```cmd
backend\.venv\Scripts\python.exe -m unittest discover -s tests/performance/driver09 -p "test_*.py" -v
backend\.venv\Scripts\python.exe tests\performance\driver09\seed.py
```

Defina uma senha exclusiva para as contas fictícias quando solicitada; não use
a senha do administrador, do banco ou de contas reais. A senha não é incluída
no manifesto, nos comandos ou nas evidências e deverá ser fornecida novamente
ao executor de carga. O preparador aplica as migrations atuais, insere a massa
em uma transação, confere as quantidades e executa ANALYZE.

A massa contém:

- 20 contas individuais: 10 planejadores e 10 operadores;
- uma família, um produto e 10 máquinas compatíveis;
- 10 planejamentos manuais aprovados, um por máquina, com ordens pendentes,
  prazo futuro, duração estimada e setup previsto igual a zero (mesma família);
- 2.000 ordens reservadas para a carga, 200 por operador, sem sobreposição;
- cinco ordens adicionais reservadas ao operador 01 para testes preliminares.

A reserva de ordens de carga suporta a janela proposta de 180 segundos, com
um intervalo de pelo menos um segundo entre ciclos por usuário virtual. O
roteiro de execução deverá impedir a reutilização de uma ordem já consumida.
Não há geração de sequência ou criação de massa durante a medição.

O manifesto privado `.tmp/driver09/massa.json` contém apenas identificadores
sintéticos, e-mails de teste, perfis e alocações. A pasta `.tmp` está ignorada
pelo Git. Não publique credenciais, sessões ou logs HTTP com cabeçalhos. Em
caso de falha, preserve a massa e as evidências; não execute limpeza automática
ou repita o ensaio sobre ordens já utilizadas.

## Execução local (smoke e carga)

O executor inicia uma API exclusiva em `127.0.0.1:8019`, usando o banco
`setupflow_driver09_test`, um worker e sem reload. Encerra a instância que
criou ao final. Não é necessário iniciar o frontend ou a API de desenvolvimento.
Não execute o preparador novamente sobre a massa preparada.

Na raiz do projeto, com o k6 disponível no PATH:

```cmd
backend\.venv\Scripts\python.exe -m unittest discover -s tests/performance/driver09 -p "test_*.py" -v
node --test tests/performance/driver09/test_validacao.mjs
backend\.venv\Scripts\python.exe tests\performance\driver09\run.py --modo smoke
```

O smoke autentica um planejador e um operador, faz um ciclo por usuário e
verifica dez requisições (três de planejamento e sete de execução). Digite a
senha sintética solicitada; nunca passe a senha como argumento de comando.
Uma ordem de smoke é escolhida entre as cinco ainda pendentes.
Após um smoke aprovado sobre a mesma massa e a mesma versão do código:

```cmd
backend\.venv\Scripts\python.exe tests\performance\driver09\run.py --modo carga
```

A carga utiliza 20 VUs durante 180 s (constant-vus), mais até 30 s para
encerrar ciclos em andamento, com pausa de um segundo ao fim de cada ciclo.
As contas individuais são autenticadas antes da medição, e cada VU usa sua
própria sessão. A API é consultada pelo Planejador e pelo Operador:

| Operação | Método e caminho (prefixo /api) | Resultado conferido |
| --- | --- | --- |
| Resumos de aprovações | GET /planejamentos/aprovacoes/resumos | dez aprovações e quantidades |
| Sequência | GET /planejamentos/aprovacoes/{id}/itens | página, ordem, máquina, estado e horários |
| Consulta de ordem | GET /ordens-producao/{id} | identidade e estado válido |
| Início | POST /ordens-producao/{id}/iniciar | estado EM_EXECUCAO e horário |
| Interrupção | POST /ordens-producao/{id}/interrupcoes | registro e motivo |
| Finalização | POST /ordens-producao/{id}/finalizar | estado CONCLUIDA e horário |
| Tempo efetivo | PATCH /ordens-producao/{id}/tempo-real | 25 min e versão 1 |
| Conferência | GET sequência e interrupções | persistência visível na API |

Os 25 minutos são um valor sintético de tempo efetivo, não a duração da
requisição nem um tempo real de fabricação observado. A interrupção é registrada
enquanto a ordem está em execução.

## Métricas e evidências

Cada tentativa medida inclui o tempo desde a chamada HTTP até a resposta ou
timeout, inclusive conexão e recebimento. Login/logout, preparo e verificação
direta no banco não entram nas métricas de latência. São exigidos p95 de até
2.000 ms, pelo menos 95% das tentativas em até 2.000 ms, máximo de 5.000 ms,
zero falhas técnicas (transporte, 408, 429 e 5xx), zero conflitos inesperados
(409) e zero respostas incorretas. Os conflitos têm categoria própria, pois
não são por si mesmos evidência de sobrecarga. A carga não provoca conflitos
intencionalmente: as ordens são independentes. Todos os VUs devem concluir ao
menos um ciclo válido e todas as operações precisam ser exercitadas.

O executor confere o número de sessões distintas no PostgreSQL, logout,
estado final, versão e tempo reportado, interrupções e ausência de modificações
fora da reserva. Reprova a execução se a conferência falhar. Em caso de falha
de logout, as sessões recém-criadas são revogadas no banco de teste e a
execução não é aceita. Não reutilize ordens já executadas.

Cada tentativa guarda na pasta privada `.tmp/driver09/<modo>-<data>`:
`manifesto.json`, `resultados.json`, `auditoria.json`, `persistencia.json`,
`latencias.csv`, logs e medições brutas. O resumo k6 seleciona explicitamente
métricas e não exporta o retorno da fase de preparo (que contém sessões).
O CSV filtra apenas tempo, operação, perfil, VU e classificação. Antes de
versionar qualquer evidência, revise seu conteúdo; não versionar a massa
privada, o stream bruto ou logs com possíveis dados de autenticação.

A aprovação local dos thresholds, a conferência dos dados e as 20 sessões
são evidências do ambiente efetivamente medido. A homologação e o aceite de
QA ainda precisam ser confirmados para concluir o driver.
