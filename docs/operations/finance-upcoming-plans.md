# Previsões futuras e ajuda contextual

Data: 2026-12-06. Implementação em cópia isolada a partir da main `f021eb9`, preservando o trabalho local anterior.

Planejamento mostra as contas pendentes dos três meses seguintes ao selecionado, com vencimentos, recorrência ou parcela, total por mês e acesso ao mês completo. A lista apresenta até cinco contas por mês e informa quando há outras; o total inclui todas. Pagamentos registrados ficam fora da previsão futura. Ao salvar ou encerrar previsões, a seção é recarregada junto com o mês atual. O seletor de mês permite consultar outros períodos, com horizonte até dezembro de 2100.

As três consultas usam a RPC existente, sem nova migration, permissão ou gravação. Respostas são validadas por schema e período; consultas antigas são descartadas após troca de mês, gateway ou desmontagem. Falhas de um mês aparecem como falha e oferecem repetição, sem apresentar zero como se não houvesse contas. A navegação respeita as travas financeiras.

O modal de acerto mantém saldo e ações. A explicação curta fica no `HelpTooltip` compartilhado; Escape fecha primeiro a ajuda. A regra de modais sem título repetido ou parágrafos explicativos permanentes foi registrada no `AGENTS.md` e no design system, também na árvore original de trabalho. Erros, validações, resultados incertos e consequências essenciais de operações destrutivas continuam visíveis.

## Validação

Testes direcionados: 28 cenários passaram, cobrindo visão futura, virada de ano, valores em centavos, exclusão de pagos, falhas parciais, resposta divergente, repetição, descarte de consulta da sessão anterior e navegação bloqueada. O teste integrado de salvar uma conta no mês seguinte também verifica sua aparição imediata sem trocar o mês selecionado; o reload renova explicitamente as consultas futuras. Revisão independente de segurança sem bloqueadores; 20 testes executados na revisão inicial e 19 na revisão final, com sobreposição entre si e com a suíte direcionada.

QA em Chrome com dados sintéticos nos viewports 360 × 800, 768 × 1024, 1366 × 768 e 1920 × 1080: previsão futura, mudança de mês, modal compacto, tooltip por toque/teclado, Escape, fonte raiz a 200% e transparência/movimento reduzidos. Nenhuma violação axe WCAG 2 A/AA nos estados exercitados, overflow ou erro de página. As capturas foram inspecionadas. O cabeçalho pode quebrar linha quando o texto é ampliado, preservando o botão de criação. Evidências ignoradas em `test-results/finance-upcoming`; roteiro em `scripts/qa-finance-upcoming.cjs`.

Não houve ensaio com aparelho físico, Safari/iOS, leitor de tela real ou conta autenticada em produção. Como não há alteração de banco, não foi repetida localmente a suíte pgTAP; a suite anterior da base permanece documentada no registro da revisão de Finanças.

Versão candidata: `finance-upcoming-2026.12.06.1`. A publicação e a verificação pública serão registradas após os checks completos.

## Ajustes acumulados após a suspensão de publicações

O usuário determinou aguardar o término de todos os ajustes antes de novos pushes ou publicações. A tipografia dos botões Despesa e Conta prevista foi corrigida somente localmente: ambos seguem uma regra compartilhada com fonte de sistema, 16 px, peso 600 e entrelinha 1,5. O estilo anterior aplicava peso 800 somente a Despesa. A comparação de estilos computados e o QA com dados sintéticos passaram nos quatro viewports, sem violações axe ou erros de página. Formatação e diff conferidos. A revisão dos gastos previstos futuros permanece na lista para a validação final do conjunto. Nenhum commit, push ou deploy foi feito para este ajuste tipográfico.

O seletor nativo de mês da navegação financeira foi substituído localmente por `FinanceMonthPicker`: setas para mês anterior/seguinte, mês compacto no mobile, seleção dos 12 meses em `TaskCardDialog`, ano digitável com navegação, seleção atual em sálvia e atalho Este mês. Não há etapa Aplicar; escolher um mês atualiza a consulta. Navegar pelos anos ou cancelar não altera o período. Limites 2000–2100 e bloqueios financeiros são preservados. Os ícones seguem `TaskIcon`; foco, Escape e retorno ao acionador seguem o diálogo compartilhado. TypeScript e 27 testes direcionados de seletor/regressões financeiras passaram. O QA sintético com axe passou nos quatro viewports, incluindo o seletor e as previsões futuras. O ajuste segue local, pendente de publicação conjunta.

## Publicação conjunta autorizada em 2026-12-07

O usuário autorizou publicar o conjunto após a suspensão anterior. Base remota conferida: `86f335a619cf02ad5f507d0b641c034c8e484e52`. A entrega inclui o seletor de período e a tipografia uniforme, preservando a visão dos três meses seguintes e o modal compacto já integrados no PR 9. A validação final volta a exercitar os gastos previstos futuros, incluindo a aparição de uma conta salva no próximo mês sem alterar o período selecionado. Versão candidata conjunta: `finance-refinements-2026.12.07.1`. Não há nova migration, mudança de permissão ou custo.
