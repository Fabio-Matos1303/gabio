# Backup financeiro compartilhado

Data: 2026-11-30. Status: desenvolvimento local; pendente de produção. Decisão: [ADR 022](../architecture/decisions/022-shared-finance-backup.md).

## Escopo

Por orientação do usuário, conversão do histórico anterior e divergências foram retiradas desta etapa. O histórico legado permanece separado, sem migração automática.

A área Casa agora oferece **Baixar backup compartilhado**. O arquivo JSON v2 contém o histórico inteiro da residência: compras, cotas, acertos, estornos, relações de substituição e categorias compartilhadas, inclusive arquivadas. Não segue o filtro mensal da tela. Valores são centavos em texto, sem conversão para ponto flutuante.

Não inclui contas, movimentos privados, receitas pessoais, dados de perfil, credenciais, propostas ou recibos de comandos. O relatório mensal pessoal e as exportações v1 continuam disponíveis com seus próprios escopos. Este arquivo não é um backup completo do sistema ou do financeiro privado.

## Implementação

- `packages/contracts/src/finance-backup.ts`: schema estrito, referências, unicidade, somas exatas, inversos, relações de correção, UUIDs normalizados e datas realizadas no fuso da residência.
- `20261130190151_finance_shared_backup.sql`: RPC `export_shared_finance`, em um único snapshot, residência derivada da sessão e associação atual obrigatória. Sem novos grants de escrita ou tabelas.
- `FinanceBackupControl.tsx` e `finance-shared-backup.ts`: solicitação explícita, validação antes do download, liberação do Blob e descarte de resultados após navegação/desmontagem. Sem cache persistente.
- `scripts/operations/finance-shared-restore.mts`: validação e restauração operacional em destino local fixo, sem aceitar URL, credenciais ou SQL do arquivo.

Limites: 10.000 eventos, 20.000 cotas, 1.000 categorias e 5.000 substituições. Acima do limite, a exportação falha sem gerar arquivo parcial. A RPC tem timeout de cinco segundos. A ferramenta limita arquivos a 25 MiB. O checksum identifica o conteúdo restaurado na auditoria; não prova autenticidade ou origem de um arquivo recebido.

## Restauração isolada

Validar um arquivo local, sem gravação ou conexão ao banco:

```powershell
node scripts/operations/finance-shared-restore.mts CAMINHO_DO_ARQUIVO --check
```

A saída contém contagens e SHA-256, sem imprimir valores financeiros ou IDs de pessoas. Arquivo inválido ou falha de banco produz mensagem genérica, sem registrar linhas ou comandos contendo dados do arquivo.

Para aplicar no sandbox provisionado:

```powershell
node scripts/operations/finance-shared-restore.mts CAMINHO_DO_ARQUIVO --apply-local
```

O único destino aceito é `gabio-finance-restore-qa`, com label `com.gabio.purpose=finance-restore-qa` e configuração de banco `gabio.restore_sandbox=on`. Usa o socket interno `/var/run/postgresql`; não aceita host remoto. É necessário aplicar o schema atual e provisionar identidades sintéticas e associações separadamente. O arquivo não cria usuários nem autoriza associações.

O destino deve ter o ledger e categorias da residência vazios, sem propostas pendentes, integrações, credenciais, outbox ou vínculos de calendário. Todas as identidades referenciadas precisam existir; identidades associadas a outra residência são rejeitadas. Uma transação, com locks e timeouts, mantém RLS, triggers e constraints ativos, preserva IDs e centavos e grava uma única auditoria com checksum e contagem.

Para categorias de ex-membros, a ferramenta preserva o autor histórico mediante estágio temporário das associações no sandbox bloqueado. Recoloca exatamente membros atuais, papéis e datas originais antes do commit. Não altera associações de outra residência. A restrição sobre integrações impede efeitos colaterais do trigger de saída de membros.

Tentativa repetida em destino preenchido é rejeitada, sem duplicar ou sobrescrever registros. Qualquer falha desfaz inclusive categorias e associações temporárias. Restauração em ambiente compartilhado ou produção não é suportada por esta ferramenta e exige aprovação e procedimento específicos.

## Verificação

Dados exclusivamente sintéticos; nenhum ambiente remoto foi alterado.

- pgTAP: 619 verificações em 20 arquivos, incluindo 19 casos novos de exportação e isolamento.
- Ensaio real: `node scripts/test-finance-backup.mts`, com roundtrip de compra, estorno, substituição, cotas, acerto e categoria arquivada de ex-membro; igualdade de valores, IDs, relações e associações; RLS ativa e ausência de caixa privado.
- Falha sintética após gravação de categorias/eventos: rollback integral, associações preservadas e nenhuma auditoria de sucesso. Nova tentativa após remover a falha funciona; repetição após sucesso é rejeitada.
- Testes dos pacotes: 251 aprovados (46 de contratos, 30 de domínio, cinco de roteamento e 170 da aplicação web). A suíte completa passou; depois foi repetida a de contratos com o último caso acrescentado. A camada nova tem sete testes de contratos e três de UI.
- Tipos do workspace, lint dos arquivos da entrega e formatação: aprovados. Build PWA aprovado; permanece o aviso preexistente de chunk JavaScript maior que 500 kB. A suíte web registra avisos de `scrollTo` não implementado no jsdom; nenhum teste falhou.
- Interface: download JSON e fluxos financeiros anteriores passaram em 360 × 800, 768 × 1024, 1366 × 768 e 1920 × 1080. Capturas finais inspecionadas nos quatro tamanhos; backup após os lançamentos mantém o resumo e registro de despesas prioritários no mobile. O axe WCAG 2 A/AA, ausência de overflow, fonte ampliada, transparência reduzida e foco dos diálogos passaram. Uma falha inicial de contraste no texto secundário do novo bloco foi corrigida e a execução completa repetida.
- Revisão independente: sem bloqueadores nos caminhos revisados; revisor executou 19 pgTAP, seis testes de contratos, três de UI e roundtrip real, incluindo autor histórico e rollback. O sétimo teste de contrato foi acrescentado e executado pelo implementador depois da revisão.

Evidências sintéticas: `test-results/finance-sharing/report.json`, capturas `*-overview.png` e `test-results/finance-backup/synthetic-shared.json` (ignorados pelo Git). O servidor de prévia já estava ativo na porta 5187 e foi reutilizado. Validar leitores de tela reais, aparelho físico e Auth/PostgREST integrado permanece pendente; o ensaio de UI usa gateway sintético e o ensaio SQL é separado.

## Próximas pendências

As [preferências individuais e consultas da Casa](finance-household-development.md) foram implementadas no incremento seguinte. Permanecem homologação integrada com Auth e PostgREST; aparelho físico e leitor de tela; planejamento, recorrências, parcelas previstas e itens. Conversão do histórico e divergências não fazem parte desta etapa.

Não houve commit, push ou deploy. Publicação e verificação de versão/disponibilidade em produção seguem pendentes de autorização humana conforme `AGENTS.md`. As demais alterações locais foram preservadas.
