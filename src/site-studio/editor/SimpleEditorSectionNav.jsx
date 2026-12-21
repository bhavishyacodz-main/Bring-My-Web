import React from "react";

export default function SimpleEditorSectionNav({ sections = [] }) {
  const jumpToSection = (type) => (event) => {
    const root = event.currentTarget.closest("[data-simple-editor-root]");
    const target = root?.querySelector(`fieldset[data-editor-section="${type}"]`);
    if (!target) return;
    target.scrollIntoView({ behavior: "smooth", block: "start" });
    target.setAttribute("tabindex", "-1");
    target.focus({ preventScroll: true });
  };

  if (!sections.length) return null;
  return <nav className="ss-simple-nav" aria-label="Jump to an editing section">
    <span className="ss-simple-nav__hint">QUICK EDIT</span>
    <div className="ss-simple-nav__items">
      {sections.map((section) => <button key={section.type} type="button" onClick={jumpToSection(section.type)}>{section.label}</button>)}
    </div>
  </nav>;
}
