# Ícones no rodapé da checklist

Status: validado, publicação em andamento em 2026-12-01.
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

Versão preparada: `checklist-footer-icons-2026.12.01.1`.

Integrada à publicação de scrollbars, preservando scrollbar.css e styles.css.
