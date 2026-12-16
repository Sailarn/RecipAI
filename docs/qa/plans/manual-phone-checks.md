# Manual Checks on a Phone

## Overview

Step-by-step scripts for three manual cases from [Test Cases](../test-cases.md): TC-06, TC-33 and TC-81. They stay manual because they run through services the e2e suite can't drive: Safari's Home Screen install, Google's sign-in (which blocks automated logins and must never see a test script's password) and the Telegram bot. The automated suite signs in with seeded test accounts instead.

Run them on a real phone against production (https://recip-ai-wine.vercel.app) before a release that touches the area. TC-06 also covers Android; only the iPhone install is scripted here. Use your own account, never a stranger's data. Write down the date, the app version (Profile shows it) and the phone and OS; if a step fails, open a [GitHub issue](https://github.com/Sailarn/RecipAI/issues/new?template=bug_report.md) with a screenshot.

## Scenarios

### 1. TC-06 Install the app on iPhone and open it from the Home Screen

**Device:** iPhone, Safari.

**Steps:**
  1. Open https://recip-ai-wine.vercel.app in Safari.
    - expect: the recipe list opens
  2. Tap Safari's Share button, scroll down and tap "Add to Home Screen", then tap "Add" in the top right corner. (The app's own "Add to Home Screen" sheet shows the same three steps.)
    - expect: a RecipAI icon appears on the Home Screen, with the app's icon, not a page screenshot
  3. Tap the icon.
    - expect: the app opens full screen, with no Safari address bar or toolbar
    - expect: it opens on the recipe list
  4. Close the app from the app switcher and open it again.
    - expect: it opens full screen again, still signed in if you were signed in before

### 2. TC-33 Sign in with Google, and link Google to an existing account

**Device:** iPhone, the installed app from scenario 1 and Safari. You need a Google account.

**Steps:**
  1. Signed out, open the sign-in screen and tap "Continue with Google".
    - expect: Google's own sign-in or account picker opens (in the installed app it may first ask you to open the link in Safari, where you are signed in to Google)
  2. Pick your account and approve.
    - expect: you come back to RecipAI signed in, and your recipes load
  3. Sign out, then sign in with a different method you already use (Telegram or a passkey). In Profile, link Google.
    - expect: "Google account linked. Return to RecipAI."
  4. Sign out and sign in with "Continue with Google".
    - expect: you land in the same account as in step 3, with the same recipes
  5. Negative: try to link a Google account that already has its own RecipAI account.
    - expect: a message starting "Couldn't link Google" that says it may already be a separate RecipAI account and to sign in with it directly instead

### 3. TC-81 Send a link to the Telegram bot

**Device:** phone with Telegram. Your RecipAI account must be linked to Telegram.

**Cost:** a link that isn't parsed yet runs a live AI parse, which uses AI provider quota (mostly the free tier). Send one link per run.

**Steps:**
  1. Open the RecipAI bot in Telegram and send /start.
    - expect: "👋 Hi <your name>! Send me any recipe URL or supported social post and I'll save it to your RecipAI account." followed by a hint about /parse_text
  2. Send a recipe page URL.
    - expect: "⏳ Parsing recipe from:" with the URL and "I'll let you know when it's ready."
  3. Wait for the parse to finish (usually under a minute).
    - expect: the bot sends the saved recipe in the chat
  4. Open RecipAI.
    - expect: the recipe is in your list (the list may briefly show "1 new recipe" while it syncs)
  5. Negative: send a message that isn't a link, for example "hello".
    - expect: "Send me a recipe URL or supported social post link and I'll parse it for you."

## Results

Not run yet. Each run adds a row here: date, app version, phone and OS, scenario, pass or fail, and a bug id for a failure.

| Date | Version | Phone and OS | Scenario | Result | Bug |
|---|---|---|---|---|---|
