import { describe, expect, it } from "vitest";
import { localeValues, unknownQuotes } from "../check-doc-quotes";

const VALUES = localeValues({
  recipe: { notFound: "Recipe not found", undo: "Undo" },
  share: { returning: "Returning automatically in {seconds}s" },
  apostrophe: "This recipe isn\u2019t on this device",
  menu: "Search recipes\u2026",
});

describe("unknownQuotes", () => {
  it("accepts quoted text that is in the locale file", () => {
    expect(
      unknownQuotes('Tap "Undo" and see "Recipe not found".', VALUES),
    ).toEqual([]);
  });

  it("reports quoted text that is not", () => {
    expect(unknownQuotes('Tap "Undo delete".', VALUES)).toEqual([
      "Undo delete",
    ]);
  });

  it("matches a placeholder against any text", () => {
    expect(unknownQuotes('"Returning automatically in Ns"', VALUES)).toEqual(
      [],
    );
  });

  it("ignores apostrophe and ellipsis style", () => {
    const markdown = `"This recipe isn't on this device", "Search recipes..."`;

    expect(unknownQuotes(markdown, VALUES)).toEqual([]);
  });

  it("checks each side of a slash", () => {
    expect(unknownQuotes('"Undo / Recipe not found"', VALUES)).toEqual([]);
    expect(unknownQuotes('"Undo / Redo"', VALUES)).toEqual(["Undo / Redo"]);
  });

  it("skips lowercase prose quotes and exempt text", () => {
    const markdown = 'a "regression test" for "Smoke data"';

    expect(unknownQuotes(markdown, VALUES, new Set(["Smoke data"]))).toEqual(
      [],
    );
  });
});
