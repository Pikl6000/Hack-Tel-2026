import type { Photo } from "@hacktel/shared";

type SeedPhotoEntry = {
  meta: Omit<Photo, "eventId" | "uploaderId" | "uploaderName">;
  svg: string;
};

const SEED_PHOTOS: SeedPhotoEntry[] = [
  {
    meta: {
      id: "ph-seed-1",
      caption: "Morning coffee and QR badge check-in in the Foyer",
      contentType: "image/svg+xml",
      createdAt: "2027-05-12T08:25:00+02:00",
    },
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600" fill="none">
  <defs>
    <linearGradient id="bg1" x1="0" y1="0" x2="800" y2="600" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#FDF1DF"/>
      <stop offset="0.55" stop-color="#F6F6F6"/>
      <stop offset="1" stop-color="#FDE6F1"/>
    </linearGradient>
  </defs>
  <rect width="800" height="600" fill="url(#bg1)"/>
  <circle cx="650" cy="110" r="140" fill="#E20074" opacity="0.1"/>
  <rect x="60" y="90" width="680" height="340" rx="28" fill="#FFFFFF" stroke="#E6E6E6" stroke-width="2"/>
  <rect x="110" y="135" width="210" height="250" rx="18" fill="#0A0A0F"/>
  <circle cx="215" cy="215" r="46" stroke="#E20074" stroke-width="4" opacity="0.55"/>
  <rect x="165" y="185" width="100" height="100" rx="14" fill="#FFFFFF"/>
  <rect x="183" y="203" width="24" height="24" rx="4" fill="#0A0A0F"/>
  <rect x="223" y="203" width="24" height="24" rx="4" fill="#0A0A0F"/>
  <rect x="183" y="243" width="24" height="24" rx="4" fill="#0A0A0F"/>
  <rect x="219" y="239" width="28" height="28" rx="6" fill="#E20074"/>
  <rect x="150" y="325" width="130" height="14" rx="7" fill="#F5F5F7" opacity="0.85"/>
  <rect x="370" y="160" width="320" height="225" rx="20" fill="#F4F4F4"/>
  <rect x="395" y="295" width="270" height="90" rx="14" fill="#191919"/>
  <path d="M445 250h60v45h-60z" fill="#FFFFFF" stroke="#CFCFCF" stroke-width="2"/>
  <path d="M505 262c14 0 18 22 0 22" stroke="#4D4D4D" stroke-width="4" stroke-linecap="round"/>
  <path d="M462 232c0-14 14-14 14-28M486 232c0-14 14-14 14-28" stroke="#D97706" stroke-width="3.5" stroke-linecap="round" opacity="0.7"/>
  <path d="M555 245h65v50h-65z" fill="#E20074"/>
  <circle cx="587" cy="270" r="14" fill="#FFFFFF" opacity="0.9"/>
  <circle cx="170" cy="485" r="34" fill="#2563EB" opacity="0.88"/>
  <circle cx="240" cy="492" r="28" fill="#E20074" opacity="0.88"/>
  <circle cx="315" cy="482" r="36" fill="#059669" opacity="0.88"/>
  <circle cx="490" cy="488" r="32" fill="#D97706" opacity="0.88"/>
  <circle cx="570" cy="484" r="35" fill="#191919" opacity="0.85"/>
  <rect x="60" y="518" width="680" height="20" rx="10" fill="#E6E6E6"/>
</svg>`,
  },
  {
    meta: {
      id: "ph-seed-2",
      sessionId: "s-3",
      caption: "Main Stage keynote: AI agents in the enterprise",
      contentType: "image/svg+xml",
      createdAt: "2027-05-12T09:45:00+02:00",
    },
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 600" fill="none">
  <defs>
    <radialGradient id="stageGlow" cx="0.5" cy="0.35" r="0.65">
      <stop offset="0" stop-color="#E20074" stop-opacity="0.45"/>
      <stop offset="1" stop-color="#0A0A0F"/>
    </radialGradient>
  </defs>
  <rect width="960" height="600" fill="#0A0A0F"/>
  <rect width="960" height="600" fill="url(#stageGlow)"/>
  <circle cx="480" cy="220" r="230" stroke="#E20074" stroke-opacity="0.35" stroke-width="2"/>
  <circle cx="480" cy="220" r="165" stroke="#FF5CAD" stroke-opacity="0.35" stroke-width="2"/>
  <rect x="190" y="80" width="580" height="270" rx="20" fill="#111118" stroke="#3A3A48" stroke-width="2"/>
  <circle cx="330" cy="215" r="44" fill="#E20074" opacity="0.24"/>
  <circle cx="330" cy="215" r="18" fill="#FF5CAD"/>
  <circle cx="480" cy="165" r="14" fill="#93B4FF"/>
  <circle cx="480" cy="265" r="14" fill="#6EE7B7"/>
  <circle cx="630" cy="215" r="18" fill="#FBBF24"/>
  <path d="M348 210L466 168M348 220L466 262M494 168L612 210M494 262L612 220" stroke="#F5F5F7" stroke-opacity="0.65" stroke-width="3"/>
  <rect x="240" y="112" width="150" height="12" rx="6" fill="#E20074"/>
  <rect x="140" y="385" width="680" height="22" rx="11" fill="#1C1C25"/>
  <rect x="445" y="325" width="70" height="65" rx="8" fill="#23232D"/>
  <circle cx="480" cy="296" r="18" fill="#7D442E"/>
  <path d="M454 335c4-14 14-20 26-20s22 6 26 20" fill="#E20074"/>
  <g fill="#1C1C25">
    <circle cx="150" cy="485" r="26"/><circle cx="220" cy="495" r="28"/><circle cx="295" cy="488" r="26"/>
    <circle cx="370" cy="500" r="28"/><circle cx="445" cy="492" r="26"/><circle cx="520" cy="502" r="28"/>
    <circle cx="595" cy="490" r="26"/><circle cx="670" cy="498" r="28"/><circle cx="745" cy="488" r="26"/>
    <circle cx="815" cy="496" r="28"/>
  </g>
</svg>`,
  },
  {
    meta: {
      id: "ph-seed-3",
      sessionId: "s-5",
      caption: "From LLM prototype to production — packed room and live Q&A",
      contentType: "image/svg+xml",
      createdAt: "2027-05-12T10:48:00+02:00",
    },
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 900" fill="none">
  <rect width="720" height="900" fill="#111118"/>
  <circle cx="580" cy="150" r="220" fill="#E20074" opacity="0.22"/>
  <circle cx="140" cy="340" r="190" fill="#2563EB" opacity="0.18"/>
  <rect x="64" y="76" width="592" height="360" rx="24" fill="#15151C" stroke="#3A3A48" stroke-width="2"/>
  <rect x="104" y="116" width="120" height="24" rx="12" fill="#E20074"/>
  <rect x="104" y="162" width="380" height="26" rx="8" fill="#F5F5F7"/>
  <rect x="104" y="204" width="290" height="16" rx="8" fill="#A9A9B4"/>
  <rect x="104" y="256" width="150" height="130" rx="14" fill="#1C1C25" stroke="#2563EB" stroke-width="2"/>
  <rect x="284" y="256" width="150" height="130" rx="14" fill="#1C1C25" stroke="#E20074" stroke-width="2"/>
  <rect x="464" y="256" width="150" height="130" rx="14" fill="#1C1C25" stroke="#059669" stroke-width="2"/>
  <path d="M134 345l32-38 28 20 34-46" stroke="#93B4FF" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M314 352h90M314 320h64M314 288h82" stroke="#FF7ab8" stroke-width="6" stroke-linecap="round"/>
  <circle cx="539" cy="321" r="28" stroke="#6EE7B7" stroke-width="6"/>
  <path d="M527 321l9 9 16-18" stroke="#6EE7B7" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="240" cy="510" r="26" fill="#D99D79"/>
  <path d="M195 592c6-34 24-48 45-48s39 14 45 48H195z" fill="#23232D"/>
  <circle cx="480" cy="510" r="26" fill="#EEC2A7"/>
  <path d="M435 592c6-34 24-48 45-48s39 14 45 48H435z" fill="#E20074"/>
  <rect x="64" y="640" width="592" height="184" rx="22" fill="#1C1C25" stroke="#23232D"/>
  <rect x="96" y="676" width="320" height="18" rx="9" fill="#F5F5F7" opacity="0.88"/>
  <rect x="96" y="712" width="440" height="14" rx="7" fill="#A9A9B4" opacity="0.65"/>
  <rect x="96" y="752" width="110" height="36" rx="18" fill="#E20074"/>
</svg>`,
  },
  {
    meta: {
      id: "ph-seed-4",
      sessionId: "s-8",
      caption: "Hands-on prototyping in Innovation Lab: Designing trustworthy AI",
      contentType: "image/svg+xml",
      createdAt: "2027-05-12T11:12:00+02:00",
    },
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 960" fill="none">
  <rect width="720" height="960" fill="#FDF1DF"/>
  <circle cx="120" cy="140" r="160" fill="#D97706" opacity="0.16"/>
  <circle cx="620" cy="820" r="190" fill="#E20074" opacity="0.12"/>
  <rect x="56" y="88" width="608" height="784" rx="32" fill="#FFFFFF" stroke="#E6E6E6" stroke-width="2"/>
  <rect x="108" y="140" width="230" height="230" rx="18" fill="#FFF7E6" stroke="#F1C77E" stroke-width="2" transform="rotate(-4 108 140)"/>
  <rect x="378" y="150" width="230" height="230" rx="18" fill="#FDE6F1" stroke="#F7B6D6" stroke-width="2" transform="rotate(3 378 150)"/>
  <rect x="128" y="420" width="464" height="280" rx="20" fill="#191919"/>
  <rect x="150" y="442" width="420" height="214" rx="10" fill="#F4F4F4"/>
  <rect x="178" y="472" width="160" height="20" rx="10" fill="#D97706"/>
  <rect x="178" y="512" width="280" height="16" rx="8" fill="#4D4D4D" opacity="0.4"/>
  <rect x="178" y="544" width="220" height="16" rx="8" fill="#4D4D4D" opacity="0.3"/>
  <rect x="178" y="588" width="130" height="40" rx="12" fill="#E20074"/>
  <rect x="326" y="588" width="130" height="40" rx="12" fill="#059669"/>
  <rect x="92" y="700" width="536" height="24" rx="12" fill="#CFCFCF"/>
  <rect x="148" y="756" width="190" height="58" rx="16" fill="#EAF1FE"/>
  <rect x="372" y="756" width="190" height="58" rx="16" fill="#E4F5EE"/>
</svg>`,
  },
  {
    meta: {
      id: "ph-seed-5",
      caption: "Lunch and hallway conversations between breakout tracks",
      contentType: "image/svg+xml",
      createdAt: "2027-05-12T12:45:00+02:00",
    },
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800" fill="none">
  <rect width="800" height="800" fill="#F4F4F4"/>
  <rect x="64" y="64" width="672" height="672" rx="32" fill="#FFFFFF" stroke="#E6E6E6" stroke-width="2"/>
  <rect x="108" y="112" width="124" height="310" rx="20" fill="#FDE6F1"/>
  <rect x="262" y="112" width="124" height="310" rx="20" fill="#EAF1FE"/>
  <rect x="416" y="112" width="124" height="310" rx="20" fill="#E4F5EE"/>
  <rect x="570" y="112" width="124" height="310" rx="20" fill="#FDF1DF"/>
  <circle cx="170" cy="180" r="24" fill="#E20074"/>
  <circle cx="324" cy="180" r="24" fill="#2563EB"/>
  <circle cx="478" cy="180" r="24" fill="#059669"/>
  <circle cx="632" cy="180" r="24" fill="#D97706"/>
  <circle cx="215" cy="545" r="56" fill="#191919"/>
  <circle cx="400" cy="560" r="62" fill="#E20074"/>
  <circle cx="585" cy="545" r="56" fill="#2563EB"/>
  <circle cx="185" cy="480" r="24" fill="#F5CCB2"/>
  <circle cx="245" cy="486" r="22" fill="#B27150"/>
  <circle cx="370" cy="492" r="24" fill="#7D442E"/>
  <circle cx="430" cy="496" r="24" fill="#F4CFB8"/>
  <circle cx="560" cy="484" r="22" fill="#C98D68"/>
  <circle cx="615" cy="488" r="24" fill="#EEC2A7"/>
  <rect x="108" y="655" width="584" height="22" rx="11" fill="#F1F1F1"/>
</svg>`,
  },
  {
    meta: {
      id: "ph-seed-6",
      caption: "Sunset networking reception on the Rooftop Terrace",
      contentType: "image/svg+xml",
      createdAt: "2027-05-12T17:20:00+02:00",
    },
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 950" fill="none">
  <defs>
    <linearGradient id="sunset" x1="380" y1="0" x2="380" y2="700" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#1E1B4B"/>
      <stop offset="0.55" stop-color="#B8005E"/>
      <stop offset="1" stop-color="#F59E0B"/>
    </linearGradient>
  </defs>
  <rect width="760" height="950" fill="#0A0A0F"/>
  <rect width="760" height="680" fill="url(#sunset)"/>
  <circle cx="530" cy="390" r="88" fill="#FDE6F1" opacity="0.88"/>
  <path d="M0 540l110-70 95 45 120-95 110 75 130-60 195 105v140H0V540z" fill="#111118" opacity="0.65"/>
  <rect y="600" width="760" height="100" fill="#1E3A8A" opacity="0.72"/>
  <path d="M120 650h140M340 668h210M210 682h160" stroke="#FBBF24" stroke-width="5" stroke-linecap="round" opacity="0.65"/>
  <rect y="690" width="760" height="260" fill="#111118"/>
  <path d="M0 720h760" stroke="#3A3A48" stroke-width="3"/>
  <circle cx="140" cy="790" r="32" fill="#E20074"/>
  <circle cx="240" cy="805" r="28" fill="#2563EB"/>
  <circle cx="380" cy="788" r="34" fill="#059669"/>
  <circle cx="490" cy="804" r="30" fill="#D97706"/>
  <circle cx="615" cy="792" r="32" fill="#FF5CAD"/>
  <path d="M80 120c180 60 420 60 600 0" stroke="#FDE6F1" stroke-opacity="0.45" stroke-width="2" stroke-dasharray="8 10"/>
  <circle cx="180" cy="144" r="7" fill="#FDE6F1"/>
  <circle cx="380" cy="166" r="7" fill="#FDE6F1"/>
  <circle cx="580" cy="144" r="7" fill="#FDE6F1"/>
</svg>`,
  },
];

export function createSeedPhotos(eventId: string, uploaderId: string, uploaderName: string): Photo[] {
  return SEED_PHOTOS.map(({ meta }) => ({
    ...meta,
    eventId,
    uploaderId,
    uploaderName,
  }));
}

const SEED_PHOTO_BUFFERS = new Map<string, Buffer>(
  SEED_PHOTOS.map(({ meta, svg }) => [meta.id, Buffer.from(svg, "utf8")]),
);

export function getSeedPhotoBuffer(photoId: string): Buffer | undefined {
  return SEED_PHOTO_BUFFERS.get(photoId);
}
