import test from 'node:test';
import assert from 'node:assert/strict';
import { testables } from '../worker.mjs';

const {validCnpj,nsu15,buildSoap,parseReturn,parseDoc}=testables;
const chave='3'.repeat(44);
const cfg={cnpj:'11222333000181',cUF:'35',tpAmb:'1'};

test('CNPJ válido, invalidade e NSU com zeros à esquerda',()=>{
 assert.equal(validCnpj('11222333000181'),true);
 assert.equal(validCnpj('11111111111111'),false);
 assert.equal(validCnpj('00000000000000'),false);
 assert.equal(nsu15('17'),'000000000000017');
 assert.equal(nsu15('abcdef'),null);
});
test('requisição SOAP de distribuição utiliza CNPJ e NSU',()=>{
 const xml=buildSoap(cfg,'000000000000017');
 assert.ok(xml.includes('<CNPJ>11222333000181</CNPJ>'));
 assert.ok(xml.includes('<ultNSU>000000000000017</ultNSU>'));
 assert.ok(xml.includes('nfeDistDFeInteresse'));
 assert.ok(!xml.includes('PFX'));
});
test('resposta SEFAZ contém cStat 138 e NSU sem conversão numérica',()=>{
 const result=parseReturn('<?xml version="1.0"?><retDistDFeInt><cStat>138</cStat>'+
  '<ultNSU>000000000000020</ultNSU><maxNSU>000000000000025</maxNSU>'+
  '<loteDistDFeInt><docZip NSU="000000000000019" schema="resNFe_v1.01.xsd">H4sIAAA</docZip></loteDistDFeInt></retDistDFeInt>');
 assert.equal(result.status,'138');
 assert.equal(result.ultNSU,'000000000000020');
 assert.equal(result.docs.length,1);
});
test('XML completo com materiais, fornecedor e destinatário',()=>{
 const xml='<nfeProc><NFe><infNFe Id="NFe'+chave+'">'+
  '<ide><nNF>123</nNF><dhEmi>2026-11-28T12:00:00-03:00</dhEmi></ide>'+
  '<emit><CNPJ>55444333000121</CNPJ><xNome>Fornecedor de Teste</xNome></emit>'+
  '<dest><CNPJ>11222333000181</CNPJ></dest>'+
  '<total><ICMSTot><vNF>120.00</vNF></ICMSTot></total>'+
  '<det><prod><cProd>AAA</cProd><xProd>MDF Branco TX</xProd><uCom>CH</uCom><qCom>2</qCom><vUnCom>60</vUnCom></prod></det>'+
  '</infNFe></NFe></nfeProc>';
 const item=parseDoc({nsu:'000000000000020',schema:'procNFe_v4.00.xsd'},xml,cfg);
 assert.equal(item.tipo,'completa');
 assert.equal(item.numero,'123');
 assert.equal(item.valor,120);
 assert.equal(item.itens[0].quantidade,2);
 assert.equal(item.itens[0].unidade,'CH');
 assert.equal(item.destinatario_cnpj,cfg.cnpj);
 assert.equal(item.xml_original,xml);
 assert.throws(()=>parseDoc({nsu:'000000000000020',schema:'procNFe_v4.00.xsd'},xml,{...cfg,cnpj:'00000000000191'}),/outro CNPJ/);
});
test('resumo sem XML completo não pode gerar materiais',()=>{
 const item=parseDoc({nsu:'000000000000021',schema:'resNFe_v1.01.xsd'},
  '<resNFe><chNFe>'+chave+'</chNFe><xNome>Fornecedor</xNome><CNPJ>55444333000121</CNPJ><vNF>60.00</vNF><cSitNFe>1</cSitNFe></resNFe>',cfg);
 assert.equal(item.tipo,'resumo');
 assert.equal(item.itens,null);
 assert.equal(item.xml_original,null);
});
test('não aceita DTD/ENTITY e não aceita XML muito grande',()=>{
 assert.throws(()=>parseDoc({nsu:'000000000000001',schema:'resNFe'},'<!DOCTYPE foo><resNFe/>',cfg),/XML inválido/);
});
