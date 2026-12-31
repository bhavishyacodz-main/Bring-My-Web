import { assertPackageSize } from "./limits";
import { parsePackage, seed } from "./package";
import { designFor, instantPackage } from "../templates/instant/model";
import { validateTemplateDocument } from "../templates/validate-template-document";

export function validatedStudioPackage(input: unknown) {
  const spec = parsePackage(input);
  assertPackageSize(spec);
  const result = validateTemplateDocument(
    seed(spec),
    instantPackage(designFor(spec.base)!),
  );
  if (!result.valid)
    throw Error(
      "Draft validation: " +
        result.issues
          .slice(0, 4)
          .map((issue) => issue.path + ": " + issue.message)
          .join("; "),
    );
  return spec;
}
