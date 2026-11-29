# Correção — confirmação de recebimento com atualização de estoque (OFICINA)

## Contexto
Ao importar e salvar uma nota fiscal, o OFICINA registra uma **Entrada de Materiais aberta** e a conta a pagar, mas não aumenta o estoque até o recebimento. O saldo zero dos novos materiais pode ser normal até a confirmação.

## Alteração publicada
- Ação **Receber / Atualizar estoque** na lista Entrada de Materiais.
- A gravação de NF no ambiente autenticado retorna à lista e informa que o estoque ainda não foi atualizado.
- Confirmação explícita do usuário antes da entrada.
- No ambiente autenticado, a confirmação executa atualização por revisão no Supabase, mantendo entrada e movimentos do Kardex na mesma gravação. Só atualiza dados locais após o servidor confirmar.
- Recusa saldo inválido, materiais ausentes, quantidade inválida, itens duplicados, offline, sessão não sincronizada, concorrência e recebimentos cancelados.
- O status `recebida` impede registrar de novo a mesma entrada.
- Custo unitário recebe média ponderada conforme saldo anterior e custo da compra.
- Não altera a função de movimentar estoque manualmente e não recria contas a pagar.

## Testes simulados
- Recebimento de 2 itens: saldo 9→11 e 0→5; Kardex recebe duas linhas; compra passa a recebida; custo atualizado.
- Recebimento já confirmado: sem novas movimentações.
- Conflito por atualização simultânea: bloqueado sem alteração.
- Sem internet, sessão pausada, alterações pendentes, material não localizado e falha RPC: bloqueados sem mudança no servidor.
- Sintaxe JS validada e versões dos arquivos atualizadas.

## Pontos que exigem conferência antes de receber NF 3317670
- **RL (rolo) versus m (metro)**: notas contendo 1 RL e 5 RL de fitas com rolo de 20 m não devem ter as quantidades simplesmente importadas como 1 m e 5 m. Conferir a apresentação real do item. Caso o controle de estoque seja por metro e a apresentação seja 20 m por rolo, converter a quantidade e o custo unitário corretamente antes de confirmar.
- **Chapas MDF**: descrições e padrões/características devem corresponder à matéria-prima escolhida. Dois acabamentos distintos não podem ser lançados no mesmo código por engano.
- Não clicar em Movimentar para lançar o mesmo recebimento.
- O clique na ação só deve ocorrer quando o recebimento físico tiver sido conferido.

## Verificação manual ainda pendente
Não houve teste de gravação no Supabase real do usuário; a integração foi validada em ambiente simulado. Após atualizar o aplicativo, abrir Entrada de Materiais, conferir a entrada da NF, editar e corrigir unidades quando necessário, clicar Receber / Atualizar estoque, aguardar 'Sincronizado' e comparar Produtos/Kardex.
