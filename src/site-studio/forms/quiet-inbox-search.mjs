export function visibleFormResponses(rows, { search = "", status = "all", sort = "newest" } = {}) {
  const query = search.trim().toLowerCase();
  return rows.filter(row => {
    const summary = row.summary_snapshot || {};
    const answerText = (Array.isArray(row.answers_snapshot) ? row.answers_snapshot : []).map(answer => [answer.labelSnapshot, answer.displayValue, answer.value].join(" ")).join(" ");
    const matches = !query || [row.form_title_snapshot, summary.senderName, summary.senderEmail, summary.senderPhone, summary.subjectLine, answerText].some(value => String(value || "").toLowerCase().includes(query));
    return matches && (status === "all" || row.status === status);
  }).sort((a,b) => {
    const difference = new Date(a.submitted_at || 0).getTime() - new Date(b.submitted_at || 0).getTime();
    return (sort === "oldest" ? difference : -difference) || 0;
  });
}
