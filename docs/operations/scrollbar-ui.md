# Scrollbar da interface

Status: publicação autorizada; validação da release em andamento.

A scrollbar compartilhada usa verde sálvia `#748477` sobre o fundo creme do
design system. Aplica-se à página e aos containers com rolagem em dispositivos
com mouse. O toque mantém o comportamento nativo e o alto contraste restaura
largura e cores do sistema, inclusive sobre regras locais de largura fina.
Não há JavaScript, dependências ou mudanças de permissões nesta entrega.
O contraste entre thumb e trilho é 3,50:1.

## Composição

A entrega inicial foi validada em 2026-11-27. Na retomada em 2026-12-01,
a main já continha novas entregas de finanças. A mudança foi reaplicada sobre
`212637eb515b1434fc68457e5b7a7eb2e258afe8`, na worktree isolada
`Gabio-scrollbar-production`, branch `codex/styled-scrollbar-production`.
Somente o CSS, seu import, a versão e este registro compõem a entrega.
As alterações anteriores do workspace original foram preservadas.

Versão prevista: `styled-scrollbar-2026.12.01.1`.
Escopo preservado: `household-personal-finance`.

## Validação e limites

Na implementação inicial e na composição de 2026-11-27, o Chromium validou
360 × 800, 768 × 1024, 1366 × 768 e 1920 × 1080: estilos computados,
rolagem interna, ausência de overflow horizontal, teclado, alto contraste,
superfície opaca sem blur e toque emulado. Capturas foram inspecionadas.
Revisão por agente distinto não encontrou riscos de segurança ou privacidade.

Firefox, Safari e dispositivos físicos não foram testados. O fallback WebKit
com cantos arredondados e hover/active não foi exercitado; navegadores modernos
usam a geometria nativa. Barras sobrepostas podem ficar ocultas nas capturas.
Não foram acessados dados autenticados de produção.

Na composição atual, o mesmo roteiro passou novamente nos quatro viewports,
com dados fictícios e requisições externas bloqueadas. Foram confirmados
estilos computados, rolagem do formulário, foco por teclado, alto contraste,
fallback opaco e toque emulado. Não houve overflow horizontal nem erro de
JavaScript; as quatro capturas foram inspecionadas. Revisão independente da
nova composição: sem achados, escopo financeiro preservado.
Evidências em `test-results/scrollbar/`, ignorado pelo Git.

Formatação, lint e tipos passaram. Os 93 testes dos pacotes e os 59 testes de
integrações Google passaram. O build de produção, com o escopo financeiro
habilitado, passou e gerou a PWA. Permanecem os avisos de bundle acima de
500 kB e de `shell: true` no wrapper de build do Windows.

A execução agregada `pnpm verify` foi interrompida após a suíte web ficar
vários minutos sem progresso visível no pool de threads. A mesma suíte foi
repetida com `--pool forks --maxWorkers 1 --reporter verbose`, sem alterar os
testes. Os demais checks foram executados separadamente. Não foram executados
testes SQL locais nesta mudança de CSS; o CI remoto executa database-security.

A suíte web completa passou com 238 testes em 29 arquivos usando o pool de
processos. Antes do envio, a base avançou com a edição de observações inline.
Essa entrega foi preservada por fast-forward. Os 70 testes dos dois arquivos
afetados passaram; build e roteiro de navegador passaram novamente nos quatro
viewports. Revisão independente final: sem achados ou alterações alheias.

Verificação pública será registrada após publicação.

Antes da integração, a main recebeu apenas o registro final de observações inline
(`b2fb3be639b9f1c53807f001f05fe3bb252885dc`). Esse avanço documental foi
preservado sem alterar a composição de código validada.
