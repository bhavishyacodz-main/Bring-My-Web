"use client";
import { layouts, type Package } from "./package";
import "./modules.css";
function move<T>(list: T[], index: number, by: number) {
  const copy = [...list];
  copy.splice(index + by, 0, ...copy.splice(index, 1));
  return copy;
}
function order<T>(list: T[], i: number, set: (next: T[]) => void, min = 0) {
  return (
    <div className="module-actions">
      <button
        type="button"
        disabled={!i}
        onClick={() => set(move(list, i, -1))}
      >
        Move up
      </button>
      <button
        type="button"
        disabled={i === list.length - 1}
        onClick={() => set(move(list, i, 1))}
      >
        Move down
      </button>
      <button
        type="button"
        disabled={list.length <= min}
        onClick={() => {
          if (confirm("Remove this entry?"))
            set(list.filter((_, j) => i !== j));
        }}
      >
        Remove
      </button>
    </div>
  );
}
function field(
  label: string,
  value: string,
  n: number,
  set: (value: string) => void,
) {
  const props = {
    value,
    maxLength: n,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      set(e.target.value.replace(/[<>\u0000-\u0008]/g, "")),
  };
  return (
    <label>
      {label}
      {n > 180 ? <textarea rows={3} {...props} /> : <input {...props} />}
    </label>
  );
}
export function Controls({
  spec,
  change,
}: {
  spec: Package;
  change: (p: Package) => void;
}) {
  const a = spec.profile,
    m = spec.menu;
  if (a) {
    const sections = a.sections;
    const set = (sections: typeof a.sections) =>
      change({ ...spec, profile: { ...a, sections } });
    return (
      <div className="bm-controls">
        <label>
          Layout
          <select
            value={a.layout}
            onChange={(e) =>
              change({ ...spec, profile: { ...a, layout: e.target.value } })
            }
          >
            {layouts.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </label>
        <label>
          Accent
          <input
            type="color"
            value={a.accent}
            onChange={(e) =>
              change({ ...spec, profile: { ...a, accent: e.target.value } })
            }
          />
        </label>
        <label>
          <input
            type="checkbox"
            checked={a.compact}
            onChange={(e) =>
              change({ ...spec, profile: { ...a, compact: e.target.checked } })
            }
          />{" "}
          Compact spacing
        </label>
        {sections.map((s, i) => {
          const update = (patch: Partial<typeof s>) =>
            set(sections.map((o, j) => (i === j ? { ...s, ...patch } : o)));
          return (
            <details key={i}>
              <summary>
                {s.title || "Untitled section"} · {s.entries.length}
              </summary>
              {field("Section title", s.title, 64, (title) =>
                update({ title }),
              )}
              {order(sections, i, set)}
              {s.entries.map((entry, j) => (
                <fieldset key={j}>
                  <legend>Entry {j + 1}</legend>
                  {(["title", "meta", "body"] as const).map((k, index) => (
                    <div key={k}>
                      {field(
                        ["Heading", "Dates or details", "Description"][index],
                        entry[k],
                        [160, 240, 1600][index],
                        (v) =>
                          update({
                            entries: s.entries.map((x, t) =>
                              t === j ? { ...x, [k]: v } : x,
                            ),
                          }),
                      )}
                    </div>
                  ))}
                  {order(s.entries, j, (entries) => update({ entries }))}
                </fieldset>
              ))}
              <button
                type="button"
                disabled={s.entries.length >= 15}
                onClick={() =>
                  update({
                    entries: [...s.entries, { title: "", meta: "", body: "" }],
                  })
                }
              >
                Add entry
              </button>
            </details>
          );
        })}
        <button
          type="button"
          disabled={sections.length >= 10}
          onClick={() =>
            set([...sections, { title: "New section", entries: [] }])
          }
        >
          Add section
        </button>
      </div>
    );
  }
  if (!m) return null;
  const set = (items: typeof m.items) =>
    change({ ...spec, menu: { ...m, items } });
  return (
    <div className="bm-controls">
      <h3>Ordering options</h3>
      {(["table", "delivery"] as const).map((k) => (
        <label key={k}>
          <input
            type="checkbox"
            disabled={m[k] && !m[k === "table" ? "delivery" : "table"]}
            checked={m[k]}
            onChange={(e) =>
              change({ ...spec, menu: { ...m, [k]: e.target.checked } })
            }
          />
          {k === "table" ? "At a table" : "Home delivery"}
        </label>
      ))}
      {m.items.map((item, i) => {
        const update = (patch: Partial<typeof item>) =>
          set(m.items.map((o, j) => (i === j ? { ...item, ...patch } : o)));
        return (
          <details key={i}>
            <summary>
              {item.name || "New item"} · ₹{item.price}
              {!item.available ? " · Sold out" : ""}
            </summary>
            {field("Category", item.category, 48, (category) =>
              update({ category }),
            )}
            {field("Item", item.name, 80, (name) => update({ name }))}
            {field("Description", item.description, 200, (description) =>
              update({ description }),
            )}
            <label>
              Price in rupees
              <input
                type="number"
                min="1"
                max="100000"
                value={item.price || ""}
                onChange={(e) =>
                  update({
                    price: Math.min(
                      100000,
                      Math.max(0, Math.floor(Number(e.target.value))),
                    ),
                  })
                }
              />
            </label>
            <label>
              <input
                type="checkbox"
                checked={item.available}
                onChange={(e) => update({ available: e.target.checked })}
              />{" "}
              Available
            </label>
            {order(m.items, i, set, 1)}
          </details>
        );
      })}
      <button
        type="button"
        disabled={m.items.length >= 80}
        onClick={() =>
          set([
            ...m.items,
            {
              category: m.items.at(-1)?.category ?? "",
              name: "",
              price: 0,
              description: "",
              available: true,
            },
          ])
        }
      >
        Add item
      </button>
    </div>
  );
}
