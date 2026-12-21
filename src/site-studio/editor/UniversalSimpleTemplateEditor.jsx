import React from "react";
import SchemaDrivenTemplateEditor from "./SchemaDrivenTemplateEditor.jsx";

/**
 * The single Simple Editing entry point for every schema-backed Site Studio
 * template. Template differences come from validated document schemas only.
 * The editing interface and available editing actions stay identical.
 */
export default function UniversalSimpleTemplateEditor(props) {
  return <SchemaDrivenTemplateEditor {...props} />;
}