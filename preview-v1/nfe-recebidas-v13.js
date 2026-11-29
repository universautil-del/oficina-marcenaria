'use strict';
/* OFICINA — NF-e recebidas. Somente lista metadados obtidos pelo robô protegido.
   "Atualizar lista" lê o Supabase; não faz acesso direto à SEFAZ nem upload de A1.
   Nenhuma nota desta tabela gera despesa ou movimentação de estoque sozinha. */
(function(){
 const state={loading:false,result:null,message:''};
 const escFiscal=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const brl=v=>Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
 const shortDate=s=>/^\d{4}-\d\d-\d\d/.test(String(s||''))?String(s).slice(0,10).split('-').reverse().join('/'):'—';
 const github='https://github.com/universautil-del/oficina-marcenaria/actions/workflows/oficina-nfe-dfe-a1.yml';
 const formatStatus=state=>{
  if(!state)return 'Integração fiscal ainda não configurada no Supabase.';
  return 'Última consulta: '+(state.ultima_consulta_em?new Date(state.ultima_consulta_em).toLocaleString('pt-BR'):'não realizada')+
   ' · SEFAZ: '+(state.ultimo_status||'não configurado')+
   (state.proxima_consulta_em?' · Próxima tentativa: '+new Date(state.proxima_consulta_em).toLocaleString('pt-BR'):'')+
   (state.mensagem?' · '+state.mensagem:'');
 };
 function renderList(container){
  const docs=state.result?.documents||[];
  const status=state.result?.state;
  const title=container.querySelector('#uaNfeSyncStatus');
  if(title)title.textContent=state.loading?'Consultando notas já sincronizadas...':state.message||formatStatus(status);
  const region=container.querySelector('#uaNfeSyncRows');
  if(!region)return;
  const imported=new Map((db.invoices||[]).filter(i=>i.chave).map(i=>[String(i.chave),i]));
  region.innerHTML=docs.length?'<div class="ua-nfe-grid">'+docs.map(doc=>{
   const invoice=imported.get(String(doc.chave));
   const full=doc.tipo==='completa';
   const cancelled=doc.situacao==='cancelada';
   const purchase=invoice&&(db.purchases||[]).find(p=>String(p.id)===String(invoice.purchaseId||'')||String(p.invoiceId||'')===String(invoice.id));
   const authorized=doc.situacao==='autorizada';
   const canImport=full&&authorized&&!invoice;
   const canLaunch=full&&authorized&&invoice&&invoice.tipo==='entrada'&&!invoice.purchaseId&&!purchase;
   const statusText=cancelled?'Cancelada — não lançar':purchase?(purchase.status==='recebida'?'Recebida — estoque atualizado':purchase.status==='aberta'?'Lançada — aguardando recebimento':'Entrada já vinculada'):invoice?(invoice.purchaseId?'Vínculo existente — verificar entrada':invoice.tipo==='entrada'?'Importada — lançamento pendente':'Nota já cadastrada'):full?(authorized?'XML completo — pronta para importar':'Situação fiscal a conferir'):'Somente resumo — aguardando XML';
   return '<article class="ua-nfe-item"><div><strong>NF '+escFiscal(doc.numero||'—')+'</strong> · '+
    escFiscal(shortDate(doc.emitida_em))+'</div>'+
    '<div class="ua-nfe-supplier">'+escFiscal(doc.emitente_nome||'Fornecedor não informado')+'</div>'+
    '<div class="ua-nfe-amount">'+brl(doc.valor)+'</div>'+
    '<div class="ua-nfe-status">'+escFiscal(statusText)+'</div>'+
    '<div class="ua-nfe-key">Chave: '+escFiscal(doc.chave)+'</div>'+
    (canImport?'<button class="btn small primary" type="button" data-import-nfe="'+escFiscal(doc.chave)+'">Importar e lançar</button>':
     canLaunch?'<button class="btn small primary" type="button" data-launch-nfe="'+escFiscal(invoice.id)+'">Continuar lançamento</button>':
     purchase?'<button class="btn small" type="button" data-view-nfe-purchase="'+escFiscal(purchase.id)+'">Ver entrada</button>':'')+
    '</article>';
  }).join('')+'</div>':'<p class="muted">Nenhuma nota consultada até o momento. Configure a integração e execute o robô fiscal no GitHub Actions. A consulta pode retornar apenas resumos até a manifestação do destinatário.</p>';
  region.querySelectorAll('[data-import-nfe]').forEach(button=>button.onclick=async()=>{
   const chave=button.dataset.importNfe;
   if(!confirm('Importar e lançar esta NF-e? Confira fornecedor, materiais, quantidades, unidades, custos e vencimento antes de salvar. O estoque só muda ao confirmar o recebimento.'))return;
   const cloud=window.oficinaCloud;
   if(!cloud?.importFiscalNfe)return alert('Reabra o aplicativo para habilitar a importação protegida.');
   button.disabled=true;
   let out;
   try{
    out=await cloud.importFiscalNfe(chave);
   }catch(error){
    alert('Importação não concluída: '+String(error?.message||error).slice(0,280));
    return;
   }finally{button.disabled=false}
   // Importação foi confirmada no servidor; não confundir falha do formulário com falha de importação.
   try{openLaunch(out.invoiceId)}
   catch(error){alert('NF '+out.number+' importada. Para continuar sem duplicar, use Continuar lançamento. '+String(error?.message||error).slice(0,220))}
  });
  region.querySelectorAll('[data-launch-nfe]').forEach(button=>button.onclick=()=>{
   try{openLaunch(button.dataset.launchNfe)}catch(error){alert(String(error?.message||error))}
  });
  region.querySelectorAll('[data-view-nfe-purchase]').forEach(button=>button.onclick=()=>{
   try{if(typeof viewPurchase!=='function')throw Error('Consulta de entrada indisponível. Atualize o OFICINA.');viewPurchase(button.dataset.viewNfePurchase)}
   catch(error){alert(String(error?.message||error))}
  });

 }
 function openLaunch(invoiceId){
  const invoice=(db.invoices||[]).find(n=>String(n.id)===String(invoiceId));
  if(!invoice||invoice.tipo!=='entrada')throw Error('Nota de entrada não encontrada.');
  const purchase=(db.purchases||[]).find(p=>String(p.id)===String(invoice.purchaseId||'')||String(p.invoiceId||'')===String(invoice.id));
  if(purchase){if(typeof viewPurchase!=='function')throw Error('Entrada já vinculada. Consulte Entrada de Materiais.');return viewPurchase(purchase.id)}
  if(invoice.purchaseId)throw Error('Nota com vínculo existente. Confira a entrada antes de continuar.');
  if(typeof prepareInvoicePurchase!=='function')throw Error('Formulário de lançamento indisponível. Reabra o OFICINA.');
  return prepareInvoicePurchase(invoice.id);
 }
 async function refresh(section){
  if(state.loading)return;
  const cloud=window.oficinaCloud;
  if(!cloud?.listFiscalNfe){
   state.message='Para consultar NF-e, entre no aplicativo autenticado com Supabase.';
   renderList(section);return;
  }
  state.loading=true;state.message='';renderList(section);
  try{state.result=await cloud.listFiscalNfe();state.message=''}
  catch(error){state.result=null;state.message='Consulta indisponível: '+String(error?.message||error).slice(0,260)+
    '. Confira se a migração SQL e os segredos fiscais foram configurados.'}
  finally{state.loading=false;renderList(section)}
 }
 function mount(){
  if(location.hash.slice(1)!=='notas'||!content)return;
  if(content.querySelector('#uaNfeSyncPanel'))return;
  const section=document.createElement('section');
  section.id='uaNfeSyncPanel';
  section.className='panel gap-top ua-nfe-sync';
  section.innerHTML='<div class="ua-nfe-heading"><div><h3>NF-e emitidas para meu CNPJ</h3>'+
   '<p class="muted">Consulta automática ao serviço de distribuição da SEFAZ, usando A1 protegido no servidor. Use Importar e lançar para abrir a conferência dos materiais. Salve a entrada e confirme o recebimento físico separadamente.</p></div>'+
   '<div class="ua-nfe-actions"><button type="button" class="btn primary" id="uaNfeRefresh">Atualizar lista</button>'+
   '<a class="btn" target="_blank" rel="noopener noreferrer" href="'+github+'">Executar consulta fiscal</a></div></div>'+
   '<p class="ua-nfe-sync-info" role="status" id="uaNfeSyncStatus"></p>'+
   '<div id="uaNfeSyncRows"><p class="muted">Clique em Atualizar lista para verificar os documentos sincronizados.</p></div>'+
   '<p class="muted small">Notas em resumo: o XML completo pode depender da manifestação do destinatário. Não realizamos manifestações fiscais automaticamente. Executar consulta fiscal abre o GitHub Actions e exige configuração prévia dos segredos A1.</p>';
  const intro=content.querySelector('.intro');
  if(intro)intro.after(section);else content.prepend(section);
  section.querySelector('#uaNfeRefresh').onclick=()=>refresh(section);
  if(state.result)renderList(section);
 }
 if(typeof v5InvoiceView==='function'){
  const previous=v5InvoiceView;
  v5InvoiceView=function(...args){previous.apply(this,args);mount()};
  if(location.hash.slice(1)==='notas')render('notas');
 }
 window.oficinaNfeRecebidas={refresh:()=>{const host=content.querySelector('#uaNfeSyncPanel');if(host)return refresh(host)}};
})();
