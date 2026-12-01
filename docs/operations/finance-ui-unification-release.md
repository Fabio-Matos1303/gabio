# Revisão de interface financeira

Data: 2026-12-01. Versão preparada: `finance-ui-2026.12.01.1`.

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

Suíte web final: 215 testes em 27 arquivos aprovados. TypeScript web, ESLint, Prettier e build PWA com a edição financeira passaram. O build conserva o aviso conhecido de chunk maior que 500 kB. Os checks remotos serão registrados após sua conclusão. Não foi feito teste em aparelho físico nem com leitor de tela real. A verificação de produção será pública e anônima; não representa execução dos fluxos financeiros com uma conta real.

## Publicação

Pendente de commit, push, checks, publicação e verificação da versão na URL de produção.
