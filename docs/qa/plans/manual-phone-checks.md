# Manual Checks on a Phone

## Overview

Step-by-step scripts for the manual cases from [Test Cases](../test-cases.md): TC-06, TC-26, TC-27, TC-33, TC-34, TC-80, TC-81 and TC-103. They stay manual because they run through services the e2e suite can't drive: Safari's Home Screen install, Google's and Telegram's sign-in (which block automated logins and must never see a test script's password), the Telegram bot and Mini App, real push notifications, real passkeys (Face ID and iCloud Keychain), and live AI parses (the suite only replays cached parses). The automated suite signs in with seeded test accounts instead.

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

### 4. TC-26 Import a new page with a live AI parse

**Device:** iPhone, the installed app, signed in.

**Cost:** one scrape and one live AI parse (mostly the free tier). Use a recipe page you haven't imported before; a page already parsed is served from the parse cache and tests nothing live.

**Steps:**
  1. Open AI Import, stay on the "URL" tab and paste a recipe page URL.
    - expect: the link shows in the "Recipe URL" field
  2. Tap "Import with AI".
    - expect: "⏳ Parsing in background..." with "Go to recipes" and "Parse another"
  3. Wait for the parse to finish (usually under a minute).
    - expect: a "Saved to your recipes" notification, and the recipe at the top of the list
  4. Open the recipe.
    - expect: a title, an image, ingredients with amounts and steps in order, all matching the page
    - expect: the recipe language matches the page's recipe, not the site's menus
  5. Negative: import a page that isn't a recipe (a site's home page).
    - expect: a failed import in "Import history" with the message starting "No recipe found"

### 5. TC-27 Import from a photo, pasted text and social links

**Device:** iPhone, the installed app, signed in.

**Cost:** one live AI parse per source. Social posts also spend Apify credits, and a video without a transcript uses a Groq transcription. Run only the sources the release touched.

**Steps:**
  1. Photo: on the "Photo" tab tap "Take Photo or Upload", pick a photo of a printed or handwritten recipe, then tap "Parse Recipe".
    - expect: the recipe is saved with the photo's ingredients and steps
  2. Text: on the "Text" tab paste a recipe from a chat or a note, then start the import.
    - expect: the recipe is saved, and the chat text around it is ignored
  3. Social: on the "URL" tab import one public post each from Instagram, TikTok, YouTube and X that has a recipe in its caption or video.
    - expect: each is saved with a title, ingredients, steps and an image (or the placeholder when the image can't be stored)
  4. Negative: import a private or deleted post.
    - expect: a failed import in "Import history" that says the post is private or could not be found

### 6. TC-34 Sign in with Telegram, and open the Telegram Mini App

**Device:** phone with Telegram, and the installed app or Safari. Your RecipAI account must be linked to Telegram.

**Steps:**
  1. Signed out, open the sign-in screen and tap "Continue with Telegram".
    - expect: Telegram's own login opens and asks to confirm in the Telegram app
  2. Confirm in Telegram.
    - expect: you come back to RecipAI signed in to the same account, with your recipes
  3. In Telegram, open the RecipAI bot and tap its menu button to open the Mini App.
    - expect: the app opens inside Telegram already signed in, with no sign-in screen
  4. Open a recipe, then use Telegram's back button.
    - expect: you return to the list inside the Mini App, not out of it
  5. Open a recipe link from the bot (a deep link into the Mini App).
    - expect: the Mini App opens on that recipe, and back lands on the list

### 7. TC-80 Push notification when a parse finishes

**Device:** iPhone, the installed app (iOS shows web push only for an app on the Home Screen), signed in.

**Cost:** one live AI parse.

**Steps:**
  1. In Profile, turn on "Push notifications" and allow notifications when iOS asks.
    - expect: the toggle stays on
  2. Import a recipe link you haven't imported before, then leave the app (go to the Home Screen) right away.
    - expect: within about a minute a RecipAI notification says the recipe is saved or ready
  3. Tap the notification.
    - expect: the app opens on that recipe
  4. Negative: import a page that isn't a recipe and leave the app.
    - expect: a "Recipe parse failed" notification

### 8. TC-103 Add a passkey on iPhone and sign in with it

**Device:** iPhone, the installed app or Safari, signed in with Google or Telegram. iCloud Keychain on (Settings, your name, iCloud, Passwords and Keychain). The e2e suite covers passkeys only with Chrome's virtual authenticator; this is the real Face ID and iCloud Keychain flow.

**Steps:**
  1. In Profile, under "Connected accounts", tap "Connect" on the Passkey row.
    - expect: iOS asks to save a passkey for RecipAI, with Face ID or the passcode
  2. Approve it.
    - expect: the Passkey row shows "Connected" right away, without a reload
  3. Sign out ("Sign out" on your account card at the top of Profile), open the sign-in screen and tap "Continue with Passkey".
    - expect: iOS offers the RecipAI passkey; after Face ID you land on the recipe list, signed in
    - expect: Profile shows the same account and the same recipes as before step 3
  4. Negative: sign out, tap "Continue with Passkey" and cancel the iOS prompt.
    - expect: you stay on the sign-in screen, signed out, and can choose another method (the app shows no message here)
  5. Remove it: the app has no button for this. In iPhone Settings, open Passwords, find the RecipAI passkey and delete it.
  6. Negative: signed out, tap "Continue with Passkey" again.
    - expect: iOS has no RecipAI passkey to offer (it may suggest another device or a security key); cancel, and you stay signed out on the sign-in screen
  7. Sign in another way. In Profile, the Passkey row still shows "Connected": the server keeps the passkey's record even though the phone deleted it.

## Results

Not run yet. Each run adds a row here: date, app version, phone and OS, scenario, pass or fail, and a bug id for a failure.

| Date | Version | Phone and OS | Scenario | Result | Bug |
|---|---|---|---|---|---|
