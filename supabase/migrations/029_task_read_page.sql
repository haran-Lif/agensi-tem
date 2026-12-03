-- Read API foundation only: existing web client not switched to partial data.
-- Invoker rights retain existing task/output RLS; no service-key privilege.
begin;
create or replace function public.app_task_read_page(
 p_project_id text, p_from date, p_to date, p_after_id text default null, p_limit integer default 100
) returns table(task jsonb, outputs jsonb)
language plpgsql stable security invoker set search_path=pg_catalog,public as $$
begin
 if p_project_id is null or p_from is null or p_to is null or p_to<=p_from or p_limit is null or p_limit<1 or p_limit>500 then
  raise exception 'Project, valid half-open date range and limit 1..500 are required.';
 end if;
 return query
 select to_jsonb(t),coalesce((select jsonb_agg(to_jsonb(o) order by o.output_id)
   from public.output_history o where o.task_id=t.task_id),'[]'::jsonb)
 from (select * from public.task_history h
   where h.project_id=p_project_id and h.completed_date>=p_from and h.completed_date<p_to
     and (p_after_id is null or h.task_id>p_after_id)
   order by h.task_id limit p_limit) t
 order by t.task_id;
end;
$$;
revoke all on function public.app_task_read_page(text,date,date,text,integer) from public,anon;
grant execute on function public.app_task_read_page(text,date,date,text,integer) to authenticated;
comment on function public.app_task_read_page(text,date,date,text,integer) is 'Completion-date scoped read with invoker RLS and keyset paging. Not wired to full-snapshot web persistence. Missing completion dates excluded intentionally.';
commit;
