# TelekomHack — Project Notes

Central place for crucial project info. Keep it short and current.
Last updated: 2026-11-28

## Overview
- **Project:** TelekomHack (hackathon)
- **Working name / folder:** event-manager
- **Goal:** Help participants navigate an event before, during and after it, with a solution that is easy to adapt for future events (see Challenge below)
- **Challenge / track:** 3. Beyond the Agenda: Reimagine the Digital Event Experience
- **Deadline / demo time:** _TBD_

## Challenge (as given)
**3. Challenge: Beyond the Agenda: Reimagine the Digital Event Experience**

**Task:** Build an intuitive, interactive and reusable digital event experience, ideally without an app download.

**Goal:** Help participants navigate the event before, during and after it. Make the solution easy to adapt for future events.

**Example: TECH FORWARD**, 12 May 2027, around 200 attendees, 30 international guests and parallel breakout sessions.

| Time | Activity | Room |
|------|----------|------|
| 9:00-11:00 | Main program | BCT1 Aurel |
| 11:00-12:00 | Breakout room session 1 | Congress Hall |
| 11:00-12:00 | Breakout room session 2 | G.0.31 |
| 12:00-13:00 | Lunch break | BCT2 Canteen Platz |

**Implications noted:** web-based (no app download), covers before/during/after, reusable for other events, handles parallel sessions and international (non-local) guests.

## Product vision & requirements
**What we build:** a web portal where **organizers** create and manage events and **participants** get all information about an event.

### Requirements / wishes from the challenge owner
- **Microsoft ecosystem integration:** auto-load the event photo gallery from a SharePoint folder. **Parked**, see [Microsoft integration (parked)](#microsoft-integration-parked).
- **Post-event archive:** participants can revisit an event after it ends, including the photo gallery and presentations (video recordings removed from scope). Photos stay published only for a configurable period per event.

### Our team ideas
- **AI chat assistant** (Must for the demo): has access to all event information (incl. slides and AI session summaries), answers any question about the event with rich info cards, recommends sessions, navigates, and lets organizers create events.
- **Interactive venue map**: multi-layer (floors), clickable rooms with live status and occupancy (QR entry at rooms).
- **"Do not photograph" check:** participants wear a physical marker (no flag in registration); uploaded photos are scanned for the marker and flagged for review (organizer keeps or discards, no blurring; no face recognition, GDPR-friendly). **Decided:** visible marker approach; face matching rejected. See DESIGN.md.

### Constraints
- Must be **buildable within the hackathon** timeframe; keep scope realistic (MVP first).
- **No direct access to Telekom / Microsoft infrastructure.** Microsoft integration should be mocked or use standard, exportable formats, e.g. `.ics` calendar files for Outlook, Teams meeting links, and Microsoft login only if a free developer tenant works.

## Microsoft integration (parked)
**Status:** parked on 2026-11-28 to revisit later. Findings from the brainstorm:

- **Goal:** auto-load the event photo gallery from a **SharePoint folder link**, so organizers don't upload photos manually.
- **API:** Microsoft Graph, `GET /shares/u!{base64url(link)}/driveItem/children?$expand=thumbnails` (delegated permissions `Files.Read.All` / `Sites.Read.All`, user signs in).
- **University tenant (TUKE):** user consent is blocked; `Files.Read.All` needs **admin approval**. App registration itself works.
- **Personal Microsoft account + OneDrive:** works with the **same code** (same `/shares` call).
- **To support both:** set the app registration's *Supported account types* to **"Any Entra ID tenant + personal Microsoft accounts"**.
- **Corporate rollout:** needs a **one-time admin consent** from Telekom's tenant admin.
- **Fallback:** mock adapter with the same interface reading a local folder.
- Never store secrets, client IDs or tenant IDs in notes or the repo; use a local git-ignored `.env`.

## Working agreements
- Lina writes in Ukrainian or English; Claude always answers in **Ukrainian** in chat.
- All document content (notes, design docs) stays in **English**.
- Discussions are run as **brainstorming**: propose ideas and options freely, then narrow down.
- After **every change** to the docs, report it in the chat in Ukrainian.

## Team
- Lina — _role TBD_

## Tech stack
- Frontend: _TBD_
- Backend: _TBD_
- Data / storage: _TBD_
- Hosting / deploy: _TBD_

## Design
- Database schema and user stories: [DESIGN.md](DESIGN.md) (74 user stories as of 2026-11-28: 35 participant, 31 organizer, 8 cross-cutting; all reviewed with Lina; MVP = all Must items). Database schema: not started yet.

## Key decisions
| Date | Decision | Why |
|------|----------|-----|
| 2026-11-28 | Created project notes and DESIGN.md | Kick-off |
| 2026-11-28 | Microsoft (SharePoint gallery) integration explored and **parked** | TUKE tenant needs admin consent; revisit later |
| 2026-11-28 | Participants: pseudo-registration via event-specific URL with basic account (name + email), no real auth | Registration not needed for hackathon; emails kept for later mailing |
| 2026-11-28 | AI chat is a **Must** for the demo | Main differentiator |
| 2026-11-28 | Map: multi-layer (floors), interactive rooms with live status; details later | Lina's vision |
| 2026-11-28 | "Do not photograph": detect a visible marker on uploaded photos; face matching rejected | No biometrics (GDPR Art. 9), hackathon-feasible |
| 2026-11-28 | Participant story review: English-only UI (no translation); speakers as lightweight entity; email reminders; AI chat answers with info cards; check-in optional per event; archive = gallery + presentations; video recordings removed; "no photos" is physical marker only | Lina's review of participant stories |
| 2026-11-28 | AI chat has access to all event info (incl. slides + AI session summaries) and must answer any event question; AI session summaries in archive; room occupancy on map via QR entry at rooms | Lina's feedback on extra ideas |
| 2026-11-28 | Organizer review: no room double-booking (hard rule); English only; per-event logo + primary/secondary colour; flagged photos keep/discard only (no blur); presentations attach to an event; photos published for a configurable period then auto-removed | Lina's review of organizer stories |

## Requirements & judging criteria
- _TBD_

## Links & resources
- Design doc: DESIGN.md
- Repo: _TBD_

## Open questions
- Which stack are we using?
- When is the submission / demo?

## Todo
- [x] Fill in goal
- [ ] Decide tech stack and deadline
- [ ] Design the database schema from the user stories
- [ ] Discuss map details
