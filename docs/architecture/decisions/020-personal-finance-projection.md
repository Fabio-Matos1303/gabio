# ADR 020 Visão financeira pessoal integrada

- Status: aceito para desenvolvimento local; publicação pendente de autorização.
- Data: 2026-11-28.

## Decisão

Complementar os ADRs 006 e 019 com `read_personal_finance`, uma projeção autorizada que reúne receitas e despesas privadas do ator e somente suas cotas nas compras compartilhadas. Acertos não integram despesas nem receitas. O saldo a acertar permanece separado do resultado econômico mensal e não representa saldo bancário.

A RPC deriva ator e residência da sessão, valida a consulta e repete autorização explícita nas tabelas do ledger, contas, categorias e cotas. Contas compartilhadas legadas não são atribuídas automaticamente ao usuário. O financeiro do outro membro não aparece em totais, listas, tokens de paginação ou exportações pessoais. Não há criação de tabela nem mudança na visibilidade do ledger.

Cada página retorna os indicadores do mês e até 30 registros. Filtros de tipo e busca afetam a lista, preservando os totais mensais com rótulo explícito. Um token calculado a partir dos registros autorizados e cadastros detecta mudanças entre páginas, inclusive nas compras do mês e nas categorias; uma mudança exige reiniciar a lista. O token não inclui conteúdo privado do outro membro.

O resultado considera registros com data de efeito até hoje no fuso da residência. Estornos de operações já ocorridas afetam a data da correção. Quando um lançamento futuro legado é cancelado antes da data prevista, sua correção compensa a previsão na data original: não produz despesa negativa realizada antes de a previsão ocorrer. Datas originais permanecem intactas. Recorrências e compromissos futuros seguem com suas telas existentes até a etapa de planejamento.

Receitas e despesas pessoais continuam pelos comandos do M3, com conta privada, dono derivado no servidor e confirmação vinculada ao hash. A tela não grava rascunhos, valores ou snapshots financeiros em armazenamento persistente. Resultado incerto mantém a mesma proposta e impede novos comandos até a verificação.

Ao navegar, painéis sem confirmação pendente são desmontados e exportações são interrompidas. Durante envio ou resultado incerto, o controlador permanece somente em memória e oculto na mesma sessão/residência; o diálogo fecha sem perder proposta, hash e chave. Ao voltar, a mesma confirmação é retomada antes de novas mutações. Sucesso ou conflito autoritativo libera esse estado. Troca de sessão ou residência desmonta o controlador pela chave do Dashboard.

Datas implícitas de correções do gateway M3 passam a usar `America/Bahia`, o mesmo fuso inicial da residência usado nas duas projeções, por configuração incremental da função. Isso evita que um estorno no fim do dia seja classificado no dia seguinte pela sessão UTC. Nenhum registro histórico é reescrito.

O hub usa a projeção pessoal nos seis meses do gráfico, com aritmética inteira; apenas a altura relativa das barras usa números. Ajustes líquidos negativos são apresentados em texto, sem barra positiva. Voltar ao hub recarrega os indicadores, descartando consultas antigas. O relatório mensal pessoal em JSON é paginado, validado e reconciliado; não é um backup restaurável do ledger.

## Consequências

Meu financeiro substitui o seletor limitado Minha participação. O usuário pode registrar receitas e despesas privadas sem sair da nova visão. As compras compartilhadas aparecem como cotas, com indicação de origem e acesso à gestão da Casa. Contas e histórico anterior continuam disponíveis para cadastros e compatibilidade. Vínculos de pagamento, conciliação bancária e migração de compras legadas não são inferidos por esta projeção.
