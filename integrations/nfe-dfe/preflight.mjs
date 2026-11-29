// OFICINA NF-e: pré-verificação segura, sem tráfego SEFAZ e sem mudança de dados.
import {createSecureContext} from 'node:tls';
import {testables} from './worker.mjs';
const required=['OFICINA_CNPJ','OFICINA_SUPABASE_URL','OFICINA_SUPABASE_USER_ID',
  'OFICINA_SUPABASE_SECRET_KEY','OFICINA_A1_PFX_BASE64','OFICINA_A1_PASSWORD'];
function checkConfig(env){
 for(const name of required){
  if(!env[name]||!String(env[name]).trim())throw Error('Secret ausente: '+name);
 }
 const cnpj=String(env.OFICINA_CNPJ).replace(/\D/g,'');
 if(!testables.validCnpj(cnpj))throw Error('O CNPJ configurado é inválido. Verifique o destinatário.');
 const url=String(env.OFICINA_SUPABASE_URL).replace(/\/$/,'');
 if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url))throw Error('URL do Supabase inválida.');
 const userId=String(env.OFICINA_SUPABASE_USER_ID);
 if(!/^[0-9a-f-]{36}$/i.test(userId))throw Error('ID do usuário Supabase inválido.');
 const key=String(env.OFICINA_SUPABASE_SECRET_KEY);
 if(!/^sb_secret_[A-Za-z0-9_-]+$/.test(key))throw Error('Crie uma chave secreta do tipo sb_secret_... no Supabase.');
 const cert=String(env.OFICINA_A1_PFX_BASE64).trim();
 if(!/^[A-Za-z0-9+/]+={0,2}$/.test(cert)||cert.length<100)throw Error('Arquivo A1 convertido para Base64 é inválido.');
 const pfx=Buffer.from(cert,'base64');
 if(pfx.length<100||pfx.length>75_000)throw Error('Arquivo A1 fora do intervalo permitido.');
 try{createSecureContext({pfx,passphrase:String(env.OFICINA_A1_PASSWORD)});}
 catch{throw Error('O arquivo A1 ou sua senha não pôde ser aberto pelo servidor. Confira formato PFX/P12 e validade.')}
 const uf=String(env.OFICINA_UF_CODIGO||'');
 if(!/^\d{2}$/.test(uf))throw Error('Defina OFICINA_UF_CODIGO (exemplo: 35 para SP).');
 if(!['1','2'].includes(String(env.OFICINA_NFE_AMBIENTE||'')))
  throw Error('Defina OFICINA_NFE_AMBIENTE como 1 (produção) ou 2 (homologação).');
 return {cnpj,url,userId,key};
}
async function query(config,path){
 const response=await fetch(config.url+'/rest/v1/'+path,{
  headers:{apikey:config.key,'Accept':'application/json'},signal:AbortSignal.timeout(15000)
 });
 if(!response.ok)throw Error('O Supabase respondeu HTTP '+response.status+'; confira SQL, API e permissões.');
 const data=await response.json();
 if(!Array.isArray(data))throw Error('Resposta inesperada da API do Supabase.');
 return data;
}
export async function check(env=process.env){
 const cfg=checkConfig(env);
 console.info('OK: segredos de configuração e certificado A1 decodificados.');
 await query(cfg,'oficina_nfe_dfe?select=chave&limit=1');
 await query(cfg,'oficina_nfe_sincronizacao?select=user_id&limit=1');
 console.info('OK: tabelas fiscais acessíveis no Supabase, sem inserir documentos.');
 // A conta de serviço fiscal não tem acesso ao documento privado de gestão.
 // O administrador vincula previamente o usuário e o CNPJ na tabela fiscal.
 const data=await query(cfg,'oficina_nfe_sincronizacao?user_id=eq.'+
  encodeURIComponent(cfg.userId)+'&select=cnpj&limit=1');
 if(data.length!==1)throw Error('Vínculo fiscal não encontrado para esse User ID. Confira o UID e o cadastro fiscal autorizado.');
 const registered=String(data[0].cnpj||'').replace(/\D/g,'');
 if(registered!==cfg.cnpj)
  throw Error('O CNPJ do cadastro fiscal autorizado não coincide com o secret OFICINA_CNPJ. Corrija antes de ativar.');
 console.info('OK: usuário do OFICINA encontrado e CNPJ corresponde ao destinatário configurado.');
 console.info('PRÉ-VERIFICAÇÃO APROVADA. Nenhuma consulta foi enviada à SEFAZ.');
}
if(process.argv[1]&&import.meta.url===new URL('file://'+process.argv[1]).href){
 check().catch(err=>{
  console.error('Pré-verificação NÃO aprovada: '+String(err?.message||'erro inesperado').slice(0,230));
  process.exitCode=1;
 });
}
