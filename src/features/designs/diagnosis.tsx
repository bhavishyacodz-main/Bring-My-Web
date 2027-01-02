import type { importReport } from "./import-report";

export function Diagnosis({
  report,
  show,
  apply,
}: {
  report: ReturnType<typeof importReport>;
  show: (at: number) => void;
  apply: (fixed: string) => void;
}) {
  const { suggestion, findings, at } = report;
  return (
    <section className="bm-diagnosis" aria-label="Import report">
      <strong role="alert">
        {report.kind} {report.location}
      </strong>
      {findings.length > 0 ? (
        findings.map((f, i) => (
          <div key={f.at}>
            <code>{f.path}</code>
            <p>
              {f.reason} {f.fix}
            </p>
            <button type="button" onClick={() => show(f.at)}>
              {i === 0 ? "Show in source" : "Show issue " + (i + 1)}
            </button>
          </div>
        ))
      ) : (
        <>
          <p>{report.reason}</p>
          {report.limitations.length > 0 && (
            <ul>
              {report.limitations.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          )}
          <p>{report.fix}</p>
          {at !== undefined && (
            <button type="button" onClick={() => show(at)}>
              Show in source
            </button>
          )}
        </>
      )}
      {suggestion && (
        <div className="bm-fix">
          <strong>{suggestion.label}</strong>
          <p>Before</p>
          <pre>
            {suggestion.left}
            <del>{suggestion.removed || "▏"}</del>
            {suggestion.right}
          </pre>
          <p>After</p>
          <pre>
            {suggestion.left}
            <ins>{suggestion.replacement || "▏"}</ins>
            {suggestion.right}
          </pre>
          <small>
            This change passes SDK validation. Review the preview before saving.
          </small>
          <button
            type="button"
            className="bm-primary"
            onClick={() => apply(suggestion.fixed)}
          >
            Apply fix and validate
          </button>
        </div>
      )}
      <details>
        <summary>Repair instructions for AI</summary>
        <textarea
          aria-label="Repair instructions"
          rows={5}
          value={report.repair}
          readOnly
          onFocus={(e) => e.target.select()}
        />
      </details>
    </section>
  );
}
