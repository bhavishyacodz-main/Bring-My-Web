import React from "react";

export default function UniversalFormSection({ section, preview = true }) {
  const p = section?.props || {};
  return (
    <section id={section?.id} className="dimw-section dimw-enquiry" data-section-id={section?.id} data-section-type="universal_form" data-layout-variant={p.layoutVariant || ""}>
      <div className="dimw-form-card dimw-form-card--modern">
        <div className="dimw-form-intro">
          <span className="dimw-eyebrow">CONTACT</span>
          <h2>{p.title || "Get in touch"}</h2>
          <p>{p.description || "Send us a message and we will get back to you."}</p>
        </div>
        <form onSubmit={(event) => event.preventDefault()}>
          <label>{p.nameLabel || "Your name"}<input name="name" autoComplete="off" disabled={preview} /></label>
          <label>{p.emailLabel || "Email"}<input name="email" type="email" autoComplete="off" disabled={preview} /></label>
          <label>{p.messageLabel || "Message"}<textarea name="message" rows={4} disabled={preview} /></label>
          <button className="dimw-button" type="submit" disabled>{p.submitLabel || "Send message"}</button>
          <p className="dimw-form-note">Form preview — submissions are not enabled.</p>
        </form>
      </div>
    </section>
  );
}
