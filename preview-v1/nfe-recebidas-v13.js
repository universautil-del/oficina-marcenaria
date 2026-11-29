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
  const imported=new Set((db.invoices||[]).map(i=>String(i.chave||'')));
  region.innerHTML=docs.length?'<div class="ua-nfe-grid">'+docs.map(doc=>{
   const already=imported.has(String(doc.chave));
   const full=doc.tipo==='completa';
   const cancelled=doc.situacao==='cancelada';
   const canImport=full&&!cancelled&&!already;
   const statusText=cancelled?'Cancelada — não importar':already?'Já cadastrada no OFICINA':full?'XML completo':'Somente resumo — aguardando XML';
   return '<article class="ua-nfe-item"><div><strong>NF '+escFiscal(doc.numero||'—')+'</strong> · '+
    escFiscal(shortDate(doc.emitida_em))+'</div>'+
    '<div class="ua-nfe-supplier">'+escFiscal(doc.emitente_nome||'Fornecedor não informado')+'</div>'+
    '<div class="ua-nfe-amount">'+brl(doc.valor)+'</div>'+
    '<div class="ua-nfe-status">'+escFiscal(statusText)+'</div>'+
    '<div class="ua-nfe-key">Chave: '+escFiscal(doc.chave)+'</div>'+
    (canImport?'<button class="btn small primary" type="button" data-import-nfe="'+escFiscal(doc.chave)+'">Importar para conferência</button>':'')+
    '</article>';
  }).join('')+'</div>':'<p class="muted">Nenhuma nota consultada até o momento. Configure a integração e execute o robô fiscal no GitHub Actions. A consulta pode retornar apenas resumos até a manifestação do destinatário.</p>';
  region.querySelectorAll('[data-import-nfe]').forEach(button=>button.onclick=async()=>{
   const chave=button.dataset.importNfe;
   if(!confirm('Importar esta NF-e ao OFICINA para revisar fornecedor, matérias-primas, quantidades e custos? Isso não cria despesa nem altera estoque.'))return;
   const cloud=window.oficinaCloud;
   if(!cloud?.importFiscalNfe)return alert('Reabra o aplicativo para habilitar a importação protegida.');
   button.disabled=true;
   try{
    const out=await cloud.importFiscalNfe(chave);
    alert('NF '+out.number+' importada. Agora confira os itens antes de salvar a entrada de materiais.');
    if(typeof prepareInvoicePurchase==='function')prepareInvoicePurchase(out.invoiceId);
   }catch(error){alert('Importação não concluída: '+String(error?.message||error).slice(0,280))}
   finally{button.disabled=false}
  });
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
   '<p class="muted">Consulta automática ao serviço de distribuição da SEFAZ, usando A1 protegido no servidor. Importação e recebimento sempre mediante conferência.</p></div>'+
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
