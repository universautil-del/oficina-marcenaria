import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,createHash,verify} from 'node:crypto';
import {signedEvent,parseReceipt} from '../ciencia.mjs';
const cnpj='11222333000181',chave='3'.repeat(44);
test('evento fixo 210210, referência correta, hash e assinatura verificáveis offline',()=>{
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 const evt=signedEvent(cnpj,chave,'2026-11-29T10:00:00-03:00',{key:privateKey,cert:{publicKey,raw:Buffer.from('certificado sintetico')}});
 assert.equal(evt.id,'ID210210'+chave+'01');
 assert.ok(evt.xml.includes('<tpEvento>210210</tpEvento>'));
 assert.ok(!evt.xml.includes('210200'));
 assert.equal(createHash('sha1').update(evt.inf).digest('base64'),evt.digest);
 const value=evt.xml.match(/<SignatureValue>([^<]+)<\/SignatureValue>/)[1];
 assert.ok(verify('RSA-SHA1',Buffer.from(evt.info),publicKey,Buffer.from(value,'base64')));
 assert.throws(()=>signedEvent(cnpj,'123','2026-11-29T10:00:00-03:00',{}));
});
const ret=(code,protocol='')=>'<retEnvEvento><cStat>128</cStat><retEvento><infEvento><cStat>'+code+'</cStat><chNFe>'+chave+'</chNFe><tpEvento>210210</tpEvento>'+protocol+'</infEvento></retEvento></retEnvEvento>';
test('protocolo, duplicidade, rejeição e retorno incerto',()=>{
 assert.equal(parseReceipt(ret('135','<nProt>123456789012345</nProt>'),chave).status,'aceita');
 assert.equal(parseReceipt(ret('135'),chave).status,'incerta');
 assert.equal(parseReceipt(ret('573'),chave).status,'duplicada');
 assert.equal(parseReceipt(ret('594'),chave).status,'rejeitada');
 assert.throws(()=>parseReceipt(ret('135'),'4'.repeat(44)));
});
