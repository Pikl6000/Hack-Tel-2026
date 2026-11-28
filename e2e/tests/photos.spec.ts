import { expect, test } from "@playwright/test";
import { SLUG, TEST_PNG, eventPath, signIn, toasts } from "./helpers";

test("organizer: share a photo in the gallery and delete it again", async ({ page }) => {
  const caption = `E2E photo ${Date.now()}`;

  await signIn(page, "organizer", eventPath("/gallery"));
  await expect(page.getByRole("heading", { level: 1, name: "Photos" })).toBeVisible();

  await page.getByRole("button", { name: "Share a photo" }).click();
  const dialog = page.getByRole("dialog", { name: "Share a photo" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel(/Caption/).fill(caption);
  // The hidden file input behind "Choose a photo" (a native file picker in real use).
  await page.getByLabel("Choose a photo to share").setInputFiles({ name: "e2e.png", mimeType: "image/png", buffer: TEST_PNG });

  await expect(toasts(page).filter({ hasText: "Photo shared" })).toBeVisible();
  await expect(dialog).toBeHidden();
  const photo = page.getByRole("figure").filter({ has: page.getByRole("img", { name: caption }) });
  await expect(photo).toBeVisible();
  await expect(photo).toContainText("By Petra");

  // Clean up, which also covers the organizer's two-step delete.
  await photo.getByRole("button", { name: "Delete photo" }).click();
  await photo.getByRole("button", { name: "Confirm delete photo" }).click();
  await expect(toasts(page).filter({ hasText: "Photo deleted" })).toBeVisible();
  await expect(page.getByRole("img", { name: caption })).toHaveCount(0);
});

test("attendee: cannot share photos", async ({ page }) => {
  await signIn(page, "attendee", eventPath("/gallery"));
  await expect(page.getByRole("heading", { level: 1, name: "Photos" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Share a photo" })).toHaveCount(0);

  const res = await page.request.post(`/api/events/${SLUG}/photos`, {
    multipart: { file: { name: "e2e.png", mimeType: "image/png", buffer: Buffer.from("x") } },
  });
  expect(res.status()).toBe(403);
});
