# ADR 022 Backup compartilhado e restauração isolada

- Status: aceito para desenvolvimento local; produção pendente de autorização.
- Data: 2026-11-30.

## Decisão

Adicionar exportação JSON v2 do ledger compartilhado em um snapshot autenticado. O arquivo inclui compras, acertos, cotas, estornos, relações de substituição e categorias compartilhadas. Valores monetários usam centavos em texto. Não inclui contas, movimentos privados, propostas, recibos, sessões ou credenciais. O relatório pessoal e a exportação legada v1 continuam distintos.

A RPC deriva a residência da sessão e verifica associação atual. Limites explícitos rejeitam exportações grandes em vez de produzir arquivo parcial. Schemas estritos e validação referencial conferem somas, inversos e relações antes do download e da restauração. Arquivos não são armazenados em cache persistente.

Restauração permanece operacional, em container local dedicado, sem endpoint de escrita para clientes. Exige schema atualizado, identidades e associação da residência provisionadas separadamente, ledger compartilhado vazio e ausência de colisões de categorias. Uma transação grava o histórico e uma auditoria de restauração; RLS, constraints e triggers permanecem ativos. Não provisionar usuários a partir de arquivo e não reconstituir propostas ou recibos consumidos. Uma nova tentativa sobre destino preenchido falha sem alterar dados.

O plano deriva todas as referências de identidade, inclusive autores históricos, sem exportar perfis. Categorias de ex-membros exigem estágio temporário das associações dentro da transação bloqueada; as associações originais, papéis e datas são repostos antes do commit. O destino rejeita conexões e credenciais de integração, outbox e vínculos de calendário, prevenindo efeitos do trigger de remoção de membros. Identidade vinculada a outra residência é pré-requisito inválido. Container fixo com label, sentinel no banco e socket PostgreSQL explícito restringem a ferramenta ao ensaio local.

O arquivo contém dados financeiros compartilhados e deve ser guardado pelo usuário em local protegido. Não é backup do sistema completo nem do financeiro privado. Restauração em ambiente compartilhado ou produção exige procedimento e aprovação específicos, conforme ADR-006.

## Escopo atualizado

Por orientação do usuário em 2026-11-30, conversão do histórico anterior e sinalização de divergências saem desta etapa. O histórico anterior continua acessível, sem conversão automática. Preferências, consultas, homologação e planejamento permanecem no escopo futuro.
