# OFICINA — Consulta automática de NF-e recebidas com certificado A1

## Situação do desenvolvimento
Este módulo cria a **estrutura de integração**, mas não efetua consultas reais até o proprietário configurar banco, certificado A1, credenciais e habilitação do robô. **Nunca encaminhe o arquivo .pfx/.p12, sua senha ou a service_role em chats, issues ou commits.**

Arquitetura: **GitHub Actions (Node 22, conexão mTLS A1) → NFeDistribuicaoDFe SEFAZ → tabelas fiscais do Supabase com RLS → aplicativo OFICINA autenticado**.

O certificado e sua senha existem **somente nos secrets do GitHub Actions**, nunca no GitHub Pages/PWA.

**Passo a passo atualizado para ativar:** [PASSO-A-PASSO-ATIVACAO-NFE-A1.md](PASSO-A-PASSO-ATIVACAO-NFE-A1.md). Rode a pré-verificação do A1 e do Supabase **antes** de alterar `NFE_SYNC_ENABLED` para `true`. O trabalho do robô executa em jobs efêmeros, com `permissions: contents: read` e limite de tempo.

## Configuração única
1. **Salve um backup recuperável** e confirme o CNPJ cadastrado em **Minha Empresa** no OFICINA.
2. No **Supabase SQL Editor** do projeto que já atende o OFICINA, revise e execute `supabase/nfe-dfe-a1-v13.sql`. As tabelas são segregadas; a RLS dá apenas leitura dos registros próprios ao usuário autenticado. O robô servidor usa uma chave secreta administrativa `sb_secret_...` exclusivamente no backend, para persistir documentos fiscais.
3. No **GitHub → repositório oficina-marcenaria → Settings → Secrets and variables → Actions**, crie os seguintes **Repository secrets** (cole os valores diretamente na interface, nunca no código):
   - `OFICINA_CNPJ`: os **14 dígitos** do CNPJ destinatário cadastrado em Minha Empresa.
   - `OFICINA_SUPABASE_USER_ID`: UUID do usuário do OFICINA em **Supabase → Authentication → Users**. Não é o CNPJ.
   - `OFICINA_SUPABASE_URL`: `https://SEU-PROJETO.supabase.co`.
   - `OFICINA_SUPABASE_SECRET_KEY`: chave secreta nova `sb_secret_...` criada em **Supabase → Project Settings → API Keys**. **Nunca usar no navegador ou public-cloud-config.js**.
   - `OFICINA_A1_PFX_BASE64`: conteúdo base64 do arquivo A1 `.pfx`/`.p12`, sem cabeçalhos PEM.
   - `OFICINA_A1_PASSWORD`: senha do certificado A1.
4. No Windows PowerShell local (não envie o resultado a ninguém), converta o A1 para base64 com:
   ```powershell
   [Convert]::ToBase64String([System.IO.File]::ReadAllBytes('C:\caminho\certificado-a1.pfx'))
   ```
   Cole o resultado **apenas** no secret `OFICINA_A1_PFX_BASE64` do GitHub. Não guarde o texto em arquivo versionado.
5. Em **Repository variables** (não secrets), configure:
   - `OFICINA_UF_CODIGO=35` para empresa estabelecida em São Paulo (ajustar se a UF for outra);
   - `OFICINA_NFE_AMBIENTE=1` (produção; homologação é 2 e não deve ser usada para trazer notas reais);
   - `NFE_SYNC_ENABLED=false` inicialmente.
6. Depois de revisar o SQL e executar o workflow **OFICINA — Verificar configuração da NF-e (sem consultar SEFAZ)** com resultado aprovado, altere **`NFE_SYNC_ENABLED=true`**.
7. No **GitHub → Actions → OFICINA — Consultar NF-e recebidas (A1 protegido) → Run workflow**, execute **uma** consulta manual. O robô também está programado para rodar a cada 2 horas (o agendamento do GitHub pode atrasar).
8. No OFICINA, abra **Notas fiscais → NF-e emitidas para meu CNPJ → Atualizar lista**. Esse botão consulta **apenas as notas previamente coletadas no Supabase**, não faz uma chamada direta à SEFAZ.

## Fluxo de entrada
- **Resumo:** permite identificar o fornecedor, chave e valor, mas não possui produtos suficientes para gerar entrada de estoque. Aguarde o XML completo; pode ser necessária **manifestação do destinatário** conforme regras fiscais.
- **XML completo:** **Importar para conferência** salva a NF-e uma vez no cadastro fiscal do OFICINA, por chave de 44 dígitos e revisão do Supabase, e abre a rotina existente **Preparar entrada**.
- **Conferência:** vincule/cadastre materiais, verifique unidades como **RL versus m**, quantidades e custos, e confirme a entrada para criar a conta a pagar sem duplicidade.
- **Recebimento físico:** use **Receber / Atualizar estoque** somente após receber e conferir os materiais. O cadastro fiscal, por si só, não altera estoque ou Kardex.

## Proteções
- CNPJ consultado deve ser válido e ter a mesma base do CNPJ do certificado A1 (validado também pela SEFAZ).
- O backend usa HTTPS com certificado do cliente, valida TLS e não desabilita a verificação do certificado do servidor.
- Requisição SEFAZ por NSU incremental, persistência do último NSU, limite de lotes por execução e prevenção de consultas repetidas. Após **137**, pausa por mais de 1 hora; após **656**, pausa por 2 horas.
- Processamento idempotente de documentos por `user_id, chave`; resumo não sobrescreve XML completo.
- O XML completo fica em tabela privada com RLS no Supabase. A listagem do aplicativo não transporta esse XML.
- A importação no aplicativo usa sessão de usuário, revisão do documento e rejeita chaves duplicadas, documentos cancelados ou resumos sem itens.
- Nenhum mecanismo de manifestação fiscal automática foi ativado. Eventos de manifestação têm consequências jurídicas e operacionais e exigem um fluxo próprio, com autorização explícita do titular e validação fiscal.
- A sincronização não faz importação automática de todas as notas para o financeiro. A confirmação é obrigatória.

## Limitações
- A distribuição oficial alcança, de modo geral, documentos recepcionados nos últimos **3 meses**. Não permite recuperar indiscriminadamente notas muito antigas.
- O XML completo pode depender de manifestação e da disponibilidade do Ambiente Nacional.
- O worker **não foi executado com certificado real**, nem há autorização para acessar o CNPJ sem o proprietário configurar os segredos.
- A configuração usa GitHub Actions e Supabase; os planos gratuitos e limites de uso podem variar.
- Não substitui auditoria contábil nem valida automaticamente a operação comercial.
- As consultas iniciadas pelo link **Executar consulta fiscal** abrem o painel do GitHub Actions: não executam uma operação SEFAZ pelo navegador.

## Homologação
- [ ] Confirmar backup e SQL com tabelas visíveis no Supabase.
- [ ] Confirmar em Minha Empresa o CNPJ correto e o certificado A1 válido.
- [ ] Testes de parser: `npm install --prefix integrations/nfe-dfe`; `npm test --prefix integrations/nfe-dfe`.
- [ ] Ativar `NFE_SYNC_ENABLED` somente após os segredos estarem completos.
- [ ] Rodar uma vez o workflow e confirmar `cStat`, data e NSU no painel.
- [ ] Verificar isolamento RLS do usuário.
- [ ] Consultar notas no aplicativo sem expor XML completo nem certificado.
- [ ] Selecionar uma NF-e com XML completo, importar e confirmar que já existe apenas uma NF por chave.
- [ ] Preparar entrada e garantir que nem o estoque nem o financeiro foram alterados na simples consulta.
- [ ] Confirmar entrada e recebimento depois de conferir fisicamente.
- [ ] Se houver erro **656**, não forçar novas execuções manuais antes do intervalo recomendado.

**Referência técnica:** Manual de Orientação NF-e, Web Service NFeDistribuicaoDFe, NT 2026.008 e Portal Nacional da NF-e (consultados em 28/11/2026).
