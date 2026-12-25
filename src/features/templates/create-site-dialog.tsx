"use client";

import { useEffect, useRef, useState } from "react";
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
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <>
      <button className="primary-button" type="button" onClick={() => setOpen(true)}>Use template</button>
      <dialog
        ref={dialogRef}
        className="customer-create-dialog"
        aria-labelledby={"create-template-title-" + templateId}
        onClose={() => setOpen(false)}
      >
        <div className="customer-create-dialog-heading">
          <div>
            <p className="template-dev-meta">Free website customization</p>
            <h2 id={"create-template-title-" + templateId}>Create your website</h2>
            <p>Give your {templateName} website a name. You can change it later.</p>
          </div>
          <button className="secondary-button" type="button" onClick={() => setOpen(false)} aria-label="Close create website dialog">Close</button>
        </div>
        <p className="customer-create-dialog-benefit">No payment required to start editing. Your website stays private until you publish.</p>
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
