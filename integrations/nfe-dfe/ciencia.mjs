// Ciência da Emissão 210210, exclusivamente após confirmação individual ou seleção de lote.
// Sem manifestação conclusiva; nenhuma gravação em compras, estoque ou financeiro.
import https from 'node:https';
import {execFileSync} from 'node:child_process';
import {createHash,sign,verify,createPrivateKey,X509Certificate} from 'node:crypto';
import {getEnv,rest,getState,getDocument,checkXml,findTree,val} from './worker.mjs';
const NFE='http://www.portalfiscal.inf.br/nfe', DS='http://www.w3.org/2000/09/xmldsig#';
const C14N='http://www.w3.org/TR/2001/REC-xml-c14n-20010315';
const WS=NFE+'/wsdl/NFeRecepcaoEvento4';
const ENDPOINT='https://www.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx';
const q=encodeURIComponent;
function loadSigner(cfg){
 const env={PATH:process.env.PATH,OFICINA_PFX_PASS:cfg.passphrase};
 const extract=flags=>{
  try{return execFileSync('openssl',['pkcs12','-in','/dev/stdin','-passin','env:OFICINA_PFX_PASS',...flags],{input:cfg.pfx,env,encoding:'utf8',stdio:['pipe','pipe','pipe'],timeout:15000,maxBuffer:2000000});}
  catch{throw Error('Não foi possível extrair a chave de assinatura do A1. Nenhum evento enviado.');}
 };
 const keys=extract(['-nocerts','-nodes']).match(/-----BEGIN (?:RSA )?PRIVATE KEY-----[\s\S]+?-----END (?:RSA )?PRIVATE KEY-----/g)||[];
 const certs=extract(['-clcerts','-nokeys']).match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g)||[];
 for(const pem of keys){const key=createPrivateKey(pem);
  for(const c of certs){const cert=new X509Certificate(c);
   if(!cert.checkPrivateKey(key))continue;
   if(Date.parse(cert.validFrom)>Date.now()||Date.parse(cert.validTo)<=Date.now())throw Error('A1 fora da validade.');
   if(key.asymmetricKeyType!=='rsa')throw Error('Tipo de chave A1 não suportado para assinatura de NF-e.');
   return {key,cert};
  }
 }
 throw Error('Certificado e chave privada não correspondem.');
}
// XML fixo: apenas dígitos e timestamp, sem prefixos nem atributos variáveis.
// As formas canonicalizadas explicitam o namespace padrão e expandem elementos vazios.
export function signedEvent(cnpj,chave,at,signer){
 if(!/^\d{14}$/.test(cnpj)||!/^\d{44}$/.test(chave)||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d[+-]\d\d:\d\d$/.test(at))throw Error('Dados inválidos para o evento.');
 const id='ID210210'+chave+'01';
 const inf='<infEvento xmlns="'+NFE+'" Id="'+id+'"><cOrgao>91</cOrgao><tpAmb>1</tpAmb><CNPJ>'+cnpj+'</CNPJ><chNFe>'+chave+'</chNFe><dhEvento>'+at+'</dhEvento><tpEvento>210210</tpEvento><nSeqEvento>1</nSeqEvento><verEvento>1.00</verEvento><detEvento versao="1.00"><descEvento>Ciencia da Operacao</descEvento></detEvento></infEvento>';
 const digest=createHash('sha1').update(inf).digest('base64');
 const info='<SignedInfo xmlns="'+DS+'"><CanonicalizationMethod Algorithm="'+C14N+'"></CanonicalizationMethod><SignatureMethod Algorithm="'+DS+'rsa-sha1"></SignatureMethod><Reference URI="#'+id+'"><Transforms><Transform Algorithm="'+DS+'enveloped-signature"></Transform><Transform Algorithm="'+C14N+'"></Transform></Transforms><DigestMethod Algorithm="'+DS+'sha1"></DigestMethod><DigestValue>'+digest+'</DigestValue></Reference></SignedInfo>';
 const signature=sign('RSA-SHA1',Buffer.from(info),signer.key);
 if(!verify('RSA-SHA1',Buffer.from(info),signer.cert.publicKey,signature))throw Error('Falha na verificação local da assinatura.');
 const xml='<evento versao="1.00">'+inf+'<Signature xmlns="'+DS+'">'+info+'<SignatureValue>'+signature.toString('base64')+'</SignatureValue><KeyInfo><X509Data><X509Certificate>'+signer.cert.raw.toString('base64')+'</X509Certificate></X509Data></KeyInfo></Signature></evento>';
 return {xml,inf,info,digest,id};
}
function timestamp(){return new Date(Date.now()-3*3600000).toISOString().slice(0,19)+'-03:00'}
function soap(event){
 return '<?xml version="1.0" encoding="utf-8"?><Envelope xmlns="http://www.w3.org/2003/05/soap-envelope"><Body><nfeDadosMsg xmlns="'+WS+'"><envEvento xmlns="'+NFE+'" versao="1.00"><idLote>'+Date.now()+'</idLote>'+event.xml+'</envEvento></nfeDadosMsg></Body></Envelope>';
}
function transmit(cfg,event){
 const body=soap(event);
 return new Promise((resolve,reject)=>{
  const req=https.request(ENDPOINT,{method:'POST',pfx:cfg.pfx,passphrase:cfg.passphrase,rejectUnauthorized:true,timeout:30000,headers:{'Content-Type':'application/soap+xml; charset=utf-8; action="'+WS+'/nfeRecepcaoEvento"','Content-Length':Buffer.byteLength(body)}},res=>{
   let size=0;const chunks=[];
   res.on('data',c=>{size+=c.length;if(size>1000000)res.destroy(Error('Resposta acima do limite.'));else chunks.push(c)});
   res.on('error',reject);
   res.on('end',()=>res.statusCode===200?resolve(Buffer.concat(chunks).toString('utf8')):reject(Error('Recepção de eventos: HTTP '+res.statusCode)));
  });
  req.on('timeout',()=>req.destroy(Error('Tempo excedido na transmissão.')));
  req.on('error',reject);req.end(body);
 });
}
export function parseReceipt(xml,chave){
 const ret=findTree(checkXml(xml),'retEnvEvento');
 if(!ret)throw Error('Resposta de evento não identificada.');
 const lote=val(ret,'cStat');
 if(lote!=='128')return {status:'rejeitada',cstat:lote||null,mensagem:'Lote não processado: '+val(ret,'xMotivo').slice(0,180)};
 const item=ret.retEvento?.infEvento;
 if(!item||val(item,'chNFe')!==chave||val(item,'tpEvento')!=='210210')throw Error('Retorno não corresponde ao evento solicitado.');
 const cstat=val(item,'cStat'),protocolo=val(item,'nProt')||null;
 return {status:cstat==='135'&&protocolo?'aceita':cstat==='573'?'duplicada':cstat==='136'||cstat==='135'?'incerta':'rejeitada',cstat,protocolo,mensagem:val(item,'xMotivo').slice(0,250)};
}
function eligible(d,cfg){
 const at=Date.parse(d?.emitida_em);
 return d?.destinatario_cnpj===cfg.cnpj&&d.tipo==='resumo'&&d.situacao==='autorizada'&&Number.isFinite(at)&&at<=Date.now()&&Date.now()-at<=10*86400000;
}
const queuePath=cfg=>'oficina_nfe_ciencia?user_id=eq.'+q(cfg.userId);
async function update(cfg,chave,expected,body){
 return rest(cfg,queuePath(cfg)+'&chave=eq.'+q(chave)+'&status=eq.'+expected,{method:'PATCH',body,extra:{Prefer:'return=representation'}});
}
export async function run(){
 if(process.env.NFE_CIENCIA_ENABLED!=='true'){console.info('Ciência da Emissão desativada.');return}
 const cfg=getEnv();
 if(!cfg||cfg.tpAmb!=='1')throw Error('Consulta fiscal deve estar habilitada em produção.');
 const binding=await getState(cfg);
 if(!binding||binding.cnpj!==cfg.cnpj)throw Error('Vínculo fiscal inválido.');
 const rows=await rest(cfg,queuePath(cfg)+'&status=eq.pendente&confirmada=eq.true&select=chave&order=solicitada_em.asc&limit=10');
 if(!rows?.length){console.info('Nenhuma solicitação confirmada pendente.');return}
 const signer=loadSigner(cfg);
 for(const row of rows){
  const d=await getDocument(cfg,row.chave);
  if(!eligible(d,cfg)){
   await update(cfg,row.chave,'pendente',{status:'dispensada',processada_em:new Date().toISOString(),mensagem:'XML já disponível, situação fiscal alterada ou prazo preventivo encerrado. Confira com contador.'});continue;
  }
  const event=signedEvent(cfg.cnpj,row.chave,timestamp(),signer);
  const claimed=await update(cfg,row.chave,'pendente',{status:'processando',processada_em:new Date().toISOString(),mensagem:'Transmissão iniciada. Não repetir.'});
  if(claimed?.length!==1)continue;
  let result;
  try{result=parseReceipt(await transmit(cfg,event),row.chave)}
  catch{result={status:'incerta',mensagem:'Retorno fiscal não confirmado. Não repetir automaticamente; confira o evento na SEFAZ.'}}
  await update(cfg,row.chave,'processando',{...result,processada_em:new Date().toISOString()});
  console.info('Solicitação processada: '+result.status+(result.cstat?' (cStat '+result.cstat+')':''));
  if(result.status==='incerta'||result.cstat==='656'||result.cstat==='108'||result.cstat==='109')break;
 }
}
if(process.argv[1]&&import.meta.url===new URL('file://'+process.argv[1]).href){
 run().catch(()=>{console.error('Falha no serviço de Ciência da Emissão. Confira configuração, fila e registros; não repita eventos incertos.');process.exitCode=1});
}
