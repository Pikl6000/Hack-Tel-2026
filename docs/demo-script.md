# Scenár živého dema — Beyond the Agenda (TECH FORWARD, ~3 min)

Jednoduchý, súvislý príbeh jedného účastníka naprieč tromi fázami eventu (**pred eventom → počas eventu → po evente**), bez inštalácie mobilnej aplikácie.

> **Dôležité pre produkčný Docker (`npm run docker:prod`)**:
> Aplikáciu otvárajte vždy na **`http://localhost:3000`** (nie `127.0.0.1` ani lokálnu IP cez HTTP), pretože produkčné prihlásenie nastavuje `Secure` cookie `ba_session`, ktorú prehliadač akceptuje len na `localhost` alebo `https://`.

---

## Príprava pred pitchom (mimo stopiek)

Pre lokálne demo spustite dev Docker s Mailpitom (`npm run docker:dev:detached`). Pre produkčné obrazy použite `COMPOSE_PROFILES=mailpit SMTP_HOST=mailpit SMTP_PORT=1025 SMTP_REQUIRE_TLS=false npm run docker:prod`. Mailpit je testovací inbox na `http://localhost:8025`; pri nasadení ho nahradí nakonfigurovaná SMTP služba a verejný `FRONTEND_URL`.

**Prihlásenie v každom kroku:** zadajte uvedený e-mail → **„Send me a sign-in link“** → v Mailpite otvorte najnovšiu správu pre túto adresu → otvorte jej odkaz → **„Confirm sign-in“**. Samotné zadanie adresy ani otvorenie odkazu nevytvára session. Odkaz platí 15 minút a iba raz. Inbox si pripravte v druhej karte; v deme neexistuje tlačidlo na preskočenie e-mailu.

1. Otvorte `http://localhost:3000` a kliknite na kartu eventu **TECH FORWARD** (`/e/tech-forward`).
2. Prihláste sa ako **organizátor**: `/e/tech-forward/login` → zadajte `petra@techforward.example` a potvrďte odkaz z e-mailu.
   Tlačidlo **„Reset demo“** vidí len organizátor.
3. V spodnej časti stránky nájdite lištu **„Demo clock“** a kliknite na **„Reset demo“**.
   - Tlačidlo vymaže všetky testovacie registrácie, otázky, oznamy, nahrané fotky aj cookie hodín (`ba_now`) a obnoví pôvodné seed dáta vrátane avatarov speakrov a ukážkových fotiek v galérii.
   - Reset zneplatní aj existujúce sessions a odkazy. Ak sa chcete znovu prihlásiť ako organizátor, vyžiadajte nový e-mailový odkaz. Limity odosielania sa resetom demo dát nenulujú.
4. V **„Demo clock“** kliknite na **„A week before“** (`2027-05-05 08:00` CEST).

### Demo účty (bez hesla, vždy cez e-mailový odkaz)
| Rola | E-mail | Rola | Využitie v deme |
|---|---|---|---|
| **Guest** | `alex@guest.example` | Medzinárodný hosť (UK, `isExternal: true`) | Hlavná postava príbehu (zahraničný hosť, časové pásma, QR lístok s badge „Guest“) |
| **Attendee** | `jana@techforward.example` | Interný účastník (SK) | Alternatíva pre interného zamestnanca |
| **Organizer** | `petra@techforward.example` | Organizátor | Admin prehľad, dôležitý oznam, Q&A moderácia, nahrávanie fotiek |

---

## 1. dejstvo — Pred eventom: príprava programu (~45 s)

**Cieľ:** Ukázať, že hosť dostane len odkaz v prehliadači, okamžite vidí informácie o mieste a programe a vyskladá si vlastný deň.

1. **Úvodná stránka (`/e/tech-forward`):**
   - Hero hlásí **„In 7 days“** *(alebo počet dní do 12. mája 2027)* a prehľad **„6 rooms · 4 tracks · 19 sessions“**.
   - Ukážte prepínač časovej zóny **„Event time · GMT+2“** / **„My time“** v pätičke stránky (užitočné pre 30 zahraničných hostí).
2. **Praktické info a speakri (rýchly pohľad):**
   - Kliknite na **„Practical info“** (`/e/tech-forward/info`): adresa **Danube Hall**, **„Rooms by floor“** a karta **„Wi-Fi“** (`TECHFORWARD` / `forward2027` s tlačidlom kopírovania).
   - Cez horné menu (**„More“ → „Speakers“** alebo `/e/tech-forward/speakers`) ukážte **12 speakrov s ilustrovanými avatarmi**, filtrovanie podľa trackov a vyhľadávanie.
3. **Prihlásenie ako medzinárodný hosť (`/e/tech-forward/login`):**
   - Kliknite na **„Sign in“**, zadajte `alex@guest.example` (Alex Morgan) a potvrďte čerstvý odkaz z Mailpitu. Čas **„A week before“** nastavte ešte pred vyžiadaním odkazu; neposúvajte demo clock počas jeho overovania.
4. **Výber prednášok a waitlist (`/e/tech-forward/agenda`):**
   - Otvorte **„Agenda“**.
   - Pri talku o `10:30` **„From LLM prototype to production“** (`s-5`, Main Stage, `65/220` miest) kliknite na **„Add to my agenda“** → stav sa zmení na **„In my agenda“**.
   - Pri paralelnom workshope o `10:30` **„Workshop: Designing trustworthy AI experiences“** (`s-8`, Innovation Lab, kapacita `24/24`, `11` ľudí na waitliste) ukážte varovanie konfliktu **„Overlaps with ‘From LLM prototype to production’“** a kliknite na **„Session full — join waitlist“** → stav sa zmení na **„On waitlist · leave“**.
   - Pridajte ešte popoludňajšiu prednášku, napr. o `13:15` **„Building products people trust“** (`s-13`, Main Stage).
5. **Osobný lístok a kalendár (`/e/tech-forward/my`):**
   - Kliknite na **„My ticket“** vpravo hore.
   - Ukážte tmavý **QR lístok** s odznakom **„GUEST“**, tlačidlá **„Subscribe to calendar“** (`webcal://`) / **„Download .ics (one-off)“** a osobnú časovú os s označením **„On waitlist“** a prekryvom.

---

## 2. dejstvo — Ráno a počas eventu: živá navigácia a interakcia (~75 s)

**Cieľ:** Ukázať automatickú premenu aplikácie podľa aktuálneho času, živé Q&A, check-in a operatívnu kontrolu organizátora.

1. **Posun času na deň eventu:**
   - Prejdite na **„Home“** (`/e/tech-forward`) a v **„Demo clock“** kliknite na **„10:40“**.
   - Hero sa prepne na **„LIVE · Happening now“** (`4 sessions are live right now.`) so zoznamom **„Now & next“**.
2. **Paralelné sály a TV obrazovka (`/e/tech-forward/now` a `/display`):**
   - Kliknite na **„What’s on now“**.
   - Vidíte všetky 4 paralelné sály naživo (`Main Stage`, `Room Alpha`, `Room Beta`, `Innovation Lab`) s aktuálnym obsadením a zvýraznenou vlastnou session **„★ In my agenda“**.
   - Kliknite na **„Open TV view“** (`/e/tech-forward/display`) a ukážte veľkoplošný foyer displej (kláves `d` skryje/zobrazí demo hodiny, `f` prepne celú obrazovku). Vráťte sa späť na **„Now“**.
3. **Check-in a Live Q&A v session (`/e/tech-forward/sessions/s-5`):**
   - Otvorte živú prednášku **„From LLM prototype to production“**.
   - V pravom paneli kliknite na **„Check in“** → stav sa prepne na **„Checked in“**.
   - V sekcii **„Live Q&A“** napíšte otázku (napr. *„How do you evaluate latency vs. cost in production?“*) a kliknite na **„Ask question“**.
4. **Pohľad organizátora (`petra@techforward.example`):**
   - V pravom hornom menu avatara kliknite na **„Sign out“**, prejdite na **„Sign in“**, zadajte `petra@techforward.example` (Petra Šimková) a potvrďte čerstvý e-mailový odkaz.
   - Otvorte menu avatara → **„Organizer“** (`/e/tech-forward/admin`, **„Event control“**): ukážte súhrnné čísla (**„Breakout seats booked“**, **„On waitlists“**, **„Checked in“**) a tabuľku **„Session fill rate & feedback“**.
   - V bloku **„Send announcement“** prepnite typ na **„Important“** (*Amber banner for everyone*), napíšte napr. *„Workshop room Beta now has extra power strips in the front row.“* a kliknite na **„Publish announcement“**.
   - Poukážte na oranžový banner pod hornou lištou naprieč celou aplikáciou (a zároveň na TV pohľade `/display`). Banner ukazuje vždy najnovší oznam, ak je typu „Important“.
   - *(Voliteľne: na `/e/tech-forward/sessions/s-5` kliknite pri Alexovej otázke na **„Mark answered“**.)*

---

## 3. dejstvo — Po evente: fotky a spätná väzba (~45 s)

**Cieľ:** Uzavrieť zážitok hosťa zdieľanými fotkami a zberom spätnej väzby v reálnom čase.

1. **Posun času po evente:**
   - Prepnite sa späť na hosťa (**„Sign out“** → zadať `alex@guest.example` → potvrdiť nový e-mailový odkaz), na **„Home“** v **„Demo clock“** kliknite na **„Day after“**.
   - Hero zobrazí **„Thank you for coming“** s hlavnými tlačidlami **„See the photos“** a **„Rate my sessions“**.
2. **Galéria momentov (`/e/tech-forward/gallery`):**
   - Kliknite na **„See the photos“**.
   - Ukážte ukážkové fotky z foyera, Main Stage keynote, breakouts aj strešnej terasy a prepnite filter **„All“ → „Sessions“ → „Event moments“**.
   - *(Poznámka: ako organizátor Petra môžete priamo cez **„Share a photo“** nahrať aj živú fotku z publika.)*
3. **Hodnotenie prednášky (`/e/tech-forward/sessions/s-5#feedback`):**
   - Otvorte navštívenú session **„From LLM prototype to production“** (napr. cez **„My day“** alebo **„Home“ → „Rate your sessions“**).
   - V sekcii **„How was it?“** vyberte **5 hviezdičiek**, dopíšte krátky komentár a kliknite na **„Send feedback“**.
4. **Vyhodnotenie pre organizátora:**
   - Po novom prihlásení cez e-mail `petra@techforward.example` otvorte **„Organizer“** (`/e/tech-forward/admin`): karta **„Average rating“** sa okamžite aktualizuje a kliknutím na hodnotenie v tabuľke **„Session fill rate & feedback“** zobrazíte detailné rozdelenie hviezdičiek aj komentáre.

---

## Záver pitchu (~15 s) + upratanie

- **Znovupoužiteľnosť (20 % hodnotenia):** Celý obsah (event, miestnosti, tracky, speakri, program, Wi-Fi aj praktické info) je čisto dátová konfigurácia bez hardkódovania pre TECH FORWARD — ďalší event stačí pridať ako konfiguráciu.
- Po prezentácii sa prihláste ako **organizátor** (`petra@techforward.example`) a kliknite v **„Demo clock“** na **„Reset demo“**, aby aplikácia zostala čistá pre porotu. Tlačidlo vidí len organizátor.
