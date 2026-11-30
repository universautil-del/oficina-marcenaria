'use strict';
/* OFICINA v0.6 — login + sincronização opcional no Supabase (não armazena senhas). */
(function () {
 const SECURE=!!window.UNIVERSA_REQUIRE_AUTH;
 const CFG='universalartes-v1-cloud-config';
 const SES=SECURE?'universalartes-secure-session-v1':'universalartes-v1-cloud-session';
 const CACHE=SECURE?'universalartes-secure-cache-v1':'universalartes-v1-cloud-cache';
 const META=SECURE?'universalartes-secure-meta-v1':'universalartes-v1-cloud-meta';
 const state={cfg:null,session:null,remote:null,rev:null,active:false,paused:false,busy:false,
   lastSynced:'',status:'Local — somente neste navegador',timer:null,userId:null};
 const safeParse=(s)=>{try{return JSON.parse(s)}catch{return null}};
 state.cfg=safeParse(localStorage.getItem(CFG));
 // A URL e a chave publicável não são segredos: quando o proprietário publicar
 // preview-v1/public-cloud-config.js, a mesma conexão será sugerida no PC e no celular.
 const published=window.UNIVERSA_PUBLIC_SUPABASE;
 if(!state.cfg&&published&&validURL(String(published.url||''))&&isPublicKey(String(published.key||''))){
  state.cfg={url:String(published.url),key:String(published.key)};
 }

 state.session=safeParse(sessionStorage.getItem(SES));
 const msg=e=>e?.message||'Erro desconhecido';
 function valid(data){return data&&data.version===3&&['clients','products','orders','quotes','transactions','stockMovements'].every(k=>Array.isArray(data[k]))}
 function validURL(url){try{const u=new URL(url);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.search&&!u.hash&&/^[a-z0-9-]+\.supabase\.co$/.test(u.hostname)&&!u.pathname.replace(/\//g,'')}catch{return false}}
 function friendlyError(e){const m=String(msg(e));return m.slice(0,190)}
 function isPublicKey(key){
  if(/^sb_publishable_[A-Za-z0-9_-]+$/.test(key))return true;
  try{
   const parts=String(key).split('.');
   if(parts.length!==3)return false;
   const payload=JSON.parse(atob(parts[1].replace(/-/g,'+').replace(/_/g,'/')));
   return payload?.role==='anon';
  }catch{return false}
 }
 function apiKey(){return state.cfg?.key||''}
 async function request(path,{method='GET',body,auth=true,extra={}}={}){
  if(!state.cfg||!validURL(state.cfg.url))throw Error('Configure uma URL válida do projeto Supabase.');
  const headers={'apikey':apiKey(),'Content-Type':'application/json',...extra};
  if(auth){const token=await accessToken();headers.Authorization=`Bearer ${token}`}
  const res=await fetch(state.cfg.url+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store'});
  const content=await res.text();let data=null;try{data=content?JSON.parse(content):null}catch{data=content}
  if(!res.ok)throw Error(data?.msg||data?.error_description||data?.message||`HTTP ${res.status}`);
  return data;
 }
 async function accessToken(){
  if(!state.session)throw Error('É necessário entrar na sua conta.');
  if((state.session.exp||0)>Date.now()+75_000)return state.session.at;
  const s=await request('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:state.session.rt},auth:false});
  if(!s?.access_token)throw Error('Sessão expirada. Faça login novamente.');
  saveSession(s);return state.session.at;
 }
 function saveSession(s){
  if(!s?.access_token||!s?.user?.id)throw Error('Não foi possível identificar o usuário do Supabase.');
  state.session={at:s.access_token,rt:s.refresh_token,exp:Date.now()+(Number(s.expires_in)||3600)*1000,id:s.user.id,email:s.user.email||''};
  sessionStorage.setItem(SES,JSON.stringify(state.session));state.userId=s.user.id;
 }
 async function login(email,password,signup=false){
  if(!state.cfg)throw Error('Configure o projeto Supabase antes de entrar.');
  const path=signup?'/auth/v1/signup':'/auth/v1/token?grant_type=password';
  const response=await request(path,{method:'POST',body:{email,password},auth:false});
  if(!response?.access_token){if(signup){alert('Conta criada. Confirme seu e-mail, se solicitado pelo Supabase, e depois entre com sua senha.');return}
   throw Error('Login não autorizado. Confira seu e-mail e senha.')}
  saveSession(response);
  state.active=false;state.paused=false;state.remote=null;state.lastSynced='';state.rev=null;
  if(SECURE){await secureStart();window.dispatchEvent(new Event('ua-secure-change'));return}
  await fetchRemote();state.status='Conectado — escolha como iniciar a sincronização';
  render('empresa');
 }
 async function fetchRemote(){
  const rows=await request(`/rest/v1/universalartes_preview_backups?user_id=eq.${encodeURIComponent(state.userId)}&select=data,revision&limit=1`);
  state.remote=Array.isArray(rows)?rows[0]||null:null;
  if(state.remote&&!valid(state.remote.data))throw Error('Os dados na nuvem têm formato incompatível. Não foram carregados.');
  return state.remote;
 }
 async function secureStart(){
  if(!SECURE||!state.session)throw Error('Faça login para abrir o painel seguro.');
  const remote=await fetchRemote();
  if(remote){
   activate(remote.data,remote.revision);
  }else{
   const initial={...blank(),suppliers:[],purchases:[],projects:[],invoices:[],orderAttachments:[],seq:{quote:1,order:1,purchase:1,project:1,invoice:1}};
   const revision=await request('/rest/v1/rpc/ua_iniciar_documento',{
    method:'POST',body:{p_documento:initial}
   });
   if(!Number.isSafeInteger(Number(revision))||Number(revision)<1)
    throw Error('A inicialização do banco não retornou revisão válida.');
   activate(initial,Number(revision));
  }
  state.status='Acesso autenticado — sincronização por revisão';
 }
 function setDb(data){
  if(!valid(data))throw Error('Estrutura de dados incompatível.');
  db=JSON.parse(JSON.stringify(data));
 }
 function retainLocalCopy(){
  try{download(`universalartes-v1-backup-${new Date().toISOString().slice(0,10)}.json`,JSON.stringify(db,null,2));return true}
  catch(e){alert('Não foi possível fazer o backup: '+friendlyError(e));return false}
 }
 function saveLocalCloud(){sessionStorage.setItem(CACHE,JSON.stringify(db));sessionStorage.setItem(META,JSON.stringify({id:state.userId,rev:state.rev,lastSynced:state.lastSynced,active:true}))}
 function activate(data,rev){
  setDb(data);state.rev=rev;state.active=true;state.paused=false;state.lastSynced=JSON.stringify(data);
  state.status='Sincronizado';if(SECURE){setupExtras();v5InitData();}saveLocalCloud();
  // Após exportar o backup anterior, deixa o modo visitante sem dados privados.
  if(!SECURE){localStorage.setItem(DB_KEY,JSON.stringify(blank()));localStorage.removeItem(OLD_CLIENTS);}
  render(location.hash.slice(1)||'dashboard');
 }
 async function selectRemote(){
  if(!state.session)throw Error('Entre na sua conta.');
  await fetchRemote();if(!state.remote){alert('A nuvem ainda está vazia. Use Enviar dados deste aparelho.');return}
  if(!confirm('Carregar os dados da nuvem neste navegador? Uma cópia dos dados locais será baixada antes da troca.'))return;
  if(!retainLocalCopy())return;
  activate(state.remote.data,state.remote.revision);
 }
 async function sendLocal(){
  if(!state.session)throw Error('Entre na sua conta.');
  const remote=await fetchRemote();
  if(remote)throw Error('Sua conta já tem dados na nuvem. Por segurança, esta ação NÃO sobrescreve registros existentes. Escolha "Usar dados da nuvem" e faça backup antes de qualquer restauração.');
  if(!confirm('A nuvem está vazia. Confirmar o primeiro envio dos dados deste aparelho?'))return;
  if(!retainLocalCopy())return;
  if(!valid(db))throw Error('Os dados locais são inválidos.');
  const snapshot=JSON.parse(JSON.stringify(db));
  const result=await request('/rest/v1/universalartes_preview_backups',{
   method:'POST',body:{user_id:state.userId,data:snapshot,revision:1},extra:{Prefer:'return=representation'}});

  if(!Array.isArray(result)||result.length!==1)throw Error('Conflito ao enviar: o registro na nuvem mudou. Recarregue e compare as versões.');
  activate(snapshot,result[0].revision);
 }
 function schedule(){
  if(!state.active||state.paused)return;
  clearTimeout(state.timer);state.timer=setTimeout(()=>flush().catch(error=>{
   state.status=`Não sincronizado: ${friendlyError(error)}`;showStatus();
  }),1200);
 }
 async function flush(){
  if(!state.active||state.paused||state.busy)return;
  if(!navigator.onLine){state.status='Offline — alterações só nesta sessão';showStatus();return}
  const snap=JSON.stringify(db);if(snap===state.lastSynced){state.status='Sincronizado';showStatus();return}
  if(new Blob([snap]).size>2_000_000){state.status='Backup maior que 2 MB: faça exportação e reduza anexos';state.paused=true;showStatus();return}
  state.busy=true;state.status='Enviando alterações…';showStatus();
  try{
   const rows=SECURE
    ? await request('/rest/v1/rpc/ua_atualizar_documento',{
       method:'POST',body:{p_documento:JSON.parse(snap),p_revisao_esperada:state.rev}})
    : await request(`/rest/v1/universalartes_preview_backups?user_id=eq.${encodeURIComponent(state.userId)}&revision=eq.${state.rev}`,{
       method:'PATCH',body:{data:JSON.parse(snap),revision:state.rev+1},extra:{Prefer:'return=representation'}});
   if(!state.active||!state.userId)return;
   if(SECURE?(!Number.isSafeInteger(Number(rows))||Number(rows)<=state.rev):(!Array.isArray(rows)||rows.length!==1)){state.paused=true;state.status='Conflito: outro aparelho alterou os dados. Faça backup e escolha qual versão manter.';return}
   state.rev=SECURE?Number(rows):rows[0].revision;state.lastSynced=snap;state.status='Sincronizado às '+new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
   saveLocalCloud();
  }catch(error){
   // Uma falha de rede ou permissão não pode disparar tentativas infinitas a cada 1,2 s.
   // Preserva o estado local nesta sessão e exige verificação antes de tentar novamente.
   state.paused=true;
   state.status='Envio interrompido: '+friendlyError(error)+'. Exporte um backup e verifique a nuvem.';
   throw error;
  }finally{state.busy=false;showStatus();if(state.active&&!state.paused&&JSON.stringify(db)!==state.lastSynced)schedule()}
 }
 async function refresh(){
  if(!state.active)return fetchRemote().then(()=>render('empresa'));
  if(state.busy)return;
  const local=JSON.stringify(db), dirty=local!==state.lastSynced;
  await fetchRemote();
  if(!state.remote)throw Error('A nuvem está vazia. Verifique seu projeto Supabase.');
  if(state.remote.revision===state.rev){state.paused=false;if(dirty)schedule();else{state.status='Sincronizado';showStatus()}return}
  if(dirty){state.paused=true;state.status='Conflito: mudanças em dois aparelhos. Exporte backup e escolha a versão.';showStatus();return}
  activate(state.remote.data,state.remote.revision);
 }

 async function inspectConnection(){
  if(!state.cfg||!validURL(state.cfg.url)||!isPublicKey(state.cfg.key))throw Error('Configure URL e chave pública do Supabase.');
  if(!state.session)throw Error('Entre com sua conta do Supabase.');
  const account=await request('/auth/v1/user');
  if(!account?.id||account.id!==state.userId)throw Error('A sessão autenticada não corresponde ao usuário atual.');
  const remote=await fetchRemote();
  return {auth:true,table:true,hasRecord:!!remote,revision:remote?.revision??null,
   synchronized:!!(state.active&&!state.paused&&remote&&state.rev===remote.revision&&JSON.stringify(db)===state.lastSynced)};
 }
 state.inspectConnection=inspectConnection;
 // Recupera uma sessão pausada somente se o servidor ainda estiver na mesma revisão.
 // Não descarta alterações locais, não sobrescreve outra sessão nem cria lançamentos.
 state.retrySafeSynchronization=async function(){
  if(!SECURE||!state.session||!state.active)throw Error('Sessão do OFICINA não está autenticada. Entre novamente antes de salvar a NF.');
  if(state.busy)throw Error('Há uma sincronização em andamento. Confira o indicador antes de continuar.');
  if(!navigator.onLine)throw Error('Sem conexão com a internet. Não é possível gravar a entrada.');
  const remote=await fetchRemote();
  if(!remote)throw Error('Documento não localizado no Supabase. Não recrie a NF ou o financeiro.');
  if(remote.revision!==state.rev){
   state.paused=true;
   state.status='Conflito: a nuvem está na revisão '+remote.revision+' e este aparelho na '+state.rev+'. Preserve seus dados e reconcilie antes de continuar.';
   showStatus();
   throw Error(state.status);
  }
  // Com a revisão igual, a operação de gravação por CAS ainda protege mudanças concorrentes.
  state.paused=false;
  const dirty=JSON.stringify(db)!==state.lastSynced;
  if(dirty)await flush();
  if(state.paused||JSON.stringify(db)!==state.lastSynced)
   throw Error(state.status||'A sincronização ainda não foi confirmada pelo servidor.');
  state.status='Sincronizado — pronto para conferir e salvar a entrada';
  showStatus();
  return {revision:state.rev,synchronized:true};
 };
 function logout(){
  const wasActive=state.active;
  if(state.active&&JSON.stringify(db)!==state.lastSynced&&!confirm('Existem alterações não sincronizadas. Ao sair elas podem ser perdidas. Deseja continuar?'))return;
  clearTimeout(state.timer);state.active=false;state.paused=false;state.rev=null;state.remote=null;state.lastSynced='';state.userId=null;state.session=null;
  sessionStorage.removeItem(SES);sessionStorage.removeItem(CACHE);sessionStorage.removeItem(META);
  state.status=SECURE?'Sessão encerrada':'Local — somente neste navegador';if(SECURE)db=blank();else if(wasActive){db=blank();localStorage.setItem(DB_KEY,JSON.stringify(db))}else{db=load()}render('empresa');
  if(SECURE)window.dispatchEvent(new Event('ua-secure-change'));
 }
 function showStatus(){
  let item=document.getElementById('cloudStatus');
  if(!item){item=document.createElement('button');item.id='cloudStatus';item.type='button';item.className='cloud-pill';item.onclick=()=>{location.hash='empresa';render('empresa')};document.querySelector('.top')?.insertBefore(item,document.querySelector('.avatar'))}
  item.textContent=state.active?state.status:(state.session?'Nuvem — conectada, sem sincronização':'Ativar nuvem');
  item.title='Acessar configurações de nuvem';
  item.classList.toggle('cloud-warn',state.paused||state.status.startsWith('Não sincronizado')||state.status.startsWith('Offline'));
  const panel=document.getElementById('cloudPanel');if(panel){const line=panel.querySelector('[data-cloud-status]');if(line)line.textContent=state.status}
 }
 function panel(){
  let el=document.getElementById('cloudPanel');if(el)return;
  el=document.createElement('section');el.id='cloudPanel';el.className='panel cloud-panel gap-top';
  const email=esc(state.session?.email||'');
  const configured=Boolean(state.cfg?.url&&state.cfg?.key);
  el.innerHTML=`<h3>☁️ ${SECURE?'Nuvem e login · Universa Art 1.0':'Nuvem e login · Universa Art 1.2'}</h3><p class="muted">${SECURE?'Acesso autenticado pelo Supabase. Confira o estado Sincronizado, valide a restauração do backup e evite alterações simultâneas no computador e no celular.':'Este ambiente é somente para testes e admite acesso local. Não use dados comerciais reais nesta prévia.'}</p>
  <div class="cloud-state"><strong>Estado:</strong> <span data-cloud-status>${esc(state.status)}</span></div>
  <div class="cloud-two">
   <div><h4>1. Conectar projeto Supabase</h4><form data-cloud-form="config"><label>URL do projeto (Project URL)<input name="url" type="url" placeholder="https://projeto.supabase.co" value="${esc(state.cfg?.url||'')}" required></label><label>Chave pública (publishable / anon) — nunca service_role<input name="key" type="text" autocomplete="off" value="${esc(state.cfg?.key||'')}" required></label><button class="btn" type="submit">Salvar configuração</button></form><p class="cloud-help">Antes de entrar, abra o <a href="https://github.com/universautil-del/oficina-marcenaria/blob/main/preview-v1/supabase-preview.sql" target="_blank" rel="noopener noreferrer">SQL do banco de testes</a>, copie seu conteúdo e execute no SQL Editor do Supabase. Nunca cole aqui chaves secretas ou service_role.</p></div>
   <div><h4>2. Entrar ou criar conta de teste</h4>${state.session?`<p>Usuário: <strong>${email}</strong></p><div class="actions"><button class="btn" type="button" data-cloud-action="logout">Sair</button></div>`:`<form data-cloud-form="auth"><label>E-mail<input name="email" type="email" autocomplete="email" required></label><label>Senha<input name="password" type="password" minlength="8" autocomplete="current-password" required></label><div class="actions"><button class="btn primary" name="mode" value="login" type="submit" ${configured?'':'disabled'}>Entrar</button><button class="btn" name="mode" value="signup" type="submit" ${configured?'':'disabled'}>Criar conta</button></div></form>`}</div>
  </div>
  ${state.session?`<div class="cloud-actions"><h4>3. Vincular dados deste aparelho à nuvem</h4><p class="muted">Envio inicial disponível apenas quando a nuvem está vazia. O sistema NÃO sobrescreve um registro existente por esse botão. Conflitos interrompem a sincronização, e você deve manter um backup de segurança.</p><div class="actions"><button type="button" class="btn primary" data-cloud-action="load">Usar dados da nuvem</button><button type="button" class="btn" data-cloud-action="upload">Enviar dados deste aparelho</button><button type="button" class="btn" data-cloud-action="refresh">Verificar atualizações</button><button type="button" class="btn" data-cloud-action="flush">Sincronizar agora</button></div></div>`:''}
  <p class="cloud-help">Enquanto a nuvem não estiver configurada, este site continua no modo local de testes. Em modo nuvem, os dados também permanecem temporariamente nesta aba para tolerar falhas de conexão. Não use equipamentos compartilhados e faça backups frequentes.</p>`;
  // Não exibir e-mail/senha quando não há projeto Supabase configurado.
  if(!configured&&!state.session){
    const authForm=el.querySelector('form[data-cloud-form="auth"]');
    if(authForm){
      authForm.hidden=true;
      const note=document.createElement('p');
      note.className='ua-cloud-start warn';
      note.textContent='A nuvem ainda não foi configurada. Informe a URL e a chave pública do seu projeto Supabase à esquerda. Depois de salvar, os campos de login serão habilitados.';
      authForm.before(note);
    }
  }else if(configured){
    const note=document.createElement('p');
    note.className='ua-cloud-start';
    note.textContent=state.session?'Conta conectada. Confira seus backups antes de sincronizar.':'Projeto configurado. Crie uma conta de teste ou entre com seu usuário Supabase. Nenhuma senha é fornecida pelo sistema.';
    el.querySelector('.cloud-state')?.after(note);
  }
  content.append(el);
 }
 const baseSave=save;
 save=function(){
  if(SECURE&&(!state.active||state.paused||!state.session))return false;
  if(!state.active)return baseSave();
  try{saveLocalCloud();state.status=SECURE?'Alterações locais aguardando confirmação do servidor':state.status;schedule();return true}catch(e){alert('Não foi possível manter alterações nesta sessão. Exporte backup: '+friendlyError(e));return false}
 };
 const baseRender=render;
 render=function(...args){baseRender(...args);if((args[0]||location.hash.slice(1))==='empresa')panel();showStatus()};
 document.addEventListener('submit',async e=>{
  const form=e.target.closest('form[data-cloud-form]');if(!form)return;
  e.preventDefault();const data=new FormData(form),btn=e.submitter;form.querySelectorAll('button').forEach(x=>x.disabled=true);
  try{
   if(form.dataset.cloudForm==='config'){
    const url=String(data.get('url')||'').trim().replace(/\/+$/,''),key=String(data.get('key')||'').trim();
    if(!validURL(url))throw Error('Use a URL HTTPS do projeto Supabase (*.supabase.co).');
    if(!isPublicKey(key))throw Error('Use somente a chave pública anon (JWT) ou sb_publishable_. Não use nenhuma chave secreta ou service_role.');
    if(state.session&&url!==state.cfg?.url)throw Error('Saia da conta antes de mudar de projeto.');
    state.cfg={url,key};localStorage.setItem(CFG,JSON.stringify(state.cfg));alert('Configuração pública salva neste navegador. Confira o acesso com sua conta de teste.');render('empresa');
   }else{
    const mode=btn?.value||'login';await login(String(data.get('email')||'').trim(),String(data.get('password')||''),mode==='signup');
   }
  }catch(error){alert('Nuvem: '+friendlyError(error));render('empresa')}
  finally{form.querySelectorAll('button').forEach(x=>x.disabled=false)}
 });
 document.addEventListener('click',async e=>{
  const btn=e.target.closest('[data-cloud-action]');if(!btn)return;
  btn.disabled=true;
  try{
   switch(btn.dataset.cloudAction){
    case 'logout':return logout();
    case 'load':await selectRemote();break;
    case 'upload':await sendLocal();break;
    case 'refresh':await refresh();break;
    case 'flush':await flush();break;
   }
   render('empresa');
  }catch(error){state.status='Não sincronizado: '+friendlyError(error);alert('Nuvem: '+friendlyError(error));render('empresa')}
  finally{btn.disabled=false}
 });
 window.addEventListener('online',()=>{if(state.active)refresh().catch(e=>{state.status='Não sincronizado: '+friendlyError(e);showStatus()})});
 // Um único responsável pode alternar entre PC e celular. Ao retornar à aba,
 // verificar a revisão do servidor antes de continuar com dados possivelmente antigos.
 let lastForegroundCheck=0;
 function checkForeground(){
  if(!SECURE||!state.active||state.paused||!navigator.onLine||document.hidden)return;
  const now=Date.now();
  if(now-lastForegroundCheck<5000)return;
  lastForegroundCheck=now;
  refresh().catch(e=>{state.status='Não sincronizado: '+friendlyError(e);showStatus()});
 }
 document.addEventListener('visibilitychange',checkForeground);
 window.addEventListener('focus',checkForeground);
 window.addEventListener('beforeunload',event=>{
  // Antes de fechar, avise sobre dados comerciais ainda não recebidos pelo servidor.
  if(state.active&&JSON.stringify(db)!==state.lastSynced){event.preventDefault();event.returnValue=''}
 });
 async function boot(){
  if(!state.session?.at){state.session=null;if(!SECURE)render();return}
  state.userId=state.session.id;
  if(SECURE){
   try{await accessToken();await secureStart()}
   catch(e){state.active=false;state.paused=true;state.status='Acesso bloqueado: '+friendlyError(e)}
   finally{window.dispatchEvent(new Event('ua-secure-change'))}
   return;
  }
  const meta=safeParse(sessionStorage.getItem(META)),cached=safeParse(sessionStorage.getItem(CACHE));
  if(meta?.active&&meta.id===state.userId&&valid(cached)){
   state.rev=meta.rev;state.lastSynced=meta.lastSynced||'';state.active=true;setDb(cached);state.status='Verificando sincronização…';render();
   try{await refresh()}catch(e){state.status='Não sincronizado: '+friendlyError(e);showStatus()}
  }else{try{await fetchRemote();state.status='Conectado — escolha como iniciar'}catch(e){state.status='Erro ao conectar: '+friendlyError(e)}render()}
 }
 if(SECURE){
  state.configure=(url,key)=>{
   if(!validURL(url))throw Error('Informe a URL HTTPS do projeto Supabase.');
   if(!isPublicKey(key))throw Error('A chave deve ser pública (anon ou publishable).');
   if(state.session&&state.cfg?.url!==url)throw Error('Saia da conta antes de alterar o projeto Supabase.');
   state.cfg={url,key};localStorage.setItem(CFG,JSON.stringify(state.cfg));
   window.dispatchEvent(new Event('ua-secure-change'));
  };
  state.signIn=(email,password)=>login(email,password,false);
  state.signUp=(email,password)=>login(email,password,true);
  state.signOut=logout;
  state.commit=flush;
  state.secure=true;
 }
 // Copias do servidor somente leitura: RLS restringe os registros ao usuario logado.
 // Nenhum segredo de servidor entra no navegador.
 state.listWeeklyBackups=async()=>{
  if(!state.session||!state.active||state.paused)throw Error('Entre e sincronize o Oficina antes de consultar as copias.');
  const rows=await request('/rest/v1/ua_backups_semanais?select=id,semana_utc,criado_em,revisao_origem&order=semana_utc.desc&limit=4');
  if(!Array.isArray(rows))throw Error('Resposta inesperada da lista de backups.');
  return rows;
 };
 state.weeklyBackupStatus=async()=>{
  if(!state.session||!state.active||state.paused)throw Error('Entre e sincronize antes de consultar o agendamento.');
  const status=await request('/rest/v1/rpc/ua_backup_semanal_status',{method:'POST',body:{}});
  if(!status||typeof status.agendamento_ativo!=='boolean')throw Error('Status de backup inesperado.');
  return status;
 };
 state.getWeeklyBackup=async backupId=>{
  if(!state.session||!state.active||state.paused)throw Error('Entre e sincronize o Oficina antes de recuperar uma copia.');
  const id=Number(backupId);
  if(!Number.isSafeInteger(id)||id<=0)throw Error('Identificador de backup invalido.');
  const rows=await request('/rest/v1/ua_backups_semanais?id=eq.'+id+'&select=id,dados,revisao_origem,criado_em&limit=1');
  const item=Array.isArray(rows)?rows[0]:null;
  if(!item||!valid(item.dados))throw Error('Copia nao localizada ou estrutura invalida.');
  return item;
 };

 // Consumo de produção: atualização atômica do documento protegido por revisão.
 // Nenhuma baixa de estoque é aplicada no navegador antes da confirmação do Supabase.
 state.commitProductionConsumption=async function(payload){
  if(!SECURE)throw Error('A baixa real exige o ambiente autenticado.');
  if(!state.session||!state.active||state.paused||state.busy)throw Error('Sincronização indisponível. Confira o status da nuvem antes de lançar materiais.');
  if(!navigator.onLine)throw Error('Conecte-se à internet para registrar o consumo.');
  if(JSON.stringify(db)!==state.lastSynced)throw Error('Há alterações anteriores aguardando sincronização. Aguarde o status Sincronizado.');
  if(!payload||typeof payload.orderId!=='string'||typeof payload.batchId!=='string'||payload.batchId.length<8||!Array.isArray(payload.items))
   throw Error('Dados de consumo incompletos.');
  if(!payload.items.length||payload.items.length>100)throw Error('Quantidade de itens inválida.');
  const round3=n=>Math.round(Number(n)*1000)/1000;
  const batches=new Map();
  for(const item of payload.items){
   const amount=Number(item.amount),pid=String(item.productId||'');
   if(!pid||!Number.isFinite(amount)||amount<=0||round3(amount)!==amount)
    throw Error('Material ou quantidade inválida (até 3 casas decimais).');
   batches.set(pid,round3((batches.get(pid)||0)+amount));
  }
  state.busy=true;
  clearTimeout(state.timer);
  const expected=state.rev;
  let serverConfirmed=false,serverRequested=false;
  try{
   const remote=await fetchRemote();
   if(!remote)throw Error('Nenhum documento foi encontrado na nuvem.');
   if(remote.data.stockMovements.some(m=>m.batchId===payload.batchId)){
    if(JSON.stringify(db)!==state.lastSynced)throw Error('Dados locais divergentes; atualize antes de continuar.');
    setDb(remote.data);state.rev=remote.revision;state.lastSynced=JSON.stringify(remote.data);
    state.paused=false;state.status='Consumo já registrado — nenhuma baixa repetida';
    saveLocalCloud();render(location.hash.slice(1)||'producao');showStatus();
    return {alreadyApplied:true,count:batches.size};
   }
   if(remote.revision!==expected){
    state.paused=true;
    throw Error('Outro aparelho atualizou o sistema. Atualize os dados e confira o estoque antes de registrar.');
   }
   if(JSON.stringify(db)!==state.lastSynced)throw Error('Dados locais alterados durante a conferência. Sincronize antes de registrar.');
   const snapshot=JSON.parse(JSON.stringify(remote.data));
   const order=snapshot.orders.find(o=>String(o.id)===payload.orderId);
   if(!order||order.status!=='producao'||order.stockState!=='baixado')
    throw Error('O pedido precisa estar em produção e com a baixa inicial concluída.');
   const moves=[];
   for(const [pid,amount] of batches){
    const product=snapshot.products.find(p=>String(p.id)===pid&&uaIsStockProduct(p));
    if(!product)throw Error('Material não localizado no cadastro.');
    const stock=Number(product.estoque);
    const reserved=round3(snapshot.orders.filter(o=>o.status==='confirmado'&&o.stockState==='reservado').reduce((sum,o)=>sum+(o.materials||[]).filter(m=>String(m.productId)===pid).reduce((s,m)=>s+Number(m.quantidade||0),0),0));
    const free=round3(stock-reserved);
    if(!Number.isFinite(stock)||stock<0||amount>free)
     throw Error('Saldo não reservado insuficiente: '+product.nome+' (disponível '+Math.max(0,free)+').');
    product.estoque=round3(stock-amount);
    const unique=()=>('consumo-'+(typeof crypto!=='undefined'&&typeof crypto.randomUUID==='function'?crypto.randomUUID():Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)));
    moves.push({id:unique(),batchId:payload.batchId,productId:pid,nome:product.nome,delta:-amount,unitCost:Number(product.custo||0),date:new Date().toISOString().slice(0,10),orderId:order.id,note:'Consumo adicional — Pedido '+(order.number||'')+(payload.note?' — '+String(payload.note).slice(0,300):'')});
   }
   snapshot.stockMovements.push(...moves);
   serverRequested=true;
   const rev=await request('/rest/v1/rpc/ua_atualizar_documento',{method:'POST',body:{p_documento:snapshot,p_revisao_esperada:expected}});
   if(!Number.isSafeInteger(Number(rev))||Number(rev)<=expected)
    throw Error('O servidor não confirmou a revisão do consumo.');
   serverConfirmed=true;
   setDb(snapshot);state.rev=Number(rev);state.lastSynced=JSON.stringify(snapshot);state.remote={data:snapshot,revision:Number(rev)};
   state.paused=false;state.status='Sincronizado — consumo registrado';
   saveLocalCloud();render(location.hash.slice(1)||'producao');showStatus();
   return {alreadyApplied:false,count:moves.length,batchId:payload.batchId};
  }catch(error){
   if(!serverConfirmed){
    if(serverRequested)state.paused=true;
    state.status=(serverRequested?'Envio sem confirmação — confira o servidor antes de tentar novamente: ':'Consumo recusado: ')+friendlyError(error);
    showStatus();
   }
   throw error;
  }finally{state.busy=false;showStatus()}
 };

 // Grava uma entrada de NF e sua conta a pagar numa única revisão confirmada no Supabase.
 // Não altera o estoque: somente Confirmar recebimento o fará, pelo fluxo existente.
 state.commitInvoicePurchase=async function(payload){
  if(!SECURE||!state.active||!state.session||state.paused||state.busy)
   throw Error('O Supabase não está pronto para gravar. Use Verificar sincronização na NF.');
  if(!navigator.onLine)throw Error('Conecte-se à internet para confirmar a entrada da NF.');
  if(JSON.stringify(db)!==state.lastSynced)
   throw Error('Existem mudanças locais aguardando sincronização. Use Verificar sincronização na NF.');
  if(!payload||typeof payload!=='object'||!payload.invoiceId||!payload.supplierId||
     !Array.isArray(payload.items)||!payload.items.length||payload.items.length>200)
   throw Error('Dados da entrada da nota fiscal incompletos.');
  const rows=payload.items.map(item=>({
   productId:String(item.productId||''),
   quantidade:Number(item.quantidade),
   custo:Number(item.custo),
   ...(item.nfDescricao?{nfDescricao:String(item.nfDescricao).slice(0,180),nfUnidade:String(item.nfUnidade||'').slice(0,20)}:{})
  }));
  if(rows.some(item=>!item.productId||!Number.isFinite(item.quantidade)||item.quantidade<=0||
       !Number.isFinite(item.custo)||item.custo<0))
   throw Error('Confira o material, quantidade e custo de cada linha da NF.');
  if(new Set(rows.map(item=>item.productId)).size!==rows.length)
   throw Error('Uma matéria-prima está selecionada em mais de uma linha. Agrupe ou cadastre materiais distintos.');
  state.busy=true;
  clearTimeout(state.timer);
  let sent=false,confirmed=false;
  try{
   const remote=await fetchRemote();
   if(!remote||!remote.data)throw Error('Documento da empresa não encontrado no servidor.');
   if(remote.revision!==state.rev){
    state.paused=true;
    throw Error('O estoque ou financeiro foi atualizado em outro aparelho. Verifique a sincronização antes de salvar.');
   }
   const snapshot=JSON.parse(JSON.stringify(remote.data));
   snapshot.purchases=Array.isArray(snapshot.purchases)?snapshot.purchases:[];
   const invoice=(snapshot.invoices||[]).find(i=>String(i.id)===String(payload.invoiceId)&&i.tipo==='entrada');
   if(!invoice)throw Error('NF de entrada não localizada no Supabase. Confira o cadastro da nota.');
   if(invoice.purchaseId)throw Error('Esta nota fiscal já está vinculada a uma entrada. Não registre novamente.');
   const supplier=(snapshot.suppliers||[]).find(x=>String(x.id)===String(payload.supplierId));
   if(!supplier)throw Error('Fornecedor não encontrado no Supabase. Confira o cadastro e a sincronização.');
   if(rows.some(row=>!snapshot.products.some(p=>String(p.id)===row.productId&&uaIsPurchaseProduct(p))))
    throw Error('Uma das matérias-primas ainda não foi sincronizada no Supabase.');
   const date=String(payload.date||''),dueDate=String(payload.dueDate||'');
   if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^\d{4}-\d{2}-\d{2}$/.test(dueDate))
    throw Error('Datas de entrada ou vencimento inválidas.');
   const round2=n=>Math.round((n+Number.EPSILON)*100)/100;
   const frete=purchaseExtraAmount(payload.frete),outrasDespesas=purchaseExtraAmount(payload.outrasDespesas);
   const total=purchaseTotal({items:rows,frete,outrasDespesas});
   if(!Number.isFinite(total)||total<=0)throw Error('Valor total da NF inválido.');
   const number=Number(snapshot.seq?.purchase||1);
   if(!Number.isSafeInteger(number)||number<1)throw Error('Sequência de entradas inválida. Confira os cadastros.');
   const uid=()=>typeof crypto!=='undefined'&&typeof crypto.randomUUID==='function'?
    crypto.randomUUID():('nf-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2));
   const purchaseId=uid(),accountId=uid();
   const record={
    id:purchaseId,number,supplierId:supplier.id,supplierNome:supplier.nome,
    date,dueDate,referencia:String(payload.referencia||'').slice(0,120),items:rows,frete,outrasDespesas,
    status:'aberta',receivedAt:'',accountId,invoiceId:invoice.id
   };
   const payable={
    id:accountId,kind:'pagar',purchaseId,orderId:'',
    descricao:'Entrada de Materiais #'+number+' · '+supplier.nome,
    dueDate,valor:total,payments:[]
   };
   snapshot.purchases.push(record);
   snapshot.transactions.push(payable);
   snapshot.seq={...snapshot.seq,purchase:number+1};
   invoice.purchaseId=purchaseId;
   sent=true;
   const revision=await request('/rest/v1/rpc/ua_atualizar_documento',{
    method:'POST',body:{p_documento:snapshot,p_revisao_esperada:state.rev}
   });
   if(!Number.isSafeInteger(Number(revision))||Number(revision)<=state.rev)
    throw Error('A resposta do servidor não confirmou a revisão.');
   confirmed=true;
   setDb(snapshot);
   state.rev=Number(revision);state.remote={data:snapshot,revision:state.rev};
   state.lastSynced=JSON.stringify(snapshot);state.paused=false;
   state.status='Sincronizado — entrada de NF confirmada no servidor';
   saveLocalCloud();render(location.hash.slice(1)||'compras');showStatus();
   return {purchaseId,number,total,invoiceId:invoice.id,revision:state.rev};
  }catch(error){
   if(!confirmed){
    if(sent)state.paused=true;
    state.status=(sent?'Resultado da NF sem confirmação — verifique antes de repetir: ':'Entrada da NF bloqueada: ')+friendlyError(error);
    showStatus();
   }
   throw error;
  }finally{state.busy=false;showStatus()}
 };

 // Confirma uma Entrada de Materiais no Supabase antes de atualizar o estoque local.
 // A revisão e o status 'recebida' evitam a repetição de movimentações por compra.
 state.commitPurchaseReceipt=async function(purchaseId){
  if(!SECURE||!state.session||!state.active||state.paused||state.busy)
   throw Error('Sincronização indisponível. Verifique a nuvem antes de confirmar o recebimento.');
  if(!navigator.onLine)throw Error('É necessário estar online para confirmar o recebimento.');
  if(JSON.stringify(db)!==state.lastSynced)
   throw Error('Há alterações ainda não sincronizadas. Verifique a nuvem antes de confirmar.');
  const pid=String(purchaseId||'');
  if(!pid)throw Error('Entrada de materiais não identificada.');
  state.busy=true;
  clearTimeout(state.timer);
  let sent=false,confirmed=false;
  try{
   const remote=await fetchRemote();
   if(!remote?.data)throw Error('Dados da empresa não localizados no servidor.');
   if(remote.revision!==state.rev){
    state.paused=true;
    throw Error('Outro aparelho alterou os registros. Atualize antes de receber os materiais.');
   }
   const snapshot=JSON.parse(JSON.stringify(remote.data));
   const purchase=(snapshot.purchases||[]).find(p=>String(p.id)===pid);
   if(!purchase)throw Error('Entrada de materiais não encontrada no Supabase.');
   if(purchase.status==='recebida'){
    setDb(snapshot);state.rev=remote.revision;state.lastSynced=JSON.stringify(snapshot);
    state.remote=remote;state.paused=false;state.status='Recebimento já registrado — nenhuma entrada duplicada';
    saveLocalCloud();render('compras');showStatus();
    return {alreadyReceived:true,number:purchase.number,count:0};
   }
   if(purchase.status!=='aberta')throw Error('A entrada não está aberta para recebimento.');
   const entries=purchase.items||[];
   if(!entries.length||entries.length>200)throw Error('A entrada precisa conter itens válidos.');
   const products=new Set();
   const round3=n=>Math.round(Number(n)*1000)/1000;
   const round2=n=>Math.round((Number(n)+Number.EPSILON)*100)/100;
   const lines=[];
   for(const item of entries){
    const product=snapshot.products.find(p=>String(p.id)===String(item.productId)&&uaIsPurchaseProduct(p));
    const quantity=Number(item.quantidade),cost=Number(item.custo);
    if(!product||!Number.isFinite(quantity)||quantity<=0||
       !Number.isFinite(cost)||cost<0||Math.abs(quantity-round3(quantity))>0.0000001)
     throw Error('Material, quantidade ou custo inválido na entrada. Edite a entrada antes de confirmar.');
    if(products.has(product.id))throw Error('Matéria-prima repetida na entrada. Corrija antes de receber.');
    products.add(product.id);
    if(product.tipo==='tributos'){product.custo=round2(cost);continue;}
    const previous=Number(product.estoque),previousCost=Number(product.custo||0);
    if(!Number.isFinite(previous)||previous<0||!Number.isFinite(previousCost)||previousCost<0)
     throw Error('Estoque ou custo inválido de '+String(product.nome||'um material')+'.');
    const next=round3(previous+quantity);
    if(!Number.isFinite(next)||next<=0)throw Error('Saldo de estoque inválido.');
    product.custo=round2((previous*previousCost+quantity*cost)/next);
    product.estoque=next;
    lines.push({product,quantity});
   }
   const today=new Date().toISOString().slice(0,10);
   const newId=()=>typeof crypto!=='undefined'&&typeof crypto.randomUUID==='function'
    ?crypto.randomUUID():'recebimento-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
   const movements=lines.map(({product,quantity})=>({
    id:newId(),productId:product.id,nome:product.nome,delta:round3(quantity),
    date:today,purchaseId:purchase.id,note:'Entrada de materiais #'+purchase.number
   }));
   snapshot.stockMovements.push(...movements);
   purchase.status='recebida';purchase.receivedAt=today;
   sent=true;
   const revision=await request('/rest/v1/rpc/ua_atualizar_documento',{
    method:'POST',body:{p_documento:snapshot,p_revisao_esperada:state.rev}
   });
   if(!Number.isSafeInteger(Number(revision))||Number(revision)<=state.rev)
    throw Error('O servidor não confirmou a atualização do estoque.');
   confirmed=true;
   setDb(snapshot);state.rev=Number(revision);
   state.remote={data:snapshot,revision:state.rev};
   state.lastSynced=JSON.stringify(snapshot);state.paused=false;
   state.status='Sincronizado — entrada recebida; estoque dos itens físicos atualizado';
   saveLocalCloud();render('compras');showStatus();
   return {alreadyReceived:false,number:purchase.number,count:movements.length};
  }catch(error){
   if(!confirmed){
    if(sent)state.paused=true;
    state.status=(sent?'Resultado do recebimento não confirmado; confira o servidor antes de repetir: ':'Recebimento bloqueado: ')+friendlyError(error);
    showStatus();
   }
   throw error;
  }finally{state.busy=false;showStatus()}
 };


 // Orçamento e gastos gerenciais por pedido: confirmação única no Supabase com CAS.
 // Não cria despesas financeiras nem altera produtos, pedidos ou estoque.
 state.commitOrderCostAnalytics=async function(payload){
  if(!SECURE||!state.active||!state.session||state.paused||state.busy)
   throw Error('Faça login e confirme Sincronizado antes de registrar os custos.');
  if(!navigator.onLine)throw Error('Conexão necessária para registrar custos por pedido.');
  if(JSON.stringify(db)!==state.lastSynced)
   throw Error('Existem mudanças aguardando sincronização. Confira a nuvem antes de continuar.');
  const action=String(payload?.action||'');
  if(!['budget','expense','deleteExpense'].includes(action))throw Error('Ação gerencial inválida.');
  const raw=payload.item||{},orderId=String(raw.orderId||'');
  if(!orderId||!raw.id)throw Error('Pedido ou lançamento não identificado.');
  const categorySet=new Set(['maoObra','transporte','instalacao','outros']);
  const money2=n=>Math.round((Number(n)+Number.EPSILON)*100)/100;
  const validAmount=n=>Number.isFinite(Number(n))&&Number(n)>=0&&Number(n)<=999999999;
  if(action==='budget'){
   for(const key of ['materiais','maoObra','transporte','instalacao','outros']){
    if(!validAmount(raw[key]))throw Error('Custo previsto inválido: '+key);
   }
  }else if(action==='expense'){
   if(!categorySet.has(raw.category)||!String(raw.description||'').trim()||
    !/^\d{4}-\d{2}-\d{2}$/.test(String(raw.date||''))||!validAmount(raw.amount)||Number(raw.amount)<=0)
    throw Error('Informe um gasto válido de mão de obra, transporte, instalação ou outros.');
  }
  state.busy=true;clearTimeout(state.timer);
  let sent=false,confirmed=false;
  try{
   const remote=await fetchRemote();
   if(!remote?.data)throw Error('Dados não localizados no Supabase.');
   if(remote.revision!==state.rev){
    state.paused=true;
    throw Error('Outro aparelho alterou os registros. Recarregue a revisão antes de atualizar os custos.');
   }
   if(JSON.stringify(db)!==state.lastSynced)
    throw Error('Alterações pendentes no aparelho. Sincronize antes de continuar.');
   const next=JSON.parse(JSON.stringify(remote.data));
   if(!next.orders.some(o=>String(o.id)===orderId))
    throw Error('Pedido não encontrado no Supabase.');
   next.orderCostBudgets=Array.isArray(next.orderCostBudgets)?next.orderCostBudgets:[];
   next.orderCostEntries=Array.isArray(next.orderCostEntries)?next.orderCostEntries:[];
   if(action==='budget'){
    next.orderCostBudgets=next.orderCostBudgets.filter(b=>String(b.orderId)!==orderId);
    const record={id:String(raw.id),orderId,date:String(raw.date||''),updatedAt:String(raw.updatedAt||'')};
    for(const key of ['materiais','maoObra','transporte','instalacao','outros'])record[key]=money2(raw[key]);
    next.orderCostBudgets.push(record);
   }else if(action==='expense'){
    const item={id:String(raw.id),orderId,category:String(raw.category),
     description:String(raw.description).trim().slice(0,180),date:String(raw.date),amount:money2(raw.amount)};
    const current=next.orderCostEntries.find(e=>String(e.id)===item.id);
    if(current&&String(current.orderId)!==orderId)throw Error('O lançamento pertence a outro pedido.');
    next.orderCostEntries=next.orderCostEntries.filter(e=>String(e.id)!==item.id);
    next.orderCostEntries.push(item);
   }else{
    if(next.orderCostEntries.some(e=>String(e.id)===String(raw.id)&&String(e.orderId)!==orderId))
     throw Error('O lançamento pertence a outro pedido.');
    next.orderCostEntries=next.orderCostEntries.filter(e=>String(e.id)!==String(raw.id)||String(e.orderId)!==orderId);
   }
   sent=true;
   const revision=await request('/rest/v1/rpc/ua_atualizar_documento',{
    method:'POST',body:{p_documento:next,p_revisao_esperada:state.rev}
   });
   if(!Number.isSafeInteger(Number(revision))||Number(revision)<=state.rev)
    throw Error('Servidor não confirmou a alteração dos custos.');
   confirmed=true;
   setDb(next);state.rev=Number(revision);state.remote={data:next,revision:state.rev};
   state.lastSynced=JSON.stringify(next);state.paused=false;
   state.status='Sincronizado — custos do pedido atualizados';
   saveLocalCloud();render('relatorios');showStatus();
   return {ok:true,revision:state.rev};
  }catch(error){
   if(!confirmed){
    if(sent)state.paused=true;
    state.status=(sent?'Envio de custo sem confirmação; verifique o Supabase antes de repetir: ':'Custo não salvo: ')+friendlyError(error);
    showStatus();
   }
   throw error;
  }finally{state.busy=false;showStatus()}
 };


 // Consulta notas previamente sincronizadas pelo worker A1 protegido no GitHub Actions.
 // O navegador usa apenas JWT de usuário; nunca recebe PFX, senha ou service_role.
 state.listFiscalNfe=async function(){
  if(!SECURE||!state.session||!state.active)throw Error('Faça login no OFICINA para consultar suas notas.');
  const cnpj=String(db.company?.cnpj||'').replace(/\D/g,'');
  if(!/^\d{14}$/.test(cnpj))throw Error('Informe o CNPJ em Minha Empresa antes de consultar as notas.');
  const qs='/rest/v1/oficina_nfe_dfe?destinatario_cnpj=eq.'+cnpj+
   '&select=chave,nsu,tipo,situacao,numero,emitente_nome,emitente_cnpj,emitida_em,valor,consultada_em'+
   '&order=consultada_em.desc&limit=100';
  const docs=await request(qs);
  const states=await request('/rest/v1/oficina_nfe_sincronizacao?select=cnpj,ultimo_nsu,max_nsu,ultima_consulta_em,proxima_consulta_em,ultimo_status,mensagem&limit=1');
  const info=Array.isArray(states)?states[0]||null:null;
  if(info&&info.cnpj!==cnpj)
   throw Error('O CNPJ configurado na integração fiscal não coincide com Minha Empresa. Não importaremos documentos.');
  let science=[],scienceError='';
  try{science=await request('/rest/v1/oficina_nfe_ciencia?select=chave,status,solicitada_em,processada_em,cstat,protocolo,mensagem&limit=1000')}
  catch{scienceError='Fila de solicitação de XML indisponível. Verifique a integração fiscal.'}
  return {documents:Array.isArray(docs)?docs:[],state:info,cnpj,science:Array.isArray(science)?science:[],scienceError};
 };
 state.requestFiscalXml=async function(keys){
  if(!SECURE||!state.session||!state.active||!navigator.onLine)throw Error('Entre no OFICINA e conecte-se à internet.');
  if(!Array.isArray(keys)||!keys.length||keys.length>10||keys.some(k=>!/^\d{44}$/.test(k))||new Set(keys).size!==keys.length)throw Error('Selecione de 1 a 10 notas distintas.');
  // RLS também valida titular, situação, tipo, prazo e confirmação. Sem gravação de estoque.
  await request('/rest/v1/oficina_nfe_ciencia',{method:'POST',body:keys.map(chave=>({chave,confirmada:true})),extra:{Prefer:'return=minimal'}});
  return {count:keys.length};
 };
 state.fiscalSupplierProfile=async function(chave){
  if(!SECURE||!state.active||!state.session||!navigator.onLine)throw Error('Entre no OFICINA e conecte-se à internet.');
  if(!/^\d{44}$/.test(String(chave||'')))throw Error('Chave fiscal inválida.');
  const cnpj=String(db.company?.cnpj||'').replace(/\D/g,'');
  const rows=await request('/rest/v1/oficina_nfe_dfe?chave=eq.'+encodeURIComponent(chave)+'&destinatario_cnpj=eq.'+encodeURIComponent(cnpj)+'&select=chave,tipo,destinatario_cnpj,xml_original,emitente_cnpj&limit=1');
  const item=rows?.[0];
  if(!item||item.destinatario_cnpj!==cnpj||item.tipo!=='completa'||!item.xml_original)return null;
  const profile=supplierProfileFromNfeXml(item.xml_original,chave);
  if(item.emitente_cnpj&&profile.doc!==String(item.emitente_cnpj))throw Error('Emitente divergente no XML.');
  return profile;
 };
 state.fiscalInvoiceExtras=async function(chave){
  if(!SECURE||!state.active||!state.session||!navigator.onLine)throw Error('Entre no OFICINA e conecte-se à internet.');
  if(!/^\d{44}$/.test(String(chave||'')))throw Error('Chave fiscal inválida.');
  const cnpj=String(db.company?.cnpj||'').replace(/\D/g,'');
  if(!/^\d{14}$/.test(cnpj))throw Error('Confira o CNPJ de Minha Empresa.');
  const rows=await request('/rest/v1/oficina_nfe_dfe?chave=eq.'+encodeURIComponent(chave)+'&destinatario_cnpj=eq.'+encodeURIComponent(cnpj)+'&select=chave,tipo,destinatario_cnpj,xml_original&limit=1');
  const item=rows?.[0];
  if(!item||item.destinatario_cnpj!==cnpj||item.tipo!=='completa'||!item.xml_original)return null;
  return invoiceExtrasFromXml(item.xml_original,chave);
 };
 state.importFiscalNfe=async function(chave){
  if(!SECURE||!state.session||!state.active||state.paused||state.busy)
   throw Error('Supabase não está sincronizado. Verifique o status da nuvem.');
  if(!navigator.onLine)throw Error('É necessário estar online para importar uma NF-e.');
  if(JSON.stringify(db)!==state.lastSynced)throw Error('Existem alterações aguardando sincronização.');
  if(!/^\d{44}$/.test(String(chave||'')))throw Error('Chave da NF-e inválida.');
  const cnpj=String(db.company?.cnpj||'').replace(/\D/g,'');
  if(!/^\d{14}$/.test(cnpj))throw Error('Cadastre o CNPJ da empresa antes de importar.');
  if((db.invoices||[]).some(n=>String(n.chave)===chave))
   throw Error('Esta nota já consta no OFICINA. Use Preparar entrada no cadastro de Notas fiscais.');
  state.busy=true;
  clearTimeout(state.timer);
  let sent=false,confirmed=false;
  try{
   const items=await request('/rest/v1/oficina_nfe_dfe?chave=eq.'+encodeURIComponent(chave)+
    '&select=chave,tipo,situacao,numero,emitente_nome,emitente_cnpj,destinatario_cnpj,emitida_em,valor,itens,xml_original&limit=1');
   const item=Array.isArray(items)?items[0]:null;
   if(!item||item.destinatario_cnpj!==cnpj)throw Error('A NF-e não pertence ao CNPJ configurado.');
   if(item.situacao==='cancelada')throw Error('NF-e cancelada: a entrada está bloqueada.');
   if(item.tipo!=='completa'||!Array.isArray(item.itens)||!item.itens.length)
    throw Error('Apenas resumo disponível. O XML completo depende da SEFAZ e pode exigir manifestação do destinatário.');
   if(item.itens.length>200)throw Error('A NF-e possui muitos itens; revise o XML em procedimento separado.');
   const parsed=item.itens.map(line=>({
    codigo:String(line.codigo||'').slice(0,70),
    nome:String(line.nome||'').slice(0,180),
    unidade:String(line.unidade||'').slice(0,20),
    quantidade:Number(line.quantidade),custo:Number(line.custo)
   }));
   if(parsed.some(x=>!x.nome||!Number.isFinite(x.quantidade)||x.quantidade<=0||
     !Number.isFinite(x.custo)||x.custo<0))
    throw Error('A NF-e contém materiais ou quantidades que exigem conferência manual.');
   const remote=await fetchRemote();
   if(!remote?.data)throw Error('Documento de gestão não encontrado no Supabase.');
   if(remote.revision!==state.rev){
    state.paused=true;
    throw Error('Dados atualizados em outro aparelho. Reabra e sincronize antes de importar.');
   }
   const snapshot=JSON.parse(JSON.stringify(remote.data));
   snapshot.invoices=Array.isArray(snapshot.invoices)?snapshot.invoices:[];
   if(snapshot.invoices.some(n=>String(n.chave)===chave))
    throw Error('NF-e já importada em outro aparelho. Não foi criada outra entrada.');
   snapshot.seq={...snapshot.seq};
   const number=Number(snapshot.seq.invoice||1);
   if(!Number.isSafeInteger(number)||number<=0)throw Error('Sequência fiscal interna inválida.');
   const id=typeof crypto!=='undefined'&&crypto.randomUUID?crypto.randomUUID():'fiscal-'+Date.now().toString(36);
   const invoice={
    id,number,numero:String(item.numero||''),data:String(item.emitida_em||'').slice(0,10),
    tipo:'entrada',valor:Number(item.valor)||0,emitente:String(item.emitente_nome||''),
    emitenteCnpj:String(item.emitente_cnpj||''),emitenteDados:item.xml_original?supplierProfileFromNfeXml(item.xml_original,chave):undefined,custosAdicionais:item.xml_original?invoiceExtrasFromXml(item.xml_original,chave):undefined,destinatario:db.company?.nome||'',
    chave,origem:'SEFAZ',observacoes:'Importada de NF-e destinada à empresa, via Distribuição DF-e. Verifique situação, unidade, produtos, pagamento e recebimento.',
    items:parsed
   };
   if(!invoice.numero||! /^\d{4}-\d{2}-\d{2}$/.test(invoice.data)||!Number.isFinite(invoice.valor)||invoice.valor<=0)
    throw Error('Dados essenciais da NF-e incompletos. Confira o XML antes de importar.');
   snapshot.invoices.push(invoice);snapshot.seq.invoice=number+1;
   sent=true;
   const revision=await request('/rest/v1/rpc/ua_atualizar_documento',{
    method:'POST',body:{p_documento:snapshot,p_revisao_esperada:state.rev}
   });
   if(!Number.isSafeInteger(Number(revision))||Number(revision)<=state.rev)
    throw Error('Servidor não confirmou a importação fiscal.');
   confirmed=true;
   setDb(snapshot);state.rev=Number(revision);state.remote={data:snapshot,revision:state.rev};
   state.lastSynced=JSON.stringify(snapshot);state.paused=false;
   state.status='Sincronizado — nota fiscal importada para conferência';
   saveLocalCloud();render('notas');showStatus();
   return {invoiceId:id,number:invoice.numero};
  }catch(error){
   if(!confirmed){
    if(sent)state.paused=true;
    state.status=(sent?'Importação sem confirmação: verifique o Supabase antes de repetir: ':'Importação fiscal não realizada: ')+friendlyError(error);
    showStatus();
   }
   throw error;
  }finally{state.busy=false;showStatus()}
 };

 window.oficinaCloud=state;
 boot();
})();