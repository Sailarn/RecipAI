# Delete and Undo a Recipe (phone layout)

## Application Overview

Tests deleting a saved recipe in RecipAI on the phone layout: opening the seed recipe from the list, the icon-only "Delete" button in the recipe page header, the "Delete Recipe" confirm dialog (Cancel, Escape, Delete), the toast with the Undo button, the toast expiring without Undo, where the app lands after a delete, deleting a recipe opened from a direct link, and opening the link of a deleted recipe.

Seed file: e2e/tests/seed.spec.ts. Browser project: mobile-safari (WebKit, iPhone 15 Pro, viewport 393x659). The app runs on http://localhost:3100. The seed leaves the browser signed in as the phone test account on the English recipe list (/en/recipes) with a freshly created recipe titled "E2E recipe <id>". Only touch that seed recipe. The list may also show leftover "E2E recipe ..." cards from earlier runs; ignore them and always pick the card whose title matches the seed recipe.

Note: the seed recipe is deleted when the test ends (except where Undo restores it), so every scenario starts from a fresh seed and the scenarios can run in any order.

Observed texts and phone layout (copy exactly):
- Recipe list: heading "Recipes" (level 1) under the greeting "Good morning". The bottom navigation (buttons "Recipes", "✨ AI Import", "Profile" and "Open Pantry") is shown on the list at the bottom of the screen (about y=571 to 627).
- Recipe page: the bottom navigation is NOT rendered (no navigation element). The header row at the top holds "Back to recipes" on the left and "Share", "Edit", "Delete" on the right. "Delete" is an icon-only trash button (no visible text, about 35x29 px, top right corner); its accessible name "Delete" comes from aria-label. "Share" is also icon only; "Edit" shows text.
- Confirm dialog (role alertdialog, accessible name "Delete Recipe", description "Are you sure you want to delete this recipe?"): centered on screen (about 320x226 px) over a dimmed, blurred backdrop. The two buttons are stacked full width: "Delete" on top, "Cancel" below it. "Cancel" has focus when the dialog opens. Tapping the backdrop outside the dialog does NOT close it. Escape closes it (only reachable with a hardware keyboard on a phone).
- Toast after delete: "\"<recipe title>\" deleted" (title in double quotes) with a button "Undo", inside the region "Notifications alt+T". On the phone it sits at the TOP of the screen, centered, almost full width (about x=16, y=16, 361x58), covering the "Good morning / Recipes" header of the list. It does not overlap the bottom navigation. It disappears by itself after about 6 to 6.5 seconds.
- Recipe list when the seed recipe was the only recipe: the text "No recipes yet" replaces the cards, and the category chips and "Search recipes..." box are hidden.
- Deleted recipe link: tab title "RecipAI", level 1 heading "Recipe not found", text "It may have been deleted, or the link is wrong.", a "Back to recipes" button and a countdown "Returning automatically in Ns" (observed starting at 4s); it returns to /en/recipes after about 4 to 5 seconds. Before the fix of BUG-12 ([#7](https://github.com/Sailarn/RecipAI/issues/7)) it said "This recipe is private".
- An own recipe has the tab title of the recipe, whether opened by typing its link or from the list card (BUG-11, [#6](https://github.com/Sailarn/RecipAI/issues/6), fixed).

## Test Scenarios

### 1. Delete and Undo (phone)

**Seed:** `e2e/tests/seed.spec.ts`

#### 1.1. TC-12 Cancel keeps the recipe, then Delete removes it

**File:** `e2e/tests/recipe-detail.spec.ts`

**Steps:**
  1. Starting state: fresh seed, signed in on /en/recipes in the mobile-safari project with the seed recipe card visible. Tap the seed recipe card (the card whose heading matches the seed title).
    - expect: The URL becomes /en/recipes/<seed recipe id>
    - expect: A level 1 heading shows the seed recipe title
    - expect: The header shows the buttons "Back to recipes", "Share", "Edit" and "Delete"
    - expect: The "Delete" button is in the top right corner and shows only an icon, no visible text; it is found by role button with name "Delete"
    - expect: The bottom navigation ("Recipes", "✨ AI Import", "Profile", "Open Pantry") is not shown on the recipe page
  2. Tap the header "Delete" button.
    - expect: A dialog with role alertdialog and name "Delete Recipe" opens, centered on the screen and fully inside the 393x659 viewport
    - expect: It shows the text "Are you sure you want to delete this recipe?"
    - expect: It has two stacked full width buttons: "Delete" on top and "Cancel" below
    - expect: "Cancel" has focus
  3. Tap "Cancel".
    - expect: The dialog closes
    - expect: Focus is back on the header "Delete" button (regression test for BUG-13, [#8](https://github.com/Sailarn/RecipAI/issues/8))
    - expect: The URL is still /en/recipes/<seed recipe id>
    - expect: The seed recipe heading is still shown
    - expect: No toast appears
  4. Tap the header "Delete" button again, then tap "Delete" inside the dialog.
    - expect: Within about 1 second the app lands on the recipe list /en/recipes with the heading "Recipes"
    - expect: The bottom navigation is visible again
    - expect: The seed recipe card is no longer in the list (if it was the only recipe, "No recipes yet" is shown)
    - expect: A toast "\"<seed recipe title>\" deleted" with an "Undo" button is shown at the top of the screen

#### 1.2. TC-16 Escape and backdrop tap on the confirm dialog do not delete

**File:** `e2e/tests/recipe-detail.spec.ts`

**Steps:**
  1. Starting state: fresh seed on /en/recipes. Tap the seed recipe card, then tap the header "Delete" button.
    - expect: The "Delete Recipe" dialog is open
  2. Tap the dimmed backdrop above the dialog (for example at x=196, y=100).
    - expect: The dialog stays open (tapping outside does not dismiss it)
    - expect: No toast appears
  3. Press the Escape key (a phone user can only do this with a hardware keyboard).
    - expect: The dialog closes
    - expect: Focus is back on the header "Delete" button
    - expect: The URL is still /en/recipes/<seed recipe id>
    - expect: The seed recipe heading is still shown
    - expect: No toast appears

#### 1.3. TC-13 Undo in the toast restores the recipe

**File:** `e2e/tests/recipe-detail.spec.ts`

**Steps:**
  1. Starting state: fresh seed on /en/recipes. Tap the seed recipe card, tap the header "Delete" button, then tap "Delete" in the dialog.
    - expect: The app lands on /en/recipes
    - expect: The seed recipe card is gone
    - expect: The toast "\"<seed recipe title>\" deleted" with an "Undo" button is shown at the top of the screen, inside the region "Notifications alt+T", above the list header and clear of the bottom navigation
  2. Tap "Undo" in the toast before it disappears.
    - expect: The toast closes
    - expect: The seed recipe card is back in the list (and the category chips and "Search recipes..." box are back if the list had been empty)
    - expect: The URL stays /en/recipes
  3. Reload the page.
    - expect: The seed recipe card is still in the list after the reload

#### 1.4. TC-17 Delete without Undo stays deleted after the toast expires

**File:** `e2e/tests/recipe-detail.spec.ts`

**Steps:**
  1. Starting state: fresh seed on /en/recipes. Tap the seed recipe card, tap the header "Delete" button, then tap "Delete" in the dialog.
    - expect: The toast "\"<seed recipe title>\" deleted" with an "Undo" button is shown
  2. Do not tap anything. Wait until the toast disappears (observed after about 6 to 6.5 seconds; allow up to 10 seconds).
    - expect: The toast is gone
    - expect: The seed recipe card is not in the list
    - expect: The URL is /en/recipes
  3. Reload the page.
    - expect: The seed recipe card is still not in the list

#### 1.5. TC-14 Delete from a direct link lands on the list

**File:** `e2e/tests/recipe-detail.spec.ts`

**Steps:**
  1. Starting state: fresh seed on /en/recipes. Get the seed recipe id (for example open the card once and note the URL), then navigate directly to http://localhost:3100/en/recipes/<seed recipe id> with page.goto, not by tapping the card.
    - expect: The recipe page loads with a level 1 heading showing the seed recipe title
    - expect: The header shows "Back to recipes", "Share", "Edit" and the icon-only "Delete" button
    - expect: No bottom navigation is shown
    - expect: The tab title is the seed recipe title
  2. Tap the header "Delete" button, then tap "Delete" in the "Delete Recipe" dialog.
    - expect: Within about 1 second the app lands on the recipe list /en/recipes with the heading "Recipes" and the tab title "RecipAI"
    - expect: The bottom navigation is visible
    - expect: The seed recipe card is not in the list
    - expect: The toast "\"<seed recipe title>\" deleted" with an "Undo" button is shown at the top

#### 1.6. TC-18 Opening the link of a deleted recipe returns to the list

**File:** `e2e/tests/recipe-detail.spec.ts`

**Steps:**
  1. Starting state: fresh seed on /en/recipes. Open the seed recipe, note its URL, delete it (header "Delete", then "Delete" in the dialog) and wait for the toast to disappear.
    - expect: The seed recipe card is not in the list
  2. Navigate directly to the noted URL /en/recipes/<seed recipe id>.
    - expect: The tab title is "RecipAI"
    - expect: A level 1 heading "Recipe not found" is shown with the text "It may have been deleted, or the link is wrong." (regression test for BUG-12, [#7](https://github.com/Sailarn/RecipAI/issues/7))
    - expect: A "Back to recipes" button and a countdown text matching "Returning automatically in Ns" are shown
    - expect: No bottom navigation is shown
  3. Wait without tapping (allow up to 10 seconds).
    - expect: The app returns to /en/recipes by itself (observed after about 4 to 5 seconds)
    - expect: The tab title is "RecipAI"
    - expect: The seed recipe card is not in the list
