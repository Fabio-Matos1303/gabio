# Revisão de interface financeira

Data: 2026-12-01. Versão publicada: `finance-ui-2026.12.01.1`.

## Escopo

Continuação da revisão visual e da publicação autorizadas pelo usuário. Branch `codex/finance-ui-unification`, na cópia isolada `Gabio-finance-release`, partindo de `origin/main` em `d067e737b416873d2f7a51d1ce88b30114ff1197`, confirmado após fetch. A árvore original e o módulo de Tarefas foram preservados.

A navegação financeira fica visível em Casa e Meu financeiro e abre em Finanças. Resumo de contas, lançamentos, cadastros e planejamento são acessíveis diretamente. A visão de contas identifica seu escopo para não apresentar o ledger antigo como saldo bancário consolidado.

Títulos, valores e controles seguem a tipografia sans-serif do design system. Contas, categorias, lançamentos, orçamentos, recorrências e parcelamentos usam ações de adição com ícone; os cadastros e o planejamento abrem no mesmo componente de modal utilizado em Tarefas. Renomear e estornar também deixam de usar prompts do navegador. A revisão e a confirmação explícitas permanecem obrigatórias.

A revisão independente identificou e confirmou correções para preservar a chave da confirmação durante navegação e timeout, serializar preparações concorrentes e distinguir conflitos/expiração definitivos de respostas incertas. Não há alteração de migrations, RLS, permissões, integrações, escopos OAuth ou custos.

## Validação local

Dados exclusivamente sintéticos; relógio do navegador fixado na data das fixtures. Nenhum dado pessoal dos prints foi copiado para fixtures, logs ou documentação.

- Playwright/Chrome: 360 × 800 primeiro, depois 768 × 1024, 1366 × 768 e 1920 × 1080; navegação visível, cinco modais de cadastros/planejamento, foco e Escape, rateio, acerto, financeiro pessoal, exportação, correção, caixa e backup em Ajustes.
- Axe: WCAG 2 A/AA nas telas e diálogos exercitados, sem violações finais.
- Texto ampliado a 200%, ausência de overflow horizontal e fallback de transparência reduzida. Teclado móvel simulado via VisualViewport somente em 360 × 800.
- Inspeção visual dos registros nos quatro tamanhos, incluindo posição das ações de adição à direita dos títulos. Artefatos locais ignorados em `test-results/finance-sharing`.
- Revisão de segurança por agente distinto: sem bloqueadores restantes; 17 testes em três arquivos executados independentemente, além das verificações locais do implementador. As execuções possuem sobreposição e não são somadas.

Suíte web final: 215 testes em 27 arquivos aprovados. TypeScript web, ESLint, Prettier e build PWA com a edição financeira passaram. O build conserva o aviso conhecido de chunk maior que 500 kB. Não foi feito teste em aparelho físico nem com leitor de tela real. A verificação de produção será pública e anônima; não representa execução dos fluxos financeiros com uma conta real.

## Publicação

A [PR 5](https://github.com/Fabio-Matos1303/gabio/pull/5) foi integrada após `application`, `database-security` e `Workers Builds: gabio` aprovados para o commit `09731e65ac13d59d9d2687ea47996c6fc6c4b07a`; `Supabase Preview` foi dispensado nesse commit. O [CI da PR](https://github.com/Fabio-Matos1303/gabio/actions/runs/46637538840) executou `pnpm verify`, a checagem Deno e os testes do banco isolado.

Commit publicado na `main`: `f6f73f04ec3020dd198a5730b023ca1f74eba1e3`. O Cloudflare concluiu o build de produção do commit enviado. A cópia isolada avançou por fast-forward para o merge, preservando a árvore original.

URL: [Gabio em produção](https://gabio.fabiosmo123.workers.dev). `/version.json` confirmou `finance-ui-2026.12.01.1`, escopo `household-personal-finance`, em 2026-12-01.

Responderam HTTP 200: `/`, `/version.json`, `/manifest.webmanifest`, `/sw.js`, `/registerSW.js`, `/assets/index-rbryW5wn.js` e `/assets/index-BwW61fTn.css`. O bundle contém a versão nova, a navegação financeira visível, a RPC financeira e `list_tasks_page_v4` preservada.

Chrome em contexto anônimo novo abriu `/#financas`, exibiu “Entrar no Gabio”, confirmou a versão pública e registrou zero erros de página. Nenhum usuário real foi autenticado e nenhuma operação financeira foi executada em produção.

O CI pós-merge aprovou a aplicação e o Cloudflare. Sua primeira tentativa de `database-security` falhou antes dos testes ao iniciar o ambiente Docker (`54322` ocupada). A repetição concluiu `supabase start` e `supabase test db` com sucesso. `application` e `database-security` estão aprovados no [CI pós-merge](https://github.com/Fabio-Matos1303/gabio/actions/runs/46638152292).

Este registro final é enviado em commit posterior ao deploy, conforme o fluxo de entrega do projeto.

## Padrão de modais em todo o sistema — versão 2

Em 2026-12-01, o usuário confirmou o modal de detalhes de Tarefas como referência visual para todo o sistema e solicitou reavaliação dos modais financeiros. O padrão foi registrado no `AGENTS.md`, no design system e nas diretrizes responsivas. Os documentos apontam os componentes e estilos de Tarefas como fonte, sem copiar dados pessoais dos prints.

Versão preparada: `finance-ui-2026.12.01.2`. Branch `codex/finance-modal-footer`, a partir da main remota `a202f0b94a2ff0c731e31b1b8000446cf67044b7`, confirmada após fetch.

O estilo comum `dialog-pattern.css` unifica superfície de vidro, backdrop, fechamento “×” sem caixa com alvo de 44 px, ações transparentes alinhadas à direita e entrada responsiva com movimento reduzido. Folha inferior no mobile; formulários centrais de até 600 px e detalhes de até 900 px no desktop. O fundo não rola enquanto um diálogo financeiro está aberto. A correção remove também o padding de rodapé duplicado, preservando a área segura inferior.

Foram revistos cadastros, planejamento, pesquisa, filtros, despesas da casa, acertos, divisão padrão, financeiro pessoal, detalhes, revisões, correções e conciliação de caixa. Os quatro controladores financeiros existentes preservam refs, callbacks e travas de confirmação/resultado incerto; mudam apenas sua apresentação e os nomes acessíveis do fechamento permanecem disponíveis. Não há mudanças de banco, permissões, integrações ou custos.

Validações: 215 testes web em 27 arquivos aprovados, TypeScript web, ESLint, Prettier e build PWA. Revisão independente: 44 testes em seis arquivos, sem bloqueadores (execuções sobrepostas, não somadas). QA sintética de Finanças e Tarefas aprovada em 360 × 800 primeiro, seguida de 768 × 1024, 1366 × 768 e 1920 × 1080; inspeção visual das superfícies, ações e fechamento. Confirmadas geometricamente largura dos detalhes e área de toque do fechamento. Foco/Escape, texto a 200%, ausência de overflow e fallback de transparência reduzida também exercitados.

Axe não reportou violações nas execuções; em Tarefas, algumas verificações de contraste ficaram como `incomplete` no relatório e não equivalem a certificação automática. A QA existente de Tarefas passou a aceitar as serializações CSS `flex-end` e `flow-end`; continua verificando geometricamente o alinhamento real dos botões. Não foram criados testes unitários que espelhem CSS. Sem aparelho físico, leitor de tela real ou autenticação de usuário real em produção.

Publicação suspensa por orientação do usuário em 2026-12-01: acumular a série de ajustes e publicar o conjunto somente após ele indicar o término da revisão. A PR 6 permanece sem integração. Produção verificada ainda em `finance-ui-2026.12.01.1`, main `a202f0b94a2ff0c731e31b1b8000446cf67044b7`. A versão 2 é trabalho preparado e não deve ser declarada publicada.

Exemplo adicional recebido durante a revisão: “Nova despesa da casa”. Conferidos fundo, fechamento, campos e ação principal; ajustados também o estilo dos campos ao de Tarefas e as margens do texto de ajuda no formulário. Incluído no lote sem integração ou publicação.

Ajuste adicional do lote: cabeçalhos financeiros e de Tarefas compartilham os tokens de título medidos no navegador (32 px/650/-0.04 em) e o recuo superior de gestão de 16 px. As ações de criação de lançamento no resumo/lista e de despesa pessoal ficam no cabeçalho; a ação de receita permanece ao lado do seu título de seção, com “+” e nome acessível. Mantidos callbacks e guardas; nenhuma publicação solicitada. Totais financeiros passam a compartilhar peso e tamanho.

Validação desta extensão: 72 testes em quatro arquivos aprovados, TypeScript web e ESLint aprovados; revisão independente com 16 testes sobrepostos e sem bloqueadores. QA financeira completa passou nos quatro viewports. Verificação adicional no App sintético completo comparou posição, família, tamanho, peso e espaçamento dos títulos entre Tarefas e Finanças; resumo e lista mantêm a ação de criação nas mesmas coordenadas. Casa e Meu financeiro também usam o cabeçalho para a despesa; Receita permanece no título da sua seção. Relatório local ignorado: `test-results/finance-sharing/heading-alignment-report.json`. Conferência visual dos quatro tamanhos realizada; não houve publicação.

Ajuste do lote para apresentação de informações: título, exportações, registros e estado vazio de Lançamentos passam a compor uma única superfície, seguindo a organização de Cadastros. Removido o card interno duplicado da lista; padronizados espaçamentos e estados vazios de contas, categorias e planejamento. Callback e seleção de dados da exportação preservados. Adicionada uma linha exclusivamente sintética à prévia para conferir o estado preenchido, além do vazio disponível no App sintético. Publicação continua suspensa.

Validação do agrupamento: 10 testes de FinancePanel e exportação aprovados, TypeScript web e ESLint aprovados. QA de lista vazia e preenchida nos quatro viewports, sem overflow ou violações axe; exportação desabilitada no vazio e disponível com dados sintéticos. Inspeção visual realizada; linhas usam divisores, sem cards internos, e datas na tela usam dd/mm/aaaa sem alterar datas ISO exportadas. Revisão independente do agrupamento confirmou ausência de mudanças nos dados selecionados, exportação, estorno ou confirmação; não executou testes próprios. Artefatos locais ignorados em `test-results/finance-sharing/section-grouping-report.json`. Nenhuma publicação.

## Importação por modelo e ação única de exportação — lote pendente

Solicitação adicional do usuário em 2026-12-01: unificar os botões JSON/CSV num ícone de exportação e oferecer importação por modelo. Implementado ícone com escolha explícita do formato e ícone de importação, com modelo CSV somente de cabeçalho, sem registros de exemplo. Modelo, limites e protocolo constam no [ADR 025](../architecture/decisions/025-reviewed-finance-csv-import.md).

O cliente valida até 50 registros/256 KiB, valores exatos em centavos, datas e categorias. Conta é escolhida no aplicativo; visibilidade vem da conta. Nenhum registro é confirmado ao selecionar o arquivo: todas as propostas são revisadas antes do consentimento e da confirmação sequencial. Referências geram IDs estáveis por conta; o receipt existente é escopado ao usuário. A interface explicita que contas compartilhadas devem ter um responsável pela importação do mesmo arquivo, sem prometer deduplicação entre moradores.

Testes novos exercitaram leitura/limites do CSV, moeda/datas/categorias, consentimento, IDs estáveis, reimportação, resposta divergente, expiração, conexão offline, clique duplo, confirmação parcial e troca de rota/hash. A revisão independente estática final confirmou resolução da trava de navegação e manutenção da proposta incerta; não executou novamente os testes nem a validação local real.

A API local real foi exercitada apenas com o usuário e a residência sintéticos de desenvolvimento: dois registros de exemplo privados foram criados; a mesma importação retornou replay sem novas cópias (contagem 0 → 2, flags false/false/true/true). Conteúdo alterado com a mesma referência foi rejeitado e a contagem permaneceu 2. Os dois registros sintéticos permanecem na base local. Não houve leitura ou escrita em dados financeiros de produção, nova migration ou mudança de permissões.

QA browser: exportação por um ícone com escolha CSV/JSON; download do modelo só com cabeçalho; arquivo inválido rejeitado; revisão, consentimento, confirmação e replay nos quatro viewports. Nenhuma cópia adicional na reimportação e nenhuma violação axe nos estados exercitados. Artefatos sintéticos locais em `test-results/finance-import`.

Publicação continua suspensa. Os ajustes locais posteriores ao commit `d642e1a` ainda precisam ser agrupados, enviados e refletidos no título/descrição final da PR 6 quando o usuário encerrar a revisão. Não integrar a PR nem publicar sem essa indicação.

Validação final deste ajuste: 238 testes web em 29 arquivos aprovados, incluindo 23 testes novos em dois arquivos (contagens sobrepostas). ESLint do repositório, TypeScript web, Prettier, diff sem erros de whitespace e build PWA aprovados. O build mantém o aviso de bundle JavaScript acima de 500 kB. A QA da importação foi repetida após compactar as instruções do modelo em um disclosure: quatro viewports aprovados e zero violações axe nos estados exercitados; o mobile compacto foi inspecionado visualmente com ações acessíveis no rodapé. Não houve publicação, teste em aparelho físico ou leitor de tela real.

## Autorização de publicação do conjunto

Em 2026-12-01, após a série de ajustes, o usuário solicitou explicitamente subir para produção. A suspensão anterior foi encerrada. Publicar o conjunto da versão finance-ui-2026.12.01.2, incluindo padronização de modais, tipografia, ações e listas, exportação por ícone e importação CSV revisada. Fetch confirmou origin/main ainda em a202f0b94a2ff0c731e31b1b8000446cf67044b7, base da cópia isolada. Verificações de produção e commit final de entrega serão registrados após o deploy.

## Publicação verificada da versão 2

Publicação autorizada e realizada em 2026-12-01. A [PR 6](https://github.com/Fabio-Matos1303/gabio/pull/6) foi integrada após aprovação de application, database-security e Workers Builds: gabio para o commit c319f9e5654a86b4eda9a72b041cd60730a7baf7. [CI da PR](https://github.com/Fabio-Matos1303/gabio/actions/runs/46668945557). Supabase Preview foi dispensado na PR.

Commit da aplicação publicado em main: 4010563e56317d8bc492a8cdb356689e2bc7a4a4. Cloudflare e Supabase Preview concluíram com sucesso. [CI pós-integração](https://github.com/Fabio-Matos1303/gabio/actions/runs/46669414483): application aprovado; database-security aprovado após repetir a inicialização do ambiente isolado. A primeira tentativa falhou antes dos testes por limite de download do registry e conflito na porta 54322; nenhuma migration ou permissão foi alterada para contornar a falha.

URL verificada: https://gabio.fabiosmo123.workers.dev/#financas. A resposta pública de /version.json confirmou finance-ui-2026.12.01.2, escopo household-personal-finance. HTTP 200 confirmado em /, /version.json, /manifest.webmanifest, /sw.js, /registerSW.js, /assets/index-CRuLlW9O.js e /assets/index-Bd638Glr.css. O bundle publicado contém a versão nova, ações de importar/exportar e list_tasks_page_v4 preservada.

Chrome em contexto anônimo novo, viewport 360 × 800: a rota financeira exibiu Entrar no Gabio e registrou zero erros de página. A checagem inicial tentou o Chromium empacotado indisponível e foi repetida com o Chrome instalado, com sucesso. Não houve autenticação com conta real nem gravação financeira em produção. Fluxos financeiros foram validados previamente com dados sintéticos locais, incluindo revisão, confirmação e replay da importação; os quatro viewports e as limitações de acessibilidade estão registrados acima.

A cópia isolada avançou por fast-forward para o commit integrado; a árvore original foi preservada. Este registro final será enviado em commit posterior ao deploy, sem alterações adicionais de aplicação.
