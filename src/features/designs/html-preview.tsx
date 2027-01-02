import { analyzeHTML } from "./analyze-html";
import { useLayoutEffect, useRef, useState } from "react";
import {
  previewDocument,
  previewProblem,
  readPreviewEvent,
} from "./preview-document";

export function HtmlPreview({
  source,
  showLine,
  converted,
}: {
  source: string;
  showLine?: (line: number) => void;
  converted: boolean;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [run, setRun] = useState(0);
  const [width, setWidth] = useState(0);
  const [events, setEvents] = useState<{ text: string; line: number }[]>([]);
  const [documentText, setDocumentText] = useState("");
  const [analysis, setAnalysis] = useState<{source:string; result:ReturnType<typeof analyzeHTML>}>();
  const [error, setError] = useState("");
  const result = analysis?.source === source ? analysis.result : undefined;
  const problem = previewProblem(source);

  useLayoutEffect(() => {
    if (!run) return;
    let budget = 24;
    function receive(event: MessageEvent) {
      if (
        !frame.current ||
        event.source !== frame.current.contentWindow ||
        event.origin !== "null" ||
        budget <= 0
      )
        return;
      const label = readPreviewEvent(event.data);
      if (!label) return;
      budget--;
      setEvents((old) =>
        old.some((item) => item.text === label.text) ? old : [...old, label],
      );
    }
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [run]);

  function start() {
    setEvents([]);
    setDocumentText(previewDocument(source));
    setRun((n) => n + 1);
    if (!modal.current?.open) modal.current?.showModal();
  }
  function stop() {
    setRun(0);
    setDocumentText("");
    setEvents([]);
    modal.current?.close();
  }
  return (
    <div className="bm-html-lab">
      <strong>
        {converted ? "Preview original HTML" : "Interactive HTML preview"}
      </strong>
      {problem ? (
        <p>{problem}</p>
      ) : (
        <>
          {converted && (
            <p>
              This runs the original file without edits made to the converted
              package.
            </p>
          )}
          <p>
            Run only code you trust. Inline CSS and JavaScript run in a sandbox.
            External libraries, online services, form submissions and downloads
            are restricted. Never enter credentials or private data.
          </p>
          <button type="button" onClick={() => {
            setError("");
            try { setAnalysis({ source, result: analyzeHTML(source) }); }
            catch (problem) { setError((problem as Error).message); }
          }}>Analyze editable content</button>
          {error && <p role="alert">{error}</p>}
          {result && <details open>
            <summary>Content candidates · review before converting</summary>
            <p>These are source hints. Check converted controls and interactions separately.</p>
            <p>{result.detected.map(([name, count]) => name + " (" + count + ")").join(" · ")}</p>
            {result.issues.slice(0,20).map((issue,i) => <p key={i}>{issue}</p>)}
            {result.issues.length > 20 && <p>{result.issues.length - 20} more issues</p>}
            {!result.issues.length && <p>{result.fields.length} explicit text fields. Use Map editable text after conversion to review other text.</p>}
          </details>}
          <button type="button" className="bm-primary" onClick={start}>
            Run HTML preview
          </button>
          <small>
            Local preview only. To save or publish, use an SDK package.
          </small>
        </>
      )}
      <dialog
        aria-label="Interactive HTML preview"
        ref={modal}
        onCancel={stop}
        onClose={() => {
          if (modal.current?.open) return;
          setRun(0);
          setDocumentText("");
        }}
      >
        <header>
          <strong>HTML preview</strong>
          <button type="button" onClick={start}>
            Restart
          </button>
          <button type="button" className="bm-primary" onClick={stop}>
            Stop
          </button>
        </header>
        <div className="bm-lab-sizes" role="group" aria-label="Preview width">
          {[0, 320, 390, 768].map((w) => (
            <button
              type="button"
              key={w}
              aria-pressed={width === w}
              onClick={() => setWidth(w)}
            >
              {w ? w + " px" : "Fit"}
            </button>
          ))}
        </div>
        <div className="bm-lab-stage">
          {run > 0 && (
            <iframe
              key={run}
              ref={frame}
              title="Standalone HTML test"
              sandbox="allow-scripts"
              referrerPolicy="no-referrer"
              allow="camera 'none'; microphone 'none'; geolocation 'none'; payment 'none'; clipboard-read 'none'; clipboard-write 'none'; fullscreen 'none'; display-capture 'none'"
              srcDoc={documentText}
              style={{ width: width || "100%" }}
            />
          )}
        </div>
        <footer aria-live="polite">
          {events.length
            ? events.map(({ text, line }) => {
                return (
                  <div key={text}>
                    {text}{" "}
                    {showLine && line > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          stop();
                          showLine(line);
                        }}
                      >
                        Show in source
                      </button>
                    )}
                  </div>
                );
              })
            : "Opening sandbox…"}
        </footer>
      </dialog>
    </div>
  );
}
