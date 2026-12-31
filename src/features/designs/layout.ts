import { validateAnimation, type Animation } from "./sdk-motion";
export type Block = {
  tag: string;
  style?: Record<string, string>;
  label?: string;
  group?: string;
  editable?: boolean;
  required?: boolean;
  animation?: Animation;
  motion?: "fade" | "rise";
  responsive?: { maxWidth: number; style: Record<string, string> }[];
  text?: string;
  children?: Block[];
};
export const tags =
  "div header footer main article section aside h1 h2 h3 h4 p small strong b em span ul ol li blockquote details summary br hr cover registration rsvp menu".split(
    " ",
  );
export const styles =
  "display flex flexDirection flexWrap flexBasis flexGrow justifyContent alignItems alignSelf gap rowGap columnGap gridTemplateColumns gridColumn padding paddingLeft paddingRight paddingTop paddingBottom margin marginTop marginBottom marginLeft marginRight width minWidth maxWidth height minHeight maxHeight color background backgroundColor fontFamily fontSize fontStyle fontWeight letterSpacing lineHeight textAlign textTransform textDecoration border borderBottom borderLeft borderRight borderTop borderRadius boxShadow aspectRatio fontVariant fontStretch whiteSpace columnCount textUnderlineOffset gridTemplateRows flexShrink objectFit justifyItems placeItems".split(
    " ",
  );
export function inspectLayout(root: Block) {
  let count = 0,
    forms = 0,
    covers = 0;
  const fields: Block[] = [];
  const colors: { node: Block; key: string }[] = [];
  function walk(node: Block, depth: number) {
    if (
      !node ||
      typeof node !== "object" ||
      Array.isArray(node) ||
      ++count > 150 ||
      depth > 12
    )
      throw Error("Use up to 150 elements, nested at most 12 levels.");
    if (
      !tags.includes(node.tag) ||
      Object.keys(node).some(
        (k) =>
          ![
            "tag",
            "style",
            "text",
            "label",
            "children",
            "motion",
            "group",
            "editable",
            "required",
            "animation",
            "responsive",
          ].includes(k),
      )
    )
      throw Error("Unsupported layout element or attribute: " + node.tag);
    if (
      node.motion !== undefined &&
      node.motion !== "fade" &&
      node.motion !== "rise"
    )
      throw Error("Invalid motion effect.");
    if (node.animation !== undefined) {
      if (
        node.motion !== undefined ||
        ["registration", "rsvp", "menu", "cover", "br", "hr"].includes(node.tag)
      )
        throw Error("Use animation on ordinary layout blocks, without motion.");
      validateAnimation(node.animation);
    }
    if (
      node.group !== undefined &&
      (typeof node.group !== "string" ||
        !node.group.trim() ||
        node.group.length > 40 ||
        /[<>]/.test(node.group))
    )
      throw Error("Editor group must be plain text up to 40 characters.");
    if (
      node.editable !== undefined &&
      (typeof node.editable !== "boolean" || node.text === undefined)
    )
      throw Error("Editable flag is only supported on text.");
    if (
      node.required !== undefined &&
      (typeof node.required !== "boolean" ||
        node.text === undefined ||
        node.editable === false)
    )
      throw Error("Required flag is only supported on editable text.");
    if (node.style !== undefined) {
      if (
        !node.style ||
        typeof node.style !== "object" ||
        Array.isArray(node.style)
      )
        throw Error("Invalid style object.");
      for (const [key, value] of Object.entries(node.style)) {
        if (
          typeof value === "string" &&
          /^#[0-9a-f]{6}$/i.test(value) &&
          ["background", "backgroundColor", "color"].includes(key)
        )
          colors.push({ node, key });
        if (
          !styles.includes(key) ||
          typeof value !== "string" ||
          value.length > 160 ||
          !/^[a-zA-Z0-9#%.,() '"\-+\/]+$/.test(value) ||
          /url|image|expression|attr|paint|element|repeat\s*\(\s*\d{3,}/i.test(
            value,
          )
        )
          throw Error(
            "Unsupported style: " +
              key +
              ". Use local colours and layout values.",
          );
        for (const fn of value.matchAll(/([a-z-]+)\s*\(/gi))
          if (
            ![
              "rgb",
              "rgba",
              "hsl",
              "hsla",
              "clamp",
              "min",
              "max",
              "calc",
              "linear-gradient",
              "radial-gradient",
              "repeat",
              "minmax",
              "var",
            ].includes(fn[1].toLowerCase())
          )
            throw Error("Unsupported CSS function: " + fn[1]);
        if (/var\s*\(/i.test(value) && !/^var\(--accent\)$/.test(value))
          throw Error("Use only var(--accent).");
      }
    }
    if (node.responsive !== undefined) {
      if (!Array.isArray(node.responsive) || node.responsive.length > 4)
        throw Error("Use up to four responsive widths.");
      const widths = new Set<number>();
      for (const rule of node.responsive) {
        if (
          !rule ||
          typeof rule !== "object" ||
          Object.keys(rule).some((k) => !["maxWidth", "style"].includes(k)) ||
          !Number.isInteger(rule.maxWidth) ||
          rule.maxWidth < 280 ||
          rule.maxWidth > 1600 ||
          widths.has(rule.maxWidth) ||
          !rule.style ||
          typeof rule.style !== "object" ||
          Array.isArray(rule.style)
        )
          throw Error("Invalid responsive rule.");
        widths.add(rule.maxWidth);
        inspectLayout({ tag: "p", text: "validation", style: rule.style });
      }
    }
    if (
      node.label !== undefined &&
      (typeof node.label !== "string" || node.label.length > 60)
    )
      throw Error("Shorten the field label.");
    if (node.children !== undefined && !Array.isArray(node.children))
      throw Error("Children must be a list.");
    if (
      ["registration", "rsvp", "menu", "cover", "br", "hr"].includes(node.tag)
    ) {
      if (node.text !== undefined || node.children?.length)
        throw Error("Use empty slots for cover and forms.");
      if (node.tag === "cover") covers++;
      if (
        node.tag === "registration" ||
        node.tag === "rsvp" ||
        node.tag === "menu"
      )
        forms++;
    }
    if (node.text !== undefined) {
      if (
        typeof node.text !== "string" ||
        node.text.length > 1600 ||
        node.children?.length
      )
        throw Error("Use plain text up to 1600 characters or child elements.");
      if (node.editable !== false) fields.push(node);
    }
    node.children?.forEach((child) => walk(child, depth + 1));
  }
  walk(root, 0);
  if (forms > 1 || covers > 1 || fields.length < 1 || fields.length > 50)
    throw Error("Use 1–50 editable text blocks, up to one form and one cover.");
  return { fields, covers, forms, colors };
}
export function includesTag(node: Block, tag: string): boolean {
  return (
    node.tag === tag ||
    !!node.children?.some((child) => includesTag(child, tag))
  );
}

export function missingLayoutField(root: Block) {
  const field = inspectLayout(root).fields.find(
    (f) => f.required && !f.text?.trim(),
  );
  return field
    ? "Complete " +
        (field.label || "the required text field") +
        " before publishing."
    : "";
}
