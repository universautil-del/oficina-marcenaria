# Solicitação de XML via Ciência da Emissão — OFICINA

- Na tela Notas fiscais → NF-e emitidas para meu CNPJ, selecione uma nota elegível e use **Solicitar XML completo**, ou marque até dez e use **Solicitar XML das selecionadas**.
- O diálogo lista número, fornecedor e valor e exige autorização explícita para o evento fiscal 210210. A solicitação não confirma a operação comercial nem recebimento.
- A fila é protegida por RLS e chave única por usuário/NF-e. O usuário não altera status, protocolo ou horário. Eventos incertos, rejeitados e já enviados não são repetidos automaticamente.
- O serviço fiscal verifica novamente destinatário, situação e prazo antes de transmitir. O prazo oficial da Ciência é de 10 dias da autorização; por precaução, como o resumo armazenado contém a data de emissão e não a autorização, a aplicação usa o limite conservador de 10 dias da emissão. Para notas não elegíveis, peça XML ao fornecedor e consulte o contador. Nos casos obrigatórios, a manifestação conclusiva deve ser realizada no prazo aplicável; a Ciência não a substitui.
- O robô assina o evento com o A1 existente e envia ao Ambiente Nacional. A distribuição DF-e continua por NSU, respeitando bloqueios e intervalos. A obtenção do XML depende da SEFAZ e pode ocorrer apenas em execução posterior.
- **Ativação separada:** a coleta existente usa NFE_SYNC_ENABLED; a transmissão de Ciência só ocorre quando a variável de repositório **NFE_CIENCIA_ENABLED** for definida como **true**. Ausente ou false: nenhuma transmissão, mesmo com solicitações na fila. Antes de ativar, confira os testes e homologue com uma única NF recente reconhecida pelo destinatário.
- Nenhum evento fiscal real foi transmitido no desenvolvimento. A assinatura/protocolo real depende de homologação controlada. Não registre Ciência para documentos desconhecidos sem orientação fiscal.
- A execução do workflow de consulta deve ser feita na branch main. Após o processamento, use Atualizar lista. Não force consultas sucessivas, nem confunda a execução verde com a aceitação de um evento.
- Para suspender, mude NFE_CIENCIA_ENABLED para false. Não desative NFE_SYNC_ENABLED se quiser manter a coleta normal.
- XML completo liberado: use Importar e lançar, revise materiais e valores, confirme recebimento físico separadamente.

Referências: NT 2020.001 (versão vigente do Portal Nacional da NF-e); NT 2016.002, serviço NFeRecepcaoEvento4.
