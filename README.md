# Circuit Weather

Live site: **https://circuit-weather.racing**

[![License](https://img.shields.io/github/license/circuit-weather/circuit-weather)](LICENSE)
![JavaScript](https://img.shields.io/badge/-JavaScript-F7DF1E)
![HTML](https://img.shields.io/badge/-HTML-E34F26)
![CSS](https://img.shields.io/badge/-CSS-1572B6)

Circuit Weather is a weather radar for motorsport fans. It shows live rain radar over the circuit for every round of the Formula 1 calendar, so you can see what the weather is doing during a race weekend.

This web app is completely and unashamedly vibe coded, primarily using Google Antigravity, Google Jules and OpenCode. I have switched models between the latest versions of Google Gemini, Anthropic Opus and Sonnet, and OpenAI's GPT, and tried some smaller models like Kimi K2, K2.5 and Mistral. The site is an exploration of what these tools can do, built entirely for fun.

## What it does

The map is centred on the selected circuit with the weather radar on top: the past two hours of rain, a one-hour rain forecast, and official weather warnings near the track. A forecast card gives the hourly outlook for the selected session. The app loads the current Formula 1 season by default, and you can switch to Formula 2, Formula 3, Formula E, the World Endurance Championship (WEC), IMSA, Supercars, IndyCar, NASCAR Cup, MotoGP or World Superbike.

Features:

- **Radar:** two hours of history and a one-hour rain forecast, animated on a timeline.
- **Rain banner:** when rain is possible for an upcoming or live session, a banner over the map says how likely it is and when. Around the session itself it reads the radar at the circuit, e.g. "Rain expected at the track in about 20 min".
- **Weather warnings:** official severe weather warnings near the circuit, on the map and in the sidebar.
- **Extra radar layers:** storm motion arrows, storm cells, lightning, satellite clouds and alternative radar colour schemes.
- **Forecast:** hourly temperature, rain chance and wind for the hours the session runs.
- **Wind overlay:** animated wind flow particles over the map.
- **Schedules:** every round and session of the current season for each series, with start times in your time zone and a countdown to the selected session.
- **Auto-advance:** optionally moves on to the next session, and the next round, as each one finishes, so the page can be left open on a spare screen.
- **Range circles:** distance rings around the track in km or miles.
- **Links:** each series, round and session has its own URL (e.g. `/f1/3/race`).
- **Languages:** English (NZ, UK, US), German, Spanish, French, Hungarian, Italian, Korean, Dutch, Brazilian Portuguese, Simplified Chinese and Japanese.
- **Light and dark themes**, following your system setting or picked by hand.
- **Installable** as a web app on your phone's home screen.

## How it works

The app is plain HTML, CSS and native ES modules in `public/src/`, served as-is with no build step. Mapbox GL JS draws the map; if Mapbox can't be used, it falls back to Leaflet with Carto (OpenStreetMap) base tiles.

A Cloudflare Worker serves the site and proxies the data sources that don't need to be called from the browser: Jolpica F1 and TheSportsDB schedules, LibreWXR and RainViewer radar metadata and weather warnings, track layouts from GitHub, and the Leaflet and Mapbox GL JS library files. It caches their responses at the edge, keeps a last-known-good copy for when a source is down, and keeps visitors' IP addresses away from those services.

Some requests go straight from the browser instead:

- Radar and satellite tiles load directly from LibreWXR and RainViewer. A visit loads hundreds of tiles, and routing them through the Worker used up the Workers free plan's daily request limit. Tiles are 512 px, which needs a quarter of the requests of standard 256 px tiles.
- Weather forecasts and wind come from Open-Meteo.
- The fallback F1 schedule comes from OpenF1, which blocks requests from data centre addresses such as the Worker's.

## Credits

Thanks to the free APIs and data sources that make this possible:

- [Jolpica F1](https://jolpi.ca/) for the F1 race data.
- [OpenF1](https://openf1.org/) for the fallback F1 race data.
- [TheSportsDB](https://www.thesportsdb.com/) for the race data of every series other than Formula 1.
- [LibreWXR](https://librewxr.net/) for the weather radar, rain nowcast, satellite imagery, lightning, storm cells and weather warnings (data CC BY 4.0).
- [RainViewer](https://www.rainviewer.com/) for the backup weather radar.
- [Open-Meteo](https://open-meteo.com/) for the weather forecasts.
- [Mapbox](https://www.mapbox.com/) for the primary map rendering and tiles.
- [Carto](https://carto.com/) and [OpenStreetMap](https://www.openstreetmap.org/) for the fallback map tiles.
- [bacinger/f1-circuits](https://github.com/bacinger/f1-circuits) for the circuit track data.
- [Google Fonts](https://fonts.google.com/) for the typography.
- [FlagCDN](https://flagcdn.com/) for the country flags.
- [Buy Me a Coffee](https://www.buymeacoffee.com/) for the support widget.

## Licence

MIT License. See [LICENSE](LICENSE) for details.
