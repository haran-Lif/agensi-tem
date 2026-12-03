function syncTaskSlaViolations() {
  const elapsedByPeriod = new Map();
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
    if (completedDate && task.start) {
      const periodKey = JSON.stringify([task.start, completedDate]);
      if (!elapsedByPeriod.has(periodKey)) elapsedByPeriod.set(periodKey, Math.max(workingDaysBetween(task.start, completedDate) - 1, 0));
      task.slaElapsedDays = elapsedByPeriod.get(periodKey);
    } else task.slaElapsedDays = 0;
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
