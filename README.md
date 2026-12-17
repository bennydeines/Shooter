# VOLTSTRIKE

Taktischer 3D-Arena-Shooter, der komplett im Browser läuft – ohne Installation, ohne Plugins.
Das ganze Spiel ist **eine einzige HTML-Datei** (ca. 1,2 MB): Grafik, Texturen, Sounds und Musik
werden beim Start prozedural erzeugt.

- 5 Karten, 6 Spielmodi, 8 Operatoren mit eigenen Fähigkeiten und Skins
- 19 Waffen: Pistolen, MPs, Sturm-/Präzisions-/Scharfschützengewehre, Schrotflinten, MG,
  Plasma, Granat- und Raketenwerfer, Railgun, Minigun, Messer, Katana, Vorschlaghammer
- Splitscreen für bis zu 4 Spieler an einem Bildschirm (Tastatur/Maus + Controller), mit Bots auffüllbar
- Koop-Wellenmodus gegen Synth-Krieger mit Titan-Bosskämpfen

## Spielen

**Online:** Sobald GitHub Pages aktiv ist, läuft das Spiel unter
`https://bennydeines.github.io/Shooter/`.

**Offline:** `index.html` aus dem Build (siehe unten oder Artefakt *voltstrike* im Actions-Lauf)
herunterladen und per Doppelklick im Browser öffnen. Es wird keine Internetverbindung gebraucht.

Empfohlen: aktueller Chrome, Edge oder Firefox. In den Einstellungen gibt es Grafik-Stufen
(Niedrig bis Ultra) und eine Auflösungsskalierung für schwächere Rechner.

## Steuerung

| Aktion | Tastatur & Maus | Controller |
|---|---|---|
| Bewegen | W A S D | Linker Stick |
| Umsehen | Maus | Rechter Stick |
| Schießen | Linke Maustaste | RT |
| Zielen | Rechte Maustaste | LT |
| Springen / Doppelsprung | Leertaste | A |
| Ducken / Rutschen (beim Sprint) | Strg / C | B |
| Sprinten | Shift | L3 |
| Nachladen | R | X tippen |
| Aufheben | E | X halten |
| Nahkampf | V / F | R3 |
| Granate | G | LB |
| Fähigkeit | Q | RB |
| Waffe wechseln | Mausrad / 1 2 3 | Y / Steuerkreuz |
| Punktestand | Tab | Back |
| Pause | Esc / P | Start |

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

| Operator | Rolle | Fähigkeit | Passiv |
|---|---|---|---|
| KAIRO | Sturm | Adrenalin (+30 % Tempo und Feuerrate) | Schnellladen |
| BRAKKA | Tank | Energie-Barriere | Panzerung (−15 % Schaden) |
| NYX | Infiltratorin | Phasen-Tarnung | Doppelsprung |
| SERA | Sanitäterin | Nano-Puls (Team-Heilung) | Bio-Regeneration |
| JUNO | Ingenieurin | Wächter-Turm | Plünderer |
| RAZE | Sprengmeister | Cluster-Bombe | Sprengschutz |
| HAWK | Scharfschütze | Puls-Scan | Ruhige Hand |
| VOLT | Brawler | Blitz-Sprint | Schläger (+50 % Nahkampf) |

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

Technik: [three.js](https://threejs.org/) (WebGL, PBR-Materialien, Schatten, Bloom, Tone-Mapping, SMAA),
Vite mit `vite-plugin-singlefile`. Alle Modelle, Texturen und Karten werden im Code erzeugt,
Sound und Musik über die Web-Audio-API synthetisiert. Bots navigieren über ein automatisch aus
der Kollisionswelt erzeugtes Navigationsgitter (A*).

## Veröffentlichung (GitHub Pages)

Der Workflow `.github/workflows/pages.yml` baut das Spiel bei jedem Push (jeder Branch) und
veröffentlicht es bei Pushes auf `main` auf GitHub Pages. Einmalig nötig: im Repository unter
*Settings → Pages → Build and deployment → Source* die Option **GitHub Actions** wählen.
Die gebaute Datei steht außerdem bei jedem Lauf als Artefakt *voltstrike* zum Download bereit.
