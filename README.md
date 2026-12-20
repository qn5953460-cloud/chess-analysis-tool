# Chess Review Hybrid

A self-hostable chess game review app. The browser provides the UI and can run Stockfish WASM locally; the optional FastAPI backend can run a native Stockfish binary for server-side analysis and health checks.

## What is included
- Import PGN by paste or `.pgn` file
- Interactive legal chessboard, move list, navigation
- Per-position evaluation, best move, principal variation, and move labels
- Browser-side Stockfish WASM analysis (loaded from jsDelivr)
- Optional local Stockfish backend (native engine)
- Analysis depth setting, evaluation graph, downloadable review JSON
- No Chess.com account or paid analysis API

## Quick start (recommended hybrid mode)

### 1) Frontend
You can serve the frontend with any static web server.

```bash
cd frontend
python -m http.server 8080
```
Open `http://localhost:8080`.

The frontend loads `chess.js` and the Stockfish WASM engine from public CDNs. The first load therefore needs Internet access. For offline operation, download/pin those assets locally and update the URLs in `index.html` and `app.js` (see Offline setup below).

### 2) Optional backend
Python 3.10+ recommended.

```bash
cd backend
python -m venv .venv
# Windows:
.venv\Scripts\activate
# Linux/macOS:
source .venv/bin/activate
pip install -r requirements.txt
```

Install Stockfish on the server and make it available as `stockfish` in PATH, or set `STOCKFISH_PATH` to the executable path.

```bash
# Windows PowerShell example
$env:STOCKFISH_PATH="C:\engines\stockfish\stockfish-windows-x86-64-avx2.exe"
uvicorn main:app --host 0.0.0.0 --port 8000
```

Linux/macOS:
```bash
STOCKFISH_PATH=/usr/games/stockfish uvicorn main:app --host 0.0.0.0 --port 8000
```

In the app, open **Settings** and set API URL, e.g. `http://192.168.1.20:8000`. Click **Check server**. Use **Analyze on server** to offload analysis to the old computer.

## Important architecture notes
- **Hybrid** means the browser can analyze with Stockfish WASM on the user's own device, while the optional local server provides native Stockfish analysis and shared API access.
- An old low-spec server is suitable for serving the app/API and storing PGNs. It may be slow at deep engine analysis. Start at depth 10–14 and use one server analysis job at a time.
- Stockfish is CPU-intensive. Set `Threads=1` and modest `Hash` on old hardware.
- The app currently analyzes one imported game at a time. There is no artificial per-account quota. Actual throughput is limited by device/server CPU and memory.
- This project is a starter implementation, not a byte-for-byte Chess.com clone. Labels such as Brilliant are heuristic; they will not exactly match Chess.com's proprietary classification.
- Stockfish is GPL-licensed. If you redistribute Stockfish binaries or modified builds, comply with its GPL license and include the corresponding notices/source obligations. See https://stockfishchess.org/ and https://github.com/official-stockfish/Stockfish.

## Offline setup
1. Download a browser-compatible Stockfish build from the official Stockfish repository or its npm distribution.
2. Host its JS/worker/WASM files under `frontend/vendor/`.
3. Change the `STOCKFISH_JS` constant near the top of `frontend/app.js` to the local worker script URL.
4. Download `chess.js` and replace the CDN module URL in `frontend/index.html` with `./vendor/chess.js`.
5. Serve the frontend over localhost or HTTPS (browser workers/WASM generally require a secure context).

## Network access
For access outside your home LAN, do not expose the API port directly to the public Internet. Put it behind HTTPS and authentication (e.g. Tailscale, WireGuard, or a reverse proxy with access control). The sample API has permissive CORS for local testing and no authentication; restrict it before public deployment.

## Troubleshooting
- Browser engine unavailable: check Internet/CDN access, browser console, and try a current Chrome/Edge/Firefox.
- Server says engine unavailable: install Stockfish and verify `STOCKFISH_PATH`.
- CORS: add your frontend origin to `allow_origins` in `backend/main.py`.
- If the old machine struggles: lower depth, keep Threads=1, Hash=64–128 MB, and prefer browser-side analysis on a stronger client.
