-- Routine task/output edits only. Existing RLS remains authoritative.
begin;
create or replace function public.app_save_task_changes(p_changes jsonb)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare item jsonb; current_row jsonb; saved_row jsonb; result jsonb := '[]';
 table_name text; key_name text; entity_id text; cols text; vals text; assignments text; affected bigint;
begin
 if jsonb_typeof(p_changes) is distinct from 'array' then raise exception 'Changes must be an array'; end if;
 if jsonb_array_length(p_changes)>1000 then raise exception 'At most 1000 changes per request'; end if;
 -- Validate and lock in deterministic order. Compare the actual database row under lock.
 for item in select value from jsonb_array_elements(p_changes) order by value->>'table',value->>'id' loop
  table_name:=item->>'table';key_name:=case table_name when 'task_history' then 'task_id' when 'output_history' then 'output_id' else null end;
  entity_id:=item->>'id';
  if key_name is null or entity_id is null or entity_id='' or not (item ? 'expected') or not (item ? 'row') then raise exception 'Invalid change'; end if;
  if (select count(*) from jsonb_array_elements(p_changes) x where x->>'table'=table_name and x->>'id'=entity_id)>1 then raise exception 'Duplicate change'; end if;
  if item->'expected'<>'null'::jsonb and jsonb_typeof(item->'expected')<>'object' then raise exception 'Invalid expected row'; end if;
  if item->'row'<>'null'::jsonb and (jsonb_typeof(item->'row')<>'object' or item->'row'->>key_name is distinct from entity_id) then raise exception 'Invalid row key'; end if;
  execute format('select to_jsonb(t) from public.%I t where %I=$1 for update',table_name,key_name) into current_row using entity_id;
  if coalesce(current_row,'null'::jsonb) is distinct from item->'expected' then
   raise exception using errcode='40001',message='REMOTE_DATA_CHANGED',detail=table_name||':'||entity_id;
  end if;
 end loop;
 -- Delete children first, then parents; write parents first, then children.
 for item in select value from jsonb_array_elements(p_changes) order by
  case when value->'row'='null'::jsonb then case value->>'table' when 'output_history' then 0 else 1 end
   else case value->>'table' when 'task_history' then 2 else 3 end end,value->>'id' loop
  table_name:=item->>'table';key_name:=case table_name when 'task_history' then 'task_id' else 'output_id' end;entity_id:=item->>'id';
  saved_row:=null;
  if item->'row'='null'::jsonb then
   if item->'expected'='null'::jsonb then raise exception 'Delete requires a baseline'; end if;
   execute format('delete from public.%I where %I=$1 returning to_jsonb(%I)',table_name,key_name,table_name) into current_row using entity_id;
   get diagnostics affected=row_count;
   if affected<>1 then raise exception 'Delete denied or changed'; end if;
  else
   -- Only actual, non-generated columns can be written; identifiers are quoted.
   if exists(select 1 from jsonb_object_keys(item->'row') k where not exists(
    select 1 from pg_attribute a where a.attrelid=format('public.%I',table_name)::regclass and a.attname=k and a.attnum>0 and not a.attisdropped and a.attgenerated='' and a.attidentity='')) then raise exception 'Invalid column'; end if;
   select string_agg(format('%I',k),',' order by k),string_agg(format('r.%I',k),',' order by k),
    string_agg(format('%I=r.%I',k,k),',' order by k) filter(where k<>key_name)
    into cols,vals,assignments from jsonb_object_keys(item->'row') k;
   if item->'expected'='null'::jsonb then
    -- No upsert: concurrent insertion must fail instead of overwriting another user.
    execute format('insert into public.%I (%s) select %s from jsonb_populate_record(null::public.%I,$1) r returning to_jsonb(%I)',table_name,cols,vals,table_name,table_name) into saved_row using item->'row';
   else
    if assignments is null then raise exception 'Empty update'; end if;
    execute format('update public.%I t set %s from jsonb_populate_record(null::public.%I,$1) r where t.%I=$2 returning to_jsonb(t)',table_name,assignments,table_name,key_name) into saved_row using item->'row',entity_id;
    get diagnostics affected=row_count;
    if affected<>1 then raise exception 'Update denied or changed'; end if;
   end if;
  end if;
  result:=result||jsonb_build_array(jsonb_build_object('table',table_name,'id',entity_id,'row',saved_row));
 end loop;
 return result;
end;
$$;
revoke all on function public.app_save_task_changes(jsonb) from public,anon;
grant execute on function public.app_save_task_changes(jsonb) to authenticated;
commit;
notify pgrst,'reload schema';
