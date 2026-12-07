# Feature Specification: Redizajn klientskej apky

**Feature Branch**: `claude/funny-wright-hg586l`

**Created**: 2026-11-28

**Status**: Implemented (v17 Volt; v18 voliteľná téma Matrix v Nastaveniach)

**Input**: User description: "Komplet UI redesign, aby to vyzeralo mega cool. Krásna, super sa
používa, intuitívna, proaktívna."

**Nadväzuje na**: [001 baseline](../001-fitko-baseline/spec.md) (US1–US7) – funkcie ostávajú,
mení sa vzhľad a priebeh tréningu. Dáta v tabuľke sa nemenia (constitution I).

## Princíp

Apka sa používa vo fitku medzi sériami, jednou rukou, často s potom na prstoch. Má:

- **vyzerať ako športová apka**, nie ako formulár: veľké čísla, výrazná typografia, energia;
- **viesť tréningom**: vždy je jasné, čo robiť teraz (ktorý cvik, ktorá séria, koľko pauza);
- **myslieť za klienta (proaktívna)**: sama pripomenie, poradí a pochváli.

## User Scenarios & Testing *(mandatory)*

### User Story 1 – Domov „Dnes“ (Priority: P1)

Po otvorení apka ukáže, čo je dnes: veľkú kartu dnešného tréningu (deň, zameranie, počet
cvikov, odhad času) s jedným tlačidlom „Začať tréning“, pás dní týždňa so stavom, rannú váhu
na jedno ťuknutie a proaktívne karty (tip k tréningu, nedeľné fotky, pripomenutie váženia).

**Acceptance Scenarios**:

1. **Given** dnes je tréningový deň, **When** klient otvorí apku, **Then** prvé, čo vidí, je
   karta dnešného tréningu s tlačidlom „Začať tréning“.
2. **Given** dnes nie je tréningový deň, **When** otvorí apku, **Then** vidí „Dnes voľno“
   a najbližší tréning (napr. „Zajtra Deň 3 · Pull“).
3. **Given** dnes ešte nie je zapísaná ranná váha, **When** otvorí apku ráno, **Then** karta
   váhy je hore a stačí upraviť číslo (predvyplnené včerajšou hodnotou) a ťuknúť „Uložiť“.

### User Story 2 – Tréning po sériách (Priority: P1)

Tréning ide po cvikoch a v rámci cviku **po sériách**. Pri aktuálnej sérii sú veľké ovládače
váhy (± krok) a opakovaní (±), predvyplnené plánom trénera. „Séria hotová“ ju uloží a spustí
pauzu. Po poslednej sérii klient ťukne RPE a ide na ďalší cvik. Do tabuľky sa zapíše v
doterajšom tvare (`3x10`, ak sú všetky série rovnaké, inak `10, 9, 8`).

**Acceptance Scenarios**:

1. **Given** cvik 3 × 10 pri 62,5 kg, **When** klient otvorí cvik, **Then** vidí plán, minulý
   výkon a 3 série; aktuálna má predvyplnené 62,5 kg a 10 opakovaní.
2. **Given** aktuálna séria, **When** klient ťukne „Séria hotová“, **Then** séria sa označí,
   spustí sa pauza a ďalšia séria sa predvyplní hodnotami práve dokončenej.
3. **Given** posledná séria je hotová, **When** klient vyberie RPE, **Then** výsledok cviku sa
   zapíše do tabuľky (offline do fronty) a apka ponúkne ďalší cvik.
4. **Given** superset alebo nerovnaký zápis, **When** klient chce zapísať po starom, **Then**
   má k dispozícii rýchly zápis celého cviku (ako doteraz).

### User Story 3 – Pauza medzi sériami (Priority: P1)

Po sérii sa automaticky spustí odpočet pauzy (z poznámky trénera, napr. „pauza 2 min“, inak
90 s). Veľký kruh s časom, +30 s, Preskočiť, a čo nasleduje. Na konci telefón zavibruje.
Odpočet sedí aj po zamknutí obrazovky a návrate do apky.

### User Story 4 – Proaktívne tipy a rekordy (Priority: P2)

- pri cviku: porovnanie s minulom a povzbudenie („minule ľahko pri RPE 7 – dnes +2,5 kg“),
  upozornenie na poznámku trénera;
- **osobný rekord** (najvyššia váha alebo objem cviku) sa ukáže hneď pri sérii aj v súhrne;
- domov: pripomenutie váženia, nedeľných fotiek, „4 dni bez tréningu“.

### User Story 5 – Súhrn s oslavou (Priority: P2)

Po tréningu: čas, počet sérií a cvikov, rekordy, objem pri každom cviku so zmenou oproti
minulému týždňu (bez celkového objemu – spec 003), RPE tréningu a uloženie.

### User Story 6 – Progres (Priority: P2)

Samostatná obrazovka: zoznam cvikov s mini grafom a trendom (ako v trénerovom paneli), detail
cviku (váha, objem, rekord), ranná váha a fotky.

### Edge Cases

- Žiadny signál → všetko funguje, zápisy čakajú vo fronte (constitution III).
- Klient zatvorí apku uprostred cviku → po otvorení pokračuje na tej istej sérii.
- Tréner zmení cvik počas tréningu → zápis sa odmietne ako doteraz (constitution II).
- Superset a „Ok“ → rýchly zápis celého cviku ostáva.

## Requirements *(mandatory)*

- **FR-001**: Nový vizuálny štýl (typografia, farby, ikony, animácie) pre všetky obrazovky.
- **FR-002**: Navigácia: spodná lišta Dnes · Týždeň · Progres; tréning ako režim na celú
  obrazovku.
- **FR-003**: Zápis po sériách s ovládačmi ±, predvyplnenými plánom a predošlou sériou; zápis do
  tabuľky v existujúcom formáte.
- **FR-004**: Automatická pauza po sérii (z poznámky trénera alebo predvolená), vibrácia,
  +30 s, preskočiť; prežije zamknutie obrazovky.
- **FR-005**: Proaktívne karty a tipy (US4); osobné rekordy.
- **FR-006**: Rozpracovaný tréning prežije zatvorenie apky.
- **FR-007**: Všetky doterajšie funkcie (baseline 001) ostanú dostupné.
- **FR-008**: Funguje offline vrátane písma (žiadne písma ani skripty z cudzích serverov počas
  behu – constitution VI).

## Success Criteria *(mandatory)*

- **SC-001**: Zápis jednej série = 1 ťuknutie (ak klient robí podľa plánu).
- **SC-002**: Klient do 2 sekúnd od otvorenia vie, čo má dnes robiť.
- **SC-003**: Klient hodnotí novú apku ako „mega cool“ (subjektívne, porovnanie s v16).

## Assumptions

- Jedna váha na cvik (rovnaká pre všetky série); rôzna váha po sériách sa zapíše do poznámky.
- Smer vzhľadu sa vyberie z prototypu (3 farebné varianty).
- Zvuk na konci pauzy len pri otvorenej apke (iOS nedovolí viac bez push notifikácií).
- **FR-009** *(v18)*: V Nastaveniach výber vzhľadu Volt / Matrix; uložený len v zariadení; Matrix
  má jemný animovaný „padajúci kód“ v pozadí (pri obmedzení pohybu len statický).

## Zmena po spätnej väzbe (v19, 2026-11-28)

- **US2 – zápis cviku naraz (nahrádza zápis po sériách)**: klient nechce zadávať každú sériu
  zvlášť. Cvik sa zapisuje jedným formulárom: **Série · Opakovania · Váha** (ovládače ±,
  predvyplnené plánom alebo minulým výkonom), RPE, poznámka, „Uložiť cvik“. Nerovnaké série
  (`10, 9, 8`) cez „Iný zápis“ (voľný text ako doteraz). Superset (2–3 cviky, rovnaké série)
  má rovnaký formulár: spoločné Série a pre každý cvik Opakovania · Váha · RPE, predvyplnené
  plánom trénera (`2x~12 BOTH`, `30-25` → 30 kg a 25 kg); zapíše sa ako `2x12 a 2x11`, `30 a 25`.
- **US3 – pauza na požiadanie** *(v32 zrušené – klient ani tréner časovač nechcú)*: tlačidlo „⏱ Pauza“ spustí odpočet (dĺžka z poznámky trénera,
  inak 90 s); už sa nespúšťa automaticky.
- **Prepínanie cvikov**: očíslované krúžky hore (ťuknutie), **swipe doľava/doprava** a tlačidlá
  „‹ Predošlý / Ďalší ›“ dole. Pásiky ako v Instagram stories neboli zrozumiteľné.
- SC-001 sa mení na: zápis celého cviku podľa plánu = 1 ťuknutie (Uložiť).
- **FR-010** *(v20)*: na výber aj vzhľady **Ember** a **Ice** z prototypu (spolu 4: Volt, Ember, Ice, Matrix).

## Zjednodušenie (v22, 2026-11-28)

Rovnaký princíp ako v Progrese (spec 005): čo najmenej textu a sekcií.

- **Dnes**: len pozdrav, plamienok s počtom týždňov v rade, ranná váha (bez trendu a popisov),
  karta tréningu (Dnes · Deň · prvý cvik · počet cvikov a čas, bez zoznamu cvikov a sérií),
  tipy len jedným riadkom. Pás týždňa a číslo verzie zmizli (týždeň je v záložke Týždeň, verzia
  v Nastaveniach).
- **Týždeň**: bez hlavičky „Plán od trénera“; deň = číslo, dátum a cviky. „Obnoviť plán“ dole.
- **Tréning**: krížik a čísla cvikov v jednom riadku; namiesto tabuľky Plán/Minule jeden riadok
  „Minule …“ (plán je predvyplnený vo formulári); cieľové RPE trénera je orámované tlačidlo;
  poznámka sa otvorí cez „+ Poznámka“; bez vysvetliviek a „potiahni ← →“.
- **Súhrn**: bez dlaždíc a podnadpisu; rekord = cvik, váha a štítok „↑ +2,5 kg“; objem pri cviku.

## Opravy z testovania (v25, 2026-11-29)

- Dvojité ťuknutie na „Uložiť cvik“ už neuloží aj ďalší cvik; rozpísaný „Iný zápis“ / superset
  prežije prepínanie cvikov aj zatvorenie apky; tréning sa dá dokončiť aj s vynechaným cvikom.
- Zápis z telefónu patrí k cviku podľa mena – keď tréner cvik na tom mieste zmení, starý zápis sa
  k novému cviku nepripíše.
- Pauza sa berie z poznámky cviku; z poznámky dňa len pri slove „pauza“. Pauza aj pri „Iný zápis“.
- Rekordy pri zápise aj v súhrne podľa spec 005 (váha, opakovania, objem).
- Dochádzka v Progrese ráta aj čiastočne odcvičený tréning; séria týždňov sa po dlhej pauze
  vynuluje; ± váhy pod 15 kg po celých kg; RPE sa zapisuje s desatinnou čiarkou; chyby po slovensky
  a po návrate signálu sa plán obnoví sám; X v tréningu otvorenom z Týždňa vráti do Týždňa.

## Opravy zo stres testov (v29, 2026-11-29)

- Fronta zápisov: počas odosielania sa dá ten istý cvik uložiť znova bez straty iného zápisu;
  zaseknutá požiadavka má limit 25 s a fronta sa sama skúša každých 30 s.
- Obnovenie plánu počas uloženia už nezmaže práve uložený výsledok; zápis, ktorý tabuľka odmietla
  (tréner zmenil cvik), ostane viditeľný v pruhu „Nezapísané do tabuľky“.
- Rozpísané hodnoty patria k cviku podľa mena; desatinná čiarka pri písaní váhy prežije
  prekreslenie; váha nad 500 kg sa neuloží bez opravy; poznámka zo zápisu sa pri úprave neprepíše.
- Jednoduchý formulár len pre rovnaké série s opakovaniami (pyramída „10, 9, 8“ a cviky na čas →
  Iný zápis). Rozpracovaný tréning sa po 12 h neotvára sám a nezmyselné trvanie sa nepredvyplní;
  minúty a RPE v súhrne prežijú prekreslenie.
- Nastavenia: rozpísané polia sa nestratia; odkaz #setup= overí skript a pri zmene sa opýta.
- Poškodené dáta v pamäti telefónu apku nezaseknú; plná pamäť sa ohlási.
- Dni bez dátumu sa v histórii zoraďujú podľa týždňa; „Ok“ bez váhy ráta váhu z plánu aj v Progrese;
  vynechaný deň v Týždni je označený; skratky (DB, OHP, RDL) ostávajú veľkými písmenami.
- 2.–3. kolo: dočasné chyby skriptu sa opakujú (konečné sú len konflikty a chyby nastavenia), jedna
  chybná položka neblokuje ostatné; pruh „Nezapísané“ má „Skúsiť znova“ a „Rozumiem“ (konflikt sa
  zahodí, inak hodnoty ostanú v telefóne); rozpísané hodnoty idú s cvikom aj pri presune či výmene
  poradia; tvar dát v pamäti sa pri štarte overí; časové limity aj pre načítanie plánu a fotky.
- v30: superset sa zapisuje rovnakými ovládačmi ± ako jeden cvik (namiesto textového „Iného zápisu“).
- v31: návrh nového týždňa berie váhu supersetu „30-25“ ako váhu pre každý cvik (nie rozsah); skrytá hláška v paneli už nevytŕča pri spodnom okraji.
- v32: časovač pauzy odstránený úplne (tlačidlo „⏱ Pauza“, odpočet, vibrácia, zvuk) – zbytočná komplikácia, nepoužíva sa. Pod formulárom ostáva len „Iný zápis“.
- v33: superset aj s „ + “ medzi cvikmi („2X~9 + 2X~14“, „12 + 6“) má formulár s ±; každý cvik supersetu má vlastné série; nevyplnený formulár sa predvyplní nanovo, keď tréner zmení plán (predtým ostala stará váha).

- **v34:** Pole „Poznámka pre trénera“ je vo formulári cviku (aj supersetu) vždy viditeľné, už nie za odkazom „+ Poznámka“. Zapisuje sa do stĺpca NOTES vo výkone (napr. BE pri 6. cviku).
