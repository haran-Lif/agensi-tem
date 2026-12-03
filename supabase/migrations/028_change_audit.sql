-- Additive migration. Review and test before applying to production.
-- Records future row changes; does not reconstruct past state or archive files.
begin;
set local lock_timeout = '5s';
create schema if not exists agency_audit;
revoke all on schema agency_audit from public, anon, authenticated;
create table if not exists agency_audit.row_changes (
 event_id bigint generated always as identity primary key,
 changed_at timestamptz not null default clock_timestamp(),
 transaction_id bigint not null default txid_current(),
 actor_user_id uuid,
 db_session_user text not null,
 table_name text not null,
 row_id text not null,
 operation text not null check (operation in ('INSERT','UPDATE','DELETE')),
 before_row jsonb,
 after_row jsonb,
 check ((operation='INSERT' and before_row is null and after_row is not null)
     or (operation='UPDATE' and before_row is not null and after_row is not null)
     or (operation='DELETE' and before_row is not null and after_row is null))
);
create index if not exists row_changes_entity_idx on agency_audit.row_changes(table_name,row_id,event_id desc);
create index if not exists row_changes_time_idx on agency_audit.row_changes(changed_at desc);
create index if not exists row_changes_transaction_idx on agency_audit.row_changes(transaction_id);
alter table agency_audit.row_changes enable row level security;
revoke all on all tables in schema agency_audit from public, anon, authenticated;
revoke all on all sequences in schema agency_audit from public, anon, authenticated;

create or replace function agency_audit.capture_row_change()
returns trigger language plpgsql security definer set search_path=pg_catalog as $$
declare before_value jsonb; after_value jsonb; entity_id text;
begin
 if TG_OP <> 'INSERT' then before_value := to_jsonb(OLD); end if;
 if TG_OP <> 'DELETE' then after_value := to_jsonb(NEW); end if;
 if TG_OP='UPDATE' and before_value=after_value then return NEW; end if;
 entity_id := coalesce(after_value->>TG_ARGV[0], before_value->>TG_ARGV[0]);
 if entity_id is null then raise exception 'Missing audit primary key for %', TG_TABLE_NAME; end if;
 insert into agency_audit.row_changes(actor_user_id,db_session_user,table_name,row_id,operation,before_row,after_row)
 values(auth.uid(),session_user,TG_TABLE_NAME,entity_id,TG_OP,before_value,after_value);
 if TG_OP='DELETE' then return OLD; end if;
 return NEW;
end;
$$;
revoke all on function agency_audit.capture_row_change() from public, anon, authenticated;

create or replace function agency_audit.reject_history_mutation()
returns trigger language plpgsql set search_path=pg_catalog as $$
begin raise exception 'Audit history is append-only; use a reviewed DBA retention procedure.'; end;
$$;
revoke all on function agency_audit.reject_history_mutation() from public, anon, authenticated;
drop trigger if exists prevent_audit_changes on agency_audit.row_changes;
create trigger prevent_audit_changes before update or delete or truncate on agency_audit.row_changes
for each statement execute function agency_audit.reject_history_mutation();

do $$
declare entry record;
begin
 for entry in select * from (values
 ('teams','team_id'),('positions','position_id'),('employees','employee_id'),
 ('projects','project_id'),('project_members','assignment_id'),
 ('task_history','task_id'),('output_history','output_id'),('output_rules','rule_id'),
 ('project_changes','change_id'),('worker_task_status','assignment_id'),
 ('work_resources','resource_id'),('employee_review_entries','entry_id'),
 ('app_settings','setting_key'),('app_profiles','user_id'),
 ('upload_batches','batch_id')
 ) as watched(table_name,key_name)
 loop
  execute format('drop trigger if exists agency_capture_change on public.%I',entry.table_name);
  execute format('create trigger agency_capture_change after insert or update or delete on public.%I for each row execute function agency_audit.capture_row_change(%L)',entry.table_name,entry.key_name);
 end loop;
end;
$$;
comment on table agency_audit.row_changes is 'Future row changes for DBA investigation. Same-transaction, append-only under normal privileges. Not disaster backup; no Storage file bytes. Upload item snapshots are deliberately excluded.';
commit;
