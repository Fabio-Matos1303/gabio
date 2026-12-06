# Regras para agentes

Este repositório contém um sistema residencial com dados pessoais e financeiros. Antes de alterar código, leia `docs/product/vision.md`, `docs/architecture/overview.md` e os ADRs relacionados.

## Regras obrigatórias

- Não use dados reais em desenvolvimento, testes, prompts ou logs.
- Nunca grave segredos, tokens, dumps ou arquivos `.env` no repositório.
- Toda entrada externa e toda saída de modelo devem ser validadas por schema.
- Modelos de IA propõem comandos; não recebem SQL livre nem credenciais administrativas.
- Toda tabela de dados do usuário nasce com RLS e testes positivos e negativos.
- Não desabilite RLS para contornar falhas.
- Operações financeiras e integrações externas devem ser idempotentes e auditáveis.
- Não altere uma migration já aplicada; crie uma nova migration incremental.
- Mudanças arquiteturais duradouras exigem ADR.
- APIs gratuitas devem ter adaptador, timeout, limite, fallback e minimização de dados.
- Implementação e revisão de segurança devem ser feitas por agentes distintos.
- Deploy, migration destrutiva, mudança de permissões, novo escopo OAuth e novo custo exigem aprovação humana.
- Preserve alterações existentes e não misture refactors sem relação com a demanda.
- Antes de concluir, execute os checks proporcionais e informe exatamente o que foi ou não validado.
- Uma alteração só está concluída após ser publicada em produção e ter a versão e a disponibilidade verificadas na URL de produção. Código local, commit, build e preview são etapas intermediárias.
- Conduza a entrega até produção quando a publicação estiver autorizada no pedido ou na conversa. Se faltar autorização, acesso ou houver falha de publicação, informe o impedimento e mantenha a alteração como pendente de produção; não a declare concluída.
- Toda publicação deve incluir commit e push dos arquivos da entrega, com mensagem em inglês e sem segredos ou alterações alheias. Parta da versão remota atual, use uma cópia isolada quando houver trabalho local não relacionado e publique o commit enviado. Após o deploy, registre commit, checks, versão e disponibilidade na URL de produção; faça commit e push também do registro final de entrega. Não considere a publicação encerrada com alterações da entrega apenas locais.

Interface e mensagens para o usuário devem usar português brasileiro. Código, nomes técnicos e commits usam inglês.

## Design system obrigatório

- Desenvolva sempre mobile first: estilos base para telas móveis e aprimoramentos progressivos com `min-width` para tablet e desktop. Valide primeiro o mobile compacto.
- Antes de planejar ou desenvolver qualquer interface, leia [o design system](docs/product/design-system.md) e [as diretrizes de UI responsiva](docs/product/ui-guidelines.md).
- Adote o esboço clean aprovado em 2026-10-31: fundo creme liso, conteúdo funcional, seções em vidro líquido e ilha de navegação inferior. A referência visual está vinculada no design system.
- Não inclua frases de efeito, imagens de fundo ou decoração sem função. Preserve a legibilidade, a acessibilidade e o escopo funcional de cada modo do produto.
- O design system é a fonte de verdade visual; telas novas e alterações em telas existentes devem seguir seus componentes e critérios de aceite. A imagem é uma referência estética, não autorização para criar funcionalidades.
- Antes da entrega de uma interface, verifique os critérios do design system e os quatro viewports das diretrizes responsivas; informe o que foi efetivamente validado.

- Modais em todo o sistema seguem o padrão de Tarefas descrito em `docs/product/design-system.md`: reutilize `TaskCardDialog` e `dialog-pattern.css`, sem rodapés opacos, caixas extras de ações ou variantes visuais por módulo. Preserve as travas de confirmação financeira ao adequar controladores existentes.

## Textos e ajuda contextual

- Modais apresentam somente dados, campos e ações necessários à tarefa. Não repetir o título no corpo nem exibir parágrafos explicativos, instruções gerais ou detalhes de cálculo permanentemente.
- Explicações secundárias ficam no `HelpTooltip` compartilhado, com texto curto, acionável por toque, foco e teclado. Não criar um modal para explicar outro modal.
- Erros, validações, resultado incerto e consequências essenciais de ações destrutivas continuam visíveis no momento necessário; não esconder essas informações em tooltip.
- Revisar a densidade de texto de cada modal alterado e seguir esta regra nos demais módulos, inclusive Finanças.

## Salvamento de formulários

- Criações e edições simples feitas em formulário são concluídas pelo botão Salvar, sem tela intermediária de revisão ou segundo clique de confirmação. Esta regra vale para funcionalidades futuras. Preserve schemas, autorização, idempotência e auditoria; preparar/confirmar no gateway é protocolo interno, não uma etapa obrigatória da interface.
- Resultado incerto mantém a mesma operação e oferece Verificar salvamento, sem gerar um novo comando. Confirmações adicionais são proporcionais ao risco: estorno/arquivamento e alterações destrutivas, substituição de valores históricos, importação em lote ou conteúdo proposto por IA podem exigir revisão própria. Não aplicar esse padrão de exceção a cadastros simples.
