(function () {
  "use strict";
  const GAME_ID = "kingdomino";
  const PREFIX = "kingdomino";
  const CLASS = GAME_ID;
  const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]));
  const HELP = {
    gameId: GAME_ID,
    compact: true,
    title: {"zh": "多米诺王国", "en": "Kingdomino"},
    basic: {
      win: { zh: "每片连通同类领土的格数乘皇冠数并求和，得分最多者获胜。", en: "Score each connected terrain as its area times its crowns, then win with the largest total." },
      turn: { zh: "将已预订的多米诺放进王国，然后预订下一列中的一块。", en: "Place your reserved domino, then reserve a domino from the next row." },
      key: { zh: "好板块通常数字更大而下轮后手，要在皇冠、面积和抢先顺位之间权衡。", en: "Stronger dominoes usually have larger numbers and act later next round, so balance crowns, area and draft priority." },
    },
    sections: [
      { id: "frames", label: { zh: "5×5 边框", en: "5×5 frames" }, html: {
        zh: "<p>预览不能放置时，蓝色虚线会画出一个能容纳全部已放领土和城堡(🏰)的 5×5 候选框。棋盘下方显示当前框的编号和候选总数，用左右箭头逐个查看；没有任何合法位置而需弃置时也会显示。</p><p>边框只作参考，不会锁定王国的发展方向。它根据已放领土计算，不包含红色预览。框内仍然需要检查空位和同类地形邻接，框外也可能属于另一个候选框。修改预览会重新选择靠近它的候选框，可合法放置或取消预览后提示消失。</p>",
        en: "<p>When a preview cannot be placed, a blue dashed outline shows one possible 5 × 5 frame containing every placed tile and the castle (🏰). Below the board, the counter and arrows let you inspect all remaining frames. The guide also appears when no legal placement exists and the domino must be discarded.</p><p>The frame is only a guide and does not lock your kingdom's boundaries. It is based on placed tiles, not the red preview. Empty cells and terrain matching still matter inside the frame, and cells outside it may belong to another possible frame. Moving the preview chooses a nearby frame again. A valid placement or cancelling the preview hides the guide.</p>"
      } },
      { id: "two_kings", label: { zh: "双人两次行动", en: "Two kings" }, html: {
        zh: "<p>双人时每人有两枚国王，因此每轮预订两块，也分两次行动放置。所有国王按本轮板块编号从小到大行动，不是同一位玩家一次把两块都放完。每枚国王先放自己的本轮板块，再预订一块下一轮板块。</p><p>例如你预订 #3 和 #40，对手预订 #32 和 #36，行动顺序就是你放 #3、对手放 #32、对手放 #36、你放 #40。每次放完后预订下一轮的一块。本轮队列会分别标明待放、当前行动、已放或弃置，进度按本轮已处理的板块计数。下一轮预订不算本轮已经放置。</p><p>开局只预订第一轮，不放置。最后一轮只放置，没有下一轮预订。若无合法位置则弃置该块，不影响另一枚国王的行动。</p>",
        en: "<p>With two players, each player has two kings, so you reserve two dominoes per round and place them in two separate turns. All kings act in ascending current-domino order, not by placing both of one player's dominoes together. Each king places its current domino, then reserves one for the next round.</p><p>If you reserve #3 and #40 and your opponent reserves #32 and #36, you place #3, they place #32, they place #36, then you place #40. Reserve one next-round domino after each placement. The current queue marks waiting, active, placed and discarded dominoes. Progress counts resolved current-round dominoes, not next-round reservations.</p><p>The opening only reserves round one. The last round only places, with no next draft. If no placement is legal, discard that domino without losing your other king's turn.</p>"
      } },
      { id: "flow", label: { zh: "流程", en: "Flow" }, html: { zh: "<p>标准 5×5 王国，不启用中心城堡、填满奖励或 7×7 扩展。双人用 24 块，每人两个国王。三人用 36 块，四人用 48 块。首列随机国王顺序选块，之后按已选块数字升序摆放并选下一列。每列结束须全员点击 Next Round。</p><p>所有玩家查看最终领土明细并确认后才可重新开局。同分先比较最大连通领土，再比较皇冠总数，仍同分则共享胜利。</p>", en: "<p>Use standard 5 \u00d7 5 kingdoms without centered-castle, full-grid or 7 \u00d7 7 bonuses. Two players use 24 dominoes and two kings each. Three use 36 and four use 48. Kings draft the opening row in shuffled order. Later place in ascending reserved number order and draft the next row. Everyone clicks Next Round after each completed row.</p><p>Final territory breakdowns must be acknowledged by everyone before restarting. Ties use the largest territory, then total crowns, then shared victory.</p>" } },
      { id: "placement", label: { zh: "摆放", en: "Placement" }, html: { zh: "<p>板块必须与已有城堡(🏰)相邻，或至少一半与已有同类地形相邻，只算上下左右，不算对角。不能重叠，整个王国连同城堡的横纵跨度都不能超过 5 格，但城堡不必居中。板块自身的两半相接不能单独满足连接条件。只有完全无合法位置时才能弃置。</p><p>圆点表示至少有一个朝向能放下第一半。点击圆点会优先保留当前朝向，否则自动选择可放朝向。预览的 1、2 对应两半，用棋盘下方箭头移动、Rotate 旋转、Place domino 确认，Cancel 或 Escape 取消。旋转动画以板块几何中心为轴，之后吸附格线。绿色表示可放，红色会说明占位、超出 5×5 或没有同类邻接。斜纹格表示该处会让王国跨度超过 5 格。</p>", en: "<p>A domino must touch the castle (🏰) or match an already placed terrain on at least one half along an edge, not diagonally. Do not overlap or exceed five cells in either dimension, counting the castle. The castle need not stay centered. The two halves touching each other do not establish a connection. Discard is allowed only when no legal placement exists.</p><p>Dots mark legal first-half anchors in at least one direction. Tapping a dot keeps your direction if possible, otherwise it chooses a fitting direction. Preview numbers 1 and 2 identify the halves. Use the nearby arrows, Rotate and Place domino, or Cancel and Escape to cancel. Rotation animates around the geometric center before snapping to the grid. Green means legal. Red explains an overlap, a span exceeding 5 × 5 or a missing edge match. Hatched squares would exceed the kingdom's five-cell span.</p>" } },
      { id: "terrain", label: { zh: "领土计分", en: "Terrain" }, html: { zh: "<p>麦田(🌾)、森林(🌲)、湖泊(💧)、牧场(🌼)、沼泽(🍄)、矿山(⛏️)各自形成正交连通领土，斜角不相连。每片领土分数为格数乘其皇冠(👑)总数。没有皇冠的领土为零分，城堡不计分且不把相同地形连接。</p>", en: "<p>Fields (\ud83c\udf3e), Forests (\ud83c\udf32), Lakes (\ud83d\udca7), Pastures (\ud83c\udf3c), Swamps (\ud83c\udf44) and Mines (\u26cf\ufe0f) form orthogonally connected territories. Diagonals do not connect. Each territory scores cell count times its crowns (\ud83d\udc51). Crownless territories score zero. The castle scores nothing and does not join separated terrain.</p>" } },
    ]
  };
  const terrain={field:["🌾","Field","#e6c95e"],forest:["🌲","Forest","#78a77b"],water:["💧","Lake","#79b7d8"],grass:["🌼","Pasture","#b2c784"],swamp:["🍄","Swamp","#bc99a9"],mine:["⛏️","Mine","#b1a393"],castle:["🏰","Castle","#e4d3b5"]};
  const directions=[[1,0],[0,1],[-1,0],[0,-1]];

  function init() {
    if (typeof window.obgCreateHelp !== "function" || typeof window.obgCreateExplain !== "function") return;
    const byId = (suffix) => document.getElementById(PREFIX + suffix);
    const panel = byId("Panel");
    if (!panel || panel.dataset.initialized) return;
    panel.dataset.initialized = "true";
    let view = null;
    let activeRoom = null;
    let selected = [];
    let choice = null;
    let busy = false;
    let requestTimer = null;
    let tooltipTimer = null;
    let press = null;
    let moved = false;
    let boardPlayer = null;
    let preview = null;
    let frameOrigin = null;
    let reviewKey = null;
    const explanations = {
      commit: "Confirm this selection. It becomes public only when the rules reveal it. You may cancel before confirming.",
      review: "Review the itemized results. Every player, including eliminated players, must acknowledge before continuing.",
      next_round: "Acknowledge this round. The next round starts only after every player confirms.",
      confirm_end: "Confirm the final breakdown. Room Control enables Play Again only after everyone confirms.",
      board: "Place a domino adjacent to the castle or matching existing terrain. Count the castle in the five-by-five limit, but it need not stay in the center. Dots mark legal first-half anchors in any orientation. Tapping a dot chooses a fitting direction. Numbers 1 and 2 identify the halves. Shaded squares would exceed the current kingdom's five-cell span. An invalid preview shows a blue dashed possible 5 × 5 frame. Use the frame arrows to inspect alternatives without locking the boundary.",
      frames: "The blue outline shows one possible 5 × 5 frame containing your castle and every placed tile. Use the arrows to inspect all remaining frames. This is only a guide, not a locked boundary or a legal-placement guarantee. Overlaps and terrain matching still apply. The red preview is not counted as already placed.",
      rotate: "Rotate the domino around its geometric center, then snap to the grid. Arrows move it one cell.",
      player: "Full player names identify seats. Public scores and revealed cards are shown here. Hidden hands remain private.",
      claim: "Reserve one domino for the next round, not for immediate placement. Its number sets that king's next turn order. Each king places one current domino, then reserves one next-round domino.",
      turn_order: "Current-round dominoes resolve in ascending number order. Two players have two kings each, so each places two dominoes in separate turns per round. Next-round reservations are a different row.",
      round_progress: "Placed counts your current-round dominoes already on the board. Discarded dominoes are counted separately and are no longer waiting. Reserved counts the separate next-round row. With two players, you have two kings and two dominoes per round, placed in two separate turns.",
      place: "Place the preview. At least one half must connect to the castle or matching terrain. The entire kingdom must fit in five by five.",
      discard: "Discard only when no legal placement exists. The server checks every position and orientation."

    };
    const help = window.obgCreateHelp(HELP);
    const explain = window.obgCreateExplain({ gameId: GAME_ID, attribute: "data-sg-explain", explanations: explanations,
      root: () => panel, button: byId("ExplainBtn"), bypass: ["#kingdominoHelpBtn", "#kingdominoExplainBtn", "[data-kd-review-close]"] });
    const me = () => view?.players.find((member) => member.player_id === view.you);
    const name = (player) => view?.players.find((member) => member.player_id === player)?.name || "Spectator";
    const can = (kind) => !busy && view?.legal_actions?.includes(kind);
    const button = (label, kind, fields = {}, enabled = can(kind)) => `<button type="button" data-sg-action="${escape(JSON.stringify({type:kind,...fields}))}" data-sg-explain="${kind}" ${enabled ? "" : "disabled"}>${escape(label)}</button>`;
    const caption = (title, extra = "") => `<div class="${CLASS}-caption"><h3>${title}</h3><span>${extra}</span></div>`;
    function send(action) {
      if (!can(action.type) || (typeof roomSessionReady !== "undefined" && !roomSessionReady)) return;
      busy = true;
      socket.emit("game:action", { action: { ...action, step: view.step } });
      render();
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { busy = false; render(); }, 8000);
    }
    function confirmHTML(label = "Confirm", valid = true) {
      return `<div class="${CLASS}-inline" data-sg-confirm><button type="button" class="primary" data-sg-commit data-sg-explain="commit" ${valid && !busy ? "" : "disabled"}>${busy ? "Sending…" : escape(label)}</button><button type="button" data-sg-cancel>Cancel</button></div>`;
    }
    function tip(text) { return `data-sg-tip="${escape(text)}" tabindex="0"`; }
    function cardNode(content, key, id, selectable, color = "") {
      explanations[key] = content.detail;
      const attrs = selectable ? `data-sg-select="${id}" aria-pressed="${selected.includes(id)}"` : tip(content.detail);
      const tag = selectable ? "button" : "div";
      return `<${tag} ${selectable ? 'type="button"' : ''} class="${CLASS}-card" ${attrs} data-sg-explain="${key}" style="--card-color:${color || 'var(--sg-accent)'}">${content.html}</${tag}>`;
    }
    function hideTip() { clearTimeout(tooltipTimer); byId("Tooltip").classList.add("hidden"); }
    function showTip(node) {
      hideTip();
      const target = byId("Tooltip");
      target.textContent = node.dataset.sgTip;
      target.style.left = "12px";
      target.style.top = "12px";
      target.classList.remove("hidden");
      const rect = node.getBoundingClientRect();
      const box = target.getBoundingClientRect();
      target.style.left = `${Math.max(12, Math.min(innerWidth-box.width-12,rect.left))}px`;
      target.style.top = `${Math.max(12, Math.min(innerHeight-box.height-12,rect.bottom+6))}px`;
      tooltipTimer = setTimeout(hideTip, 3000);
    }
    function tileHTML(tile) { return `<span class="${CLASS}-domino">${tile.cells.map((cell)=>{const info=terrain[cell.terrain];return `<span class="${CLASS}-half" style="background:${info[2]}"><span>${info[0]}</span><small>${"👑".repeat(cell.crowns)||"—"}</small></span>`;}).join("")}</span>`; }
    function legalPreview() { return preview && view.placements.some((entry)=>entry.x===preview.x&&entry.y===preview.y&&entry.rotation===preview.rotation); }
    function currentTile() { return view.current[view.index]?.tile; }
    function previewCells() {
      if (!preview) return [];
      const delta = directions[preview.rotation];
      return currentTile().cells.map((cell,index)=>({...cell,x:preview.x+delta[0]*index,y:preview.y+delta[1]*index}));
    }
    function boardSpan(board, cells = []) {
      const coordinates = Object.keys(board).map((key)=>key.split(",").map(Number)).concat(cells.map((cell)=>[cell.x,cell.y]));
      return [0,1].map((axis)=>Math.max(...coordinates.map((point)=>point[axis]))-Math.min(...coordinates.map((point)=>point[axis]))+1);
    }
    function frameGuide(board) {
      const coordinates = Object.keys(board).map((key)=>key.split(",").map(Number));
      const minColumn = Math.min(...coordinates.map((point)=>point[0]));
      const maxColumn = Math.max(...coordinates.map((point)=>point[0]));
      const minRow = Math.min(...coordinates.map((point)=>point[1]));
      const maxRow = Math.max(...coordinates.map((point)=>point[1]));
      const frames = [];
      for (let row=maxRow-4;row<=minRow;row+=1) {
        for (let column=maxColumn-4;column<=minColumn;column+=1) frames.push({x:column,y:row});
      }
      let index = frames.findIndex((frame)=>frameOrigin===`${frame.x},${frame.y}`);
      if (index<0) {
        const cells = previewCells();
        const centerColumn = cells.length?(cells[0].x+cells[1].x)/2:(minColumn+maxColumn)/2;
        const centerRow = cells.length?(cells[0].y+cells[1].y)/2:(minRow+maxRow)/2;
        const distance = (frame)=>Math.abs(frame.x+2-centerColumn)+Math.abs(frame.y+2-centerRow);
        index = frames.reduce((best,frame,current)=>distance(frame)<distance(frames[best])?current:best,0);
      }
      return {frames,index,frame:frames[index]};
    }
    function frameControls(guide) {
      return `<div class="${CLASS}-frame-controls" data-sg-explain="frames"><span ${tip(explanations.frames)}>5 × 5 frame · ${guide.index+1}/${guide.frames.length}${guide.frames.length===1?" · only option":""}</span>${guide.frames.length>1?`<button type="button" data-kd-frame="-1" data-sg-explain="frames" aria-label="Previous possible 5 by 5 frame" ${busy?"disabled":""}>←</button><button type="button" data-kd-frame="1" data-sg-explain="frames" aria-label="Next possible 5 by 5 frame" ${busy?"disabled":""}>→</button>`:""}</div>`;
    }
    function placementFeedback(board) {
      if (!preview) return "Tap a dot · a legal first-half anchor in at least one direction.";
      const cells = previewCells();
      const span = boardSpan(board,cells);
      if (legalPreview()) return `✓ Ready to place · ${span[0]} × ${span[1]} of 5 × 5`;
      if (cells.some((cell)=>board[`${cell.x},${cell.y}`])) return "Occupied square · both halves need empty cells.";
      if (span.some((size)=>size>5)) return `Too wide or tall · ${span[0]} × ${span[1]} exceeds 5 × 5, counting 🏰.`;
      return "No edge match · touch 🏰 or an existing matching terrain. Diagonals do not count.";
    }
    function playerMark(playerId) {
      return ["🔴","🔵","🟢","🟡"][view.players.findIndex((player)=>player.player_id===playerId)] || "◇";
    }
    function ownerHTML(playerId) {
      return `<span class="${CLASS}-owner">${playerMark(playerId)} <strong>${escape(name(playerId))}</strong></span>`;
    }
    function resolved(index) {
      return ["round_over","final_review","game_over"].includes(view.stage) || index<view.index || index===view.index&&view.stage==="claim";
    }
    function draftRound() { return view.stage==="opening"?1:view.round+1; }
    function renderTurnStatus() {
      if(!view.active_player) return `<div class="${CLASS}-status">${view.stage==="round_over"?"Round complete · review before the next round":"Review kingdoms"}</div>`;
      const dual=view.players.length===2;
      const king=view.stage==="opening"?view.market.filter((entry)=>entry.owner===view.active_player).length+1:view.current.slice(0,view.index+1).filter((entry)=>entry.owner===view.active_player).length;
      const placing=view.stage==="place";
      const final=view.current.length&&!view.market.length;
      const discarded=view.stage==="claim"&&view.players.find((player)=>player.player_id===view.active_player).discarded.includes(view.current[view.index].domino);
      return `<div class="${CLASS}-status" aria-live="polite" data-sg-explain="turn_order" ${tip(`${name(view.active_player)}. ${explanations.turn_order}`)}>${ownerHTML(view.active_player)}${dual?`<span class="${CLASS}-king-turn">King ${king} of 2</span>`:""}<span class="${CLASS}-turn-steps"><span class="${placing?"is-now":""}">${view.stage==="opening"?"Opening draft":`${placing?"1 · Place":discarded?"✓ Discarded":"✓ Placed"} #${view.current[view.index].domino}`}</span>${final?"<span>Final round · no next draft</span>":`<span aria-hidden="true">→</span><span class="${!placing?"is-now":""}">${view.stage==="opening"?"Reserve":"2 · Reserve"} for round ${draftRound()}</span>`}</span></div>`;
    }
    function renderProgress() {
      const player=me();
      if(!player) return "";
      const current=view.current.filter((entry)=>entry.owner===view.you);
      const done=view.current.filter((entry,index)=>entry.owner===view.you&&resolved(index)).length;
      const discarded=current.filter((entry)=>player.discarded.includes(entry.domino)).length;
      const reserved=view.market.filter((entry)=>entry.owner===view.you).length;
      const total=view.players.length===2?2:1;
      return `<div class="${CLASS}-round-progress" data-sg-explain="round_progress" ${tip(explanations.round_progress)}><span data-kd-progress-current>${view.stage==="opening"?"You · reserve first":`You · this round: ${done-discarded}/${current.length} placed${discarded?` · ${discarded} discarded`:""} · ${current.length-done} left`}</span><span data-kd-progress-next>${view.market.length?`You · round ${draftRound()}: ${reserved}/${total} reserved`:"Final round · no next draft"}</span></div>`;
    }
    function renderCurrentOrder() {
      if(!view.current.length) return "";
      const review=["round_over","final_review","game_over"].includes(view.stage);
      const entries=view.current.map((entry,index)=>{
        const active=!review&&index===view.index;
        const done=resolved(index);
        const discarded=view.players.find((player)=>player.player_id===entry.owner).discarded.includes(entry.domino);
        const status=done?(discarded?"Discarded":"Placed"):(active?"Place now":"Waiting");
        const detail=`#${entry.domino} · ${name(entry.owner)} · ${status}. ${explanations.turn_order}`;
        explanations[`order${entry.domino}`]=detail;
        return `<li class="${CLASS}-order-entry ${active?"is-active":""} ${done?"is-resolved":""}" data-kd-current="${entry.domino}" data-kd-status="${status}" ${active?'aria-current="step"':""} data-sg-explain="order${entry.domino}" ${tip(detail)}><span class="${CLASS}-order-number">${index+1} · #${entry.domino}</span>${ownerHTML(entry.owner)}${tileHTML(entry.tile)}<span class="${CLASS}-order-status">${done?"✓ ":""}${status}${active&&view.stage==="claim"?" · reserve":""}</span></li>`;
      }).join("");
      return `${caption("THIS ROUND · PLACE IN ORDER",view.players.length===2?"2 kings each":"Lowest # first")}<ol class="${CLASS}-current-order" style="--kd-order-count:${view.current.length}" aria-label="Current-round placement order">${entries}</ol>`;
    }
    function renderBoard() {
      if(!view.players.some((player)=>player.player_id===boardPlayer)) boardPlayer=me()?.player_id||view.players[0].player_id;
      const player=view.players.find((entry)=>entry.player_id===boardPlayer);
      const own=boardPlayer===view.you;
      const delta=preview?directions[preview.rotation]:[1,0];
      const tile=currentTile();
      const guide=own&&(view.legal_actions.includes("discard")||view.legal_actions.includes("place")&&preview&&!legalPreview())?frameGuide(player.board):null;
      let grid="";
      for(let row=-4;row<=4;row+=1) for(let column=-4;column<=4;column+=1) {
        const entry=player.board[`${column},${row}`];
        let previewIndex=-1;
        if(own&&can("place")&&preview) {
          if(column===preview.x&&row===preview.y) previewIndex=0;
          if(column===preview.x+delta[0]&&row===preview.y+delta[1]) previewIndex=1;
        }
        const visible=entry||(previewIndex>=0?tile.cells[previewIndex]:null);
        const info=visible?terrain[visible.terrain]:null;
        const hint=own&&view.placements.some((placement)=>placement.x===column&&placement.y===row);
        const outside=boardSpan(player.board,[{x:column,y:row}]).some((size)=>size>5);
        const detail=visible?`${info[1]} (${info[0]}), ${visible.crowns} crowns. A territory scores connected area times crowns.`:"Empty cell. Choose an anchor for the first half of the domino.";
        explanations[`cell${column}x${row}`]=detail;
        grid+=`<button type="button" class="${CLASS}-cell ${outside?"is-outside":""} ${hint?"is-hint":""} ${previewIndex>=0?`is-preview ${legalPreview()?"":"is-invalid"}`:""}" data-kd-cell="${column},${row}" data-sg-explain="cell${column}x${row}" aria-label="${escape(`${column}, ${row}: ${detail}${hint?" Legal anchor in at least one direction.":""}`)}" style="${info?`background:${info[2]}`:""}" ${own&&can("place")?"":'data-sg-tip="'+escape(detail)+'"'}>${previewIndex>=0?`<b class="${CLASS}-half-number">${previewIndex+1}</b>`:""}${info?`<span>${info[0]}</span><small>${"👑".repeat(visible.crowns)}</small>`:""}</button>`;
      }
      if(guide?.frame) grid+=`<div class="${CLASS}-frame-outline" data-kd-frame-origin="${guide.frame.x},${guide.frame.y}" aria-hidden="true" style="left:${(guide.frame.x+4)*100/9}%;top:${(guide.frame.y+4)*100/9}%;width:${500/9}%;height:${500/9}%"></div>`;
      let controls="";
      if(own&&view.legal_actions.includes("place")) explanations.place=`${placementFeedback(player.board)} ${explanations.board}`;
      if(own&&view.legal_actions.includes("place")) controls=`<div class="${CLASS}-placement-feedback ${preview?(legalPreview()?"is-valid":"is-invalid"):""}" role="status" data-sg-explain="board"><span>${placementFeedback(player.board)}</span>${preview?'<button type="button" data-sg-cancel>Cancel</button>':""}</div><div class="${CLASS}-controls"><button type="button" data-sg-explain="rotate" data-kd-move="0,-1" aria-label="Move up" ${preview&&!busy?"":"disabled"}>↑</button><button type="button" data-sg-explain="rotate" data-kd-move="-1,0" aria-label="Move left" ${preview&&!busy?"":"disabled"}>←</button><button type="button" data-kd-rotate data-sg-explain="rotate" ${preview&&!busy?"":"disabled"}>Rotate ↻</button><button type="button" data-sg-explain="rotate" data-kd-move="1,0" aria-label="Move right" ${preview&&!busy?"":"disabled"}>→</button><button type="button" data-sg-explain="rotate" data-kd-move="0,1" aria-label="Move down" ${preview&&!busy?"":"disabled"}>↓</button>${button("Place domino","place",preview?{x:preview.x,y:preview.y,rotation:preview.rotation}:{},!!legalPreview()&&!busy)}</div>`;
      if(own&&can("discard")) controls=`<div class="${CLASS}-inline">No legal placement. ${button("Discard domino","discard")}</div>`;
      if(guide?.frame) controls=`${frameControls(guide)}${controls}`;
      const market=view.market.map((entry)=>`<div class="${CLASS}-ticket ${entry.owner?"is-reserved":""}" data-kd-next="${entry.domino}"><button type="button" aria-label="Reserve domino #${entry.domino} for round ${draftRound()}" style="width:100%;padding:0;border:0;background:none" data-kd-claim="${entry.domino}" data-sg-explain="claim" ${can("claim")&&!entry.owner?"":"disabled"}>${tileHTML(entry.tile)}</button><small>#${entry.domino} · ${entry.owner?"Reserved":"Available"}</small>${entry.owner?`<span ${tip(`Reserved for round ${draftRound()} by ${name(entry.owner)}. Not a current-round placement.`)}>${ownerHTML(entry.owner)}</span>`:""}${choice?.domino===entry.domino?confirmHTML(`Reserve #${entry.domino}`):""}</div>`).join("");
      return `${renderTurnStatus()}${renderProgress()}<div class="${CLASS}-layout" data-kd-phase="${view.stage}"><section class="${CLASS}-kingdom">${caption("KINGDOM",`${playerMark(boardPlayer)} ${escape(player.name)} · ${player.score.total} points`)}<div class="${CLASS}-tabs">${view.players.map((entry)=>`<button type="button" data-kd-player="${escape(entry.player_id)}" aria-label="View ${escape(entry.name)}'s kingdom, ${entry.score.total} points" aria-pressed="${entry.player_id===boardPlayer}"><span>${entry.player_id===boardPlayer?"✓":playerMark(entry.player_id)}</span><span>${escape(entry.name)}</span><strong>${entry.score.total}</strong></button>`).join("")}</div><div class="${CLASS}-grid" data-sg-explain="board">${grid}</div>${controls}</section><aside>${view.current.length?`<section class="${CLASS}-current-section">${renderCurrentOrder()}</section>`:""}<section class="${CLASS}-draft-section">${view.market.length?`${caption(`RESERVE FOR ROUND ${draftRound()}`,`${view.deck_count} in supply`)}<div class="${CLASS}-market" aria-label="Reservations for round ${draftRound()}">${market}</div>`:`<p class="${CLASS}-no-draft">Final round · no more reservations</p>`}</section></aside></div>`;
    }
    function renderPlayers() { return view.players.map((player,index)=>`<article class="${CLASS}-player"><h4><span>${["🔴","🔵","🟢","🟡"][index]}</span><strong>${escape(player.name)}</strong></h4><p ${tip(`Score: ${player.score.total}. Largest territory: ${player.score.largest}. Total crowns (👑): ${player.score.crowns}. These are the tiebreakers in order.`)}>${player.score.total} points · 👑 ${player.score.crowns} · Largest ${player.score.largest}</p>${player.discarded.length?`<p>Discarded: ${player.discarded.map((entry)=>`#${entry}`).join(", ")}</p>`:""}</article>`).join(""); }
    function reviewDetails() { return view.players.map((player)=>`<article><strong>${escape(player.name)} · ${player.score.total} points</strong><ul>${player.score.regions.map((region)=>`<li>${terrain[region.terrain][0]} ${terrain[region.terrain][1]}: ${region.size} × ${region.crowns} crowns = ${region.points}</li>`).join("")||"<li>No scoring territories yet</li>"}</ul></article>`).join(""); }
    function commit() { if(choice) send(choice); }
    function handleClick(event) {
      const tab=event.target.closest("[data-kd-player]");
      if(tab) {boardPlayer=tab.dataset.kdPlayer;render();return true;}
      const claim=event.target.closest("[data-kd-claim]");
      if(claim&&!claim.disabled) {choice={type:"claim",domino:Number(claim.dataset.kdClaim)};render();return true;}
      const frameButton=event.target.closest("[data-kd-frame]");
      if(frameButton&&!frameButton.disabled&&boardPlayer===view.you) {
        const guide=frameGuide(me().board);
        const frame=guide.frames[(guide.index+Number(frameButton.dataset.kdFrame)+guide.frames.length)%guide.frames.length];
        frameOrigin=`${frame.x},${frame.y}`;
        render();return true;
      }
      if(!can("place")||boardPlayer!==view.you) return false;
      const cell=event.target.closest("[data-kd-cell]");
      if(cell) {
        const [column,row]=cell.dataset.kdCell.split(",").map(Number);
        const rotation=preview?.rotation||0;
        const fitting=view.placements.filter((entry)=>entry.x===column&&entry.y===row);
        preview={x:column,y:row,rotation:fitting.find((entry)=>entry.rotation===rotation)?.rotation??fitting[0]?.rotation??rotation};
        frameOrigin=null;
        render();return true;
      }
      const move=event.target.closest("[data-kd-move]");
      if(move&&preview) {const [column,row]=move.dataset.kdMove.split(",").map(Number);preview.x=Math.max(-4,Math.min(4,preview.x+column));preview.y=Math.max(-4,Math.min(4,preview.y+row));delete preview.center;frameOrigin=null;render();return true;}
      if(event.target.closest("[data-kd-rotate]")&&preview) {
        const old=directions[preview.rotation];
        const center=preview.center || {x:preview.x+old[0]/2,y:preview.y+old[1]/2};
        preview.center=center;
        const previous=preview.rotation;
        preview.rotation=(preview.rotation+1)%4;
        const next=directions[preview.rotation];
        preview.x=Math.max(-4,Math.min(4,Math.floor(center.x-next[0]/2)));
        preview.y=Math.max(-4,Math.min(4,Math.floor(center.y-next[1]/2)));
        frameOrigin=null;
        render();
        const grid=panel.querySelector(`.${CLASS}-grid`);
        const square=grid.querySelector("button").getBoundingClientRect().width;
        const piece=document.createElement("div");
        piece.className=`${CLASS}-rotation-ghost`;
        piece.style.cssText=`width:${square*2}px;height:${square}px;left:${(center.x+4.5)*square-square}px;top:${(center.y+4.5)*square-square/2}px`;
        piece.innerHTML=tileHTML(currentTile());
        grid.appendChild(piece);
        const animation=piece.animate([{transform:`rotate(${previous*90}deg)`},{transform:`rotate(${(previous+1)*90}deg)`}],{duration:180});
        animation.onfinish=()=>piece.remove();
        return true;
      }
      return false;
    }

    function renderReview() {
      const dialog=byId("Review");
      if (!["round_over", "final_review", "game_over"].includes(view.stage)) {
        dialog.close();
        reviewKey=null;
        return "";
      }
      const final = view.stage !== "round_over";
      const heading = final ? `${view.winners.map(name).join(" & ")} wins` : `Round ${view.round} complete`;
      const kind = final ? "confirm_end" : "next_round";
      byId("ReviewTitle").textContent=heading;
      const body=byId("ReviewBody");
      const scroll=body.scrollTop;
      body.innerHTML=`<p class="${CLASS}-review-wait">${view.players.map((player)=>`${escape(player.name)}: ${player.ready?"✓ confirmed":"reviewing"}`).join(" · ")}</p><div class="${CLASS}-review">${reviewDetails()}</div>`;
      body.scrollTop=scroll;
      byId("ReviewActions").innerHTML=view.stage==="game_over"?'<span>All results confirmed · use Play Again in Room Control.</span>':me()?button(me().ready?"Waiting for table…":final?"Confirm final scores":"Next Round",kind):"Spectating · waiting for all players to confirm";
      const key=`${activeRoom}:${view.you}:${view.round}:${view.stage}`;
      if(reviewKey!==key) {
        reviewKey=key;
        body.scrollTop=0;
        openReview();
      }
      return `<div class="${CLASS}-review-dock"><span>${escape(heading)}${me()?.ready?" · ✓ confirmed":""}</span><button type="button" data-kd-review-open data-sg-explain="review">Review results</button></div>`;
    }
    function openReview() {
      const dialog=byId("Review");
      if(!dialog.open) {
        const scroll=window.scrollY;
        dialog.showModal();
        window.scrollTo(0,scroll);
      }
    }
    function dockReview() {
      byId("Review").close();
      panel.querySelector("[data-kd-review-open]")?.focus({preventScroll:true});
    }
    function render() {
      if (!view) return;
      byId("Lobby").classList.add("hidden");
      byId("Table").classList.remove("hidden");
      const active = view.decision_player || view.active_player;
      byId("Round").textContent = `${view.round !== undefined ? `ROUND ${view.round}` : `TURN ${view.turn}`} · ${view.stage.replaceAll("_", " ").toUpperCase()}`;
      byId("State").textContent = busy ? "Sending…" : view.legal_actions.length ? "Your decision" : active ? `${name(active)} is deciding` : "Waiting for the table";
      byId("Board").innerHTML = renderBoard();
      byId("Results").innerHTML = renderReview();
      byId("Players").innerHTML = renderPlayers();
      byId("History").innerHTML = renderHistory();
      explain.refresh();
    }
    function renderHistory() {
      return view.history.slice(-24).map((entry) => `<p>${escape(typeof entry === "string" ? entry : `Round ${entry.round || ""} reviewed`)}</p>`).join("") || "No completed turns yet.";
    }
    function renderState(data) {
      if (data?.game_type !== GAME_ID || !data.view) return;
      if (typeof currentRoomState !== "undefined" && currentRoomState?.room_id && currentRoomState.room_id !== data.room_id) return;
      if (!view || data.room_id !== activeRoom || view.step !== data.view.step) { selected = []; choice = null; preview = null; frameOrigin = null; }
      activeRoom = data.room_id;
      view = data.view;
      busy = false;
      clearTimeout(requestTimer);
      hideTip();
      render();
    }
    function syncRoom(room) {
      if (room?.game_type !== GAME_ID || room.status === "lobby" || activeRoom !== room.room_id) {
        view = null;
        selected = [];
        choice = null;
        preview = null;
        frameOrigin = null;
        boardPlayer = null;
        reviewKey = null;
        byId("Review").close();
        busy = false;
        clearTimeout(requestTimer);
        hideTip();
        help.close();
        explain.exit();
        byId("Lobby").classList.remove("hidden");
        byId("Table").classList.add("hidden");
      }
      activeRoom = room?.game_type === GAME_ID ? room.room_id : null;
    }
    panel.addEventListener("pointerdown", (event) => { press = {x:event.clientX,y:event.clientY}; moved = false; });
    panel.addEventListener("pointermove", (event) => { if (press && Math.hypot(event.clientX-press.x,event.clientY-press.y)>10) moved = true; });
    panel.addEventListener("pointercancel", () => { moved = true; press = null; });
    panel.addEventListener("click", (event) => {
      if (moved) { moved = false; return; }
      if (event.target.closest("[data-kd-review-close]")) { dockReview(); return; }
      if (event.target.closest("[data-kd-review-open]")) { openReview(); return; }
      if (event.target.closest("[data-sg-cancel]")) { selected = []; choice = null; preview = null; render(); return; }
      if (event.target.closest("[data-sg-commit]")) { commit(); return; }
      const action = event.target.closest("[data-sg-action]");
      if (action && !action.disabled) { send(JSON.parse(action.dataset.sgAction)); return; }
      if (handleClick(event)) return;
      const node = event.target.closest("[data-sg-tip]");
      if (node && !node.closest("button")) { showTip(node); return; }
      if (!event.target.closest("button,summary,details,[data-sg-confirm]")) { selected = []; choice = null; preview = null; render(); }
    });
    byId("Review").addEventListener("cancel",(event)=>{event.preventDefault();dockReview();});
    panel.addEventListener("pointerover", (event) => { const node = event.target.closest("[data-sg-tip]"); if (event.pointerType === "mouse" && node && !node.closest("button")) showTip(node); });
    panel.addEventListener("pointerout", (event) => { if (event.target.closest("[data-sg-tip]")) hideTip(); });
    panel.addEventListener("focusin", (event) => { if (event.target.matches("[data-sg-tip]")) showTip(event.target); });
    document.addEventListener("keydown", (event) => { if (event.key === "Escape") { hideTip(); if (selected.length || choice || preview) { selected=[]; choice=null; preview=null; render(); } } });
    window.addEventListener("scroll", hideTip, true);
    window.addEventListener("resize", hideTip);
    byId("HelpBtn").addEventListener("click", () => help.open());
    byId("ExplainBtn").addEventListener("click", () => explain.toggle());
    window.showKingdominoHeaderActions = (visible) => { byId("HeaderActions").style.display = visible ? "flex" : "none"; if (!visible) { help.close(); explain.exit(); hideTip(); byId("Review").close(); } };
    window.renderKingdominoGameState = renderState;
    socket.on("room:state", syncRoom);
    socket.on("system:error", () => { if (busy) { busy = false; clearTimeout(requestTimer); render(); } });
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && typeof currentRoomState !== "undefined" && currentRoomState?.status !== "lobby" && lastGameStatePayload?.room_id === currentRoomState?.room_id) renderState(lastGameStatePayload);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
