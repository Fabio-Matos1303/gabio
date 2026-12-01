# ADR-025: Importação financeira por modelo CSV

- Data: 2026-12-01.
- Status: aceito; publicação do conjunto autorizada pelo usuário em 2026-12-01.

## Contexto

O usuário solicitou uma ação de exportação por ícone e importação de lançamentos com base em um modelo. O ledger existente exige proposta, revisão, confirmação e recibo idempotente para cada operação. Arquivos não podem receber permissões de escrita direta nem escolher ator, residência ou visibilidade arbitrária.

## Decisão

A importação atende lançamentos de conta (`create_transaction`), não compras com rateio nem restauração de backup. O arquivo CSV UTF-8 usa ponto e vírgula e as colunas estritas `referencia;descricao;tipo;valor;data;categoria`. Até 50 registros e 256 KiB; aspas e quebras de linha são lidas explicitamente. Schema valida cada registro; valores positivos são convertidos para centavos via BigInt antes de qualquer conversão segura para number. Datas são validadas, referências duplicadas no mesmo arquivo são rejeitadas e categorias devem ser ativas, únicas, compatíveis com tipo e visibilidade da conta selecionada no aplicativo.

O cliente lê o arquivo em memória e prepara todos os comandos pelo gateway existente antes de habilitar o consentimento e a confirmação do lote. Propostas são validadas por schema e vinculadas ao comando, recurso e valores apresentados. Cada confirmação é sequencial, com validação de commandId/hash do recibo. Não há novo SQL, tabela, permissão ou adaptador externo; a autorização continua no gateway e na RLS.

O commandId deriva de SHA-256 do namespace versionado, conta e referência; usa formato UUID determinístico. O payload não entra na chave, de modo que conteúdo alterado com referência já consumida seja rejeitado pelo gateway em vez de gerar outro lançamento. Receipts são escopados pelo backend ao ator: a proteção contra reimportação vale para o mesmo usuário, conta e referência. Não se promete deduplicação entre moradores; em conta compartilhada, o arquivo deve ser importado por um único responsável.

O lote não é atômico. Registros confirmados permanecem no ledger se uma operação posterior falhar. O cliente guarda o progresso e interrompe na primeira falha; resultado incerto mantém a mesma proposta e chave, bloqueia fechamento/edição e oferece verificação explícita. Troca de rota mantém o controlador pendente; saída da sessão descarta a memória. Após recarga, reimportar o arquivo original com o mesmo usuário permite replay idempotente. Conflito definitivo ou expiração permite revisar novamente somente os registros não confirmados, preservando seus commandIds.

O modelo é baixado apenas com o cabeçalho, sem um lançamento de exemplo que possa ser gravado por engano. Importação não envia o CSV a modelos de IA nem persiste seus dados em armazenamento local. Exportações existentes permanecem próprias para histórico, com neutralização de fórmulas; seu schema não é confundido com o modelo de entrada.

## Consequências

A interface mostra a revisão, a visibilidade, o progresso, resultados parciais e replays. Testes cobrem limites, moeda exata, datas, categorias, identidade estável, consentimento, timeout, receipt divergente, expiração e troca de rota. Publicação do conjunto autorizada pelo usuário em 2026-12-01; a versão e a disponibilidade devem ser verificadas e registradas após o deploy.
