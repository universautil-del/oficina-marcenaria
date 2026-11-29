-- Fila de Ciência da Emissão: somente notas próprias, selecionadas e confirmadas.
create table if not exists public.oficina_nfe_ciencia (
 user_id uuid not null default auth.uid(),
 chave varchar(44) not null,
 confirmada boolean not null check (confirmada),
 solicitada_em timestamptz not null default now(),
 status text not null default 'pendente' check(status in ('pendente','processando','aceita','duplicada','rejeitada','incerta','dispensada')),
 processada_em timestamptz,
 cstat varchar(4),
 protocolo varchar(30),
 mensagem varchar(250),
 primary key (user_id,chave),
 foreign key (user_id,chave) references public.oficina_nfe_dfe(user_id,chave) on delete restrict
);
alter table public.oficina_nfe_ciencia enable row level security;
revoke all on public.oficina_nfe_ciencia from public,anon,authenticated,service_role;
grant select,insert(chave,confirmada) on public.oficina_nfe_ciencia to authenticated;
grant select,update(status,processada_em,cstat,protocolo,mensagem) on public.oficina_nfe_ciencia to service_role;
create policy oficina_ciencia_read on public.oficina_nfe_ciencia for select to authenticated using (user_id=(select auth.uid()));
create policy oficina_ciencia_request on public.oficina_nfe_ciencia for insert to authenticated with check (
 user_id=(select auth.uid()) and confirmada and status='pendente'
 and exists(select 1 from public.oficina_nfe_dfe d join public.oficina_nfe_sincronizacao s
 on s.user_id=d.user_id and s.cnpj=d.destinatario_cnpj
 where d.user_id=oficina_nfe_ciencia.user_id and d.chave=oficina_nfe_ciencia.chave
 and d.tipo='resumo' and d.situacao='autorizada'
 and d.emitida_em between now()-interval '10 days' and now())
);
