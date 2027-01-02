import { useRef } from "react";
import { ChevronLeft, ChevronRight, Eye, RotateCcw } from "lucide-react";
import { fieldName, fieldSections } from "./edit-guide";
import type { Block } from "./layout";

export function sectionFor(fields: Block[], index: number) {
  const sections = fieldSections(fields);
  const active = Math.max(
    0,
    sections.findIndex((section) =>
      section.items.some((item) => item.i === index),
    ),
  );
  return { sections, active };
}

export function SectionEditor({
  fields,
  original,
  selected,
  select,
  preview,
  edit,
}: {
  fields: Block[];
  original?: Block[];
  selected: number;
  select: (index: number) => void;
  preview: (index: number) => void;
  edit: (index: number, text: string) => void;
}) {
  const top = useRef<HTMLDivElement>(null);
  const { sections, active } = sectionFor(fields, selected);
  const section = sections[active];
  if (!section) return null;
  function move(n: number) {
    select(sections[n].items[0].i);
    requestAnimationFrame(() =>
      top.current?.scrollIntoView({ block: "start" }),
    );
  }
  return (
    <div className="ix-section" ref={top}>
      <div className="ix-section-label" aria-live="polite">
        <strong>
          Section {active + 1} of {sections.length}
        </strong>
        <span>
          {section.items.length}{" "}
          {section.items.length === 1 ? "field" : "fields"}
        </span>
      </div>
      {sections.length > 1 ? (
        <nav aria-label="Text sections">
          <button
            type="button"
            aria-label="Previous section"
            disabled={!active}
            onClick={() => move(active - 1)}
          >
            <ChevronLeft size={18} />
          </button>
          <select
            aria-label="Choose text section"
            value={active}
            onChange={(e) => move(Number(e.target.value))}
          >
            {sections.map(({ name, items }, n) => {
              const missing = items.filter(
                ({ field }) => field.required && !field.text?.trim(),
              ).length;
              return (
                <option key={n} value={n}>
                  {name}
                  {missing ? " · " + missing + " missing" : ""}
                </option>
              );
            })}
          </select>
          <button
            type="button"
            aria-label="Next section"
            disabled={active === sections.length - 1}
            onClick={() => move(active + 1)}
          >
            <ChevronRight size={18} />
          </button>
        </nav>
      ) : (
        <strong>{section.name}</strong>
      )}
      {section.items.map(({ field, i }) => {
        const name = fieldName(field, i);
        const initial = original?.[i];
        const missing = !!field.required && !field.text?.trim();
        const restorable =
          initial &&
          initial.tag === field.tag &&
          initial.label === field.label &&
          initial.text !== undefined &&
          initial.text !== field.text;
        return (
          <div className="ix-entry" key={i}>
            <label>
              <span>
                {name}
                {field.required && (
                  <small>{missing ? "Add text" : "Required"}</small>
                )}
              </span>
              <textarea
                data-field-index={i}
                aria-required={field.required || undefined}
                aria-invalid={missing || undefined}
                maxLength={field.maxLength ?? 1600}
                rows={
                  field.tag === "p" && (field.text?.length ?? 0) > 72 ? 4 : 2
                }
                value={field.text ?? ""}
                onChange={(e) => edit(i, e.target.value)}
              />
            </label>
            <div className="ix-entry-actions">
              <small>{field.text?.length ?? 0} / {field.maxLength ?? 1600}</small>
              {restorable && (
                <button
                  type="button"
                  aria-label={
                    "Restore " +
                    name +
                    " to the value when you opened the editor"
                  }
                  title="Restore opening text"
                  onClick={() => edit(i, initial.text!)}
                >
                  <RotateCcw size={15} />
                  Restore
                </button>
              )}
              <button
                type="button"
                aria-label={"Preview section for " + name}
                onClick={() => preview(i)}
              >
                <Eye size={16} />
                Preview
              </button>
            </div>
          </div>
        );
      })}
      {active + 1 < sections.length && (
        <button
          type="button"
          className="ix-follow"
          onClick={() => move(active + 1)}
        >
          Next · {sections[active + 1].name}
          <ChevronRight size={16} />
        </button>
      )}
    </div>
  );
}
