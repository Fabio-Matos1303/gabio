# Revisão da experiência de Finanças

Data da implementação inicial: 2026-12-03. Publicação autorizada pelo usuário em 2026-12-06 e verificada em produção nesse dia; integração sobre main remota 975876b em cópia isolada.

## Resultado

O pedido autorizou desenvolver a revisão de Finanças com base no design system e na gestão de Tarefas. A tela principal passa a priorizar registrar despesas, acompanhar o custo da casa e acertar valores. A barra contém Contas da casa e Planejamento; Meu financeiro, contas/categorias e histórico anterior ficam em ações secundárias. O resumo e os controles foram compactados, e as explicações permanentes deram lugar a detalhes contextuais.

Criação e detalhes compartilhados usam `TaskCardDialog`, os ícones e os tokens existentes. Categorias podem ser criadas, renomeadas e arquivadas pelo formulário, com revisão e confirmação pelos comandos existentes. O diálogo contextual usa portal, não pertence ao formulário ancestral e preserva o rascunho ao fechar. Cancelamento não propaga ao diálogo ancestral.

Planejamento inclui contas avulsas, recorrências mensais, parcelamentos mensais de um valor total, orçamento mensal total e indicação do disponível ou excesso após previsões. Previsões não afetam o ledger. O pagamento revisa data, valor e divisão, usa a preferência aplicável e cria despesa compartilhada e vínculo da ocorrência em uma transação. O autor autenticado continua sendo o pagador. Encerrar previsões preserva pagamentos e histórico.

Contratos e gateway validam entradas e respostas. A migration incremental `20261206213039_finance_household_planning.sql` adiciona tabelas com RLS, propostas/recibos privados, RPCs com autorização por residência, versões, hash, idempotência, limites e auditoria. Ver [ADR 027](../architecture/decisions/027-household-finance-workspace-and-planning.md).

## Verificações

Todos os usuários, residências e valores de QA são sintéticos. Banco dedicado: projeto local `gabio-finance-review`, porta 55322; API em 55321. O banco foi criado separadamente do ambiente local existente e a migration final foi aplicada a partir do zero, sem seed ou dados reais.

| Verificação                                           | Resultado                                                                                                                                                                 |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Suíte web                                             | 190 testes em 26 arquivos passaram                                                                                                                                        |
| Regressões finais dos painéis e diálogo compartilhado | 43 testes em seis arquivos passaram; há sobreposição com a suíte web                                                                                                      |
| Contratos                                             | 54 testes em oito arquivos passaram, incluindo cinco novos testes de planejamento                                                                                         |
| PostgreSQL financeiro                                 | 354 verificações pgTAP em sete arquivos passaram, incluindo 47 novas verificações de planejamento, RLS, replay, datas, centavos e categoria arquivada                     |
| Concorrência real                                     | Duas conexões confirmaram a mesma ocorrência: uma venceu, a outra recebeu conflito; uma despesa, um vínculo, um recibo e replay seguro                                    |
| API integrada                                         | Um cenário passou pelo `SupabaseGateway` e pela API local real, validando schemas de previsão, repetição no fim do mês, replay, pagamento/rateio, realizado e orçamento   |
| Tipos e build PWA                                     | TypeScript e build passaram                                                                                                                                               |
| Lint e formatação                                     | Conferidos nos arquivos desta revisão                                                                                                                                     |
| Segurança independente                                | Revisão por agente distinto; bloqueador de navegação com confirmação pendente corrigido, com regressões de pai/filho, hashchange, retorno e mesma proposta                |
| Interface                                             | QA em Chrome headless em 360 × 800, 768 × 1024, 1366 × 768 e 1920 × 1080; capturas inspecionadas                                                                          |
| Acessibilidade automatizada                           | Axe WCAG 2 A/AA, alvos de toque, foco modal, Escape, fonte raiz ampliada para 200%, ausência de overflow e transparência/movimento reduzidos passaram nos quatro tamanhos |
| Teclado móvel                                         | Viewport reduzido simulado no compacto: diálogo e ação de revisão acessíveis; sem ensaio com teclado físico de celular                                                    |

Na captura sintética compacta, a primeira despesa começa em y=485 e termina em y=582, antes da ilha inferior. O demonstrativo inclui uma legenda de dados de exemplo que não pertence ao aplicativo autenticado. O ajuste final de desktop mantém os nomes dos destinos em uma linha.

O lint geral do banco também foi executado: não apontou problemas nas novas funções, mas não ficou limpo por um erro preexistente em `public.receive_telegram_update` (valor `needs_clarification` incompatível com o enum `inbox_status`), além de avisos em funções anteriores. Essa função não foi alterada nesta revisão. O build mantém o aviso de chunk JavaScript acima de 500 kB; o jsdom informa que `scrollTo` não foi implementado.

Evidências ignoradas pelo Git: `test-results/finance-revision/*.png`, `report.json` e logs em `tmp/finance-*.log`. A prévia sintética está em `http://127.0.0.1:5189/`; ela não usa dados reais nem a API de produção. O cenário integrado da API usa um teste separado, sem gravar credenciais em arquivos.

## Reproduzir os checks específicos

- UI sintética: `scripts/qa-finance-revision.cjs`, com Playwright e axe-core externos ao repositório, URL local configurável por `GABIO_FINANCE_PREVIEW_URL`.
- Concorrência: `scripts/test-finance-planning-concurrency.cjs`, restrito pelo nome do container ao banco descartável de QA. Executar após a suíte de banco, pois cria fixtures sintéticas persistidas.
- API: `GABIO_FINANCE_ISOLATED_API=1`, seguido de `pnpm exec vitest run --config scripts/finance-api-vitest.config.mjs`. O teste descobre a configuração apenas do stack isolado e mantém tokens em memória.
- Banco: executar os sete arquivos financeiros em `supabase/tests` contra um banco de QA limpo. A suíte anterior de M3 conta a auditoria financeira global, portanto fixtures persistidas de concorrência/API devem ser executadas depois dela.

## Limites e publicação

Não houve teste com aparelho físico, Safari/iOS, leitor de tela real ou sessão autenticada em produção. A ampliação foi simulada por fonte raiz CSS, e o teclado móvel por redução do viewport. Não foi repetida a suíte completa de outros domínios do banco; foram executadas as sete suítes financeiras. O lint geral do repositório não foi usado como aprovação dos arquivos alheios.

O backup compartilhado v2 continua cobrindo despesas, cotas, acertos e correções. Previsões e orçamento desta revisão não integram esse formato; a informação está explícita em Ajustes. Histórico anterior não foi convertido e nenhum pagamento em nome do outro membro foi habilitado.

Na etapa inicial de 2026-12-03, alterações locais anteriores foram preservadas e não houve commit, push, deploy ou migration em produção. A autorização posterior e a publicação de 2026-12-06 estão registradas abaixo; os limites de testes dessa etapa inicial foram ampliados pelos checks da fonte integrada.

## Preparação da publicação em 2026-12-06

Branch `codex/finance-workspace-production`, em cópia isolada `Gabio-finance-workspace-release`, a partir da main remota 975876b. O usuário autorizou commit/push, migration, permissões e deploy nesta conversa. Preservados os refinamentos remotos de salvamento direto (ADR-026), importação/exportação, formulários e prioridades de Tarefas. O novo ADR usa o número 027 para preservar o ADR 024 já publicado. As criações simples agora usam Salvar; só operações de encerramento/arquivamento mantêm revisão. As verificações anteriores acima descrevem a primeira implementação; checks do conjunto integrado e dados finais de publicação serão registrados abaixo.

## Verificação da fonte integrada para produção

Em 2026-12-06, `pnpm verify` completo passou na cópia isolada: formatação, ESLint do repositório, tipagem de todos os pacotes, 264 testes web em 30 arquivos, 63 testes de contratos em nove arquivos, 30 de domínio, cinco do roteador de IA, testes de calendário e build PWA. O aviso de bundle acima de 500 kB permanece. Quebras CRLF do checkout Windows foram normalizadas em disco; a normalização não introduziu alterações de conteúdo nos arquivos alheios à entrega.

Banco local reconstruído com as migrations da main remota mais a nova migration: 742 testes pgTAP em 22 arquivos passaram, incluindo 47 novos de planejamento. API local real pelo SupabaseGateway e disputa de duas conexões simultâneas passaram. A revisão independente final executou 13 cenários web com sucesso e não identificou bloqueadores de segurança. Recibos de planejamento e categoria são correlacionados com a proposta antes de liberar pendências; navegação durante preparação e confirmação está coberta.

QA Chrome sintética em 360 × 800, 768 × 1024, 1366 × 768 e 1920 × 1080 passou, incluindo salvamento direto de despesa, categoria, acerto, previsão, pagamento e orçamento, busca/filtros, foco, Escape, fonte ampliada, transparência/movimento reduzidos e teclado móvel simulado. Nenhuma violação axe nos estados exercitados; sem overflow ou erro de página. Capturas da fonte integrada foram inspecionadas. Evidências locais ignoradas em `test-results/finance-workspace`.

Versão candidata: `finance-workspace-2026.12.06.1`, scope `household-personal-finance`. A verificação anterior à publicação confirmou produção ainda em `finance-ui-2026.12.01.3`, HTTP 200. O manifesto `scripts/finance-workspace-release-files.json` identifica somente arquivos da entrega; a árvore original permanece preservada.

Migration aplicada em produção em 2026-12-06 pelo conector Supabase, versão `20261206213039`, nome `finance_household_planning`. O arquivo foi reconciliado com o timestamp do servidor sem alterar um byte de SQL; SHA-256 `72800cd8eac6d5aa78a736c833974740a708fe8b463458d524d8ebd9ec078c57`. Mapeamento de desenvolvimento/produção registrado no manifesto de migrations existente. Novas RPCs verificadas com anon_execute=false e authenticated_execute=true, search_path vazio e timeout de cinco segundos. Nenhum dado financeiro real foi consultado ou alterado para validação.

Advisors de segurança foram comparados antes/depois: os avisos anteriores de funções anônimas (12), proteção de senhas e extensão pg_net permaneceram; a contagem de funções SECURITY DEFINER autenticadas foi de 28 para 31, correspondente às três RPCs autorizadas desta entrega. Elas preservam a autorização explícita por residência. Referência do advisor: https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable.

## Publicação e verificação pública

Publicado pela integração automática existente do Cloudflare a partir do commit `f643814fad839609ed44cc22216b733c1826de42` da main, merge do [PR 8](https://github.com/Fabio-Matos1303/gabio/pull/8). Os commits de implementação e reconciliação da migration são `542f73579545e7623ab5a1363163fd26a753d8e0` e `b36e2f3f57e315539fac9dcaf788437e830ffd56`. O [CI pré-integração](https://github.com/Fabio-Matos1303/gabio/actions/runs/47704467411) aprovou application e database-security.

O [CI pós-integração](https://github.com/Fabio-Matos1303/gabio/actions/runs/47704881455) também aprovou application e database-security: verificação completa da aplicação, checagem Deno das funções de calendário e suíte de banco sobre as migrations publicadas. Não foi necessário repetir jobs nem contornar checks.

Em 2026-12-06 às 18:37:01 (America/Bahia), a [URL de produção](https://gabio.fabiosmo123.workers.dev/#financas) retornou a versão `finance-workspace-2026.12.06.1`, scope `household-personal-finance`. HTML, versão, JavaScript `index-DGiC-yv7.js`, CSS `index-8Ysf0X6C.css`, registro do service worker, service worker e manifest retornaram HTTP 200. O bundle publicado contém o gateway de planejamento e preserva o gateway v4 de Tarefas.

Chrome novo em 360 × 800 abriu a rota pública e exibiu o formulário de acesso sem erros de página; a captura foi inspecionada. A verificação pública foi anônima, sem consultar ou modificar dados financeiros reais. O fluxo autenticado foi exercitado somente com dados sintéticos no ambiente isolado, nos quatro viewports informados acima. Não houve teste autenticado em produção, Safari/iOS, aparelho físico ou leitor de tela real.

Evidências locais externas ao repositório: `gabio-finance-workspace-publish-20261206/production-verification.json` e `production-360.png`, no diretório temporário do usuário. O registro final é enviado em commit separado, sem alterar a versão ou o código publicado.
