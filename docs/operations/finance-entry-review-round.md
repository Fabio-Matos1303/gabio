# Rodada de ajustes do lançamento financeiro

Data: 2026-12-01. Status: implementação local; publicação suspensa por orientação explícita do usuário até encerrar esta rodada. Branch `codex/finance-entry-refinement`, na cópia isolada `Gabio-finance-release`, a partir do registro de entrega `86a2ce5691bd911416434ffa68535c9fae293524`.

## Alterações

O formulário Novo lançamento passa a usar seleção compacta de Receita/Despesa, valor em destaque e data em linha, descrição com largura total e Conta/Categoria lado a lado a partir de 480 px. No mobile compacto, Conta e Categoria ficam empilhadas. A superfície, fechamento e ações continuam no padrão compartilhado de Tarefas.

O “+” ao lado de Categoria abre seu cadastro no mesmo diálogo, preservando o rascunho controlado em memória. Categoria herda finalidade e privacidade da conta/tipo escolhidos. Após revisão e confirmação explícita, o recibo é validado por schema, commandId/hash e recurso único; a categoria confirmada é selecionada após atualizar a leitura. Voltar ao lançamento não grava o cadastro. Categorias incompatíveis com tipo ou privacidade são filtradas.

O rascunho resiste a troca de rota, resposta enquanto oculto e recriação da camada visual após hashchange durante confirmação incerta. O mesmo identificador/proposta é mantido para verificar uma resposta incerta. Nenhuma persistência local do rascunho, mudança de banco, RLS, permissões ou publicação. Criar a categoria é uma operação própria: cancelar o lançamento depois não apaga uma categoria já confirmada.

## Validação

QA em Chrome com dados exclusivamente sintéticos: 360 × 800 primeiro, 768 × 1024, 1366 × 768 e 1920 × 1080. Cadastro de categoria, retorno sem gravação, revisão e confirmação, seleção automática e preservação de conta/valor/descrição/data. Nenhuma violação axe nos estados exercitados; nenhuma exceção de página ou overflow horizontal. Inspeção visual dos quatro viewports. Relatório local ignorado: `test-results/finance-entry/report.json`.

Revisão independente por agente distinto: sem bloqueadores restantes, nove testes de FinancePanel aprovados na execução independente (sobrepostos à suíte do implementador). Corrigidos os dois casos encontrados de preservação de rascunho e modal incerto. O revisor não executou navegador nem API.

Não foi feito teste com aparelho físico, leitor de tela real ou API financeira nesta rodada. Testes do fluxo usam gateway sintético, preservando o protocolo de comandos existente. Checks finais do implementador registrados após a execução.

Checks finais: 19 testes em dois arquivos aprovados (FinancePanel e FinanceImportDialog), incluindo recibo divergente, timeout/replay, retorno ao rascunho e sucesso enquanto a rota está oculta. TypeScript web, ESLint dos arquivos alterados, Prettier e diff sem erros de whitespace aprovados. Build web aprovado; conserva o aviso de bundle acima de 500 kB. Sem commit/push ou publicação desta rodada.

## Simplificação de salvamento solicitada nesta rodada

O usuário solicitou remover a revisão intermediária de todas as criações simples e impedir a propagação desse padrão para funcionalidades futuras; o print inclui renomear conta. Esta orientação substitui a revisão manual descrita na etapa anterior deste registro. A publicação permanece suspensa.

Contas, categorias (inclusive inline), lançamentos, orçamentos, recorrências, parcelamentos, despesas compartilhadas/pessoais, receitas, acertos e renomeações usam Salvar. Divisão padrão e vínculo da conta de pagamento também salvam diretamente. O cliente mantém prepare/confirm como duas chamadas internas sequenciais sob a mesma trava. Nenhuma confirmação é acionada por montagem ou efeito de rota. Proposta é retida antes de confirmar; timeout/offline após preparar oferece Verificar salvamento e reutiliza os mesmos IDs/hash. As interfaces simples não exibem UUIDs ou nomes internos de comandos.

Estorno, arquivamento, substituição/reconciliação do histórico e importação em lote preservam a revisão específica. Regra permanente registrada no AGENTS, no design system e no ADR-026; ADR-006 recebeu referência ao complemento. Não houve mudança de SQL, RLS, permissões ou produção.

Revisão independente estática dos cinco controladores: sem bloqueadores restantes após corrigir offline entre prepare e confirm. FinancePanel: 11 testes atuais executados independentemente com sucesso. Execuções intermediárias com seletores antigos falharam e foram substituídas pelos testes do novo fluxo; não contam como aprovação. A tentativa final de repetição de testes do revisor foi interrompida por limite da ferramenta; validação final do implementador registrada abaixo.

QA final de salvamento direto: `qa-finance-entry.cjs` confirmou criação inline de categoria e lançamento por um clique nos quatro viewports, sem revisão intermediária. `qa-finance-sharing.cjs` foi atualizado para o novo fluxo e aprovado nos mesmos quatro tamanhos, incluindo despesa da casa, acerto, despesa pessoal, divisão padrão e vínculo de pagamento, além de manter os testes de correção histórica. Texto a 200%, foco, fallback opaco e teclado simulado no mobile foram exercitados. Axe sem violações finais; o texto secundário dos lançamentos recentes foi ajustado para o token de contraste correto após a primeira execução apontar contraste insuficiente. Inspeção visual dos quatro tamanhos realizada. Nenhuma operação em banco real nesta rodada.

TypeScript web, ESLint do repositório e build PWA aprovados. Prettier final aprovado após formatar o teste de divisão padrão. O build conserva o aviso de bundle acima de 500 kB. A primeira suíte completa teve um seletor financeiro antigo e uma falha transitória de navegação em Tarefas; ambos os casos passaram na repetição de App (47 testes). A suíte completa final está sendo registrada após sua execução. Sem aparelho físico, leitor de tela real, commit/push ou publicação.

Suíte completa final aprovada: 243 testes em 29 arquivos, zero falhas. Relatório local ignorado em apps/web/test-results/direct-save-tests.json. Resultado combinado com os checks e a QA descritos acima encerra a validação local desta mudança; a entrega continua pendente de publicação, conforme orientação do usuário.

## Modais de planejamento com hierarquia de campos

O usuário enviou exemplos de recorrência, orçamento e parcelamento em 2026-12-01. Os três agora reutilizam os campos do lançamento: valor/limite em destaque, data ou mês agrupados quando há largura, descrição ampla, frequência/parcelas compactas e conta/categoria em contexto. O mês do orçamento ocupa a largura necessária no mobile para evitar cortar o ano. Tipo e visibilidade usam seleção compacta; recorrência e parcelamento herdam a privacidade da conta, enquanto orçamento conserva escolha explícita. Categorias são filtradas pelo tipo e privacidade; orçamento exige categoria. O “+” de categoria também atende planejamento e mantém o rascunho, incluindo mês, frequência e parcelas.

O salvamento direto continua sendo a única ação para criar. O trecho antigo dos campos foi removido do FinancePanel, sem criar outra variante visual. Design system atualizado com a regra de hierarquia em formulários. Não há mudança de backend, SQL, RLS, permissões, migrações ou publicação.

Validação: 15 testes focados de FinancePanel aprovados, incluindo os três payloads de planejamento, escopo privado, categoria obrigatória compatível e preservação de frequência/data/valor ao voltar de uma categoria. Esses testes se sobrepõem à suíte anterior; não foi repetida a suíte completa após esta alteração visual. TypeScript web e ESLint dos arquivos alterados aprovados. Build PWA aprovado, com o aviso conhecido de bundle acima de 500 kB.

Revisão independente estática dos dois componentes: sem bloqueadores; corrigido o texto da categoria do orçamento para não se referir a uma conta inexistente. Não foram executados testes próprios pelo revisor nesta extensão. QA sintética e inspeção visual nos quatro viewports, primeiro 360 × 800, e depois 768 × 1024, 1366 × 768 e 1920 × 1080; resultados finais no relatório local test-results/finance-entry/report.json. Sem aparelho físico, leitor de tela real ou API nesta rodada. Publicação continua suspensa até o usuário encerrar a rodada e autorizá-la.

## Adição dentro da lista de lançamentos

Por solicitação do usuário, o botão textual do cabeçalho foi removido na aba Lançamentos. A seção agora oferece os ícones na ordem importar, exportar e adicionar, com nome acessível Novo lançamento e alvo mínimo de 44 px. O atalho do resumo foi preservado. Mesmas guardas e callback de criação; revisão independente do wiring sem bloqueadores. Quinze testes de FinancePanel, TypeScript web, ESLint, Prettier e diff sem erros de whitespace aprovados. QA sintética e inspeção visual nos quatro viewports confirmaram ação única, ordem, abertura do modal, ausência de overflow e zero violações axe na seção. Relatório local ignorado: test-results/finance-entry/add-action-report.json. Sem nova execução da suíte completa, build ou API para este reposicionamento. Sem publicação.

## Ações de linha por ícones

O usuário especificou lápis e lixeira para substituir os textos Renomear e Arquivar em Contas e Categorias. Aplicados os ícones existentes da família, alvo de 44 px, título e nome acessível contextual. A lixeira mantém o arquivamento e sua confirmação; nenhum callback, ID, versão ou guarda foi alterado. Regra registrada no design system. Revisão independente do wiring sem bloqueadores. Quinze testes de FinancePanel, TypeScript web, ESLint, Prettier e whitespace aprovados. QA sintética e inspeção visual nos quatro viewports: ícones sem texto, nomes acessíveis, alvos de toque, abertura de renomeação e revisão de arquivamento, sem overflow ou violações axe. Relatório local ignorado: test-results/finance-entry/parameter-icons-report.json. Não foi repetida a suíte completa, o build ou a API para essa troca de apresentação. Sem publicação.

## Autorização de publicação

Em 2026-12-01 o usuário encerrou a suspensão ao solicitar explicitamente subir esta rodada para produção. Fetch confirmou main remota em 81b087b, incluindo entregas posteriores de Tarefas e scrollbars. Integrar essa versão antes da publicação, preservando as alterações remotas. A versão preparada desta rodada será finance-ui-2026.12.01.3. Commit, checks e disponibilidade finais serão registrados após deploy.


## Publicação verificada — finance-ui-2026.12.01.3

Rodada autorizada pelo usuário e publicada em 2026-12-01. A [PR 7](https://github.com/Fabio-Matos1303/gabio/pull/7) reuniu os refinamentos no commit 97934b8b8e0f5ea0c10eeeebf7e3d18b0d37b45e. Main remota 81b087be25d73d7bf11d66fe7d3ea9c023158b42 foi integrada antes do release, preservando entregas de Tarefas, checklist e scrollbars. A árvore original foi preservada.

[CI da PR](https://github.com/Fabio-Matos1303/gabio/actions/runs/46730489706): application, database-security e Workers Builds: gabio aprovados; Supabase Preview dispensado. pnpm verify completo e Deno check aprovados, incluindo os 29 arquivos de testes web e testes dos demais pacotes. TypeScript web, ESLint, Prettier e build PWA locais também aprovados após integrar a main. O build conserva o aviso de bundle acima de 500 kB.

QA financeira sintética repetida sobre a fonte integrada: 360 × 800 primeiro, 768 × 1024, 1366 × 768 e 1920 × 1080. Formulários de planejamento, categoria inline, salvamento direto, foco, texto a 200%, fallback opaco, teclado simulado no mobile e axe aprovados nos estados exercitados. Ícones e ação de adicionar foram conferidos nos quatro tamanhos na etapa anterior. Revisões de segurança independentes sem bloqueadores, conforme os registros acima. Não houve teste em aparelho físico, leitor de tela real ou escrita na API financeira nesta rodada.

Commit da aplicação publicado em main: cadbdd4ad8e5fdf5386eec9493b6b08d8e229c38. [CI pós-integração](https://github.com/Fabio-Matos1303/gabio/actions/runs/46730944951) aprovado, tanto application quanto database-security, sem necessidade de repetição. Cloudflare e Supabase Preview também aprovados.

URL verificada: https://gabio.fabiosmo123.workers.dev/#financas em 2026-12-01 às 16:53:05 America/Bahia (19:53:05 UTC). /version.json confirmou finance-ui-2026.12.01.3 e scope household-personal-finance. HTTP 200 em /, /version.json, /manifest.webmanifest, /sw.js, /registerSW.js, /assets/index-qYrFtrAD.js e /assets/index-DiOHNtFg.css. Bundle contém versão nova, salvamento direto, criação de categoria no planejamento e list_tasks_page_v4 preservada; CSS mantém os estilos de scrollbar herdados da main.

Chrome anônimo novo em 360 × 800 abriu a rota financeira, exibiu Entrar no Gabio e registrou zero erros de página. Não houve autenticação com conta real nem operação financeira em produção. Evidência sintética/pública local ignorada: test-results/finance-entry/production-release-3.json.

Este registro final e o status do ADR-026 são enviados em commit posterior ao deploy, sem mudança adicional de aplicação. A publicação desta rodada substitui sua suspensão anterior; os registros locais anteriores permanecem como histórico da revisão.
