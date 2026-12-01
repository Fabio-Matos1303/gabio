# ADR 019 Despesas compartilhadas e acertos

- Status: aceito para desenvolvimento local; publicação pendente de autorização.
- Data: 2026-11-28.

## Contexto

O ADR-006 vincula a visibilidade do ledger financeiro à conta. Uma compra da casa paga pessoalmente precisa revelar o rateio sem revelar a conta privada. O módulo existente deve continuar compatível com clientes anteriores.

## Decisão

Introduzir um ledger compartilhado independente, `finance_shared_events`, com cotas em `finance_shared_shares`. Um evento representa compra ou acerto; estornos são eventos inversos vinculados e únicos. Compras e acertos pertencem à residência e são legíveis apenas por membros atuais. Propostas, recibos e revisão de concorrência ficam em `app_private`, com RLS e sem acesso direto de clientes.

O primeiro incremento implementa compras com pagador autenticado, divisão igualitária, percentual ou por valores, acerto enviado pelo ator, estornos e resumo mensal. O histórico pessoal do M3 permanece separado e identificado como anterior. Nenhuma movimentação é adicionada a `transactions`, portanto clientes antigos não passam a contar pagamentos de compras como despesas adicionais. Vínculo com conta, conciliação, substituição atômica, divergências e importação do legado permanecem etapas seguintes; não aceitar campos dessas capacidades antes de implementá-las.

Expor RPCs versionadas `prepare_finance_sharing`, `confirm_finance_sharing` e `read_finance_sharing`, preservando as APIs v1. Reutilizar a garantia de revisão com hash e expiração do ADR-006, com recibo consultado antes de expiração e dependências mutáveis no replay. Serializar mutações por residência e invalidar revisão se o histórico mudar. Ator e residência são derivados de `auth.uid()` e da associação atual. Operações requerem conexão e não entram na fila offline.

Divisão usa centavos inteiros e o método dos maiores restos, com desempate por UUID. Novo protocolo transporta centavos como texto, limitado a 99999999999 por evento. Despesas não incluem acertos. Cota pessoal, custo da casa e crédito acumulado são métricas diferentes, calculadas no banco. Filtros mensais não limitam o crédito acumulado. Todos os exemplos e testes são sintéticos.

Leitura retorna métricas e uma página de até 30 eventos em um único snapshot SQL. Neste incremento, paginação usa deslocamento limitado e reinicia quando a revisão muda; cursor estável fica para evolução. A exportação compartilhada v2 será adicionada antes de declarar a etapa 1 completa; exportações pessoais v1 continuam sem alterações.

## Consequências

O primeiro incremento não representa um saldo bancário e não promete conciliação. O registro de pagamento de acerto é uma declaração manual, sem execução de transferência. Estornar compra pode inverter o credor sem apagar acertos anteriores. Estornos não podem ser estornados. Somente autores podem estornar seus eventos.

A primeira entrega não exige divulgação de dados pessoais ao outro membro. RLS, grants mínimos e checagens explícitas nas funções privilegiadas protegem cada superfície. Funções auxiliares ficam em schema não exposto, com `search_path` fixo. Aplicar a migration e seus grants em ambiente compartilhado ou produção requer aprovação humana. Revisão de segurança independente e testes PostgreSQL reais são obrigatórios antes da publicação.
