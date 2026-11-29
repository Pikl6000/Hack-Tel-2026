import type {
  Admin,
  Announcement,
  Attendee,
  EventConfig,
  Question,
  Registration,
  Room,
  Session,
  Speaker,
  Track,
} from "@hacktel/shared";
import { createSeedMaterials } from "./seed-materials";
import { createSeedPhotos } from "./seed-photos";

/**
 * Demo data: TECH FORWARD, 12 May 2027, ~200 attendees, 30 international
 * guests, parallel breakouts. All people and companies are fictional.
 */

export type StoredQuestion = Omit<Question, "votes"> & { voterIds: string[] };

export type DbState = {
  events: EventConfig[];
  rooms: Room[];
  tracks: Track[];
  speakers: Speaker[];
  sessions: Session[];
  attendees: Attendee[];
  registrations: Registration[];
  announcements: Announcement[];
  questions: StoredQuestion[];
  photos: import("@hacktel/shared").Photo[];
  materials: import("@hacktel/shared").Material[];
  feedback: import("@hacktel/shared").Feedback[];
  admins: Admin[];
  notifications: import("@hacktel/shared").AttendeeNotification[];
};

const EVENT_ID = "ev-techforward-2027";
const DAY = "2027-05-12";
const TZ_OFFSET = "+02:00"; // CEST
const t = (hhmm: string) => `${DAY}T${hhmm}:00${TZ_OFFSET}`;

/** Deterministic PRNG so the seed is identical on every run. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let r = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export function createSeed(): DbState {
  const rand = mulberry32(2027);
  const pick = <T,>(arr: T[]) => arr[Math.floor(rand() * arr.length)];
  const token = () =>
    Array.from({ length: 24 }, () => "abcdefghijkmnpqrstuvwxyz23456789"[Math.floor(rand() * 32)]).join("");

  const event: EventConfig = {
    id: EVENT_ID,
    slug: "tech-forward",
    name: "TECH FORWARD",
    tagline: "Beyond the agenda — one day of AI, cloud and security",
    description:
      "A one-day conference for engineers, product people and leaders. Keynotes in the morning, parallel deep dives through the day, and a rooftop networking reception to close.",
    start: t("08:00"),
    end: t("19:00"),
    timezone: "Europe/Bratislava",
    venue: {
      name: "Danube Hall",
      address: "Dvořákovo nábrežie 10, 811 02 Bratislava, Slovakia",
      lat: 48.1419,
      lng: 17.0906,
      placeQuery: "Danube Hall, Dvořákovo nábrežie 10, 811 02 Bratislava, Slovakia",
    },
    wifi: { ssid: "TECHFORWARD", password: "forward2027" },
    info: [
      {
        title: "Getting here",
        body: "From Bratislava airport (BTS) take bus 61 to the main station, then tram 4. Taxi takes about 20 minutes. Vienna airport (VIE) has a direct bus to Bratislava every 30 minutes.",
      },
      {
        title: "Registration desk",
        body: "Open from 08:00 in the foyer. Show the QR ticket from 'My agenda' — no printout needed.",
      },
      {
        title: "Language",
        body: "All sessions are in English unless marked otherwise.",
      },
      {
        title: "Accessibility",
        body: "All rooms are step-free. A quiet room is available on floor 1. Ask any staff member in a magenta T-shirt.",
      },
    ],
    brandColor: "#e20074",
    languages: ["EN", "SK"],
  };

  const rooms: Room[] = [
    { id: "r-main", eventId: EVENT_ID, name: "Main Stage", capacity: 220, floor: "Ground floor" },
    { id: "r-alpha", eventId: EVENT_ID, name: "Room Alpha", capacity: 70, floor: "Floor 1" },
    { id: "r-beta", eventId: EVENT_ID, name: "Room Beta", capacity: 70, floor: "Floor 1" },
    { id: "r-lab", eventId: EVENT_ID, name: "Innovation Lab", capacity: 30, floor: "Floor 2" },
    { id: "r-foyer", eventId: EVENT_ID, name: "Foyer", capacity: 250, floor: "Ground floor" },
    { id: "r-terrace", eventId: EVENT_ID, name: "Rooftop Terrace", capacity: 250, floor: "Floor 5" },
  ];

  const tracks: Track[] = [
    { id: "tr-ai", eventId: EVENT_ID, name: "AI & Data", color: "#e20074" },
    { id: "tr-cloud", eventId: EVENT_ID, name: "Cloud & Platforms", color: "#2563eb" },
    { id: "tr-sec", eventId: EVENT_ID, name: "Security & Trust", color: "#059669" },
    { id: "tr-product", eventId: EVENT_ID, name: "Product & Experience", color: "#d97706" },
  ];

  const sp = (
    id: string,
    name: string,
    title: string,
    company: string,
    country: string,
    bio: string,
  ): Speaker => ({
    id,
    eventId: EVENT_ID,
    name,
    title,
    company,
    country,
    bio,
    photoUrl: `/images/speakers/${id}.svg`,
  });

  const speakers: Speaker[] = [
    sp("sp-1", "Amara Okafor", "Chief AI Officer", "Nordlight Labs", "United Kingdom", "Leads applied AI across 14 product teams. Previously built ML platforms for retail and logistics."),
    sp("sp-2", "Lukas Brenner", "Principal Cloud Architect", "Alpenwerk Systems", "Germany", "Designs multi-region platforms for regulated industries. Kubernetes contributor."),
    sp("sp-3", "Mei Tanaka", "Head of Security Research", "Kumo Defense", "Japan", "Researches identity attacks and zero-trust architectures. Regular speaker at security conferences."),
    sp("sp-4", "Zuzana Hrubá", "Product Director", "Tatra Digital", "Slovakia", "Builds digital products used by millions in Central Europe. Passionate about trust and simplicity."),
    sp("sp-5", "Diego Fernández", "Data Platform Lead", "Solaria Analytics", "Spain", "Runs the data platform behind real-time energy forecasting."),
    sp("sp-6", "Priya Raman", "Staff Engineer", "Bluepeak", "India", "Works on search and retrieval systems. Writes about practical RAG."),
    sp("sp-7", "Tomáš Novák", "CTO", "Danube Tech Hub", "Czechia", "Co-founder of the regional tech hub and host of TECH FORWARD."),
    sp("sp-8", "Sofia Lindqvist", "Design Lead", "Fjord Studio", "Sweden", "Designs AI-powered experiences with a focus on transparency and control."),
    sp("sp-9", "Marek Kováč", "Security Engineer", "CyberShield", "Slovakia", "Red-teams LLM applications and runs a security champions programme."),
    sp("sp-10", "Hannah Weiss", "VP Engineering", "Lakeside Robotics", "Austria", "Ships autonomous robots for warehouses. Edge AI enthusiast."),
    sp("sp-11", "Omar Haddad", "Developer Advocate", "Mosaic Cloud", "Jordan", "Helps teams cut cloud costs without slowing down."),
    sp("sp-12", "Elena Popescu", "ML Engineer", "Carpathia AI", "Romania", "Builds agents and evaluation pipelines for customer support."),
  ];

  let n = 0;
  const s = (
    title: string,
    type: Session["type"],
    start: string,
    end: string,
    roomId: string,
    opts: Partial<Session> = {},
  ): Session => ({
    id: `s-${++n}`,
    eventId: EVENT_ID,
    title,
    description: opts.description ?? "",
    type,
    start: t(start),
    end: t(end),
    roomId,
    speakerIds: [],
    language: "EN",
    plenary: false,
    ...opts,
  });

  const sessions: Session[] = [
    s("Registration & coffee", "break", "08:00", "09:00", "r-foyer", { plenary: true, description: "Pick up your badge with the QR code from 'My agenda'." }),
    s("Opening: Why we look forward", "keynote", "09:00", "09:30", "r-main", { plenary: true, speakerIds: ["sp-7"], description: "Welcome, the plan for the day, and what changed since last year." }),
    s("Keynote: AI agents in the enterprise", "keynote", "09:30", "10:15", "r-main", { plenary: true, trackId: "tr-ai", speakerIds: ["sp-1"], description: "What works, what fails and what it takes to put agents in front of real customers.", slidesUrl: "/slides/ai-agents-in-the-enterprise.pdf" }),
    s("Coffee break", "break", "10:15", "10:30", "r-foyer", { plenary: true }),

    s("From LLM prototype to production", "talk", "10:30", "11:15", "r-main", { trackId: "tr-ai", speakerIds: ["sp-5", "sp-12"], description: "Evaluation, monitoring and cost control for LLM features that survive contact with users.", slidesUrl: "/slides/llm-prototype-to-production.pdf" }),
    s("Platform engineering developers actually love", "talk", "10:30", "11:15", "r-alpha", { trackId: "tr-cloud", speakerIds: ["sp-2"], description: "Golden paths, paved roads and why your internal platform needs a product manager.", slidesUrl: "/slides/platform-engineering.pdf" }),
    s("Zero trust in practice", "talk", "10:30", "11:15", "r-beta", { trackId: "tr-sec", speakerIds: ["sp-3"], description: "A field report from three zero-trust rollouts, including the parts that went wrong.", slidesUrl: "/slides/zero-trust-in-practice.pdf" }),
    s("Workshop: Designing trustworthy AI experiences", "workshop", "10:30", "12:15", "r-lab", { trackId: "tr-product", speakerIds: ["sp-8"], capacity: 24, description: "Hands-on: sketch, prototype and test explanations and controls for an AI feature. Bring a laptop." }),

    s("Panel: Sovereign cloud and data in Europe", "panel", "11:30", "12:15", "r-main", { trackId: "tr-cloud", speakerIds: ["sp-2", "sp-10", "sp-4"], description: "Regulation, residency and what it means for your architecture." }),
    s("Retrieval that actually works", "talk", "11:30", "12:15", "r-alpha", { trackId: "tr-ai", speakerIds: ["sp-6"], description: "Chunking, hybrid search and re-ranking — lessons from production RAG." }),
    s("Red teaming LLM applications", "talk", "11:30", "12:15", "r-beta", { trackId: "tr-sec", speakerIds: ["sp-9"], description: "Prompt injection, data exfiltration and how to test for them before attackers do." }),

    s("Lunch & networking", "break", "12:15", "13:15", "r-foyer", { plenary: true }),

    s("Building products people trust", "talk", "13:15", "14:00", "r-main", { trackId: "tr-product", speakerIds: ["sp-4"], description: "Trust as a product metric: how to measure it and design for it." }),
    s("The Kubernetes cost diet", "talk", "13:15", "14:00", "r-alpha", { trackId: "tr-cloud", speakerIds: ["sp-11"], description: "Right-sizing, autoscaling and FinOps habits that cut bills by a third." }),
    s("Data contracts for real teams", "talk", "13:15", "14:00", "r-beta", { trackId: "tr-ai", speakerIds: ["sp-5"], description: "Stop breaking downstream dashboards: contracts, ownership and CI checks for data." }),
    s("Workshop: Build your first AI agent", "workshop", "13:15", "15:00", "r-lab", { trackId: "tr-ai", speakerIds: ["sp-12", "sp-6"], capacity: 24, description: "Build, evaluate and deploy a small tool-using agent in 90 minutes. Bring a laptop." }),

    s("Edge AI in robotics", "talk", "14:15", "15:00", "r-main", { trackId: "tr-ai", speakerIds: ["sp-10"], description: "Running vision models on robots with a 15-watt power budget." }),
    s("Observability without the noise", "talk", "14:15", "15:00", "r-alpha", { trackId: "tr-cloud", speakerIds: ["sp-7"], description: "Fewer dashboards, better alerts: SLOs that the on-call team agrees with." }),
    s("A security champions programme that works", "talk", "14:15", "15:00", "r-beta", { trackId: "tr-sec", speakerIds: ["sp-9", "sp-3"], description: "How to grow security skills inside product teams without slowing them down." }),

    s("Coffee break", "break", "15:00", "15:30", "r-foyer", { plenary: true }),
    s("Panel: What's next for European tech", "panel", "15:30", "16:15", "r-main", { plenary: true, speakerIds: ["sp-1", "sp-3", "sp-7", "sp-8"], description: "Our speakers on the trends that will shape the next five years." }),
    s("Closing & thank you", "keynote", "16:15", "16:30", "r-main", { plenary: true, speakerIds: ["sp-7"] }),
    s("Networking reception", "networking", "16:30", "19:00", "r-terrace", { plenary: true, description: "Drinks, food and the best view of the Danube." }),
  ];

  /* ---------- Attendees ---------- */
  const firstSk = ["Jana", "Peter", "Lucia", "Martin", "Zuzana", "Tomáš", "Katarína", "Michal", "Eva", "Jakub", "Barbora", "Lukáš", "Veronika", "Marek", "Simona", "Andrej", "Monika", "Filip", "Ivana", "Matej"];
  const lastSk = ["Horváth", "Kováč", "Varga", "Tóth", "Nagy", "Baláž", "Szabó", "Molnár", "Mészáros", "Lukáč", "Krajčír", "Hudák", "Polák", "Novák", "Kollár", "Oravec"];
  const intl: [string, string][] = [
    ["Alex Morgan", "United Kingdom"], ["Lena Fischer", "Germany"], ["Marco Rossi", "Italy"], ["Chloé Martin", "France"],
    ["Jakob Huber", "Austria"], ["Anna Kowalska", "Poland"], ["Bence Kiss", "Hungary"], ["Sara Nilsson", "Sweden"],
    ["Ravi Patel", "India"], ["Yuki Sato", "Japan"], ["Lucas Silva", "Brazil"], ["Emma de Vries", "Netherlands"],
    ["Mateo García", "Spain"], ["Olivia Brown", "United States"], ["Noah Wilson", "Canada"], ["Ines Costa", "Portugal"],
    ["Karl Berg", "Norway"], ["Aino Virtanen", "Finland"], ["Petr Dvořák", "Czechia"], ["Mila Horvat", "Croatia"],
    ["Ahmed Hassan", "Egypt"], ["Grace Kim", "South Korea"], ["Liam O'Brien", "Ireland"], ["Sofia Papadopoulou", "Greece"],
    ["Daniel Cohen", "Israel"], ["Ana Ionescu", "Romania"], ["Thomas Müller", "Switzerland"], ["Julia Novak", "Slovenia"],
    ["Wei Chen", "Singapore"], ["Fatima Zahra", "Morocco"],
  ];

  const attendees: Attendee[] = [];
  const mk = (a: Omit<Attendee, "id" | "eventId" | "token">) =>
    attendees.push({ id: `a-${attendees.length + 1}`, eventId: EVENT_ID, token: token(), ...a });

  // Demo logins (documented in README)
  mk({ email: "petra@techforward.example", name: "Petra Šimková", company: "Danube Tech Hub", country: "Slovakia", isExternal: false, role: "organizer" });
  mk({ email: "jana@techforward.example", name: "Jana Horváthová", company: "Danube Tech Hub", country: "Slovakia", isExternal: false, role: "attendee" });

  intl.forEach(([name, country], i) => {
    const email =
      i === 0 ? "alex@guest.example" : `${name.toLowerCase().normalize("NFD").replace(/[^a-z ]/g, "").replace(/ /g, ".")}@guest.example`;
    mk({ email, name, country, company: pick(["Contoso", "Fabrikam", "Northwind", "Tailspin", "Wingtip", "Litware"]), isExternal: true, role: "attendee", timezone: undefined });
  });

  while (attendees.length < 200) {
    const first = pick(firstSk);
    const last = pick(lastSk);
    const i = attendees.length;
    mk({
      email: `${first}.${last}.${i}`.toLowerCase().normalize("NFD").replace(/[^a-z0-9.]/g, "") + "@techforward.example",
      name: `${first} ${last}`,
      company: pick(["Danube Tech Hub", "Tatra Digital", "CyberShield", "Bratislava Labs", "Visegrad Soft"]),
      country: "Slovakia",
      isExternal: false,
      role: "attendee",
    });
  }

  /* ---------- Registrations: each attendee picks one session per parallel slot ---------- */
  const registrations: Registration[] = [];
  const roomCap = new Map(rooms.map((r) => [r.id, r.capacity]));
  const capOf = (ses: Session) => ses.capacity ?? roomCap.get(ses.roomId)!;
  const going = new Map<string, number>();
  const slots = ["10:30", "11:30", "13:15", "14:15"].map((hh) => t(hh));
  const demoIds = new Set(["a-1", "a-2", "a-3"]); // demo users start with an empty agenda

  for (const a of attendees) {
    if (demoIds.has(a.id)) continue;
    const mine: Session[] = [];
    for (const slot of slots) {
      if (rand() > 0.85) continue;
      const options = sessions.filter(
        (x) => !x.plenary && x.start === slot && !mine.some((m) => m.start < x.end && x.start < m.end),
      );
      if (!options.length) continue;
      // Main stage is a bit more popular; small workshops fill up and get a short waitlist
      const weighted = options.flatMap((o) => (o.roomId === "r-main" ? [o, o] : [o]));
      const choice = pick(weighted);
      const g = going.get(choice.id) ?? 0;
      const status = g < capOf(choice) ? "going" : "waitlist";
      if (status === "going") going.set(choice.id, g + 1);
      registrations.push({
        id: `reg-${registrations.length + 1}`,
        attendeeId: a.id,
        sessionId: choice.id,
        status,
        createdAt: new Date(Date.UTC(2027, 3, 1) + registrations.length * 60_000).toISOString(),
      });
      mine.push(choice);
    }
  }

  const announcements: Announcement[] = [
    {
      id: "an-1",
      eventId: EVENT_ID,
      message: "Welcome to TECH FORWARD! Wi-Fi: TECHFORWARD / forward2027. Coffee is in the foyer.",
      level: "info",
      createdAt: t("07:45"),
      author: "Organizers",
      status: "published",
      pinned: false,
    },
  ];

  return {
    events: [event],
    rooms,
    tracks,
    speakers,
    sessions,
    attendees,
    registrations,
    announcements,
    questions: [],
    photos: createSeedPhotos(EVENT_ID, "a-1", "Petra Šimková"),
    // Organizer presentations (#125); the files live in db/seed/files/materials.
    materials: createSeedMaterials(EVENT_ID, "a-1"),
    feedback: [],
    // Demo platform admin (documented in README). More come from ADMIN_EMAILS.
    admins: [
      { id: "adm-1", email: "admin@techforward.example", name: "Platform Admin", token: token(), createdAt: "2027-01-01T00:00:00.000Z" },
    ],
    notifications: [],
  };
}
