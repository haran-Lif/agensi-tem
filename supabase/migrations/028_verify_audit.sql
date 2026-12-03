select to_regclass('agency_audit.row_changes')::text as audit_table,
 (select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and t.tgname='agency_capture_change' and not t.tgisinternal and t.tgenabled='O') as enabled_triggers,
 has_schema_privilege('authenticated','agency_audit','USAGE') as web_schema_access,
 has_table_privilege('authenticated','agency_audit.row_changes','SELECT') as web_read_access,
 (select count(*) from agency_audit.row_changes) as audit_events;
