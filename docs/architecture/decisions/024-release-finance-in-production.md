# ADR 024 Ativação do financeiro em produção

- Data: 2026-11-30.
- Status: aceito; publicação autorizada pelo usuário.

O usuário autorizou publicar o módulo financeiro desenvolvido e validado localmente. Remover o bloqueio incondicional por `DEV` permite que `VITE_TASKS_MVP=false` habilite a edição completa também em produção. Sem essa seleção, o comportamento da aplicação continua sendo o modo de tarefas.

Os comandos de build da entrega selecionam explicitamente a edição completa. Não dependem de alterar variáveis ou credenciais no provedor de hospedagem. A integração Telegram permanece oculta no build, pois suas RPCs não fazem parte da entrega e não estão instaladas no projeto de produção. Isso não altera os escopos ou a configuração das integrações Google já publicadas.

Aplicar as oito migrations financeiras em ordem, com limite de espera por locks, antes de servir o frontend. Não reexecutar migrations antigas de Tarefas, já substituídas pelas versões canônicas remotas. Preservar todas as melhorias remotas de prioridades, seleção mobile, controles e edição de tarefas.

Uma reversão deve publicar novamente o frontend anterior, mantendo schemas e históricos financeiros. Não excluir tabelas nem reescrever eventos confirmados. Não há mudança de custo ou novo escopo OAuth.
