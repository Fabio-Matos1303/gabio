# Integração local do financeiro pessoal

Data: 2026-11-28. Status: implementada e validada localmente, pendente de publicação. Complementa o [primeiro incremento compartilhado](finance-sharing-development.md) e segue o [ADR 020](../architecture/decisions/020-personal-finance-projection.md).

## Comportamento implementado

Meu financeiro reúne receitas privadas, despesas privadas e somente a participação do usuário nas compras da casa. Resultado mensal é receita menos essas duas despesas. Acertos permanecem no saldo entre pessoas e não entram como receita ou despesa. Contas compartilhadas do histórico anterior não são atribuídas automaticamente a uma pessoa.

O usuário pode criar conta privada, registrar receita ou despesa pessoal, categorizar, consultar detalhes e estornar seus registros sem sair da nova visão. Todas as mutações usam o gateway M3 com revisão e confirmação por hash. A tela mantém a mesma confirmação em caso de resultado incerto; expiração ou conflito autoritativo exige nova revisão.

A lista reúne lançamentos privados e cotas compartilhadas, com filtro por receita/despesa e busca por descrição. Os filtros alteram a lista e mantêm os totais mensais, conforme mensagem na interface. O detalhe de uma cota direciona sua gestão à Casa; não pode estorná-la como despesa privada.

O hub utiliza os mesmos cálculos pessoais nos seis meses do gráfico. Valores financeiros usam inteiros; apenas proporções visuais usam números. Ajustes líquidos negativos de estorno são identificados em texto, sem barra positiva. Voltar ao hub recarrega os indicadores e consultas antigas são descartadas.

## Relatório mensal

Exportar mês em JSON produz um relatório pessoal versionado com todos os lançamentos do mês, independentemente dos filtros da lista. Cada valor permanece em centavos como texto. A exportação exige ator, mês e token estáveis entre páginas, rejeita duplicatas e reconcilia os totais com os registros usando `BigInt`. O limite é 10 mil registros; uma alteração durante a leitura interrompe a geração, sem baixar arquivo parcial.

Trocar de tela, usuário ou residência invalida o download e impede novas consultas da exportação antiga. Durante confirmação em envio ou com resultado incerto, o controlador conserva a operação somente em memória na mesma sessão e residência: oculta o diálogo ao sair e retoma a mesma verificação ao voltar, antes de permitir novo comando. Uma troca de sessão ou residência desmonta esse controlador. O arquivo contém somente dados autorizados ao solicitante, incluindo seus dados privados. O relatório não é um backup restaurável do ledger; restauração e exportação compartilhada completa continuam pendentes.

## Banco e datas

- `20261128232336_personal_finance_overview.sql`: adiciona somente a RPC `read_personal_finance` e índice para consultas privadas por residência, proprietário e data. Não cria tabelas nem altera visibilidade de dados existentes.
- `20261128233855_finance_household_dates.sql`: configura o fuso `America/Bahia` na função do gateway M3 para datas implícitas de estorno, alinhando a data civil à residência. Não modifica eventos históricos nem permissões.

A projeção valida a consulta, deriva ator e residência da sessão e aplica verificações explícitas de propriedade em transações, contas, categorias e cotas. O token de paginação contém somente informações autorizadas; alteração privada do outro membro não muda o token nem o resultado pessoal.

Previsões futuras não entram no realizado. Cancelar antes da data uma previsão do ledger anterior compensa a previsão na própria data futura, evitando despesa negativa realizada prematuramente. Estornar uma despesa já ocorrida em mês anterior afeta o mês da correção, preservando o histórico.

## Validação executada

Todos os dados são sintéticos. As duas migrations novas foram aplicadas somente no container isolado `gabio-finance-qa`, com PostgreSQL 17. As limitações do bootstrap de Auth desse container estão registradas no primeiro incremento; ele não representa um stack completo de Auth e PostgREST.

| Verificação                       | Resultado                                                                                                 |
| --------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `pnpm test`                       | 229 testes passaram: 37 contratos, 30 domínio, 5 roteador e 157 web                                       |
| PostgreSQL e pgTAP                | 522 verificações passaram em 18 arquivos, incluindo 54 novas da visão pessoal e toda a regressão anterior |
| Typecheck                         | Todos os pacotes passaram                                                                                 |
| ESLint e Prettier                 | Arquivos desta evolução passaram                                                                          |
| Build da PWA                      | Passou; permanece o aviso de chunk JavaScript acima de 500 kB                                             |
| Revisão independente de segurança | Sem bloqueadores nos caminhos examinados; revisor também executou testes focados de relatório e hub       |

Os testes novos cobrem isolamento entre membros e residências, ausência de conta conjunta legada na soma pessoal, invariância do token diante de criação e estorno privados do outro membro, estornos de receita e despesa, cancelamento futuro, correção de mês anterior, paginação, filtros, resultado incerto, precisão monetária e consistência do relatório.

### Avaliação da interface

A prévia sintética passou primeiro em 360 × 800 e depois em 768 × 1024, 1366 × 768 e 1920 × 1080. Foram exercitados Casa, acerto, Meu financeiro, registro de despesa pessoal, revisão, download efetivo do relatório e retorno ao hub. As capturas pessoais foram inspecionadas nos quatro tamanhos; também foram inspecionadas a revisão e a tela inicial compactas.

- Ausência de rolagem horizontal nos tamanhos de referência.
- Regras WCAG 2 A/AA do axe nos resumos e nas revisões financeiras; não equivale a auditoria completa de acessibilidade.
- Foco e Escape no diálogo nativo; estados de falha e recuperação nos testes de interface.
- Texto com fonte base ampliada a 200%, sem rolagem horizontal. Esse ensaio não equivale a zoom nativo de navegador.
- Emulação de `prefers-reduced-transparency` com superfície opaca e blur desativado.
- Simulação de `VisualViewport` de 380 px no mobile compacto para verificar o ajuste do diálogo ao teclado. Não foi usado aparelho físico.

Ficam sem validação nesta rodada leitor de tela real, teclado virtual em aparelho físico e browser sem suporte a `backdrop-filter`. A prévia usa adaptador sintético em memória; as operações de banco foram verificadas separadamente no PostgreSQL isolado com dados sintéticos.

Evidências locais: `test-results/finance-sharing/report.json`, capturas `*-personal.png`, `*-personal-review.png`, `*-home.png` e relatórios mensais sintéticos `*-personal-month.json`.

## Pendências mantidas

As [correções atômicas, vínculos de conta e conciliação](finance-amendments-development.md), o [backup compartilhado com restauração isolada](finance-backup-development.md) e as [preferências individuais e consultas da Casa](finance-household-development.md) foram implementados e verificados localmente nos incrementos seguintes. Em 2026-11-30, o usuário retirou conversão de histórico e divergências desta etapa. Orçamentos integrados, recorrências, parcelas previstas e compras por itens seguem nas etapas seguintes da especificação. Homologação integrada e publicação continuam pendentes.

Ainda é necessário ensaiar a PWA com Auth e PostgREST reais em homologação autorizada. A nova consulta e seus grants não foram aplicados em ambiente compartilhado ou em produção.

## Publicação

Não houve commit, push ou deploy nesta rodada. As alterações locais anteriores foram preservadas. A publicação permanece pendente de autorização humana para deploy e aplicação das migrations/grants, conforme [AGENTS.md](../../AGENTS.md).

Antes de publicar, partir da versão remota atual em cópia isolada, transportar apenas a entrega, executar checks, fazer commit/push, publicar o commit enviado, verificar versão e disponibilidade na URL de produção e fazer commit/push do registro final. A evolução ainda não está concluída em produção.
