# VOLTSTRIKE

Taktischer 3D-Arena-Shooter, der komplett im Browser läuft – ohne Installation, ohne Plugins –
oder als Windows-Programm (EXE). Das ganze Spiel ist **eine einzige HTML-Datei** (ca. 6 MB):
Modelle, Karten, Sounds und Musik werden beim Start prozedural erzeugt, dazu kommen echte
Foto-Texturen (CC0) für Beton, Metall, Stein, Sand, Schnee, Holz & Co.

- 5 Karten, 6 Spielmodi, 8 Operatoren mit je drei taktischen Fähigkeiten, einer Ultimate und Skins
- 19 Waffen mit detaillierten Modellen und echten Visieren (Kimme und Korn, Rotpunkt, Holo,
  Zielfernrohr), durch die man beim Zielen hindurchschaut: Pistolen, Revolver, MPs, Sturm- und
  Kampfgewehre, Schrotflinten, DMR, Scharfschützengewehre, MG, Granat- und Raketenwerfer,
  Minigun, Messer, Katana, Vorschlaghammer
- Splitscreen für bis zu 4 Spieler an einem Bildschirm (Tastatur/Maus + Controller), mit Bots auffüllbar
- Koop-Wellenmodus gegen Synth-Krieger mit Titan-Bosskämpfen

## Spielen

**Online:** https://bennydeines.github.io/Shooter/

**Windows-Programm (EXE):** unter [Releases](https://github.com/bennydeines/Shooter/releases/latest)
`VoltStrike.exe` herunterladen und starten – keine Installation nötig. Alternativ
`VoltStrike-Windows.zip` entpacken und die `VoltStrike.exe` darin starten (startet schneller).
Die EXE nutzt automatisch die dedizierte Grafikkarte (bei Laptops mit zwei GPUs) und startet im
Vollbild (umschalten mit **F11** oder **Alt+Enter**). Da die Datei nicht signiert ist, kann Windows
SmartScreen warnen: *Weitere Informationen* → *Trotzdem ausführen*.

**Offline im Browser:** `index.html` aus dem Build (Artefakt *voltstrike* im Actions-Lauf)
herunterladen und per Doppelklick im Browser öffnen. Es wird keine Internetverbindung gebraucht.

Empfohlen: aktueller Chrome, Edge oder Firefox. Die Grafikstufe wird automatisch passend zur
Grafikkarte gewählt (in den Einstellungen änderbar: Niedrig bis Ultra). Eine dynamische
Auflösung hält die Bildrate auf schwächeren Laptops stabil.

## Steuerung

| Aktion | Tastatur & Maus | Controller |
|---|---|---|
| Bewegen | W A S D | Linker Stick |
| Umsehen | Maus | Rechter Stick |
| Schießen | Linke Maustaste | RT |
| Zielen (durchs Visier) | Rechte Maustaste | LT |
| Springen | Leertaste | A |
| Ducken | Strg halten | B (umschalten) / Steuerkreuz ▼ |
| Gehen (leise, genauer) | Shift halten | L3 (umschalten) |
| Nachladen | R | X tippen |
| Aufheben / Interagieren | F | X halten |
| Nahkampf | V / Maustaste 4 | R3 |
| Fähigkeit 1 | Q | LB |
| Fähigkeit 2 | E | RB |
| Fähigkeit 3 | C / G / Maustaste 5 | Steuerkreuz ◀ |
| Ultimate | X | Steuerkreuz ▲ |
| Waffe wechseln | Mausrad / 1 2 3 | Y / Steuerkreuz ▶ (Nahkampfwaffe) |
| Punktestand | Tab | Back |
| Pause | Esc / P | Start |

Rennen ist die Standardbewegung, aber laut und ungenau. Wer geht oder stehen bleibt, ist leise
und trifft besser. Kopfschüsse machen deutlich mehr Schaden, und alle Operatoren haben dieselbe
Trefferzone und 100 Lebenspunkte.

**Splitscreen:** *Match erstellen* → in der Lobby drückt jeder Spieler auf seinem Gerät
(Tastatur oder Controller) eine Taste, um beizutreten. Freie Plätze werden mit Bots gefüllt.

## Spielmodi

| Modus | Beschreibung |
|---|---|
| Team-Deathmatch | Zwei Teams, jeder Kill zählt fürs Team |
| Jeder gegen Jeden | Wer zuerst das Kill-Limit erreicht, gewinnt |
| Herrschaft | Punkte A, B und C erobern und halten |
| King of the Hill | Eine wandernde Zone halten |
| Waffenmeister | Jeder Kill = nächste Waffe, das Messer entscheidet |
| Wellen-Überleben (Koop) | Gemeinsam gegen Synth-Wellen, jede 5. Welle ein Titan |

## Karten

| Karte | Stimmung |
|---|---|
| Neon District | Regennasse Cyberpunk-Nacht, Dächer, Brücken, Club und Parkdeck |
| Dust Citadel | Wüstenfestung zur goldenen Stunde, Basar, Tempelterrasse |
| Frostbite Station | Arktische Forschungsstation im Schneesturm, Hangar, Radar, gefrorener See |
| Magma Foundry | Gießerei über einem Lavafluss, Schmelzhalle, Tiegel-Plattform |
| Jungle Temple | Stufenpyramide im Dschungel bei Sonnenuntergang, Wasserfall, Ruinen |
| Zufall | Eine der Karten wird zufällig gewählt |

## Operatoren

Vor jedem Schnellspiel wählst du deinen Operator; in der Lobby (*Match erstellen*) wählt jeder
Spieler selbst. Jeder Operator hat drei taktische Fähigkeiten mit Ladungen und Abklingzeit sowie
eine Ultimate. Die Ultimate lädt sich über Punkte auf: für Kills, für Tode und alle 30 Sekunden.
Ausrüstungstaschen auf der Karte füllen je eine Ladung auf.

| Operator | Rolle | Q | E | C | X (Ultimate) |
|---|---|---|---|---|---|
| KAIRO | Angriff | Blendgranate ×2 | Ausweichsprint | Kampfspritze | Sturmangriff |
| BRAKKA | Verteidigung | Stacheldraht | Stahlschild | Plattenträger | Festung |
| NYX | Infiltration | Rauchgranate | Wurfmesser ×3 | Schleichmodus | Wärmebildsicht |
| SERA | Sanitäterin | Rauchgranate ×2 | Sanitätspack | Schockgranate | Lazarett |
| JUNO | Ingenieurin | Stolperdraht ×2 | Wächter-Turm | Bewegungssensor | Sperrzone |
| KORDA | Sprengmeister | Brandsatz | Splittergranate ×2 | Schockgranate | Mörserschlag |
| HAWK | Aufklärung | Blendgranate | Aufklärungspfeil | Bewegungssensor | Drohnen-Scan |
| VOLT | Kontrolle | Brandsatz | Rauchgranate ×2 | Stacheldraht | Nebelwand |

Skins werden mit Spieler-Level freigeschaltet (Fortschritt wird im Browser gespeichert).

## Entwicklung

Voraussetzung: Node.js 22 (oder 20.19+).

```bash
npm install
```

```bash
npm run dev
```

```bash
npm run build
```

`npm run build` erzeugt `dist/index.html` – die komplette, eigenständige Spieldatei.

Technik: [three.js](https://threejs.org/) (WebGL, PBR-Materialien, Schatten, Bloom, SSAO, Tone-Mapping mit
Farbgrading pro Karte, SMAA),
Vite mit `vite-plugin-singlefile`. Alle Modelle und Karten werden im Code erzeugt,
Sound und Musik über die Web-Audio-API synthetisiert. Bots navigieren über ein automatisch aus
der Kollisionswelt erzeugtes Navigationsgitter (A*).

Performance: statische Kartengeometrie wird zu wenigen Meshes zusammengefasst, per
Tiefen-Vorpass gezeichnet (kein Overdraw bei teurer Beleuchtung) und nur einmal in die
Shadow-Map gerendert (pro Frame werden nur Figuren neu geschattet). Punktlichter laufen über
feste Licht-Slots, Figuren haben eine Distanz-Detailstufe, die Auflösung passt sich der
Bildrate an.

Foto-Texturen: [Poly Haven](https://polyhaven.com/) (CC0), auf 1K/WebP verkleinert in
`src/assets/tex/`.

### Windows-EXE bauen

Die Desktop-Version liegt in `electron/` (Electron + electron-builder) und lädt die gebaute
`dist/index.html`:

```bash
npm run build && mkdir -p electron/app && cp dist/index.html electron/app/
```

```bash
cd electron && npm install && npm run dist
```

Ergebnis: `electron/release/VoltStrike.exe` (portabel) und `VoltStrike-Windows.zip`.
Funktioniert auch unter Linux ohne Wine.

## Veröffentlichung (GitHub Pages)

Der Workflow `.github/workflows/pages.yml` baut das Spiel bei jedem Push (jeder Branch) und
veröffentlicht es bei Pushes auf `main` auf GitHub Pages. Einmalig nötig: im Repository unter
*Settings → Pages → Build and deployment → Source* die Option **GitHub Actions** wählen.
Die gebaute Datei steht außerdem bei jedem Lauf als Artefakt *voltstrike* zum Download bereit,
die Windows-Version als Artefakt *VoltStrike-Windows*. Bei Pushes auf `main` wird die EXE
zusätzlich als GitHub-Release veröffentlicht.
