# Datenschutzerklärung

**Zuletzt aktualisiert:** Dezember 2026

**Hinweis:** Diese Übersetzung wurde maschinell erstellt. Bei Abweichungen ist die englische Fassung maßgeblich.

## Überblick

Circuit Weather ist eine Open-Source-Webanwendung mit Echtzeit-Wetterradar für Motorsport-Rennstrecken.

## Datenerhebung

**Circuit Weather selbst erhebt, speichert oder verarbeitet keine personenbezogenen Daten.**

- Keine Benutzerkonten oder Registrierung.
- Keine Cookies, keine Werbe-Tracker und kein websiteübergreifendes Tracking. Nur anonyme, cookiefreie Besuchs- und Ladezeitstatistiken (siehe Cloudflare unten).
- Keine Benutzerdatenbank.

Zur Funktion nutzt die Anwendung Drittanbieter, die übliche Webanfragedaten verarbeiten können.

## Infrastruktur und Caching

### Cloudflare

Die Website wird auf **Cloudflare Workers** betrieben.

- **Privacy-Proxy:** Rennkalender, Streckenlayouts, Leaflet-Assets, Mapbox GL JS-Assets, Radarmetadaten und Wetterwarnungen (LibreWXR, mit RainViewer als Ersatz) laufen über unseren Worker. Radar- und Satellitenkacheln werden direkt von LibreWXR bzw. RainViewer geladen (siehe unten).
- **Edge-Cache:** API-Antworten werden am Edge zwischengespeichert.
- **Verarbeitete Daten:** Cloudflare verarbeitet IP und Request-Metadaten für Auslieferung und Sicherheit.
- **Web Analytics:** Wir nutzen Cloudflare Web Analytics, um Besuche zu zählen und die Ladegeschwindigkeit der Seiten zu messen. Es setzt keine Cookies, verwendet weder deine IP-Adresse noch Browserdaten, um dich zu identifizieren oder einen Fingerabdruck zu erstellen, und liefert nur Gesamtwerte (z. B. Seitenaufrufe, besuchte Seiten, Browsertyp, Land und Ladezeiten).
- **Datenschutz:** [cloudflare.com/privacypolicy](https://www.cloudflare.com/privacypolicy/)

## Drittanbieter-Dienste

Der Browser kann für Karten, Tiles und Widgets direkt mit Drittanbietern kommunizieren.

### Zeitplandaten

**OpenF1**

- **Zweck:** Stellt Fallback-F1-Zeitplandaten bereit, wenn der primäre Anbieter nicht verfügbar ist.
- **Gesendete Daten:** Ihr Browser verbindet sich direkt mit der OpenF1-API. Ihre IP-Adresse ist für OpenF1 als Teil dieser Standard-Webanfrage sichtbar.
- **Datenschutz:** [openf1.org](https://openf1.org/)

### Wetterdaten

**Open-Meteo**

- **Zweck:** Wettervorhersagen für Sessions.
- **Gesendete Daten:** IP-Adresse und Koordinaten der gewählten Strecke.
- **Datenschutz:** [open-meteo.com/en/features#terms](https://open-meteo.com/en/features#terms)

**LibreWXR**

- **Zweck:** Hauptquelle für Niederschlagsradar, die 1-Stunden-Regenvorhersage, Satellitenwolken, Blitze, Gewitterzellen und amtliche Wetterwarnungen.
- **Gesendete Daten:** IP-Adresse und der angezeigte Kartenausschnitt: Ihr Browser lädt Radar- und Satellitenkacheln direkt von LibreWXR. Radarmetadaten und Wetterwarnungen laufen über unseren Worker, der LibreWXR nur die gerundeten Koordinaten der gewählten Strecke übermittelt.
- **Datenschutz:** [librewxr.net](https://librewxr.net/)

**RainViewer**

- **Zweck:** Ersatz-Radar-Layer, nur wenn LibreWXR nicht verfügbar ist.
- **Gesendete Daten:** IP-Adresse und der angezeigte Kartenausschnitt, nur solange RainViewer genutzt wird: Ihr Browser lädt dessen Radarkacheln direkt. Radarmetadaten laufen über unseren Worker.
- **Datenschutz:** [rainviewer.com/privacy](https://www.rainviewer.com/privacy.html)

### Karten und Assets

**Mapbox**

- **Zweck:** Bereitstellung der primären Hintergrundkarten und Vektordarstellung.
- **Gesendete Daten:** Ihr Browser verbindet sich direkt mit den Mapbox-APIs (`api.mapbox.com` und `events.mapbox.com`). Ihre IP-Adresse und Anfrage-Metadaten sind für Mapbox im Rahmen standardmäßiger Webanfragen sichtbar.
- **Datenschutz:** [mapbox.com/legal/privacy](https://www.mapbox.com/legal/privacy/)

**Carto (OpenStreetMap)**

- **Zweck:** Basiskarten-Tiles.
- **Gesendete Daten:** Der Browser lädt Kartenbilder direkt von Carto.
- **Datenschutz:** [carto.com/privacy](https://carto.com/privacy/)

**Öffentliche CDNs**

- **Google Fonts**
- **FlagCDN**

### Community und Support

**Buy Me a Coffee**

- **Zweck:** Freiwillige Unterstützung.
- **Gesendete Daten:** Bei Nutzung können Cookies sowie Zahlungs-/Sitzungsdaten verarbeitet werden.
- **Datenschutz:** [buymeacoffee.com/privacy-policy](https://www.buymeacoffee.com/privacy-policy)

### Datenquellen (proxy)

- **Jolpica F1:** (24-Stunden-Edge-Cache; eine zuletzt gültige Kopie wird bis zu 30 Tage als Ausweichlösung aufbewahrt, falls die Quelle nicht verfügbar ist).
- **TheSportsDB:** Kalender- und Streckendaten für alle Serien außer der Formel 1 (je nach Nähe des Rennwochenendes stündlich bis monatlich aktualisiert; die zuletzt abgerufene Kopie wird bis zu 180 Tage als Ausweichlösung aufbewahrt).
- **GitHub (bacinger/f1-circuits):** (24-Stunden-Edge-Cache).
- **LibreWXR:** Radarmetadaten (1-Minuten-Cache) und Wetterwarnungen (5-Minuten-Cache). Kurzlebige Sicherungskopien der Metadaten (30 Minuten) und Warnungen (1 Stunde) werden für den Fall aufbewahrt, dass LibreWXR nicht erreichbar ist.
- **RainViewer:** Radarmetadaten (1-Minuten-Cache).
- **Leaflet (über Unpkg):** Interaktionsbibliothek für Karten (aus Sicherheitsgründen geproxyt, 1-Jahr-Immutable-Cache).
- **Mapbox (über Mapbox CDN):** Interaktionsbibliothek für Karten (aus Sicherheitsgründen geproxyt, 1-Jahr-Immutable-Cache).

## Lokaler Speicher

Lokale Einstellungen im Browser:

- **theme:** `light` oder `dark`
- **unit:** `metric` oder `imperial`
- **language:** Ihre ausgewählte Sprache
- **series:** die zuletzt gewählte Rennserie (z. B. `motogp`), die beim nächsten Besuch zuerst angezeigt wird
- **autoAdvance:** `true` oder `false` (merkt sich, ob die Seite automatisch zur nächsten Sitzung wechselt)
- **windOverlay:** `true` oder `false` (speichert, ob die Windanimations-Ebene aktiviert ist)
- **radarColour:** die Nummer des gewählten Radar-Farbschemas
- **radarArrows, radarCells, radarLightning, radarSatellite:** `true` oder `false` (speichert, welche zusätzlichen Radarebenen aktiviert sind)
- **weatherAlerts:** `true` oder `false` (speichert, ob Wetterwarnungen angezeigt werden)
- **f1_schedule_cache:** speichert die F1-Kalenderdaten zwischen (7-Tage-Cache)
- **series_schedule_cache:** speichert die Kalenderdaten aller Serien außer der Formel 1 zwischen (7-Tage-Cache; 5 Minuten, solange der Kalender noch geladen wird)
- **mapContextReloadAt:** im Sitzungsspeicher (sessionStorage), der beim Schließen des Tabs gelöscht wird. Speichert, wann die Karte die Seite zuletzt neu geladen hat, nachdem ihr Grafikkontext verloren ging, damit dies höchstens einmal pro Minute geschieht

Diese Daten verbleiben auf Ihrem Gerät und werden nicht an unsere Server gesendet.

## Open Source

[github.com/circuit-weather/circuit-weather](https://github.com/circuit-weather/circuit-weather)

## Kontakt

Bei Datenschutzfragen bitte ein GitHub-Issue eröffnen.
