# Detalhamento técnico do módulo financeiro

## Revisão simplificada de 2026-12-06

A revisão autorizada organiza a página em Contas da casa e Planejamento. Cadastros, histórico anterior e financeiro pessoal ficam em ações secundárias. O [ADR 027](../architecture/decisions/027-household-finance-workspace-and-planning.md) define as previsões separadas do realizado, pagamento atômico de ocorrências e orçamento mensal total. Preserva o salvamento direto do ADR-026 e os formulários já publicados. As descrições antigas de navegação abaixo são substituídas por essa decisão. Veja o [registro da entrega](../operations/finance-workspace-revision.md).

Data: 2026-11-28. Status: proposta para desenvolvimento. Esta especificação define a evolução do financeiro existente; não representa funcionalidade implementada ou publicação autorizada.

Desenvolvimento iniciado em 2026-11-28. O [registro do primeiro incremento](../operations/finance-sharing-development.md) identifica as funcionalidades locais, validações e pendências; a especificação completa continua sendo o escopo de referência.

Atualização de escopo em 2026-11-30: por orientação do usuário, conversão do histórico anterior e sinalização de divergências não serão desenvolvidas nesta etapa. As menções abaixo descrevem a proposta original; não são pendências autorizadas desta entrega. O histórico anterior permanece separado. Backup compartilhado e restauração isolada seguem o [ADR 022](../architecture/decisions/022-shared-finance-backup.md).

As [preferências individuais e consultas da Casa](../operations/finance-household-development.md) foram implementadas e validadas localmente em 2026-11-30, com padrões por usuário, filtros e cursor vinculado ao snapshot. Publicação continua pendente.

## Objetivo e escopo

Registrar receitas e despesas pessoais, acompanhar o custo da casa e dividir despesas entre os dois membros da residência. Um registro econômico deve produzir visões coerentes da casa, da participação individual e do saldo entre pessoas, sem duplicar gastos nem expor contas privadas.

A primeira entrega utilizável inclui despesas pessoais, despesas compartilhadas com um pagador, categorias, divisão igualitária ou personalizada, resumo mensal, detalhes e acertos parciais ou totais. As demais capacidades seguem nas etapas descritas ao final. Valores e pessoas nos exemplos são sintéticos.

Premissas propostas: BRL, dois membros, lançamentos manuais, divisão padrão de 50% para cada pessoa e pagamento registrado como declaração de quem usa o aplicativo. O aplicativo não verifica transferências bancárias. Cada pessoa administra suas finanças privadas com sua própria sessão.

Ficam fora deste escopo Open Finance, execução de Pix, importação bancária, investimentos, câmbio, OCR de comprovantes e grupos com participantes externos. Não haverá novo provedor pago ou dependência obrigatória de IA.

## Base existente e pontos de evolução

| Área       | Base no repositório                                                                             | Evolução necessária                                                                     |
| ---------- | ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Interface  | `apps/web/src/app/FinancePanel.tsx`, áreas de resumo, lançamentos, cadastros e planejamento     | Separar componentes e incluir contexto Casa e Meu financeiro, rateio e acertos          |
| Contratos  | `packages/contracts/src/index.ts`, schemas estritos de comandos, proposta e recibo              | Contratos versionados para despesas compartilhadas e consultas paginadas                |
| Gateway    | `apps/web/src/lib/app-gateway.ts` e `supabase-gateway.ts`                                       | Consultas específicas, projeções autorizadas e confirmação dos novos comandos           |
| Banco      | `financial_accounts`, `transactions`, categorias, orçamentos, recorrências e planos de parcelas | Despesa compartilhada, participações, acertos e vínculos privados de pagamento          |
| Segurança  | ADR-006, confirmação vinculada ao hash, ledger imutável, RLS e auditoria                        | Estender garantias a rateios, cálculos e vínculos entre dados privados e compartilhados |
| Exportação | `apps/web/src/lib/finance-export.ts`, JSON v1 e CSV                                             | JSON v2 para reconstruir rateios e acertos, mantendo leitura do v1                      |

O roadmap registra o M3 como concluído em setembro de 2026. Isso é evidência documental da base, não comprovação da versão atualmente em produção. A evolução deve começar pelo inventário do schema e da versão do ambiente autorizado.

Referências normativas: [visão](vision.md), [arquitetura](../architecture/overview.md), [ADR-006](../architecture/decisions/006-finance-command-ledger.md), [ADR-008](../architecture/decisions/008-module-pages-and-home-hub.md), [design system](design-system.md), [UI responsiva](ui-guidelines.md) e [operação M3](../operations/m3-finance.md).

## Conceitos e regras do domínio

### Escopo e privacidade

Casa contém apenas despesas explicitamente compartilhadas e cadastros compartilhados. Meu financeiro contém receitas e despesas privadas do ator, sua participação econômica nas despesas compartilhadas e suas movimentações de caixa autorizadas. Não existe seletor para abrir o financeiro privado do outro membro.

O escopo econômico de uma compra é independente da conta usada no pagamento. A despesa compartilhada revela descrição, categoria compartilhada, data, total, pagador e participações. Nunca revela conta privada, saldo, renda, observações privadas ou outras compras do pagador.

Na primeira entrega, uma compra pertence integralmente ao escopo pessoal ou compartilhado. Uma compra mista exige registros separados, com revisão explícita dos valores e sem vínculo público para a parcela privada. A divisão de um cupom em itens e escopos fica para a terceira etapa.

### Despesa e pagamento

Uma despesa pessoal continua no ledger privado existente. Uma despesa compartilhada nasce em uma entidade própria e não gera automaticamente outra despesa em `transactions` de uma conta compartilhada.

Ao registrar uma despesa compartilhada, o ator pode associar sua própria conta privada ao pagamento. Esse vínculo cria, na mesma transação, uma movimentação privada classificada como `shared_expense_payment`. Ela integra o fluxo de caixa, mas fica excluída de totais econômicos de despesas e de orçamentos pessoais. O total econômico pessoal usa a participação do ator no rateio.

Sem conta associada, a compra continua válida para custo da casa e rateio, com indicação de que o movimento de caixa não foi registrado. Não se deve inventar saldo bancário a partir de registros incompletos. Na etapa inicial, o pagador de uma nova compra compartilhada é o ator autenticado; registrar pagamento em nome do outro e múltiplos pagadores fica para evolução específica.

Contas compartilhadas existentes permanecem com o comportamento do M3. Vincular uma compra a uma conta compartilhada exige, em etapa posterior, identificar a origem dos recursos e definir como aportes afetam o saldo entre pessoas. Até lá, o novo fluxo usa pagamento pessoal ou pagamento pessoal sem conta registrada. Não inferir que o titular da residência pagou por uma compra de conta conjunta.

### Rateio e arredondamento

Modos: `equal`, `percentage` e `fixed`. Participantes devem ser membros ativos da mesma residência, únicos, com valores não negativos e soma exatamente igual ao total. Uma pessoa pode assumir 100% de uma despesa compartilhada; a visibilidade continua compartilhada.

Percentuais usam pontos-base inteiros, com soma de 10000. O cálculo usa inteiros: calcular as cotas inferiores e distribuir os centavos restantes pelos maiores restos, com desempate pelo UUID do participante em ordem crescente. Na divisão igualitária, usar pesos iguais e o mesmo desempate. O servidor é a autoridade; a preparação apresenta os valores exatos calculados para confirmação.

R$ 100,01 em partes iguais resulta em R$ 50,01 e R$ 50,00 segundo a ordem estável. Nunca usar ponto flutuante para dinheiro. Banco usa `bigint`; novos contratos transportam centavos como texto decimal, com limite de produto de 99999999999 centavos por operação. A conversão para interfaces antigas só aceita números inteiros seguros.

Uma regra proporcional à renda é registrada como percentuais escolhidos pelas pessoas. O sistema não consulta nem revela renda privada para calcular proporções. Alterar o padrão vale apenas para novas propostas; não recalcula compras anteriores.

### Saldo entre pessoas e acertos

Para cada pessoa, o crédito acumulado é:

`pagamentos de despesas compartilhadas − participações assumidas + acertos enviados − acertos recebidos`.

Crédito positivo significa a receber; negativo, a pagar. A soma dos créditos dos dois membros deve ser zero. O cálculo considera somente registros efetivados e seus estornos. O filtro mensal do relatório não limita o saldo acumulado de acerto, que deve aparecer com rótulo próprio e data de referência.

Exemplo: Pessoa A paga R$ 300,00 de mercado em partes iguais. Casa registra R$ 300,00; cada pessoa assume R$ 150,00; A tem R$ 150,00 a receber. Pessoa B paga R$ 80,00 de internet em partes iguais. O saldo líquido passa a R$ 110,00 de B para A. Um acerto de R$ 60,00 de B para A reduz a dívida para R$ 50,00, sem criar receita ou despesa econômica.

Acertos são registros manuais, sem movimentação bancária executada pelo aplicativo. O ator é sempre o remetente na primeira entrega; destinatário é o outro membro. Permitir pagamento parcial ou total, limitado à dívida atual. Não permitir adiantamento que inverta o credor nessa etapa. Cada pessoa pode, separadamente, associar sua própria conta à sua ponta do acerto; nenhum comando pode escrever na conta privada da outra.

Estornar a declaração de um acerto não comprova devolução do dinheiro. O estorno altera o saldo compartilhado e preserva movimentos de caixa já registrados. Cada proprietário vê uma pendência privada de conciliação derivada da origem estornada e pode confirmar o movimento inverso na sua própria conta, caso o dinheiro tenha sido devolvido ou o registro original estivesse incorreto. Nenhum membro altera o caixa do outro, nem descobre se ele vinculou uma conta. Acertos mantidos em caixa não integram despesas econômicas, mesmo quando aguardam conciliação.

O acerto confirmado pelo remetente passa a compor o saldo imediatamente. A tela informa quem o registrou e permite ao destinatário sinalizar divergência como anotação compartilhada, sem alterar o valor. Uma divergência exige correção explícita pelo autor ou revisão humana; não existe confirmação bancária implícita.

### Histórico e correções

Campos econômicos confirmados são imutáveis. Corrigir compra significa estornar o registro e criar um substituto na mesma operação, após revisão do novo total, rateio e impacto no saldo. O usuário pode apenas estornar, com motivo. Estorno não é receita no relatório econômico; é redução da despesa na data da correção, preservando a leitura do ADR-006.

Só o criador pode corrigir ou estornar sua compra ou acerto na primeira entrega. O outro membro pode consultar e sinalizar divergência. Mudanças em cadastros compartilhados exigem versão esperada e auditoria. Nunca mudar visibilidade, proprietário ou residência de registros confirmados.

Uma compra estornada retira seus pagamentos e participações do cálculo. Acertos anteriores permanecem e podem gerar crédito na direção oposta: o histórico não deve apagá-los. Estornar um acerto desfaz seu efeito. Cada registro admite um estorno, sem estorno do estorno. Toda correção recalcula o saldo sob bloqueio transacional.

Movimentos gerenciados por compra ou acerto e seus estornos não aceitam `reverse_transaction`, edição ou correção isolada pelo gateway legado. Compra e pagamento do próprio autor são compensados juntos na correção da compra. Movimentos de acerto só recebem inverso pelo fluxo de conciliação do próprio dono. Vincular conta, conciliar e estornar origem devem disputar o mesmo bloqueio: uma origem estornada nunca recebe novo vínculo, e cada movimento só pode ter um inverso.

### Datas e planejamento

Datas de negócio usam `date`; auditoria usa `timestamptz`. Períodos seguem o fuso da residência, com `America/Bahia` como configuração inicial. O resumo mensal considera data de efetivação; saldo entre pessoas considera todo o histórico efetivado até a data de referência.

Novas despesas realizadas e acertos não aceitam data futura. Estornos usam a data corrente no fuso da residência. Acertos retroativos devem caber tanto na dívida atual quanto na dívida histórica na data informada; do contrário, pedir correção da data. A consulta histórica ordena eventos pela data e pelo instante de registro para manter resultado determinístico.

Conta prevista não é despesa paga nem dívida de rateio efetivada. Recorrências e parcelas futuras aparecem como compromissos, separados do realizado. Cada ocorrência exige confirmação antes de afetar caixa e acerto. O M3 já tem geração de parcelas em `transactions`; a evolução deve separar explicitamente projeções futuras dos registros realizados sem reinterpretar ou reescrever o histórico automaticamente.

Cartão é meio de pagamento. Na evolução com faturas, pagar a fatura é transferência, e a compra é a despesa. A primeira etapa não oferece saldo de fatura ou conciliação. Rótulos e relatórios devem comunicar esse limite.

## Telas e navegação

Manter `#financas` e a ilha global do ADR-008. Usar navegação interna Resumo, Lançamentos, Acertos e Planejamento; Contas e categorias ficam em ação secundária. O contexto Casa ou Meu financeiro e o mês são filtros visíveis. Acertos sempre mostra o saldo compartilhado, independentemente do contexto anterior, com identificação explícita.

O estado inicial é Casa no mês atual. Preferências locais podem guardar contexto e mês, nunca valores financeiros. Recarregar `#financas` deve funcionar sem configuração adicional de hospedagem. Novas rotas profundas exigem extensão documentada do ADR-008 antes da implementação.

| Tela                    | Conteúdo e comportamento                                                                                                     | Ações e estados essenciais                                                                                     |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Resumo da casa          | Despesa realizada no mês, categorias, pagamentos por pessoa, participações, saldo acumulado de acerto e últimos registros    | Registrar despesa, ver lançamentos e acertar; receitas pessoais nunca aparecem                                 |
| Meu financeiro          | Receitas pessoais, despesa econômica pessoal incluindo participações, resultado econômico e fluxo de caixa em seção separada | Registrar receita ou despesa; identificar movimentos sem conta e evitar chamar fluxo parcial de saldo bancário |
| Lançamentos             | Lista por data, descrição, categoria, total, escopo e indicador de rateio; filtros de período, categoria e tipo; busca       | Abrir detalhe, carregar próxima página, limpar filtros; vazio do período difere de ausência de dados           |
| Nova despesa            | Valor, descrição, data, categoria, escopo; em Casa, ator pagador, conta pessoal opcional e divisão                           | Continuar para revisão; erro junto ao campo; não habilitar receita compartilhada nesta etapa                   |
| Nova receita pessoal    | Valor, descrição, data, conta privada e categoria compatível                                                                 | Revisar e confirmar; sem rateio                                                                                |
| Revisão                 | Valor, data, escopo, dados que serão compartilhados, pagador, valores individuais e efeito estimado no saldo                 | Confirmar operação ou voltar; expiração exige nova preparação; mudança no formulário invalida a proposta       |
| Detalhe do lançamento   | Dados econômicos, rateio, histórico de criação e correções; informações de conta apenas para seu dono                        | Corrigir, estornar ou sinalizar divergência conforme autorização; autor e datas identificados                  |
| Acertos                 | Saldo acumulado com direção em texto, memória de cálculo e histórico de pagamentos                                           | Registrar pagamento parcial ou total; estado zerado; distinguir despesa de acerto                              |
| Registrar acerto        | Remetente autenticado, destinatário, valor, data e conta privada opcional                                                    | Revisão com saldo antes e depois; texto informa que a transferência é feita fora do app                        |
| Planejamento            | Orçamento mensal por categoria, realizado e restante; recorrências e parcelas previstas em listas separadas                  | Criar orçamento, cadastrar compromisso, confirmar ocorrência; disponível a partir da segunda etapa             |
| Contas e categorias     | Contas do ator e compartilhadas legadas, categorias autorizadas e arquivos                                                   | Criar, renomear e arquivar com confirmação; arquivados continuam nos detalhes históricos                       |
| Preferências de divisão | Regra compartilhada padrão igualitária ou percentual                                                                         | Mostrar valores percentuais, sem campos de renda; mudanças afetam apenas novos registros                       |

### Composição no mobile compacto

```text
Finanças                         [Adicionar]
[Casa] [Meu financeiro]          [Mês atual]
[Resumo] [Lançamentos] [Acertos] [Mais]

Despesas da casa no mês
R$ 380,00

Acerto acumulado
Você tem R$ 110,00 a receber       [Ver]

Por categoria
Mercado                         R$ 300,00
Serviços                         R$ 80,00

Últimos lançamentos
Mercado · Pago por você          R$ 300,00
Sua parte                       R$ 150,00

       Ilha global com espaço reservado
```

O exemplo não determina medidas finais. A primeira dobra prioriza total, acerto e registro. Em 360 px, usar o menu Mais para destinos secundários, sem abas cortadas ou rolagem horizontal da página. Formulários são folhas inferiores com rolagem interna e ações acessíveis com teclado aberto; a partir de 640 px, podem usar diálogo central.

No tablet, resumo e categorias podem ocupar duas colunas. No notebook e desktop, lista e painel de contexto aproveitam a largura sem esticar a ilha inferior. Cabeçalhos e rótulos continuam em português brasileiro. Não exibir tabelas largas como única forma de acessar rateios no celular.

Aplicar fundo creme liso, superfícies de vidro discreto e tokens existentes. Não adicionar imagens, slogans, gradientes decorativos ou cards de vidro por linha. Usar foco visível, campos com rótulos persistentes, alvos de 44 × 44 px, contraste composto, fallback opaco e movimento reduzido. Gráficos são complementares a valores e listas textuais.

### Estados e recuperação

Carregamento não mostra zero como se fosse dado confirmado. Falha de consulta apresenta tentativa novamente e não combina resumo novo com lista antiga. Ao mudar contexto ou sessão, cancelar consultas pendentes e remover dados anteriores antes de renderizar novos resultados.

Sem conexão, impedir preparação e confirmação com explicação funcional. Na primeira entrega, não persistir snapshots ou rascunhos financeiros em IndexedDB, service worker ou localStorage. Preservar formulário apenas em memória enquanto a sessão está ativa; limpar no logout e na troca de residência. A política de offline de tarefas não se aplica ao financeiro.

Duplo toque usa o mesmo `commandId`. Timeout após confirmação apresenta estado de verificação e repete a mesma confirmação para recuperar o recibo; não cria um novo comando enquanto o resultado for incerto. Sessão expirada exige autenticação e nova preparação se a proposta vencer. Conflito de saldo ou versão exige recarregar e revisar novamente.

## Modelo de dados proposto

Os nomes abaixo orientam migrations incrementais. Todas as novas tabelas de usuário nascem com RLS, índices, constraints e testes. Nenhuma migration aplicada deve ser modificada.

| Entidade                           | Campos principais                                                                                                                                                                                      | Restrições                                                                                                               |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| `shared_expenses`                  | `id`, `household_id`, `created_by`, `payer_user_id`, `description`, `category_id`, `amount_minor`, `currency_code`, `occurred_on`, `split_method`, `reversal_of_id`, `replacement_of_id`, `created_at` | Valor positivo, BRL, categoria compartilhada da mesma residência, pagador igual ao ator na primeira etapa, estorno único |
| `shared_expense_shares`            | `expense_id`, `household_id`, `participant_user_id`, `amount_minor`, `weight_basis_points` opcional                                                                                                    | Uma linha por participante; soma das cotas igual ao total; FK composta para impedir cruzamento de residência             |
| `finance_settlements`              | `id`, `household_id`, `created_by`, `from_user_id`, `to_user_id`, `amount_minor`, `currency_code`, `occurred_on`, `reversal_of_id`, `created_at`                                                       | Pessoas diferentes, remetente igual ao ator, BRL, estorno único, valor limitado à dívida no momento da confirmação       |
| `finance_private_payment_links`    | `id`, `household_id`, `owner_user_id`, `expense_id` ou `settlement_id`, `transaction_id`, `payment_side`                                                                                               | Exatamente uma origem; conta do ator; uma ponta por proprietário e origem; somente proprietário lê o vínculo             |
| `finance_split_preferences`        | `household_id`, `method`, `version`, `updated_by`, `updated_at`                                                                                                                                        | Uma regra vigente por residência; membros ativos; alteração com versão esperada                                          |
| `finance_split_preference_members` | `household_id`, `participant_user_id`, `weight_basis_points`                                                                                                                                           | Pesos somam 10000; mesmo conjunto de participantes da regra                                                              |
| `finance_disputes`                 | `id`, `household_id`, `created_by`, referência à compra ou acerto, `reason_code`, `created_at`, referência de resolução                                                                                | Uma divergência aberta por ator e origem; somente códigos de motivo, sem texto privado livre                             |

Estender `transactions` incrementalmente com `entry_kind`, mantendo `standard` como default para o legado. Novos valores: `shared_expense_payment`, `settlement_payment` e `settlement_receipt`. Direção continua representando entrada ou saída de caixa. O vínculo privado não pode ser consultado a partir da compra por outro membro, nem ter seu identificador exposto nos DTOs compartilhados.

Estornos nas novas entidades são eventos vinculados, não exclusões; as participações do estorno espelham exatamente o original. Datas e motivo da correção são gravados separadamente. Proibir update e delete de valores econômicos, com proteção também nas funções internas. Não adicionar FK pública da despesa para uma conta ou movimentação privada.

Constraints de soma e validações entre tabelas devem ocorrer dentro do comando e ser reforçadas por triggers de constraint diferidas quando apropriado. A API não recebe escrita direta. Recursos com residência usam chaves compostas `(id, household_id)` e FKs equivalentes. Indexar residência e data com ID para paginação, participantes por usuário, vínculos por proprietário e origens de estorno com unicidade.

Não manter saldo mutável como fonte de verdade. Inicialmente, calcular pelas entidades confirmadas, com índices; projeções materializadas só se medições justificarem, sempre reconciliáveis com o histórico.

## Comandos e contratos

Preservar o fluxo `prepare_finance_command` → revisão → `confirm_finance_command` do ADR-006. Evoluir com envelope `schemaVersion: 2`, discriminado e estrito, mantendo o parser v1 enquanto houver clientes compatíveis. Valores v2 são strings de centavos; IDs são UUIDs; datas precisam ser datas de calendário válidas; textos têm limites explícitos. Rejeitar chaves desconhecidas em todos os níveis.

| Comando novo                        | Payload mínimo além de `commandId` e versão                                                                                              | Efeito                                                                                                 |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `create_shared_expense`             | Descrição, total, BRL, data, categoria compartilhada opcional, modo de divisão, participantes e pesos ou valores, conta própria opcional | Compra, cotas, movimento privado opcional e auditoria atômicos                                         |
| `replace_shared_expense`            | ID original, motivo e nova compra completa                                                                                               | Estorno e substituição atômicos, incluindo movimentos privados vinculados                              |
| `reverse_shared_expense`            | ID original e motivo                                                                                                                     | Desfaz efeitos econômicos e vínculos de caixa pelo ledger inverso                                      |
| `create_settlement`                 | Destinatário, valor, BRL, data, versão do saldo revisado e conta própria opcional                                                        | Registra acerto e saída privada opcional                                                               |
| `reverse_settlement`                | ID original e motivo                                                                                                                     | Desfaz o acerto compartilhado; preserva caixa e gera pendências privadas de conciliação                |
| `link_own_settlement_account`       | ID do acerto e conta própria                                                                                                             | Registra apenas a ponta privada do ator, sem novo acerto                                               |
| `reconcile_own_settlement_movement` | ID do vínculo próprio e motivo                                                                                                           | Cria inverso exato e único de movimento próprio após estorno da origem; não altera saldo compartilhado |
| `set_split_preferences`             | Método, pesos por participante e `expectedVersion`                                                                                       | Atualiza padrão para novas compras                                                                     |
| `flag_finance_dispute`              | Tipo, ID da origem e código do motivo                                                                                                    | Anotação compartilhada auditável sem mudança de saldo                                                  |

Ator, residência, dono da conta, autor do pagamento e permissões são derivados no servidor. UUIDs de participantes e destinatário são referências a validar, nunca autoridade concedida pelo cliente. Nas despesas pessoais, manter comandos existentes; acrescentar uma correção atômica por estorno e substituição antes de oferecer botão Corrigir.

Preparação calcula cotas, valida autorização e armazena o comando canônico e as versões/dependências relevantes. O resumo de revisão contém valores por pessoa, escopo visível e impacto previsto. Confirmação revalida associação à residência, contas/categorias ativas, versões e saldo, executando somente o comando armazenado. Mudança em qualquer dependência que altere o resultado exige nova revisão. Proposta expira em dez minutos, mantendo o comportamento atual.

Serializar mutações que afetam saldo por residência usando uma linha de coordenação bloqueada com `FOR UPDATE`. Essa linha contém apenas revisão de concorrência, não saldo financeiro, e não tem acesso direto de clientes. Ordem de bloqueio fixa: coordenação, proposta, entidades econômicas, contas e recibo. Incrementar revisão a cada alteração do acerto; confirmar acerto contra a revisão apresentada. A política de retry trata deadlock ou conflito sem trocar o `commandId`.

Recibo v2 inclui `commandId`, hash, `replayed`, IDs autorizados e revisão resultante. Um recibo compartilhado não lista IDs de contas ou movimentos privados. Autorizações são revalidadas também no replay; remoção do membro impede recuperar recibos da residência. Mesma chave e mesmo conteúdo retorna o mesmo resultado; mesma chave e conteúdo diferente falha.

A ordem é obrigatória: autenticar e validar associação atual; procurar recibo da chave/hash e devolver replay autorizado; apenas se ainda não executado, validar expiração, dependências mutáveis, saldo e versões. Arquivar uma conta ou expirar a proposta depois da execução não impede recuperar um recibo já confirmado. A revisão de concorrência muda para toda compra, correção, estorno ou acerto que afete o saldo, mesmo quando o total final coincidir.

Erros funcionais tipados: `validation_error`, `not_available`, `proposal_expired`, `stale_review`, `idempotency_conflict`, `unauthenticated` e `temporarily_unavailable`. IDs inexistentes e inacessíveis usam a mesma resposta, sem indicar proprietário, existência ou valor.

## Consultas e relatórios

Substituir a carga integral de `FinanceSnapshot` em novas telas por métodos de leitura com parâmetros e respostas validados por schema:

- `loadFinanceOverview({ context, month })`: métricas e categorias do mês em snapshot consistente, com revisão.
- `listFinanceEntries({ context, from, to, categoryId, kind, query, cursor, limit })`: ordenação estável por data e ID, limite padrão 30 e máximo 100, busca até 120 caracteres.
- `loadSharedExpense({ expenseId })`: compra e cotas compartilhadas; detalhes privados são consulta própria separada.
- `loadFinanceSettlementBalance()`: saldo acumulado, revisão e data de referência.
- `listFinanceSettlements({ cursor, limit })`: histórico paginado e estornos.
- `loadOwnFinanceCashFlow({ from, to })`: movimentos de contas autorizadas, separando despesa, pagamento de compra compartilhada e acertos.

Cursor opaco validado inclui filtros, data e ID, sem dados privados. Não aceitar nomes livres de tabelas, colunas ou SQL. Agregações são feitas no servidor sob autorização, com consultas limitadas; não baixar contas privadas para ocultá-las no frontend. Cache em memória deve ser separado por ator, residência, contexto e período, invalidado após recibo e limpo no logout.

| Indicador               | Regra                                                                                                                   |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Despesas da casa        | Soma de despesas compartilhadas e seus estornos no período, uma vez por compra                                          |
| Minha despesa econômica | Despesas pessoais padrão + minhas participações compartilhadas, considerando estornos; exclui pagamentos e acertos      |
| Meu resultado econômico | Receitas pessoais − minha despesa econômica; pode diferir do caixa                                                      |
| Meu fluxo de caixa      | Entradas − saídas registradas nas minhas contas, incluindo pagamentos e acertos; não afirma representar todos os bancos |
| Acerto acumulado        | Fórmula de créditos do histórico compartilhado até a data de referência, sem filtro mensal implícito                    |
| Orçamento da casa       | Despesas compartilhadas por categoria no mês; acertos e pagamentos privados não consomem orçamento                      |
| Orçamento pessoal       | Despesas privadas + cotas próprias por categoria; exige extensão explícita do M3 na segunda etapa                       |

Não misturar despesas compartilhadas legadas e novas por descrição, valor ou data. Cada registro legado continua com seu identificador e sem rateio presumido até migração explícita. Enquanto não conciliado, aparece em seção identificada como histórico anterior, excluída do novo saldo entre pessoas.

## Segurança e auditoria

| Recurso                                     | Membro autor ou dono                                                   | Outro membro ativo                   | Terceiro ou sessão anônima |
| ------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------ | -------------------------- |
| Conta, transação e vínculo privado          | Leitura própria e comandos autorizados                                 | Sem acesso, inclusive agregados      | Sem acesso                 |
| Compra compartilhada e cotas                | Leitura e correção por comando                                         | Leitura e sinalização de divergência | Sem acesso                 |
| Acerto                                      | Remetente lê e estorna; destinatário lê e vincula só sua própria conta | Apenas quando participante           | Sem acesso                 |
| Regra de divisão e cadastros compartilhados | Comandos com versão e confirmação                                      | Mesmos direitos de membro ativo      | Sem acesso                 |
| Propostas, coordenação e recibos internos   | Apenas resposta filtrada do gateway                                    | Sem consulta direta                  | Sem acesso                 |

O papel de administrador da residência não concede acesso às finanças privadas de outro membro. RLS valida associação ativa e propriedade. Filhos herdam a autorização do pai. Leitura de views usa `security_invoker` quando suportado; funções privilegiadas precisam repetir verificações explícitas porque `SECURITY DEFINER` pode contornar RLS. Manter o gateway público existente como superfície mínima; novas rotinas auxiliares ficam em schema interno, com `search_path` fixo e execução revogada para `PUBLIC` e `anon`.

Nenhum comando aceita `owner_user_id` ou credenciais administrativas do cliente. Logs operacionais registram somente correlação, tipo de comando, resultado e duração. Descrições, valores, contas, payloads e texto natural não entram em logs. Auditoria protegida registra ator, origem, referências e mudanças necessárias para rastreabilidade, com a mesma restrição de visibilidade dos recursos; não expor payload privado em feed compartilhado.

Entrada natural é uma etapa posterior. Regras ou modelos propõem o mesmo comando tipado e nunca SQL. Não enviar dados financeiros privados a IA externa. Entrada ambígua pede esclarecimento; nenhum modelo escolhe pagador, conta ou rateio sem informação suficiente. Confirmação humana continua obrigatória. Telegram não envia detalhes privados para grupos e deve encaminhar revisão à PWA autenticada quando não puder garantir privacidade.

A implementação deve ter revisão de segurança por agente diferente. Validar RPCs diretamente, além da interface, e verificar grants, RLS, funções privilegiadas, vazamentos por agregados, exportações, erros e cache.

Orientação externa consultada: [RLS no Supabase](https://supabase.com/docs/guides/database/postgres/row-level-security). Consultar o [changelog](https://supabase.com/changelog.md) antes da implementação e preservar a versão instalada da CLI até avaliar mudanças incompatíveis.

## Migração e compatibilidade

1. Inventariar versão, migrations aplicadas e permissões no ambiente autorizado, sem copiar dados reais para desenvolvimento ou prompts. Usar fixtures sintéticas no ensaio.
2. Criar ADR de evolução antes de implementar: despesa compartilhada independente de conta, vínculos privados, métricas econômicas e de caixa, parcelas previstas e protocolo v2. O ADR deve estender explicitamente a herança de visibilidade do ADR-006 sem enfraquecer o ledger existente.
3. Adicionar tabelas, RLS, funções e contratos v2 por migrations incrementais; preservar comandos e exportações v1 durante a transição. Não publicar grants ou mudar permissões sem aprovação humana.
4. Manter registros existentes como legado sem rateio. Oferecer conversão explícita, revisada e idempotente de uma despesa compartilhada legada: criar a nova representação e marcar sua origem como substituída nas projeções, sem apagar ou duplicar o valor. Implementar essa conversão antes de permitir migrar histórico.
5. Atualizar resumo, hub e exportações juntos para que `entry_kind` nunca seja contado como despesa duas vezes. A ativação das novas movimentações depende de todos os consumidores corrigidos.
6. Liberar por configuração existente de módulos; não habilitar Finanças no modo de tarefas apenas por disponibilizar código. Em rollback, desabilitar novos comandos e preservar leituras e ledger; nunca excluir tabelas ou desfazer eventos confirmados para voltar versão.

Exportação v2 mantém unidade monetária, versão e centavos em texto; inclui compras, cotas, acertos, reversões e referências necessárias para reconstrução. Dados privados são exportados apenas para seu dono e separados da parte compartilhada. CSV neutraliza fórmulas. Ensaiar restauração em banco isolado com RLS ativa; restauração em produção exige aprovação específica.

Compatibilidade exige proteção também no servidor: a leitura legada de `transactions` deve excluir movimentos com `entry_kind` especial por projeção ou política própria, enquanto a leitura v2 os entrega somente por RPC autorizada. Não basta filtrar no cliente novo. Antes de ativar escrita v2, testar uma sessão com PWA antiga e garantir que ela não some pagamentos como despesas, nem consiga estorná-los pelo comando genérico. A mudança de superfície de leitura e permissões deve constar no ADR e receber aprovação antes da publicação.

## Sequência de desenvolvimento e critérios de aceite

### Etapa 1 Registro e divisão utilizáveis

Contratos e ADR; migrations e RLS; compra compartilhada com pagador autenticado; rateios; acertos; correções; projeções; telas Resumo, Lançamentos, criação, revisão, detalhe e Acertos; exportação compatível. Conservar o financeiro pessoal existente e adaptar seus totais para as novas classificações. A entrega atravessa interface, gateway e banco.

Aceite: reproduzir o exemplo de R$ 300,00, R$ 80,00 e R$ 60,00, chegando a R$ 380,00 de custo da casa, R$ 190,00 de participação para cada um e R$ 50,00 restantes de B para A. Pagamentos privados e acerto não aumentam despesa econômica. O outro membro não obtém conta privada por nenhuma superfície de leitura.

### Etapa 2 Planejamento e rotina mensal

Orçamentos pessoais e da casa com bases explícitas, padrões de divisão, recorrências, compromissos e parcelas previstas separados do realizado. Tratar vencimentos em meses curtos com regra documentada de último dia válido. Confirmar uma ocorrência gera uma única despesa e um único conjunto de cotas. Alterar série não modifica passado.

Aceite: fevereiro, ano bissexto, fim do mês, última parcela com centavos residuais e repetição da confirmação não criam valores ou ocorrências duplicadas. Total previsto e total realizado aparecem separados.

### Etapa 3 Compras detalhadas e entrada natural

Itens de compra, categorias por item, combinação de parcela pessoal e compartilhada sem vazar a parte privada, múltiplos pagadores e interpretação de texto. Conta conjunta e fatura só entram após decisão específica sobre aportes e conciliação. Essas extensões não bloqueiam o uso da primeira etapa.

Aceite: soma dos itens, soma dos pagamentos e soma das responsabilidades coincidem; nenhuma associação ou mensagem revela item privado. Parser e modelos usam fixtures sintéticas e sempre produzem propostas validadas.

## Plano de validação para implementação

| Camada                  | Casos obrigatórios                                                                                                                                                       |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Domínio                 | Soma de cotas, BRL, limites, percentuais, divisão de centavos, invariância da soma dos créditos, acerto parcial, correções e ausência de dupla contagem                  |
| Contratos               | Chaves extras, datas inválidas, valores negativos ou acima do limite, UUIDs inválidos, participantes duplicados, versão incompatível e precisão de inteiros              |
| Banco e concorrência    | Atomicidade, duas confirmações paralelas, dois acertos sobre a mesma dívida, estorno concorrente, criação com categoria arquivada após revisão, replay e hash adulterado |
| RLS positiva e negativa | Autor, outro membro, terceiro de outra residência, removido, anônimo; tabelas pai e filhas, RPCs, views, exportações e tentativa de FK entre residências                 |
| Privacidade             | Contas e valores privados ausentes de DTO compartilhado, feed, erro, cursor, cache, logs e proposta do outro membro                                                      |
| Interface               | Fluxos de criação e acerto, revisão expirada, resultado incerto, erro recuperável, logout durante consulta, filtro sem resultados, foco e teclado                        |
| Responsividade          | 360 × 800 primeiro; depois 768 × 1024, 1366 × 768 e 1920 × 1080; texto ampliado, ilha sem sobreposição e ausência de rolagem horizontal                                  |
| Acessibilidade          | Teclado, foco, leitor de tela, nomes acessíveis, contraste composto, alvos de toque, redução de movimento e fallback sem blur                                            |
| Compatibilidade         | Testes existentes do M3, exportação v1, exportação/restauração v2 e hub sem dupla contagem                                                                               |

Executar format, lint, typecheck, testes de domínio e contratos, integração real PostgreSQL/pgTAP, testes de interface e build proporcionais à etapa. A revisão independente verifica a implementação final, não apenas esta especificação.

## Condições de entrega

Este pedido autoriza a especificação. Implementação, alterações de permissões e publicação têm autorizações próprias. Uma entrega de software só se encerra após commit e push dos arquivos pertinentes, checks, deploy autorizado, verificação da versão e disponibilidade na URL de produção e commit/push do registro final, conforme `AGENTS.md`.

Antes de publicação, partir da versão remota atual em cópia isolada se houver trabalho alheio. Não misturar as alterações locais já existentes. Registrar commit publicado, migrations aplicadas, revisão de segurança, checks executados, limitações e evidências dos quatro viewports. Sem publicação e verificação, o software permanece pendente de produção.
