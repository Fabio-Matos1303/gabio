# Publicação do módulo financeiro

Início: 2026-11-30. Autorização: pedido explícito do usuário para subir para produção. Status: versão financeira publicada e verificada; registro final enviado em commit posterior.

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

## Banco publicado e checks de aplicação

Implementação inicial enviada: `67ac2f23dca2eb80f2ac9be18035dd8d29fcfaa8`, na [PR 4](https://github.com/Fabio-Matos1303/gabio/pull/4). O frontend ainda aguarda integração nesta etapa do registro.

As oito migrations foram aplicadas com sucesso pela API Supabase. As versões canônicas são `20261201005854`, `20261201005855`, `20261201005857`, `20261201005858`, `20261201005900`, `20261201005902`, `20261201005904` e `20261201005906` (timestamps UTC do provedor). Os arquivos foram renomeados sem alterar seu SQL. Mapeamento entre nomes de desenvolvimento, produção e SHA-256 em `scripts/finance-production-migrations.json`.

Metadados de produção confirmam RLS nas 12 novas tabelas, ausência de leitura anônima e escrita direta de clientes, e as 13 RPCs públicas financeiras executáveis por `authenticated`, sem execução por `anon`. Nenhum conteúdo financeiro ou dado pessoal foi consultado.

A inspeção de segurança Supabase completou antes e depois do DDL. Os 12 avisos preexistentes de [funções definidoras acessíveis a anônimos](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable) ficaram inalterados, sem novas RPCs financeiras nessa lista. Os avisos de [funções definidoras autenticadas](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable) passaram de 15 para 28, correspondendo às 13 RPCs intencionalmente autenticadas e revisadas. Também permanecem os avisos anteriores de [proteção contra senhas vazadas](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection) e [pg_net no schema public](https://supabase.com/docs/guides/database/database-linter?lint=0014_extension_in_public); não foram alteradas configurações de Auth ou extensões nesta entrega.

`pnpm verify` passou: formatação, lint, tipos, **297 testes dos pacotes/aplicação**, **59 testes Google** e build PWA. O build contém os avisos conhecidos de chunk maior que 500 kB e, no Windows, de uso de shell no wrapper com argumentos constantes. O CI remoto da implementação inicial também passou em `application` (incluindo Deno) e `database-security`: [execução 46549513041](https://github.com/Fabio-Matos1303/gabio/actions/runs/46549513041).

## Publicação verificada

A [PR 4](https://github.com/Fabio-Matos1303/gabio/pull/4) foi integrada após aprovação dos checks do commit final `7c259838eac00ac68f3d4c29dc3dd8aa936b491b`: `application`, `database-security` e `Workers Builds: gabio` passaram; `Supabase Preview` foi dispensado pelo provedor. [CI final da PR](https://github.com/Fabio-Matos1303/gabio/actions/runs/46629482914).

Commit publicado em `main`: **`ac1c32a5de0aaa86c8adfa95a182d7a58cd3551c`**. O build automático do Cloudflare publicou o commit enviado. A cópia isolada avançou para esse merge; a árvore original permaneceu preservada.

URL: [Gabio em produção](https://gabio.fabiosmo123.workers.dev). `/version.json` confirmou **`finance-2026.11.30.1`**, escopo `household-personal-finance`.

Responderam HTTP 200:

- `/` e `/version.json`;
- `/manifest.webmanifest`, `/sw.js` e `/registerSW.js`;
- JavaScript `/assets/index-BH-jsH2f.js`;
- CSS `/assets/index-DWGegt7a.css`.

O bundle público contém `read_finance_household`, `read_personal_finance`, `export_shared_finance`, `confirm_finance_sharing`, o leitor remoto preservado `list_tasks_page_v4` e a URL do projeto Supabase de produção. A verificação de navegador em sessão anônima confirmou a tela **Entrar no Gabio** sem erros JavaScript. Nenhuma sessão pessoal foi aberta e não foram criados testes, usuários ou lançamentos em produção.

O registro final é enviado depois do deploy, conforme `AGENTS.md`; esse commit de documentação não altera o aplicativo ou a versão. A validação autenticada do financeiro permanece a realizada com identidades sintéticas no ambiente local, e não um acesso aos dados pessoais de produção.
