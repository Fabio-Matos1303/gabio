# Desenvolvimento inicial do financeiro compartilhado

Data: 2026-11-28. Status: incremento local em desenvolvimento, pendente de produção. Referências: [especificação](../product/finance-module-spec.md) e [ADR 019](../architecture/decisions/019-shared-finance-events.md).

## Funcionalidades implementadas neste incremento

- Registro de compra compartilhada paga pelo usuário autenticado, com categoria compartilhada opcional.
- Divisão igualitária, percentual ou por valores, com centavos exatos e desempate estável.
- Resumo mensal de custo da casa e participação individual, histórico paginado e detalhe do rateio.
- Saldo acumulado entre pessoas, independente do filtro mensal.
- Acerto parcial ou total registrado pelo remetente, limitado à dívida atual e à dívida na data informada.
- Estorno pelo autor, sem exclusão do histórico e sem estorno de estorno.
- Preparação e revisão com hash, categoria, destinatário, cotas e impacto no saldo; confirmação idempotente e serializada por residência.
- Verificação da mesma confirmação após timeout, sem criar novo comando enquanto o resultado for incerto.
- Ledger independente com RLS e auditoria, sem vínculo com conta privada ou lançamento duplicado no financeiro anterior.

Os métodos opcionais no `AppGateway` mantêm compatibilidade com adaptadores antigos. O adaptador Supabase inclui as novas RPCs. No modo completo, Finanças abre o fluxo compartilhado; Contas e histórico anterior dá acesso à implementação M3. O modo exclusivo de tarefas continua sem expor Finanças.

## Arquivos da implementação

| Área             | Arquivos                                                                                                                     |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Contratos        | `packages/contracts/src/finance-sharing.ts` e export no `index.ts`                                                           |
| Cálculo          | `packages/domain/src/finance-sharing.ts` e export no `index.ts`                                                              |
| Banco            | `supabase/migrations/20261128224213_household_finance_sharing.sql`                                                           |
| PWA              | `FinanceSharingPanel.tsx`, integração no `FinancePanel.tsx`, `finance-sharing.css` e `finance-format.ts`                     |
| Adaptadores      | Métodos de leitura, preparação e confirmação em `app-gateway.ts` e `supabase-gateway.ts`                                     |
| Testes           | Contratos, domínio, `FinanceSharingPanel.test.tsx`, `supabase/tests/finance_sharing.test.sql` e scripts de concorrência e QA |
| Prévia sintética | `scripts/finance-preview`                                                                                                    |

## Verificações executadas

Todos os registros de teste são sintéticos. A migration foi aplicada apenas no container isolado `gabio-finance-qa`, criado para esta validação, usando PostgreSQL 17 da imagem Supabase já disponível no host. As migrations existentes foram aplicadas em ordem antes da nova migration.

O banco isolado da imagem possui a versão inicial de `auth.users`; para executar a regressão existente, foi acrescentada somente nesse container a coluna de fixture `email_confirmed_at`. Isso não modifica migrations do projeto e não equivale a validar o stack completo de Auth e PostgREST.

| Verificação                                         | Resultado                                                                                                                                                                                |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm test`                                         | 207 testes passaram: 35 contratos, 30 domínio, 5 roteador e 137 web                                                                                                                      |
| Fluxos novos da interface                           | 7 testes passaram, incluindo timeout, conflito, confirmação única e resposta atrasada de outro mês                                                                                       |
| Regressão SQL em PostgreSQL                         | 468 verificações passaram em 17 arquivos, incluindo 45 novas do financeiro compartilhado e 53 do M3                                                                                      |
| `node scripts/test-finance-sharing-concurrency.cjs` | Confirmar duas vezes gera um registro e um replay; apenas um acerto concorrente vence a revisão; recibo permanece recuperável após expiração; chave reutilizada com outro conteúdo falha |
| Typecheck                                           | Todos os pacotes passaram                                                                                                                                                                |
| ESLint e Prettier                                   | Arquivos da entrega passaram                                                                                                                                                             |
| Build da PWA                                        | Passou; Vite mantém aviso de chunk JavaScript acima de 500 kB                                                                                                                            |
| Revisão independente de segurança                   | Sem bloqueadores nos caminhos revisados após correções; revisão principalmente estática, com reprodução direta da validação de dinheiro                                                  |

A suíte SQL foi executada antes de considerar a massa persistente do ensaio concorrente. O teste legado M3 conta globalmente ações `finance.%`; registros sintéticos deixados pelo script de concorrência precisam estar em outro banco ou ser isolados antes de repetir essa regressão. A validação desta rodada separou esses registros da contagem, apenas no container sintético. Nenhum dado do aplicativo em uso foi acessado ou alterado.

### Interface e acessibilidade

Chrome headless com prévia local e requisições externas bloqueadas: 360 × 800 primeiro, depois 768 × 1024, 1366 × 768 e 1920 × 1080. Foram verificados resumo, formulário, revisão percentual e acerto; ausência de rolagem horizontal; foco no diálogo nativo e retorno por Escape; e regras WCAG 2 A/AA do axe no resumo e na revisão. As capturas foram inspecionadas visualmente nos quatro tamanhos.

O visual usa fundo creme liso, seções discretas em vidro, tokens existentes, títulos funcionais e ilha global sem novos destinos. A folha usa o limite de altura do viewport visível; o aplicativo já fornece o ajuste de teclado. Este incremento não foi testado com teclado físico de celular, leitor de tela real ou zoom de texto. Preferências de redução de movimento foram usadas no ensaio; o fallback opaco e transparência reduzida estão definidos em CSS, mas ainda não foram exercitados neste ensaio.

Evidências locais: `test-results/finance-sharing/report.json` e capturas `*-overview.png` e `*-review.png`. Essas evidências contêm somente dados de exemplo.

## Como executar a prévia

```powershell
pnpm --filter @gabio/web exec vite ../../scripts/finance-preview --host 127.0.0.1 --port 5187
```

A prévia usa um adaptador sintético em memória para avaliação da interface, sem credenciais e sem persistência. O comportamento transacional foi validado separadamente pelos testes PostgreSQL; não afirmar que a prévia está conectada ao banco.

Para QA automatizado, `scripts/qa-finance-sharing.cjs` aceita `GABIO_PLAYWRIGHT_MODULE` e `GABIO_AXE_MODULE` apontando para instalações locais dessas ferramentas. Não foram adicionadas dependências ou custos ao projeto.

## Pendências para completar a primeira etapa

A [integração pessoal e o relatório mensal](finance-personal-development.md) foram implementados e validados localmente no segundo incremento. Meu financeiro reúne receitas, despesas privadas e participações compartilhadas. Permanecem as pendências abaixo.

As [correções atômicas, contas privadas e conciliação](finance-amendments-development.md) também foram implementadas e verificadas localmente. O histórico de pagamentos separado mantém a compatibilidade com leituras anteriores.

- Fluxo real da PWA com Auth e PostgREST em ambiente de homologação autorizado; ensaio adicional de acessibilidade, texto ampliado e teclado móvel.

Atualização em 2026-11-30: [backup compartilhado JSON v2 e restauração isolada](finance-backup-development.md) implementados e validados localmente. O usuário retirou conversão de histórico anterior e divergências do escopo desta etapa. O relatório mensal pessoal permanece separado do backup compartilhado.

As [preferências individuais, filtros da Casa e paginação por cursor](finance-household-development.md) também foram implementadas e validadas localmente. Meu financeiro conserva sua busca por descrição e filtro por tipo.

Planejamento, recorrências e parcelas previstas pertencem à segunda etapa da especificação; compras com itens e entrada natural pertencem à terceira. Nenhuma dessas capacidades é apresentada como concluída.

## Publicação

Não houve aplicação de migration em ambiente compartilhado, alteração de permissões de produção, commit, push ou deploy nesta rodada. A árvore já continha trabalhos locais alheios; essas alterações foram preservadas. Antes de publicar, preparar uma cópia isolada a partir da versão remota atual e levar somente os arquivos e trechos desta entrega.

O [AGENTS.md](../../AGENTS.md) exige aprovação humana para deploy e mudança de permissões. A solicitação atual autoriza iniciar o desenvolvimento. A publicação permanece pendente de autorização e deve incluir revisão da migration/grants, commit e push, checks, versão e disponibilidade na URL de produção e commit/push do registro final. O incremento não está concluído em produção.
