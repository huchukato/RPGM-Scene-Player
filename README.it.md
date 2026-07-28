# RPGM Scene Player

<p align="center">
  <img src="img/logo_512.png" width="128" alt="Logo di RPGM Scene Player" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/versione-0.2.1-blue" alt="Versione" />
  <img src="https://img.shields.io/badge/licenza-MIT-green" alt="Licenza" />
  <img src="https://img.shields.io/badge/piattaforme-macOS%20%7C%20Linux%20%7C%20Windows-lightgrey" alt="Piattaforme" />
</p>

Un **Scene Player** cross-platform per giochi **RPG Maker MV/MZ**.

Scansiona i file JSON di `data/` e la cartella `movies/` del gioco, raggruppa i video in scene e li riproduce tramite il motore di gioco originale, in modo che cicli, dialoghi e scelte funzionino esattamente come nello Scene Player in-game.

## ✨ Caratteristiche

- Rilevamento automatico del gioco (`.app` di macOS, cartelle `www/` o `app.nw`).
- Parser dei comandi evento RPG Maker (`Show Text`, `Show Picture`, `Play Movie`, chiamate `YSP_VideoPlayer` e PKD_VPlayer).
- Catalogo scene dai `CommonEvents` chiamati `SCN - *` quando disponibili.
- Generazione anteprime per ogni scena con `ffmpeg`.
- Interfaccia React con griglia scene ricercabile e categorizzata e controlli fullscreen.
- Lancio delle scene nel motore RPG Maker originale per una riproduzione fedele.
- Supporto alla riproduzione di scene dei giochi RPG Maker MZ moderni 1.7.0+, incluse le sequenze video PKD_VPlayer.
- Dialoghi e nomi dei personaggi nelle scene MZ moderne; Invio, Spazio o clic avanzano la battuta, con avanzamento automatico di fallback.
- Chiusura automatica della finestra di gioco al termine della scena.
- Supporto riproduzione Booty Call: parsing e raggruppamento dei video NTL per personaggio, outfit e azione, con loop in-game e avanzamento tramite clic o tasto.
- Supporto DK_Video_Player per giochi non NTL (es. Celina's Calling), estraendo i video dai comandi plugin `LoadVideo`.

## 📋 Requisiti

- Node.js 18+
- npm 9+
- `ffmpeg` (per generare le anteprime)

## 🚀 Installazione

```bash
npm install
```

## 🛠️ Sviluppo

```bash
npm run dev
```

## 🔨 Build

### macOS

```bash
npm run dist -- --mac
```

Il `.dmg` viene creato in `release/`.

### Linux

```bash
npm run dist -- --linux
```

L'archivio portatile viene creato in `release/`.

### Windows

```bash
npm run dist -- --win
```

L'installer `.zip` viene creato in `release/`.

## 🎮 Uso

1. Avvia l'app.
2. Clicca **.app** (macOS) o **Folder** e seleziona il gioco:
   - il bundle `.app` di macOS;
   - la cartella che contiene il `.app`;
   - oppure la cartella `www`/`app.nw`.
3. Scegli una scena dalla griglia e clicca **Play Scene in Game**.
4. Si apre la finestra di gioco, riproduce la scena e si chiude automaticamente al termine.

## 📝 Note

- I file del gioco non vengono mai modificati.
- I binari di release (`release/`) non sono inclusi nel repository; vengono caricati separatamente nelle GitHub Releases.

## 📁 Struttura del progetto

- `src/main/` – processo principale di Electron, dialoghi, parser.
- `src/preload/` – bridge sicuro tra UI e main.
- `src/renderer/` – interfaccia React.
- `public/scene-launcher.js` – launcher legacy RPG Maker che riproduce i comandi della scena nel motore di gioco.
- `public/scene-launcher-modern.js` – launcher MZ moderno con compatibilità per video e dialoghi.
