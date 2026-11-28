import { expect, test } from "@playwright/test";
import { COPY } from "./copy";
import { SLUG, TEST_PNG, eventPath, signIn, toasts } from "./helpers";

test("organizer: share a photo in the gallery and delete it again", async ({ page }) => {
  const caption = `E2E photo ${Date.now()}`;
  let uploadedPhotoId: string | null = null;
  let deletedInUi = false;

  await signIn(page, "organizer", eventPath("/gallery"));
  await expect(page.getByRole("heading", { level: 1, name: COPY.photos.heading })).toBeVisible();

  try {
    await page.getByRole("button", { name: COPY.photos.shareButton }).click();
    const dialog = page.getByRole("dialog", { name: COPY.photos.shareButton });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel(COPY.photos.captionLabel).fill(caption);

    // Capture the uploaded photo ID so teardown can clean up if a later step fails.
    const uploadResponsePromise = page.waitForResponse(
      (r) => r.url().endsWith(`/api/events/${SLUG}/photos`) && r.request().method() === "POST",
    );
    // The hidden file input behind "Choose a photo" (a native file picker in real use).
    await page.getByLabel(COPY.photos.fileInputLabel).setInputFiles({
      name: "e2e.png",
      mimeType: "image/png",
      buffer: TEST_PNG,
    });
    const uploadRes = await uploadResponsePromise;
    expect(uploadRes.status()).toBe(201);
    const { photo: created } = (await uploadRes.json()) as { photo: { id: string } };
    uploadedPhotoId = created.id;

    await expect(toasts(page).filter({ hasText: COPY.photos.sharedToast })).toBeVisible();
    await expect(dialog).toBeHidden();
    const photo = page.getByRole("figure").filter({ has: page.getByRole("img", { name: caption }) });
    await expect(photo).toBeVisible();
    await expect(photo).toContainText(COPY.photos.byUploader("Petra"));

    // Clean up through the UI, which also covers the organizer's two-step delete.
    await photo.getByRole("button", { name: COPY.photos.deleteButton }).click();
    await photo.getByRole("button", { name: COPY.photos.confirmDeleteButton }).click();
    await expect(toasts(page).filter({ hasText: COPY.photos.deletedToast })).toBeVisible();
    await expect(page.getByRole("img", { name: caption })).toHaveCount(0);
    deletedInUi = true;
  } finally {
    if (uploadedPhotoId && !deletedInUi) {
      await page.request.delete(`/api/photos/${encodeURIComponent(uploadedPhotoId)}`).catch(() => {});
    }
  }
});

test("attendee: cannot share photos", async ({ page }) => {
  await signIn(page, "attendee", eventPath("/gallery"));
  await expect(page.getByRole("heading", { level: 1, name: COPY.photos.heading })).toBeVisible();
  await expect(page.getByRole("button", { name: COPY.photos.shareButton })).toHaveCount(0);

  const res = await page.request.post(`/api/events/${SLUG}/photos`, {
    multipart: { file: { name: "e2e.png", mimeType: "image/png", buffer: Buffer.from("x") } },
  });
  expect(res.status()).toBe(403);
});
