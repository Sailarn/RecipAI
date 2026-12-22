import { routes } from "@/lib/routes";
import { expect, test } from "../fixtures";
import {
  findSmallTouchTargets,
  MIN_TOUCH_TARGET,
} from "../support/touch-targets";

const LOCALE = "en";

/**
 * Controls 2 px short of 44, where growing the hit area further needs a
 * layout change (they sit at the edge of a box that has to clip). The test
 * keeps them from shrinking.
 */
const KNOWN_SHORT_BY_A_PIXEL = new Set([
  // The collection tabs, clipped by their horizontal scroll strip.
  "🍴 All",
  "+",
  // The image upload button, clipped by the edit form's overflow.
  "Upload from device",
]);
const NEAR_MIN_TOUCH_TARGET = MIN_TOUCH_TARGET - 2;

test.skip(
  ({ isMobile }) => !isMobile,
  "Touch targets matter on a touch screen",
);

test.describe("touch targets", () => {
  const pages = {
    "the recipe list": () => routes.recipes.list(LOCALE),
    "the recipe page": (id: string) => routes.recipes.detail(LOCALE, id),
    "the edit form": (id: string) => routes.recipes.edit(LOCALE, id),
    "the import page": () => routes.recipes.parse(LOCALE),
    "the pantry": () => routes.pantry(LOCALE),
    "the profile": () => routes.profile(LOCALE),
    "the import history": () => routes.parseHistory(LOCALE),
  };

  for (const [label, href] of Object.entries(pages)) {
    test(`are at least 44x44 on ${label}`, async ({ page, recipes }) => {
      const recipe = await recipes.create();
      await page.goto(href(recipe.id));
      await page.waitForLoadState("networkidle");

      const small = await findSmallTouchTargets(page);
      const nearlySmall = await findSmallTouchTargets(
        page,
        NEAR_MIN_TOUCH_TARGET,
      );

      expect(
        small.filter((target) => !KNOWN_SHORT_BY_A_PIXEL.has(target.name)),
      ).toEqual([]);
      expect(nearlySmall).toEqual([]);
    });
  }
});
