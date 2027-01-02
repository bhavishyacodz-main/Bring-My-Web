import { layoutAttributes, styles, tags } from "./layout";
import { MAX_PACKAGE_BYTES } from "./limits";
import { validatedStudioPackage } from "./validate-draft";

export type Finding = {
  at: number;
  path: string;
  reason: string;
  fix: string;
  replacement?: string;
  end?: number;
};
type Edit = { at: number; end: number; replacement: string; label: string };

// Only scan after JSON.parse succeeds. Keep exact offsets, including escaped keys,
// instead of guessing the location by searching for repeated text.
export function inspectSource(source: string) {
  const issues: Finding[] = [];
  const token = /"(?:[^"\\]|\\.)*"|[^\s{}[\],:]+|[{}[\],:]/g;
  function next() {
    const m = token.exec(source);
    if (!m) throw Error("Incomplete JSON value.");
    return { raw: m[0], at: m.index, end: token.lastIndex };
  }
  function read(path: string, depth: number) {
    if (issues.length > 100)
      throw Error(
        "More than 100 import problems. Check duplicate keys and SDK element names.",
      );
    if (depth > 80)
      throw Error("Simplify deeply nested JSON before importing.");
    const value = next();
    if (value.raw === "[") {
      let index = 0;
      const first = token.lastIndex;
      if (next().raw === "]") return;
      token.lastIndex = first;
      do {
        read(path + "[" + index++ + "]", depth + 1);
      } while (next().raw === ",");
    } else if (value.raw === "{") {
      const seen = new Set<string>();
      let key = next();
      while (key.raw !== "}") {
        const name: string = JSON.parse(key.raw);
        const child =
          path +
          (/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(name)
            ? "." + name.slice(0, 80)
            : "[" + JSON.stringify(name.slice(0, 80)) + "]");
        next();
        if (seen.has(name))
          issues.push({
            at: key.at,
            path: child,
            reason:
              "Duplicate JSON key. The last value would overwrite the earlier one.",
            fix: "Choose which value to keep and remove the duplicate key.",
          });
        seen.add(name);
        const start = token.lastIndex;
        read(child, depth + 1);
        const layout =
          /^\$(?:\.pages\[\d+\])?\.layout(?:\.children\[\d+\])*$/.test(path);
        if (layout && !layoutAttributes.includes(name)) {
          issues.push({
            at: key.at,
            path: child,
            reason: "Unsupported layout attribute.",
            fix: /^on/i.test(name)
              ? "Inline JavaScript cannot run in SDK layouts. Use native links or interactive widgets."
              : "Use the SDK attribute list. Move supported CSS properties into style.",
          });
        }
        if (layout && name === "tag") {
          const raw = source.slice(start, token.lastIndex);
          if (!tags.includes(JSON.parse(raw)))
            issues.push({
              at: start + raw.length - raw.trimStart().length,
              path: child,
              reason: "Unsupported layout tag.",
              fix: "Choose a supported SDK element. Use a photo slot for images or a native widget for interactions.",
            });
        }
        if (
          /^\$(?:\.pages\[\d+\])?\.layout(?:\.children\[\d+\])*(?:\.responsive\[\d+\])?\.style$/.test(
            path,
          ) &&
          !styles.includes(name)
        ) {
          const camel = name.replace(/-([a-z])/g, (_, c: string) =>
            c.toUpperCase(),
          );
          const supported = styles.includes(camel);
          issues.push({
            at: key.at,
            end: key.end,
            path: child,
            reason: "Unsupported style property.",
            fix: supported
              ? "Use " + camel + " in SDK JSON."
              : "Use a supported SDK style or redesign this effect.",
            replacement: supported ? JSON.stringify(camel) : undefined,
          });
        }
        if (next().raw === "}") break;
        key = next();
      }
    }
  }
  read("$", 0);
  return issues.sort((a, b) => a.at - b.at);
}

function syntaxEdits(source: string, offset: number) {
  const edits: Edit[] = [];
  const left = source.slice(0, offset).trimEnd();
  const last = left.at(-1);
  const right = source[offset];
  if (last === "," && (right === "]" || right === "}"))
    edits.push({
      at: left.length - 1,
      end: left.length,
      replacement: "",
      label: "Remove trailing comma",
    });
  if (right === "]" || right === "}") {
    edits.push({
      at: offset,
      end: offset + 1,
      replacement: "",
      label: "Remove extra closing bracket",
    });
    const other = right === "]" ? "}" : "]";
    edits.push({
      at: offset,
      end: offset + 1,
      replacement: other,
      label: "Correct closing bracket",
    });
    edits.push({
      at: offset,
      end: offset,
      replacement: other,
      label: "Insert missing closing bracket",
    });
  }
  if (offset === source.length) {
    for (const replacement of ["}", "]"])
      edits.push({
        at: offset,
        end: offset,
        replacement,
        label: "Close final container",
      });
  } else if (right === '"' || right === "{" || right === "[") {
    edits.push({
      at: offset,
      end: offset,
      replacement: ",",
      label: "Insert missing comma",
    });
    if (last === '"')
      edits.push({
        at: offset,
        end: offset,
        replacement: ":",
        label: "Insert missing colon",
      });
  }
  return edits;
}

export function suggestRepair(
  source: string,
  offset?: number,
  findings: Finding[] = [],
) {
  if (source.length > MAX_PACKAGE_BYTES) return;
  const field = findings[0];
  const edits =
    field?.replacement && field.end !== undefined
      ? [
          {
            at: field.at,
            end: field.end,
            replacement: field.replacement,
            label: field.fix,
          },
        ]
      : offset !== undefined && !findings.length
        ? syntaxEdits(source, offset)
        : [];
  const results = [];
  for (const edit of edits) {
    const { at, end, replacement } = edit;
    const fixed = source.slice(0, at) + replacement + source.slice(end);
    try {
      const value = JSON.parse(fixed);
      if (inspectSource(fixed).length) continue;
      validatedStudioPackage(value);
      results.push({
        ...edit,
        fixed,
        removed: source.slice(at, end),
        left: source.slice(Math.max(0, at - 40), at),
        right: source.slice(end, end + 40),
      });
    } catch {
      continue;
    }
  }
  return results.length === 1 ? results[0] : undefined;
}
