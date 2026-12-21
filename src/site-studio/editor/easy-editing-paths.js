const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

export function readEasyEditingPath(value, path) {
  const rawPath = String(path || "");
  const normalizedPath = rawPath.replace(/^props\./, "");
  const root = rawPath.startsWith("props.") && isObject(value?.props)
    ? value.props
    : value;
  if (!normalizedPath) return root;
  return normalizedPath.split(".").reduce((current, key) => current?.[key], root);
}
