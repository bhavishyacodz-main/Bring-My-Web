"use client";

import { useEffect, useId, useRef, useState } from "react";
import CreateSiteForm from "./create-site-form";

export default function CreateSiteDialog({
  templateId,
  templateName,
  accountScope,
  nextPath,
  initialName,
}: {
  templateId: string;
  templateName: string;
  accountScope: string;
  nextPath: string;
  initialName?: string;
}) {
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <>
      <button ref={triggerRef} className="primary-button" type="button" aria-haspopup="dialog" aria-label={"Edit for free — " + templateName} onClick={() => setOpen(true)}>Edit for free</button>
      <dialog
        ref={dialogRef}
        className="customer-create-dialog"
        aria-labelledby={titleId}
        onClose={() => {
          setOpen(false);
          window.requestAnimationFrame(() => triggerRef.current?.focus());
        }}
      >
        <div className="customer-create-dialog-heading">
          <div>
            <p className="template-dev-meta">Selected template</p>
            <p className="customer-create-template-name">{templateName}</p>
            <h2 id={titleId}>Name your site</h2>
          </div>
          <button className="secondary-button" type="button" onClick={() => setOpen(false)} aria-label="Close create website dialog">×</button>
        </div>
        <CreateSiteForm
          templateId={templateId}
          templateName={templateName}
          accountScope={accountScope}
          nextPath={nextPath}
          initialName={initialName}
        />
      </dialog>
    </>
  );
}
