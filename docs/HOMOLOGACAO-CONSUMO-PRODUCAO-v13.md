# Homologação — Consumo de materiais na produção (OFICINA v1.3)

## Escopo
Formulário em **Produção > + Consumo de materiais** para registrar consumo **adicional** de pedidos em produção cujo estoque inicial já tenha sido baixado. Registra movimentações negativas na mesma operação, com `orderId`, `batchId` e observação, sem modificar o estado do pedido.

## Pré-requisitos
- Executar somente em ambiente de testes, com banco Supabase separado ou dados fictícios.
- Fazer backup verificável antes dos testes.
- Confirmar sincronização entre dispositivos antes de comparar saldos.
- Um pedido em status `producao`, `stockState=baixado`, com materiais cadastrados e saldo disponível.

## Casos obrigatórios
- [ ] A tela Produção apresenta o botão; outras telas permanecem intactas.
- [ ] Pedido fora de produção ou com baixa inicial pendente não aceita consumo.
- [ ] Lançar dois materiais distintos: atualizar ambos os saldos e registrar ambos no Kardex.
- [ ] Lançar o mesmo material duas vezes no formulário: somar quantidades e gerar uma movimentação consolidada.
- [ ] Quantidade nula, negativa, não numérica ou inferior a 0,001: recusar operação.
- [ ] Quantidade superior ao estoque livre (descontadas reservas de outros pedidos): recusar sem modificar nada.
- [ ] Falha de gravação local: restaurar todos os saldos e movimentações.
- [ ] Cancelar formulário: nenhuma alteração.
- [ ] Reabrir o pedido: registrar somente consumo adicional, sem duplicar a baixa inicial.
- [ ] Conferir Kardex, custo estimado e vínculo ao pedido.
- [ ] Testar no computador e celular.
- [ ] Confirmar persistência no Supabase e leitura após recarregar, inclusive após perda de rede.
- [ ] Simular edições concorrentes em dispositivos diferentes e conferir tratamento de conflitos.

## Limitações atuais
- O registro é lançado inicialmente no estado local em memória e agendado para sincronização pelo módulo existente. A operação não é uma transação atômica garantida no servidor Supabase.
- Não há integração automatizada de estorno/edição deste lote.
- Não há bloqueio transacional servidor contra submissão concorrente em dois aparelhos. Não liberar em produção sem validar conflitos e recuperação.
- Não habilitar em `main` sem homologação.

## Situação da publicação
- O recurso é carregado apenas em `preview-v1/index.html`, destinado a testes com dados fictícios.
- O acesso autenticado de produção (`preview-v1/seguro.html`) permanece sem o novo script.
- Testes simulados do formulário: baixa de dois materiais, agregação de material repetido, bloqueio de saldo insuficiente e de reservas, rollback de falha de gravação e cancelamento — todos passaram em 28/11/2026.
- A publicação **não significa homologação de produção**. A sincronização em Supabase real e os testes no navegador ainda são pendências.
