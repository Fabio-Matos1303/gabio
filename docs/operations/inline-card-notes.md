# Observações no cartão e ações de checklist

Status em 2026-12-01: publicado em produção e verificado sob a autorização
mantida nesta conversa.

Base remota: `86a2ce5691bd911416434ffa68535c9fae293524`.
Branch: `codex/inline-card-notes`, na cópia isolada existente. Preservadas as
publicações recentes de finanças e o padrão compartilhado de modais.

## Comportamento

- Criar checklist exibe somente o ícone “+”, com nome acessível e alvo de 44 px.
- Observações ficam em uma textarea diretamente no cartão, sem caneta nem
  descrição de exemplo. O conteúdo existente é preservado. Não há foco
  automático ao abrir o cartão, evitando acionar o teclado no mobile.
- Salvar e Cancelar aparecem apenas quando o texto difere do valor inicial.
  Voltar ao texto original deixa de bloquear outras ações. Salvar mantém a
  versão capturada na primeira alteração, inclusive após atualização remota.
- Fechar com alterações não salvas pede confirmação em modal do sistema.
  Cancelar restaura o valor confirmado. Salvar e cancelar devolvem o foco à
  textarea, sem atravessar outro modal ou focar conteúdo desmontado.
- Salvamento em andamento bloqueia fechamento, status e propriedades.
  Pendências, conflitos, revogação de acesso, limite de 10.000 caracteres e
  modo somente leitura continuam protegidos. A fila e os comandos existentes
  permanecem idempotentes; cancelar um rascunho não cancela comandos enviados.
- “+ Item” e a ação direta de exclusão da checklist usam os controles
  secundários do sistema: fundo creme, borda fina, raio de 12 px, tipografia
  herdada e área mínima de 44 px. Nenhum rodapé opaco ou container novo.

## Validação

- 70 testes direcionados de App e TaskDetailsDialog aprovados na base atual,
  incluindo quatro novos casos de edição inline, descarte, validação e trava
  durante salvamento. Preservados testes de versão concorrente, conteúdo
  revogado, fila e status da atividade.
- ESLint dos componentes/testes/scripts alterados, Prettier, whitespace e build
  TypeScript/Vite/PWA aprovados. Permanecem os avisos anteriores de bundle
  acima de 500 kB e scrollTo no jsdom.
- QA Chromium exclusivamente sintético em 360 × 800, 768 × 1024, 1366 × 768 e
  1920 × 1080, começando pelo mobile. Tráfego externo bloqueado. Capturas dos
  quatro tamanhos inspecionadas visualmente após integração à base atual.
- Conferidos textarea vazia pronta para digitar, ausência da caneta/descrição,
  somente “+”, cancelar, confirmar descarte, continuar editando, salvar e foco.
  “+ Item” medido nos quatro viewports: fundo `#faf8f2`, borda de 1 px, raio
  de 12 px, largura compacta e altura mínima de 44 px. Axe sem violações.
- Roteiro completo dos cartões aprovado: propriedades, notas inline, itens,
  checklists, ordem, título, conclusão protegida, teclado, fallback sem blur,
  contraste amostrado e texto ampliado de 200% no mobile. Sem overflow da
  página ou dos diálogos.
- Revisão por agente distinto aprovada, incluindo a composição após rebase.
- Não foram alterados finanças, banco, permissões, dependências ou integrações.
  Testes SQL e Google não foram refeitos localmente; o CI remoto executa os
  checks completos. Não houve teste com teclado Android/iPad físico.

Os scripts de QA foram atualizados para editar notas no cartão. Evidências em
`test-results/task-card-content/inline-notes.json`, `report.json`, capturas
`*-inline-notes-empty.png` e `*-checklist-button-style.png`.

## Publicação verificada

- Commit da implementação enviado à main: `212637eb515b1434fc68457e5b7a7eb2e258afe8`.
- Versão pública: `inline-card-notes-2026.12.01.1`, preservando o escopo
  `household-personal-finance`.
- URL: https://gabio.fabiosmo123.workers.dev, verificada em 2026-12-01 às
  12:01:50 de America/Bahia (15:01:50 UTC).
- HTML, version.json, JS `index-C-XoMoQB.js`, CSS `index-BBMmTNVs.css`,
  manifest e service workers responderam HTTP 200. Confirmados na saída
  publicada o formulário inline, a confirmação de descarte e os estilos de
  notas/checklist e alvo de 44 px. Evidência sintética sem dados pessoais:
  `test-results/task-card-content/production-inline-notes.json`.
- CI completo aprovado: application e database-security, execução
  https://github.com/Fabio-Matos1303/gabio/actions/runs/46673840916.
- Supabase Preview e Workers Builds: gabio aprovados. Build de produção:
  `02ded4ff-0e53-46a3-8f93-79d575e90792`.
- Este registro final acompanha a entrega com commit e envio ao remoto.
