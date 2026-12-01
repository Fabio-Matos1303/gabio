# ADR 023 Divisão padrão individual e consultas da Casa

- Data: 2026-11-30.
- Status: aceito para desenvolvimento local; produção pendente de autorização.

## Decisão

Cada membro pode salvar sua própria preferência de divisão igualitária ou percentual para as compras que registra. A preferência é privada, vinculada ao par atual de membros e não modifica compras, correções ou propostas existentes. O formulário copia o padrão ao abrir uma compra nova e permite alterá-lo antes da revisão. Valor fixo depende do total da compra e não é um padrão persistível. Mudança de participantes torna o padrão anterior inaplicável, com retorno explícito a meio a meio.

Salvar usa preparação, confirmação com hash, expiração, versão esperada e recibo idempotente. Ator e residência vêm da sessão. Propostas, recibos e preferências ficam no schema interno com RLS. Auditoria não replica percentuais privados em registros compartilhados. Salvar não incrementa a revisão compartilhada ou os tokens do outro membro. Estado incerto mantém a mesma confirmação em memória, conforme ADR 020. O backup compartilhado permanece sem preferências privadas.

Adicionar consulta específica da Casa, mantendo a API v2 anterior. Filtros por descrição, tipo, categoria, pagador e situação afetam apenas os lançamentos do mês. Totais do mês e acerto acumulado conservam sua base e rótulos. Categorias arquivadas podem ser usadas na consulta, mas não na criação. Nenhum filtro aceita conta ou informação privada.

Paginação usa chave composta de data e UUID decrescentes, com token vinculado a ator, residência, filtros, revisão compartilhada, categorias compartilhadas, membros atuais e data civil da residência. Mudança relevante rejeita o cursor e reinicia a lista, preservando filtros. O token não incorpora configurações ou movimentos privados. Uma resposta contém métricas e página em snapshot único. Não armazenar filtros ou conteúdo financeiro no navegador de forma persistente.
