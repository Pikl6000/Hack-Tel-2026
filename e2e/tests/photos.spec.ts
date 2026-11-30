import { expect, test } from "@playwright/test";
import { COPY } from "./copy";
import { SLUG, TEST_PNG, eventPath, signIn, toasts } from "./helpers";

test("organizer: share a photo in the gallery and delete it again", async ({ page }) => {
  const caption = `E2E photo ${Date.now()}`;
  let uploadedPhotoId: string | null = null;
  let deletedInUi = false;

  await signIn(page, "organizer", eventPath("/gallery"));
  await expect(page.getByRole("heading", { level: 1, name: COPY.photos.heading })).toBeVisible();
  // The gallery lists albums; open the whole-event album and upload into it.
  await page.getByRole("link", { name: new RegExp(COPY.photos.eventAlbum) }).click();
  await expect(page.getByRole("heading", { level: 1, name: COPY.photos.eventAlbum })).toBeVisible();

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

    // A click opens the photo in the viewer in the same window; caption and uploader live there.
    await photo.getByRole("link").click();
    const viewer = page.getByRole("dialog", { name: caption });
    await expect(viewer).toBeVisible();
    await expect(viewer).toContainText(COPY.photos.byUploader("Petra"));
    await expect(page).toHaveURL(/[?&]photo=/);
    await page.keyboard.press("Escape");
    await expect(viewer).toBeHidden();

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

test.describe("photo import in-flight lock", () => {
  // Production builds register /sw.js, whose fetch handler bypasses page.route().
  test.use({ serviceWorkers: "block" });

  test("organizer: photo import locks target album and folder controls while POST is in flight", async ({ page }) => {
    await signIn(page, "organizer", eventPath("/admin/photos?album=s-3"));

    const albumSelect = page.getByLabel(COPY.photos.targetAlbumLabel);
    const folderInput = page.getByLabel(COPY.photos.folderLinkLabel);
    const importButton = page.getByRole("button", { name: COPY.photos.importButton });

    await expect(albumSelect).toBeEnabled();
    await folderInput.fill("https://drive.google.com/drive/folders/e2e-lock-test");

    let releasePost!: () => void;
    const postHeld = new Promise<void>((resolve) => {
      releasePost = resolve;
    });
    let postArrived!: () => void;
    const waitForPost = new Promise<void>((resolve) => {
      postArrived = resolve;
    });
    let sentBody: { sourceUrl?: string; sessionId?: string } | null = null;

    await page.route(`**/api/events/${SLUG}/photo-imports`, async (route) => {
      if (route.request().method() !== "POST") {
        await route.continue();
        return;
      }
      sentBody = route.request().postDataJSON() as { sourceUrl?: string; sessionId?: string };
      postArrived();
      await postHeld;
      await route.fulfill({
        status: 202,
        contentType: "application/json",
        body: JSON.stringify({
          import: {
            id: "imp-e2e-lock",
            eventId: "ev-techforward-2027",
            sourceUrl: sentBody.sourceUrl ?? "",
            status: "done",
            photosFound: 0,
            photosImported: 0,
            photosChecked: 0,
            photosFlagged: 0,
            startedAt: new Date().toISOString(),
            finishedAt: new Date().toISOString(),
          },
        }),
      });
    });

    await importButton.click();
    await waitForPost;

    const importingButton = page.getByRole("button", { name: COPY.photos.importingButton });
    await expect(albumSelect).toBeDisabled();
    await expect(folderInput).toBeDisabled();
    await expect(importingButton).toBeDisabled();
    await expect(importingButton).toHaveAttribute("aria-busy", "true");

    releasePost();

    await expect(albumSelect).toBeEnabled();
    await expect(folderInput).toBeEnabled();
    await expect(importButton).toBeEnabled();
    expect(sentBody).toEqual({
      sourceUrl: "https://drive.google.com/drive/folders/e2e-lock-test",
      sessionId: "s-3",
    });
  });
});

test.describe("photo import feedback (#151)", () => {
  test("organizer: import result toast always shows, with the reasons files were skipped", async ({ page }) => {
    await signIn(page, "organizer", eventPath("/admin/photos"));
    const folderInput = page.getByLabel(COPY.photos.folderLinkLabel);
    const importButton = page.getByRole("button", { name: COPY.photos.importButton });
    const status = page.getByRole("status").filter({ hasText: /found ·/ });

    // Import of the demo folder: the seeded gallery photos come from it, so they are skipped as
    // already imported. (When an import adds photos, the SSE "photos" refresh can see the finished
    // import before the poller; the toast is announced from either path, see photo-control.tsx.)
    await folderInput.fill("local:ev-techforward-2027");
    await importButton.click();
    await expect(toasts(page).filter({ hasText: COPY.photos.importDoneToast })).toBeVisible();
    await expect(status.getByText(COPY.photos.skippedExisting)).toBeVisible();
    await expect(toasts(page)).toHaveCount(0);

    // Second import: nothing new, every file is already imported.
    await expect(importButton).toBeEnabled();
    await importButton.click();
    const toast = toasts(page).filter({ hasText: COPY.photos.noNewPhotosToast });
    await expect(toast).toBeVisible();
    await expect(toast).toContainText(COPY.photos.skippedExisting);
  });
});
