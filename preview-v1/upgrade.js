'use strict';
/* OFICINA 0.4 — extensão compatível com dados locais da versão 0.3.
 * Não configura login, banco de dados ou sincronização.
 */
let reportFrom='',reportTo='';
function setupExtras(){
 let changed=false;
 if(!Array.isArray(db.suppliers)){db.suppliers=[];changed=true}
 if(!Array.isArray(db.purchases)){db.purchases=[];changed=true}
 if(!db.seq||typeof db.seq!=='object')db.seq={quote:1,order:1};
 if(!Number.isInteger(db.seq.purchase)||db.seq.purchase<1){db.seq.purchase=db.purchases.reduce((n,p)=>Math.max(n,Number(p.number||0)+1),1);changed=true}
 if(changed)save();
 const d=new Date();reportTo=iso().slice(0,7);d.setMonth(d.getMonth()-5);reportFrom=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
}
function getSupplier(id){return (db.suppliers||[]).find(s=>s.id===id)}
function purchaseSubtotal(p){return round((p.items||[]).reduce((s,i)=>s+Number(i.quantidade||0)*Number(i.custo||0),0))}
function purchaseExtraAmount(value){
 const n=Number(value??0);
 if(!Number.isFinite(n)||n<0||n>999999999||Math.abs(n*100-Math.round(n*100))>0.0001)throw Error('Informe frete e outras despesas em reais, com até duas casas decimais e sem valores negativos.');
 return round(n);
}
function purchaseTotal(p){return round(purchaseSubtotal(p)+purchaseExtraAmount(p.frete)+purchaseExtraAmount(p.outrasDespesas))}
function purchaseCostBreakdown(p){return '<p>Subtotal dos itens: '+money(purchaseSubtotal(p))+'<br>Frete: '+money(p.frete||0)+'<br>Outras despesas: '+money(p.outrasDespesas||0)+'</p>'}
function invoiceExtrasFromXml(raw,expectedKey=''){
 if(typeof raw!=='string'||raw.length>2000000||/<!\s*(?:DOCTYPE|ENTITY)/i.test(raw))throw Error('XML fiscal inválido.');
 const xml=new DOMParser().parseFromString(raw,'application/xml');
 if(xml.getElementsByTagName('parsererror').length)throw Error('XML fiscal inválido.');
 const info=xml.getElementsByTagNameNS('*','infNFe')[0];
 if(!info||expectedKey&&String(info.getAttribute('Id')||'').replace(/^NFe/,'')!==expectedKey)throw Error('XML não corresponde à NF selecionada.');
 const child=(node,k)=>node&&[...node.children].find(el=>el.localName===k);
 const total=child(child(info,'total'),'ICMSTot');
 if(!total)return null;
 const read=k=>purchaseExtraAmount(child(total,k)?.textContent?.trim()||0);
 return {frete:read('vFrete'),outrasDespesas:read('vOutro')};
}
function purchaseStatus(p){return p.status==='recebida'?pill('Recebida','success'):p.status==='cancelada'?pill('Cancelada','danger'):pill('Aguardando entrega','warn')}
function supplierOptions(){return (db.suppliers||[]).slice().sort((a,b)=>String(a.nome||'').localeCompare(String(b.nome||''),'pt-BR')).map(s=>`<option value="${esc(s.id)}">${esc(s.nome)}</option>`).join('')}
function suppliersView(){const q=search.fornecedores.toLowerCase();const suppliers=(db.suppliers||[]).filter(s=>[s.nome,s.doc,s.telefone,s.cidade].some(v=>String(v||'').toLowerCase().includes(q)));
 content.innerHTML=`${intro('Fornecedores','Cadastre seus fornecedores de MDF, ferragens e acessórios.',`${db.suppliers.length} fornecedor(es)`)}<section class="panel"><div class="toolbar">${inputSearch('fornecedores')}<div class="actions">${button('+ Novo fornecedor','new-supplier','','primary')}</div></div>${table(['Fornecedor','Documento','Contato','Cidade','Ações'],suppliers.map(s=>td(`<strong>${esc(s.nome)}</strong><div class="muted small">${esc(s.email||'')}</div>`,esc(s.doc||'—'),esc(s.telefone||'—'),esc(s.cidade||'—'),`<div class="row-actions">${button('Editar','edit-supplier',s.id,'small')}${button('Excluir','delete-supplier',s.id,'small danger')}</div>`)),'Nenhum fornecedor cadastrado.')}</section>`;
}
function supplierModal(sid=''){const old=getSupplier(sid)||{};openModal(sid?'Editar fornecedor':'Novo fornecedor',`<div class="form-grid"><label class="full">Nome / Razão social *<input name="nome" required maxlength="160" value="${esc(old.nome||'')}"></label><label>CPF/CNPJ<input name="doc" maxlength="20" value="${esc(old.doc||'')}"></label><label>Telefone / WhatsApp<input name="telefone" value="${esc(old.telefone||'')}"></label><label>E-mail<input type="email" name="email" value="${esc(old.email||'')}"></label><label>Cidade<input name="cidade" value="${esc(old.cidade||'')}"></label><label class="full">Observações<textarea name="observacoes" rows="3">${esc(old.observacoes||'')}</textarea></label></div>`,v=>{
 const s={...old,...v,id:old.id||id(),nome:v.nome.trim()};if(!s.nome)throw Error('Informe o nome do fornecedor.');if(sid){db.suppliers=db.suppliers.map(x=>x.id===sid?s:x);db.purchases.forEach(p=>{if(p.supplierId===sid)p.supplierNome=s.nome})}else db.suppliers.push(s);return save();});}
function deleteSupplier(sid){if(db.purchases.some(p=>p.supplierId===sid))return alert('Fornecedor vinculado a compras. Exclusão bloqueada.');if(confirm('Excluir este fornecedor?')){db.suppliers=db.suppliers.filter(s=>s.id!==sid);save();render()}}
function purchasesView(){const q=search.compras.toLowerCase();const list=(db.purchases||[]).slice().reverse().filter(p=>[p.number,p.supplierNome,p.status].some(v=>String(v||'').toLowerCase().includes(q)));const open=db.purchases.filter(p=>p.status==='aberta'),rec=db.purchases.filter(p=>p.status==='recebida');
 content.innerHTML=`${intro('Entrada de Materiais','Registre os materiais recebidos e os que ainda aguardam conferência. O estoque é atualizado somente depois de clicar em “Receber / Atualizar estoque” na entrada salva.',`${db.purchases.length} registro(s)`)}<div class="cards cards-three"><div class="card"><div class="label">A receber em estoque</div><div class="value">${open.length}</div><div class="note">Entradas aguardando conferência</div></div><div class="card"><div class="label">Entradas confirmadas</div><div class="value">${rec.length}</div><div class="note">Entradas concluídas</div></div><div class="card"><div class="label">Valor das entradas pendentes</div><div class="value">${money(open.reduce((s,p)=>s+purchaseTotal(p),0))}</div><div class="note">Valor contratado</div></div></div><section class="panel gap-top"><div class="toolbar">${inputSearch('compras')}<div class="actions">${button('+ Nova entrada de materiais','new-purchase','','primary')}</div></div>${table(['Entrada / Data','Fornecedor','Total','Entrega / Situação','Ações'],list.map(p=>td(`<strong>#${p.number}</strong><div class="muted small">${date(p.date)}</div>`,esc(p.supplierNome),money(purchaseTotal(p)),`${purchaseStatus(p)}${p.receivedAt?`<div class="muted small">${date(p.receivedAt)}</div>`:''}`,`<div class="row-actions">${p.status==='aberta'?button('Receber / Atualizar estoque','receive-purchase',p.id,'small accent'):''}${p.status==='aberta'?button('Editar','edit-purchase',p.id,'small'):''}${p.status==='aberta'?button('Cancelar','cancel-purchase',p.id,'small danger'):''}${button('Pedido de compra/PDF','print-purchase',p.id,'small')}${button('Detalhes','view-purchase',p.id,'small')}</div>`)),'Nenhuma entrada de materiais registrada.')}</section><p class="footer-note">Ao salvar uma entrada de materiais, uma conta a pagar é registrada. O estoque só aumenta após clicar em “Receber / Atualizar estoque”.</p>`;
}
function addPurchaseRow(dlg,item={}){const wrap=dlg.querySelector('#purchaseRows');const options=`<option value="">Selecione o item</option>`+db.products.filter(p=>uaIsPurchaseProduct(p)).map(p=>`<option value="${esc(p.id)}">${esc(p.nome)} (${esc(p.unidade||'un')})</option>`).join('');const el=document.createElement('div');el.className='purchase-row';el.innerHTML=`<div class="ua-purchase-material-cell"><label>Produto / item<select data-pur-product required>${options}</select></label><button type="button" class="btn small ua-purchase-create-material" data-quick-row-material title="Cadastrar o item sem fechar a NF">+ Cadastrar material</button></div><label>Quantidade *<input type="number" min="0.001" step="0.001" data-pur-qty required value="${item.quantidade||1}"></label><label>Custo unitário (R$) *<input type="number" min="0.01" step="0.01" data-pur-cost required value="${item.custo||0}"></label><button type="button" class="btn danger" data-del-purchase>Remover</button>`;wrap.append(el);const sel=el.querySelector('select');if(item.productId)sel.value=item.productId;
 if(item.nfDescricao){
  el.dataset.nfDescricao=String(item.nfDescricao).slice(0,180);
  el.dataset.nfUnidade=String(item.nfUnidade||'').slice(0,20);
  const label=document.createElement('p');label.className='muted small';
  label.textContent='Item da nota: '+el.dataset.nfDescricao+
   (el.dataset.nfUnidade?' · unidade na NF: '+el.dataset.nfUnidade+' (confira conversão)':'');
  el.prepend(label);
 }
 const refreshCost=()=>{
  const p=getProduct(sel.value);
  const cost=el.querySelector('[data-pur-cost]');
  if(!item.nfDescricao||!(Number(cost.value)>0))cost.value=Number(p?.custo||0);
  calcPurchase(dlg)
 };sel.addEventListener('change',refreshCost);el.querySelectorAll('input').forEach(a=>a.addEventListener('input',()=>calcPurchase(dlg)));el.querySelector('[data-del-purchase]').onclick=()=>{el.remove();calcPurchase(dlg)};el.querySelector('[data-quick-row-material]').onclick=()=>quickCreatePurchaseMaterial(dlg,el);if(!item.productId&&!item.nfDescricao&&!Number(item.custo))refreshCost();}
/* Cadastro rápido contextual: cria a matéria-prima sem perder a nota e seleciona o item na linha de origem. */
function quickCreatePurchaseMaterial(purchaseDialog,row){
 if(!purchaseDialog?.isConnected||!row?.isConnected)return;
 const select=row.querySelector('[data-pur-product]');
 if(!select)return;
 const invoiceName=String(row.dataset.nfDescricao||'').trim().slice(0,180);
 const nfUnit=String(row.dataset.nfUnidade||'').trim().toUpperCase();
 const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().replace(/\s+/g,' ').toLowerCase();
 const units={CH:'chapa',CHAPA:'chapa',CHAPAS:'chapa',UN:'un',UND:'un',UNIDADE:'un',PC:'un',PÇ:'un',M:'m',MT:'m',METRO:'m',M2:'m²',M3:'m³',KG:'kg',PAR:'par'};
 const suggestedUnit=units[nfUnit]||'';
 const existing=invoiceName?(db.products||[]).find(p=>uaIsPurchaseProduct(p)&&normalize(p.nome)===normalize(invoiceName)&&(!suggestedUnit||p.unidade===suggestedUnit)):null;
 if(existing&&confirm('A matéria-prima "'+existing.nome+'" já está cadastrada ('+existing.unidade+'). Deseja utilizá-la nesta linha? Confira a unidade e a quantidade da NF.')){
  if(![...select.options].some(o=>String(o.value)===String(existing.id)))select.add(new Option(existing.nome+' ('+existing.unidade+')',existing.id));
  select.value=existing.id;
  calcPurchase(purchaseDialog);
  return;
 }
 const before=new Set((db.products||[]).map(p=>String(p.id)));
 const materialDialog=productModal('','materia-entrada');
 if(!materialDialog)return;
 const nameField=materialDialog.querySelector('[name="nome"]');
 const unitField=materialDialog.querySelector('[name="unidade"]');
 const costField=materialDialog.querySelector('[name="custo"]');
 if(invoiceName&&nameField){nameField.value=invoiceName;}
 if(suggestedUnit&&unitField&&[...unitField.options].some(o=>o.value===suggestedUnit))unitField.value=suggestedUnit;
 else if(nfUnit&&unitField){
  // RL, CX, PCT etc. não podem ser convertidos sem validação do usuário.
  const placeholder=document.createElement('option');
  placeholder.value='';placeholder.textContent='Selecione a unidade (NF: '+nfUnit+')';
  placeholder.disabled=true;unitField.prepend(placeholder);unitField.value='';
 }
 const oldCost=Number(row.querySelector('[data-pur-cost]')?.value);
 if(costField&&Number.isFinite(oldCost)&&oldCost>=0)costField.value=String(oldCost);
 if(invoiceName){
  const notice=document.createElement('p');
  notice.className='form-note';
  notice.textContent='Item da NF: '+invoiceName+(nfUnit?' · unidade na NF: '+nfUnit+'. ':'')+
   (nfUnit&&!suggestedUnit?'Unidade da NF não convertida automaticamente. Escolha a unidade de controle e ajuste quantidade/custo na entrada, se necessário. ':'')+
   'Confira unidade, conversão, custo e descrição antes de salvar. O saldo inicial será zero; o recebimento atualizará o estoque.';
  materialDialog.querySelector('h2')?.after(notice);
 }
 nameField?.focus();
 materialDialog.addEventListener('close',()=>{
  const created=(db.products||[]).find(p=>uaIsPurchaseProduct(p)&&!before.has(String(p.id)));
  if(!created||!purchaseDialog.isConnected||!row.isConnected)return;
  purchaseDialog.querySelectorAll('[data-pur-product]').forEach(dropdown=>{
   if(![...dropdown.options].some(option=>String(option.value)===String(created.id)))
    dropdown.add(new Option(created.nome+' ('+(created.unidade||'un')+')',created.id));
  });
  select.value=created.id;
  // Preserva a quantidade e o custo unitário informados na NF; não cria outra linha.
  calcPurchase(purchaseDialog);
 },{once:true});
}
function calcPurchase(dlg){
 const items=[...dlg.querySelectorAll('.purchase-row')].map(r=>({quantidade:Number(r.querySelector('[data-pur-qty]').value)||0,custo:Number(r.querySelector('[data-pur-cost]').value)||0}));
 const p={items,frete:dlg.querySelector('[name="frete"]')?.value||0,outrasDespesas:dlg.querySelector('[name="outrasDespesas"]')?.value||0};
 const subtotal=dlg.querySelector('#purchaseSubtotal'),total=dlg.querySelector('#purchaseTotal'),diff=dlg.querySelector('#purchaseInvoiceDifference');
 if(subtotal)subtotal.textContent=money(purchaseSubtotal(p));
 try{
  const value=purchaseTotal(p);if(total)total.textContent=money(value);
  if(diff){const d=round(Number(diff.dataset.invoiceTotal)-value);diff.textContent=Math.abs(d)<=.01?'Total confere com a NF-e.':'Diferença para a NF-e (NF menos entrada): '+money(d)+'. Confira frete, despesas, descontos e impostos.'}
 }catch(err){if(total)total.textContent='—';if(diff)diff.textContent=err.message;}
}
// Dados do emitente somente do XML da NF; não usar o endereço do destinatário.
function supplierProfileFromNfeXml(raw,expectedKey=''){
 if(typeof raw!=='string'||raw.length>2000000||/<!\s*(?:DOCTYPE|ENTITY)/i.test(raw))throw Error('XML fiscal inválido.');
 const xml=new DOMParser().parseFromString(raw,'application/xml');
 if(xml.getElementsByTagName('parsererror').length)throw Error('XML fiscal inválido.');
 const info=xml.getElementsByTagNameNS('*','infNFe')[0];
 if(!info)throw Error('Dados da NF-e não encontrados.');
 const key=String(info.getAttribute('Id')||'').replace(/^NFe/,'');
 if(expectedKey&&key!==expectedKey)throw Error('O XML não corresponde à NF selecionada.');
 const child=(p,k)=>p&&[...p.children].find(e=>e.localName===k);
 const val=(p,k,max=160)=>String(child(p,k)?.textContent||'').trim().slice(0,max);
 const emit=child(info,'emit'),addr=child(emit,'enderEmit');
 if(!emit)throw Error('Emitente não encontrado no XML.');
 const doc=(val(emit,'CNPJ',20)||val(emit,'CPF',20)).replace(/\D/g,'');
 return {nome:val(emit,'xNome'),doc,tipo:doc.length===14?'PJ':doc.length===11?'PF':'',
  inscricaoEstadual:val(emit,'IE',30),telefone:val(addr,'fone',25),cep:val(addr,'CEP',9),
  endereco:val(addr,'xLgr',200),numero:val(addr,'nro',20),complemento:val(addr,'xCpl',120),
  bairro:val(addr,'xBairro',120),cidade:val(addr,'xMun',120),uf:val(addr,'UF',2),
  email:val(emit,'email',180)};
}
function invoiceSupplierProfile(invoice){
 const raw=invoice?.emitenteDados||{};
 const doc=String(raw.doc||invoice?.emitenteCnpj||'').replace(/\D/g,'');
 return {...raw,nome:String(raw.nome||invoice?.emitente||'').slice(0,160),
  doc, tipo:doc.length===14?'PJ':doc.length===11?'PF':raw.tipo||'PJ'};
}
function matchingInvoiceSuppliers(profile){
 const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().replace(/\s+/g,' ').toLowerCase();
 const doc=String(profile.doc||'').replace(/\D/g,'');
 const suppliers=db.suppliers||[];
 if(doc.length===14||doc.length===11)return suppliers.filter(s=>String(s.doc||s.cnpj||'').replace(/\D/g,'')===doc);
 return profile.nome?suppliers.filter(s=>norm(s.nome)===norm(profile.nome)):[];
}
function selectPurchaseSupplier(dlg,supplierId){
 const supplier=(db.suppliers||[]).find(s=>String(s.id)===String(supplierId));
 const select=dlg.querySelector('[name="supplierId"]');
 if(!supplier||!select||!dlg.isConnected)return;
 if(![...select.options].some(opt=>opt.value===String(supplier.id)))select.add(new Option(supplier.nome,supplier.id));
 select.value=String(supplier.id);
}
async function quickInvoiceSupplier(dlg,invoice,trigger){
 if(trigger.disabled)return;
 trigger.disabled=true;
 try{
  let profile=invoiceSupplierProfile(invoice), warning='';
  // Notas SEFAZ importadas anteriormente podem não ter endereço salvo no documento de gestão.
  if(invoice?.chave&&window.oficinaCloud?.fiscalSupplierProfile&&!invoice.emitenteDados){
   try{
    const full=await window.oficinaCloud.fiscalSupplierProfile(invoice.chave);
    if(full){if(profile.doc&&full.doc&&profile.doc!==full.doc)throw Error('CPF/CNPJ divergente no XML.');profile={...profile,...full,doc:full.doc||profile.doc,nome:full.nome||profile.nome};}
   }catch{warning='Não foi possível recuperar os detalhes do XML agora. Confira os dados disponíveis e complete os campos ausentes.'}
  }
  if(!dlg.isConnected)return;
  const matches=matchingInvoiceSuppliers(profile);
  if(matches.length===1){
   if(confirm('Fornecedor já cadastrado: '+matches[0].nome+'. Deseja selecioná-lo nesta entrada?'))selectPurchaseSupplier(dlg,matches[0].id);
   return;
  }
  if(matches.length>1){alert('Há mais de um fornecedor correspondente ao emitente. Selecione o cadastro correto na lista; não crie outro.');return}
  const supplierDialog=supplierModal('',{prefill:profile,invoiceNumber:String(invoice?.numero||''),onSaved:id=>selectPurchaseSupplier(dlg,id)});
  if(warning)supplierDialog?.querySelector('h2')?.insertAdjacentHTML('afterend','<p class="form-note">'+esc(warning)+'</p>');
 }catch(error){alert(String(error?.message||error))}
 finally{trigger.disabled=false}
}
function purchaseModal(prefillItems=[],context={}){
 if(!Array.isArray(prefillItems))prefillItems=[];
 context=context&&typeof context==='object'?context:{};
 const editing=context.editId?(db.purchases||[]).find(p=>p.id===context.editId):null;
 if(context.editId&&(!editing||editing.status!=='aberta'))
  throw Error('Somente entradas abertas podem ser editadas antes do recebimento.');
 const invoice=context.invoiceId?(db.invoices||[]).find(n=>n.id===context.invoiceId):
  (editing?.invoiceId?(db.invoices||[]).find(n=>n.id===editing.invoiceId):null);
 if(context.invoiceId&&(!invoice||invoice.tipo!=='entrada'))
  throw Error('Selecione uma nota fiscal de entrada válida.');
 if(context.invoiceId&&!editing&&invoice.purchaseId)
  throw Error('Esta NF já está vinculada à entrada #'+
   ((db.purchases||[]).find(p=>p.id===invoice.purchaseId)?.number||'?')+'.');
 if(!db.products.some(p=>uaIsPurchaseProduct(p))){
  const before=new Set((db.products||[]).map(p=>String(p.id)));
  const materialDialog=productModal('','materia-entrada');
  materialDialog?.querySelector?.('h2')?.insertAdjacentHTML?.('afterend',
   '<p class="form-note">Para continuar com a entrada, cadastre uma matéria-prima. O estoque só será atualizado quando confirmar o recebimento.</p>');
  materialDialog?.addEventListener('close',()=>{
   const added=(db.products||[]).find(p=>uaIsPurchaseProduct(p)&&!before.has(String(p.id)));
   if(added)setTimeout(()=>purchaseModal([...prefillItems,{productId:added.id,quantidade:1,custo:Math.max(0,Number(added.custo)||0)}],context),0);
  },{once:true});
  return materialDialog;
 }
 const normalize=x=>String(x||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().replace(/\s+/g,' ').toLowerCase();
 const invoiceItems=invoice&&!editing?(invoice.items||[]):[];
 const fromInvoice=invoiceItems.slice(0,200).map(line=>{
  const matches=db.products.filter(p=>uaIsPurchaseProduct(p)&&normalize(p.nome)===normalize(line.nome));
  const nfu=normalize(line.unidade);
  const units={un:'un',und:'un',unidade:'un',unidades:'un',pc:'un',peca:'un',
   chapa:'chapa',chapas:'chapa',ch:'chapa',m:'m',mt:'m',metro:'m',metros:'m',
   par:'par',pares:'par'};
  const sameUnit=matches.length===1&&(units[nfu]||nfu)===(units[normalize(matches[0].unidade)]||normalize(matches[0].unidade));
  return {productId:sameUnit?matches[0].id:'',quantidade:Number(line.quantidade)||1,
   custo:Number(line.custo)||0,nfDescricao:String(line.nome||'Item sem descrição'),
   nfUnidade:String(line.unidade||'').slice(0,20)};
 });
 if(invoiceItems.length>200)throw Error('NF-e com mais de 200 itens. Divida e confira antes de registrar.');
 const editingItems=editing?(editing.items||[]).map(row=>({...row})):[];
 const proposed=editing?editingItems:fromInvoice.length?fromInvoice:prefillItems;
 const supplierGuess=invoice&&!editing?matchingInvoiceSuppliers(invoiceSupplierProfile(invoice)):[];
 const supplierId=editing?.supplierId||(supplierGuess.length===1?supplierGuess[0].id:'');
 const shownDate=editing?.date||invoice?.data||iso();
 const dueDate=editing?.dueDate||invoice?.vencimento||invoice?.data||iso();
 const reference=editing?.referencia||invoice?.numero||'';
 const extras=editing||invoice?.custosAdicionais||{};
 const fields='<div class="form-grid">'+
  '<label>Fornecedor *<select name="supplierId" required><option value="">Selecione um fornecedor</option>'+supplierOptions()+
  '</select><button type="button" class="btn small" data-quick-supplier style="margin-top:8px">'+(invoice?'+ Cadastrar fornecedor da NF':'+ Novo fornecedor')+'</button></label>'+
  '<label>Data do registro<input type="date" name="date" value="'+esc(shownDate)+'" required></label>'+
  '<label>Vencimento do pagamento<input type="date" name="dueDate" value="'+esc(dueDate)+'" required></label>'+
  '<label>Referência / Nota fiscal<input name="referencia" maxlength="120" value="'+esc(reference)+'" placeholder="Número da NF ou pedido"></label></div>'+
  (invoice?'<p class="form-note"><strong>Nota fiscal '+esc(invoice.numero||'')+'</strong> · '+money(invoice.valor)+
   '. Confira todos os itens antes de salvar. A NF não adiciona estoque automaticamente. A despesa será registrada uma só vez.</p>':'')+
  '<h3 class="form-section">Materiais da entrada</h3><div id="purchaseRows"></div><p>'+
   button('+ Adicionar material','add-purchase-row','','small')+
   '<button type="button" class="btn small" data-quick-material style="margin-left:8px">+ Cadastrar matéria-prima</button></p>'+
  '<h3 class="form-section">Custos adicionais</h3>'+
  '<div class="form-grid"><label>Frete (R$)<input type="number" name="frete" min="0" max="999999999" step="0.01" value="'+esc(extras.frete??0)+'" required></label>'+
  '<label>Outras despesas (R$)<input type="number" name="outrasDespesas" min="0" max="999999999" step="0.01" value="'+esc(extras.outrasDespesas??0)+'" required></label></div>'+
  (invoice?'<p><button type="button" class="btn small" data-load-invoice-extras>Preencher custos do XML da NF-e</button></p>':'')+
  '<p class="muted small">Frete e outras despesas integram a conta a pagar desta entrada. Informe somente valores ainda não incluídos no custo dos itens. Não são rateados automaticamente no estoque.</p>'+
  '<div class="purchase-total">Subtotal dos itens: <strong id="purchaseSubtotal">'+money(0)+'</strong></div>'+
  '<div class="purchase-total">Total da entrada: <strong id="purchaseTotal">'+money(0)+'</strong></div>'+
  (invoice?'<p id="purchaseInvoiceDifference" class="form-note" role="status" data-invoice-total="'+esc(invoice.valor)+'"></p>':'')+
  '<p class="form-note">Os itens, quantidades e custos são editáveis. A conta a pagar é criada/atualizada ao salvar; o estoque só aumenta após confirmar o recebimento.</p>';
 const title=editing?'Editar entrada de materiais #'+editing.number:
  invoice?'Conferir entrada da NF '+invoice.numero:'Nova entrada de materiais';
 return openModal(title,fields,(v,dlg)=>{
  const items=[...dlg.querySelectorAll('.purchase-row')].map(row=>({
   productId:row.querySelector('[data-pur-product]')?.value||'',
   quantidade:Number(row.querySelector('[data-pur-qty]')?.value),
   custo:round(row.querySelector('[data-pur-cost]')?.value),
   ...(row.dataset.nfDescricao?{nfDescricao:row.dataset.nfDescricao,nfUnidade:row.dataset.nfUnidade||''}:{})
  }));
  if(!items.length||items.some(i=>!getProduct(i.productId)||!uaIsPurchaseProduct(getProduct(i.productId))||
   !Number.isFinite(i.quantidade)||!(i.quantidade>0)||!Number.isFinite(i.custo)||!(i.custo>=0)))
   throw Error('Vincule cada item da NF a um produto cadastrado e confira quantidades e custos não negativos.');
  if(new Set(items.map(i=>i.productId)).size!==items.length)
   throw Error('O mesmo produto aparece mais de uma vez. Agrupe a quantidade antes de salvar a entrada.');
  const sup=getSupplier(v.supplierId);
  if(!sup)throw Error('Fornecedor não encontrado.');
  const form={supplierId:sup.id,supplierNome:sup.nome,date:String(v.date),dueDate:String(v.dueDate),
   referencia:String(v.referencia||'').trim(),items,frete:purchaseExtraAmount(v.frete),outrasDespesas:purchaseExtraAmount(v.outrasDespesas)};
  const total=purchaseTotal(form);
  if(!(total>0))throw Error('Informe um valor total maior que zero.');
  if(invoice&&Math.abs(total-Number(invoice.valor))>.01){
   if(!confirm('O total da entrada ('+money(total)+') difere do total da NF ('+
    money(invoice.valor)+'). Verifique frete, impostos, quantidades e custos. Deseja continuar com os valores revisados?'))return false;
  }
  if(editing){
   if(editing.status!=='aberta')throw Error('Esta entrada já foi confirmada e não pode ser alterada.');
   const account=db.transactions.find(t=>t.id===editing.accountId||t.purchaseId===editing.id);
   if(!account)throw Error('Conta a pagar da entrada não encontrada. Confira o Financeiro antes de editar.');
   if(cashReceived(account)>total+.005)
    throw Error('Valor inferior ao já pago. Desfaça/corrija os pagamentos antes de reduzir o total.');
   const backup={...editing,items:editing.items.map(i=>({...i}))};
   const backupAccount={...account};
   Object.assign(editing,form);
   account.descricao='Entrada de Materiais #'+editing.number+' · '+sup.nome;
   account.dueDate=form.dueDate;account.valor=total;
   if(save()===false){
    Object.assign(editing,backup);for(const k of ['frete','outrasDespesas'])if(!Object.hasOwn(backup,k))delete editing[k];Object.assign(account,backupAccount);
    throw Error('Falha ao salvar a edição. Entrada e financeiro foram preservados.');
   }
   return true;
  }
  if(invoice?.purchaseId)throw Error('Esta NF foi vinculada a outra entrada. Atualize a tela.');
  if(window.UNIVERSA_REQUIRE_AUTH&&invoice&&!editing){
   const cloud=window.oficinaCloud;
   if(typeof cloud?.commitInvoicePurchase!=='function')
    throw Error('A gravação segura da NF não está disponível. Reabra o aplicativo atualizado.');
   const button=dlg.querySelector('.dialog-actions button[type="submit"]');
   if(button?.disabled)return false;
   if(button)button.disabled=true;
   cloud.commitInvoicePurchase({...form,invoiceId:String(invoice.id)}).then(result=>{
    if(dlg.isConnected)dlg.close();
    location.hash='compras';render('compras');
    alert('Entrada #'+result.number+' da NF '+invoice.numero+
     ' salva no Supabase com uma conta a pagar. ESTOQUE AINDA NÃO ATUALIZADO. Na Entrada de Materiais, clique em "Receber / Atualizar estoque" quando conferir o recebimento físico.');
   }).catch(error=>{
    alert('Não foi possível confirmar a entrada da NF: '+String(error?.message||error)+
      '. A tela foi preservada. Verifique a sincronização e se a NF já foi vinculada antes de tentar novamente.');
   }).finally(()=>{if(button)button.disabled=false});
   return false; // Mantém o formulário aberto até a confirmação real do servidor.
  }
  const number=Number(db.seq.purchase||1);
  const pur={id:id(),number,...form,status:'aberta',receivedAt:'',accountId:'',
   ...(invoice?{invoiceId:invoice.id}:{})};
  const account={id:id(),kind:'pagar',purchaseId:pur.id,orderId:'',
   descricao:'Entrada de Materiais #'+number+' · '+sup.nome,dueDate:pur.dueDate,
   valor:total,payments:[]};
  pur.accountId=account.id;
  const previousPurchases=db.purchases,previousTransactions=db.transactions,previousSeq={...db.seq};
  const priorInvoicePurchase=invoice?.purchaseId;
  db.purchases=[...db.purchases,pur];
  db.transactions=[...db.transactions,account];
  db.seq.purchase=number+1;
  if(invoice)invoice.purchaseId=pur.id;
  if(save()===false){
   db.purchases=previousPurchases;db.transactions=previousTransactions;db.seq=previousSeq;
   if(invoice)invoice.purchaseId=priorInvoicePurchase;
   const cloud=window.oficinaCloud;
   const reason=window.UNIVERSA_REQUIRE_AUTH?
     (!cloud?.session||!cloud?.active?'A sessão do Supabase não está ativa. Faça login novamente.':
      cloud.paused?'A sincronização está bloqueada: '+String(cloud.status||'revisão da nuvem pendente').slice(0,200):
      !navigator.onLine?'O dispositivo está sem internet.':
      'O navegador não conseguiu guardar a alteração. Confira o espaço disponível e o status da nuvem.'):
     'Não foi possível salvar os dados neste navegador.';
   throw Error('A entrada da NF NÃO foi gravada. '+reason+
    ' Use "Verificar sincronização" nesta tela e tente salvar somente depois da confirmação. Nenhuma nova entrada ou despesa foi criada por esta tentativa.');
  }
  return true;
 },dlg=>{
  const select=dlg.querySelector('[name="supplierId"]');
  if(select)select.value=supplierId;
  dlg.querySelector('[data-action="add-purchase-row"]').onclick=()=>addPurchaseRow(dlg);
  if(window.UNIVERSA_REQUIRE_AUTH){
   const footer=dlg.querySelector('.dialog-actions');
   if(footer){
    const message=document.createElement('p');
    message.className='form-note ua-nfe-sync-status';
    message.setAttribute('role','status');
    message.setAttribute('aria-live','polite');
    message.textContent='Antes de salvar a NF, confira o status Sincronizado.';
    const retry=document.createElement('button');
    retry.type='button';retry.className='btn small';
    retry.textContent='Verificar sincronização';
    retry.title='Verificar se os dados locais e a revisão no Supabase permitem salvar sem conflito';
    retry.onclick=async()=>{
     const cloud=window.oficinaCloud;
     if(!cloud?.retrySafeSynchronization){
      message.textContent='O módulo de sincronização não está disponível. Reabra o aplicativo atualizado.';
      return;
     }
     retry.disabled=true;
     message.textContent='Conferindo dados no Supabase, sem alterar a NF...';
     try{
      const check=await cloud.retrySafeSynchronization();
      message.textContent='Sincronização confirmada (revisão '+check.revision+'). Confira os itens e clique em Salvar.';
     }catch(err){
      message.textContent='Não foi possível liberar o salvamento: '+String(err?.message||err).slice(0,250)+
       ' Preserve esta tela e não crie outra entrada até resolver a sincronização.';
     }finally{retry.disabled=false}
    };
    footer.before(message);
    footer.prepend(retry);
   }
  }
  dlg.querySelector('[data-quick-material]').onclick=()=>{
   const rows=[...dlg.querySelectorAll('.purchase-row')];
   const target=rows.find(r=>!r.querySelector('[data-pur-product]')?.value)||rows[rows.length-1];
   if(target)quickCreatePurchaseMaterial(dlg,target);
   else{addPurchaseRow(dlg);quickCreatePurchaseMaterial(dlg,dlg.querySelector('.purchase-row:last-child'));}
  };
  dlg.querySelector('[data-quick-supplier]').onclick=e=>{
   if(invoice)return quickInvoiceSupplier(dlg,invoice,e.currentTarget);
   supplierModal('',{onSaved:id=>selectPurchaseSupplier(dlg,id)});
  };
  for(const name of ['frete','outrasDespesas'])dlg.querySelector('[name="'+name+'"]')?.addEventListener('input',()=>calcPurchase(dlg));
  const loadExtras=dlg.querySelector('[data-load-invoice-extras]');
  if(loadExtras)loadExtras.onclick=async()=>{
   loadExtras.disabled=true;
   try{
    const data=invoice.custosAdicionais||(invoice.chave&&await window.oficinaCloud?.fiscalInvoiceExtras?.(invoice.chave));
    if(!data)throw Error('XML completo não disponível. Informe os valores da NF manualmente.');
    const frete=purchaseExtraAmount(data.frete),outras=purchaseExtraAmount(data.outrasDespesas);
    if(!dlg.isConnected)return;
    if(!confirm('Preencher valores do XML: Frete '+money(frete)+' e Outras despesas '+money(outras)+'? Os valores atuais desses campos serão substituídos.'))return;
    dlg.querySelector('[name="frete"]').value=frete;dlg.querySelector('[name="outrasDespesas"]').value=outras;calcPurchase(dlg);
   }catch(error){alert(String(error?.message||error))}
   finally{loadExtras.disabled=false}
  };
  const validated=(proposed||[]).filter(row=>
   (!row.productId||db.products.some(p=>p.id===row.productId&&uaIsPurchaseProduct(p)))&&
   Number(row.quantidade)>0&&Number.isFinite(Number(row.custo))&&Number(row.custo)>=0);
  if(validated.length)validated.forEach(row=>addPurchaseRow(dlg,row));
  else addPurchaseRow(dlg);
  calcPurchase(dlg);
 });
}
function editPurchase(pid){return purchaseModal([],{editId:pid})}
function prepareInvoicePurchase(invoiceId){return purchaseModal([],{invoiceId})}
function linkInvoicePurchase(invoiceId){
 const invoice=(db.invoices||[]).find(n=>n.id===invoiceId);
 if(!invoice||invoice.tipo!=='entrada')throw Error('Nota fiscal de entrada não encontrada.');
 if(invoice.purchaseId)throw Error('A nota já está vinculada a uma entrada.');
 const available=(db.purchases||[]).filter(p=>p.status!=='cancelada'&&!p.invoiceId);
 if(!available.length)return alert('Não há entradas disponíveis. Use Preparar entrada para cadastrar a partir da NF.');
 const options=available.map(p=>'<option value="'+esc(p.id)+'">#'+p.number+' · '+esc(p.supplierNome)+
  ' · '+money(purchaseTotal(p))+' · '+esc(p.status)+'</option>').join('');
 return openModal('Vincular NF a uma entrada existente',
  '<p class="form-note">Use esta opção quando a compra já foi lançada. Não cria nova despesa e não altera o estoque.</p>'+
  '<label>Entrada existente<select name="purchaseId" required><option value="">Selecione uma entrada</option>'+options+'</select></label>'+
  '<p class="form-note">Por segurança, os totais devem coincidir. Caso contrário, corrija a entrada antes de vinculá-la.</p>',
  v=>{
   const pur=db.purchases.find(p=>p.id===v.purchaseId&&!p.invoiceId&&p.status!=='cancelada');
   if(!pur)throw Error('Entrada já vinculada, cancelada ou não encontrada.');
   if(Math.abs(purchaseTotal(pur)-Number(invoice.valor))>.01)
    throw Error('Total da NF '+money(invoice.valor)+' é diferente da entrada '+money(purchaseTotal(pur))+
     '. Revise custos e quantidades antes de vincular.');
   const before=pur.invoiceId,oldLink=invoice.purchaseId;
   pur.invoiceId=invoice.id;invoice.purchaseId=pur.id;
   if(save()===false){
    if(before===undefined)delete pur.invoiceId;else pur.invoiceId=before;
    if(oldLink===undefined)delete invoice.purchaseId;else invoice.purchaseId=oldLink;
    throw Error('Não foi possível salvar vínculo; os registros foram preservados.');
   }
   return true;
  });
}
const uaRecebimentoInFlight=new Set();
function receivePurchase(pid){
 const p=db.purchases.find(x=>x.id===pid);
 if(!p||p.status!=='aberta')return alert('Esta entrada já foi confirmada ou cancelada.');
 const items=(p.items||[]).map(i=>({product:getProduct(i.productId),qty:Number(i.quantidade),cost:Number(i.custo)}));
 if(!items.length||items.some(i=>!i.product||!uaIsPurchaseProduct(i.product)||!Number.isFinite(i.qty)||i.qty<=0||!Number.isFinite(i.cost)||i.cost<0))
  return alert('Entrada inválida: confira todos os materiais, quantidades e custos antes de confirmar.');
 if(new Set(items.map(i=>i.product.id)).size!==items.length)return alert('Entrada contém material duplicado. Revise os itens antes de receber.');
 if(!confirm('Confirmar recebimento da entrada #'+p.number+'? Os itens físicos serão adicionados ao estoque uma única vez. Tributos não movimentam estoque. Confira quantidades e unidades antes.'))return;
 if(window.UNIVERSA_REQUIRE_AUTH){
  if(uaRecebimentoInFlight.has(pid))return alert('Esta entrada já está sendo conferida no servidor. Não repita a operação.');
  const cloud=window.oficinaCloud;
  if(!cloud?.commitPurchaseReceipt)return alert('A atualização segura de estoque não está disponível. Reabra o aplicativo e confira a sincronização.');
  uaRecebimentoInFlight.add(pid);
  cloud.commitPurchaseReceipt(pid).then(result=>{
   alert(result.alreadyReceived
    ?'A entrada #'+result.number+' já constava como recebida. Nenhum material foi lançado novamente.'
    :'Entrada #'+result.number+' confirmada no Supabase: '+result.count+' materiais atualizados no estoque e Kardex. Confira o indicador Sincronizado.');
  }).catch(err=>{
   alert('Não foi possível confirmar o recebimento: '+String(err?.message||err)+
    '. Confira o estado da entrada e da nuvem antes de tentar novamente; não lance os mesmos materiais em Movimentar.');
  }).finally(()=>uaRecebimentoInFlight.delete(pid));
  return;
 }
 const previousProducts=db.products.map(x=>({...x})),previousMovements=db.stockMovements;
 const previousStatus=p.status,previousDate=p.receivedAt;
 for(const {product,qty,cost} of items){
  if(product.tipo==='tributos'){product.custo=round(cost);continue;}
  const before=Number(product.estoque)||0,next=Math.round((before+qty)*1000)/1000;
  product.custo=round((before*Number(product.custo||0)+qty*cost)/next);
  product.estoque=next;
  db.stockMovements=[...db.stockMovements,{id:id(),productId:product.id,nome:product.nome,
   delta:Math.round(qty*1000)/1000,date:iso(),purchaseId:p.id,note:'Entrada de materiais #'+p.number}];
 }
 p.status='recebida';p.receivedAt=iso();
 if(save()===false){
  db.products=previousProducts;db.stockMovements=previousMovements;
  p.status=previousStatus;p.receivedAt=previousDate;
  return alert('Não foi possível gravar a entrada. Quantidades e movimentações foram restauradas.');
 }
 render();
}
function cancelPurchase(pid){
 const p=db.purchases.find(x=>x.id===pid);
 if(!p||p.status!=='aberta')return alert('Não é possível cancelar esta entrada.');
 const t=db.transactions.find(x=>x.id===p.accountId);
 if(t&&cashReceived(t)>0)return alert('Esta entrada possui pagamentos. Regularize os pagamentos antes do cancelamento.');
 if(!confirm('Cancelar a entrada #'+p.number+'? A conta a pagar pendente será removida.'))return;
 const previousTransactions=db.transactions,previousStatus=p.status;
 const linkedInvoice=(db.invoices||[]).find(n=>n.id===p.invoiceId&&n.purchaseId===p.id);
 const oldInvoiceLink=linkedInvoice?.purchaseId;
 p.status='cancelada';
 if(t)db.transactions=db.transactions.filter(x=>x.id!==t.id);
 if(linkedInvoice)delete linkedInvoice.purchaseId;
 if(save()===false){
  p.status=previousStatus;db.transactions=previousTransactions;
  if(linkedInvoice)linkedInvoice.purchaseId=oldInvoiceLink;
  return alert('Falha ao salvar cancelamento. Nenhum lançamento foi excluído.');
 }
 render();
}
function printPurchaseOrder(pid){
 const p=db.purchases.find(x=>x.id===pid);
 if(!p)return alert('Entrada / pedido de compra não encontrado.');
 const supplier=getSupplier(p.supplierId);
 const details=[supplier?.nome||p.supplierNome,supplier?.doc||supplier?.cnpj||'',
  supplier?.endereco||''].filter(Boolean).join(' · ');
 const lines=(p.items||[]).map(item=>{
  const product=getProduct(item.productId);
  return '<tr><td>'+esc(product?.nome||'Material não identificado')+'</td>'+
   '<td>'+dec(item.quantidade)+'</td><td>'+esc(product?.unidade||'un')+'</td>'+
   '<td>'+money(item.custo)+'</td><td>'+money(Number(item.quantidade)*Number(item.custo))+'</td></tr>';
 }).join('');
 const signature=window.universaArtAssinatura?.image?.('ua-receipt-sig-img')||'';
 openPrint('Pedido de compra de materiais nº '+p.number,
  '<p><strong>Fornecedor:</strong> '+esc(details)+
  '<br><strong>Data:</strong> '+date(p.date)+
  '<br><strong>Vencimento:</strong> '+date(p.dueDate)+
  '<br><strong>Referência / NF:</strong> '+esc(p.referencia||'—')+
  '<br><strong>Situação:</strong> '+esc(p.status||'aberta')+'</p>'+
  '<table><thead><tr><th>Material</th><th>Quantidade</th><th>Unidade</th><th>Preço unitário</th><th>Total</th></tr></thead>'+
   '<tbody>'+lines+'</tbody></table>'+
  purchaseCostBreakdown(p)+'<h2>Total: '+money(purchaseTotal(p))+'</h2>'+
  '<p>Conferir quantidades, especificações e condições antes da compra/recebimento.</p>'+
  '<div class="sign"><div>'+signature+'UNIVERSA ART DESIGN · Responsável</div></div>');
}
function viewPurchase(pid){const p=db.purchases.find(x=>x.id===pid);if(!p)return;const rows=p.items.map(i=>td(esc(getProduct(i.productId)?.nome||'Produto não encontrado'),dec(i.quantidade),money(i.custo),money(i.quantidade*i.custo)));openModal('Entrada #'+p.number,`<p><strong>Fornecedor:</strong> ${esc(p.supplierNome)}<br><strong>Data:</strong> ${date(p.date)}<br><strong>Vencimento:</strong> ${date(p.dueDate)}<br><strong>Referência:</strong> ${esc(p.referencia||'—')}<br><strong>Situação:</strong> ${esc(p.status)}</p>${table(['Produto / item','Qtd.','Custo unit.','Subtotal'],rows)}${purchaseCostBreakdown(p)}<h3>Total: ${money(purchaseTotal(p))}</h3>`,()=>true)}
function duplicateQuote(qid){
 const q=getQuote(qid);if(!q)return;
 if(!confirm('Duplicar orçamento '+(q.controlCode||'#'+q.number)+' criando outro orçamento aberto?'))return;
 const beforeQuotes=db.quotes,beforeSeq={...db.seq};
 const clone={...q,id:id(),number:nextSaleNumber(),controlCode:nextControlCode('quote',iso()),status:'aberto',date:iso(),items:q.items.map(i=>({...i})),payment:{...q.payment}};
 delete clone.orderId;
 db.quotes=[...db.quotes,clone];
 if(save()===false){db.quotes=beforeQuotes;db.seq=beforeSeq;return alert('Falha ao duplicar. O número e o orçamento anterior foram preservados.');}
 render('orcamentos');
}
function shareQuote(qid){const q=getQuote(qid);if(!q)return;const c=getClient(q.clientId);const phone=String(c?.telefone||'').replace(/\D/g,'');const formatted=phone?(!phone.startsWith('55')&&phone.length>=10?'55'+phone:phone):'';const message=`Olá, ${c?.nome||q.clientNome}! Segue o resumo do orçamento ${q.controlCode||'#'+q.number} da ${db.company.nome||'marcenaria'}:\n${q.items.map(i=>`• ${i.descricao} — ${dec(i.quantidade)} × ${money(i.preco)}`).join('\n')}\n*Total: ${money(orderTotal(q))}*\nPagamento: ${paymentText(q.payment)}\nPrazo: ${q.entrega||'A combinar'}${q.entregaData?' ('+date(q.entregaData)+')':''}\nPosso enviar o PDF do orçamento em anexo.`;const w=window.open(`https://wa.me/${formatted}?text=${encodeURIComponent(message)}`,'_blank','noopener,noreferrer');if(!w)alert('Permita pop-ups para abrir o WhatsApp. O PDF deve ser anexado manualmente.');}
function deliveryInfo(o){if(!o.entregaData)return {label:'Sem data definida',type:''};if(['cancelado','entregue'].includes(o.status))return {label:date(o.entregaData),type:'success'};const remaining=Math.ceil((new Date(o.entregaData+'T12:00:00')-new Date(iso()+'T12:00:00'))/86400000);return remaining<0?{label:`Atrasado ${Math.abs(remaining)} dia(s)`,type:'danger'}:remaining<=7?{label:`Em ${remaining} dia(s)`,type:'warn'}:{label:date(o.entregaData),type:''};}
function productionView(){const list=db.orders.filter(o=>!['cancelado','entregue'].includes(o.status)).slice().sort((a,b)=>(a.entregaData||'9999').localeCompare(b.entregaData||'9999'));const q=search.producao.toLowerCase();const visible=list.filter(o=>[o.number,o.clientNome,o.status,o.entregaData,o.entrega].some(v=>String(v||'').toLowerCase().includes(q)));const late=list.filter(o=>deliveryInfo(o).type==='danger');const urgent=list.filter(o=>deliveryInfo(o).type==='warn');const noDate=list.filter(o=>!o.entregaData);
 content.innerHTML=`${intro('Planejamento da produção','Acompanhe prazos, reservas e entrega dos móveis.',`${list.length} pedido(s) em aberto`)}<div class="cards cards-three"><div class="card"><div class="label">Atrasados</div><div class="value ${late.length?'danger-text':''}">${late.length}</div></div><div class="card"><div class="label">Próximos 7 dias</div><div class="value">${urgent.length}</div></div><div class="card"><div class="label">Sem data prevista</div><div class="value">${noDate.length}</div></div></div><section class="panel gap-top"><div class="toolbar">${inputSearch('producao')}<div class="actions">${button('Ver pedidos','goto-orders')}</div></div>${table(['Pedido / Cliente','Data prevista','Situação','Materiais','Próximo passo'],visible.map(o=>{const d=deliveryInfo(o);return td(`<strong>#${o.number} · ${esc(o.clientNome)}</strong><div class="small muted">${esc(o.entrega||'')}</div>`,`${date(o.entregaData)}<div class="small">${pill(d.label,d.type)}</div>`,pill(statusText[o.status]||o.status),pill(o.stockState==='reservado'?'Reservados':o.stockState==='baixado'?'Baixados':'Pendente',o.stockState==='pendente'?'warn':'success'),`<div class="row-actions">${o.status==='confirmado'&&o.stockState==='pendente'?button('Reservar','reserve-order',o.id,'small'):''}${o.status==='confirmado'?button('Iniciar produção','start-order',o.id,'small accent'):''}${o.status==='producao'?button('Marcar pronto','ready-order',o.id,'small'):''}${o.status==='pronto'?button('Entregar','deliver-order',o.id,'small'):''}</div>`)}),'Nenhum pedido em produção.')}</section><p class="footer-note">Para acompanhar os prazos, informe a “Data prevista de entrega” ao criar novos orçamentos ou pedidos. Os pedidos antigos continuam válidos.</p>`;
}
function csvSafe(v){let s=String(v??'');if(/^[\s]*[=+@]/.test(s)||/^[\s]*-(?!\d)/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'}
function exportCsv(name,headers,rows){const lines=[headers,...rows].map(r=>r.map(csvSafe).join(';')).join('\r\n');download(name,'\ufeff'+lines,'text/csv;charset=utf-8')}
function exportFinanceCsv(){exportCsv(`oficina-financeiro-${iso()}.csv`,['Tipo','Descrição','Vencimento','Valor','Pago','Saldo','Pedido','Compra'],db.transactions.map(t=>[kindText[t.kind],t.descricao,date(t.dueDate),dec(t.valor),dec(cashReceived(t)),dec(balance(t)),t.orderId?getOrder(t.orderId)?.number||'':'',t.purchaseId?db.purchases.find(p=>p.id===t.purchaseId)?.number||'':'']))}
function reportRows(){const from=reportFrom||'0000-00',to=reportTo||'9999-12';const orders=db.orders.filter(o=>o.date.slice(0,7)>=from&&o.date.slice(0,7)<=to&&o.status!=='cancelado');const transactions=db.transactions;const paid=transactions.flatMap(t=>(t.payments||[]).filter(p=>p.date.slice(0,7)>=from&&p.date.slice(0,7)<=to).map(p=>({kind:t.kind,date:p.date,descricao:t.descricao,valor:p.valor})));const revenue=round(paid.filter(p=>p.kind==='receber').reduce((s,p)=>s+p.valor,0)),expense=round(paid.filter(p=>p.kind==='pagar').reduce((s,p)=>s+p.valor,0));const sold=new Map();orders.forEach(o=>o.items.forEach(i=>{const key=i.productId||i.descricao;const a=sold.get(key)||{nome:i.descricao,qtd:0,total:0};a.qtd+=Number(i.quantidade);a.total+=Number(i.quantidade)*Number(i.preco);sold.set(key,a)}));return {orders,paid,revenue,expense,sales:round(orders.reduce((s,o)=>s+orderTotal(o),0)),ranking:[...sold.values()].sort((a,b)=>b.total-a.total)}}
function reportsView(){const r=reportRows();const pending=db.transactions.filter(t=>t.dueDate.slice(0,7)>=reportFrom&&t.dueDate.slice(0,7)<=reportTo).reduce((sum,t)=>{sum[t.kind]+=balance(t);return sum},{receber:0,pagar:0});content.innerHTML=`${intro('Relatórios','Acompanhe pedidos, recebimentos, despesas e produtos vendidos.')}${notice()}${window.universaArtKardex?.panel?.()||''}${window.universaArtRelatorioEstoque?.panel?.()||''}${window.universaArtRelatorioFinanceiro?.panel?.()||''}${window.universaArtCustoPedido?.panel?.()||''}<section class="panel gap-top"><div class="toolbar"><div class="period-filter"><label>De <input type="month" id="reportFrom" value="${esc(reportFrom)}"></label><label>Até <input type="month" id="reportTo" value="${esc(reportTo)}"></label></div><div class="actions">${button('Exportar CSV','export-report','','primary')}${button('Imprimir / PDF','print-report')}</div></div><div class="cards cards-three"><div class="card"><div class="label">Vendas em pedidos</div><div class="value">${money(r.sales)}</div><div class="note">${r.orders.length} pedido(s)</div></div><div class="card"><div class="label">Recebido no período</div><div class="value">${money(r.revenue)}</div><div class="note">Regime de caixa</div></div><div class="card"><div class="label">Pago no período</div><div class="value">${money(r.expense)}</div><div class="note">Regime de caixa</div></div></div><div class="kpi-mini"><span><strong>Saldo de caixa do período:</strong> ${money(r.revenue-r.expense)}</span><span><strong>Vencimentos a receber:</strong> ${money(pending.receber)}</span><span><strong>Vencimentos a pagar:</strong> ${money(pending.pagar)}</span></div></section><section class="panel gap-top"><h3>Produtos e serviços mais vendidos</h3>${table(['Descrição','Quantidade','Total vendido'],r.ranking.slice(0,20).map(x=>td(esc(x.nome),dec(x.qtd),money(x.total))),'Nenhum pedido no período.')}</section><section class="panel gap-top"><h3>Pedidos no período</h3>${table(['Pedido','Cliente','Data','Status','Total'],r.orders.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(o=>td(`#${o.number}`,esc(o.clientNome),date(o.date),pill(statusText[o.status]||o.status),money(orderTotal(o)))),'Nenhum pedido no período.')}</section>`;
 content.querySelectorAll('#reportFrom,#reportTo').forEach(el=>el.addEventListener('change',e=>{if(e.target.id==='reportFrom')reportFrom=e.target.value;else reportTo=e.target.value;if(reportFrom>reportTo){alert('O período inicial deve ser anterior ao final.');reportFrom=reportTo;}reportsView()}));window.universaArtKardex?.bind?.(content);window.universaArtRelatorioEstoque?.bind?.(content);window.universaArtRelatorioFinanceiro?.bind?.(content);window.universaArtCustoPedido?.bind?.(content);}
function exportReportCsv(){const r=reportRows();const rows=r.orders.map(o=>[o.number,o.clientNome,date(o.date),statusText[o.status]||o.status,dec(orderTotal(o))]);exportCsv(`oficina-relatorio-${reportFrom}-a-${reportTo}.csv`,['Pedido','Cliente','Data','Situação','Total'],rows)}
function printReport(){const r=reportRows();openPrint(`Relatório gerencial · ${reportFrom} a ${reportTo}`,`<p><strong>Vendas:</strong> ${money(r.sales)} · <strong>Recebido:</strong> ${money(r.revenue)} · <strong>Pago:</strong> ${money(r.expense)} · <strong>Saldo do período:</strong> ${money(r.revenue-r.expense)}</p>${table(['Pedido','Cliente','Data','Status','Valor'],r.orders.map(o=>td('#'+o.number,esc(o.clientNome),date(o.date),esc(statusText[o.status]||o.status),money(orderTotal(o)))))}<p style="font-size:12px">Valores calculados dos dados locais do navegador.</p>`)}
function dashboardUpgrade(){const active=db.orders.filter(o=>!['entregue','cancelado'].includes(o.status)),month=db.orders.filter(o=>o.status!=='cancelado'&&o.date.slice(0,7)===todayMonth()),receivables=db.transactions.filter(t=>t.kind==='receber'),payables=db.transactions.filter(t=>t.kind==='pagar'),due=receivables.reduce((s,t)=>s+balance(t),0),owed=payables.reduce((s,t)=>s+balance(t),0),received=receivables.reduce((s,t)=>s+cashReceived(t),0),paid=payables.reduce((s,t)=>s+cashReceived(t),0);const low=db.products.filter(p=>uaIsStockProduct(p)&&p.estoque<=p.minimo);const overdue=active.filter(o=>deliveryInfo(o).type==='danger');const pastDue=db.transactions.filter(t=>t.dueDate<iso()&&balance(t)>.005).length;
 const six=[];const now=new Date();for(let i=5;i>=0;i--){const d=new Date(now.getFullYear(),now.getMonth()-i,1),key=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;const monthPay=db.transactions.flatMap(t=>(t.payments||[]).filter(p=>p.date.slice(0,7)===key).map(p=>({kind:t.kind,valor:p.valor})));six.push({label:d.toLocaleDateString('pt-BR',{month:'short'}).replace('.',''),a:monthPay.filter(x=>x.kind==='receber').reduce((s,x)=>s+x.valor,0),b:monthPay.filter(x=>x.kind==='pagar').reduce((s,x)=>s+x.valor,0)})}const max=Math.max(1,...six.flatMap(m=>[m.a,m.b]));
 content.innerHTML=`${intro('Bem-vindo ao Oficina','Gestão da marcenaria em um só lugar.',window.UNIVERSA_REQUIRE_AUTH?'OFICINA 1.0':'Prévia de testes 1.2')}${notice()}<div class="quick-actions">${button('+ Novo cliente','new-client')}${button('+ Matéria-prima','new-raw')}${button('+ Novo orçamento','new-quote')}${button('Entrada de Materiais','go-purchases')}${button('Relatórios','go-reports')}</div><div class="cards cards-six">${[['Vendas do mês',money(month.reduce((s,o)=>s+orderTotal(o),0)),'Pedidos não cancelados'],['Pedidos em aberto',active.length,'Produção e entregas'],['A receber',money(due),'Parcelas em aberto'],['A pagar',money(owed),'Despesas pendentes'],['Saldo de caixa',money(received-paid),'Recebido - pago'],['Estoque mínimo',low.length,'Matérias-primas em alerta']].map(([a,b,c])=>`<div class="card"><div class="label">${a}</div><div class="value">${b}</div><div class="note">${c}</div></div>`).join('')}</div><div class="grid"><section class="panel"><div class="panel-head"><h3>Movimentação de caixa · 6 meses</h3><span class="muted small">Recebimentos e pagamentos</span></div><div class="chart-legend"><span><i class="dot received"></i> Recebimentos</span><span><i class="dot paid"></i> Pagamentos</span></div><div class="chart-bars">${six.map(m=>`<div class="chart-col"><div class="chart-pair"><div class="bar received" style="height:${Math.max(m.a?3:0,m.a/max*100)}%" title="Recebido: ${money(m.a)}"></div><div class="bar paid" style="height:${Math.max(m.b?3:0,m.b/max*100)}%" title="Pago: ${money(m.b)}"></div></div><span>${esc(m.label)}</span></div>`).join('')}</div></section><section class="panel"><h3>Avisos e prioridades</h3><div class="summary-list gap-top"><div class="summary-row"><span>Pedidos com entrega atrasada</span><strong>${pill(overdue.length,overdue.length?'danger':'success')}</strong></div><div class="summary-row"><span>Contas vencidas</span><strong>${pill(pastDue,pastDue?'warn':'success')}</strong></div><div class="summary-row"><span>Materiais no mínimo</span><strong>${pill(low.length,low.length?'warn':'success')}</strong></div><div class="summary-row"><span>Entradas pendentes</span><strong>${db.purchases.filter(p=>p.status==='aberta').length}</strong></div></div>${overdue.length?`<p class="form-note gap-top">Entregas atrasadas: ${overdue.slice(0,3).map(o=>`#${o.number}`).join(', ')}. Abra o menu Produção.</p>`:''}</section></div><div class="grid"><section class="panel"><div class="panel-head"><h3>Pedidos recentes</h3>${button('Ver todos','goto-orders','','small')}</div>${db.orders.length?db.orders.slice().reverse().slice(0,6).map(o=>`<div class="summary-row gap-top"><span>#${o.number} · ${esc(o.clientNome)}</span><strong>${pill(statusText[o.status]||o.status)}</strong></div>`).join(''):'<div class="empty">Nenhum pedido cadastrado.</div>'}</section><section class="panel"><h3>Materiais que precisam de atenção</h3>${low.length?low.slice(0,6).map(p=>`<div class="summary-row gap-top"><span>${esc(p.nome)}</span><strong>${dec(p.estoque)} ${esc(p.unidade||'un')}</strong></div>`).join(''):'<div class="empty">Nenhum material no nível mínimo.</div>'}<div class="actions gap-top">${button('Ver estoque','goto-products','','small')}</div></section></div>`;
}
function navigateExtras(a){if(a==='go-purchases'){location.hash='compras';render('compras');return true}if(a==='go-reports'){location.hash='relatorios';render('relatorios');return true}if(a==='view-purchase')return false;return false}