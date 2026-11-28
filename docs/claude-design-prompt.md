# Prompt pre Claude Design

Skopíruj celý blok nižšie do Claude Design. Je po anglicky, lebo UI appky je po anglicky (medzinárodní hostia).

```
Design a mobile-first web app (no install — runs in the browser, later also as a tab inside Microsoft Teams) that guides conference attendees before, during and after a one-day tech event.

EVENT (use as real content, not lorem ipsum)
TECH FORWARD — 12 May 2027, Danube Hall, Bratislava. ~200 attendees, 30 international guests. Plenary keynotes in the morning, then 4 parallel breakout slots (3 talks + 1 hands-on workshop with only 24 seats), lunch, a closing panel and a rooftop networking reception. Tracks: AI & Data, Cloud & Platforms, Security & Trust, Product & Experience. Rooms: Main Stage, Room Alpha, Room Beta, Innovation Lab, Foyer, Rooftop Terrace.

BRAND & MOOD
Dark, confident, techy — near-black backgrounds with a single vivid magenta accent (#E20074), subtle glowing network/globe lines as a hero motif. Light mode for content-heavy screens, dark hero areas. Clean sans-serif (Geist / Inter-like), generous whitespace, rounded-2xl cards, big tap targets (min 44px). Each track has its own color used as a thin left stripe on session cards (magenta, blue #2563EB, emerald #059669, amber #D97706). Must meet WCAG AA contrast. Must feel like a polished product, not a template.

PLATFORM
Phone first (390px), then desktop (1280px). On phone: sticky top bar (event logo + avatar/ticket button) and a bottom tab bar with 5 items: Home, Agenda, Now, My day, Photos. On desktop the same items sit in the top bar. Built with Tailwind + shadcn/ui, so use components that map to Card, Badge, Button, Tabs, Sheet, Dialog.

SCREENS (design each one, phone + desktop where noted)
1. Home — phase-aware hero that changes with time: BEFORE ("In 12 days", CTA "Build my agenda"), DURING ("Happening now", CTA "What's on now"), AFTER ("Thank you for coming", CTA "See the photos"). Below: "Now & next" list with a LIVE pill, and an Announcements card (info vs. important/amber). Show all three hero states.
2. Agenda (phone + desktop) — timeline grouped by time slot; parallel sessions side by side on desktop, horizontally swipeable or stacked on phone. Filter chips by track + "★ My agenda" toggle. Session card: type badge, track, title, time, room, speakers, capacity bar ("42/70 seats · 3 waiting", green → amber → red), and an Add / In my agenda / Join waitlist button. Show a conflict warning state ("Overlaps with ‘Zero trust in practice’"). Breaks render as slim dashed rows. Time-zone toggle: "Event time · GMT+2 | My time · GMT+9" for international guests.
3. Session detail — title, badges, time, room + floor, language; actions: Add to agenda, Add to calendar, Check in (only while live), Join on Teams (if hybrid); description; speaker cards; after the session ends: 1–5 star feedback + comment; session photo strip with upload button.
4. Now & next (phone + a large-screen "venue display" variant for TVs in the foyer) — what's running in every room right now with live capacity, and what starts next "in 8 min". Personal sessions highlighted.
5. My day — vertical personal timeline (plenary + my picks, waitlist/checked-in badges), QR ticket card (name, company, "Guest" tag for international), "Subscribe to calendar" (auto-updating) and "Download .ics".
6. Photos — masonry gallery with captions and uploader names, prominent "Share a photo" button (camera on phone), empty state.
7. Sign in — passwordless: e-mail field "Send me a sign-in link", secondary "Sign in with Microsoft" for colleagues, and quick demo-account buttons. Friendly, zero friction.
8. Organizer — stats tiles (seats booked, on waitlists, full sessions), "Send announcement" composer (info / important) with note that it also posts to Teams, session fill-rate table.
9. Practical info — venue + room list by floor, Wi-Fi card, getting here (airport BTS/VIE), accessibility.

STATES TO INCLUDE
Loading skeletons, empty states (no sessions picked yet, no photos), full session / waitlist, toast notifications ("Added to your agenda", "Session is full — you're on the waitlist"), signed-out vs signed-in header.

REUSABILITY
The design will be reused for future events: keep event name, accent color, hero image and logo as swappable tokens. Provide a small design-token sheet (colors, type scale, radii, spacing, track colors) and the component set (session card, capacity bar, filter chip, time-slot header, live pill, bottom nav, QR ticket card).
```

## Tipy

- Najprv nechaj vygenerovať **Agendu (phone)** a **Home v 3 stavoch**, sú to hlavné obrazovky pre demo. Zvyšok pridávaj po jednej.
- Keď sa vám dizajn páči, pýtajte si **design tokeny** (farby, radius, typografia). Tie prepíšeme do `src/app/globals.css` a komponenty sa zmenia samy.
- Ak chcete export do kódu, žiadajte o **React + Tailwind + shadcn/ui**, potom sa to dá zlúčiť s `src/components`.
