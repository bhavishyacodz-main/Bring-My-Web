import type { Block } from "./layout";
import { fieldName } from "./edit-guide";

type Page = { slug: string; title: string; fields: Block[] };

export function contentCheck(pages: Page[]) {
  const required = pages.flatMap((page) =>
    page.fields.flatMap((field, index) =>
      field.required ? [{ page, index, field }] : [],
    ),
  );
  const missing = required.filter((item) => !item.field.text?.trim());
  return {
    total: required.length,
    filled: required.length - missing.length,
    missing,
  };
}

export function ContentCheck({
  pages,
  jump,
}: {
  pages: Page[];
  jump: (slug: string, index: number) => void;
}) {
  const { total, filled, missing } = contentCheck(pages);
  if (!total) return null;
  const next = missing[0];
  return (
    <section className="ix-readiness" aria-label="Required text">
      <div>
        <strong>{next ? "Required text" : "Required text complete"}</strong>
        <span>
          {filled} / {total}
        </span>
      </div>
      <progress aria-label="Required text filled" max={total} value={filled} />
      {next && (
        <button type="button" onClick={() => jump(next.page.slug, next.index)}>
          Add {fieldName(next.field, next.index)}
          {pages.length > 1 ? " · " + next.page.title : ""} →
        </button>
      )}
    </section>
  );
}

export function changedText(pages: Page[], opening: Page[]) {
  const originals = new Map(opening.map((p) => [p.slug, p.fields]));
  return pages.flatMap((page) =>
    page.fields.flatMap((field, index) => {
      const old = originals.get(page.slug)?.[index];
      return old &&
        old.tag === field.tag &&
        old.label === field.label &&
        old.text !== field.text
        ? [{ page, index, field, before: old.text }]
        : [];
    }),
  );
}

export function TextReview({
  pages,
  opening,
  jump,
}: {
  pages: Page[];
  opening: Page[];
  jump: (page: string, index: number) => void;
}) {
  const changes = changedText(pages, opening);
  if (!changes.length) return null;
  return (
    <details className="ix-changes">
      <summary>Text changed this session ({changes.length})</summary>
      {changes.map(({ page, index, field, before }) => (
        <button
          key={page.slug + ":" + index}
          type="button"
          onClick={() => jump(page.slug, index)}
        >
          <strong>
            {[page.title, field.group, fieldName(field, index)]
              .filter(Boolean)
              .join(" · ")}{" "}
            →
          </strong>
          <span>Before · {before || "Empty"}</span>
          <span>Now · {field.text || "Empty"}</span>
        </button>
      ))}
    </details>
  );
}
