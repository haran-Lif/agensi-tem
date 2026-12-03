# DB 구조 개선 1차 — 변경 이력 보존

2026-12-03. 웹 소스 기준 v149. 같은 Supabase 안에서 DBA가 수정·삭제를 추적하는 목적입니다. 별도 백업 DB나 외부 자동 백업은 이번 범위가 아닙니다.

## 적용 상태

- **028_change_audit.sql: 운영 적용 완료.** DBeaver 기존 postgres 2 연결에서 20개 문장 실행 완료(2026-12-03 15:39 KST). 이후 별도 SELECT로 agency_audit.row_changes 존재, 활성 트리거 15개, authenticated 스키마 USAGE=false 및 테이블 SELECT=false 확인.
- **028_verify_audit.sql:** 운영 적용 확인용 읽기 전용 SQL.
- **028_audit_queries.sql:** DBA용 최근 변경·개별 업무·트랜잭션 조회 예시.
- **029_task_read_page.sql: 로컬 구현·검증만 완료. 운영 미적용, 웹 미연결.** 완료일 범위와 프로젝트를 지정하고 기본키 커서로 1~500행의 업무·산출물을 읽습니다. security invoker로 기존 RLS를 유지합니다. 요청 수를 줄이는 기반이며 실제 운영 속도 향상은 아직 없습니다.

현재 운영 DB에서는 028을 다시 실행할 필요가 없습니다. 다른 DB에서는 기존 027까지의 구조를 갖춘 상태에서 028 전체를 실행하고 028_verify_audit.sql로 확인합니다. 오류가 나면 같은 연결에서 ROLLBACK하고 원인을 해결한 뒤 전체를 재실행하세요. 신규 설치 bootstrap에는 아직 이번 변경이 자동 통합되지 않았습니다.

## 기록 범위

teams, positions, employees, projects, project_members, task_history, output_history, output_rules, project_changes, worker_task_status, work_resources, employee_review_entries, app_settings, app_profiles, upload_batches — 총 15개 테이블의 INSERT/UPDATE/DELETE.

보관 값: 변경 전/후 행 JSON, 테이블명, PK, 시각, transaction_id, auth.uid(), session_user. 같은 값으로 UPDATE하면 기록을 생략합니다. 로그 INSERT는 원래 변경 트랜잭션 안에서 실행되므로 원래 변경이 롤백되면 로그도 롤백됩니다. 반대로 로그 저장 실패 시 원래 변경도 실패합니다.

로그는 평소 웹 조회에 포함하지 않습니다. 일반 웹 역할은 읽기·쓰기 권한이 없습니다. DBA 소유자 연결로 조회하세요. 무심코 웹 공개 스키마로 추가하거나 일반 역할에 접근권한을 주지 마세요. 저장된 JSON에는 직원·평가·업무 정보가 포함됩니다.

## 보존의 한계와 운영 관리

- 적용 이전 변경 내역이나 전체 초기 스냅샷을 생성하지 않습니다. 기존 원본 테이블은 그대로 유지됩니다.
- 업로드 상세 스냅샷(upload_batch_items), 알림 읽음 상태, app_user_projects, 레거시 원시 업로드 테이블, Auth 내부 테이블 및 Storage 파일 내용은 이번 자동 이력 대상이 아닙니다.
- 원본 테이블의 TRUNCATE/DROP은 행 이력으로 남지 않습니다. DBA 일괄 초기화 때에는 별도 보존이 필요합니다.
- 이력 테이블 자체 UPDATE/DELETE/TRUNCATE는 차단됩니다. DB 소유자는 장치를 해제할 수 있으므로 위변조 불가능한 보관소는 아닙니다.
- 기존 웹의 여러 HTTP 저장 요청을 하나의 트랜잭션으로 바꾼 것은 아닙니다. transaction_id는 같은 DB 요청의 기록을 묶는 용도입니다.
- 직접 SQL 수정은 auth.uid()가 NULL일 수 있으며 session_user로 접속 역할만 남습니다. 공용 DBA 계정의 실제 사용자를 식별해 주지는 않습니다.
- 변경량만큼 저장 용량과 쓰기 비용이 증가합니다. 전/후 행 전체를 기록하므로 대량 업로드 시 기록량·저장 지연·용량을 측정해야 합니다. 자동 삭제는 넣지 않았습니다. 보존기간·오래된 기록 이전/압축은 실제 누적량을 보고 별도로 정합니다.
- 자동 복원 버튼은 없습니다. DBA가 원본 PK/FK와 이후 변경을 검토해 필요한 행만 복원해야 합니다.
- 같은 DB 이력은 DB 자체 장애/삭제에 대한 독립 백업이 아닙니다. Supabase DB 백업도 Storage 파일 본문은 포함하지 않습니다: https://supabase.com/docs/guides/platform/backups

## 검증

`cd tests/bootstrap && npm ci && node audit-read.mjs` (잠금 파일의 PGlite 사용): 재실행 안전성, 수정 전후 값, 무변경 UPDATE 생략, 삭제 이력, 트랜잭션 롤백, 이력 변조 차단, 비로그인/일반 계정 접근 차단, 실제 관리자 역할 수정 시 actor UUID 보존, 기간/커서 조회, 관리자 조회 및 일반 계정 RLS를 로컬 PostgreSQL 호환 환경에서 확인했습니다.

기존 웹 테스트 `node --test tests/*.test.cjs` 14개 통과. 운영에서는 구조/트리거/직접 접근권한을 읽기 전용으로 확인했으며, 운영 업무를 임의로 수정·삭제해 테스트하지 않았습니다.

## 남은 구조 전환

1. 업무·산출물 변경을 하나의 DB 트랜잭션으로 묶고, 버전/원본 비교와 변경분 저장을 서버에서 처리.
2. 화면별 데이터 준비 상태를 분리해 부분 조회가 삭제로 오인되지 않게 수정.
3. 월간 현황부터 029 방식으로 전환하고, 완료일 미입력 '기타' 목록·권한·편집·업로드 후 갱신 검증.
4. 리소스 집계를 서버로 옮기되 보조번호20, 담당자별 산출물, W/D, 프로젝트/회사 목표, 누적/평균 구분을 기존 계산과 비교.
5. 읽기 전용 실행계획 및 운영 요청 시간을 측정한 뒤 인덱스·집계 테이블 도입 여부 결정.

이 단계들은 아직 완료하지 않았습니다. SQL 함수만 배포하거나 원본 테이블 수를 줄이는 것만으로 전체 로그인/리소스 속도가 개선됐다고 판단하지 않습니다.
