type PageLoadingProps = {
  title?: string;
  message?: string;
  variant?: "page" | "workspace" | "catalogue";
};

export function PageLoading({
  title = "Loading your page",
  message = "Getting everything ready for you…",
  variant = "page",
}: PageLoadingProps) {
  return (
    <main className={`bmw-page-loading bmw-page-loading--${variant}`} role="status" aria-live="polite" aria-busy="true">
      <div className="bmw-loader-brand" aria-hidden="true">
        <span className="bmw-loader-mark">B</span>
        <span>BringMyWeb</span>
      </div>
      <div className="bmw-loader-orbit" aria-hidden="true">
        <span />
        <span />
        <span />
        <i />
      </div>
      <h1>{title}</h1>
      <p>{message}</p>
      <div className="bmw-loader-progress" aria-hidden="true"><span /></div>
      {variant === "catalogue" ? (
        <div className="bmw-loader-template-grid" aria-hidden="true">
          {[0, 1, 2, 3].map((item) => (
            <div className="bmw-loader-skeleton-card bmw-loader-template-card" key={item}>
              <i className="bmw-loader-skeleton-block bmw-loader-template-preview" />
              <i className="bmw-loader-skeleton-line bmw-loader-skeleton-line--short" />
              <i className="bmw-loader-skeleton-line" />
              <i className="bmw-loader-skeleton-line bmw-loader-skeleton-line--medium" />
              <div className="bmw-loader-template-actions"><i /><i /></div>
            </div>
          ))}
        </div>
      ) : variant === "workspace" ? (
        <div className="bmw-loader-skeleton-grid" aria-hidden="true">
          {[0, 1, 2].map((item) => (
            <div className="bmw-loader-skeleton-card" key={item}>
              <i className="bmw-loader-skeleton-line bmw-loader-skeleton-line--short" />
              <i className="bmw-loader-skeleton-block" />
              <i className="bmw-loader-skeleton-line" />
              <i className="bmw-loader-skeleton-line bmw-loader-skeleton-line--medium" />
            </div>
          ))}
        </div>
      ) : null}
      <span className="bmw-loader-caption">A better website experience is on its way</span>
    </main>
  );
}
