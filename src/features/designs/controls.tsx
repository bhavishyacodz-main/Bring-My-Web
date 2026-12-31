"use client";
import { useState } from "react";
import {
  layouts,
  menuLayouts,
  palettes,
  withDishIds,
  type MenuDesign,
  type Package,
} from "./package";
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
  photos,
}: {
  spec: Package;
  change: (p: Package) => void;
  photos?: {
    urls: Record<string, string>;
    ids: string[];
    busy: boolean;
    upload: (id: string, file: File) => void;
    remove: (id: string) => void;
  };
}) {
  const [query, setQuery] = useState("");
  const [activeItem, setActiveItem] = useState<string | null>(null);
  const a = spec.profile,
    m = spec.menu ? withDishIds(spec.menu) : undefined;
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
  const design: MenuDesign = m.design ?? { layout: "list" };
  const style = (patch: Partial<MenuDesign>) =>
    change({ ...spec, menu: { ...m, design: { ...design, ...patch } } });
  return (
    <div className="bm-controls">
      <details className="bm-menu-settings">
        <summary>Menu appearance</summary>
        <label>
          Card layout
          <select
            value={design.layout}
            onChange={(e) =>
              style({ layout: e.target.value as MenuDesign["layout"] })
            }
          >
            {menuLayouts.map((layout) => (
              <option key={layout} value={layout}>
                {layout === "grid"
                  ? "Photo grid"
                  : layout === "compact"
                    ? "Compact list"
                    : "Classic list"}
              </option>
            ))}
          </select>
        </label>
        {spec.colorPalettes ? (
          <small>Menu colours follow your website palette.</small>
        ) : (
          <>
            <label>
              Button colour
              <input
                type="color"
                value={
                  design.accent ??
                  palettes[spec.theme as keyof typeof palettes][0]
                }
                onChange={(e) => style({ accent: e.target.value })}
              />
            </label>
            <label>
              Card colour
              <input
                type="color"
                value={design.surface ?? "#ffffff"}
                onChange={(e) => style({ surface: e.target.value })}
              />
            </label>
          </>
        )}
        <label>
          Rounded corners
          <input
            type="range"
            min="0"
            max="32"
            value={design.radius ?? 16}
            onChange={(e) => style({ radius: Number(e.target.value) })}
          />
        </label>
        <label>
          <input
            type="checkbox"
            checked={!!design.initialOpen}
            onChange={(e) => style({ initialOpen: e.target.checked })}
          />
          Show menu immediately
        </label>
        <label>
          <input
            type="checkbox"
            checked={!!design.categoryFilter}
            onChange={(e) => style({ categoryFilter: e.target.checked })}
          />
          Category filters
        </label>
      </details>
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
      <label>
        Find an item
        <input
          type="search"
          placeholder="Search by name or category"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActiveItem(null);
          }}
        />
      </label>
      {query.trim() &&
        !activeItem &&
        !m.items.some((item) =>
          [item.name, item.category].some((v) =>
            v.toLowerCase().includes(query.trim().toLowerCase()),
          ),
        ) && <p>No matching items.</p>}
      {m.items.map((item, i) => {
        if (
          query.trim() &&
          activeItem !== item.id &&
          ![item.name, item.category].some((v) =>
            v.toLowerCase().includes(query.trim().toLowerCase()),
          )
        )
          return null;
        const update = (patch: Partial<typeof item>) =>
          set(m.items.map((o, j) => (i === j ? { ...item, ...patch } : o)));
        return (
          <details
            key={item.id}
            onToggle={(e) => {
              if (e.currentTarget.open) setActiveItem(item.id ?? null);
              else setActiveItem((old) => (old === item.id ? null : old));
            }}
          >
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
            {field("Badge (optional)", item.badge ?? "", 32, (badge) =>
              update({ badge }),
            )}
            {photos && item.id && (
              <div className="bm-dish-editor-photo">
                {(photos.urls[item.id] || item.defaultImageUrl) && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photos.urls[item.id] || item.defaultImageUrl} alt={item.name + " photo"} referrerPolicy="no-referrer" />
                )}
                <label>
                  Product photo (optional)
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={photos.busy}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (file) photos.upload(item.id!, file);
                    }}
                  />
                </label>
                {photos.ids.includes(item.id) && (
                  <button
                    type="button"
                    disabled={photos.busy}
                    onClick={() => photos.remove(item.id!)}
                  >
                    {item.defaultImageUrl ? "Restore default photo" : "Remove product photo"}
                  </button>
                )}
              </div>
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
            <details><summary>Sizes, variants & add-ons</summary>
              {(["variants","addOns"] as const).map(key=><fieldset key={key}><legend>{key==="variants"?"Variants (full price)":"Add-ons (extra price)"}</legend>
                {(item[key]??[]).map((option,j)=><div key={j}>
                  <label>Option name<input value={option.name} maxLength={48} onChange={e=>{const name=e.target.value;if(name.trim()&&!(item[key]??[]).some((o,i)=>i!==j&&o.name.trim().toLowerCase()===name.trim().toLowerCase()))update({[key]:item[key]!.map((o,i)=>i===j?{...o,name}:o)})}}/></label>
                  <label>Price (₹)<input type="number" min={key==="variants"?1:0} max="100000" value={option.price} onChange={e=>update({[key]:item[key]!.map((o,i)=>i===j?{...o,price:Math.min(100000,Math.max(key==="variants"?1:0,Math.floor(Number(e.target.value))))}:o)})}/></label>
                  <button type="button" onClick={()=>update({[key]:item[key]!.filter((_,i)=>i!==j)})}>Remove option</button>
                </div>)}
                {(item[key]?.length??0)<8&&<button type="button" onClick={()=>{let n=(item[key]?.length??0)+1;while(item[key]?.some(o=>o.name==="Option "+n))n++;update({[key]:[...(item[key]??[]),{name:"Option "+n,price:key==="variants"?Math.max(1,item.price):0}]})}}>Add {key==="variants"?"variant":"add-on"}</button>}
              </fieldset>)}
            </details>
            {!query.trim() && order(m.items, i, set, 1)}
          </details>
        );
      })}
      <button
        type="button"
        disabled={m.items.length >= 80}
        onClick={() => {
          setQuery("");
          set([
            ...m.items,
            {
              id:
                "item-" +
                Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
                  n.toString(16).padStart(2, "0"),
                ).join(""),
              category: m.items.at(-1)?.category ?? "",
              name: "",
              price: 0,
              description: "",
              available: true,
            },
          ]);
        }}
      >
        Add item
      </button>
    </div>
  );
}
