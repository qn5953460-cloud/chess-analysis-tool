import os, shutil, asyncio
from typing import Optional
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
import chess
import chess.pgn
import chess.engine
import io

app = FastAPI(title="Chess Review Hybrid API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Restrict to your frontend origin before exposing publicly.
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)
ENGINE_PATH = os.getenv("STOCKFISH_PATH") or shutil.which("stockfish")
ENGINE_LOCK = asyncio.Lock()

class AnalyzeRequest(BaseModel):
    pgn: str = Field(min_length=5, max_length=200000)
    depth: int = Field(default=12, ge=8, le=24)
    threads: int = Field(default=1, ge=1, le=4)
    hash_mb: int = Field(default=64, ge=16, le=512)

def parse_game(pgn_text: str):
    game = chess.pgn.read_game(io.StringIO(pgn_text))
    if game is None:
        raise HTTPException(400, "No valid PGN game found.")
    if game.errors:
        raise HTTPException(400, "PGN contains invalid moves: " + "; ".join(map(str, game.errors[:3])))
    return game

def eval_to_cp(info, pov):
    score = info.get("score")
    if score is None:
        return 0
    s = score.pov(pov)
    if s.is_mate():
        mate = s.mate()
        return (10000 - abs(mate or 0)) * (1 if (mate or 0) > 0 else -1)
    return s.score()

def uci_to_san(board, uci):
    try:
        move = chess.Move.from_uci(uci)
        return board.san(move) if move in board.legal_moves else uci
    except Exception:
        return uci

def classify(loss):
    if loss <= 12: return ("Best", "Close to the engine's preferred continuation.")
    if loss <= 35: return ("Excellent", "A very accurate move with minimal evaluation loss.")
    if loss <= 70: return ("Good", "A sound move; no major error detected.")
    if loss <= 130: return ("Inaccuracy", "A stronger continuation was available.")
    if loss <= 250: return ("Mistake", "This move gives away a meaningful amount of evaluation.")
    return ("Blunder", "A serious error. Check tactical threats and undefended pieces.")

@app.get("/api/health")
async def health():
    return {"ok": True, "stockfish": bool(ENGINE_PATH and os.path.isfile(ENGINE_PATH) or ENGINE_PATH), "engine_path": ENGINE_PATH or None}

@app.post("/api/analyze")
async def analyze(req: AnalyzeRequest):
    if not ENGINE_PATH:
        raise HTTPException(503, "Stockfish executable not found. Install it or set STOCKFISH_PATH.")
    game = parse_game(req.pgn)
    board = game.board()
    positions = []
    moves = list(game.mainline_moves())
    try:
        async with ENGINE_LOCK:
            transport, engine = await chess.engine.popen_uci(ENGINE_PATH)
            try:
                await engine.configure({"Threads": req.threads, "Hash": req.hash_mb})
                previous_eval = None
                for ply in range(len(moves) + 1):
                    info = await engine.analyse(board, chess.engine.Limit(depth=req.depth))
                    pov_score = info["score"].white()
                    score_cp = eval_to_cp(info, chess.WHITE)
                    pv_moves = info.get("pv", [])
                    pv_board = board.copy()
                    pv_san = []
                    for mv in pv_moves[:12]:
                        if mv in pv_board.legal_moves:
                            pv_san.append(pv_board.san(mv))
                            pv_board.push(mv)
                    best_uci = pv_moves[0].uci() if pv_moves else ""
                    if ply == 0:
                        label, explanation = "Position", "Initial position."
                    else:
                        # Compare before/after from the mover's point of view.
                        mover = chess.WHITE if ply % 2 == 1 else chess.BLACK
                        loss = (previous_eval - score_cp) if mover == chess.WHITE else (score_cp - previous_eval)
                        label, explanation = classify(max(0, loss))
                    positions.append({
                        "score": score_cp,
                        "bestMove": uci_to_san(board, best_uci) if best_uci else "",
                        "bestUci": best_uci,
                        "pv": " ".join(pv_san),
                        "label": label,
                        "explanation": explanation,
                    })
                    previous_eval = score_cp
                    if ply < len(moves):
                        board.push(moves[ply])
            finally:
                await engine.quit()
    except FileNotFoundError:
        raise HTTPException(503, "Stockfish executable could not be started.")
    except chess.engine.EngineError as exc:
        raise HTTPException(500, f"Stockfish engine error: {exc}")
    return {"positions": positions, "depth": req.depth, "plies": len(moves)}
