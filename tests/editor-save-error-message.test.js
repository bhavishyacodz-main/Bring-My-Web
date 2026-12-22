import { describe, expect, it } from "vitest";
import { getEditorSaveFailureMessage } from "../src/site-studio/editor/save-error-message.js";

describe("editor save failure copy", () => {
  it("does not append a second recovery warning when the API already includes one", () => {
    expect(getEditorSaveFailureMessage(
      new Error("The draft could not be saved. Your edits are still in this editor. Please retry."),
      true,
    )).toBe("The draft could not be saved. Your edits are still in this editor. Please retry.");
  });

  it("keeps the recovery warning for older error sources that omit it", () => {
    expect(getEditorSaveFailureMessage(new Error("Network unavailable."), true))
      .toBe("Network unavailable. Your edits are still in this editor. Try saving again.");
  });

  it("does not add BioStudio recovery copy to other editor modes", () => {
    expect(getEditorSaveFailureMessage(new Error("Network unavailable."), false))
      .toBe("Network unavailable.");
  });

  it("uses a safe fallback for non-Error rejections", () => {
    expect(getEditorSaveFailureMessage(null, true))
      .toBe("Could not save your changes. Your edits are still in this editor. Try saving again.");
  });
});
