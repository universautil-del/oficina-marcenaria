# Guia prático — ativação da NF-e recebida no OFICINA (A1 e-CNPJ)
  
**Situação:** o conector, a tela e as tabelas estão em código, mas as consultas permanecem desativadas até configurar o Supabase e os segredos do GitHub. Não envie o certificado, a senha ou a chave do Supabase pelo ChatGPT.

## Etapa 0 — Conferir e proteger o sistema
- No OFICINA autenticado, conferir **Minha Empresa → CNPJ**, o mesmo CNPJ titular do A1.
- Fazer um **backup recuperável** do documento OFICINA antes da migração.
- Verificar que tem o arquivo do certificado A1 **.pfx ou .p12**, sua senha e que ele está vigente. No Windows, não abra o PFX no navegador.
- Conferir acesso de proprietário ao repositório GitHub e ao projeto Supabase.

## Etapa 1 — Banco fiscal no Supabase
1. Abra https://supabase.com/dashboard → projeto real do OFICINA.
2. Abra **SQL Editor → New query**.
3. Copie e execute o conteúdo integral de **supabase/nfe-dfe-a1-v13.sql** no repositório. Execute uma vez.
4. Vá ao **Table Editor** e confirme as tabelas **oficina_nfe_dfe** e **oficina_nfe_sincronizacao**. Não edite nenhuma linha manualmente.
5. Em **Authentication → Users**, copie **somente para o campo secreto no GitHub** o UID do usuário do OFICINA (não o CNPJ).
6. Em **Project Settings → API Keys**, gere ou identifique uma chave **Secret API Key** iniciada por `sb_secret_`. **Nunca use `sb_publishable_` para o robô**.

## Etapa 2 — Cadastrar seis secrets no GitHub
Acesse https://github.com/universautil-del/oficina-marcenaria/settings/secrets/actions → **New repository secret**.

| Nome exato | Valor fornecido diretamente no GitHub |
| --- | --- |
| `OFICINA_CNPJ` | 14 dígitos do CNPJ de Minha Empresa, sem pontuação |
| `OFICINA_SUPABASE_URL` | URL HTTPS do projeto, como `https://seu-projeto.supabase.co` |
| `OFICINA_SUPABASE_USER_ID` | UID do usuário do Supabase Authentication |
| `OFICINA_SUPABASE_SECRET_KEY` | Chave nova `sb_secret_...` do Supabase |
| `OFICINA_A1_PFX_BASE64` | Conteúdo Base64 do PFX/P12 |
| `OFICINA_A1_PASSWORD` | Senha do arquivo A1 |

### Converter o certificado no Windows, sem compartilhar o resultado
Abra o PowerShell no seu próprio computador. Substitua o caminho entre aspas para o arquivo real:

```powershell
[Convert]::ToBase64String([System.IO.File]::ReadAllBytes("C:\Certificados\meu-certificado-a1.pfx"))
```

O texto grande é **tão sensível quanto o certificado original**: cole apenas em `OFICINA_A1_PFX_BASE64`, sem registrar em issue, chat, e-mail ou código. Não faça screenshot do texto. O GitHub limita cada secret a **48 KB**. Se a conversão ultrapassar esse limite, **não trunque**; será necessário escolher outro meio protegido de armazenamento antes de ativar.

## Etapa 3 — Três variáveis não secretas do GitHub
Acesse https://github.com/universautil-del/oficina-marcenaria/settings/variables/actions → **New repository variable**:

| Nome exato | Valor inicial |
| --- | --- |
| `OFICINA_UF_CODIGO` | `35` se o estabelecimento titular do A1 estiver em SP |
| `OFICINA_NFE_AMBIENTE` | `1` para consultar documentos reais |
| `NFE_SYNC_ENABLED` | `false` (**mantenha falso até a pré-verificação ser aprovada**) |

## Etapa 4 — Testar segurança SEM consultar a SEFAZ

O administrador precisa vincular o UID e CNPJ conferidos ao cadastro `oficina_nfe_sincronizacao` antes do teste. No projeto OFICINA em produção este vínculo foi criado e conferido em 29/11/2026. Não conceda ao serviço fiscal leitura de `universalartes_preview_backups`. O teste compara o UID e o CNPJ dos segredos ao vínculo fiscal autorizado. Em caso de alteração do titular, peça revisão administrativa desse vínculo antes de novas consultas.
1. Abra **GitHub → Actions → OFICINA — Verificar configuração da NF-e (sem consultar SEFAZ)**.
2. Clique **Run workflow**, escolha a branch **main** e confirme.
3. Abra a execução e confira os resultados:
   - `OK: segredos de configuração e certificado A1 decodificados`
   - `OK: tabelas fiscais acessíveis no Supabase`
   - `OK: usuário do OFICINA encontrado e CNPJ corresponde`
   - `PRÉ-VERIFICAÇÃO APROVADA`
4. Se falhar, confira somente **nome do segredo/variável, formato do PFX, senha, UID, SQL e CNPJ**; não cole valores dos segredos em suporte ou chat. A pré-verificação não acessa a SEFAZ e não altera notas, estoque ou financeiro.

## Etapa 5 — Primeira consulta real (somente após o passo 4)
1. Em **Repository variables**, altere `NFE_SYNC_ENABLED` de `false` para `true`.
2. Abra **GitHub → Actions → OFICINA — Consultar NF-e recebidas (A1 protegido)**.
3. Clique **Run workflow** com branch **main**, uma vez.
4. Confira se a execução ficou **verde**. Não execute repetidas consultas em sequência.
5. Em **Supabase → Table Editor → oficina_nfe_sincronizacao**, confira `ultimo_status`, `ultimo_nsu` e `ultima_consulta_em`.
6. Se aparecer `137`, não há documentos novos; aguarde a próxima consulta. Se aparecer `656`, **não force novos testes**, pois indica bloqueio por uso indevido do serviço.

## Etapa 6 — Conferir no aplicativo
Abra o OFICINA autenticado e vá a **Notas fiscais → NF-e emitidas para meu CNPJ → Atualizar lista**.

- **Resumo:** aguardar XML completo, quando disponível, ou tratar manifestação fiscal com seu contador.
- **XML completo:** clique **Importar para conferência**. Isso cria apenas o registro da nota no OFICINA.
- Confira fornecedor, cada material, unidade, quantidade e custo. **RL (rolo) não é automaticamente m (metro)**.
- Clique **Preparar entrada**; confira a conta a pagar.
- Só depois de receber fisicamente, clique **Receber / Atualizar estoque** para registrar os saldos e o Kardex.

## Segurança e limites
- Sem segredo do certificado no GitHub Pages ou em `public-cloud-config.js`.
- Sem manifesto automático para notas, sem contas a pagar e estoque criados por mera consulta.
- Documento duplicado não é criado pela mesma chave de NF-e.
- A distribuição por NSU não recupera livremente todo o histórico fiscal; documentos mais antigos podem não estar disponíveis.
- O robô roda a cada duas horas no GitHub Actions quando habilitado, sujeito a atrasos do agendamento.
- **Para suspender** as consultas: mude `NFE_SYNC_ENABLED` para `false`. Mantenha o histórico já importado.
- Em caso de suspeita de exposição, revogue/rotacione o A1 e a chave Supabase com suporte especializado.

**Situação de aceite:** os testes sintéticos do código não substituem uma execução real com o A1 do titular, validação fiscal e conferência de uma NF-e.
