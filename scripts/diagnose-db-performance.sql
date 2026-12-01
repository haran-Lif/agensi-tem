-- Read-only diagnosis. Aggregate payload calculation scans these three tables;
-- run on demand, not as a frequent health check. No business rows are returned.
select relname as table_name, n_live_tup as estimated_rows,
 pg_size_pretty(pg_total_relation_size(relid)) as total_size,
 n_dead_tup as dead_rows, seq_scan, idx_scan
from pg_stat_user_tables where schemaname='public'
order by pg_total_relation_size(relid) desc;

select 'upload_batch_items' as table_name, count(*) as rows,
 pg_size_pretty(sum(octet_length(row_to_json(t)::text))::bigint) as json_text_size
from public.upload_batch_items t
union all
select 'task_history', count(*),
 pg_size_pretty(sum(octet_length(row_to_json(t)::text))::bigint)
from public.task_history t
union all
select 'output_history', count(*),
 pg_size_pretty(sum(octet_length(row_to_json(t)::text))::bigint)
from public.output_history t;
