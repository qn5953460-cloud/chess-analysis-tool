import { Chess } from "https://cdn.jsdelivr.net/npm/chess.js@1.4.0/+esm";

const $ = id => document.getElementById(id);
const PIECES={wk:"♔",wq:"♕",wr:"♖",wb:"♗",wn:"♘",wp:"♙",bk:"♚",bq:"♛",br:"♜",bb:"♝",bn:"♞",bp:"♟"};
const STOCKFISH_JS="https://cdn.jsdelivr.net/npm/stockfish@16.0.0/stockfish.js";
let game=new Chess(), history=[], headers={}, currentPly=0, flipped=false, selected=null, legalTargets=[], analysis=[], engine=null, analyzing=false, stopRequested=false;
const API_DEFAULT="http://localhost:8000";
$("apiUrl").value=localStorage.getItem("chessApiUrl")||API_DEFAULT;

function setEngineStatus(text,ready=false){$("engineStatus").innerHTML=`<i></i> ${text}`;$("engineStatus").classList.toggle("ready",ready)}
function loadGame(pgn){
  try{
    const g=new Chess();g.loadPgn(pgn,{strict:false});
    const hist=g.history({verbose:true});
    if(!hist.length) throw new Error("No moves found in this PGN.");
    const replay=new Chess(), states=[replay.fen()];
    hist.forEach(m=>{replay.move(m);states.push(replay.fen())});
    game=new Chess();game.loadPgn(pgn,{strict:false});history=hist;headers=g.getHeaders();currentPly=hist.length;analysis=[];selected=null;
    $("gameTitle").textContent=[headers.White,headers.Black].filter(Boolean).join(" vs ")||"Imported game";
    $("gameMeta").textContent=[headers.Event,headers.Date,headers.Result].filter(Boolean).join(" · ")||`${hist.length} half-moves`;
    $("analysisProgress").textContent="Not analyzed";$("whiteAcc").textContent="—";$("blackAcc").textContent="—";$("importError").textContent="";
    renderAll();drawChart();
  }catch(e){$("importError").textContent=e.message||"Could not parse PGN."}
}
function positionAt(ply){const g=new Chess();for(let i=0;i<ply;i++)g.move(history[i]);return g}
function renderBoard(){
 const g=positionAt(currentPly), board=$("board");board.innerHTML="";
 const files=flipped?"hgfedcba":"abcdefgh", ranks=flipped?"12345678":"87654321";
 const targets=selected?g.moves({square:selected,verbose:true}).map(m=>m.to):[];
 for(const rank of ranks)for(const file of files){
  const sq=file+rank,piece=g.get(sq), div=document.createElement("div");
  const fi="abcdefgh".indexOf(file),ri=Number(rank)-1;
  div.className="square "+((fi+ri)%2===0?"light":"dark");div.dataset.square=sq;
  if(selected===sq)div.classList.add("selected");if(targets.includes(sq))div.classList.add(piece?"capture":"target");
  if(piece)div.textContent=PIECES[piece.color+piece.type];
  if((!flipped&&file==="a")||(flipped&&file==="h")){const c=document.createElement("span");c.className="coord";c.textContent=rank;div.append(c)}
  if((!flipped&&rank==="1")||(flipped&&rank==="8")){const c=document.createElement("span");c.className="coord";c.style.left="auto";c.style.right="3px";c.style.top="auto";c.style.bottom="2px";c.textContent=file;div.append(c)}
  div.addEventListener("click",()=>onSquare(sq));board.append(div);
 }
 updateEvalBar();
}
function onSquare(sq){
 const g=positionAt(currentPly), piece=g.get(sq);
 if(selected){const m=g.moves({square:selected,verbose:true}).find(x=>x.to===sq);if(m){let promotion;if(m.flags.includes("p"))promotion=(prompt("Promote to q, r, b or n?","q")||"q").toLowerCase();try{g.move({from:selected,to:sq,...(m.flags.includes("p")?{promotion}: {})});const pgn=g.pgn();loadGame(pgn);return}catch(e){} }}
 selected=piece&&piece.color===g.turn()?sq:null;renderBoard();
}
function renderMoves(){
 const root=$("moves");root.innerHTML="";
 if(!history.length){root.innerHTML='<div class="empty">Your game notation will appear here.</div>';return}
 for(let i=0;i<history.length;i+=2){
  const pair=document.createElement("div");pair.className="move-pair";
  const no=document.createElement("span");no.className="move-no";no.textContent=(Math.floor(i/2)+1)+".";pair.append(no);
  [i,i+1].forEach(idx=>{if(!history[idx])return;const b=document.createElement("button");b.className="move-btn"+(currentPly===idx+1?" active":"")+(analysis[idx+1]?.label==="Blunder"||analysis[idx+1]?.label==="Mistake"?" bad":"");b.textContent=history[idx].san;b.title=analysis[idx+1]?.label||"";b.onclick=()=>{currentPly=idx+1;selected=null;renderAll()};pair.append(b)});
  root.append(pair);
 }
 $("moveCount").textContent=history.length+" plies";
}
function renderAll(){renderBoard();renderMoves();$("plyLabel").textContent=history.length?`Move ${Math.ceil(currentPly/2)} · ${currentPly}/${history.length}`:"No game loaded";renderSelected()}
function renderSelected(){
 const a=analysis[currentPly];
 if(!a){$("moveBadge").textContent="—";$("moveHeadline").textContent=currentPly===0?"Starting position":"Not analyzed";$("moveExplanation").textContent="Run game analysis to see engine feedback.";["moveEval","bestMove","bestLine"].forEach(id=>$(id).textContent="—");return}
 $("moveBadge").textContent=a.label;$("moveHeadline").textContent=a.label;$("moveExplanation").textContent=a.explanation||"Engine evaluation for this position.";
 $("moveEval").textContent=fmtEval(a.score);$("bestMove").textContent=a.bestMove||"—";$("bestLine").textContent=a.pv||"—";
}
function fmtEval(cp){if(cp==null)return"—";if(Math.abs(cp)>10000)return(cp>0?"M":"-M")+Math.round(Math.abs(cp)/10000);return(cp/100).toFixed(2)}
function updateEvalBar(){const a=analysis[currentPly],cp=a?.score??0;const white=Math.max(3,Math.min(97,50+Math.tanh(cp/500)*45));$("evalFill").style.height=white+"%";$("evalText").textContent=fmtEval(cp)}
function drawChart(){
 const c=$("evalChart"),ctx=c.getContext("2d"),w=c.clientWidth||300,h=110,dpr=window.devicePixelRatio||1;c.width=w*dpr;c.height=h*dpr;ctx.scale(dpr,dpr);ctx.clearRect(0,0,w,h);
 ctx.strokeStyle="#304451";ctx.lineWidth=1;for(let y=15;y<h;y+=25){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke()}
 if(!analysis.length)return;
 const vals=analysis.filter(Boolean);if(vals.length<2)return;
 ctx.strokeStyle="#b6e36b";ctx.lineWidth=2;ctx.beginPath();let started=false;
 analysis.forEach((a,i)=>{if(!a)return;const x=i/(Math.max(1,analysis.length-1))*w,cp=Math.max(-1000,Math.min(1000,a.score||0)),y=h/2-cp/1000*(h/2-8);if(!started){ctx.moveTo(x,y);started=true}else ctx.lineTo(x,y)});ctx.stroke();
 const x=currentPly/(Math.max(1,analysis.length-1))*w;ctx.strokeStyle="#fff";ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,h);ctx.stroke();
}
function classify(before,after,moveIndex){
 if(before==null||after==null)return["Unrated","Evaluation unavailable"];
 const loss=before-after; // evaluations are always from White's perspective; normalized below by mover
 const mover=moveIndex%2===1?1:-1, drop=(before-after)*mover;
 if(drop < -0.12)return["Best","Strong engine move"];
 if(drop < 0.04)return["Excellent","Keeps the position close to the engine's top choice"];
 if(drop < 0.12)return["Good","A sound move with little evaluation loss"];
 if(drop < 0.30)return["Inaccuracy","A more accurate continuation was available"];
 if(drop < 0.80)return["Mistake","This move gives away a meaningful amount of advantage"];
 return["Blunder","A serious error that substantially worsens the position"];
}
function moveExplanation(label,score){return ({Best:"This move closely matches the engine's preferred continuation.",Excellent:"A very accurate move that preserves the position.",Good:"A reasonable move; the engine sees no major problem.",Inaccuracy:"There was a stronger continuation. Compare the suggested move and principal variation.",Mistake:"This move noticeably worsens the position. Review the tactical and positional alternatives.",Blunder:"A major evaluation swing. Look for hanging pieces, checks, captures and immediate threats."})[label]||"Engine assessment."}
function createEngine(){
 return new Promise((resolve,reject)=>{
  try{
   const bootstrap=new Blob([`importScripts("${STOCKFISH_JS}");`],{type:"text/javascript"});
   const workerUrl=URL.createObjectURL(bootstrap);
   const w=new Worker(workerUrl);let ready=false;
   w.onmessage=e=>{const line=typeof e.data==="string"?e.data:e.data?.toString?.()||"";if(line.includes("uciok")){w.postMessage("isready")}if(line.includes("readyok")&&!ready){ready=true;resolve(w)}};
   w.onerror=reject;w.postMessage("uci");
   setTimeout(()=>{if(!ready)reject(new Error("Stockfish WASM did not start. Check CDN/network access."))},15000);
  }catch(e){reject(e)}
 });
}
function analyzePosition(worker,fen,depth){
 return new Promise(resolve=>{
  let score=null,bestMove="",pv="";
  const handler=e=>{
   const s=typeof e.data==="string"?e.data:String(e.data||"");
   const sc=s.match(/score (cp|mate) (-?\d+)/);if(sc)score=sc[1]==="mate"?(Number(sc[2])>0?10000:-10000)+(Number(sc[2])>0?-Number(sc[2]):Number(sc[2])):Number(sc[2]);
   const p=s.match(/\bpv (.+)$/);if(p)pv=p[1];
   const bm=s.match(/^bestmove (\S+)/);if(bm){bestMove=bm[1];worker.removeEventListener("message",handler);const whiteToMove=fen.split(" ")[1]==="w";resolve({score:score===null?null:(whiteToMove?score:-score),bestMove,pv})}
  };
  worker.addEventListener("message",handler);worker.postMessage("position fen "+fen);worker.postMessage("go depth "+depth);
 });
}
async function runBrowserAnalysis(){
 stopRequested=false;analyzing=true;$("stopBtn").disabled=false;$("analyzeBtn").disabled=true;
 try{
  setEngineStatus("Starting browser engine…");
  engine=await createEngine();engine.postMessage("setoption name Threads value 1");engine.postMessage("setoption name Hash value 128");setEngineStatus("Stockfish WASM ready",true);
  analysis=Array(history.length+1).fill(null);let prev=null;
  for(let ply=0;ply<=history.length;ply++){
   if(stopRequested)break;
   const g=positionAt(ply),r=await analyzePosition(engine,g.fen(),Number($("depth").value));
   if(stopRequested)break;
   const score=r.score??0;let label="Position";
   if(ply>0&&prev!==null){const classified=classify(prev,score,ply);label=classified[0];}
   const move=ply?history[ply-1]:null;
   analysis[ply]={score,bestMove:r.bestMove,pv:r.pv,label,explanation:ply?moveExplanation(label,score):"Initial position"};
   prev=score;$("analysisProgress").textContent=`${ply+1}/${history.length+1} positions`;currentPly=ply;renderAll();drawChart();
  }
  finishAnalysis();
 }catch(e){$("analysisProgress").textContent="Engine error";setEngineStatus("Browser engine unavailable");alert(e.message||String(e))}
 finally{analyzing=false;$("stopBtn").disabled=true;$("analyzeBtn").disabled=false;if(engine){engine.terminate();engine=null}}
}
async function runServerAnalysis(){
 const api=localStorage.getItem("chessApiUrl")||API_DEFAULT,depth=Number($("depth").value);
 stopRequested=false;analyzing=true;$("stopBtn").disabled=false;$("analyzeBtn").disabled=true;
 try{
  setEngineStatus("Using local server…");
  const pgn=$("pgnInput").value.trim()||buildPgnFromHistory();
  const res=await fetch(api.replace(/\/$/,"")+"/api/analyze",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({pgn,depth})});
  if(!res.ok)throw new Error(await res.text());const data=await res.json();analysis=data.positions;renderAll();drawChart();$("analysisProgress").textContent=`${analysis.length} positions analyzed`;setEngineStatus("Local server ready",true);finishAnalysis();
 }catch(e){$("analysisProgress").textContent="Server error";setEngineStatus("Server unavailable");alert("Server analysis failed: "+e.message)}
 finally{analyzing=false;$("stopBtn").disabled=true;$("analyzeBtn").disabled=false}
}
function buildPgnFromHistory(){const g=new Chess();history.forEach(m=>g.move(m));return g.pgn()}
function finishAnalysis(){
 const white=analysis.filter((a,i)=>i>0&&i%2===1),black=analysis.filter((a,i)=>i>0&&i%2===0);
 const acc=list=>list.length?(100-list.reduce((s,a)=>s+Math.max(0,({Best:0,Excellent:1,Good:2,Inaccuracy:5,Mistake:12,Blunder:25}[a?.label]??3)),0)/list.length).toFixed(1)+"%":"—";
 $("whiteAcc").textContent=acc(white);$("blackAcc").textContent=acc(black);$("analysisProgress").textContent="Analysis complete";renderMoves();renderSelected();drawChart();
}
function stopAnalysis(){stopRequested=true;if(engine)engine.postMessage("stop");$("analysisProgress").textContent="Stopping…"}
$("loadBtn").onclick=()=>loadGame($("pgnInput").value);
$("pgnFile").onchange=async e=>{const f=e.target.files[0];if(f){const t=await f.text();$("pgnInput").value=t;loadGame(t)}};
$("sampleBtn").onclick=()=>{$("pgnInput").value='[Event "Ruy Lopez sample"]\n[White "White"]\n[Black "Black"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 8. c3 O-O 9. h3 Nb8 10. d4 Nbd7 1-0';loadGame($("pgnInput").value)};
$("firstBtn").onclick=()=>{currentPly=0;selected=null;renderAll();drawChart()};
$("prevBtn").onclick=()=>{currentPly=Math.max(0,currentPly-1);selected=null;renderAll();drawChart()};
$("nextBtn").onclick=()=>{currentPly=Math.min(history.length,currentPly+1);selected=null;renderAll();drawChart()};
$("lastBtn").onclick=()=>{currentPly=history.length;selected=null;renderAll();drawChart()};
$("flipBtn").onclick=()=>{flipped=!flipped;renderBoard()};
$("analyzeBtn").onclick=()=>history.length?($("engineMode").value==="server"?runServerAnalysis():runBrowserAnalysis()):alert("Load a PGN game first.");
$("stopBtn").onclick=stopAnalysis;
$("settingsBtn").onclick=()=>$("settingsDialog").showModal();
$("checkServerBtn").onclick=async()=>{const url=$("apiUrl").value.replace(/\/$/,"");try{const r=await fetch(url+"/api/health");const d=await r.json();$("serverCheck").textContent=d.stockfish?"Connected · Stockfish ready":"Connected · Engine missing";}catch(e){$("serverCheck").textContent="Cannot connect"}};
$("settingsDialog").addEventListener("close",()=>localStorage.setItem("chessApiUrl",$("apiUrl").value.replace(/\/$/,"")));
$("exportBtn").onclick=()=>{if(!analysis.length){alert("Analyze a game first.");return}const blob=new Blob([JSON.stringify({headers,pgn:buildPgnFromHistory(),depth:$("depth").value,positions:analysis},null,2)],{type:"application/json"});const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="chess-review.json";a.click();URL.revokeObjectURL(a.href)};
window.addEventListener("resize",drawChart);
setEngineStatus("Browser engine ready to start");
renderAll();
