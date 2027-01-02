import { useState } from "react";
import { configurePhoto, photoNodes, configureField, fieldManifest, textNodes } from "./manifest";
import { packageLayouts, pageLayout, replacePageLayout, type Package } from "./package";
import { validatedStudioPackage } from "./validate-draft";

export function FieldMapper({ spec, page, change }: {
  spec: Package; page: string; change: (next: Package) => void;
}) {
  const [path, select] = useState("");
  const [feedback, report] = useState("");
  const layout = pageLayout(spec, page);
  if (!layout) return null;
  const entries = textNodes(layout);
  const current = entries.find(entry => entry.path === path) ?? entries[0];
  if (!current) return null;
  const { node } = current;
  const options = entries.filter(item => item !== current && !item.node.bind && item.node.editable !== false);
  const mode = node.bind ? "linked" : node.editable === false ? "locked" : "editable";
  const source = options.find(item => node.bind && item.node.fieldId === node.bind);
  const manifest = fieldManifest(layout);
  const copies = manifest.fields.find(field => field.targets.includes(current.path))?.targets.length ?? 0;
  const images = photoNodes(layout);
  return <details className="bm-text-group bm-mapping">
    <summary>Map editable text · {manifest.fields.length} fields</summary>
    <p>One field can update several places. Only link text that should always match.</p>
    <label>Text on this page
      <select value={current.path} onChange={e => { select(e.target.value); report(""); }}>
        {entries.map(({ node: item, path }, i) => <option key={path} value={path}>
          {i+1}. {item.text?.slice(0,45) || "Empty"} {item.bind ? "· Linked" : item.editable === false ? "· Locked" : ""}
        </option>)}
      </select>
    </label>
    <form key={JSON.stringify([current.path,mode,node.label,node.group,node.bind,node.maxLength,node.required])}
      onSubmit={event => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const value = (key: string) => String(form.get(key) ?? "");
        try {
          const updated = configureField(layout, current.path, {
            mode: value("mode") as "editable" | "linked" | "locked", source: value("source"),
            label: value("label"), group: value("group"), required: form.has("required"), maxLength: Number(value("limit")),
          });
          const replacement = textNodes(updated).find(item => item.path === current.path)!.node.text;
          if (replacement !== node.text && !confirm("Replace the selected text with “" + replacement + "” and keep them linked?")) return;
          change(validatedStudioPackage(replacePageLayout(spec, page, updated)));
          report("Mapping applied. Save a private version to keep it.");
        } catch (error) { report(error instanceof Error ? error.message : "Check this mapping."); }
      }}>
      <label>Customer control<select name="mode" defaultValue={mode}>
        <option value="editable">Edit separately</option>
        <option value="linked" disabled={!options.length}>Use another field</option>
        <option value="locked">Keep fixed</option>
      </select></label>
      <div className="bm-map-settings">
        <label>Field name<input name="label" defaultValue={node.label} maxLength={60} placeholder="Recipient name" /></label>
        <label>Section<input name="group" defaultValue={node.group} maxLength={40} placeholder="Cover" /></label>
        <label>Character limit<input type="number" name="limit" min={1} max={1600} defaultValue={node.maxLength ?? 1600} /></label>
        <label><input type="checkbox" name="required" defaultChecked={node.required} /> Required before publishing</label>
      </div>
      <label className="bm-map-source">Use the same value as<select name="source" defaultValue={source?.path ?? ""}>
        <option value="">Choose a field</option>
        {options.map(item => <option key={item.path} value={item.path}>{entries.indexOf(item)+1}. {item.node.label} · {item.node.text?.slice(0,40)}</option>)}
      </select></label>
      {copies > 1 && <small>Updates {copies} places on this page.</small>}
      <button type="submit">Apply mapping</button>
    </form>
    {images.length > 1 && <fieldset>
      <legend>Share photos on this page</legend>
      <p>Linked locations use the same default and customer upload. The cover stays separate.</p>
      {images.map(({node: photo, path: location}, i) =>
        <label key={location}>{i+1}. {photo.label || photo.slot || "Photo"}
          <select value={photo.photoRef ?? ""} onChange={event => {
            const source = event.target.value;
            if (source && !confirm("Use the selected photo here and replace the current default?")) return;
            try {
              const used = packageLayouts(spec).flatMap(p => photoNodes(p.layout).map(item => item.node.slot ?? ""));
              const next = configurePhoto(layout, location, source, used);
              change(validatedStudioPackage(replacePageLayout(spec, page, next)));
              report("Photo mapping changed. Save a private version to keep it.");
            } catch (error) { report(error instanceof Error ? error.message : "Check this photo."); }
          }}>
            <option value="">Separate upload</option>
            {images.map((entry,j) => entry.node.slot && entry.node !== photo &&
              <option key={entry.path} value={entry.node.slot}>Use {j+1}. {entry.node.label || entry.node.slot}</option>)}
          </select>
        </label>)}
    </fieldset>}
    <p role="status">{feedback}</p>
    <button type="button" onClick={() => {
      const link = document.createElement("a");
      const file = new Blob([JSON.stringify(manifest, null, 2)], { type: "application/json" });
      link.href = URL.createObjectURL(file);
      link.download = spec.slug + "-" + page + ".fields.json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }}>Download page field map</button>
  </details>;
}
