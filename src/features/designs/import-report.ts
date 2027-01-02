import { suggestRepair, type Finding } from "./import-check";
export function cleanSource(raw: string) {
  return raw
    .trim()
    .replace(/^```(?:html|json)?\s*/i, "")
    .replace(/\s*```$/, "");
}
export function shellSource(source: string) {
  return (
    source.startsWith("<") &&
    /\/_next\/static\/chunks\//i.test(source) &&
    /BAILOUT_TO_CLIENT_SIDE_RENDERING|self\.__next_f/.test(source)
  );
}
export function importReport(
  raw: string,
  error: unknown,
  findings: Finding[] = [],
  limitations: string[] = [],
) {
  const source = cleanSource(raw);
  const message =
    error instanceof Error ? error.message : "Could not read this template.";
  const syntax = error instanceof SyntaxError;
  const html = source.startsWith("<");
  const position = syntax ? /position\s+(\d+)/i.exec(message) : null;
  const lineColumn = syntax ? /line (\d+) column (\d+)/i.exec(message) : null;
  const lineOffset = lineColumn
    ? source
        .split("\n")
        .slice(0, Number(lineColumn[1]) - 1)
        .reduce((n, line) => n + line.length + 1, 0) +
      Number(lineColumn[2]) -
      1
    : undefined;
  const offset =
    findings[0]?.at ??
    (position
      ? Number(position[1])
      : syntax && /end of JSON/i.test(message)
        ? source.length
        : lineOffset);
  const prefix = raw.match(/^\s*(?:```(?:html|json)?\s*)?/i)?.[0].length ?? 0;
  const at =
    offset === undefined || offset > source.length
      ? undefined
      : prefix + offset;
  const lines = at === undefined ? [] : raw.slice(0, at).split(/\r\n?|\n/);
  const location = lines.length
    ? "Line " +
      lines.length +
      ", column " +
      (lines[lines.length - 1].length + 1)
    : "";
  const shell = shellSource(source);
  const reason =
    findings[0]?.reason ??
    (shell
      ? "Next.js build files are referenced. The pasted HTML alone cannot reproduce the application."
      : message);
  const fix =
    findings[0]?.fix ??
    (shell
      ? "Supply the original components or a self-contained export. Adapt only if you want the static markup."
      : html
        ? "Replace scripts and external dependencies with supported native components. Review any removed behaviour."
        : syntax
          ? "Check the preceding value, commas, quotes and closing brackets. Paste the complete JSON and validate again."
          : "Correct the reported package rule using the current SDK instructions and validate again.");
  const kind = shell
    ? "Next.js page"
    : html
      ? "HTML conversion"
      : syntax
        ? "JSON syntax"
        : "Package validation";
  return {
    kind,
    findings: findings.map((issue) => ({ ...issue, at: issue.at + prefix })),
    limitations,
    suggestion: html
      ? undefined
      : suggestRepair(source, syntax ? offset : undefined, findings),
    reason,
    fix,
    at,
    location,
    repair: [
      kind,
      location,
      ...limitations,
      ...findings.slice(0, 10).map((item) => item.reason + " " + item.fix),
      fix,
      "Apply the BringMyWeb SDK rules to the source I supply separately. Preserve editable fields and report any incompatible behaviour before converting.",
    ]
      .filter(Boolean)
      .join("\n"),
  };
}
