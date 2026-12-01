# Publicação do módulo financeiro

Data: 2026-11-30. Autorização: pedido explícito do usuário para subir para produção. Status: publicação em preparação; verificação final será registrada abaixo.

## Fonte e escopo

Release isolada em `Gabio-finance-release`, branch `codex/finance-production-20261130`, a partir de `origin/main` em `ca6383e`. O workspace original e suas alterações alheias foram preservados.

Inclui ledger compartilhado, rateio, acertos, financeiro pessoal, movimentos privados, correções atômicas, backup/restauração isolada, preferências, cursor/filtros e refinamento visual com backup em Ajustes. Conversão do histórico e divergências não integram esta entrega. Planejamento avançado permanece posterior.

Integrações nos arquivos compartilhados foram aplicadas seletivamente: prioridades, controles, seletor mobile de Tarefas, schemas e `list_tasks_page_v4` da versão remota continuam intactos. Não foram incluídas migrations antigas locais de task cards ou M5/Telegram, exemplos de ambiente, credenciais, contas de teste ou alterações de integrações Google.

Os comandos de build selecionam explicitamente a edição completa com `VITE_TASKS_MVP=false`. O comportamento padrão sem configuração continua seguro em tarefas. Telegram permanece oculto via `VITE_TELEGRAM_ENABLED=false`, pois suas RPCs não estão instaladas em produção. Decisão: [ADR 024](../architecture/decisions/024-release-finance-in-production.md).

## Preparação e checks

- Dependências instaladas com lockfile congelado; nenhum pacote novo.
- Schema remoto inspecionado apenas por metadados: financeiro M3 existente, ledger compartilhado/caixa/consulta nova ausentes. Não foram lidos dados pessoais ou financeiros reais.
- As oito migrations financeiras são incrementais e independentes das migrations antigas de Tarefas já substituídas por versões canônicas remotas.
- Schema completo da release aplicado em container PostgreSQL 17 sintético: **695 testes pgTAP em 21 arquivos aprovados**, incluindo prioridades remotas e regressões financeiras. Um primeiro container respondeu durante a inicialização temporária e reiniciou; o ensaio final usou outro container já estabilizado.
- QA da cópia isolada passou em 360 × 800, 768 × 1024, 1366 × 768 e 1920 × 1080, incluindo busca/filtros, exportação em Ajustes, propostas, foco, axe, texto ampliado e transparência reduzida. Prévia da release em porta 5190, sem usar o código antigo do workspace.
- Revisão independente final sem bloqueadores; o revisor executou 57 testes de App, controles e backup na cópia isolada. Conferiu flags, isolamento de escopo e as oito migrations.
- A validação completa de aplicação e os checks remotos serão registrados com seus resultados finais antes de encerrar a publicação.

No checkout Windows, arquivos da baseline precisaram ser materializados com LF para executar Prettier; conteúdo idêntico à origem não integra o diff. Uma duplicação do método legado `prepareFinanceCommand` durante a composição seletiva foi removida antes de concluir a tipagem. O wrapper de build importa `node:process` explicitamente para atender ao lint.

## Procedimento e reversão

Commit e push da entrega antes de integrar a produção. Aplicar as oito migrations na ordem, com `lock_timeout=5s` e `statement_timeout=60s` na operação. Verificar registro, RLS e grants por metadados. O Supabase atribui versões canônicas às migrations aplicadas pela API; os arquivos da release devem refletir esses registros, sem modificar o SQL revisado. Registrar o mapeamento final.

Somente depois do banco pronto integrar o frontend e acompanhar o build de produção. Verificar `https://gabio.fabiosmo123.workers.dev/version.json`, HTML, manifesto, service worker, JavaScript e CSS da versão `finance-2026.11.30.1`.

Reversão: retornar ao frontend anterior, preservando os schemas, recibos, compras e acertos já confirmados. Não executar migrations destrutivas nem remover dados para reverter a exposição do módulo.

Não criar usuários sintéticos ou operações de teste em produção. Os testes funcionais autenticados usam o ambiente local. A verificação pública de produção não equivale a teste com aparelho físico ou leitor de tela real.
