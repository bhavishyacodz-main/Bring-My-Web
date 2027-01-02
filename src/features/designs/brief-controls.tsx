import { levels, tasks, finishes, initialBrief } from "./template-brief";
export function BriefControls({
  value,
  change,
}: {
  value: typeof initialBrief;
  change: (v: typeof initialBrief) => void;
}) {
  return (
    <div className="bm-brief">
      <label>
        Feature level
        <select
          value={value.level}
          onChange={(e) => change({ ...value, level: Number(e.target.value) })}
        >
          {levels.map(([name], i) => (
            <option key={name} value={i}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Task
        <select
          value={value.task}
          onChange={(e) => change({ ...value, task: e.target.value })}
        >
          {tasks.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </label>
      <label>
        Visual style
        <select
          value={value.finish}
          onChange={(e) => change({ ...value, finish: e.target.value })}
        >
          {finishes.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </label>
      <label>
        Design brief
        <textarea
          rows={3}
          maxLength={3000}
          placeholder="Audience, sections, actions and editable details"
          value={value.brief}
          onChange={(e) => change({ ...value, brief: e.target.value })}
        />
      </label>
      <strong role="status">
        {value.level >= 5
          ? "Planning only · Requires custom development"
          : "Output · Importable SDK format, subject to validation"}
      </strong>
    </div>
  );
}
