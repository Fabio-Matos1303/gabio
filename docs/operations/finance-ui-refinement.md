# Refinamento visual do financeiro

Data: 2026-11-30. Status: implementado e verificado localmente; produção pendente de autorização.

## Pedido e resultado

O print enviado pelo usuário mostrava o formulário de filtros expandido ocupando mais espaço que os lançamentos. A imagem foi inspecionada junto ao design system, às diretrizes responsivas e ao código do módulo de Tarefas. O pedido autorizou refinar controles e hierarquia e mover o backup para Ajustes.

- Busca e filtros agora usam ícones da mesma família de Tarefas, com nomes acessíveis, indicação de busca e contador de seleções.
- `FinanceHouseholdFilters` reutiliza `TaskCardDialog`, seus campos e ações, ciclo de foco, Escape e movimento reduzido. O rascunho só é aplicado ao confirmar; cancelar preserva a consulta. Chips removem seleções individualmente, sem apagar outros filtros.
- Navegação Casa/Meu financeiro e mês ficam em uma barra compacta. Resumos da Casa ficam lado a lado no mobile; registrar despesa está no cabeçalho. Divisão padrão passa a uma linha contextual com ação acessível, sem outro cartão alto.
- O backup foi removido de Finanças e inserido em Ajustes, somente no modo completo. Seu controlador recebe a atividade da rota e descarta downloads que retornam após sair. O cartão tem tipografia de sistema e botão neutro/verde, corrigindo estilos serifados e alaranjados herdados dos Ajustes antigos.
- A prévia sintética também reconhece Ajustes, permitindo conferir o mesmo componente de backup. O aplicativo integrado continua em `http://127.0.0.1:5173/#financas`; a prévia é separada, em `5187`.

Não houve mudança de SQL, permissões, contratos financeiros ou operações econômicas. Consultas, cursor, autorização e propostas/recibos continuam nos gateways existentes. Alterações anteriores da árvore foram preservadas.

## Verificações executadas

Todos os exemplos e contas utilizados são fictícios.

| Verificação                                                | Resultado                                                                                                                                                                                                             |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Controles, painel compartilhado e exportação               | 19 testes passaram em três arquivos                                                                                                                                                                                   |
| Novos filtros e App/Ajustes                                | 47 testes passaram em dois arquivos, incluindo modo de tarefas sem backup financeiro                                                                                                                                  |
| Filtros, painel pessoal, correções e diálogo compartilhado | 32 testes passaram em cinco arquivos; há sobreposição com os grupos anteriores                                                                                                                                        |
| Tipos e build                                              | Tipagem do workspace passou durante a implementação; build PWA final inclui `tsc -b` e Vite                                                                                                                           |
| Lint e formatação                                          | Conferidos nos arquivos alterados                                                                                                                                                                                     |
| Interface sintética                                        | Fluxos financeiros, busca/filtros, chips, preferência, exportações e backup em Ajustes passaram em 360 × 800, 768 × 1024, 1366 × 768 e 1920 × 1080                                                                    |
| Acessibilidade automatizada                                | Axe WCAG 2 A/AA, foco dos diálogos, fonte ampliada, transparência reduzida e ausência de overflow passaram; teclado móvel simulado no compacto                                                                        |
| Ajustes após correção de CSS                               | Tipografia do cartão em 20 px sans-serif, axe e overflow passaram nos quatro viewports                                                                                                                                |
| Aplicativo integrado                                       | Login fictício, filtros reais no Supabase local e download válido do backup em Ajustes passaram em 360 × 800; o arquivo tinha os três eventos sintéticos esperados                                                    |
| Revisão independente                                       | Leitura estática de cancelamento, geração de exportação, guard de modo e separação rascunho/aplicado sem bloqueador inicial; recomendação de `name="search"` para foco aplicada. Testes executados pelo implementador |

Capturas finais de visão geral foram inspecionadas nos quatro tamanhos; diálogo compacto, cartão de backup e tela integrada compacta também foram inspecionados. Evidências ignoradas pelo Git: `test-results/finance-sharing/*-overview.png`, `*-filters.png`, `*-filter-dialog.png`, `*-backup-settings.png`, `report.json` e `test-results/finance-refinement/local-*.png`.

Na validação, o ensaio antigo de foco selecionava o primeiro diálogo do DOM, que agora pode estar fechado. Foi corrigido para verificar o diálogo aberto. Opções `exact` incompatíveis com o tipo de `getByRole` nos testes foram removidas antes do build final. Estilos herdados dos Ajustes exigiram seletores específicos do novo cartão; a tipografia foi conferida no navegador.

Não foi executada novamente a suíte completa de banco ou de contratos, pois esta entrega não muda essas camadas. Não foram feitos testes com aparelho físico ou leitor de tela real. A suíte web completa não foi repetida nesta rodada; foram executados os grupos direcionados acima. Permanecem os avisos conhecidos de `scrollTo` não implementado no jsdom e chunk JavaScript maior que 500 kB no build.

## Publicação

Não houve commit, push ou deploy. A versão está disponível nos servidores locais já ativos. Produção segue pendente de autorização humana e do fluxo de entrega definido em `AGENTS.md`.
