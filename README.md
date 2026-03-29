# 🎵 SoundForge — Audio File Converter

Batch convert audio files & entire folders between any format.
Runs 100% locally in your browser — your files never leave your device.

## Supported Formats
MP3, WAV, OGG, FLAC, AAC, M4A, WebM, WMA, OPUS, AMR, AIFF & more

---

## How to Run on Your PC

### Prerequisites
You need **Node.js** installed on your computer.
- Download from: https://nodejs.org (pick the LTS version)
- To check if you already have it, open Terminal/Command Prompt and type:
  ```
  node --version
  ```

### Step-by-Step Setup

1. **Extract/place the `soundforge` folder** anywhere on your PC.

2. **Open a Terminal / Command Prompt** in that folder:
   - **Windows**: Open the folder, click the address bar, type `cmd`, press Enter
   - **Mac**: Right-click the folder → "Open Terminal Here"
   - **Linux**: Right-click the folder → "Open Terminal"

3. **Install dependencies** (only needed once):
   ```
   npm install
   ```

4. **Start the app:**
   ```
   npm start
   ```

5. **The app will open automatically** in your browser at:
   ```
   http://localhost:3000
   ```

That's it! The app is now running locally on your PC.

---

## Features
- Select individual files or entire folders
- Drag & drop files and folders
- Converts all audio files inside folders (including subfolders)
- Non-audio files are automatically filtered out
- Per-file progress tracking
- Download individually or all at once

## Stopping the App
Press `Ctrl + C` in the terminal to stop the server.
