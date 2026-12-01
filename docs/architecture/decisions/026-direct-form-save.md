# ADR-026: Salvamento direto de formulários

- Data: 2026-12-01.
- Status: aceito por solicitação explícita do usuário; conjunto autorizado e publicado em 2026-12-01, versão finance-ui-2026.12.01.3.
- Complementa ADR-006 e ADR-025.

## Decisão

Criações e edições simples feitas manualmente em formulário não têm etapa intermediária de revisão: Salvar expressa a intenção e conclui o cadastro. Abrange contas, categorias, lançamentos, orçamentos, recorrências, parcelamentos, despesas pessoais/compartilhadas e acertos, além de renomear cadastros, ajustar a divisão padrão e registrar a conta usada em um pagamento. Essa regra deve ser aplicada em funcionalidades futuras.

O protocolo autenticado de preparar/confirmar permanece interno. O cliente valida o comando, prepara, verifica vínculo da proposta e confirma sequencialmente sob a mesma trava, sem pedir outro clique. Retém a proposta antes de confirmar, mantém a mesma chave em resultado incerto e oferece Verificar salvamento. A confirmação não é executada por efeito de montagem nem novamente após troca de rota. RLS, auditoria e append-only permanecem intactos.

Operações destrutivas (estorno/arquivamento), substituição de histórico financeiro, importação em lote e propostas de IA podem manter revisão específica proporcional ao risco. A exceção não deve ser propagada a criações simples. O arquivo CSV continua sendo uma entrada em lote a revisar, conforme ADR-025.

## Consequências

Uma única ação do usuário dispara as duas chamadas existentes. Falha anterior à confirmação permite corrigir/repetir; resposta incerta após iniciar a confirmação bloqueia nova operação e mantém a mesma proposta. Não é necessário alterar SQL, permissões nem infraestrutura. Testes cobrem envio único, rejeição antes de gravar, timeout, rota, replay e conflito definitivo. UI não apresenta identificadores internos para cadastrar ou renomear.
