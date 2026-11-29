# Cadastro de matéria-prima a partir de uma linha da NF

## Alteração
Na tela **Conferir entrada da NF**, cada item passa a ter o botão **+ Cadastrar material**, junto ao campo Matéria-prima.

- Abre `productModal('', 'materia-entrada')` sem fechar a entrada da NF.
- Preenche a descrição a partir do item da NF e sugere custo unitário; sugere a unidade apenas quando conhecida.
- Exige confirmação da unidade para códigos não mapeados, como **RL** (rolo), e orienta conferir conversões antes de salvar.
- Após o cadastro bem-sucedido, atualiza os combos e seleciona o novo material **na mesma linha**, sem adicionar outra linha e preservando quantidade e custo já lançados.
- O botão geral **+ Cadastrar matéria-prima** passa a priorizar a primeira linha ainda sem vínculo.
- Não adiciona estoque nem financeiro no cadastro de material: o saldo inicial é zero, a entrada cria uma única despesa no salvamento da compra e o estoque só é incrementado no recebimento confirmado, seguindo o fluxo já existente.
- Se o nome e a unidade já coincidirem com um material existente, oferece reutilizá-lo.
- Se o cadastro for cancelado, nenhuma seleção ou quantidade é alterada.

## Verificações realizadas
- Sintaxe de `upgrade.js`: OK.
- Testes com DOM simulado de NF CH: sugestão de chapa, descrição/custo preservados, seleção da nova matéria-prima na linha após salvar.
- Teste NF RL: exigência de escolha de unidade, sem conversão automática.
- Testes com DOM simulado de cancelamento, reutilização de matéria-prima e preservação de quantidade.
- Referências de versão do JS e inclusão do CSS verificadas nas páginas `preview-v1/index.html` e `preview-v1/seguro.html`.

## Testes de aceitação ainda recomendados
1. Abrir uma NF real apenas para conferência; **não salvar** até conferir todos os itens.
2. Cadastrar uma matéria-prima ausente diretamente no item da NF. Conferir se foi selecionada na linha original.
3. Conferir quantidade, unidade, custo unitário e total da nota, principalmente para **RL**, **CX**, **PCT**.
4. Testar cancelamento do cadastro, novo cadastro e reutilização de item existente.
5. Salvar uma entrada de teste, confirmar que financeiro registrou uma única conta e que estoque não foi incrementado antes de confirmar recebimento.
6. Confirmar entrada de teste e verificar o Kardex.
7. Confirmar status **Sincronizado** no Supabase e checar no celular.
