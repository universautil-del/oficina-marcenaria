/* OFICINA v1.3 — Consumo manual de materiais (homologação). */
(function(){
'use strict';
const fmt=n=>Number(n||0).toLocaleString('pt-BR',{maximumFractionDigits:3});
const qty=n=>Math.round(Number(n)*1000)/1000;
function launch(){
 if(typeof db==='undefined'||typeof save!=='function'||typeof render!=='function')return alert('Módulo de estoque não está disponível.');
 if(window.UNIVERSA_REQUIRE_AUTH){
  const cloud=window.oficinaCloud;
  if(!cloud?.active||!cloud?.session||cloud.paused||cloud.busy||!navigator.onLine)
   return alert('Conecte-se e confira a sincronização com Supabase antes de registrar o consumo.');
 }
 const mats=db.products.filter(p=>uaIsStockProduct(p)).sort((a,b)=>String(a.nome).localeCompare(String(b.nome),'pt-BR'));
 if(!mats.length)return alert('Cadastre matérias-primas antes de registrar o consumo.');
 const orders=db.orders.filter(o=>o.status==='producao'&&o.stockState==='baixado');
 if(!orders.length)return alert('Não há pedidos em produção com baixa inicial realizada. Inicie a produção do pedido antes de lançar materiais adicionais.');
 const dlg=document.createElement('dialog');dlg.className='large ua-consumo-dialog';
 let rows=[{id:'',amount:''}];let pendingBatch=null;let inFlight=false;
 const e=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const current=()=>rows.map(r=>({product:mats.find(m=>String(m.id)===r.id),amount:qty(r.amount)}));
 const options=(selected)=>'<option value="">Selecione um material</option>'+mats.map(p=>'<option value="'+e(p.id)+'" '+(String(selected)===String(p.id)?'selected':'')+'>'+e((p.codigo||'')+' — '+p.nome)+'</option>').join('');
 dlg.innerHTML='<form method="dialog"><h2>Consumo de materiais na produção</h2><p>Registre apenas o consumo adicional de pedidos já iniciados. Materiais baixados na abertura da produção não devem ser lançados outra vez.</p><label>Pedido vinculado *<select id="uaConsOrder" required><option value="">Selecione o pedido</option>'+orders.map(o=>'<option value="'+e(o.id)+'">'+e((o.number||o.id)+' — '+(o.clientNome||''))+'</option>').join('')+'</select></label><div id="uaConsAlert" role="status"></div><div id="uaConsRows"></div><button type="button" class="btn" id="uaConsAdd">+ Adicionar material</button><label>Observação<input id="uaConsNote" maxlength="300" placeholder="Etapa, ambiente ou justificativa"></label><div id="uaConsSummary" aria-live="polite"></div><div class="dialog-actions"><button type="button" class="btn" id="uaConsCancel">Cancelar</button><button type="submit" class="btn primary">Confirmar baixa</button></div></form>';
 document.body.appendChild(dlg);
 const wrap=dlg.querySelector('#uaConsRows'),orderSel=dlg.querySelector('#uaConsOrder'),alertBox=dlg.querySelector('#uaConsAlert'),summary=dlg.querySelector('#uaConsSummary');
 const aggregate=()=>{let map=new Map();for(const r of current()){if(!r.product||!Number.isFinite(r.amount)||r.amount<=0)continue;map.set(r.product.id,qty((map.get(r.product.id)||0)+r.amount));}return map;};
 function refresh(){
 const order=orders.find(o=>String(o.id)===orderSel.value);
 alertBox.textContent=order?'Pedido já iniciado: lance somente o consumo adicional não registrado na baixa inicial.':'Selecione um pedido em produção.';
 wrap.innerHTML=rows.map((r,i)=>'<div class="ua-consumo-item"><label>Material '+(i+1)+'<select data-field="id" data-i="'+i+'">'+options(r.id)+'</select></label><label>Quantidade consumida<input type="number" min="0.001" step="0.001" data-field="amount" data-i="'+i+'" value="'+e(r.amount)+'" placeholder="0,000" required></label><span>'+e((mats.find(p=>String(p.id)===r.id)?.unidade)||'')+'</span><button class="btn" type="button" data-remove="'+i+'" aria-label="Remover material">Remover</button></div>').join('');
 const aggregated=aggregate();let amount=0;let errors=[];
 for(const [pid,q] of aggregated){const p=mats.find(z=>z.id===pid);amount+=q*Number(p.custo||0);const available=Math.max(0,qty(Number(p.estoque||0)-(typeof reservedQuantity==='function'?reservedQuantity(pid):0)));if(q>available)errors.push(p.nome+' — solicitado '+fmt(q)+', disponível não reservado '+fmt(available));}
 summary.innerHTML='<p><strong>Custo estimado: '+amount.toLocaleString('pt-BR',{style:'currency',currency:'BRL'})+'</strong></p>'+(errors.length?'<p class="ua-consumo-error">'+e(errors.join('; '))+'</p>':'<p>Confira as quantidades antes de confirmar.</p>');
 }
 dlg.querySelector('#uaConsAdd').onclick=()=>{rows.push({id:'',amount:''});refresh()};
 dlg.querySelector('#uaConsCancel').onclick=()=>dlg.close();
 orderSel.onchange=refresh;
 wrap.addEventListener('change',ev=>{let t=ev.target;const i=Number(t.dataset.i);if(Number.isInteger(i)&&rows[i]&&['id','amount'].includes(t.dataset.field)){rows[i][t.dataset.field]=t.value;refresh()}});
 wrap.addEventListener('input',ev=>{const t=ev.target;if(t.dataset.field!=='amount')return;let i=Number(t.dataset.i);if(rows[i])rows[i].amount=t.value;const agg=aggregate();let errors=[...agg].filter(([pid,q])=>q>Number(mats.find(p=>p.id===pid)?.estoque||0));summary.textContent=errors.length?'Saldo insuficiente para um ou mais materiais.':'Confira os itens e confirme a baixa.'});
 wrap.addEventListener('click',ev=>{const b=ev.target.closest('[data-remove]');if(!b)return;rows.splice(Number(b.dataset.remove),1);if(!rows.length)rows.push({id:'',amount:''});refresh()});
 dlg.querySelector('form').onsubmit=async ev=>{
  ev.preventDefault();
  const order=db.orders.find(o=>String(o.id)===orderSel.value);
  if(!order||order.status!=='producao'||order.stockState!=='baixado')return alert('Selecione um pedido já iniciado e com baixa inicial concluída.');
  if(rows.some(r=>!r.id||!Number.isFinite(Number(r.amount))||Number(r.amount)<=0||qty(r.amount)<=0))return alert('Preencha todos os materiais e quantidades válidas.');
  const agg=aggregate();if(!agg.size)return alert('Inclua ao menos um material.');
  const toMove=[];
  for(const [pid,amount] of agg){const p=db.products.find(m=>m.id===pid&&uaIsStockProduct(m));const available=p?qty(Number(p.estoque)-(typeof reservedQuantity==='function'?reservedQuantity(pid):0)):0;if(!p||amount>available||!Number.isFinite(Number(p.estoque)))return alert('Saldo livre insuficiente ou cadastro inválido: '+(p?.nome||pid));toMove.push({p,amount});}
  const warning='Confirma que estes '+toMove.length+' material(is) são consumo ADICIONAL do pedido '+(order.number||'')+' e não foram baixados anteriormente?';
  if(!confirm(warning))return;
  if(inFlight)return;
  pendingBatch ||= 'consumo-'+id();
  const batch=pendingBatch,note=dlg.querySelector('#uaConsNote').value.trim();
  if(window.UNIVERSA_REQUIRE_AUTH){
   const cloud=window.oficinaCloud;
   if(typeof cloud?.commitProductionConsumption!=='function')return alert('Conexão protegida de consumo indisponível.');
   const submit=dlg.querySelector('button[type="submit"]');
   inFlight=true;if(submit)submit.disabled=true;
   try{
    const outcome=await cloud.commitProductionConsumption({orderId:order.id,items:toMove.map(({p,amount})=>({productId:p.id,amount})),batchId:batch,note});
    dlg.close();
    alert(outcome.alreadyApplied?'Este consumo já estava registrado no servidor. Nenhuma nova baixa foi realizada.':'Consumo confirmado no Supabase: '+outcome.count+' movimentação(ões) registrada(s) no Kardex.');
   }catch(err){alert('Não foi possível confirmar a baixa: '+String(err.message||err)+'. Verifique o status da nuvem antes de tentar novamente.');}
   finally{inFlight=false;if(submit)submit.disabled=false}
   return;
  }
  const before=toMove.map(({p})=>({p,stock:p.estoque})),oldMovements=db.stockMovements;
  try{
   toMove.forEach(({p,amount})=>{p.estoque=qty(Number(p.estoque)-amount)});
   const moves=toMove.map(({p,amount})=>({id:id(),batchId:batch,productId:p.id,nome:p.nome,delta:-amount,unitCost:Number(p.custo||0),date:iso(),orderId:order.id,note:'Consumo de produção — Pedido '+(order.number||'')+(note?' — '+note:'')}));
   db.stockMovements=[...oldMovements,...moves];
   if(save()===false)throw Error('Falha ao persistir a operação.');
   dlg.close();render('producao');alert('Consumo registrado localmente: '+moves.length+' movimentação(ões). Aguarde e confira o indicador de sincronização com a nuvem antes de sair ou usar outro dispositivo.');
  }catch(err){before.forEach(v=>v.p.estoque=v.stock);db.stockMovements=oldMovements;alert('Baixa cancelada: '+(err.message||err));}
 };
 dlg.addEventListener('close',()=>dlg.remove(),{once:true});
 refresh();dlg.showModal();
}
function mount(){
 if(location.hash.slice(1)!=='producao')return;
 const content=document.querySelector('#content');
 if(!content||content.querySelector('#uaConsOpen'))return;
 // Não mostrar comandos de movimentação enquanto o acesso seguro estiver bloqueado.
 if(window.UNIVERSA_REQUIRE_AUTH && (!window.oficinaCloud?.active || document.documentElement.classList.contains('ua-auth-required')))return;
 const panel=content.querySelector('.toolbar .actions')||
             content.querySelector('.toolbar')||
             content.querySelector('.panel');
 if(!panel)return;
 const b=document.createElement('button');
 b.id='uaConsOpen';b.className='btn primary';b.type='button';
 b.textContent='+ Consumo de materiais';b.title='Registrar consumo adicional na produção';
 b.setAttribute('aria-label','Abrir consumo de materiais na produção');
 b.onclick=launch;
 panel.prepend(b);
}
function init(){
 const content=document.querySelector('#content');
 // A tela pode ser substituída por módulos de menu, relatórios e sincronização.
 // Observar a atualização real do conteúdo é mais confiável que sobrescrever productionView.
 if(content && typeof MutationObserver==='function'){
  const observer=new MutationObserver(()=>mount());
  observer.observe(content,{childList:true,subtree:true});
 }
 window.addEventListener('hashchange',()=>mount());
 window.addEventListener('ua-secure-change',()=>mount());
 mount();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});
else init();
})();
