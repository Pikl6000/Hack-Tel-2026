/**
 * GraphStore — the same DataAdapter backed by Microsoft 365 (phase 2).
 *
 * Not wired yet. When a tenant is available:
 *   1. App registration in Entra ID → AZURE_TENANT_ID, AZURE_CLIENT_ID, AZURE_CLIENT_SECRET
 *   2. Application permission Sites.Selected (+ grant the app write access to ONE site),
 *      Calendars.ReadWrite (delegated) for "add to my Teams calendar".
 *   3. Set DATA_PROVIDER=graph, SP_SITE_ID=<site id>.
 *
 * Mapping (SharePoint list per domain type, see schemas.ts):
 *   EventConfig   → list "Events"         (one item per event; JSON column for info/venue)
 *   Room / Track  → lists "Rooms", "Tracks"
 *   Speaker       → list "Speakers"
 *   Session       → list "Sessions"       (EventId, RoomId, TrackId, SpeakerIds as text, Start/End)
 *   Attendee      → list "Attendees"      (Email as TEXT, not Person — external guests have no tenant account)
 *   Registration  → list "Registrations"  (index AttendeeId + SessionId columns!)
 *   Announcement  → list "Announcements"
 *   Question      → list "Questions" (SessionId), with one vote per QuestionId + AttendeeId
 *   Photo         → document library "EventPhotos", folder /{eventId}/
 *   Feedback      → list "Feedback"
 *
 * Graph calls:
 *   list items      GET  /sites/{site}/lists/{list}/items?expand=fields&$filter=fields/EventId eq '...'
 *                   (header Prefer: HonorNonIndexedQueriesWarningMayFailRandomly, or index the columns)
 *   create item     POST /sites/{site}/lists/{list}/items  { fields: {...} }
 *   update item     PATCH /sites/{site}/lists/{list}/items/{id}/fields
 *   upload photo    PUT  /sites/{site}/drive/root:/{eventId}/{photoId}.jpg:/content   (≤ 4 MB, client resizes)
 *   photo thumbnail GET  /sites/{site}/drive/items/{itemId}/thumbnails/0/large/content
 *   Teams calendar  POST /me/events { subject, start, end, location,
 *                        isOnlineMeeting: true, onlineMeetingProvider: "teamsForBusiness" }
 *   Teams channel   Workflows (Power Automate) webhook URL → POST adaptive card
 *
 * Token: @azure/msal-node ConfidentialClientApplication.acquireTokenByClientCredential
 * with scope https://graph.microsoft.com/.default (app-only).
 */
export {};
