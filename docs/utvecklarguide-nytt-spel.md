# Lägga till ett spel

Ett spel består av fyra delar som registreras på var sitt ställe. Saknas en del slår kontraktstestet larm (`server/games/contract.test.ts`), och spelet visas aldrig med D&D:s regler i stället.

## 1. Beskrivningen

Skapa `src/games/<id>/info.ts` efter mönstret i [last-standing/info.ts](../src/games/last-standing/info.ts) och lägg till den i `GAMES` i [registry.ts](../src/games/registry.ts).

- `id` sparas på varje kampanj. Ändra det aldrig och återanvänd det inte.
- `rulesets` har den nyaste versionen först. Låt gamla versioner stå kvar så länge det finns kampanjer som använder dem.
- `features` styr vad som visas. `rule-engine` betyder att servern räknar och sparar utfall.
- Valbara regler ur boken har `page`. Husregler har `houseRule: true` och `page: null`.

## 2. Servern

Skapa `server/games/<id>.ts` med ett `ServerGame` ([types.ts](../server/games/types.ts)) och lägg till det i `MODULES` i [index.ts](../server/games/index.ts).

- `instructions` är spelledarens regler. Texten cachas, så lägg inget som ändras under spelets gång där.
- `fields` är de fält modellen får skriva. Allt annat kastas.
- `engine` behövs bara med `rule-engine`. `view` är det enda webbläsaren får se, så ta bort svårigheter och fiendevärden där.

Skriv regelmotorn som ren kod utan databas och AI. Då kan den testas mot bokens tabeller.

Följeslagare har egna regler per spel. Skapa en `PartyEngine` i `server/games/party/<id>.ts` ([types.ts](../server/games/party/types.ts)) och koppla den i [party.ts](../server/services/party.ts). Utan en sådan går gruppen att läsa, men inget slås åt den.

## 3. Webbläsaren

Lägg till spelet i `UI` i [ui.ts](../src/games/ui.ts): formulär för karaktären, vad som saknas, sammanfattning och ett exempel på premiss. Ett spel med regelmotor har även `play` med statusrad, väntande slag och paneler.

`PlayProps` och `useGame` använder i dag Last Standings typer för handling och spelläge. Nästa spel med regelmotor behöver göra dem generiska. Spel utan regelmotor använder D&D-vyn och berörs inte.

## 4. Temat

Lägg till ett block `[data-theme='<tema>']` i [themes.css](../src/themes.css). Det måste sätta samma variabler som `neutral`, annars läcker färger från ett annat spel. Lägg bilder i `public/games/<id>/` i flera storlekar, med licenser för typsnitten bredvid.

## Kontrollera

```bash
npx vitest run server/games
```

Kontraktstestet körs för varje registrerat spel. Lägg dessutom till regeltester, en regelkarta som [Last Standings](last-standing/regelkarta.json) och ett webbläsartest där spelet är öppet bredvid ett annat.

Databasen behöver ingen ny migrering: `game_states` lagrar varje spels data som JSON tillsammans med `schema_version`.
