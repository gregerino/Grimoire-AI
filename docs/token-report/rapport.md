# Tokenåtgång före och efter

Målet var minst 30 procent färre token in per drag i långa sessioner. Det är nått för båda spelen och båda modellerna: −34,7 % i D&D och −43,6 % i Last Standing.

## Vad som är mätt

Samma 60 drag har spelats genom den riktiga servern före och efter ändringarna, med databas i minnet och färdigskrivna modellsvar. Texten som skickades är räknad med en lokal tokenräknare (`o200k_base (calculated)`). Inget har skickats till någon leverantör, och inget har kostat pengar.

- **Räknat lokalt:** antal anrop, token in och ut, hur stor del av texten som är oförändrad från förra draget.
- **Beräknat:** kostnaden, efter listpris.
- **Inte mätt:** verkliga cacheträffar, resonemangstoken, svarstid och berättelsens kvalitet. Claude räknar token på ett annat sätt än räknaren här, så de absoluta talen för Claude är ungefärliga. Förändringen i procent påverkas mindre.
- Raden "före" för Last Standing är samma drag i den gamla D&D-koden, eftersom spelet inte fanns.

## Token

| Spel | Modell | In per sent drag | Ändring | In, 60 drag | Ut, 60 drag | Anrop | Oförändrat från förra draget |
|---|---|---|---|---|---|---|---|
| D&D | claude-sonnet-4-6 | 10 487 → 6 844 | −34,7 % | 632 951 → 412 496 | 19 454 → 13 760 | 121 → 128 | 5 104 |
| D&D | gpt-6.3-astra | 10 484 → 6 841 | −34,7 % | 632 780 → 412 325 | 19 454 → 13 760 | 121 → 128 | 5 110 |
| Last Standing | claude-sonnet-4-6 | 10 494 → 5 923 | −43,6 % | 633 372 → 357 240 | 19 374 → 13 680 | 121 → 128 | 4 119 |
| Last Standing | gpt-6.3-astra | 10 492 → 5 921 | −43,6 % | 633 259 → 357 123 | 19 374 → 13 680 | 121 → 128 | 4 125 |

Anropen efter är 60 för berättelsen, 15 i bakgrunden och 53 sökningar. Bakgrundsanropen har blivit fler eftersom äldre delar av scenen nu sammanfattas i stället för att skickas om och om igen. De ingår i summorna. Löftet från sessionens början fanns kvar i sista draget i alla körningar. Svaren är simulerade och kortare efteråt, så token ut visar gränserna och inte hur en modell faktiskt skriver.

## Beräknad kostnad i dollar, 60 drag

| Spel | Modell | Före | Efter, utan cacheträffar | Ändring | Lägsta möjliga, med full cache |
|---|---|---|---|---|---|
| D&D | claude-sonnet-4-6 | 2,19 | 1,44 | −34,1 % | 0,63 |
| D&D | gpt-6.3-astra | 5,84 | 3,85 | −34,1 % | 1,56 |
| Last Standing | claude-sonnet-4-6 | 2,19 | 1,28 | −41,7 % | 0,62 |
| Last Standing | gpt-6.3-astra | 5,84 | 3,40 | −41,7 % | 1,55 |

Lägsta möjliga förutsätter att varje drag träffar cachen och räknar inte med påslaget för att skriva till den (Claude 1,25 gånger, OpenAI 10 dollar per miljon). Resonemangstoken hos OpenAI betalas som token ut och är inte med. Räkna alltså med något däremellan, och högre för OpenAI.

Priser per miljon token, kontrollerade 2026-12-28: claude-sonnet-4-6 3 in, 0,30 ur cache, 15 ut. gpt-6.3-astra 8 in, 0,40 ur cache, 40 ut.
Källor: [Claude](https://platform.claude.com/docs/en/models/sonnet-4-6/overview), [OpenAI, priser](https://developers.openai.com/api/docs/pricing), [OpenAI, modell](https://developers.openai.com/api/docs/models/gpt-6.3-astra).

## Var token hamnar i ett sent drag

| Del | Före | D&D efter | Last Standing efter |
|---|---|---|---|
| Instruktioner och kampanjfakta | 6 534 | 4 340 | 3 343 |
| Utdrag ur böcker | 1 918 | 749 | 747 |
| Minnen | 596 | 697 | 697 |
| Läget nu | 115 | 133 | 211 |
| Samtalet | 1 309 | 600 | 600 |

## Kvar att vinna

1. **Instruktionerna är störst**, 4 340 token i D&D. De ligger först och kan cachas, så de kostar främst när cachen har hunnit gå ut mellan dragen. Kontrollera andelen ur cache i Användning efter några riktiga sessioner innan du kortar mer.
2. **Resonemang** kan bli den största posten för gpt-6.3-astra. Jämför kolumnen i Användning innan du ändrar nivå.
3. **Sökning i böcker** görs i nästan varje drag när kampanjen har böcker. Texten är liten, men sökningen kan begränsas till regelfrågor om den sällan ger träff.
4. claude-sonnet-4-6 finns kvar till tidigast 2027-02-17. Appen använder claude-sonnet-5-6 sedan 2026-12-28. Siffrorna ovan är mätta före bytet.

## Köra om mätningen

```bash
npx tsx scripts/bench/token-benchmark.ts after
```
