# ADR 021 Correções atômicas e caixa privado

- Status: aceito para desenvolvimento local, com publicação pendente de autorização.
- Data: 2026-11-28.

## Decisão

Estender os ADRs 006, 019 e 020 com correção atômica de compras compartilhadas e vínculo privado de pagamentos. A correção confirma uma única proposta; na mesma transação, cria estorno, compra substituta, suas cotas, vínculos de histórico e movimentos de caixa pertinentes. Qualquer falha desfaz toda a operação. O original permanece imutável.

Adotar `finance_cash_entries`, um ledger privado de pagamentos compartilhados, separado de `transactions`. Esse ajuste à proposta inicial evita alterar políticas de leitura legadas ou permitir que clientes antigos contem pagamentos como novas despesas. O resultado econômico pessoal continua sendo despesas privadas mais cotas compartilhadas; o caixa registrado soma os movimentos privados existentes e os novos pagamentos, sem representar saldo bancário.

Somente o pagador de uma compra, ou cada ponta de um acerto, pode vincular sua própria conta privada. Não há seleção de conta do outro membro. As consultas compartilhadas não informam se o outro membro vinculou uma conta. Associar conta e conciliar são comandos privados e não alteram a revisão nem o saldo compartilhado.

Estorno de compra compensa automaticamente o pagamento privado do próprio autor com um inverso exato, inclusive em conta arquivada. A compra substituta pode usar outra conta privada ativa ou ficar sem registro de caixa, conforme revisão. Estorno de acerto preserva os pagamentos das duas pontas: cada proprietário confirma a conciliação de seu próprio movimento, porque cancelar a declaração não comprova devolução bancária. Movimentos gerenciados não aceitam correções arbitrárias ou isoladas pelo gateway M3.

Os novos comandos usam propostas e recibos internos próprios, schema v3, hash, revisão, expiração e idempotência. O bloqueio de coordenação da residência serializa correções, vínculos e estornos, com revalidação de membros e contas. Replay autorizado ocorre antes de validar expiração ou dependências mutáveis. Funções auxiliares permanecem no schema interno; novas tabelas nascem com RLS e grants mínimos.

## Consequências

Não há execução de transferência nem integração bancária. Os movimentos são registros manuais auditáveis. Leituras de caixa e detalhes da conta são exclusivas do proprietário atual e da residência autorizada. Campos privados da revisão não são copiados para eventos ou relações compartilhados. Histórico, receita e despesa econômica já existentes não são reescritos.

O controlador preserva confirmação pendente ao navegar, seguindo o ADR 020. Migrations, grants, revisão independente e testes positivos e negativos precisam ser aprovados e validados antes da publicação. Backup/restauração e conversão do legado seguem como entregas distintas.
