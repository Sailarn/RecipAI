import type { BrowserContext } from "@playwright/test";

const NO_BACKDROP_BLUR =
  "*{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}";

// WebKit on Linux (CI, and the Playwright Docker image) has no GPU and draws
// backdrop-filter in software. The frosted-glass bars cost seconds per frame,
// so on the edit form no frame is drawn at all and every click waits forever
// for the element to be "stable". A real iPhone draws them on the GPU, and no
// test checks the blur, so WebKit runs without it.
export async function withoutBackdropBlur(
  context: BrowserContext,
  browserName: string,
): Promise<void> {
  if (browserName !== "webkit") return;
  await context.addInitScript((css) => {
    document.addEventListener("DOMContentLoaded", () => {
      const style = document.createElement("style");
      style.textContent = css;
      document.head.append(style);
    });
  }, NO_BACKDROP_BLUR);
}
