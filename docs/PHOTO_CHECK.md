# "NO PHOTO" sticker check

Issue #89, branch `feat/photo-marker-check`. Participants who do not want to be photographed wear a sticker (today: a magenta "NO PHOTO" sticker with a crossed-out camera). With **additional photo control** on, every photo is checked by a vision model before it is published; photos with the sticker wait for an organizer's decision.

Code: `apps/backend/src/ai/photo-check.ts` (the check), `src/lib/photo-sources.ts` (Google Drive and local folders), `src/lib/photo-import.ts` (import job), `src/routes/photo-check.ts` (endpoints), contract `packages/shared/src/photo-check.ts`. Data model: docs/DATABASE.md §3.14a `photo_markers`, §3.15 `photos`, `photo_imports`, rule R6.

## Decisions

| Date | Decision |
|---|---|
| 2026-11-28 | **Vision model through the API**, not a local model: `glm-5.3-flash` (`AI_VISION_MODEL`) found the sticker on 14 of 14 seed photos (4 with, 10 without), usually 1–2 s and ~2 000 tokens per photo; `gpt-oss-120b` cannot see images. Considered: CLIP/SigLIP locally (the sticker is ~1 % of the frame, untested accuracy, ~300 MB model), a local vision LLM via Ollama (5–30 s per photo on CPU), classic colour + OCR detection (fragile), a trained YOLO detector (needs labelled data). The check sits behind one function (`askModel` in `photo-check.ts`), so a local model can replace the API later; privacy (photos go to the provider) is the main reason to do that. |
| 2026-11-28 | **Sticker photo asked for at the first photo** (Lina): turning the control on does not require the sticker photo yet, but while the control is on and no sticker photo is in use, `POST …/photos` and `POST …/photo-imports` answer 409 with `details.code = "sticker_required"`. The gallery upload dialog then asks for the sticker photo and uploads the chosen photo right after; Photo control shows the same message. |
| 2026-11-28 | **One flag per event** (`photoCheckEnabled`, "additional photo control"), not a flag per request, so neither an import nor a manual upload can skip the check. |
| 2026-11-28 | **Sticker photo uploaded once per event** (`photo_markers`): metadata in the store, the image as a file in the data volume. Several are allowed (e.g. a second angle); a sticker photo is deactivated, never deleted. Up to 3 active ones go with every check. |
| 2026-11-28 | **Import endpoint with the check inside** (Lina's design): `POST …/photo-imports` pulls the folder and, when the control is on, checks the new photos itself. A separate check endpoint (`POST …/photo-checks`, `POST /api/photos/:id/recheck`) covers manual uploads and retries. Imports and batch checks run in the background (202 + progress). |
| 2026-11-28 | **One retry per photo:** the vision model occasionally returns an empty answer; the check retries once before leaving the photo `pending_check`. |
| 2026-11-28 | **Fail closed:** without an AI key or on a timeout (20 s), a photo stays `pending_check`: hidden, in the review queue, never published automatically. |
| 2026-11-28 | **Probability, threshold 0.5** (`AI_MARKER_THRESHOLD`): the model returns the probability that the sticker is visible; at or above the threshold the photo is `flagged`. Stored in `markerConfidence` (0..1), with `markerDetected` and the matching `markerId`. |
| 2026-11-28 | **Delete keeps the record:** "delete" in the review sets `discarded` and `fileDeletedAt` and removes the image file; the record stays so it is visible what was removed and by whom (`reviewedBy`, `reviewedAt`). |
| 2026-11-28 | **Sources:** Google Drive folders shared as "Anyone with the link", read with the Drive API and `GOOGLE_API_KEY` (no sign-in); and `local:<folder>` under `PHOTO_IMPORT_DIR` (default `db/seed/files/photos`) for the demo without a Google key. Files already imported (same `externalId`) are skipped. |
| 2026-11-28 | **Imported photos are stored like uploads** (#92): re-encoded as WebP ≤ 1600 px with a thumbnail; files that are not decodable images are skipped. Seeded gallery photos from the same local folder count as already imported. |
| 2026-11-28 | **Storage through `DataAdapter` / `MockStore`** like the rest of the app today; field names follow docs/DATABASE.md, so a Postgres store maps 1:1. |

## Flow

1. The organizer turns on **additional photo control**: `PUT /api/events/:slug/photo-check { enabled: true }`.
2. The interface shows a placeholder for the sticker photo: `POST /api/events/:slug/photo-markers` (multipart `file`, optional `label`).
3. The organizer pastes the folder link and starts the import: `POST /api/events/:slug/photo-imports { sourceUrl }`. The link is remembered as the event's `photoSourceUrl`, so the next import needs no body.
4. New photos arrive as `pending_check` (control on) or `published` (control off). With the control on, the import checks them right away: `published` or `flagged`.
5. The interface polls `GET /api/events/:slug/photo-imports/:id` for the counters (found, imported, checked, flagged).
6. The review queue `GET /api/events/:slug/photos/review` lists `flagged` and `pending_check` photos; the organizer decides with `POST /api/photos/:id/review { decision: "keep" | "delete" }`.

Manual uploads (`POST /api/events/:slug/photos`) are checked the same way, during the request; the response has `photo.status` and, if the check could not run, `check.error`. With the control on and no sticker photo in use, uploads and imports answer 409 `sticker_required`.

## Endpoints

All for the signed-in organizer of the event (401 / 403 otherwise; photos and sticker photos of other events are 404).

| Method | Path | Body | Response |
|---|---|---|---|
| GET | `/api/events/:slug/photo-check` | – | `{ enabled, markers }` |
| PUT | `/api/events/:slug/photo-check` | `{ enabled }` | `{ enabled, markers }` |
| GET | `/api/events/:slug/photo-markers` | – | `{ markers }` (each with `url`) |
| POST | `/api/events/:slug/photo-markers` | multipart `file` (JPEG/PNG/WebP ≤ 10 MB), `label?` | 201 `{ marker }` |
| PATCH | `/api/photo-markers/:id` | `{ active?, label? }` | `{ marker }` |
| GET | `/api/photo-markers/:id/image` | – | the image |
| POST | `/api/events/:slug/photo-imports` | `{ sourceUrl? }` (Drive folder link or `local:<folder>`; default: the event's `photoSourceUrl`) | 202 `{ import }`; 422 bad or private link, 404 unknown local folder, 409 an import is running or no sticker photo yet (`sticker_required`), 503 Drive without `GOOGLE_API_KEY`, or Google rejected the key (invalid, restricted, Drive API not enabled, quota); Google's own answer is logged by the backend (#151) |
| GET | `/api/events/:slug/photo-imports` | – | `{ imports }`, newest first |
| GET | `/api/events/:slug/photo-imports/:id` | – | `{ import }`: `status` (`running` / `done` / `failed`), `photosFound`, `photosImported`, `photosChecked`, `photosFlagged`, skipped files per reason `photosSkippedExisting` (already in the event), `photosSkippedUnsupported` (not JPEG / PNG / WebP, e.g. HEIC, or not a readable image), `photosSkippedTooLarge` (> 10 MB), `error?` |
| POST | `/api/events/:slug/photo-checks` | – | 202, progress `{ running, total, checked, published, flagged, failed, error? }` of a background check of all `pending_check` photos |
| GET | `/api/events/:slug/photo-checks` | – | the same progress |
| POST | `/api/photos/:id/recheck` | – | `{ photo, error? }` (checked now) |
| GET | `/api/events/:slug/photos/review` | – | `{ photos }`: `flagged` + `pending_check`, with `markerConfidence` and `markerLabel` |
| POST | `/api/photos/:id/review` | `{ decision: "keep" \| "delete" }` | `{ photo }` (`published`, or `discarded` with the file deleted); 409 if already deleted |

Changed existing endpoints: `GET /api/events/:slug/photos` (gallery) returns only published photos; `GET /api/photos/:id` serves a non-published photo only to the organizer of its event (404 for everyone else, never cached publicly); a discarded photo is 404 for everyone.

## Env variables

`AI_VISION_MODEL` (default `glm-5.3-flash`), `AI_MARKER_THRESHOLD` (default `0.5`), `GOOGLE_API_KEY` (Drive import), `PHOTO_IMPORT_DIR` (local demo folders; default `<SEED_FILES_DIR>/photos`, i.e. the seed files Docker already provides, or `db/seed/files/photos` natively). Plus the `AI_*` provider variables from docs/AI_CHAT.md.

## Demo

1. Sign in as `petra@techforward.example` (organizer), turn the control on, upload `db/seed/files/photo-markers/ev-techforward-2027/pm-1.jpg` as the sticker photo.
2. Import `local:ev-techforward-2027`. The 10 published seed photos of the gallery (#92) come from the same folder and are skipped, so the 4 photos of the team with the sticker (`ph-11`–`ph-14`) are imported and checked.
3. Measured 2026-11-28 after the merge with #92 (photos stored as WebP ≤ 1600 px): 4 imported and checked in about 9 s, all 4 flagged (probabilities 1.0, 0.95, 0.9 and 0.6), the gallery keeps its 10 photos. Before WebP re-encoding the same photos scored 0.85–1.0, so the threshold of 0.5 has little margin for `ph-13`; keep an eye on it.

## Frontend

Organizer page **`/e/[slug]/admin/photos` "Photo control"** (button in Event control), `apps/frontend/src/components/admin/photo-control.tsx`:
- the **Additional photo control** switch;
- when on: the **sticker photo** placeholder (upload, thumbnail, switch per photo). It may stay empty; the first photo upload or import then asks for it. Uploading one starts a check of photos that were waiting;
- **Import photos from a folder**: the folder link (remembered per event, with a one-click `local:ev-techforward-2027` demo link) and a progress bar polling the import (found · imported · checked · held for review, plus why files were skipped). The result toast appears once per import, also when the SSE refresh sees the finished import before the poller (#151);
- **Review queue**: flagged and unchecked photos with the probability, **Publish** / **Delete**, **Check again** for unchecked ones and **Check N waiting** for all of them.

The gallery upload dialog asks for the sticker photo when the event has none yet (then uploads the photo right away), and says "waiting for the photo check" instead of "Photo shared" when the photo was held. Uses the shadcn `Switch` and `Progress` primitives (new in `components/ui`).

Clicked through on 2026-11-28 (desktop and phone width): switch on, sticker photo, import of the demo folder (4 new photos, 3 flagged at once, the 4th after one empty model answer flagged with "Check again"), publish and delete from the queue.

Not built yet: retention of discarded / expired files.
