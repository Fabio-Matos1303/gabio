# ADR 027: Finanças da casa e previsões separadas do realizado

- Data: 2026-12-03.
- Status: publicado e verificado em produção em 2026-12-06, com autorização do usuário; versão `finance-workspace-2026.12.06.1`. Registro em [revisão de Finanças](../../operations/finance-workspace-revision.md).
- Complementa os ADRs 006, 019, 020, 021 e 023. Substitui a organização interna de Finanças descrita no ADR 008; os fragmentos e a ilha global são preservados.

## Decisão de produto e interface

Finanças abre em Contas da casa, no mês atual, com dois destinos principais: Contas da casa e Planejamento. O resumo compacto distingue despesa mensal e acerto acumulado; a lista é o conteúdo operacional principal. O detalhe do acerto contém a explicação e o acesso ao pagamento. Meu financeiro, cadastros e histórico anterior ficam em ações secundárias, sem eliminar funcionalidades existentes ou converter registros antigos.

Reutilizar os padrões de Tarefas: criação no cabeçalho, barra compacta, ícones locais, busca/filtros em diálogo, chips removíveis, `TaskCardDialog`, foco, Escape e tokens de movimento. O design system continua sendo a fonte visual: creme liso, vidro discreto, tipografia de sistema e ilha inferior. Categorias são opcionais e podem ser criadas, renomeadas ou arquivadas durante o registro, pelos comandos financeiros existentes e salvamento direto. O seletor é único, não múltiplo como tags.

O diálogo contextual de categorias usa portal para não pertencer ao formulário de despesa/previsão. Cancelar um diálogo não propaga cancelamento ao ancestral. Uma confirmação em voo ou incerta mantém tanto o controlador filho quanto seu ancestral em memória ao navegar, sem persistir conteúdo financeiro. O retorno verifica a mesma proposta/hash/chave. Troca de sessão/residência desmonta a árvore e impede consultas tardias do controlador antigo.

## Planejamento compartilhado

Introduzir planos da casa, orçamento mensal total e vínculos de pagamento por ocorrência, separados dos cadastros e do ledger anterior. Não exigir conta financeira para prever ou registrar uma despesa compartilhada. Planos aceitam conta avulsa, repetição mensal ou parcelamento mensal de um valor total em 2 a 120 partes. A criação de previsões e a definição de orçamento não alteram despesas, caixa ou saldo de acerto.

As ocorrências são derivadas do mês âncora. Um vencimento em 31 de janeiro resulta no último dia de fevereiro e volta a 31 em março. Parcelas distribuem o resto em centavos nas primeiras ocorrências, preservando o total. Limite de 500 planos ativos por residência; consultas limitadas a 2000–2100, com timeout e no máximo uma ocorrência por plano/mês.

Registrar pagamento informa valor efetivo, data, pagador autenticado e divisão; a divisão inicia na preferência individual aplicável. Uma confirmação atômica utiliza o gateway compartilhado existente e grava o vínculo único `(plan_id, due_on)`. Duas confirmações concorrentes não geram duas despesas. Não há conversão automática dos compromissos anteriores, transferência bancária ou atribuição de pagamento ao outro membro.

O orçamento compara o total compartilhado realizado na data econômica do mês e o valor das previsões ainda não vinculadas a pagamento. A diferença é apresentada como disponível ou excesso após previsões. Histórico anterior e dados privados não entram nessa comparação. Categoria arquivada permanece no plano/histórico; novos pagamentos usam Sem categoria e mostram esse estado na revisão. Encerrar uma previsão remove suas ocorrências da consulta, preservando pagamentos já registrados e a auditoria. Estornar uma despesa paga não reabre automaticamente a previsão: correções permanecem no histórico de despesas.

## Segurança e operação

As novas tabelas públicas nascem com RLS para leitura dos membros atuais; não há escrita direta para clientes. Propostas e recibos ficam em `app_private`, com RLS e sem grants de cliente. As RPCs derivam ator/residência da sessão, validam schemas estritos, campos permitidos, datas ISO, limites e versões. O bloqueio financeiro por residência serializa preparação/confirmação com as operações existentes. A confirmação revalida a revisão, preserva hash/expiração, consulta recibo para replay e audita o tipo correto de recurso com vínculo à ocorrência. Limite de 50 propostas ativas por ator.

O backup compartilhado v2 continua sendo backup do ledger de despesas e acertos. Previsões e orçamento total desta revisão não integram esse formato; a interface em Ajustes informa a limitação. Não alterar silenciosamente o formato restaurável nem converter o histórico anterior.

Aplicar a migration e seus grants fora do banco de QA isolado exige aprovação humana. Publicação segue AGENTS.md: versão remota atual, cópia isolada para separar trabalho alheio, commit/push dos arquivos pertinentes, checks, deploy autorizado e verificação de versão/disponibilidade, seguida de commit/push do registro final.

## Integração com a versão publicada

A entrega de 2026-12-06 parte da main remota `975876b` e preserva o ADR-026: criar previsões, pagar ocorrências, definir orçamento e criar/renomear categorias usam Salvar, com prepare/confirm internos sob a mesma trava. Resultado incerto oferece Verificar salvamento; encerrar previsões e arquivar categorias mantêm revisão. Os recibos são validados por schema e correlacionados com commandId/hash antes de liberar a pendência. Navegação durante preparo e confirmação mantém a intenção na mesma sessão, e desmontagem por troca de sessão impede confirmação tardia. Importação/exportação e formulários remotos anteriores permanecem disponíveis. O padrão de modal e o rodapé transparente seguem Tarefas e `dialog-pattern.css`.
