# Liberação — Consumo adicional de materiais na produção (OFICINA v1.3)

## Escopo e funcionamento
- Tela **Produção**: botão **+ Consumo de materiais**.
- Apenas pedidos com `status=producao` e `stockState=baixado`; não refaz o consumo inicial.
- Confirmação agrupada de quantidades, registro por `batchId` e `orderId` no Kardex e atualização dos produtos.
- Em acesso autenticado (`preview-v1/seguro.html`) a operação é confirmada no Supabase **antes** de atualizar o banco local.
- Utiliza a RPC existente `ua_atualizar_documento` com revisão esperada. Exige login, conexão online, sessão sincronizada, saldo livre (excluídas reservas de outros pedidos) e ausência de operação concorrente.
- A repetição da **mesma operação com o mesmo batchId** consulta o servidor e evita nova baixa.
- Mantém a página de teste `preview-v1/teste-consumo.html` isolada com dados fictícios.

## Verificações realizadas no código
1. Sintaxe JavaScript dos módulos alterados validada.
2. Integração: script do formulário carregado após o módulo Supabase no portal autenticado.
3. Testes com Supabase simulado: baixa de 3 unidades, repetição idempotente, falta de estoque livre, conflito de revisões, modo offline, alteração local não sincronizada e falha de RPC.
4. Testes da interface demonstrativa: múltiplos materiais, item duplicado consolidado, cancelamento e rollback de gravação local.
5. Estilo responsivo para celular.

## Limitações e orientação
- **Não foi testado com a conta Supabase real**, nem há confirmação operacional do ambiente publicado no navegador.
- Primeiro lançamento após a publicação: realizar um consumo **adicional pequeno** em um pedido real elegível, conferir Kardex, estoque, status Sincronizado e leitura após reabrir o sistema, e guardar backup verificado.
- Não repetir manualmente um lançamento se a rede falhar ou ficar status **não confirmado**; verificar a nuvem e o Kardex antes.
- A criação de movimentações/baixas de pedido fora deste formulário continua conforme os módulos preexistentes. Este lançamento usa revisão transacional do documento, mas não transforma o sistema em estoque transacional por item.
- Em caso de problema, retirar somente as referências ao módulo e ao método `commitProductionConsumption` e restaurar a revisão anterior do código; não editar manualmente as movimentações sem reconciliação.

## Link
- Produção autenticada: `https://universautil-del.github.io/oficina-marcenaria/oficina.html#producao`
- Demonstração isolada: `https://universautil-del.github.io/oficina-marcenaria/preview-v1/teste-consumo.html#producao`
