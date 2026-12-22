// Loaded private response presentation only. No delivery, storage or authorization decisions.
export function inboxPresentation({structured=[],legacy=[],total=null,ready=false}={}) {
  if (ready !== true) return null;
  const loaded=structured.length+legacy.length;
  const confirmedTotal=Number.isSafeInteger(total)&&total>=loaded?total:null;
  return {
    loaded, total:confirmedTotal,
    unread:structured.filter(row=>row.status==="unread").length,
    read:structured.filter(row=>row.status==="read").length,
    archived:structured.filter(row=>row.status==="archived").length,
    complete:confirmedTotal!==null&&confirmedTotal===loaded
  };
}

export function responseFieldCount(answers) {
  return Array.isArray(answers)?answers.length:0;
}
