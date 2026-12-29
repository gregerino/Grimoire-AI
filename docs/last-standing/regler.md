# Regler i Last Standing: vad appen gör

Listan bygger på [regelkarta.json](regelkarta.json), som hör till exakt den version av boken vars innehållshash står där. `server/games/rule-map.test.ts` kontrollerar att varje test i kartan finns och att sidomvandlingen går ihop.

PDF-sidan är sidnumret i filen, trycksidan det som står på sidan. Testerna finns i `src/games/last-standing/engine.test.ts`, `fellow.test.ts` och `server/routes/last-standing-turn.test.ts`.

## Appen räknar

| Regel | Trycksida | PDF-sida | Test |
|---|---|---|---|
| Prövningar, naturligt slag och kritiskt | 14, 27 | 20, 35 | meets difficulty 7 with a natural 6 and +1<br>judges criticals on the natural value, not the total<br>refuses impossible dice |
| Startnivå, klass och bakgrund | 26, 27, 28, 29 | 34, 35, 36, 37 | gives a citizen +1 Maintenance and Scavenging and nothing else<br>starts the three tiers with the equipment on p. 27 |
| Färdighet med T12 | 32 | 40 | upgrades only the chosen skill to a d12 |
| Uppgraderingar för piller och delar | 31, 32, 33, 34 | 39, 40, 41, 42 | takes tiers in order and charges each price<br>refuses upgrades during a fight<br>lets Resilience reroll a failure, up to the daily limit |
| Arbetsbänk, vapenuppgraderingar och verktygsnivå | 39, 60, 70 | 48, 69, 79 | asks for the right tool level on weapon upgrades |
| Söka igenom platser | 104, 105, 106, 107 | 117, 118, 119, 120 | keeps the difficulty of a place once it is set<br>finds one item, two on a critical, and then the place is empty<br>rolls the number of attempts only with the optional rule<br>gives disadvantage in the dark without a flashlight |
| Laddat, reserv och omladdning | 78 | 88 | moves rounds from the reserve and never invents any<br>loads two revolver rounds per action in combat |
| Tillverkning och bärgränser | 25, 72, 108 | 33, 81, 121 | uses the exact materials and stops at three |
| Förbandslåda och läkning | 110 | 123 | heals 10 + the Medicine check, never above the maximum |
| Initiativ, rundor och handlingar | 77, 78 | 87, 88 | plays a round: shoot, then dodge, then the next round<br>allows one action per round |
| Skada, kritisk träff, skydd och pansar | 82, 83, 111 | 92, 93, 124 | lets the player choose doubled or maximum damage on a critical<br>subtracts armor and helmet from damage<br>gives cover only against shots<br>doubles the damage on a natural 1 dodge |
| Närstrid, slitage, kontring och shiv | 65, 77, 79, 83 | 74, 87, 89, 93 | breaks a melee weapon on a natural 1 and wears it on hits<br>combines melee attackers into one harder dodge<br>offers the shiv when an infected gets through<br>gives a free attack when leaving arm's length, then the turn goes on |
| 0 hälsa, död och sårtabell | 84, 86 | 94, 96 | goes to 0 first and dies on the next damage<br>rolls on the wound chart when a human deals 30 or more |
| Bett, sporer och gasmask | 85, 90, 111 | 95, 101, 124 | checks for a bite at 0 health<br>infects after three turns of spores without a mask, p. 111 |
| Fynd efter strid | 105 | 118 | drops the weapon and gear of humans, but nothing from infected |
| Smyga och tyst dödande | 81, 82 | 91, 92 | kills silently with a shiv from behind<br>makes humans alert first, but infected attack at once |
| Valbara regler: moral, trauma, Grounded, sökförsök | 30, 35, 36, 37, 104 | 38, 43, 44, 45, 117 | doubles damage in Grounded only<br>rolls the number of attempts only with the optional rule |
| Partnerns egna värden när man lyfter varandra | 80 | 90 | adds both rolls when boosting, with the right skill for each |
| Följeslagare som vårdar skador | 84 | 94 | shows the whole calculation and doubles before the ceiling<br>uses the last kit once<br>cannot reach someone who is not here |

## Spelledaren bestämmer

| Regel | Trycksida | PDF-sida | Test |
|---|---|---|---|
| Svårighet för allmänna prövningar | 104 | 117 | saves the proposed roll before the dice, and hides the difficulty |
| Avstånd i strid | 77, 78, 79 | 87, 88, 89 | plays a round: shoot, then dodge, then the next round |
| Byteshandel och belöningar | finns inte i boken | – | gives things only through an offer the player accepts |

## Husregel, avstängd från början

| Regel | Trycksida | PDF-sida | Test |
|---|---|---|---|
| Husregler för ensamspel: soloräddning, hjälpande hand | finns inte i boken | – | rescues once, only with the house rule<br>needs company to boost |

## Återstår

| Regel | Trycksida | PDF-sida | Test |
|---|---|---|---|
| Resor, häst och fordon | 113, 114, 115 | 127, 128, 129 | inget |
| Infektionsskanner och specialföremål | 111 | 124 | inget |

## Tolkningar att stämma av mot boken

Där boken är otydlig har jag valt en läsning och skrivit ut den här. Säg till om ni spelar på ett annat sätt.

- **Svårighet för allmänna prövningar** (s. 104): Boken ger skalan 5/7/9/11 för sökning. Samma skala används för övriga prövningar, och spelledaren väljer steg.
- **Arbetsbänk, vapenuppgraderingar och verktygsnivå** (s. 39, 60, 70): Pistolens uppgradering för omladdning från tomt saknar verktygsnivå i boken. Nivå 1 används.
- **Söka igenom platser** (s. 104, 105, 106, 107): Lyckat ger ett föremål och kritiskt ett till. Ammunition i allmänna fynd räknas som ett skott. Pillertabellens överlapp läses som 1–2 och 3–4.
- **Laddat, reserv och omladdning** (s. 78): Vapen är laddade från start utan reserv. Utanför strid fyller en omladdning magasinet.
- **Skada, kritisk träff, skydd och pansar** (s. 82, 83, 111): Fienders väst och hjälm drar 1T8 respektive 1T4 tills AP slår igenom.
- **Närstrid, slitage, kontring och shiv** (s. 65, 77, 79, 83): Flera närstridsfiender ger en gemensam undanmanöver: högsta svårigheten +1 per extra fiende. En lyckad kontring slår först och stoppar attacken.
- **0 hälsa, död och sårtabell** (s. 84, 86): Nästa skada vid 0 hälsa dödar.
- **Fynd efter strid** (s. 105): Tabellen används bara för människor. Tappade skjutvapen är tomma.
- **Avstånd i strid** (s. 77, 78, 79): Appen håller reda på armlängd, nära och långt bort. Spelledaren väljer startläge och skydd.
- **Valbara regler: moral, trauma, Grounded, sökförsök** (s. 30, 35, 36, 37, 104): Alltid av tills spelaren väljer dem.
- **Byteshandel och belöningar** (s. –): Spelledaren föreslår och spelaren godkänner. Appen drar och lägger till.
- **Automateld**: en salva räknas som tre skott.
- **Farligt sikte när man är ensam**: ett misslyckande skadar överlevaren med en vapentärning, eftersom ingen annan finns att träffa.
- **Skakad**: +2 på undanmanöver och −1 Elusive ger tillsammans +1.
- **Fördel och nackdel**: två tärningar slås och den högsta eller lägsta räknas.
- **Ljuddämpare** (s. 70): bara för pistoler.
- **Pipe** står två gånger i vapenlistan och finns en gång i appen.
