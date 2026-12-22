export function trackChildProcessSpawnError(child) {
  let spawnError = null;
  child.once("error", (error) => {
    spawnError = error;
  });
  return () => spawnError;
}
