# Följeslagare: leveransrapport

Byggt på grenen `feat/foljeslagare`. Inget är publicerat, inga produktionsdata är ändrade och inga betalda anrop är gjorda.

## Vad som finns nu

- **Gruppen** är en egen genväg och tredje flik i samma panel som Dagbok/Journal och Världen, i båda spelen.
- **Fråga om sällskap**, **Ge instruktion**, vård, överlämning, vänta, återförenas och skiljas åt lägger en redigerbar replik i spelfältet. Inget händer förrän spelaren skickar den.
- **Reglerna är skilda.** D&D 2024 och Last Standing D10 har var sin motor. Servern väljer efter kampanjens sparade spel och utgåva. Vid okänd utgåva kan gruppen läsas, och regelstöd väljs utan att kampanjens utgåva ändras.
- **Porträtt** fungerar likadant för alla personer i båda spelen. En bild skapas bara när spelaren trycker. En ny version ersätter den gamla först efter ett ja.

## Migrering

Kör `supabase/migrations/022_companions.sql` i Supabase SQL Editor **innan** koden publiceras. Den lägger bara till: `party_states`, `party_events`, `npc_appearances`, `npc_image_jobs` och funktionen `save_party_turn`. Utan den fungerar spelet som förut, men Gruppen och nya porträtt säger att migreringen saknas.

Prova först lokalt med `bash supabase/tests/022.sh`, som använder en tillfällig Postgres i Docker och aldrig ansluter till Supabase.

Återställning: `supabase/rollbacks/022_companions_down.sql`, därefter den tidigare koden. Personer, minnen och bilder ligger kvar. Gruppens medlemskap, värden och händelselogg försvinner, så exportera dem först enligt kommentaren i filen.

## Filer

| Del | Filer |
|---|---|
| Regler | `src/games/dnd/companion.ts`, `src/games/last-standing/fellow.ts`, `src/games/party/` |
| Server | `server/services/{party,portraits}.ts`, `server/games/party/`, `server/routes/{party,image,chat,game}.ts`, `server/prompts/party.ts` |
| Panel | `src/components/side/{party,Portrait,PersonCard,SidePanel}.tsx`, `src/hooks/useParty.ts`, `src/stores/portraitStore.ts`, `src/lib/party.ts` |
| Strid i D&D | `src/stores/combatStore.ts`, `src/components/combat/CombatTracker.tsx` |
| Borttaget | `src/components/campaign/NpcPortrait.tsx`, som ingen använde |

## Tester

| Kontroll | Utfall |
|---|---|
| Enhets- och servertester (`npx vitest run`) | 686 gröna, 1 överhoppat (kräver den privata boken) |
| Flödestester (`npm run test:e2e:local`) | 101 gröna: 82 befintliga och 19 nya |
| Migrering, omkörning och återställning (`supabase/tests/022.sh`) | grönt |
| Typkontroll, lint och bygge | inga fel |

Flödestesterna finns i `e2e-local/party.spec.ts`. De mäter 1440 × 900, 1280 × 720, 1024 × 768 och 390 × 844 med långa namn och saknad bild: inget får kapas, flikar och stängknapp ligger på en rad och tryckytorna är minst 44 px.

## Val jag har gjort

- En skickad tur i strid räknas som en runda.
- Automatiska porträtt av nya personer är borttagna, eftersom en bild alltid ska vara ett aktivt val. Platsbilder skapas som förut.
- Personer utan bild visar en neutral ikon i stället för första bokstaven.

## Återstår att verifiera

- **Riktiga modeller.** Språkmodellerna är simulerade i testerna. Hur väl spelledaren väljer handlingar, och hur följeslagarna låter, syns först i riktigt spel.
- **Riktiga bilder.** Bildtjänsten är ersatt i testerna. En provbild kostar pengar och kräver ditt godkännande.
- **Migrering 022 i Supabase.** Den är bara körd lokalt.
- **Riktig telefon.** 390 px är provat i Chromium på datorn, inte på en fysisk enhet.

## Skärmbilder

Personer och värden är testdata.

| D&D 2024 | Last Standing D10 |
|---|---|
| ![Gruppen](bilder/dnd-gruppen-1440.jpg) | ![Gruppen](bilder/last-standing-gruppen-1440.jpg) |
| ![Personkort](bilder/dnd-personkort-1440.jpg) | ![Ge instruktion](bilder/last-standing-instruktion-1440.jpg) |
| ![Strid](bilder/dnd-strid-1440.jpg) | ![Nere](bilder/last-standing-nere-1440.jpg) |
| ![Ny bild](bilder/dnd-ny-bild-1440.jpg) | ![1024 px](bilder/last-standing-grupp-lang-1024.jpg) |
| ![390 px](bilder/dnd-grupp-lang-390.jpg) | ![390 px](bilder/last-standing-grupp-lang-390.jpg) |
