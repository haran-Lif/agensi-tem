// v144 reference functions for output-equivalence and synthetic CPU benchmarks.
function findDeliverableMatch(projectName, uploadedName) {
  const scoreCandidates = (candidates) => candidates
    .map((deliverable) => {
      const exact = normalizeDeliverableKey(uploadedName) === normalizeDeliverableKey(deliverable.name);
      const nameMatch = !exact && isDeliverableNameMatch(uploadedName, deliverable.name);
      return {
        deliverable,
        priority: exact ? 3 : nameMatch ? 2 : 1,
        matchType: exact ? "완전 일치" : nameMatch ? "명칭 일치" : "유사 일치",
        score: exact ? 1 : nameMatch ? 0.97 : deliverableSimilarity(uploadedName, deliverable.name),
      };
    })
    .sort((a, b) => b.priority - a.priority || b.score - a.score)[0];
  const projectMatch = scoreCandidates(deliverables.filter((item) => item.project === projectName));
  if (projectMatch && (projectMatch.priority >= 2 || projectMatch.score >= 0.55)) return projectMatch;
  const globalMatch = scoreCandidates(deliverables);
  return globalMatch && (globalMatch.priority >= 2 || globalMatch.score >= 0.62) ? globalMatch : null;
}

function buildAutomaticNotifications(account = currentAccount()) {
  const today = localDateString();
  const rules = state.notificationRules;
  const scopedTasks = notificationScopeTasks(account);
  const notifications = [];
  scopedTasks.forEach((task) => {
    const dueDate = task.dueDate || task.end || task.start || "";
    const assignmentDate = task.start || dueDate || "";
    const completed = task.status === "완료";
    const outputs = taskOutputDetails(task).filter((detail) => Number(detail.count || 0) > 0);
    const issues = [];
    let severity = "안내";
    let title = "업무 확인 필요";
    const remainingDays = dueDate ? dateDiffDays(today, dueDate) : null;
    if (rules.overdueEnabled && !completed && dueDate && dueDate < today) {
      issues.push(`완료 예정일 ${dueDate}이 지났습니다.`);
      severity = "위험";
      title = "완료 일정 지연";
    } else if (rules.dueSoonEnabled && !completed && dueDate && remainingDays >= 0 && remainingDays <= rules.dueSoonDays) {
      issues.push(remainingDays === 0 ? "오늘 완료 예정인 업무입니다." : `완료 예정일까지 ${remainingDays}일 남았습니다.`);
      severity = "경고";
      title = "완료 일정 임박";
    }
    const ownerMember = members.find((member) => member.name === task.owner);
    if (rules.ownerEnabled && (!task.owner || task.owner === "미지정" || !memberWasEmployedOn(ownerMember, assignmentDate))) {
      issues.push(ownerMember?.leftDate && assignmentDate > ownerMember.leftDate
        ? `담당자의 퇴사일(${ownerMember.leftDate}) 이후 접수된 업무입니다.`
        : ownerMember?.joinedDate && assignmentDate < ownerMember.joinedDate
          ? `담당자의 입사일(${ownerMember.joinedDate}) 이전 접수된 업무입니다.`
          : "업무 접수일 기준 유효한 담당자를 확인할 수 없습니다.");
      severity = "위험";
      title = "담당자 확인 필요";
    }
    const reviewStart = task.statusUpdatedAt || task.start || today;
    const reviewAge = Math.max(0, dateDiffDays(reviewStart, today));
    if (rules.reviewEnabled && task.status === "검수" && reviewAge >= rules.reviewDays) {
      issues.push(`검수 단계가 ${reviewAge}일째 지속되고 있습니다.`);
      if (severity !== "위험") severity = "경고";
      if (title === "업무 확인 필요") title = "검수 대기";
    }
    if (rules.outputEnabled && ["검수", "완료"].includes(task.status) && outputs.length === 0) {
      issues.push("등록된 결과물이 없습니다.");
      if (severity !== "위험") severity = "경고";
      if (title === "업무 확인 필요") title = "결과물 누락";
    }
    const unmatched = outputs.filter((output) => !deliverables.some((rule) => rule.project === task.project && rule.name === output.name));
    if (rules.templateEnabled && unmatched.length) {
      issues.push(`업무 템플릿과 연결되지 않은 결과물 ${unmatched.length}종이 있습니다.`);
      if (severity !== "위험") severity = "경고";
      if (title === "업무 확인 필요") title = "업무 템플릿 확인";
    }
    if (!issues.length) return;
    const key = `task:${task.id}:attention`;
    const saved = notificationStateFor(key, account);
    notifications.push({
      key, severity, title, message: issues.join(" "), project: task.project, taskId: task.id,
      owner: task.owner || "미지정", date: dueDate || task.start || "-", taskIndex: tasks.indexOf(task),
      readAt: saved?.readAt || "", resolvedAt: saved?.resolvedAt || "",
    });
  });
  if (rules.contractEnabled && account?.role !== "worker") {
    accessibleProjectConfigs(account).forEach((project) => {
      if (!project.endDate) return;
      const remaining = dateDiffDays(today, project.endDate);
      if (remaining < 0 || remaining > rules.contractDays) return;
      const key = `project:${project._id || project.project}:contract-end`;
      const saved = notificationStateFor(key, account);
      notifications.push({
        key, severity: remaining <= 7 ? "위험" : "안내", title: "계약 종료 예정",
        message: remaining === 0 ? "계약 종료일이 오늘입니다." : `계약 종료일까지 ${remaining}일 남았습니다.`,
        project: project.project, taskId: "-", owner: "-", date: project.endDate, taskIndex: null,
        readAt: saved?.readAt || "", resolvedAt: saved?.resolvedAt || "",
      });
    });
  }
  const severityOrder = { "위험": 0, "경고": 1, "안내": 2 };
  return notifications.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity] || String(a.date).localeCompare(String(b.date)) || a.key.localeCompare(b.key));
}

function syncTaskSlaViolations() {
  tasks.forEach((task) => {
    const rule = taskSlaRule(task);
    const limit = rule.limit;
    const slaDueDate = taskSlaDueDate(task, rule);
    const completedDate = task.completedDate || "";
    const originalDueDate = taskOriginalDueDate(task);
    const latestReason = task.scheduleChanges?.at(-1)?.reason || task.scheduleChangeReason || "";
    const reasonResponsibility = scheduleChangeResponsibility(latestReason);
    const comparisonDate = completedDate || (task.scheduleChanges?.length ? task.dueDate : "");
    const missed = Boolean(originalDueDate && comparisonDate && comparisonDate > originalDueDate);
    const completedPastCurrentDue = Boolean(completedDate && task.dueDate && completedDate > task.dueDate);
    const responsibility = completedPastCurrentDue
      ? "우리측"
      : reasonResponsibility || (completedDate && missed ? "우리측" : normalizeSlaResponsibility(task.slaResponsibility));
    const requestUrgent = Boolean(rule.configured && slaDueDate && originalDueDate && originalDueDate < slaDueDate);
    task.slaElapsedDays = completedDate && task.start ? Math.max(workingDaysBetween(task.start, completedDate) - 1, 0) : 0;
    task.slaDueDate = slaDueDate;
    task.originalDueDate = originalDueDate;
    task.slaMissed = missed;
    task.slaResponsibility = responsibility;
    task.requestUrgent = requestUrgent;
    task.urgent = Boolean(task.urgent || requestUrgent);
    task.delayed = missed && responsibility === "우리측";
    task.slaPending = missed && responsibility === "미확인";
    task.slaExcluded = missed && ["고객측", "공동"].includes(responsibility);
    task.slaConfigured = rule.configured;
    task.slaAssessment = !originalDueDate
      ? "기준 없음"
      : !missed
        ? "준수"
        : task.delayed
          ? "위반"
          : task.slaPending
            ? "판정 보류"
            : "귀책 제외";
    task.slaRuleLabel = rule.source;
  });
}
