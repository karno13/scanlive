// @ts-check
// Ready canons (series-canon.mjs) the app offers in the canon editor of any label, the ones meant
// for a label of that name first. Only lists the owner gave („porządna masterdata”, not a guess):
// the Horus Heresy novels, the Polish Warhammer bibliography and the Polish Warhammer 40,000
// editions (2026-11-28). A list for one label
// can be a part of the bibliography, numbered from 1 again.

const HORUS_HERESY = `01. Wywyższenie Horusa (Horus Rising)
02. Fałszywi Bogowie (False Gods)
03. Galaktyka w płomieniach (Galaxy in Flames)
04. Ucieczka Eisensteina (The Flight of the Eisenstein)
05. Fulgrim (Fulgrim)
06. Zstąpienie Aniołów (Descent of Angels)
07. Legion (Legion)
08. Bitwa o Otchłań (Battle for the Abyss)
09. Mechanicum (Mechanicum)
10. Z dziejów Herezji (Tales of Heresy)
11. Upadłe Anioły (Fallen Angels)
12. Tysiąc Synów (A Thousand Sons)
13. Nemezis (Nemesis)
14. Pierwszy Heretyk (The First Heretic)
15. Prospero w płomieniach (Prospero Burns)
16. Era Mroku (Age of Darkness)
17. Potępieńcy (The Outcast Dead)
18. Wybawienie utracone (Deliverance Lost)
19. ...I nie poznają co to strach (Know No Fear)
20. Prymarchowie (The Primarchs)
21. Krocząc w strachu (Fear to Tread)
22. Cienie zdrady (Shadows of Treachery)
23. Anioł Exterminatus (Angel Exterminatus)
24. Zdrajca (Betrayer)
25. Piętno Calth (Mark of Calth)
26. Vulkan żyje (Vulkan Lives)
27. Niezapamiętane Imperium (The Unremembered Empire)
28. Szramy (Scars)
29. Mściwy Duch (Vengeful Spirit)
30. Przekleństwo Pythosa (The Damnation of Pythos)
31. Spuścizna zdrady (Legacies of Betrayal)
32. Ogień Śmierci (Deathfire)
33. Wojna bez końca (War Without End)
34. Pharos (Pharos)
35. Oko Terry (Eye of Terra)
36. Ścieżka Niebios (The Path of Heaven)
37. Cicha wojna (The Silent War)
38. Anioły z Calibana (Angels of Caliban)
39. Pretorianin Dorna (Praetorian of Dorn)
40. Corax (Corax)
41. Władca Ludzkości (The Master of Mankind)
42. Garro (Garro)
43. Rozbite Legiony (Shattered Legions)
44. Karmazynowy Król (The Crimson King)
45. Tallarn (Tallarn)
46. Niszczycielski Sztorm (Ruinstorm)
47. Stara Ziemia (Old Earth)`;

const WARHAMMER = `# WARHAMMER – POLSKA BIBLIOGRAFIA

## I. WARHAMMER FANTASY

### Gotrek i Felix
1. Zabójca Trolli (Trollslayer)
2. Zabójca Skavenów (Skavenslayer)
3. Zabójca Demonów (Daemonslayer)
4. Zabójca Smoków (Dragonslayer)
5. Zabójca Bestii (Beastslayer)
6. Zabójca Wampirów (Vampireslayer)
7. Zabójca Gigantów (Giantslayer)
8. Zabójca Orków (Orcslayer)
9. Zabójca Ludzi (Manslayer)
10. Zabójca Elfów (Elfslayer)
11. Zabójca Szamanów (Shamanslayer)
12. Zabójca Zombi (Zombieslayer)
13. Droga Czaszek (Road of Skulls)
14. Miasto Potępionych (City of the Damned)
15. Królowa Węży (The Serpent Queen)

### Trylogia Sigmara
16. Młotodzierżca (Heldenhammer)
17. Imperium (Empire)
18. Bóg Król (God King)

### Malus Mroczne Ostrze
19. Klątwa Demona (The Daemon's Curse)
20. Pan Burzy (Bloodstorm)
21. Żniwiarz Dusz (Reaper of Souls)
22. Władca Zniszczenia (Warpsword)
23. Władca Ruin (Lord of Ruin)

### Genevieve
24. Czarnoksiężnik Drachenfels (Drachenfels)
25. Bestia w Aksamicie (Beasts in Velvet)
26. Wieczna Genevieve (Silver Nails)

### Ulrika
27. Zrodzona we krwi (Bloodborn)
28. Zaprzysiężona we krwi (Bloodforged)
29. Zahartowana we krwi (Bloodsworn)

### Thanquol i Rozpruwacz Kości
30. Szary Prorok (Grey Seer)
31. Świątynia Węża (Temple of the Serpent)
32. Zagłada Thanquola (Thanquol's Doom)

### Archaon
33. Władca Chaosu (Lord of Chaos)
34. Wszechwybraniec (Everchosen)

### Koniec Czasów
35. Powrót Nagasha (The Return of Nagash)
36. Upadek Altdorfu (The Fall of Altdorf)
37. Klątwa Khaina (The Curse of Khaine)
38. Świt Rogatego Szczura (The Rise of the Horned Rat)
39. Pan Końca Czasów (The Lord of the End Times)

### Pozostałe Warhammer Fantasy
40. Ambasador (The Ambassador)
41. Błędny rycerz (Knight Errant)
42. Chaos w Imperium (Mark of Chaos)
43. Honor Poległych
44. Inwazja (Invasion)
45. Klątwa Nekrarchy (The Necrarch)
46. Krew Gileada (Gilead's Blood)
47. Kroniki Chwały
48. Królestwo Chaosu
49. Magiczna pożoga (Magestorm)
50. Miasto Śmierci (City of the Damned)
51. Pałac Władcy Plag (The Palace of Plagues)
52. Piętno Chaosu (Mark of Chaos)
53. Piętno Potępienia (The Damned)
54. Posłaniec Śmierci
55. Powiernik krzywd (Grudge Bearer)
56. Pradawna krew (Ancient Blood)
57. Rota (The Enemy Within)
58. Runiczny Kieł (Runefang)
59. Szczurołap
60. Wewnętrzny wróg (The Enemy Within)
61. Wino Snów (Wine of Dreams)
62. Wojownicy Ulryka
63. Miecze Chaosu (The Swords of Chaos)
64. Szpony Chaosu (The Claws of Chaos)
65. Serce Chaosu (The Heart of Chaos)

---

## II. WARHAMMER AGE OF SIGMAR

### Gotrek Gurnisson
66. Zabójca Ghuli (Ghoulslayer)
67. Zabójca Dusz (Soulslayer)
68. Zabójca Gitzów (Gitslayer)
69. Zabójca Zarazy (Blightslayer)
70. Zabójca Szkodników (Verminslayer)

### Błogosławieni Rycerze
71. Ogród Plagi (Plague Garden)
72. Czarna Piramida (Black Pyramid)

### Pozostałe Age of Sigmar
73. Callis i Toll: Srebrny Odłamek (The Silver Shard)
74. Dominium (Dominion)
75. Syn Bogożercy (Godeater's Son)
76. Gloomspite
77. Wojny Dusz (Soul Wars)
78. Przeklęte Miasto (Cursed City)

---

## III. HEREZJA HORUSA – POZOSTAŁE PUBLIKACJE

### Prymarchowie
79. Roboute Guilliman: Władca Ultramaru (Roboute Guilliman: Lord of Ultramar)
80. Leman Russ: Wielki Wilk (Leman Russ: The Great Wolf)
81. Magnus Czerwony: Władca Prospero (Magnus the Red: Master of Prospero)
82. Perturabo: Młot Olympii (Perturabo: Hammer of Olympia)
83. Lorgar: Głosiciel Słowa (Lorgar: Bearer of the Word)
84. Fulgrim: Feniks Palatyński (Fulgrim: The Palatine Phoenix)
85. Ferrus Manus: Gorgon z Meduzy (Ferrus Manus: The Gorgon of Medusa)
86. Jaghatai Khan: Sokół z Chogoris (Jaghatai Khan: Warhawk of Chogoris)
87. Vulkan: Władca Smoków (Vulkan: Lord of Drakes)
88. Corax: Władca Cieni (Corax: Lord of Shadows)
89. Angron: Niewolnik z Nucerii (Angron: Slave of Nuceria)
90. Konrad Curze: Nocny Upiór (Konrad Curze: The Night Haunter)
91. Lion El'Jonson: Władca Pierwszego (Lion El'Jonson: Lord of the First)
92. Alpharius: Głowa Hydry (Alpharius: Head of the Hydra)

### Pozostałe publikacje
93. Wizje Herezji (Visions of Heresy)`;

const WARHAMMER_40K = `# WARHAMMER 40,000 – POLSKIE WYDANIA
## Bez Herezji Horusa i bez cyklu Prymarchowie

### Duchy Gaunta (Gaunt’s Ghosts)
1. Pierwszy i jedyny z Tanith (First and Only)
2. Komisarz Gaunt (Ghostmaker)
3. Nekropolia (Necropolis)
4. Gwardia Honorowa (Honour Guard)
5. Karabiny Tanith (The Guns of Tanith)
6. Czyste srebro (Straight Silver)
7. Męczeństwo Sabbat (Sabbat Martyr)
8. Zdradziecki generał (Traitor General)
9. Ostatni rozkaz (His Last Command)
10. Pancerz pogardy (The Armour of Contempt)
11. Tylko śmierć (Only in Death)
12. Krwawy pakt (Blood Pact)
13. Stacja „Ocalenie” (Salvation’s Reach)
14. Mistrz wojny (The Warmaster)
15. Anarch (Anarch)

### Ognisty Brzask (Dawn of Fire)
16. Mściwy Syn (Avenging Son)
17. Brama z kości (The Gate of Bones)
18. Czas Wilka (Wolftime)
19. Świetlisty Tron (Throne of Light)
20. Żelazne Królestwo (The Iron Kingdom)
21. Grobowiec męczennicy (The Martyr’s Tomb)

### Mroczne Imperium (Dark Imperium)
22. Mroczne Imperium (Dark Imperium)
23. Wojna z Zarazą (Plague War)
24. Boska Śnieć (Godblight)

### Kosmiczny Wilk (Space Wolf)
25. Kosmiczny Wilk (Space Wolf)
26. Szpon Ragnara (Ragnar’s Claw)
27. Szary łowca (Grey Hunter)
28. Honor wilka (The Sons of Fenris)
29. Bitwa o Kieł (Battle of the Fang)

### Bitwy Kosmicznych Marines (Space Marine Battles)
30. Upadek Damnosa (The Fall of Damnos)
31. Oczyszczenie Kadillusa (The Purging of Kadillus)
32. Helsreach (Helsreach)
33. Polowanie na Voldoriusa (Hunt for Voldorius)

### Inkwizycja i Eisenhorn
34. Xenos (Xenos)
35. Malleus (Malleus)
36. Hereticus (Hereticus)
37. Omnibus Eisenhorn (The Eisenhorn Omnibus)

### Pozostałe powieści Warhammer 40,000
38. Świat Rynn (Rynn’s World)
39. Strefa śmierci (Death World)
40. Zwiastun Nocy (Nightbringer)
41. Nieskończony i Boski (The Infinite and the Divine)
42. Krieg (Krieg)
43. Lewiatan (Leviathan)
44. Lion – Syn Puszczy (Lion: Son of the Forest)
45. Piętno wiary (Mark of Faith)
46. Indomitus (Indomitus)`;

/**
 * The items numbered from..to of a list, with the headings they come under; renumbered from 1
 * when asked. Pure (tested).
 * @param {string} text @param {number} from @param {number} to
 */
export function canonPart(text, from, to, { renumber = false } = {}) {
  /** @type {string[]} */
  const out = [];
  /** @type {string[]} */
  let headings = [];
  let count = 0;
  for (const line of text.split('\n')) {
    const heading = line.match(/^(#{2,})\s/);
    if (heading) {
      // A deeper heading replaces the ones at its level and below.
      const level = heading[1].length;
      headings = [...headings.filter((item) => (item.match(/^#+/)?.[0].length ?? 0) < level), line];
      continue;
    }
    const item = line.match(/^(\d+)\.\s+(.*)$/);
    if (!item) continue;
    const number = Number(item[1]);
    if (number < from || number > to) continue;
    // Only the deepest heading names the section of the volumes under it.
    if (headings.length) {
      out.push(headings[headings.length - 1]);
      headings = [];
    }
    count += 1;
    out.push(`${renumber ? count : number}. ${item[2]}`);
  }
  return out.join('\n');
}

/**
 * Every ready list. labels: the label keys (labelKey) it is meant for.
 * @type {{ id: string, name: string, source: string, labels: string[], text: string }[]}
 */
export const PRESET_LIST = [
  {
    id: 'herezja-horusa',
    name: 'Herezja Horusa (47 powieści)',
    source: 'lista od właściciela, 2026-11-28',
    labels: ['herezja horusa', 'horus heresy'],
    text: HORUS_HERESY,
  },
  {
    id: 'warhammer-fantasy',
    name: 'Warhammer Fantasy i Age of Sigmar (1–78 z bibliografii)',
    source: 'polska bibliografia Warhammera od właściciela, 2026-11-28',
    labels: ['warhammer fantasy'],
    text: canonPart(WARHAMMER, 1, 78),
  },
  {
    id: 'age-of-sigmar',
    name: 'Warhammer Age of Sigmar (13 tytułów)',
    source: 'polska bibliografia Warhammera od właściciela, 2026-11-28',
    labels: ['age of sigmar', 'warhammer age of sigmar'],
    text: canonPart(WARHAMMER, 66, 78, { renumber: true }),
  },
  {
    id: 'prymarchowie',
    name: 'Prymarchowie (14 tytułów)',
    source: 'polska bibliografia Warhammera od właściciela, 2026-11-28',
    labels: ['prymarchowie', 'primarchs'],
    text: canonPart(WARHAMMER, 79, 92, { renumber: true }),
  },
  {
    id: 'warhammer-40k',
    name: 'Warhammer 40,000 – polskie wydania (46 tytułów, bez Herezji i Prymarchów)',
    source: 'lista od właściciela, 2026-11-28',
    labels: ['warhammer', 'warhammer 40000', 'warhammer 40 000', 'warhammer 40k'],
    text: WARHAMMER_40K,
  },
  {
    id: 'warhammer-bibliografia',
    name: 'Warhammer – polska bibliografia (93 tytuły)',
    source: 'lista od właściciela, 2026-11-28',
    // Not suggested: the owner's „Warhammer” label holds Warhammer 40,000 books.
    labels: [],
    text: canonPart(WARHAMMER, 1, 93),
  },
];

/** The ready list meant for a label key, by key (the first one that names it). */
export const CANON_PRESETS = Object.fromEntries(
  PRESET_LIST.flatMap((item) =>
    item.labels.map((key) => [key, { name: item.name, source: item.source, text: item.text }]),
  ).reverse(),
);

/** Every ready list for the editor of a label: the ones meant for it first. Pure. */
export function presetsFor(/** @type {string} */ labelKey) {
  return PRESET_LIST.map((item) => ({ ...item, suggested: item.labels.includes(labelKey) })).sort(
    (a, b) => Number(b.suggested) - Number(a.suggested),
  );
}
