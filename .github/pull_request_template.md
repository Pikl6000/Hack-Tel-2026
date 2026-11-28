<!-- Názov PR: [<ID issue>] <názov issue>, napr. [M1-13] Fotky môže pridávať len admin (organizer) -->

## Čo bolo spravené

<!-- Krátko, rozdelené podľa časti: Backend / Frontend / Shared / Docker / Docs. Pri nových endpointoch uveď metódu, cestu a návratové kódy. -->

-

## Ako otestovať

<!-- Presné kroky, ktoré reviewer zopakuje: príkaz, demo účet (jana@ / alex@ / petra@), demo clock, curl s očakávaným status kódom. -->

1. `npm run docker:dev:detached`
2.

## Overené

- [ ] `npm run lint && npm run typecheck && npm test && npm run build` prešli lokálne
- [ ] Zmenu som vyskúšal vo vlastnom Dockeri (`npm run docker:dev:detached`): UI v prehliadači, API cez curl vrátane 401/403/404
- [ ] `npm run docker:prod && npm run smoke` prešli
- [ ] Nový endpoint je v tabuľke API v README, nová env premenná v `.env.example`
- [ ] Kód písal AI agent (uveď ktorý) a ja som ho prečítal

## Poznámky

<!-- Čo nie je overené, známe obmedzenia, follow-up issues. -->

<!-- Ak PR rieši issue: Closes #<číslo> -->
