# Ícones no rodapé da checklist

Status: publicado e verificado em produção em 2026-12-01.
Base: `55725a52eee61863cd1cb7d13bb8dbc5454f53c3`.

Adicionar item e excluir checklist agora são ícones de + e lixeira, agrupados
no canto inferior esquerdo do editor. Cancelar e Salvar ficam à direita, com
quebra responsiva quando necessária. Reutilizados TaskIcon, card-icon-button
e os estilos de ações existentes, sem superfícies extras.

Nomes acessíveis e tooltips preservados; alvos de 44 × 44 px. Fieldset disabled,
limite de 100 itens, confirmação de exclusão, comandos e versões permanecem.
Não há mudanças de backend, permissões, dependências ou integrações.

Validados 23 testes TaskDetailsDialog, build TypeScript/Vite/PWA, ESLint,
Prettier e whitespace. Aviso preexistente de bundle maior que 500 kB.
QA Chromium sintético em 360 × 800, 768 × 1024, 1366 × 768 e 1920 × 1080:
ícones sem texto, alinhamento à esquerda, tamanho de toque, adicionar item,
confirmar/manter checklist, ausência de overflow e axe sem violações.
Capturas dos quatro tamanhos inspecionadas. Evidências ignoradas pelo Git em
`test-results/task-card-content/footer-icons.json` e `*-checklist-footer-icons.png`.
Revisão estática por agente distinto aprovada, sem achados.
Não repetidos testes SQL, Google ou teclado físico nesta mudança visual.

Versão pública: `checklist-footer-icons-2026.12.01.1`.

Integrada à publicação de scrollbars, preservando scrollbar.css e styles.css.

## Publicação

Commit enviado: `81645d81e19e5789cc6e30256f88b6e58f6a96ac`.
URL https://gabio.fabiosmo123.workers.dev verificada em 2026-12-01,
16:35:43 America/Bahia (19:35:43 UTC). Versão e scope conferidos.
HTML, version.json, JS `index-Bat7MFoy.js`, CSS `index-BQAKGI_w.css`, manifest
e service workers responderam HTTP 200. Rodapé, ações e alvo de 44 px
confirmados nos arquivos servidos. Evidência sem dados pessoais em
`test-results/task-card-content/production-footer-icons.json`.

Workers Builds: gabio aprovado, build `53df00b7-91a9-4beb-aba0-6293f187e118`.
Supabase Preview aprovado. CI completo aprovado: application e database-security:
https://github.com/Fabio-Matos1303/gabio/actions/runs/46727876195.
Registro final enviado por commit ao remoto junto à entrega.
