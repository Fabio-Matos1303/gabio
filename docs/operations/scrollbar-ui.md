# Scrollbar da interface

Status: publicada e verificada em produção em 2026-12-01.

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

Versão publicada: `styled-scrollbar-2026.12.01.1`.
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

## Produção verificada

Implementação enviada na branch da entrega: `8d81c96281dc8fd32b311da2ab1c26acf363c5b4`.
Commit integrado e publicado: `55725a52eee61863cd1cb7d13bb8dbc5454f53c3`.
O avanço final da main preservou o registro de observações inline descrito abaixo.

URL: https://gabio.fabiosmo123.workers.dev.
Verificação pública em 2026-12-01 às 16:34 no horário de Brasília (19:34 UTC):
`/version.json` confirmou `styled-scrollbar-2026.12.01.1` e escopo
`household-personal-finance`.

HTTP 200 confirmado em `/`, `/version.json`, `/manifest.webmanifest`, `/sw.js`,
`/registerSW.js`, `/assets/index-D2M9SORt.js` e `/assets/index-BAyvjC0p.css`.
O CSS servido contém `scrollbar-color`, a cor sálvia `#748477` e as regras de
alto contraste. Evidência local: `test-results/scrollbar/production.json`.

Checks remotos aprovados no commit publicado: Workers Builds: gabio,
Supabase Preview, application e database-security.
[CI da publicação](https://github.com/Fabio-Matos1303/gabio/actions/runs/46727288948).
Não houve autenticação nem uso de dados pessoais em produção.

Este registro final é enviado em commit posterior à publicação, na branch da
entrega e na main. As alterações do workspace original continuam preservadas.

Durante o registro, a main recebeu `81645d81e19e5789cc6e30256f88b6e58f6a96ac`
(ícones de checklist). O commit documental parte desse avanço e preserva seus
arquivos e sua versão. A scrollbar permanece herdada do commit publicado acima.

Antes da integração, a main recebeu apenas o registro final de observações inline
(`b2fb3be639b9f1c53807f001f05fe3bb252885dc`). Esse avanço documental foi
preservado sem alterar a composição de código validada.
