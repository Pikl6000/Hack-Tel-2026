import { expect, test, type Page } from "@playwright/test";
import { COPY } from "./copy";
import { eventPath, setClock, toasts } from "./helpers";

/**
 * Issue #76: one tap is enough, even when the user taps before the page has hydrated
 * (slow phone, or `next dev` compiling the page) and right after a toast appeared.
 */

/** A slow phone: the HTML is on screen well before React can handle a tap. */
async function slowCpu(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 6 });
}

test("a tap before hydration is not lost (demo clock)", async ({ page }) => {
  await slowCpu(page);
  try {
    await page.goto(eventPath(), { waitUntil: "commit" });
    const preset = page.getByRole("button", { name: "A week before", exact: true });
    await Promise.all([
      page.waitForResponse((r) => r.url().endsWith("/api/demo/clock") && r.request().method() === "POST" && r.ok()),
      preset.click({ noWaitAfter: true }),
    ]);
  } finally {
    await setClock(page, null);
  }
});

test("an e-mail typed and sent before hydration reaches the form, and the toast leaves the top bar free", async ({ page }, testInfo) => {
  await slowCpu(page);
  // An unknown address answers "new here" without sending any e-mail, so no inbox is needed.
  const email = `e2e-early-${testInfo.project.name}-${Date.now()}@guest.example`;
  await page.goto(`${eventPath("/login")}?next=${encodeURIComponent(eventPath("/my"))}`, { waitUntil: "commit" });
  await page.getByLabel(COPY.login.emailLabel).fill(email);
  await page.getByRole("button", { name: COPY.login.sendLinkButton }).click({ noWaitAfter: true });

  // The form kept the typed address and asked for a name (an empty address would fail instead).
  await expect(page.getByLabel(COPY.login.fullNameLabel)).toBeVisible();
  await expect(page.getByLabel(COPY.login.emailLabel)).toHaveValue(email);
  expect(new URL(page.url()).searchParams.get("next")).toBe(eventPath("/my"));

  // While the toast is shown, the top bar's home link still receives the tap.
  await expect(toasts(page).first()).toBeVisible();
  const home = page.getByRole("link", { name: /home$/ }).first();
  const reachable = await home.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!hit && (el === hit || el.contains(hit));
  });
  expect(reachable, "a toast must not cover the top bar").toBe(true);
});
