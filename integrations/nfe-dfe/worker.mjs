// OFICINA — Coleta de DF-e em serviço protegido (Node.js), sem certificado no navegador.
// Execução exclusiva no GitHub Actions com secrets. Nada é gravado no estoque ou financeiro.
import https from 'node:https';
import { gunzipSync } from 'node:zlib';
import { XMLParser } from 'fast-xml-parser';

const PROD='https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx';
const HOM='https://hom1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx';
const SOAP_NS='http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe';
const FISCAL_NS='http://www.portalfiscal.inf.br/nfe';
const parser=new XMLParser({ignoreAttributes:false,attributeNamePrefix:'@_',removeNSPrefix:true,
  trimValues:true,parseTagValue:false,processEntities:false});
const clean=s=>String(s??'').trim();
const digits=s=>clean(s).replace(/\D/g,'');
const text=value=>typeof value==='object'?(value?.['#text']??''):value??'';
const val=(obj,key)=>clean(text(obj?.[key]));
const list=value=>value==null?[]:Array.isArray(value)?value:[value];
const checkXml=xml=>{
 if(typeof xml!=='string'||xml.length>2_000_000||/<!\s*(?:DOCTYPE|ENTITY)/i.test(xml))
  throw Error('XML inválido ou acima do limite permitido.');
 return parser.parse(xml);
};
const findTree=(obj,key,depth=0)=>{
 if(depth>9||!obj||typeof obj!=='object')return null;
 if(Object.hasOwn(obj,key))return obj[key];
 for(const value of Object.values(obj)){
  const result=findTree(value,key,depth+1);
  if(result!=null)return result;
 }
 return null;
};
const nsu15=n=>/^\d{1,15}$/.test(clean(n))?clean(n).padStart(15,'0'):null;
function validCnpj(cnpj){
 if(!/^\d{14}$/.test(cnpj)||/^(\d)\1{13}$/.test(cnpj))return false;
 let num=cnpj.slice(0,12);
 for(const weights of [[5,4,3,2,9,8,7,6,5,4,3,2],[6,5,4,3,2,9,8,7,6,5,4,3,2]]){
  const sum=[...num].reduce((s,x,i)=>s+Number(x)*weights[i],0);
  const digit=sum%11<2?0:11-(sum%11);num+=digit;
 }
 return num===cnpj;
}
function getEnv(){
 if(process.env.NFE_SYNC_ENABLED!=='true')return null;
 const cnpj=digits(process.env.OFICINA_CNPJ);
 const userId=clean(process.env.OFICINA_SUPABASE_USER_ID);
 const supabaseUrl=clean(process.env.OFICINA_SUPABASE_URL).replace(/\/$/,'');
 const secretKey=clean(process.env.OFICINA_SUPABASE_SECRET_KEY);
 const pfxBase64=clean(process.env.OFICINA_A1_PFX_BASE64);
 const passphrase=process.env.OFICINA_A1_PASSWORD??'';
 if(!validCnpj(cnpj))throw Error('CNPJ de consulta não configurado ou inválido.');
 if(!/^[0-9a-fA-F-]{36}$/.test(userId))throw Error('Configure o ID do usuário autenticado do Supabase.');
 if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(supabaseUrl))
  throw Error('Configure a URL válida do projeto Supabase.');
 if(!/^sb_secret_[A-Za-z0-9_-]+$/.test(secretKey)||!pfxBase64||pfxBase64.length<200||pfxBase64.length>100000)
  throw Error('Configure a credencial do Supabase e o certificado A1 em Secrets.');
 const pfx=Buffer.from(pfxBase64,'base64');
 if(pfx.length<100||pfx.length>75_000)throw Error('Certificado A1 não pôde ser decodificado.');
 const tpAmb=process.env.OFICINA_NFE_AMBIENTE==='2'?'2':'1';
 const cUF=clean(process.env.OFICINA_UF_CODIGO||'35');
 if(!/^\d{2}$/.test(cUF))throw Error('Código da UF inválido.');
 return {cnpj,userId,supabaseUrl,secretKey,pfx,passphrase,tpAmb,cUF,endpoint:tpAmb==='2'?HOM:PROD};
}
async function rest(config,path,{method='GET',body,extra={}}={}){
 const res=await fetch(config.supabaseUrl+'/rest/v1/'+path,{
  method,headers:{apikey:config.secretKey,
   'Content-Type':'application/json',...extra},body:body===undefined?undefined:JSON.stringify(body)});
 const response=await res.text();
 if(!res.ok)throw Error('Falha no banco fiscal (HTTP '+res.status+'). Confira a migração e as permissões.');
 if(!response)return null;
 try{return JSON.parse(response)}catch{throw Error('Retorno inesperado do banco fiscal.')}
}
const qp=value=>encodeURIComponent(value);
async function getState(cfg){
 const rows=await rest(cfg,'oficina_nfe_sincronizacao?user_id=eq.'+qp(cfg.userId)+'&select=*&limit=1');
 return rows?.[0]||null;
}
async function putState(cfg,update){
 const record={user_id:cfg.userId,cnpj:cfg.cnpj,...update,updated_at:new Date().toISOString()};
 await rest(cfg,'oficina_nfe_sincronizacao?on_conflict=user_id',{method:'POST',body:record,
  extra:{Prefer:'resolution=merge-duplicates,return=minimal'}});
}
async function getDocument(cfg,chave){
 const rows=await rest(cfg,'oficina_nfe_dfe?user_id=eq.'+qp(cfg.userId)+'&chave=eq.'+qp(chave)+'&select=*&limit=1');
 return rows?.[0]||null;
}
async function putDocument(cfg,document){
 const old=await getDocument(cfg,document.chave);
 const fullAlready=old?.tipo==='completa'&&document.tipo==='resumo';
 const record={
  ...old,...document,user_id:cfg.userId,consultada_em:new Date().toISOString(),
  // Nunca substituir XML completo por um resumo posterior.
  tipo:fullAlready?'completa':document.tipo,
  itens:fullAlready?old.itens:document.itens,
  xml_original:fullAlready?old.xml_original:document.xml_original,
  schema_fiscal:fullAlready?old.schema_fiscal:document.schema_fiscal,
  situacao:(old?.situacao==='cancelada'||document.situacao==='cancelada')?'cancelada':document.situacao
 };
 if(old){
  for(const field of ['numero','emitente_nome','emitente_cnpj','emitida_em','valor']){
   if(record[field]==null||record[field]==='')record[field]=old[field]??null;
  }
 }
 if(fullAlready){record.numero=old.numero;record.valor=old.valor;record.destinatario_cnpj=old.destinatario_cnpj;}
 await rest(cfg,'oficina_nfe_dfe?on_conflict=user_id,chave',{method:'POST',body:record,
  extra:{Prefer:'resolution=merge-duplicates,return=minimal'}});
}
function buildSoap(cfg,ultNSU){
 const request='<distDFeInt xmlns="'+FISCAL_NS+'" versao="1.01">'+
  '<tpAmb>'+cfg.tpAmb+'</tpAmb><cUFAutor>'+cfg.cUF+'</cUFAutor>'+
  '<CNPJ>'+cfg.cnpj+'</CNPJ><distNSU><ultNSU>'+ultNSU+'</ultNSU></distNSU></distDFeInt>';
 return '<?xml version="1.0" encoding="utf-8"?>'+
  '<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope">'+
  '<soap:Body><nfeDistDFeInteresse xmlns="'+SOAP_NS+'"><nfeDadosMsg>'+request+
  '</nfeDadosMsg></nfeDistDFeInteresse></soap:Body></soap:Envelope>';
}
function requestSefaz(cfg,ultNSU){
 const payload=buildSoap(cfg,ultNSU);
 return new Promise((resolve,reject)=>{
  const url=new URL(cfg.endpoint);
  const req=https.request(url,{method:'POST',pfx:cfg.pfx,passphrase:cfg.passphrase,
   rejectUnauthorized:true,timeout:35000,
   headers:{'Content-Type':'application/soap+xml; charset=utf-8; action="'+SOAP_NS+'/nfeDistDFeInteresse"',
    'Content-Length':Buffer.byteLength(payload),'User-Agent':'OFICINA-NFe/1.3'}},
   res=>{
    let size=0,parts=[];
    res.on('data',chunk=>{size+=chunk.length;if(size>12_000_000)res.destroy(Error('Resposta fiscal acima do limite.'));else parts.push(chunk)});
    res.on('end',()=>{
     if(res.statusCode!==200)return reject(Error('SEFAZ respondeu HTTP '+res.statusCode));
     try{resolve(Buffer.concat(parts).toString('utf8'))}catch(err){reject(err)}
    });
    res.on('error',reject);
   });
  req.on('timeout',()=>req.destroy(Error('Tempo excedido na consulta à SEFAZ.')));
  req.on('error',reject);req.end(payload);
 });
}
function parseReturn(xml){
 const tree=checkXml(xml),ret=findTree(tree,'retDistDFeInt');
 if(!ret)throw Error('Não foi encontrada resposta NFeDistribuicaoDFe válida.');
 return {status:val(ret,'cStat'),reason:val(ret,'xMotivo'),
  ultNSU:nsu15(val(ret,'ultNSU')),maxNSU:nsu15(val(ret,'maxNSU')),
  docs:list(ret.loteDistDFeInt?.docZip)};
}
function parseDoc(doc,xml,cfg){
 const tree=checkXml(xml),root=findTree(tree,'nfeProc')||findTree(tree,'procNFe')||
  findTree(tree,'NFe')||findTree(tree,'resNFe');
 const infNFe=root?.NFe?.infNFe||root?.infNFe;
 const summary=!infNFe?findTree(tree,'resNFe'):null;
 const event=findTree(tree,'resEvento')||findTree(tree,'evento')?.infEvento||
  findTree(tree,'procEventoNFe')?.evento?.infEvento;
 let chave='',emitente='',emitCnpj='',destCnpj=cfg.cnpj,number='',emission=null,value=null,items=null,full=false,situation='desconhecida';
 if(infNFe){
  chave=digits(val(infNFe,'@_Id').replace(/^NFe/,''));
  emitente=val(infNFe.emit,'xNome').slice(0,180);
  emitCnpj=digits(val(infNFe.emit,'CNPJ'));
  destCnpj=digits(val(infNFe.dest,'CNPJ'));
  number=val(infNFe.ide,'nNF');
  emission=val(infNFe.ide,'dhEmi')||val(infNFe.ide,'dEmi')||null;
  value=Number(val(infNFe.total?.ICMSTot,'vNF'));
  items=list(infNFe.det).map(line=>{
   const p=line.prod||{};
   return {codigo:val(p,'cProd').slice(0,70),nome:val(p,'xProd').slice(0,180),
    unidade:val(p,'uCom').slice(0,20),quantidade:Number(val(p,'qCom')),
    custo:Number(val(p,'vUnCom'))};
  }).filter(x=>x.nome&&Number.isFinite(x.quantidade)&&x.quantidade>0&&Number.isFinite(x.custo)&&x.custo>=0);
  full=true;situation='autorizada';
 }else if(summary){
  chave=digits(val(summary,'chNFe'));emitente=val(summary,'xNome').slice(0,180);
  emitCnpj=digits(val(summary,'CNPJ'));emission=val(summary,'dhEmi')||null;
  value=Number(val(summary,'vNF'));number=chave.slice(25,34).replace(/^0+/,'');
  situation=val(summary,'cSitNFe')==='3'?'cancelada':val(summary,'cSitNFe')==='1'?'autorizada':'desconhecida';
 }else if(event){
  // Cancelamento distribuído, inclusive antes do resumo. Não realiza entrada automática.
  const type=val(event,'tpEvento');
  if(type!=='110111')return null;
  chave=digits(val(event,'chNFe'));situation='cancelada';
  number=chave.slice(25,34).replace(/^0+/,'');
 }else return null;
 if(!/^\d{44}$/.test(chave))return null;
 if(full&&destCnpj!==cfg.cnpj)throw Error('Documento destinado a outro CNPJ, rejeitado.');
 if(!full)destCnpj=cfg.cnpj; // associação à consulta autenticada (o resumo não inclui destinatário)
 if(full&&items.length>200)items=null; // arquivo preservado para conferência externa; não preparar entrada automaticamente
 return {chave,nsu:doc.nsu,tipo:full?'completa':'resumo',situacao:situation,
  numero:number,emitente_nome:emitente,emitente_cnpj:emitCnpj||null,destinatario_cnpj:destCnpj,
  emitida_em:emission&&Number.isFinite(Date.parse(emission))?new Date(emission).toISOString():null,
  valor:Number.isFinite(value)&&value>=0?Math.round(value*100)/100:null,
  itens:items,xml_original:full?xml:null,schema_fiscal:doc.schema.slice(0,60)};
}
async function parseAndStore(cfg,doc){
 const compressed=Buffer.from(clean(text(doc)),'base64');
 const nsu=nsu15(doc?.['@_NSU']),schema=clean(doc?.['@_schema']);
 if(!nsu||!schema||compressed.length<10||compressed.length>1_000_000)
  throw Error('Documento compactado inválido recebido da SEFAZ.');
 const xml=gunzipSync(compressed,{maxOutputLength:2_000_000}).toString('utf8');
 const item=parseDoc({nsu,schema},xml,cfg);
 if(item)await putDocument(cfg,item);
 return !!item;
}
function hours(n){return new Date(Date.now()+n*3600000).toISOString()}
export async function run(){
 const cfg=getEnv();
 if(!cfg){console.info('Consulta NF-e não ativada: falta habilitar NFE_SYNC_ENABLED.');return}
 let state=await getState(cfg);
 if(!state)throw Error('Vínculo fiscal autorizado não encontrado para este usuário. Execute a pré-verificação antes de consultar.');
 if(state.cnpj!==cfg.cnpj)throw Error('CNPJ difere do cadastro fiscal autorizado; revisão manual necessária.');
 if(state?.proxima_consulta_em&&Date.parse(state.proxima_consulta_em)>Date.now()){
  console.info('Consulta adiada para respeitar o intervalo mínimo da SEFAZ.');return;
 }
 let last=nsu15(state?.ultimo_nsu||'0');
 if(!last)throw Error('NSU salvo no banco é inválido.');
 let total=0;
 for(let batch=0;batch<3;batch++){
  const raw=await requestSefaz(cfg,last),result=parseReturn(raw);
  if(result.status==='656'){
   await putState(cfg,{ultimo_nsu:last,max_nsu:state?.max_nsu||last,ultima_consulta_em:new Date().toISOString(),
    proxima_consulta_em:hours(2),ultimo_status:'656',mensagem:'Consumo indevido: consultas pausadas por 2 horas.'});
   console.warn('SEFAZ 656 — consulta bloqueada pelo período de segurança.');return;
  }
  if(result.status==='137'){
   await putState(cfg,{ultimo_nsu:last,max_nsu:result.maxNSU||last,ultima_consulta_em:new Date().toISOString(),
    proxima_consulta_em:hours(1.2),ultimo_status:'137',mensagem:'Sem documentos novos; próxima consulta em pelo menos uma hora.'});
   console.info('SEFAZ 137 — sem documentos novos.');return;
  }
  if(result.status!=='138'||!result.ultNSU||!result.maxNSU)
   throw Error('Consulta fiscal não concluída: status '+(result.status||'desconhecido')+'. Verifique credenciais ou autorização.');
  for(const doc of result.docs)if(await parseAndStore(cfg,doc))total++;
  if(BigInt(result.ultNSU)<BigInt(last))throw Error('Retorno com NSU anterior ao último salvo. Cancelada atualização.');
  last=result.ultNSU;
  const finished=BigInt(last)>=BigInt(result.maxNSU);
  await putState(cfg,{ultimo_nsu:last,max_nsu:result.maxNSU,ultima_consulta_em:new Date().toISOString(),
   proxima_consulta_em:finished?hours(1.2):new Date(Date.now()+5*60000).toISOString(),
   ultimo_status:'138',mensagem:finished?'Consulta concluída, aguardando novas notas.':'Há mais documentos para a próxima consulta.'});
  if(finished)break;
  await new Promise(resolve=>setTimeout(resolve,2000));
 }
 console.info('Consulta finalizada: '+total+' documento(s) fiscal(is) processado(s).');
}
if(process.argv[1]&&import.meta.url===new URL('file://'+process.argv[1]).href){
 run().catch(error=>{console.error('Falha na sincronização fiscal: '+String(error?.message||'erro interno').slice(0,180));process.exitCode=1});
}
export const testables={validCnpj,nsu15,buildSoap,parseReturn,parseDoc};

export {getEnv,rest,getState,getDocument,checkXml,findTree,val};
