# Ändringsplan: två spel i Grimoire

Mål: Dungeons & Dragons fungerar som förut, Last Standing spelas med bokens regler, och nästa spel kan läggas till som en modul.

## Var D&D är inbyggt i dag

| Plats | Antagande | Åtgärd |
|---|---|---|
| `campaigns` | nivå 1, kaosfaktor 5, inget spel sparat | `system_id`, `ruleset_version`, `schema_version`, `game_settings` |
| `server/prompts/dm-system.ts` | en enda D&D-prompt, version "D&D 5.5e" | varje modul har egen kort instruktion |
| `server/routes/chat.ts` | AI:n skriver hälsa, plats och byte direkt | behålls för D&D, förbjuds för Last Standing |
| `match_documents_with_rulebooks` | söker i alla böcker oavsett spel | ny sökning avgränsad på spel och kampanj |
| dagbok, personer, bilder | "D&D adventurer", "Fantasy portrait" | text hämtas från modulen |
| spelvyn | T20, D&D-blad, följeslagare, facit för slag i text | paneler och slag styrs av modulen |
| skapa kampanj | klass, Forgotten Realms, D&D Beyond | guiden frågar först vilket spel |

Befintliga kampanjer är D&D 5.5e: det är den enda regelversion prompten någonsin har angett.

## Ordning

1. Regressionstester för D&D och uppmätt tokenbaslinje (klart, `docs/token-report/baseline.json`).
2. Register, migrering 019 med återställning, databastest.
3. Regelmotor för Last Standing: ren kod utan databas och AI, testad mot bokens tabeller.
4. Serverflöde: sparade slag, unika handlings-ID, versionskontroll, avgränsad sökning.
5. Modellprofiler, budget, scenminne, cache och användningsvy.
6. Gränssnitt: spelväljare, skapa kampanj, teman, spelvy, Byt spel.
7. Ifyllbara rollformulär, slutmätning, guider.

## Principer

- Ett okänt spel-ID ger ett fel. Det blir aldrig D&D. Bara kampanjer som saknar värde, alltså skapade innan spel fanns, räknas som D&D.
- Koden räknar. AI:n föreslår och berättar.
- Boken, sidbilder och OCR ligger i `private/` och följer aldrig med i Git, bygge eller prompt.
