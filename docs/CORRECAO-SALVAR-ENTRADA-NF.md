# OFICINA — Correção da gravação de entrada da NF

## Sintoma
A mensagem genérica "Não foi possível gravar a entrada. Nenhum lançamento foi confirmado." era disparada quando `save()` retornava `false`. No modo autenticado isso pode ocorrer quando o Supabase não está ativo, a sessão está pausada por conflito/erro ou o navegador não consegue armazenar o estado local.

## Alterações
- A tela de Entrada de Materiais agora mostra o motivo provável do bloqueio em vez de esconder o estado da sincronização.
- Botão **Verificar sincronização** dentro do diálogo da NF, sem fechar a tela ou apagar os valores.
- A recuperação compara a revisão do documento no servidor antes de liberar novos lançamentos; se houver conflito, bloqueia e não sobrescreve dados.
- Para entrada **nova vinculada a NF no ambiente autenticado**, o formulário espera a confirmação do RPC `ua_atualizar_documento` e só então fecha.
- A entrada de materiais e a respectiva **única conta a pagar** são adicionadas ao mesmo documento/revisão Supabase. A NF recebe `purchaseId` nesta mesma operação.
- Impede a duplicação da mesma NF já vinculada no documento remoto.
- O estoque continua sem alterações até a confirmação do recebimento, no fluxo preexistente.
- Mantém o caminho legado de entradas manuais sem NF e edição de entradas abertas; a correção de gravação transacional aplica-se especificamente às **novas entradas vinculadas a NF**.

## Testes realizados
Cenários simulados do commit: gravação normal de uma entrada + uma conta a pagar, sessão bloqueada, offline, alterações locais pendentes, revisão divergente, NF já vinculada, material não sincronizado e falha de RPC. Em todos os bloqueios o estado remoto não foi modificado; no caso positivo o estoque permaneceu inalterado.

## Operação e verificação manual
1. Antes de reabrir o aplicativo, anote os materiais, quantidades, custos e unidades que você alterou na NF; a tela pode ser perdida ao recarregar.
2. Após abrir a NF, use **Verificar sincronização**. Se aparecer conflito ou erro de autenticação, não force salvamento nem crie outra entrada.
3. Confira que cada linha esteja vinculada à matéria-prima certa. Materiais diferentes não devem usar o mesmo cadastro apenas por terem a mesma espessura.
4. Confirme quantidade/unidade de NF, especialmente rolos (RL), caixas e peças, antes de salvar.
5. Clique em Salvar. O formulário só deve fechar depois de o Supabase confirmar o registro da entrada e da conta a pagar.
6. Confira Entrada de Materiais, Financeiro e status de sincronização. Só confirme o recebimento uma vez, quando os materiais efetivamente entrarem.
7. Verifique o Kardex após a confirmação do recebimento.

## Limites
Não houve teste direto com o Supabase de produção nem inspeção do estado real do usuário. Se uma requisição de gravação chegar ao servidor, mas a resposta se perder, o sistema bloqueia novas tentativas até reconciliação; a NF já vinculada é detectada no servidor e não é recriada.
