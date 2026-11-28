/**
 * Centralised UI copy and seeded demo labels asserted by the E2E suite.
 * Keep strings here so future translations (#11) update a single file.
 */
export const COPY = {
  login: {
    emailLabel: "Work or personal e-mail",
    adminEmailLabel: "Admin e-mail",
    fullNameLabel: "Full name",
    sendLinkButton: "Send me a sign-in link",
    registerButton: "Register and send link",
    sentHeading: "Check your e-mail",
    confirmButton: "Confirm sign-in",
    usedLinkError: "expired or has already been used",
  },
  agenda: {
    addButton: "Add to my agenda",
    removeButton: "In my agenda — remove",
    addedToast: "Added to your agenda",
    removedToast: "Removed from your agenda",
    overlapsWith: (title: string) => `Overlaps with ‘${title}’`,
  },
  myDay: {
    pickedCount: (count: number) => `${count} ${count === 1 ? "session" : "sessions"} picked`,
    overlapsBadge: /^Overlaps\b/,
    checkedInBadge: "✓ Checked in",
  },
  now: {
    happeningNowHeading: "Happening now",
    inMyAgendaBadge: "In my agenda",
  },
  session: {
    liveNow: "Live now",
    checkInButton: "Check in",
    checkedInButton: "Checked in",
    checkedInToast: "Checked in — enjoy the session!",
    materialsHeading: "Materials",
    slidesLink: /Slides/,
    feedbackHeading: "How was it?",
    ratingStars: (n: number) => `${n} star${n > 1 ? "s" : ""}`,
    ratingFiveSummary: "5 of 5 · Excellent",
    commentLabel: /Anything to add/,
    sendFeedbackButton: "Send feedback",
    feedbackSentStatus: "Thanks — feedback sent",
  },
  photos: {
    heading: "Photos",
    shareButton: "Share a photo",
    captionLabel: /Caption/,
    fileInputLabel: "Choose a photo to share",
    sharedToast: "Photo shared",
    byUploader: (firstName: string) => `By ${firstName}`,
    deleteButton: "Delete photo",
    confirmDeleteButton: "Confirm delete photo",
    deletedToast: "Photo deleted",
  },
} as const;
