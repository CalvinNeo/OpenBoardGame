// Perfect Mismatch — board, clues, round review and final scores.
// Help / Explain / Hint follow designs/task40.md and DEV_GUIDE.md.
(function () {
  "use strict";

  const GAME_ID = "perfect_mismatch";
  const ROOT_ID = "mismatchPanel";
  const HEADER_ID = "mismatchHeaderActions";
  const EXPLAIN_ATTR = "data-mismatch-explain";
  const TIP_ATTR = "data-mismatch-tip";
  const RESULT_PHASES = ["reveal", "final_review", "game_over"];

  const ID_COLORS = ["#dc2626", "#2563eb", "#16a34a", "#d97706", "#7c3aed", "#0891b2", "#db2777", "#4b5563"];
  const ID_SHAPES = ["●", "▲", "■", "◆", "★", "⬢", "▼", "✦"];

  const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ESCAPES[ch]);

  // --- Help & Explain content (designs/task40.md) -------------------------

  const MISMATCH_HELP = {
    gameId: GAME_ID,
    title: { zh: "绝妙误解 · Perfect Mismatch", en: "Perfect Mismatch" },
    basic: {
      win: {
        zh: "每位玩家轮流当一次队长(👑)，一整圈结束并且所有人确认终局得分之后，总分最高的玩家获胜。",
        en: "Every player takes one turn as the Leader(👑). Once the circle ends and everyone has confirmed the final scores, the highest total wins."
      },
      turn: {
        zh: "当队长时按顺序设置每一条线索滑块。不当队长时在五个词里锁定一个猜测。",
        en: "As the Leader you set each clue slider in order. As a guesser you lock in one of the five words."
      },
      key: {
        zh: "队长要让线索指向目标词(🎯)又不能太直白。猜词者要尽早锁定，因为越早锁定猜中得分越高。",
        en: "The Leader points the clues at the target word(🎯) without making it obvious, and guessers lock in early because an early correct lock is worth more."
      }
    },
    sections: [
      {
        id: "words",
        label: { zh: "任务卡与目标词", en: "Task card and target" },
        html: {
          zh: "<p>每一轮会翻开一张任务卡，上面并排写着五个词，其中一个被秘密指定为本轮的目标词(🎯)。</p>"
            + "<p>队长知道哪个词是目标词，其他玩家只看得到这五个词。Words 区域始终列出这五个词，Reveal 之后目标词才对所有人公开。</p>",
          en: "<p>Each round flips a task card carrying five words, and one of them is secretly chosen as this round's target word(🎯).</p>"
            + "<p>The Leader knows which word is the target while everyone else only sees the five words. The Words area always lists all five, and the target becomes public after Reveal.</p>"
        }
      },
      {
        id: "sliders",
        label: { zh: "线索滑块", en: "Clue sliders" },
        html: {
          zh: "<p>每一轮发出若干条线索滑块，每条滑块的两端各有一个属性词，例如 危险的 和 可靠的。这两个词不一定是反义词，荒谬的组合正是乐趣所在。</p>"
            + "<p>滑块的范围是 0 到 10。0 表示完全贴近左边的属性词，10 表示完全贴近右边的属性词，中间的数字表示偏向哪一侧以及偏了多少。</p>"
            + "<p>队长要按顺序一条一条地设置，拖到想要的位置后按 Set 提交，下一条才会解锁。第一条滑块提交之后猜测就同时开放，猜词者不必等队长全部设完。</p>",
          en: "<p>Each round deals several clue sliders, and every slider sits between two attribute words such as dangerous and reliable. The two words are not necessarily opposites, and the odd pairings are the fun of the game.</p>"
            + "<p>A slider runs from 0 to 10. 0 sits entirely on the left attribute word and 10 sits entirely on the right one, while the numbers in between describe which side it leans to and how far.</p>"
            + "<p>The Leader sets them one at a time in order by dragging to a position and pressing Set, which unlocks the next slider. Guessing opens as soon as the first slider is submitted, so guessers never wait for the Leader to finish.</p>"
        }
      },
      {
        id: "guessing",
        label: { zh: "猜测与抢答", en: "Guessing and turn order" },
        html: {
          zh: "<p>不是队长的每位玩家每轮可以锁定一次猜测。点一个词，再按 Lock in 就算锁定，锁定之后不能更改。</p>"
            + "<p>锁定的先后顺序会公开记录，词条和玩家旁边的 #序号 就是抢答顺位。你锁定了哪个词在 Reveal 之前只有你自己知道。</p>"
            + "<p>队长不参与猜测，他的工作是让线索恰好能读懂。</p>",
          en: "<p>Every player other than the Leader may lock in one guess per round. Tap a word and press Lock in to commit, because a locked guess cannot be changed.</p>"
            + "<p>The order of locking is recorded publicly, and the #number beside a word or a player is that player's place in the queue. Which word you locked stays private until Reveal.</p>"
            + "<p>The Leader never guesses, because their whole job is making the clues readable.</p>"
        }
      },
      {
        id: "scoring",
        label: { zh: "计分规则", en: "Scoring" },
        html: {
          zh: "<p>队长按 Reveal 之后本轮结算。得分按锁定顺序计算，第 1 个锁定的人猜中得 3 分，第 2 个锁定的人猜中得 2 分，之后锁定的人猜中各得 1 分。猜错或者没有锁定都不得分。</p>"
            + "<p>队长每有一人猜中就得 1 分。没有任何人猜中时队长要扣 1 分。所有猜词者都猜中时，队长在人数之外再加 1 分。</p>"
            + "<p>所以队长要把线索拿捏在中间。太隐晦会颗粒无收，太直白会让所有人都猜中。</p>"
            + "<p>Reveal 要求全部滑块都已设置。队长不必等所有人锁定就可以揭示，但还没锁定的人会失去这一轮的得分机会。</p>",
          en: "<p>The round is scored when the Leader presses Reveal. Points follow the locking order. The first player to lock in scores 3 if correct, the second scores 2 if correct, and everyone who locks in later scores 1 if correct. A wrong guess or no guess scores nothing.</p>"
            + "<p>The Leader scores 1 point for each correct guesser. If nobody is correct the Leader loses 1 point, and if every guesser is correct the Leader gains 1 extra point.</p>"
            + "<p>That is why the Leader aims for the middle. A clue that is too obscure scores nothing and a clue that is too obvious hands points to everyone.</p>"
            + "<p>Reveal needs every slider to be set. The Leader may reveal before everyone has locked in, but anyone who has not locked in loses the chance to score that round.</p>"
        }
      },
      {
        id: "rounds",
        label: { zh: "轮换与终局确认", en: "Rotation and confirmation" },
        html: {
          zh: "<p>每轮揭示后会弹出本轮结算，列出目标词(🎯)、每个人的选择、抢答顺位和得分。所有人看完并按下 Next Round 之后，下一轮才会开始，队长换成座位上的下一位。</p>"
            + "<p>每位玩家都当过一次队长之后进入终局结算。Final scores 会列出每个人当队长和猜词分别拿了多少分，以及每一轮的明细。</p>"
            + "<p>所有人都按下 Confirm final scores 之后，整局才算结束，这时 Play Again 才可以重新开局。</p>",
          en: "<p>After each reveal a round result appears with the target word(🎯), what everyone picked, their place in the queue and their points. The next round only starts once every player has read it and pressed Next Round, and the Leader role passes to the next seat.</p>"
            + "<p>Once every player has been Leader the game moves to the final review. Final scores shows how much each player earned as Leader and by guessing, plus a round-by-round breakdown.</p>"
            + "<p>The game is only over when everyone has pressed Confirm final scores, which unlocks Play Again.</p>"
        }
      },
      {
        id: "icons",
        label: { zh: "图标对照", en: "Icons" },
        html: {
          zh: "<p>界面里的图标含义如下。目标词(🎯) 标在队长看到的目标词上，揭示后对所有人显示。队长(👑) 标在本轮设置线索的玩家旁边。</p>"
            + "<p>已锁定(🔒) 和 #序号 表示你已经提交猜测以及你的抢答顺位。猜中(✅) 和猜错(❌) 只在揭示后的结算里出现。机器人(🤖) 表示由电脑控制的玩家。</p>",
          en: "<p>These are the icons on the board. Target word(🎯) marks the word the Leader is steering everyone toward, and it becomes public after the reveal. Leader(👑) marks the player setting the clues this round.</p>"
            + "<p>Locked in(🔒) with a #number shows that you have committed a guess and your place in the queue. Correct(✅) and wrong(❌) appear only in the results after the reveal. Bot(🤖) marks a computer-controlled player.</p>"
        }
      }
    ]
  };

  const MISMATCH_EXPLAIN = {
    status: {
      zh: "顶部状态条，显示当前轮次、本轮队长(👑)和游戏阶段。",
      en: "The status strip showing the current round, this round's Leader(👑) and the phase of the game."
    },
    round: {
      zh: "当前是第几轮，以及整局一共有几轮。每位玩家当过一次队长后游戏结束。",
      en: "Which round is being played and how many rounds the game has. The game ends once every player has been Leader once."
    },
    leader: {
      zh: "本轮队长(👑)，由他设置全部线索滑块，并且不参与猜测。",
      en: "This round's Leader(👑), who sets every clue slider and never guesses."
    },
    phase: {
      zh: "当前阶段。Setting clues 表示队长还在设滑块，Guessing open 表示可以锁定猜测，Round results 表示等待全员确认进入下一轮，Final scores 表示等待全员确认终局得分。",
      en: "The current phase. Setting clues means the Leader is still working through the sliders, Guessing open means guesses can be locked, Round results waits for everyone before the next round, and Final scores waits for everyone to confirm the final breakdown."
    },
    prompt: {
      zh: "这一行用一句话告诉你现在该做什么。",
      en: "One line telling you what you can do right now."
    },
    clue_count: {
      zh: "已经设置好的线索滑块数量。",
      en: "How many clue sliders have been set so far."
    },
    sliders: {
      zh: "线索区。队长在这里按顺序设置滑块，猜词者在这里读线索。",
      en: "The clue area. The Leader sets the sliders here in order and the guessers read them."
    },
    slider_row: {
      zh: "一条线索滑块。两端各有一个属性词，中间的滑块位置表示目标词(🎯)更偏向哪一侧。",
      en: "One clue slider. Each end carries an attribute word and the slider position shows which side the target word(🎯) leans toward."
    },
    slider_attrs: {
      zh: "这条滑块两端的属性词。左边是红色一端，右边是蓝色一端，队长要让两端共同指向目标词(🎯)。",
      en: "The attribute words at the two ends of this slider. The left end is red and the right end is blue, and the Leader makes both ends point at the target word(🎯)."
    },
    slider_value: {
      zh: "这条滑块当前的数值，范围是 0 到 10。? 表示队长还没有设置它。",
      en: "The current value of this slider, from 0 to 10. A ? means the Leader has not set it yet."
    },
    slider_input: {
      zh: "拖动这条滑块选择 0 到 10 的数值。0 贴近左边的属性词，10 贴近右边的属性词。",
      en: "Drag this slider to pick a value from 0 to 10, where 0 hugs the left attribute word and 10 hugs the right one."
    },
    slider_set: {
      zh: "提交这条滑块的数值。提交后不能修改，下一条滑块才会解锁。",
      en: "Submit this slider's value. It cannot be changed afterwards, and the next slider unlocks once you do."
    },
    guess_count: {
      zh: "已经锁定猜测的人数，以及本轮一共有几位猜词者。",
      en: "How many guessers have locked in and how many guessers there are this round."
    },
    word: {
      zh: "任务卡上的一个词。五个词里只有一个是本轮的目标词(🎯)，你要判断线索指向哪一个。",
      en: "One word on the task card. Only one of the five is this round's target word(🎯), and your job is judging which one the clues point at."
    },
    word_target: {
      zh: "这是本轮的目标词(🎯)。队长从一开始就看得到，Reveal 之后才对所有人公开。",
      en: "This is the round's target word(🎯). The Leader sees it from the start and it becomes public to everyone after Reveal."
    },
    word_locked: {
      zh: "你把这个词锁定为猜测。旁边的 #序号 是你的抢答顺位，锁定后不能更改。",
      en: "You locked this word as your guess. The #number beside it is your place in the guessing queue, and it cannot be changed."
    },
    word_result: {
      zh: "揭示之后的词条。下面的小标记列出谁选了这个词、他们的抢答顺位，以及是否猜中。",
      en: "A word after the reveal. The small marks underneath list who picked it, their place in the queue and whether they were right."
    },
    word_lock: {
      zh: "把猜测锁定在这个词上。每人每轮只能锁定一次，越早锁定猜中得分越高。",
      en: "Lock your guess onto this word. Everyone locks only once per round, and an earlier correct lock is worth more points."
    },
    reveal: {
      zh: "公布目标词(🎯)并结算本轮。全部滑块设置完成后才可用，队长不必等所有人锁定。",
      en: "Reveal the target word(🎯) and score the round. It is available once every slider is set, and the Leader does not have to wait for everyone to lock in."
    },
    review_results: {
      zh: "重新打开本轮结算或终局得分的面板。",
      en: "Reopen the round result or final scores panel."
    },
    next_round: {
      zh: "确认看过本轮结算。所有玩家都确认之后才会开始下一轮，队长换成下一位。",
      en: "Confirm that you have seen the round result. The next round starts only after every player confirms, and the Leader role passes on."
    },
    confirm_end: {
      zh: "确认终局得分。所有玩家都确认之后整局才算结束，Play Again 才会解锁。",
      en: "Confirm the final scores. The game is only over once every player confirms, which unlocks Play Again."
    },
    play_again: {
      zh: "用同一批玩家重新开一局。",
      en: "Start a fresh game with the same players."
    },
    confirm_status: {
      zh: "谁已经确认、谁还在看结算。全员确认后游戏才会继续。",
      en: "Who has confirmed and who is still reading the results. The game continues only after everyone confirms."
    },
    result_target: {
      zh: "本轮的目标词(🎯)和设置线索的队长。",
      en: "This round's target word(🎯) and the Leader who set the clues."
    },
    result_leader_points: {
      zh: "队长本轮的得分变化。每有一人猜中得 1 分，无人猜中扣 1 分，全员猜中再加 1 分。",
      en: "How the Leader scored this round. One point per correct guesser, minus one if nobody was right, plus one extra if everybody was right."
    },
    result_guess: {
      zh: "一位猜词者的选择、抢答顺位、结果和得分。和你自己相关的那一行会加亮。",
      en: "One guesser's pick, place in the queue, result and points. The row that belongs to you is highlighted."
    },
    final_winner: {
      zh: "总分最高的玩家，同分时并列显示。",
      en: "The player or players with the highest total score."
    },
    final_table: {
      zh: "终局得分表。Leader 一列是当队长时的得分，Guesses 一列是猜词得分，两列相加等于总分。",
      en: "The final score table. The Leader column is what each player scored while leading, the Guesses column is what they scored by guessing, and the two add up to the total."
    },
    final_rounds: {
      zh: "每一轮的明细，包括当轮队长、目标词(🎯)、队长得分和每个人的猜词结果。",
      en: "The round-by-round breakdown with each round's Leader, target word(🎯), Leader score and every guess."
    },
    players: {
      zh: "所有玩家的总分和当前状态。",
      en: "Every player's total score and current state."
    },
    player: {
      zh: "一位玩家。彩色形状标记加全名用来区分玩家，右侧是总分和状态图标。",
      en: "One player. The coloured shape plus full name identifies the player, and the right side shows the total score and state icon."
    }
  };

  // --- state ---------------------------------------------------------------

  const byId = (id) => document.getElementById(id);
  const asElement = (target) => (target && typeof target.closest === "function" ? target : null);

  let view = null;
  let roomId = null;
  let selectedWord = null;
  let sliderDrafts = {};
  let busy = false;
  let busyTimer = null;
  let dialogKey = null;
  let dismissedKey = null;
  let dialogEl = null;
  let tipTimer = null;
  let pressStart = null;
  let pressMoved = false;
  let helpWidget = null;
  let explainWidget = null;
  let hintWidget = null;

  const playerById = (id) => (view && Array.isArray(view.players) ? view.players.find((p) => p.player_id === id) : null) || null;
  const nameOf = (id) => (playerById(id) || {}).name || "Unknown";
  const isMe = (id) => !!view && id === view.you;
  const canAct = (kind) => !!view && Array.isArray(view.legal_actions) && view.legal_actions.includes(kind);
  const legal = (kind) => !busy && canAct(kind);
  const isLeader = () => !!view && view.leader_id === view.you;
  const inResults = () => !!view && RESULT_PHASES.includes(view.phase);
  const isFinal = () => !!view && (view.phase === "final_review" || view.phase === "game_over");
  const guessers = () => (view && Array.isArray(view.players) ? view.players.filter((p) => p.player_id !== view.leader_id) : []);
  const signed = (value) => (value >= 0 ? "+" + value : String(value));

  function identity(player) {
    const seat = player && Number.isInteger(player.seat) ? player.seat : 0;
    return { color: ID_COLORS[seat % ID_COLORS.length], shape: ID_SHAPES[seat % ID_SHAPES.length] };
  }

  function idMarkHTML(player) {
    const mark = identity(player);
    return '<span class="mismatch-id" style="color:' + mark.color + '" aria-hidden="true">' + mark.shape + "</span>";
  }

  function send(action) {
    if (typeof roomSessionReady !== "undefined" && !roomSessionReady) return;
    if (typeof sendAction !== "function") return;
    busy = true;
    sendAction(action);
    window.clearTimeout(busyTimer);
    busyTimer = window.setTimeout(() => {
      busy = false;
      renderAll();
    }, 2500);
    renderAll();
  }

  // --- status strip, prompt, counters -------------------------------------

  function phaseLabel() {
    switch (view.phase) {
      case "leader_set":
        return "Setting clues";
      case "guessing":
        return view.active_slider_index < (view.sliders || []).length ? "Guessing open · clues in progress" : "Guessing open";
      case "reveal":
        return "Round results";
      case "final_review":
        return "Final scores";
      case "game_over":
        return "Game over";
      default:
        return "-";
    }
  }

  function renderStatus() {
    const players = Array.isArray(view.players) ? view.players : [];
    const total = view.total_rounds || players.length;
    const roundEl = byId("mismatchRound");
    if (roundEl) roundEl.textContent = "Round " + (view.round ?? "-") + "/" + total;
    const leaderEl = byId("mismatchLeader");
    if (leaderEl) {
      const leader = playerById(view.leader_id);
      leaderEl.innerHTML = leader
        ? '<span aria-hidden="true" ' + TIP_ATTR + '="Leader this round">👑</span>' + idMarkHTML(leader) + "<span>" + esc(leader.name) + "</span>"
        : "Leader: -";
    }
    const phaseEl = byId("mismatchPhase");
    if (phaseEl) phaseEl.textContent = phaseLabel();
  }

  function promptText() {
    const players = Array.isArray(view.players) ? view.players : [];
    const ready = Array.isArray(view.ready) ? view.ready.length : 0;
    const total = players.length;
    if (!playerById(view.you)) return "Spectating.";
    if (view.phase === "game_over") return "Final scores confirmed. Press Play Again for a new game.";
    if (view.phase === "final_review") {
      return canAct("confirm_end")
        ? "Check the final breakdown, then press Confirm final scores."
        : "You confirmed the final scores. Waiting for everyone (" + ready + "/" + total + ").";
    }
    if (view.phase === "reveal") {
      return canAct("next_round")
        ? "Check the round result, then press Next Round."
        : "You confirmed this round. Waiting for everyone (" + ready + "/" + total + ").";
    }
    if (isLeader()) {
      if (canAct("set_slider")) {
        return "Your clue " + (view.active_slider_index + 1) + " of " + (view.sliders || []).length + ": drag the slider, then press Set.";
      }
      if (canAct("reveal")) return "All clues are set. Press Reveal when you are ready.";
      return "Waiting for the table.";
    }
    if (canAct("submit_guess")) return "Read the clues, pick a word, then Lock in.";
    if (view.your_guess) {
      const order = Number.isInteger(view.your_guess.order) ? " #" + view.your_guess.order : "";
      return "Locked in" + order + ". Waiting for the reveal.";
    }
    return "Waiting for the first clue from " + nameOf(view.leader_id) + ".";
  }

  function renderPrompt() {
    const promptEl = byId("mismatchPrompt");
    if (promptEl) promptEl.textContent = promptText();
  }

  function renderCounts() {
    const sliders = Array.isArray(view.sliders) ? view.sliders : [];
    const setCount = sliders.filter((slider) => Number.isInteger(slider.value)).length;
    const clueEl = byId("mismatchClueCount");
    if (clueEl) clueEl.textContent = setCount + "/" + sliders.length + " set";
    const list = guessers();
    const locked = list.filter((player) => player.guessed).length;
    const guessEl = byId("mismatchGuessCount");
    if (guessEl) guessEl.textContent = locked + "/" + list.length + " locked";
  }

  // --- clue sliders --------------------------------------------------------

  function renderSliders() {
    const host = byId("mismatchSliders");
    if (!host) return;
    host.replaceChildren();
    const sliders = Array.isArray(view.sliders) ? view.sliders : [];
    sliders.forEach((slider, index) => {
      const hasValue = Number.isInteger(slider.value);
      const active = isLeader() && canAct("set_slider") && index === view.active_slider_index && !hasValue;
      const row = document.createElement("div");
      row.className = "mismatch-slider-row " + (active ? "is-active" : hasValue ? "is-set" : "is-pending");
      row.setAttribute(EXPLAIN_ATTR, "slider_row");

      const top = document.createElement("div");
      top.className = "mismatch-slider-top";
      const left = document.createElement("span");
      left.className = "mismatch-attr is-left";
      left.setAttribute(EXPLAIN_ATTR, "slider_attrs");
      left.textContent = slider.left_attr || "-";
      const valueEl = document.createElement("span");
      valueEl.className = "mismatch-slider-value";
      valueEl.setAttribute(EXPLAIN_ATTR, "slider_value");
      valueEl.setAttribute(TIP_ATTR, hasValue ? "Value " + slider.value + " of 10" : active ? "Drag the slider, then press Set" : "Not set yet");
      const right = document.createElement("span");
      right.className = "mismatch-attr is-right";
      right.setAttribute(EXPLAIN_ATTR, "slider_attrs");
      right.textContent = slider.right_attr || "-";
      top.append(left, valueEl, right);

      const input = document.createElement("input");
      input.type = "range";
      input.className = "mismatch-range";
      input.min = "0";
      input.max = "10";
      input.step = "1";
      input.disabled = !active;
      input.setAttribute(EXPLAIN_ATTR, active ? "slider_input" : "slider_value");
      input.setAttribute("aria-label", (slider.left_attr || "") + " ↔ " + (slider.right_attr || ""));
      const shown = hasValue ? slider.value : active && Number.isInteger(sliderDrafts[index]) ? sliderDrafts[index] : 5;
      input.value = String(shown);

      const paint = () => {
        const current = Number.parseInt(input.value, 10);
        const known = hasValue || active;
        valueEl.textContent = known ? String(current) : "?";
        valueEl.classList.toggle("is-left", known && current <= 3);
        valueEl.classList.toggle("is-right", known && current >= 7);
      };
      input.addEventListener("input", () => {
        if (active) sliderDrafts[index] = Number.parseInt(input.value, 10);
        paint();
      });
      paint();
      row.append(top, input);

      if (active) {
        const foot = document.createElement("div");
        foot.className = "mismatch-slider-foot";
        const setBtn = document.createElement("button");
        setBtn.type = "button";
        setBtn.className = "mismatch-btn is-primary";
        setBtn.textContent = "Set";
        setBtn.setAttribute(EXPLAIN_ATTR, "slider_set");
        setBtn.disabled = !legal("set_slider");
        setBtn.addEventListener("click", () => {
          if (!legal("set_slider")) return;
          const sliderValue = Number.parseInt(input.value, 10);
          delete sliderDrafts[index];
          send({ type: "set_slider", slider_index: index, value: Number.isInteger(sliderValue) ? sliderValue : 5 });
        });
        foot.appendChild(setBtn);
        row.appendChild(foot);
      }
      host.appendChild(row);
    });
  }

  // --- word cards ----------------------------------------------------------

  function picksByWord() {
    const map = new Map();
    const summary = view.last_round_summary;
    if (!inResults() || !summary || !Array.isArray(summary.guesses)) return map;
    summary.guesses.forEach((entry) => {
      if (!Number.isInteger(entry.choice_index)) return;
      if (!map.has(entry.choice_index)) map.set(entry.choice_index, []);
      map.get(entry.choice_index).push(entry);
    });
    return map;
  }

  function tagEl(kind, text, tip) {
    const tag = document.createElement("span");
    tag.className = "mismatch-tag " + kind;
    tag.textContent = text;
    tag.setAttribute(TIP_ATTR, tip);
    return tag;
  }

  function pickEl(entry) {
    const chip = document.createElement("span");
    chip.className = "mismatch-pick " + (entry.correct ? "is-correct" : "is-wrong");
    const tip = entry.name + " · locked #" + (entry.order ?? "-") + " · " + (entry.correct ? "correct" : "wrong")
      + " · " + (entry.points ? "+" + entry.points : "0");
    chip.setAttribute(TIP_ATTR, tip);
    chip.title = tip;
    chip.innerHTML = idMarkHTML(playerById(entry.player_id))
      + '<span class="mismatch-pick-name">' + esc(entry.name) + "</span>"
      + "<span>" + (entry.correct ? "✅" : "❌") + "</span>";
    return chip;
  }

  function confirmOverlay(index) {
    const overlay = document.createElement("div");
    overlay.className = "mismatch-word-confirm";
    overlay.setAttribute("data-mismatch-confirm", "");
    const lock = document.createElement("button");
    lock.type = "button";
    lock.className = "mismatch-btn is-primary";
    lock.textContent = "🔒 Lock in";
    lock.setAttribute("data-mismatch-lock", String(index));
    lock.setAttribute(EXPLAIN_ATTR, "word_lock");
    lock.disabled = !legal("submit_guess");
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "mismatch-btn";
    cancel.textContent = "Cancel";
    cancel.setAttribute("data-mismatch-cancel", "");
    overlay.append(lock, cancel);
    return overlay;
  }

  function renderWords() {
    const host = byId("mismatchWords");
    if (!host || !view) return;
    host.replaceChildren();
    const words = Array.isArray(view.words) ? view.words : [];
    const yourGuess = view.your_guess || null;
    const canGuess = canAct("submit_guess") && !yourGuess;
    const picks = picksByWord();
    words.forEach((word, index) => {
      const isTarget = Number.isInteger(view.target_index) && view.target_index === index;
      const isMine = !!yourGuess && yourGuess.choice === index;
      const selected = selectedWord === index;
      const picked = picks.get(index) || [];
      const card = document.createElement("div");
      card.className = "mismatch-word";
      card.setAttribute("data-mismatch-word", String(index));
      card.setAttribute(EXPLAIN_ATTR, isTarget ? "word_target" : isMine ? "word_locked" : picked.length ? "word_result" : "word");
      if (isTarget) card.classList.add("is-target");
      if (isMine) card.classList.add("is-mine");
      if (selected) card.classList.add("is-selected");
      if (canGuess) {
        card.setAttribute("role", "button");
        card.setAttribute("aria-pressed", String(selected));
        card.tabIndex = 0;
      }

      const num = document.createElement("span");
      num.className = "mismatch-word-num";
      num.textContent = String(index + 1);
      const text = document.createElement("span");
      text.className = "mismatch-word-text";
      text.textContent = word;
      const tags = document.createElement("span");
      tags.className = "mismatch-word-tags";
      if (isTarget) tags.appendChild(tagEl("is-target", "🎯", "Target word"));
      if (isMine) tags.appendChild(tagEl("is-lock", "🔒 #" + (yourGuess.order ?? "-"), "Your locked guess"));
      picked.forEach((entry) => tags.appendChild(pickEl(entry)));
      card.append(num, text, tags);
      if (selected) card.appendChild(confirmOverlay(index));
      host.appendChild(card);
    });
  }

  function focusWordCard(index) {
    const card = byId("mismatchWords")?.querySelector(".mismatch-word[role='button'][data-mismatch-word='" + index + "']");
    if (card) card.focus({ preventScroll: true });
  }

  function clearSelection() {
    if (selectedWord === null) return;
    const previous = selectedWord;
    selectedWord = null;
    renderWords();
    focusWordCard(previous);
  }

  function trackPress(event) {
    pressStart = { x: event.clientX, y: event.clientY };
    pressMoved = false;
  }

  function endPress(event) {
    if (!pressStart) return;
    pressMoved = Math.hypot(event.clientX - pressStart.x, event.clientY - pressStart.y) > 10;
  }

  function resetPress() {
    pressStart = null;
    pressMoved = false;
  }

  function onWordsClick(event) {
    const target = asElement(event.target);
    if (!target) return;
    const lock = target.closest("[data-mismatch-lock]");
    if (lock) {
      const index = Number.parseInt(lock.getAttribute("data-mismatch-lock"), 10);
      if (!legal("submit_guess") || !Number.isInteger(index)) return;
      selectedWord = null;
      send({ type: "submit_guess", choice_index: index });
      return;
    }
    if (target.closest("[data-mismatch-cancel]")) {
      clearSelection();
      return;
    }
    const card = target.closest(".mismatch-word[role='button']");
    if (!card) return;
    if (pressMoved) {
      pressMoved = false;
      return;
    }
    const index = Number.parseInt(card.getAttribute("data-mismatch-word"), 10);
    if (!Number.isInteger(index)) return;
    selectedWord = selectedWord === index ? null : index;
    renderWords();
    if (selectedWord !== null) {
      const lockBtn = byId("mismatchWords")?.querySelector("[data-mismatch-lock='" + index + "']");
      if (lockBtn) lockBtn.focus({ preventScroll: true });
    }
  }

  function onWordsKeydown(event) {
    if (event.key !== "Enter" && event.key !== " ") return;
    const target = asElement(event.target);
    const card = target && target.closest(".mismatch-word[role='button']");
    if (!card || target.closest("button")) return;
    event.preventDefault();
    card.click();
  }

  function onPanelClick(event) {
    const target = asElement(event.target);
    if (!target || selectedWord === null) return;
    if (target.closest(".mismatch-word") || target.closest("button, input, a, summary, details")) return;
    clearSelection();
  }

  // --- contextual actions --------------------------------------------------

  function actionButton(label, kind, options) {
    const opts = options || {};
    const button = document.createElement("button");
    button.type = "button";
    button.className = "mismatch-btn" + (opts.primary ? " is-primary" : "");
    button.textContent = label;
    button.setAttribute("data-mismatch-action", kind);
    button.setAttribute(EXPLAIN_ATTR, opts.explain || kind);
    if (opts.disabled) button.disabled = true;
    return button;
  }

  function renderActions() {
    const host = byId("mismatchActions");
    if (!host) return;
    host.replaceChildren();
    if (canAct("reveal")) {
      host.appendChild(actionButton("Reveal", "reveal", { primary: true, disabled: !legal("reveal") }));
    }
    if (inResults()) {
      host.appendChild(actionButton(isFinal() ? "View final scores" : "Review results", "review_results", { explain: "review_results" }));
      if (canAct("next_round")) {
        host.appendChild(actionButton("Next Round", "next_round", { primary: true, disabled: !legal("next_round") }));
      } else if (canAct("confirm_end")) {
        host.appendChild(actionButton("Confirm final scores", "confirm_end", { primary: true, disabled: !legal("confirm_end") }));
      } else if (canAct("play_again")) {
        host.appendChild(actionButton("Play Again", "play_again", { primary: true, disabled: !legal("play_again") }));
      } else if (playerById(view.you)) {
        const waiting = document.createElement("span");
        waiting.className = "mismatch-waiting";
        waiting.setAttribute(EXPLAIN_ATTR, "confirm_status");
        waiting.textContent = "Waiting for others… (" + (view.ready || []).length + "/" + (view.players || []).length + ")";
        host.appendChild(waiting);
      }
    }
    host.classList.toggle("hidden", host.childElementCount === 0);
  }

  function onActionsClick(event) {
    const target = asElement(event.target);
    const button = target && target.closest("button[data-mismatch-action]");
    if (!button || button.disabled) return;
    const kind = button.getAttribute("data-mismatch-action");
    if (kind === "review_results") {
      dismissedKey = null;
      openDialog();
      return;
    }
    if (kind === "reveal" && legal("reveal")) send({ type: "reveal" });
    else if (kind === "next_round" && legal("next_round")) send({ type: "next_round" });
    else if (kind === "confirm_end" && legal("confirm_end")) send({ type: "confirm_end" });
    else if (kind === "play_again" && legal("play_again")) send({ type: "play_again" });
  }

  // --- players -------------------------------------------------------------

  function playerStateText(player) {
    if (inResults()) return player.ready ? "✓" : "…";
    if (player.player_id === view.leader_id) return "👑";
    if (player.guessed) return Number.isInteger(player.guess_order) ? "🔒 #" + player.guess_order : "🔒";
    return "…";
  }

  function playerTip(player) {
    const bits = [player.name, player.score + " pts"];
    if (player.is_bot) bits.push("Bot");
    if (player.player_id === view.leader_id) bits.push("Leader this round");
    if (inResults()) bits.push(player.ready ? "Confirmed" : "Reviewing");
    else if (player.player_id !== view.leader_id) bits.push(player.guessed ? "Locked in #" + (player.guess_order ?? "-") : "Still guessing");
    return bits.join(" · ");
  }

  function renderPlayers() {
    const host = byId("mismatchPlayers");
    if (!host) return;
    host.replaceChildren();
    (Array.isArray(view.players) ? view.players : []).forEach((player) => {
      const chip = document.createElement("div");
      chip.className = "mismatch-player";
      if (player.player_id === view.leader_id) chip.classList.add("is-leader");
      if (isMe(player.player_id)) chip.classList.add("is-you");
      chip.setAttribute(EXPLAIN_ATTR, "player");
      chip.setAttribute(TIP_ATTR, playerTip(player));
      chip.title = playerTip(player);
      chip.tabIndex = 0;
      chip.innerHTML = idMarkHTML(player)
        + '<span class="mismatch-player-name">' + esc(player.name) + "</span>"
        + (isMe(player.player_id) ? '<span class="mismatch-you-tag">You</span>' : "")
        + '<span class="mismatch-player-state">' + playerStateText(player) + "</span>"
        + '<span class="mismatch-player-score">' + player.score + " pts</span>";
      host.appendChild(chip);
    });
  }

  // --- round result and final score dialog --------------------------------

  function currentKey() {
    return (roomId || "") + ":" + (view ? view.round : "") + ":" + (view ? view.phase : "");
  }

  function ensureDialog() {
    if (dialogEl && dialogEl.isConnected) return dialogEl;
    const dialog = document.createElement("dialog");
    dialog.className = "mismatch-dialog";
    dialog.setAttribute("aria-labelledby", "mismatchDialogTitle");
    dialog.innerHTML =
      '<div class="mismatch-dialog-head">'
      + '<h3 id="mismatchDialogTitle"></h3>'
      + '<button type="button" class="mismatch-btn" data-mismatch-dialog="close">Close</button>'
      + "</div>"
      + '<div class="mismatch-dialog-body"></div>'
      + '<div class="mismatch-dialog-foot"></div>';
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) {
        const box = dialog.getBoundingClientRect();
        if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dismissDialog();
        return;
      }
      const target = asElement(event.target);
      const button = target && target.closest("[data-mismatch-dialog]");
      if (button) handleDialogAction(button.getAttribute("data-mismatch-dialog"));
    });
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      dismissDialog();
    });
    document.body.appendChild(dialog);
    dialogEl = dialog;
    return dialog;
  }

  function roundBodyHTML(summary) {
    if (!summary) return "<p>No round result yet.</p>";
    const leader = playerById(summary.leader_id);
    const words = Array.isArray(summary.words) ? summary.words : [];
    const rows = (Array.isArray(summary.guesses) ? summary.guesses : []).map((entry) => {
      const word = Number.isInteger(entry.choice_index) ? words[entry.choice_index] : null;
      const pick = word ? entry.choice_index + 1 + ". " + esc(word) : "No guess";
      const order = Number.isInteger(entry.order) ? "#" + entry.order : "-";
      const mark = entry.correct ? "✅" : word ? "❌" : "—";
      const points = entry.points ? "+" + entry.points : "0";
      return '<li class="mismatch-result-row' + (isMe(entry.player_id) ? " is-you" : "") + (entry.correct ? " is-correct" : "") + '" ' + EXPLAIN_ATTR + '="result_guess">'
        + idMarkHTML(playerById(entry.player_id))
        + '<span class="mismatch-result-name">' + esc(entry.name) + "</span>"
        + '<span class="mismatch-result-pick">' + pick + "</span>"
        + '<span class="mismatch-result-meta">' + order + " " + mark + " " + points + "</span>"
        + "</li>";
    }).join("");
    return (
      '<div class="mismatch-result-hero" ' + EXPLAIN_ATTR + '="result_target">'
      + '<span class="mismatch-result-target">🎯 <strong>' + esc(summary.target_word) + "</strong></span>"
      + '<span class="mismatch-result-leader">set by ' + (leader ? idMarkHTML(leader) : "") + esc(leader ? leader.name : "Unknown") + "</span>"
      + "</div>"
      + '<p class="mismatch-result-delta" ' + EXPLAIN_ATTR + '="result_leader_points">Leader scored <strong>'
      + signed(summary.leader_delta) + "</strong> · " + summary.correct_count + "/" + summary.guess_count + " correct</p>"
      + '<ul class="mismatch-result-list">' + rows + "</ul>"
    );
  }

  function finalBodyHTML() {
    const history = Array.isArray(view.score_history) ? view.score_history : [];
    const players = Array.isArray(view.players) ? view.players : [];
    const winners = Array.isArray(view.winner) ? view.winner : [];
    const leaderPts = new Map();
    const guessPts = new Map();
    history.forEach((round) => {
      leaderPts.set(round.leader_id, (leaderPts.get(round.leader_id) || 0) + round.leader_delta);
      (Array.isArray(round.guesses) ? round.guesses : []).forEach((entry) => {
        guessPts.set(entry.player_id, (guessPts.get(entry.player_id) || 0) + entry.points);
      });
    });
    const hasHistory = history.length > 0;
    const winnerLine = winners.length
      ? winners.map((id) => idMarkHTML(playerById(id)) + esc(nameOf(id))).join(", ")
      : "No winner";
    const rows = players.map((player) => {
      const lead = hasHistory ? leaderPts.get(player.player_id) || 0 : "-";
      const guess = hasHistory ? guessPts.get(player.player_id) || 0 : "-";
      return '<tr class="' + (winners.includes(player.player_id) ? "is-winner" : "") + (isMe(player.player_id) ? " is-you" : "") + '">'
        + '<th scope="row">' + idMarkHTML(player) + " " + esc(player.name) + "</th>"
        + "<td>" + lead + "</td><td>" + guess + '</td><td class="is-total">' + player.score + "</td></tr>";
    }).join("");
    const rounds = history.map((round) => {
      const leader = playerById(round.leader_id);
      const words = Array.isArray(round.words) ? round.words : [];
      const guesses = (Array.isArray(round.guesses) ? round.guesses : []).map((entry) => {
        const word = Number.isInteger(entry.choice_index) ? words[entry.choice_index] : null;
        return "<li>" + idMarkHTML(playerById(entry.player_id)) + esc(entry.name) + " → " + (word ? esc(word) : "No guess")
          + " " + (entry.correct ? "✅" : "❌") + " " + (entry.points ? "+" + entry.points : "0") + "</li>";
      }).join("");
      return "<li>"
        + '<div class="mismatch-final-round-head"><strong>Round ' + round.round + "</strong>"
        + "<span>Leader " + (leader ? idMarkHTML(leader) + esc(leader.name) : "Unknown") + " · 🎯 " + esc(round.target_word)
        + " · " + signed(round.leader_delta) + "</span></div>"
        + '<ul class="mismatch-final-guesses">' + guesses + "</ul>"
        + "</li>";
    }).join("");
    return (
      '<p class="mismatch-final-winner" ' + EXPLAIN_ATTR + '="final_winner">🏆 Winner: ' + winnerLine + "</p>"
      + '<table class="mismatch-final-table" ' + EXPLAIN_ATTR + '="final_table">'
      + '<thead><tr><th scope="col">Player</th><th scope="col">Leader</th><th scope="col">Guesses</th><th scope="col">Total</th></tr></thead>'
      + "<tbody>" + rows + "</tbody></table>"
      + (hasHistory
        ? '<ol class="mismatch-final-rounds" ' + EXPLAIN_ATTR + '="final_rounds">' + rounds + "</ol>"
        : "")
    );
  }

  function dialogFootHTML() {
    const players = Array.isArray(view.players) ? view.players : [];
    const status = players.map((player) => player.name + ": " + (player.ready ? "✓ confirmed" : "reviewing")).join(" · ");
    let primary = "";
    const primaryButton = (label, kind) =>
      '<button type="button" class="mismatch-btn is-primary" data-mismatch-dialog="' + kind + '" ' + EXPLAIN_ATTR + '="' + kind + '"'
      + (legal(kind) ? "" : " disabled") + ">" + label + "</button>";
    if (canAct("next_round")) primary = primaryButton("Next Round", "next_round");
    else if (canAct("confirm_end")) primary = primaryButton("Confirm final scores", "confirm_end");
    else if (canAct("play_again")) primary = primaryButton("Play Again", "play_again");
    else if (playerById(view.you)) primary = '<span class="mismatch-waiting">Waiting for others…</span>';
    return '<p class="mismatch-confirm-status" ' + EXPLAIN_ATTR + '="confirm_status">' + esc(status) + "</p>"
      + '<div class="mismatch-dialog-buttons">'
      + '<button type="button" class="mismatch-btn" data-mismatch-dialog="close">View board</button>'
      + primary
      + "</div>";
  }

  function renderDialog() {
    if (!dialogEl || !view) return;
    const title = dialogEl.querySelector("#mismatchDialogTitle");
    const body = dialogEl.querySelector(".mismatch-dialog-body");
    const foot = dialogEl.querySelector(".mismatch-dialog-foot");
    if (title) title.textContent = isFinal() ? "Final scores" : "Round " + view.round + " results";
    if (body) body.innerHTML = isFinal() ? finalBodyHTML() : roundBodyHTML(view.last_round_summary);
    if (foot) foot.innerHTML = dialogFootHTML();
  }

  function openDialog() {
    if (!view || !inResults()) return;
    const dialog = ensureDialog();
    renderDialog();
    if (!dialog.open) dialog.showModal();
  }

  function dismissDialog() {
    if (!dialogEl || !dialogEl.open) return;
    dismissedKey = currentKey();
    dialogEl.close();
  }

  function handleDialogAction(kind) {
    if (kind === "close") {
      dismissDialog();
      return;
    }
    if (kind === "next_round" && legal("next_round")) send({ type: "next_round" });
    else if (kind === "confirm_end" && legal("confirm_end")) send({ type: "confirm_end" });
    else if (kind === "play_again" && legal("play_again")) send({ type: "play_again" });
  }

  function syncDialog() {
    if (!view) return;
    if (!inResults()) {
      if (dialogEl && dialogEl.open) dialogEl.close();
      dialogKey = null;
      dismissedKey = null;
      return;
    }
    const key = currentKey();
    const fresh = key !== dialogKey;
    dialogKey = key;
    if (fresh && dismissedKey !== key) openDialog();
    else if (dialogEl && dialogEl.open) renderDialog();
  }

  // --- tooltips for non-interactive markers --------------------------------

  function showTip(node) {
    const tip = byId("mismatchTip");
    const text = node && node.getAttribute ? node.getAttribute(TIP_ATTR) : "";
    if (!tip || !text) return;
    tip.textContent = text;
    tip.classList.remove("hidden");
    const box = node.getBoundingClientRect();
    const tipBox = tip.getBoundingClientRect();
    let left = box.left + box.width / 2 - tipBox.width / 2;
    left = Math.max(8, Math.min(left, window.innerWidth - tipBox.width - 8));
    let top = box.top - tipBox.height - 8;
    if (top < 8) top = box.bottom + 8;
    tip.style.left = Math.round(left) + "px";
    tip.style.top = Math.round(top) + "px";
    window.clearTimeout(tipTimer);
    tipTimer = window.setTimeout(hideTip, 3000);
  }

  function hideTip() {
    window.clearTimeout(tipTimer);
    const tip = byId("mismatchTip");
    if (tip) tip.classList.add("hidden");
  }

  function bindTips(root) {
    root.addEventListener("pointerover", (event) => {
      if (event.pointerType !== "mouse") return;
      const node = asElement(event.target)?.closest("[" + TIP_ATTR + "]");
      if (node) showTip(node);
    });
    root.addEventListener("pointerout", (event) => {
      if (event.pointerType !== "mouse") return;
      const node = asElement(event.target)?.closest("[" + TIP_ATTR + "]");
      if (node) hideTip();
    });
    root.addEventListener("click", (event) => {
      const target = asElement(event.target);
      const node = target && target.closest("[" + TIP_ATTR + "]");
      // Interactive controls never show a floating tip on click; only the
      // non-interactive markers inside the board do.
      if (node && !target.closest("button, .mismatch-word[role='button'], [role='button']")) showTip(node);
    });
    root.addEventListener("focusin", (event) => {
      const node = asElement(event.target)?.closest("[" + TIP_ATTR + "]");
      if (node) showTip(node);
    });
  }

  // --- Hint ----------------------------------------------------------------

  function hintHTML(lang) {
    const zh = lang !== "en";
    const t = (zhText, enText) => (zh ? zhText : enText);
    if (!view) return "<p>" + t("还没有对局状态。", "No game state yet.") + "</p>";
    const players = Array.isArray(view.players) ? view.players : [];
    const total = players.length;
    const ready = Array.isArray(view.ready) ? view.ready.length : 0;
    const leaderName = esc(nameOf(view.leader_id));
    const items = [];
    let lead = "";
    if (!playerById(view.you)) {
      lead = t("你在旁观这一局。", "You are spectating this game.");
      items.push({
        title: t("等所有玩家确认。", "Wait for every player to confirm."),
        why: t("每一轮和终局都要全员确认后才会继续。", "Rounds and the final review only move on once everyone has confirmed.")
      });
    } else if (view.phase === "game_over") {
      lead = t("整局已经结束。", "The game is over.");
      items.push({
        title: t("按 Play Again 重新开一局。", "Press Play Again for a new game."),
        why: t("终局得分已经全员确认，新的一局会从零开始。", "Everyone has confirmed the final scores, and a new game starts from zero.")
      });
      items.push({
        title: t("先看 Final scores 的得分来源。", "Read the Final scores breakdown first."),
        why: t("表里分开列出了当队长的得分和猜词的得分。", "The table separates points earned as Leader from points earned by guessing.")
      });
    } else if (view.phase === "final_review") {
      if (canAct("confirm_end")) {
        lead = t("先核对终局得分，再按 Confirm final scores。", "Check the final breakdown, then press Confirm final scores.");
        items.push({
          title: t("确认终局得分。", "Confirm the final scores."),
          why: t("整局要等所有玩家确认后才算结束，Play Again 也会在那时解锁。", "The game only ends when every player has confirmed, which is also what unlocks Play Again.")
        });
        items.push({
          title: t("看自己每一轮的得分。", "Look at your own round-by-round points."),
          why: t("表里分成当队长和猜词两列，能看出总分是从哪里来的。", "The table splits Leader points from guess points so you can see where your total came from.")
        });
      } else {
        lead = t("你已经确认了终局得分。", "You have confirmed the final scores.");
        items.push({
          title: t("等待其他玩家确认。", "Wait for the other players to confirm."),
          why: t("已有 " + ready + "/" + total + " 人确认，全员确认后才能重开一局。", ready + " of " + total + " have confirmed, and a new game only starts after everyone does.")
        });
      }
    } else if (view.phase === "reveal") {
      if (canAct("next_round")) {
        lead = t("先看本轮结算，再按 Next Round。", "Read the round result, then press Next Round.");
        items.push({
          title: t("确认本轮结果。", "Confirm this round's result."),
          why: t("所有玩家都确认之后，下一轮才会开始，队长换成下一位。", "The next round starts only after every player confirms, and the Leader role then passes on.")
        });
        items.push({
          title: t("核对目标词和每个人的选择。", "Check the target word and what everyone picked."),
          why: t("结算里列出了每个人的抢答顺位和得分，和你相关的一行会加亮。", "The result lists everyone's place in the queue and points, and your own row is highlighted.")
        });
      } else {
        lead = t("你已经确认了本轮结果。", "You have confirmed this round.");
        items.push({
          title: t("等待其他玩家确认。", "Wait for the other players to confirm."),
          why: t("已有 " + ready + "/" + total + " 人确认，全员确认后才会开始下一轮。", ready + " of " + total + " have confirmed, and the next round starts once everyone does.")
        });
      }
    } else if (isLeader()) {
      if (canAct("set_slider")) {
        lead = t("轮到你设置第 " + (view.active_slider_index + 1) + " 条线索。", "Set clue " + (view.active_slider_index + 1) + " now.");
        items.push({
          title: t("先问自己目标词更像哪一端。", "Ask which end the target word is closer to."),
          why: t("0 完全贴近左边的属性词，10 完全贴近右边的属性词。", "0 sits fully on the left attribute word and 10 fully on the right one.")
        });
        items.push({
          title: t("不要每条都停在中间。", "Do not park every slider in the middle."),
          why: t("全部停在 5 就没有任何信息，无人猜中时你要扣 1 分。", "Parking everything at 5 gives nothing away, and you lose a point if nobody guesses right.")
        });
        items.push({
          title: t("尽快提交第一条。", "Submit the first clue early."),
          why: t("第一条提交后猜测就开放，其他人越早开始抢答越好。", "Guessing opens as soon as the first slider is set, so an early clue gets everyone moving.")
        });
      } else if (canAct("reveal")) {
        lead = t("全部线索已经设置完毕。", "Every clue is set.");
        items.push({
          title: t("按 Reveal 结算本轮。", "Press Reveal to score the round."),
          why: t("每有一人猜中你就得 1 分，所以可以稍等几秒让还没锁定的人完成猜测。", "You score 1 point per correct guesser, so it can pay to wait a few seconds for anyone who has not locked in yet.")
        });
        items.push({
          title: t("回顾刚才的滑块。", "Review the sliders you set."),
          why: t("看看哪一条线索最含糊，下次当队长时可以调整。", "Note which clue was the vaguest so you can adjust the next time you lead.")
        });
      } else {
        lead = t("等待其他玩家操作。", "Waiting for the table.");
      }
    } else if (canAct("submit_guess")) {
      lead = t("从五个词里挑一个锁定。", "Pick one of the five words and lock it in.");
      items.push({
        title: t("越早锁定越值钱。", "Locking in early is worth more."),
        why: t("第 1 个锁定的人猜中得 3 分，第 2 个得 2 分，之后都得 1 分。", "The first to lock in scores 3 if correct, the second scores 2, and everyone later scores 1.")
      });
      items.push({
        title: t("先排除和线索冲突的词。", "Cross off the words that clash with the clues."),
        why: t("看已经设置的滑块偏向哪一端，把明显不符合的词先划掉。", "Read which end each set slider leans toward and remove the words that clearly do not fit.")
      });
      items.push({
        title: t("不必等全部线索。", "Do not wait for every clue."),
        why: t("第一条线索提交后就可以锁定，等待不会带来额外分数。", "You can lock in after the first clue, and waiting does not earn extra points.")
      });
    } else if (view.your_guess) {
      lead = t("你已经锁定猜测。", "Your guess is locked in.");
      items.push({
        title: t("留意其他人的抢答顺位。", "Watch the other players' places in the queue."),
        why: t("锁定之后不能更改，先看看别人是不是已经抢在你前面。", "A locked guess cannot be changed, so just watch whether others locked in ahead of you.")
      });
      items.push({
        title: t("等队长揭示。", "Wait for the Leader to reveal."),
        why: t("揭示之后才能看到目标词和本轮得分。", "The target word and this round's points only appear after the reveal.")
      });
    } else {
      lead = t("等 " + leaderName + " 设置第一条线索。", "Wait for " + leaderName + " to set the first clue.");
      items.push({
        title: t("先在心里给五个词排序。", "Rank the five words in your head first."),
        why: t("猜测一开放就能立刻锁定，抢到前面的顺位更值钱。", "You can lock in the moment guessing opens, and an early place in the queue is worth more.")
      });
    }

    const readings = (Array.isArray(view.sliders) ? view.sliders : []).map((slider, index) => {
      const pair = esc(slider.left_attr) + " ↔ " + esc(slider.right_attr);
      if (!Number.isInteger(slider.value)) {
        return "<li>" + (index + 1) + ". " + pair + " · " + t("队长还没设置", "not set yet") + "</li>";
      }
      const side = slider.value <= 3 ? esc(slider.left_attr) : slider.value >= 7 ? esc(slider.right_attr) : t("两边之间", "somewhere in between");
      return "<li>" + (index + 1) + ". " + pair + " · <strong>" + slider.value + "/10</strong> → " + side + "</li>";
    }).join("");

    return '<p class="mismatch-hint-lead">' + lead + "</p>"
      + '<ol class="mismatch-hint-list">'
      + items.map((item) => "<li><strong>" + item.title + "</strong> " + item.why + "</li>").join("")
      + "</ol>"
      + "<h4>" + t("现在的线索", "Clues right now") + "</h4>"
      + "<ul>" + readings + "</ul>";
  }

  // --- render entry points -------------------------------------------------

  function pruneTransient() {
    if (selectedWord !== null && (!canAct("submit_guess") || view.your_guess)) selectedWord = null;
    const sliders = Array.isArray(view.sliders) ? view.sliders : [];
    Object.keys(sliderDrafts).forEach((key) => {
      const index = Number(key);
      const slider = sliders[index];
      if (!slider || Number.isInteger(slider.value) || index !== view.active_slider_index) delete sliderDrafts[key];
    });
  }

  function renderAll() {
    if (!view) return;
    renderStatus();
    renderPrompt();
    renderCounts();
    renderSliders();
    renderWords();
    renderActions();
    renderPlayers();
    syncDialog();
    if (explainWidget) explainWidget.refresh();
    if (hintWidget) hintWidget.refresh();
  }

  function renderState(data) {
    if (!data || !data.view) return;
    view = data.view;
    roomId = data.room_id || null;
    busy = false;
    window.clearTimeout(busyTimer);
    if (typeof currentGameType !== "undefined" && currentGameType !== GAME_ID) {
      currentGameType = GAME_ID;
      if (typeof setGamePanelVisibility === "function") setGamePanelVisibility(GAME_ID);
    }
    pruneTransient();
    renderAll();
    if (typeof logGameEvents === "function") logGameEvents(data);
  }

  function clearMismatchState() {
    view = null;
    roomId = null;
    selectedWord = null;
    sliderDrafts = {};
    busy = false;
    dialogKey = null;
    dismissedKey = null;
    window.clearTimeout(busyTimer);
    if (dialogEl && dialogEl.open) dialogEl.close();
    hideTip();
    const text = { mismatchRound: "Round -", mismatchLeader: "Leader: -", mismatchPhase: "-", mismatchPrompt: "-", mismatchClueCount: "-", mismatchGuessCount: "-" };
    Object.keys(text).forEach((id) => {
      const el = byId(id);
      if (el) el.textContent = text[id];
    });
    ["mismatchSliders", "mismatchWords", "mismatchActions", "mismatchPlayers"].forEach((id) => {
      const el = byId(id);
      if (el) el.replaceChildren();
    });
  }

  function showMismatchHeaderActions(visible) {
    const host = byId(HEADER_ID);
    if (host) host.style.display = visible ? "flex" : "none";
    if (!visible) {
      if (helpWidget) helpWidget.close();
      if (hintWidget) hintWidget.close();
      if (explainWidget) explainWidget.exit();
      hideTip();
      dismissDialog();
    }
  }

  // --- wiring --------------------------------------------------------------

  function bindEvents(root) {
    const wordsHost = byId("mismatchWords");
    if (wordsHost) {
      wordsHost.addEventListener("click", onWordsClick);
      wordsHost.addEventListener("keydown", onWordsKeydown);
      wordsHost.addEventListener("pointerdown", trackPress);
      wordsHost.addEventListener("pointerup", endPress);
      wordsHost.addEventListener("pointercancel", resetPress);
    }
    root.addEventListener("click", onPanelClick);
    const actions = byId("mismatchActions");
    if (actions) actions.addEventListener("click", onActionsClick);
    bindTips(root);
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && selectedWord !== null) clearSelection();
    });
    window.addEventListener("scroll", hideTip, true);
    window.addEventListener("resize", hideTip);
  }

  function init() {
    const root = byId(ROOT_ID);
    if (!root || root.dataset.mismatchReady === "1") return;
    root.dataset.mismatchReady = "1";
    bindEvents(root);

    if (typeof window.obgCreateHelp === "function") {
      helpWidget = window.obgCreateHelp(MISMATCH_HELP);
    }
    if (typeof window.obgCreateExplain === "function") {
      explainWidget = window.obgCreateExplain({
        gameId: GAME_ID,
        attribute: "data-mismatch-explain",
        explanations: MISMATCH_EXPLAIN,
        button: byId("mismatchExplainBtn"),
        root: () => document.body,
        bypass: ["#mismatchHintBtn", "#mismatchHelpBtn", "#mismatchExplainBtn", "[data-mismatch-dialog='close']"]
      });
    }
    if (typeof window.obgCreateHint === "function") {
      hintWidget = window.obgCreateHint({
        gameId: GAME_ID,
        button: byId("mismatchHintBtn"),
        title: { zh: "提示 · 绝妙误解", en: "Hint · Perfect Mismatch" },
        render: hintHTML
      });
    }

    const helpBtn = byId("mismatchHelpBtn");
    if (helpBtn) {
      helpBtn.addEventListener("click", () => {
        if (explainWidget) explainWidget.exit();
        if (helpWidget) helpWidget.open();
      });
    }
    const explainBtn = byId("mismatchExplainBtn");
    if (explainBtn) explainBtn.addEventListener("click", () => { if (explainWidget) explainWidget.toggle(); });
    const hintBtn = byId("mismatchHintBtn");
    if (hintBtn) hintBtn.addEventListener("click", () => { if (hintWidget) hintWidget.open(); });

    if (typeof lastGameStatePayload !== "undefined" && lastGameStatePayload && lastGameStatePayload.game_type === GAME_ID && lastGameStatePayload.view) {
      renderState(lastGameStatePayload);
    }
  }

  window.renderMismatchGameState = renderState;
  window.clearMismatchState = clearMismatchState;
  window.showMismatchHeaderActions = showMismatchHeaderActions;

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
