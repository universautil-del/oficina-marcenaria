-- UNIVERSA ART / OFICINA — Catálogo fiscal separado do documento de gestão.
-- Execute após criar backup. Apenas leitura para o usuário autenticado;
-- o importador fiscal no servidor utiliza service role. Nunca conceder gravação ao anon.
begin;
create table if not exists public.oficina_nfe_dfe (
 user_id uuid not null references auth.users(id) on delete cascade,
 chave varchar(44) not null check (chave ~ '^[0-9]{44}$'),
 nsu varchar(15) not null check (nsu ~ '^[0-9]{15}$'),
 tipo varchar(12) not null check (tipo in ('resumo','completa')),
 situacao varchar(14) not null default 'desconhecida' check (situacao in ('autorizada','cancelada','desconhecida')),
 numero varchar(30),
 emitente_nome varchar(180),
 emitente_cnpj varchar(14),
 destinatario_cnpj varchar(14) not null check (destinatario_cnpj ~ '^[0-9]{14}$'),
 emitida_em timestamptz,
 valor numeric(15,2),
 itens jsonb,
 xml_original text,
 schema_fiscal varchar(60),
 consultada_em timestamptz not null default now(),
 primary key (user_id, chave),
 constraint itens_tipo check (itens is null or jsonb_typeof(itens)='array')
);
create index if not exists oficina_nfe_dfe_ultima_idx
 on public.oficina_nfe_dfe (user_id, consultada_em desc);
create table if not exists public.oficina_nfe_sincronizacao (
 user_id uuid primary key references auth.users(id) on delete cascade,
 cnpj varchar(14) not null check(cnpj ~ '^[0-9]{14}$'),
 ultimo_nsu varchar(15) not null default '000000000000000' check (ultimo_nsu ~ '^[0-9]{15}$'),
 max_nsu varchar(15) not null default '000000000000000' check (max_nsu ~ '^[0-9]{15}$'),
 proxima_consulta_em timestamptz,
 ultima_consulta_em timestamptz,
 ultimo_status varchar(30),
 mensagem varchar(250),
 updated_at timestamptz not null default now()
);
alter table public.oficina_nfe_dfe enable row level security;
alter table public.oficina_nfe_sincronizacao enable row level security;
revoke all on public.oficina_nfe_dfe from public, anon, authenticated;
revoke all on public.oficina_nfe_sincronizacao from public, anon, authenticated;
grant select on public.oficina_nfe_dfe to authenticated;
grant select on public.oficina_nfe_sincronizacao to authenticated;
drop policy if exists oficina_nfe_dfe_read_own on public.oficina_nfe_dfe;
create policy oficina_nfe_dfe_read_own on public.oficina_nfe_dfe
 for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists oficina_nfe_sync_read_own on public.oficina_nfe_sincronizacao;
create policy oficina_nfe_sync_read_own on public.oficina_nfe_sincronizacao
 for select to authenticated using (user_id = (select auth.uid()));
-- Permissões mínimas para o serviço fiscal, sem conceder leitura do documento de gestão.
grant select,insert,update on public.oficina_nfe_dfe to service_role;
grant select,insert,update on public.oficina_nfe_sincronizacao to service_role;
commit;
