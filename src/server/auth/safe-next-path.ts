export function getSafeNextPath(value: string | null, appOrigin: string): string {
  if (!value || !value.startsWith("/") || value.includes("\\") ||
      Array.from(value).some((character) => {
        const code = character.charCodeAt(0);
        return code < 32 || code === 127;
      })) {
    return "/dashboard";
  }

  try {
    const origin = new URL(appOrigin).origin;
    const target = new URL(value, origin);
    if (target.origin !== origin) return "/dashboard";
    return target.pathname + target.search + target.hash;
  } catch {
    return "/dashboard";
  }
}
