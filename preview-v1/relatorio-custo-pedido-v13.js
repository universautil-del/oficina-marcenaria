'use strict';
/* OFICINA v1.3 — Custos por pedido: previsto x realizado.
   Relatório gerencial: compras de estoque não são custos do pedido antes do consumo.
   Históricos sem custo unitário da baixa são estimados com o cadastro atual. */
(function(){
 const CATEGORIES=[
  ['materiais','Materiais consumidos'],
  ['maoObra','Mão de obra'],
  ['transporte','Transporte e frete'],
  ['instalacao','Instalação'],
  ['outros','Outros custos diretos']
 ];
 const TYPES=CATEGORIES.filter(x=>x[0]!=='materiais');
 const r2=n=>Math.round((Number(n)+Number.EPSILON)*100)/100;
 const fmt=n=>Number(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
 const escHtml=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
 const dec=n=>Number(n||0).toLocaleString('pt-BR',{maximumFractionDigits:3});
 const today=()=>new Date().toISOString().slice(0,10);
 const guid=()=>typeof crypto!=='undefined'&&typeof crypto.randomUUID==='function'?crypto.randomUUID():'cost-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
 const state={orderId:null};
 const records=()=>Array.isArray(db.orderCostEntries)?db.orderCostEntries:[];
 const budgets=()=>Array.isArray(db.orderCostBudgets)?db.orderCostBudgets:[];
 const orders=()=>Array.isArray(db.orders)?db.orders.filter(o=>o&&o.status!=='cancelado').slice().sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))):[];
 const selected=()=>orders().find(o=>String(o.id)===String(state.orderId))||orders()[0]||null;
 function estimateMaterials(order){
  const arr=Array.isArray(order.materials)?order.materials:[];
  let missing=0;
  const items=arr.map(i=>{
   const p=(db.products||[]).find(x=>String(x.id)===String(i.productId));
   const q=Number(i.quantidade);
   const c=Number(p?.custo);
   if(!p||!Number.isFinite(c)||c<=0||!Number.isFinite(q)||q<=0)missing++;
   return {productId:i.productId,nome:p?.nome||'Material não encontrado',quantidade:q,custoUnitario:p?.custo,
    valor:Number.isFinite(q)&&q>0&&Number.isFinite(c)&&c>=0?r2(q*c):0,
    missing:!p||!(c>0)};
  });
  return {items,total:r2(items.reduce((s,i)=>s+i.valor,0)),missing};
 }
 function model(order){
  const budget=budgets().find(b=>String(b.orderId)===String(order.id))||null;
  const estimate=estimateMaterials(order);
  const planned={};
  for(const [key] of CATEGORIES)planned[key]=r2(Math.max(0,Number(budget?.[key]??(key==='materiais'?estimate.total:0))||0));
  const actual=Object.fromEntries(CATEGORIES.map(([key])=>[key,0]));
  const moves=(db.stockMovements||[]).filter(m=>String(m.orderId)===String(order.id)&&Number(m.delta)<0);
  let uncertain=0,missingCosts=0;
  const materialLines=moves.map(m=>{
   const product=(db.products||[]).find(p=>String(p.id)===String(m.productId));
   const quantity=Math.abs(Number(m.delta));
   const hasSnapshot=m.unitCost!==undefined&&m.unitCost!==null&&Number.isFinite(Number(m.unitCost))&&Number(m.unitCost)>=0;
   const fallback=Number(product?.custo);
   const valid=hasSnapshot||(Number.isFinite(fallback)&&fallback>0);
   const cost=hasSnapshot?Number(m.unitCost):fallback;
   if(!hasSnapshot&&valid)uncertain++;
   if(!valid)missingCosts++;
   const total=valid?r2(quantity*cost):null;
   if(total!==null)actual.materiais=r2(actual.materiais+total);
   return {name:String(product?.nome||m.nome||'Material excluído'),qty:quantity,
    unit:product?.unidade||'un',unitCost:valid?cost:null,value:total,
    estimated:!hasSnapshot&&valid,date:m.date||'',note:m.note||''};
  });
  const extra=records().filter(x=>String(x.orderId)===String(order.id));
  extra.forEach(x=>{if(TYPES.some(([key])=>key===x.category))actual[x.category]=r2(actual[x.category]+Number(x.amount||0))});
  const finance=(db.transactions||[]).filter(t=>String(t.orderId)===String(order.id)&&t.kind==='pagar'&&!t.purchaseId);
  const financeTotal=r2(finance.reduce((s,t)=>s+(Number(t.valor)||0),0));
  const totalPlanned=r2(Object.values(planned).reduce((s,v)=>s+v,0));
  const totalActual=r2(Object.values(actual).reduce((s,v)=>s+v,0)+financeTotal);
  const revenue=r2(orderTotal(order));
  const received=r2(orderPaid(order));
  const resultPlanned=r2(revenue-totalPlanned);
  const resultActual=r2(revenue-totalActual);
  return {order,budget,estimate,planned,actual,materialLines,extra,finance,financeTotal,
   totalPlanned,totalActual,revenue,received,resultPlanned,resultActual,
   marginPlanned:revenue>0?resultPlanned/revenue*100:null,
   marginActual:revenue>0?resultActual/revenue*100:null,
   uncertain,missingCosts,partial:order.status!=='entregue'||missingCosts>0||
    moves.length===0||(!budget&&estimate.missing>0)};
 }
 function percent(n){return Number.isFinite(n)?n.toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1})+'%':'—'}
 function row(label,a,b){const delta=r2(b-a);return '<tr><td>'+escHtml(label)+'</td><td>'+fmt(a)+'</td><td>'+fmt(b)+'</td><td class="'+(delta>0?'ua-cost-high':'')+'">'+(delta>0?'+':'')+fmt(delta)+'</td></tr>'}
 function panel(){
  const options=orders();if(!options.length)return '<section class="panel gap-top" id="uaCostPanel"><h3>Custos e lucro por pedido — Previsto x Realizado</h3><p class="muted">Cadastre um pedido para acompanhar os custos e a margem.</p></section>';
  const order=selected();if(!order)return '';
  state.orderId=order.id;
  const x=model(order),delta=r2(x.totalActual-x.totalPlanned);
  const select='<select id="uaCostOrder" aria-label="Selecionar pedido para analisar custos">'+options.map(o=>'<option value="'+escHtml(o.id)+'"'+(String(o.id)===String(order.id)?' selected':'')+'>'+escHtml((o.controlCode||'Pedido #'+o.number)+' · '+(o.clientNome||'Sem cliente')+(o.projectNome?' · '+o.projectNome:''))+'</option>').join('')+'</select>';
  const rows=CATEGORIES.map(([key,name])=>row(name,x.planned[key],x.actual[key])).join('')+
   row('Despesas diretas vinculadas no Financeiro',0,x.financeTotal);
  const movements=x.materialLines.length?x.materialLines.map(m=>'<tr><td>'+escHtml(m.name)+'</td><td>'+dec(m.qty)+' '+escHtml(m.unit)+'</td><td>'+(m.unitCost===null?'Não informado':fmt(m.unitCost))+(m.estimated?' <small class="ua-cost-est">estimado</small>':'')+'</td><td>'+(m.value===null?'Indisponível':fmt(m.value))+'</td></tr>').join(''):'<tr><td colspan="4" class="muted">Ainda não existem baixas de materiais vinculadas a este pedido.</td></tr>';
  const actuals=x.extra.map(e=>'<tr><td>'+escHtml((TYPES.find(z=>z[0]===e.category)||[])[1]||e.category)+'</td><td>'+escHtml(e.description||'Sem descrição')+'</td><td>'+escHtml(e.date||'')+'</td><td>'+fmt(e.amount)+'</td><td><button class="btn small" type="button" data-cost-action="edit" data-id="'+escHtml(e.id)+'">Editar</button> <button class="btn small" type="button" data-cost-action="delete" data-id="'+escHtml(e.id)+'">Excluir</button></td></tr>').join('');
  const flags=[
   x.uncertain?x.uncertain+' movimentação(ões) de materiais usam custo cadastrado atualmente, não custo histórico.':'',
   x.missingCosts?x.missingCosts+' movimentação(ões) sem preço disponível; o custo total pode estar subestimado.':'',
   !x.budget?'O previsto de materiais foi calculado agora pelo custo atual do cadastro. Salve o orçamento de custos para fixar a referência.':'',
   x.financeTotal?'Despesas a pagar diretamente vinculadas ao pedido foram incluídas; compras para estoque não são somadas aqui.':'',
   'Lançamentos manuais aqui são gerenciais, não criam despesas no Financeiro. Não repita gastos já vinculados ao pedido no Financeiro.',
   'Lucro gerencial: não inclui impostos, pró-labore ou custos fixos que não tenham sido registrados. O realizado permanece parcial até conferir todos os gastos.'
  ].filter(Boolean);
  return '<section class="panel gap-top ua-cost-panel" id="uaCostPanel">'+
    '<div class="ua-cost-head"><div><h3>Custos e Lucro por Pedido</h3><p class="muted">Comparativo Previsto x Realizado · Independente do filtro de datas dos relatórios gerais.</p></div>'+
    '<div class="ua-cost-actions"><button class="btn small" type="button" data-cost-action="budget">Definir previsto</button><button class="btn small" type="button" data-cost-action="add">+ Registrar gasto</button><button class="btn small" type="button" data-cost-action="csv">Exportar CSV</button><button class="btn small" type="button" data-cost-action="print">Imprimir / PDF</button></div></div>'+
    '<label for="uaCostOrder" class="ua-cost-label">Pedido / projeto</label>'+select+
    '<div class="ua-cost-kpis"><div><span>Valor contratado</span><strong>'+fmt(x.revenue)+'</strong></div><div><span>Recebido do cliente</span><strong>'+fmt(x.received)+'</strong><small>Restante: '+fmt(Math.max(0,x.revenue-x.received))+'</small></div><div><span>Lucro previsto</span><strong>'+fmt(x.resultPlanned)+'</strong><small>Margem '+percent(x.marginPlanned)+'</small></div><div><span>'+(x.partial?'Resultado realizado (parcial)':'Resultado realizado')+'</span><strong>'+fmt(x.resultActual)+'</strong><small>Margem '+percent(x.marginActual)+'</small></div></div>'+
    '<div class="ua-cost-tag"><strong>'+(x.partial?'Apuração parcial':'Apuração do pedido')+'</strong> · Desvio de custos: '+(delta>0?'+':'')+fmt(delta)+
     (delta>0?' (acima do previsto)':delta<0?' (abaixo do previsto)':' (sem diferença)')+'</div>'+
    '<div class="ua-cost-table"><table><thead><tr><th>Categoria</th><th>Previsto</th><th>Realizado</th><th>Diferença</th></tr></thead><tbody>'+rows+
    '<tr class="ua-cost-total"><th>Total de custos</th><th>'+fmt(x.totalPlanned)+'</th><th>'+fmt(x.totalActual)+'</th><th>'+fmt(delta)+'</th></tr>'+
    '<tr class="ua-cost-total"><th>Resultado sobre valor contratado</th><th>'+fmt(x.resultPlanned)+'</th><th>'+fmt(x.resultActual)+'</th><th>—</th></tr></tbody></table></div>'+
    '<details class="ua-cost-detail"><summary>Materiais baixados na produção ('+x.materialLines.length+')</summary><div class="ua-cost-table"><table><thead><tr><th>Material</th><th>Quantidade</th><th>Custo unit.</th><th>Custo total</th></tr></thead><tbody>'+movements+'</tbody></table></div></details>'+
    '<details class="ua-cost-detail"><summary>Gastos adicionais cadastrados ('+x.extra.length+')</summary><div class="ua-cost-table"><table><thead><tr><th>Tipo</th><th>Descrição</th><th>Data</th><th>Valor</th><th>Ação</th></tr></thead><tbody>'+(actuals||'<tr><td colspan="5" class="muted">Nenhum gasto manual vinculado ao pedido.</td></tr>')+'</tbody></table></div></details>'+
    '<div class="ua-cost-notes">'+flags.map(w=>'<p>• '+escHtml(w)+'</p>').join('')+'</div></section>';
 }
 function bind(root){
  const host=root.querySelector('#uaCostPanel');if(!host)return;
  const input=host.querySelector('#uaCostOrder');
  if(input)input.onchange=()=>{state.orderId=input.value;render('relatorios')};
  host.querySelectorAll('[data-cost-action]').forEach(b=>b.onclick=()=>{
   const action=b.dataset.costAction;
   if(action==='budget')return budgetModal();
   if(action==='add')return expenseModal();
   if(action==='edit')return expenseModal(b.dataset.id);
   if(action==='delete')return deleteExpense(b.dataset.id);
   if(action==='csv')return exportCsv();
   if(action==='print')return printReport();
  });
 }
 async function persist(action,item){
  const cloud=window.oficinaCloud;
  if(window.UNIVERSA_REQUIRE_AUTH){
   if(typeof cloud?.commitOrderCostAnalytics!=='function')throw Error('Módulo de sincronização de custos indisponível. Atualize o OFICINA.');
   return cloud.commitOrderCostAnalytics({action,item});
  }
  if(!['budget','expense','deleteExpense'].includes(action))throw Error('Operação inválida.');
  const prevBudgets=db.orderCostBudgets,prevEntries=db.orderCostEntries;
  db.orderCostBudgets=budgets().slice();db.orderCostEntries=records().slice();
  if(action==='budget'){db.orderCostBudgets=db.orderCostBudgets.filter(x=>x.orderId!==item.orderId);db.orderCostBudgets.push(item);}
  if(action==='expense'){db.orderCostEntries=db.orderCostEntries.filter(x=>x.id!==item.id);db.orderCostEntries.push(item);}
  if(action==='deleteExpense')db.orderCostEntries=db.orderCostEntries.filter(x=>x.id!==item.id);
  if(save()===false){db.orderCostBudgets=prevBudgets;db.orderCostEntries=prevEntries;throw Error('Não foi possível salvar os custos.');}
  return {ok:true};
 }
 function simpleDialog(title,fields,onSave){
  const dlg=document.createElement('dialog');
  dlg.className='large ua-cost-modal';
  dlg.innerHTML='<form><h2>'+escHtml(title)+'</h2>'+fields+
   '<div class="dialog-actions"><button type="button" class="btn" data-cancel>Cancelar</button><button type="submit" class="btn primary">Salvar</button></div></form>';
  document.body.appendChild(dlg);
  dlg.querySelector('[data-cancel]').onclick=()=>dlg.close();
  dlg.addEventListener('close',()=>dlg.remove(),{once:true});
  dlg.querySelector('form').onsubmit=async ev=>{
   ev.preventDefault();const button=dlg.querySelector('button[type="submit"]');button.disabled=true;
   try{await onSave(new FormData(dlg.querySelector('form')));dlg.close();render('relatorios');}
   catch(e){alert('Não foi possível salvar: '+String(e?.message||e));}
   finally{button.disabled=false}
  };
  dlg.showModal();return dlg;
 }
 function budgetModal(){
  const o=selected();if(!o)return;
  const est=estimateMaterials(o);
  const b=budgets().find(v=>v.orderId===o.id);
  const fields='<p class="muted">Registre o custo <strong>previsto</strong> antes da fabricação. Materiais sugeridos a partir da lista do pedido e custo atual. O valor não será alterado automaticamente após salvar.</p>'+
   '<p class="muted">Pedido: <strong>'+escHtml(o.controlCode||o.number)+'</strong> · Venda: '+fmt(orderTotal(o))+'</p>'+
   CATEGORIES.map(([key,label])=>'<label>'+escHtml(label)+' (R$)<input name="'+key+'" type="number" min="0" step="0.01" required value="'+(b?.[key]??(key==='materiais'?est.total:0))+'"></label>').join('')+
   (est.missing?'<p class="ua-cost-warning">Atenção: '+est.missing+' material(is) sem custo válido no cadastro. Confira o previsto antes de salvar.</p>':'');
  simpleDialog('Planejamento de custos — Previsto',fields,async fd=>{
   const item={id:b?.id||guid(),orderId:o.id,date:today(),updatedAt:new Date().toISOString()};
   for(const [key] of CATEGORIES){
    const v=String(fd.get(key)||'');
    if(v.trim()===''||!Number.isFinite(Number(v))||Number(v)<0||Number(v)>999999999)throw Error('Confira os valores previstos: '+key);
    item[key]=r2(Number(v));
   }
   await persist('budget',item);
  });
 }
 function expenseModal(existingId=''){
  const o=selected();if(!o)return;
  const item=records().find(v=>v.id===existingId&&v.orderId===o.id);
  const opts=TYPES.map(([key,label])=>'<option value="'+key+'"'+(item?.category===key?' selected':'')+'>'+escHtml(label)+'</option>').join('');
  const fields='<p class="muted">Use apenas gastos <strong>não registrados no Financeiro</strong>. Esta anotação é gerencial: não cria conta a pagar nem movimenta estoque.</p>'+
   '<label>Tipo de gasto<select name="category" required>'+opts+'</select></label>'+
   '<label>Descrição<input name="description" maxlength="180" required value="'+escHtml(item?.description||'')+'" placeholder="Ex.: diária de montador"></label>'+
   '<label>Data<input name="date" type="date" required value="'+escHtml(item?.date||today())+'"></label>'+
   '<label>Valor (R$)<input name="amount" type="number" min="0.01" step="0.01" required value="'+(item?.amount??'')+'"></label>';
  simpleDialog(item?'Editar gasto da produção':'Registrar gasto realizado',fields,async fd=>{
   const category=String(fd.get('category')||''),description=String(fd.get('description')||'').trim(),date=String(fd.get('date')||'');
   const amount=Number(fd.get('amount'));
   if(!TYPES.some(x=>x[0]===category)||!description||!Number.isFinite(amount)||amount<=0||amount>999999999||! /^\d{4}-\d{2}-\d{2}$/.test(date))
    throw Error('Informe categoria, data, descrição e valor válidos.');
   await persist('expense',{id:item?.id||guid(),orderId:o.id,category,description,date,amount:r2(amount)});
  });
 }
 async function deleteExpense(id){
  const row=records().find(e=>e.id===id);const o=selected();if(!row||row.orderId!==o?.id)return;
  if(!confirm('Excluir este gasto gerencial do pedido? Não altera o Financeiro.'))return;
  try{await persist('deleteExpense',{id:row.id,orderId:o.id});render('relatorios')}
  catch(e){alert(String(e.message||e))}
 }
 function makeCsv(x){
  const lines=[
   ['Relatório de custo e lucro por pedido — Previsto x Realizado'],
   ['Pedido',x.order.controlCode||x.order.number],
   ['Cliente',x.order.clientNome||''],
   ['Projeto',x.order.projectNome||''],
   ['Valor contratado',x.revenue],
   ['Recebido',x.received],
   ['Categoria','Previsto','Realizado','Diferença'],
   ...CATEGORIES.map(([key,label])=>[label,x.planned[key],x.actual[key],r2(x.actual[key]-x.planned[key])]),
   ['Financeiro vinculado ao pedido',0,x.financeTotal,x.financeTotal],
   ['Total de custos',x.totalPlanned,x.totalActual,r2(x.totalActual-x.totalPlanned)],
   ['Resultado',x.resultPlanned,x.resultActual],
   ['Margem (%)',x.marginPlanned===null?'':r2(x.marginPlanned),x.marginActual===null?'':r2(x.marginActual)],
   [],
   ['Movimentações de materiais (custos antigos podem ser estimados)'],
   ['Material','Quantidade','Unidade','Custo unitário','Custo total','Custo histórico estimado'],
   ...x.materialLines.map(m=>[m.name,m.qty,m.unit,m.unitCost??'',m.value??'',m.estimated?'Sim':'Não']),
   [],
   ['Gastos gerenciais realizados'],
   ['Tipo','Descrição','Data','Valor'],
   ...x.extra.map(e=>[e.category,e.description,e.date,e.amount])
  ];
  return '\ufeff'+lines.map(line=>line.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(';')).join('\r\n');
 }
 function exportCsv(){
  const o=selected();if(!o)return;const text=makeCsv(model(o)),url=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'}));
  const anchor=document.createElement('a');anchor.href=url;anchor.download='oficina-custos-'+String(o.controlCode||o.number).replace(/[^a-zA-Z0-9_-]/g,'_')+'.csv';
  document.body.appendChild(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
 }
 function printReport(){
  const o=selected();if(!o)return;const x=model(o);
  const detail=CATEGORIES.map(([key,label])=>'<tr><td>'+escHtml(label)+'</td><td>'+fmt(x.planned[key])+'</td><td>'+fmt(x.actual[key])+'</td></tr>').join('')+
   '<tr><td>Financeiro vinculado</td><td>—</td><td>'+fmt(x.financeTotal)+'</td></tr>';
  openPrint('Custos por pedido — '+(o.controlCode||o.number),'<p><strong>Cliente:</strong> '+escHtml(o.clientNome||'')+'</p>'+
   '<p><strong>Projeto:</strong> '+escHtml(o.projectNome||'')+'</p>'+
   '<p><strong>Venda:</strong> '+fmt(x.revenue)+' | <strong>Recebido:</strong> '+fmt(x.received)+'</p>'+
   '<table><thead><tr><th>Categoria</th><th>Previsto</th><th>Realizado</th></tr></thead><tbody>'+detail+
   '<tr><th>Total de custos</th><th>'+fmt(x.totalPlanned)+'</th><th>'+fmt(x.totalActual)+'</th></tr>'+
   '<tr><th>Resultado gerencial</th><th>'+fmt(x.resultPlanned)+'</th><th>'+fmt(x.resultActual)+'</th></tr></tbody></table>'+
   '<p><strong>Margem prevista:</strong> '+percent(x.marginPlanned)+' | <strong>Margem realizada (parcial):</strong> '+percent(x.marginActual)+'</p>'+
   '<p style="font-size:12px">Material sem custo histórico é estimado pelo custo atual. Impostos, mão de obra e despesas indiretas devem ser registrados para apuração completa.</p>');
 }
 function open(orderId){state.orderId=orderId;location.hash='relatorios';render('relatorios')}
 window.universaArtCustoPedido={panel,bind,open,model,state,estimateMaterials};
})();