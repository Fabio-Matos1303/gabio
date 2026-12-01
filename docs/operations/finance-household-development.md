# Preferências individuais e consultas da Casa

Data: 2026-11-30. Status: implementação local, pendente de produção. Referência: [ADR 023](../architecture/decisions/023-finance-default-split-and-filtered-cursors.md).

## Comportamento

Cada pessoa pode configurar **Minha divisão padrão** em meio a meio ou percentual, com duas casas decimais. A configuração é individual e privada; não muda o padrão da outra pessoa. A revisão mostra os dois percentuais antes de confirmar. Aplica-se apenas ao abrir compras novas e pode ser alterada no formulário. Correções conservam sua divisão original até edição explícita. Não são persistidos valores fixos porque dependem do total de cada compra.

O padrão está vinculado aos participantes atuais. Se o par mudar, a leitura retorna meio a meio e informa que o padrão anterior deixou de ser aplicável. Valores já registrados permanecem intactos. O backup compartilhado não contém esta configuração privada.

**Filtrar lançamentos** permite buscar descrição, selecionar compras/acertos, categoria (inclusive arquivada), pagador e situação de estorno. Busca trata `%` e `_` como texto literal. O mês continua sendo o período da lista. Os totais acima consideram o mês inteiro e o acerto permanece acumulado, com indicação explícita. Abrir e fechar um detalhe preserva filtros e campos. Limpar filtros reinicia a consulta.

O seletor de pagador usa os membros atuais; registros de ex-membros continuam consultáveis por descrição, categoria, tipo e situação. A RPC também aceita um UUID de pagador histórico, sempre dentro da residência autorizada. As opções de categoria têm limite de 1.000; o token considera todas as categorias compartilhadas, inclusive as que ficam fora desse recorte.

## Banco e protocolo

- `20261130191840_finance_household_queries_and_preferences.sql`: tabelas internas de preferência, propostas e recibos com RLS, sem acesso direto de clientes; novas RPCs de leitura, preparação, confirmação e consulta da Casa.
- `20261130192622_finance_preference_proposal_limit.sql`: migration incremental que limita a 100 as propostas privadas ativas por ator. A primeira migration já havia sido aplicada no ensaio e foi preservada.
- `packages/contracts/src/finance-household.ts`: schemas estritos de entrada e saída, centésimos de percentual inteiros, versões e cursores tipados.
- `FinanceSplitPreferenceDialog.tsx`: revisão, confirmação e retenção em memória de resposta incerta, inclusive ao sair e voltar ao módulo.
- `FinanceSharingPanel.tsx`: preferência somente para nova compra, filtros em memória e paginação por cursor. API v2 anterior permanece disponível para consumidores existentes.

O servidor deriva ator e residência da sessão. A confirmação confere hash canônico, ator, residência, participantes, expiração e versão esperada. O recibo é consultado antes de dependências mutáveis, permitindo replay após expiração ou alteração posterior de nome. O bloqueio existente da residência serializa as escritas sem incrementar a revisão compartilhada. Auditoria não copia percentuais privados para seu metadata.

Cursor usa data e UUID em ordem decrescente, limite de 30 e token vinculado a ator, residência, filtros, revisão, categorias compartilhadas, membros atuais e data civil da residência. Alterações relevantes geram conflito e a interface reinicia a lista conservando filtros, sem misturar páginas. Preferências e movimentos privados não entram no token. Métricas e página usam snapshot único; a consulta tem timeout de cinco segundos. Não há armazenamento persistente de filtros, percentuais ou resultados financeiros no navegador.

## Verificação local

Dados exclusivamente sintéticos, sem uso de serviços ou dados de produção.

- pgTAP: 677 verificações em 21 arquivos, incluindo 58 casos novos. Cobertura de RLS, terceiros/removidos/anônimos, filtros, totais preservados, paginação sem repetição, hash adulterado, versões concorrentes, replay, limites e invalidação de categorias fora do recorte de opções.
- Concorrência real: `node scripts/test-finance-preferences-concurrency.cjs` passou no container dedicado. Duas versões competindo têm um vencedor; replay paralelo não duplica; cada proprietário conserva sua preferência; salvar não altera o token compartilhado do outro membro e cada confirmação tem uma única auditoria.
- Contratos novos: três testes. UI nova: sete testes, incluindo chave/hash iguais após confirmação incerta e navegação, filtros preservados, reinício de cursor e preenchimento percentual sem reaproveitar valores ao trocar o método.
- Revisão independente: sem bloqueadores; revisor executou 58 pgTAP, três testes de contratos e sete de UI. Revisou o script de concorrência; a execução da corrida foi feita pelo implementador.
- Suíte completa: 261 testes aprovados (49 contratos, 30 domínio, cinco roteamento e 177 aplicação web). O primeiro teste de retenção de preferência usava fixture sem os métodos que habilitam o painel compartilhado; a fixture foi corrigida e o caso e a suíte completa passaram.
- Interface: filtros, limpeza, revisão de padrão percentual e abertura de compra com 60,01%/39,99% passaram em 360 × 800, 768 × 1024, 1366 × 768 e 1920 × 1080, junto aos fluxos financeiros anteriores. Capturas de filtros inspecionadas nos quatro tamanhos e revisão compacta inspecionada. O teste precisou usar o nome acessível dos selects e conferir o estado de abertura do bloco antes de alterná-lo; a execução final passou.
- O ensaio automatizado também verificou axe WCAG 2 A/AA no diálogo de preferência e nas telas anteriores, foco no título da revisão, fonte ampliada, transparência reduzida e simulação de teclado no mobile compacto. O gateway da prévia é sintético; transações e autorizações foram verificadas separadamente no PostgreSQL real. Não equivale a teste com Auth/PostgREST integrado, leitor de tela ou aparelho físico.

Evidências sintéticas em `test-results/finance-sharing/report.json`, `*-filters.png` e `*-split-review.png`, ignoradas pelo Git. Prévia local reutilizada na porta 5187. Lint dos arquivos da entrega, tipos do workspace, formatação e build PWA passaram. Permanecem os avisos conhecidos de `scrollTo` não implementado no jsdom e chunk JavaScript acima de 500 kB, sem falha dos testes.

## Pendências e publicação

Continuam pendentes homologação integrada com Auth e PostgREST, aparelho físico e leitor de tela real; planejamento, recorrências, parcelas previstas e itens. Conversão de histórico e divergências permanecem fora desta etapa por orientação do usuário.

Nenhuma migration ou grant foi aplicado em ambiente compartilhado ou produção. Não houve commit, push ou deploy. A árvore local já continha alterações alheias, que foram preservadas. Publicação exige autorização humana conforme `AGENTS.md`, cópia isolada a partir do remoto atual, commit/push pertinentes, deploy e verificação de versão/disponibilidade, seguidos do registro final também enviado.
