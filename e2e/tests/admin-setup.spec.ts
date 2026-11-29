import { expect, test } from "@playwright/test";
import { COPY } from "./copy";
import { signInAdmin, toasts } from "./helpers";

/**
 * Issue #75: a newly created event makes adding its first room obvious and reachable
 * in at most 2 clicks — including on phone widths, with no tooltip-only explanations.
 */
test("admin: a new event leads to its first room without guessing", async ({ page }) => {
  await signInAdmin(page);

  const id = Date.now();
  const name = `E2E Setup ${id}`;
  const slug = `e2e-setup-${id}`;

  // Creating a new event points to rooms & sessions in the toast and lands on its detail page.
  // "Create with AI" is the default (#97); the classic form is one click away.
  await page.goto("/admin/events/new");
  await page.getByRole("link", { name: COPY.adminSetup.useFormLink }).click();
  await page.getByLabel(COPY.adminSetup.eventNameLabel, { exact: true }).fill(name);
  await page.getByLabel(COPY.adminSetup.startsLabel, { exact: true }).fill("2027-06-01");
  await page.getByLabel(COPY.adminSetup.venueNameLabel, { exact: true }).fill("Test venue");
  await page.getByRole("button", { name: COPY.adminSetup.createEventButton }).click();

  await expect(page).toHaveURL(new RegExp(`/admin/events/${slug}$`));
  await expect(toasts(page).filter({ hasText: COPY.adminSetup.createdToast(name) })).toBeVisible();

  // Event detail shows next-steps checklist with counts and a primary Add a room action.
  const checklist = page.getByRole("region", { name: COPY.adminSetup.checklistHeading });
  await expect(checklist).toBeVisible();
  await expect(checklist.getByText(COPY.adminSetup.rooms(0), { exact: true })).toBeVisible();
  await expect(checklist.getByText(COPY.adminSetup.sessions(0), { exact: true })).toBeVisible();
  await expect(checklist.getByText(COPY.adminSetup.organizers(0), { exact: true })).toBeVisible();
  const addRoom = checklist.getByRole("link", { name: new RegExp(COPY.adminSetup.addRoom) });
  await expect(addRoom).toBeVisible();

  // One click opens the new-room dialog directly.
  await addRoom.click();
  await expect(page).toHaveURL(new RegExp(`/admin/events/${slug}/program\\?tab=rooms&new=room$`));
  await expect(page.getByRole("heading", { name: COPY.adminSetup.newRoomHeading })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();

  // Without rooms, opening the program editor directly starts on the Rooms tab.
  await page.goto(`/admin/events/${slug}/program`);
  await expect(page.getByRole("tab", { name: /^Rooms/ })).toHaveAttribute("aria-selected", "true");

  // Switching to Sessions explains why Add session is disabled in visible text and offers Add a room.
  await page.getByRole("tab", { name: /^Sessions/ }).click();
  const hint = page.locator("#no-rooms-hint");
  await expect(hint).toBeVisible();
  await expect(hint).toContainText(COPY.adminSetup.noRoomsHint);
  const addSessionBtn = page.getByRole("button", { name: COPY.adminSetup.addSessionButton });
  await expect(addSessionBtn).toBeDisabled();
  await expect(addSessionBtn).not.toHaveAttribute("title");
  await hint.getByRole("button", { name: new RegExp(COPY.adminSetup.addRoom) }).click();
  await expect(page.getByRole("heading", { name: COPY.adminSetup.newRoomHeading })).toBeVisible();

  await page.getByLabel(COPY.adminSetup.nameLabel, { exact: true }).fill("Main hall");
  await page.getByLabel(COPY.adminSetup.seatsLabel, { exact: true }).fill("80");
  await page.getByRole("button", { name: COPY.adminSetup.saveButton, exact: true }).click();
  await expect(page.getByText(COPY.adminSetup.roomAdded("Main hall"))).toBeVisible();

  // Adding a room unlocks Add session and updates the checklist on the event detail page.
  await page.getByRole("tab", { name: /^Sessions/ }).click();
  await expect(addSessionBtn).toBeEnabled();

  await page.goto(`/admin/events/${slug}`);
  await expect(checklist).toBeVisible();
  await expect(checklist.getByText(COPY.adminSetup.rooms(1), { exact: true })).toBeVisible();
  await expect(checklist.getByText(COPY.adminSetup.sessions(0), { exact: true })).toBeVisible();
  await expect(checklist.getByRole("link", { name: new RegExp(COPY.adminSetup.addSession) })).toBeVisible();
  await expect(checklist.getByRole("link", { name: new RegExp(COPY.adminSetup.addOrganizer) })).toBeVisible();
});
