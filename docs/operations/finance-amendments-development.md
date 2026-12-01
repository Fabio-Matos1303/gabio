# Correções de compras e movimentos privados de conta

Verificação local: 2026-11-30. Status: implementação local validada, pendente de produção. Referências: [ADR 021](../architecture/decisions/021-finance-amendments-and-private-cash.md), [financeiro pessoal](finance-personal-development.md) e [especificação](../product/finance-module-spec.md).

## Pendências implementadas

Corrigir compra agora prepara uma única proposta. Ao confirmar, estorno do original, compra substituta, cotas, relação de histórico e movimentos privados pertinentes são gravados na mesma transação. Uma falha em qualquer parte desfaz tudo. O original permanece no histórico e a correção admite nova categoria, divisão e conta própria para o pagamento substituto.

Conta usada no pagamento, no detalhe da compra ou acerto, permite associar somente uma conta privada do próprio usuário. Essa associação não duplica despesa nem altera o saldo entre pessoas. O outro membro não descobre se houve vínculo, qual conta foi usada ou seus movimentos privados.

Movimentos das minhas contas, em Meu financeiro, apresenta entradas, saídas e diferença mensal registradas. É uma visão de movimentos de contas; não representa saldo bancário nem substitui o resultado econômico pessoal. O ledger privado de pagamentos compartilhados é separado do ledger M3, preservando clientes anteriores e evitando dupla contagem.

Estornar ou corrigir uma compra compensa automaticamente o pagamento original do autor, inclusive em conta arquivada. Estornar um acerto mantém os movimentos das duas pontas: cada dono confirma a conciliação do próprio movimento quando houver devolução ou correção do registro. Nenhuma transferência é executada pelo aplicativo.

Revisões mostram valores, cotas, efeito no acerto e contas autorizadas ao ator. Valores e percentuais reinicializam corretamente ao trocar o modo de divisão. A revisão começa no topo, com foco no título. Confirmação pendente ou incerta conserva proposta, hash e chave em memória ao navegar, antes de liberar nova operação.

## Implementação

| Área                  | Arquivos principais                                                                                 |
| --------------------- | --------------------------------------------------------------------------------------------------- |
| Contratos             | `packages/contracts/src/finance-amendments.ts`                                                      |
| Banco e RPCs          | `20261129002742_finance_amendments_and_cash.sql`                                                    |
| Invariantes           | `20261129003335_finance_cash_invariants.sql`                                                        |
| Revisão e confirmação | `FinanceAmendmentDialog.tsx`                                                                        |
| Movimentos privados   | `FinanceCashPanel.tsx`                                                                              |
| Integração            | `FinanceSharingPanel.tsx`, `FinancePersonalPanel.tsx`, `app-gateway.ts`, `supabase-gateway.ts`      |
| Testes                | `finance_amendments.test.sql`, testes de contratos e UI e `test-finance-amendments-concurrency.cjs` |

As migrations são incrementais e foram aplicadas apenas nos containers sintéticos. Novas tabelas nasceram com RLS e grants mínimos. Clientes não têm escrita direta. As invariantes exigem mesma conta, origem, proprietário e valor no estorno privado, direção oposta e alvo original; a relação de substituição precisa apontar ao estorno efetivo da compra original.

Propostas e recibos v3 são internos, vinculados ao ator, residência, comando canônico e hash. Replay autorizado precede expiração e dependências mutáveis. Operações privadas usam o bloqueio de coordenação sem incrementar a revisão compartilhada, para não revelar atividade privada ao outro membro.

## Verificações executadas

Todos os dados são sintéticos. A regressão usa `gabio-finance-qa`; a concorrência usa `gabio-finance-amendment-race-qa`, com fixture própria para não contaminar testes legados que contam auditoria globalmente. Ambos são containers locais PostgreSQL 17, sem conexão com produção.

| Verificação                | Resultado                                                                                                               |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| PostgreSQL e pgTAP         | 600 verificações passaram em 19 arquivos; 78 cobrem as novas operações                                                  |
| Testes do workspace        | 241 passaram: 39 de contratos, 30 de domínio, cinco de roteamento de IA e 167 da aplicação web                          |
| Concorrência v3            | Passou: vínculo contra estorno, vínculos simultâneos, replay paralelo, correções simultâneas e conciliações simultâneas |
| Testes focados novos da UI | 10 passaram: seis do diálogo de operações e quatro dos movimentos privados                                              |
| Revisão independente       | Sem bloqueadores; o revisor executou os 78 pgTAP e os 10 testes de UI, e repetiu os testes de UI após o ajuste de foco  |
| Build                      | Passou; permanece o aviso de chunk JavaScript acima de 500 kB                                                           |
| Tipos e formatação         | Verificados nos arquivos da evolução e nos pacotes do workspace                                                         |

Os testes incluem hash adulterado, repetição de confirmação, proposta consumida expirada, rejeição de conta alheia, RLS positiva e negativa, isolamento de tokens, conta arquivada, imutabilidade, invariantes e compatibilidade do ledger anterior. Uma falha sintética depois das escritas econômicas demonstrou rollback de eventos, cotas, relação de substituição e compensação de caixa. A mesma proposta pôde ser confirmada após retirar a falha, sem duplicar operações.

Na retomada, o Docker precisou iniciar antes dos testes. A execução final de banco foi feita após `pg_isready` confirmar disponibilidade. A fixture do teste compartilhado agora fixa `America/Bahia`, evitando confundir data UTC com a data civil da residência.

### Interface

A prévia com respostas sintéticas passou primeiro em 360 × 800 e depois em 768 × 1024, 1366 × 768 e 1920 × 1080. Foram exercitados correção com troca para percentual, revisão, confirmação, vínculo de conta e consulta de caixa, além dos fluxos financeiros anteriores. As telas de caixa foram inspecionadas nos quatro tamanhos e a revisão compacta foi conferida após ajustar foco e rolagem.

O ensaio automatizado também verifica ausência de rolagem horizontal, regras WCAG 2 A/AA do axe, texto com fonte base ampliada, transparência reduzida, foco no diálogo e simulação de teclado por `VisualViewport` no mobile compacto. Esses ensaios não substituem leitor de tela real, aparelho físico ou homologação com Auth e PostgREST. A prévia não executa as transações no banco; seus efeitos e autorizações foram verificados separadamente pelos testes PostgreSQL.

Evidências: `test-results/finance-sharing/report.json`, capturas `*-replacement-review.png`, `*-cash-link-review.png` e `*-cash.png`. O arquivo de revisão volta ao início do conteúdo antes da captura.

## Pendências remanescentes

- Homologação com Auth e PostgREST e testes em aparelho físico e leitor de tela real.
- Planejamento, recorrências, parcelas previstas e compras por itens, nas etapas seguintes da especificação.

O vínculo desta entrega é feito pelo detalhe, após o registro da compra ou acerto. Atalhos para associar conta já no primeiro formulário podem ser acrescentados sem mudar as regras de autorização e confirmação.

Atualização em 2026-11-30: o usuário retirou conversão do histórico e divergências do escopo desta etapa. Backup compartilhado e restauração isolada foram desenvolvidos no incremento seguinte, conforme [registro de backup](finance-backup-development.md).

As [preferências individuais e consultas da Casa](finance-household-development.md) também foram implementadas e validadas localmente no incremento seguinte.

## Publicação

Não houve commit, push, deploy ou aplicação de grants em ambiente compartilhado ou produção. As alterações locais anteriores foram preservadas. A entrega segue pendente de produção e requer autorização humana para publicação, conforme [AGENTS.md](../../AGENTS.md).

Quando autorizada, a publicação deverá partir da versão remota atual em cópia isolada, levar somente a entrega, executar os checks, fazer commit/push, publicar o commit enviado, verificar versão e disponibilidade na URL de produção e fazer commit/push do registro final.
