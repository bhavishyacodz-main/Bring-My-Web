type PageLoadingVariant = "page" | "sites" | "billing" | "enquiries" | "gym" | "editor" | "catalogue" | "settings" | "owner" | "preview" | "fleet";

type PageLoadingProps = {
  title?: string;
  variant?: PageLoadingVariant;
};

function Lines({ count = 2 }: { count?: number }) {
  return <div className="bmw-skeleton-lines" aria-hidden="true">
    {Array.from({ length: count }, (_, index) => <i key={index} />)}
  </div>;
}

function Cards({ count = 3 }: { count?: number }) {
  return <div className="bmw-skeleton-cards" aria-hidden="true">
    {Array.from({ length: count }, (_, index) => <article className="bmw-skeleton-card" key={index}>
      <i className="bmw-skeleton-thumb" />
      <i className="bmw-skeleton-line bmw-skeleton-line--short" />
      <i className="bmw-skeleton-line" />
      <i className="bmw-skeleton-line bmw-skeleton-line--medium" />
    </article>)}
  </div>;
}

function Stats({ count = 4 }: { count?: number }) {
  return <div className="bmw-skeleton-stats" aria-hidden="true">
    {Array.from({ length: count }, (_, index) => <div className="bmw-skeleton-stat" key={index}>
      <i className="bmw-skeleton-line bmw-skeleton-line--short" />
      <i className="bmw-skeleton-amount" />
    </div>)}
  </div>;
}

function TableRows({ count = 5 }: { count?: number }) {
  return <div className="bmw-skeleton-table" aria-hidden="true">
    {Array.from({ length: count }, (_, index) => <div className="bmw-skeleton-table-row" key={index}>
      <i className="bmw-skeleton-avatar" /><i /><i /><i />
    </div>)}
  </div>;
}

export function PageLoading({ title = "Loading page", variant = "page" }: PageLoadingProps) {
  return (
    <main className={`bmw-loading-page bmw-loading-page--${variant}`} role="status" aria-live="polite" aria-busy="true">
      <span className="bmw-loading-announcement">Loading {title}</span>
      {variant === "editor" ? (
        <>
          <div className="bmw-loading-editor-toolbar" aria-hidden="true"><i /><i /><i /><i /><i /></div>
          <div className="bmw-loading-editor-layout" aria-hidden="true">
            <aside><Lines count={5} /></aside><section><i className="bmw-loading-editor-preview" /></section><aside><Lines count={6} /></aside>
          </div>
        </>
      ) : (
        <div className="bmw-loading-content">
          <header className="bmw-loading-heading" aria-hidden="true"><div><i className="bmw-skeleton-line bmw-skeleton-line--eyebrow" /><i className="bmw-skeleton-title" /><i className="bmw-skeleton-line bmw-skeleton-line--subtitle" /></div><i className="bmw-skeleton-control" /></header>
          {variant === "settings" ? <div className="bmw-loading-settings" aria-hidden="true"><section><i className="bmw-skeleton-avatar" /><Lines count={4} /></section><section><Lines count={5} /></section><section><Lines count={3} /></section></div>
            : variant === "owner" ? <><Stats count={4} /><div className="bmw-loading-owner"><section><Lines count={3} /><TableRows count={4} /></section><section><Lines count={4} /><TableRows count={3} /></section></div></>
            : variant === "preview" ? <div className="bmw-loading-site-preview" aria-hidden="true"><header><i /><i /><i /></header><section><i /><i /><i /></section><section><i /><i /></section></div>
            : variant === "fleet" ? <><Stats count={4} /><div className="bmw-skeleton-toolbar" aria-hidden="true"><i /><i /><i /></div><Cards count={4} /><TableRows count={4} /></>
            : variant === "billing" ? <><div className="bmw-skeleton-billing-summary" aria-hidden="true"><div><i className="bmw-skeleton-line bmw-skeleton-line--short" /><i className="bmw-skeleton-amount bmw-skeleton-amount--large" /></div><i className="bmw-skeleton-control" /></div><Cards count={3} /><TableRows count={3} /></>
            : variant === "enquiries" ? <><Stats count={3} /><div className="bmw-skeleton-inbox"><section><Lines count={2} /><TableRows count={5} /></section><section><Lines count={3} /><i className="bmw-skeleton-message" /><i className="bmw-skeleton-message bmw-skeleton-message--short" /></section></div></>
            : variant === "gym" ? <><Stats count={4} /><div className="bmw-skeleton-toolbar" aria-hidden="true"><i /><i /><i /></div><TableRows count={6} /></>
            : variant === "catalogue" ? <><div className="bmw-skeleton-toolbar" aria-hidden="true"><i /><i /><i /></div><Cards count={6} /></>
            : variant === "sites" ? <><div className="bmw-skeleton-toolbar" aria-hidden="true"><i /><i /><i /></div><Cards count={3} /></>
            : <><Stats count={3} /><Cards count={3} /><Lines count={3} /></>}
        </div>
      )}
    </main>
  );
}
