# Last Standing i Grimoire

## Skapa en kampanj

1. Öppna startsidan och välj **Last Standing** i raden med spel.
2. Tryck på **Ny Last Standing-kampanj**. Spelet är redan valt.
3. Bocka för de valbara regler du vill ha. Husreglerna för ensamspel finns inte i boken och är av tills du väljer dem.
4. Ge överlevaren ett namn, välj startnivå och klass och svara på bakgrundsfrågorna. Färdigheterna räknas ut medan du väljer.
5. Skriv en premiss om du vill och tryck på **Skapa och börja spela**.

## Spela

Skriv vad du gör. När något ska avgöras visas slaget ovanför textfältet med tärning, bonus och sida i boken. Tryck på **Slå**, eller välj **Egna tärningar** och skriv in vad du slog. Under svaret öppnar **Så avgjordes det** uträkningen.

Appen räknar hälsa, ammunition, material och fynd. AI:n föreslår och berättar men kan inte ändra siffrorna. Ett slag som väntar finns kvar om du laddar om sidan eller tappar anslutningen.

## Växla till D&D och tillbaka

Tryck på **Byt spel** uppe till höger i spelvyn och välj kampanj. Text du inte har skickat och slag som väntar ligger kvar i den kampanj du lämnar. Du kan också ha spelen öppna i var sin flik.

## AI och användning

Kugghjulet i sidhuvudet leder till **Inställningar**. Där väljer du Sparsam, Balanserad eller Utförlig och ser antal anrop, token och beräknad kostnad per modell.

# Drift

## Migrering

Kör `supabase/migrations/019_game_systems.sql` **innan** den nya koden publiceras. Den kan köras flera gånger. Alla befintliga kampanjer får spelet D&D och regelversion 5.5e. D&D fungerar även före migreringen, men Last Standing, nivåvalet och användningsvyn kräver den.

Gör så här:

1. Ta en säkerhetskopia av databasen.
2. Prova på en lokal kopia: `bash supabase/tests/019.sh`. Skriptet startar en tillfällig Postgres i Docker, kör alla migreringar, kör 019 två gånger, återställer och kör upp igen. Det ansluter aldrig till Supabase.
3. Klistra in filen i Supabase SQL Editor och kör.

## Återställning

Kör `supabase/rollbacks/019_game_systems_down.sql` och publicera sedan den tidigare koden. Skriptet stannar om det finns kampanjer i andra spel än D&D, eftersom den gamla koden skulle läsa dem som D&D. Exportera och ta bort dem först. Återställningen tar också bort användningsstatistik, nivåval, scensammanfattningar, slagförklaringar och hur böckerna är sorterade.

## Böcker

Under **Regelböcker** väljer du spel och sorts bok vid uppladdning. Äldre böcker saknar spel: de används bara i kampanjer som fanns före migreringen tills du sorterar dem.

Grundboken till Last Standing är skannad och saknar text. Den går därför inte att söka i, och uppladdning ger inga träffar. Reglerna finns i appen, så du behöver den inte för att spela.

## Privata filer

`private/` ignoreras av Git och Vercel. Där ligger sidbilder, OCR och de ifyllbara bladen. Lägg en kopia av boken som `private/last-standing/book.pdf` om testet ska kontrollera att regelkartan hör till samma version.

De ifyllbara bladen skapas så här:

```bash
python3 scripts/sheets/make-fillable.py "<mappen med de tre PNG-filerna>" private/last-standing/blad
```

## Lokal start

`.env` pekar på det riktiga Supabase-projektet. Använd testdatabasen när du provar något:

```bash
npm run test:e2e:local
```

Den startar appen, servern, en databas i minnet och simulerade modeller, utan nätverk och kostnad. Kör flera delar samtidigt genom att ge dem olika `SLOT`:

```bash
SLOT=1 npm run test:e2e:local -- games.spec.ts
```

För vanlig utveckling mot projektet i `.env`:

```bash
npm run dev:all
```
