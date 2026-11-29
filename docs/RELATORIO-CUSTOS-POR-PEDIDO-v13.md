# OFICINA v1.3 — Relatório de Custos por Pedido (Previsto x Realizado)

## Localização
- **Relatórios → Custos e Lucro por Pedido**, com filtro de pedido/projeto.
- **Pedidos → Custos / Lucro** abre o relatório filtrado pelo pedido escolhido.
- Exportação CSV (compatível com Excel) e impressão/PDF pelo navegador.

## Colunas e indicadores
| Indicador | Como calcular |
| --- | --- |
| Receita contratada | Valor total do pedido (itens, desconto e frete) |
| Recebido | Pagamentos registrados nas receitas vinculadas ao pedido |
| Custo previsto — materiais | Orçamento de materiais congelado manualmente; antes disso, sugestão dinâmica da lista do pedido pelo custo cadastrado atualmente |
| Custo previsto — serviços | Mão de obra, transporte, instalação e outros inseridos em **Definir previsto** |
| Custo realizado — materiais | Somatório das saídas no Kardex com `orderId` e `delta < 0`, multiplicadas pelo custo unitário do instante da baixa |
| Custo realizado — materiais antigos | Fallback para o custo atual do cadastro, marcado como **estimado**, pois não há custo histórico na movimentação anterior |
| Custo realizado — extras | Lançamentos gerenciais por pedido em **+ Registrar gasto**, sem criar novas contas a pagar |
| Financeiro direto | Despesas `kind=pagar` com `orderId` e **sem** `purchaseId`; compras ao estoque não são custos de projeto até o consumo |
| Resultado previsto | Receita contratada − custo previsto |
| Resultado realizado | Receita contratada − custo realizado apurado, podendo estar parcial |
| Margem | Resultado ÷ receita contratada × 100 |
| Diferença de custos | Realizado − previsto; positivo significa gasto acima do esperado |

## Persistência
- `orderCostBudgets`: orçamento de custos previsto por pedido.
- `orderCostEntries`: gastos gerenciais realizados, vinculados a pedido e categoria.
- O Supabase autenticado salva ambos no **mesmo documento JSON por revisão** já utilizado pelo OFICINA. As operações de gravação exigem sessão conectada, ausência de pendências e confirmação da RPC.
- Não altera os módulos de pagamentos, compras, recebimento ou estoque. Apenas registra `unitCost` nas novas saídas de materiais para produção.

## Como utilizar
1. Acesse **Pedidos → Custos / Lucro**.
2. No começo do projeto, clique **Definir previsto** e informe valores esperados para materiais, mão de obra, transporte, instalação e outros.
3. Quando iniciar a produção e der baixa nos materiais, o custo real será obtido das saídas no Kardex.
4. Registre gastos extras não cadastrados no Financeiro, usando **+ Registrar gasto**.
5. Acompanhe previsão, custo efetivo, desvio, lucro e margem. Exporte CSV ou imprima/PDF.

## Limitações e conferências
- Este é um **resultado gerencial**, não lucro líquido contábil: impostos, despesas gerais fixas, pró-labore e outros custos não vinculados não são presumidos.
- Um pedido sem registros de mão de obra ou de custos indiretos pode parecer mais lucrativo do que realmente é. Conferir antes de concluir.
- Recebimento do cliente não substitui receita contratada nem prova lucro: aparece separado para análise de caixa.
- Não duplicar gastos: quando uma despesa de serviço já constar no Financeiro vinculada ao pedido, **não lançar de novo** como gasto manual.
- Uma compra (NF) com material destinado ao estoque **não** é despesa do projeto até existir uma saída vinculada ao pedido.
- Movimentações de estoque anteriores à instalação desta versão podem usar preço atual como estimativa.
- Pedidos anteriores sem planejamento salvo exibem sugestão dinâmica de materiais; fixe o previsto antes de comparar e confira materiais sem custo.
- Custo de produção não fica automaticamente completo até registrar todos os gastos efetivos.

## Testes simulados
- Modelo: pedido vendido por R$ 1.000, custo previsto R$ 380, realizado R$ 370, lucro previsto R$ 620, realizado R$ 630; excluiu compras gerais do estoque. **Passou**.
- Marca as movimentações antigas sem `unitCost` como estimativas. **Passou**.
- Salvamento seguro de previsto, custo realizado, atualização sem duplicação e exclusão via revisão no Supabase simulado. **Passou**.
- Rede offline, dados não sincronizados e revisões divergentes: bloqueio de gravações. **Passou**.
- Sintaxe JavaScript dos módulos alterados. **Passou**.
- **Pendente:** homologação com dados fictícios no navegador e Supabase real, PC e celular, antes de confiar nos resultados para decisões.

## Checklist de aceite
- [ ] Selecionar um pedido e confirmar valor contratado e recebido
- [ ] Salvar o previsto e verificar após reabrir
- [ ] Conferir duas saídas de materiais e custo histórico
- [ ] Conferir movimentações antigas marcadas como estimadas
- [ ] Registrar, editar e excluir um gasto gerencial
- [ ] Vincular despesa financeira direta e confirmar que compra de estoque não duplica custo
- [ ] Exportar CSV e testar Impressão/PDF
- [ ] Conferir conflitos de sincronização entre dois dispositivos
