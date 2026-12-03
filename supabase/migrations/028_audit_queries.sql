-- DBA connection only. SELECT examples; no automatic restore or deletion.
-- Use narrow dates/IDs: rows contain employee and business information.
select event_id,changed_at,transaction_id,actor_user_id,db_session_user,table_name,row_id,operation
from agency_audit.row_changes
where changed_at >= now()-interval '1 day'
order by event_id desc limit 100;

-- Replace SAMPLE_TASK_ID with the investigated task ID.
select event_id,changed_at,operation,before_row,after_row
from agency_audit.row_changes
where table_name='task_history' and row_id='SAMPLE_TASK_ID'
order by event_id desc limit 100;

-- One edit may affect task and outputs. Inspect related changes via transaction_id.
-- Multiple existing HTTP writes are still separate transactions.
select event_id,table_name,row_id,operation
from agency_audit.row_changes
where transaction_id=-1
order by event_id;

-- Verify installed triggers (15 expected).
select event_object_table,trigger_name,event_manipulation
from information_schema.triggers
where trigger_schema='public' and trigger_name='agency_capture_change'
order by event_object_table,event_manipulation;
