export interface LatestRequestGuard {
  begin(): number;
  invalidate(): void;
  isCurrent(requestId: number): boolean;
}

export function createLatestRequestGuard(): LatestRequestGuard {
  let current = 0;
  return {
    begin: () => ++current,
    invalidate: () => { current += 1; },
    isCurrent: (requestId) => requestId === current,
  };
}
