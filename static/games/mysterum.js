(() => {
  "use strict";

  const GAME_ID = "mysterum";
  const AGENT_MAX_SEATS = 6;
  const surface = document.getElementById("mysterumSurface");
  const header = document.getElementById("mysterumHeaderActions");
  const hintButton = document.getElementById("mysterumHintBtn");
  const helpButton = document.getElementById("mysterumHelpBtn");
  const explainButton = document.getElementById("mysterumExplainBtn");
  const tooltip = document.getElementById("mysterumTooltip");
  const configBox = document.getElementById("mysterumConfigBox");
  const ghostSelect = document.getElementById("mysterumGhostSelect");
  const difficultySelect = document.getElementById("mysterumDifficultySelect");
  const ghostHint = document.getElementById("mysterumGhostHint");
  const difficultyHint = document.getElementById("mysterumDifficultyHint");
  const agentSettingsBtn = document.getElementById("mysterumAgentSettingsBtn");
  if (!surface) return;

  const COLORS = ["#7c3aed", "#0ea5e9", "#10b981", "#f59e0b", "#ef4444", "#0f766e"];
  const CATEGORY_ICONS = { suspect: "👤", location: "🏛️", weapon: "🗡️" };
  const STAGES = {
    ghost: { zh: "鬼魂发幻象", en: "Ghost sends visions" },
    guessing: { zh: "灵媒解读", en: "Psychics interpret" },
    tokens: { zh: "放置灵视指示物", en: "Clairvoyancy tokens" },
    round_end: { zh: "本小时回顾", en: "Hour review" },
    culprit: { zh: "鬼魂指认真凶", en: "Ghost names the culprit" },
    vote: { zh: "分组投票", en: "Group vote" },
    final_review: { zh: "终局回顾", en: "Final review" },
    game_over: { zh: "游戏结束", en: "Game over" }
  };
  const DIFFICULTY_HINTS = {
    easy: "Easy: fewer cards per category and one crow (redraw) every hour.",
    normal: "Normal: three crows for the whole game.",
    hard: "Hard: the most cards on the table and one crow for the whole game."
  };

  let view = null;
  let signature = null;
  let busy = false;
  let busyTimer = null;
  let selectedClue = null;
  let handSelection = [];
  let recipient = null;
  let selectedGroup = null;
  let culpritGroup = null;
  let helpWidget = null;
  let explainWidget = null;
  let hintWidget = null;
  let lightbox = null;
  let tipTimer = null;
  let returnFocus = null;

  const lang = () => (typeof window.obgHelpLang === "function" && window.obgHelpLang() === "en" ? "en" : "zh");
  const pick = value => (value == null ? "" : typeof value === "string" ? value : (value[lang()] ?? value.zh ?? value.en ?? ""));
  const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ESCAPES[ch]);
  const connected = () => typeof socket !== "undefined" && Boolean(socket.connected);
  const can = type => Boolean(view?.legal_actions?.includes(type)) && !busy && connected();
  const psychicById = id => (view?.psychics || []).find(p => p.id === id) || null;
  const psychicName = id => psychicById(id)?.name || (view?.players || []).find(p => p.player_id === id)?.name || "—";
  const colorFor = id => {
    const p = psychicById(id);
    return COLORS[Math.max(0, p ? p.seat : 0) % COLORS.length];
  };
  const initial = id => {
    const name = psychicById(id)?.name || "?";
    return name.trim().charAt(0).toUpperCase() || "?";
  };
  const badge = (id, extra = "") =>
    `<span class="mysterium-badge" style="--my-color:${colorFor(id)}" title="${esc(psychicName(id))}">${esc(extra + initial(id))}</span>`;
  const clue = id => view?.clues?.[id] || { id, emoji: "❔", name: { zh: id, en: id } };
  const clueLabel = id => pick(clue(id).name);
  const clueFull = id => {
    const c = clue(id);
    return `${c.emoji} ${c.name?.zh || id} · ${c.name?.en || id}`;
  };
  const categoryName = id => pick((view?.categories || []).find(c => c.id === id)?.name) || id;
  const visionUrl = id => (view ? `${view.vision_base_url}/${view.vision_files?.[id] || `${id}.jpg`}` : "");
  const disabledAttr = ok => (ok ? "" : "disabled");

  /* ------------------------------------------------------------------ *
   * Rendering
   * ------------------------------------------------------------------ */

  function visionHtml(id, opts = {}) {
    const slot = opts.slot ? `<span class="mysterium-vision-slot">${opts.slot}</span>` : "";
    const check = opts.selected ? `<span class="mysterium-vision-check">✓</span>` : "";
    const attrs = opts.selectable
      ? `data-my-hand="${esc(id)}" aria-pressed="${opts.selected ? "true" : "false"}"`
      : `data-my-zoom="${esc(id)}"`;
    return `<button type="button" class="mysterium-vision${opts.selected ? " is-selected" : ""}" ${attrs}`
      + ` data-mysterum-explain="${opts.selectable ? "hand" : "vision"}" aria-label="Vision card ${esc(id)}">`
      + `<img src="${esc(visionUrl(id))}" alt="" loading="lazy">${slot}${check}</button>`;
  }

  function statusHtml() {
    const v = view;
    const me = psychicById(v.you);
    const chips = [
      `<span class="mysterium-chip" data-mysterum-explain="hour">🕯️ Hour ${v.round}/${v.max_rounds} · ${v.hours_left}h left</span>`,
      `<span class="mysterium-chip" data-mysterum-explain="stage">${esc(pick(STAGES[v.stage] || { zh: v.stage, en: v.stage }))}</span>`,
      `<span class="mysterium-chip is-ghost" data-mysterum-explain="ghost">${v.agent_ghost ? "🤖" : "👻"} ${esc(v.ghost_name)}</span>`,
      `<span class="mysterium-chip" data-mysterum-explain="role">You: ${v.is_ghost ? "Ghost" : "Psychic"}${me ? ` · ${esc(me.name)}` : ""}</span>`,
      `<span class="mysterium-chip" data-mysterum-explain="difficulty">${esc(v.config?.difficulty || "normal")}</span>`,
      `<span class="mysterium-chip${v.crows_left ? "" : " is-warn"}" data-mysterum-explain="crow">🐦 Crows: ${v.crows_left ?? 0}</span>`
    ];
    if (v.tokens_per_psychic > 0 && me && !v.is_ghost) {
      chips.push(`<span class="mysterium-chip" data-mysterum-explain="token">🔮 Tokens: ${me.tokens_left}/${me.tokens_total}</span>`);
    }
    return `<div class="mysterium-status">${chips.join("")}</div>`;
  }

  function clueHtml(id, category, opts) {
    const c = clue(id);
    const solvedBy = (view.psychics || []).filter(p => p.solved?.[category] === id);
    const guessedBy = (view.psychics || []).filter(p => !p.finished && p.guess === id && !solvedBy.includes(p));
    const me = psychicById(view.you);
    const selected = selectedClue === id && opts.selectable;
    const classes = [
      "mysterium-clue",
      opts.selectable ? "is-selectable" : "",
      selected ? "is-selected" : "",
      me && me.guess === id ? "is-my-guess" : "",
      solvedBy.length ? "is-solved" : "",
      opts.isTarget ? "is-target" : ""
    ].filter(Boolean).join(" ");
    const markers = [...solvedBy.map(p => badge(p.id, "✓")), ...guessedBy.map(p => badge(p.id, "?"))].join("");
    const faceAttrs = opts.selectable
      ? `data-my-clue="${esc(id)}"`
      : `aria-disabled="true" data-mysterum-explain="clue:${esc(id)}"`;
    const overlay = selected
      ? `<div class="mysterium-clue-overlay">`
        + `<button type="button" class="mysterium-btn" data-my-act="guess" data-id="${esc(id)}" data-mysterum-explain="guess" ${disabledAttr(can("guess"))}>Guess</button>`
        + `<button type="button" class="mysterium-btn is-secondary" data-my-act="cancel-clue" data-mysterum-explain="cancel">Cancel</button>`
        + `</div>`
      : "";
    return `<div class="${classes}">`
      + `<button type="button" class="mysterium-clue-face" ${faceAttrs} data-mysterum-tip="${esc(clueFull(id))}">`
      + `<span class="mysterium-clue-emoji">${esc(c.emoji)}</span>`
      + `<span class="mysterium-clue-name">${esc(clueLabel(id))}</span>`
      + `<span class="mysterium-clue-markers">${markers}</span>`
      + `</button>${overlay}</div>`;
  }

  function tableHtml() {
    const v = view;
    const me = psychicById(v.you);
    const myCategory = me && !me.finished ? me.category : null;
    const canGuess = can("guess");
    const targetRecipient = v.is_ghost ? psychicById(recipient) : null;
    const targetId = targetRecipient && !targetRecipient.finished
      ? v.ghost_view?.assignments?.[targetRecipient.id]?.[targetRecipient.category]
      : null;
    const rows = v.categories.map(cat => {
      const isCurrent = !v.is_ghost && cat.id === myCategory;
      const cards = (v.table[cat.id] || []).map(id => clueHtml(id, cat.id, {
        selectable: isCurrent && canGuess,
        isTarget: id === targetId
      })).join("");
      const hint = isCurrent ? `<span class="mysterium-row-hint">← your current step</span>` : "";
      return `<div class="mysterium-row${isCurrent ? " is-current" : ""}">`
        + `<h4>${CATEGORY_ICONS[cat.id] || ""} ${esc(pick(cat.name))}${hint}</h4>`
        + `<div class="mysterium-cards">${cards}</div></div>`;
    }).join("");
    return `<section class="mysterium-section" data-mysterum-explain="table">`
      + `<h3>🔍 Clue cards</h3>${rows}</section>`;
  }

  function myVisionsHtml() {
    const v = view;
    const me = psychicById(v.you);
    if (v.is_ghost || !me) return "";
    const visions = me.visions || [];
    const progress = v.categories.map(cat => {
      const solved = me.solved?.[cat.id];
      const current = !me.finished && me.category === cat.id;
      const style = solved ? "" : " style=\"background:#f8fafc;border-color:#e2e8f0;color:#64748b\"";
      const text = solved ? `${esc(clue(solved).emoji)} ${esc(clueLabel(solved))}` : esc(pick(cat.name));
      return `<span class="mysterium-solved-item"${style} data-mysterum-explain="progress">`
        + `${CATEGORY_ICONS[cat.id] || ""} ${text}${current ? " ←" : ""}</span>`;
    }).join("");
    const grid = visions.length
      ? `<div class="mysterium-visions">${visions.map(id => visionHtml(id)).join("")}</div>`
      : `<p class="mysterium-section-note">No vision cards yet. The ghost sends 1 to 4 cards every hour.</p>`;
    const guessLine = me.finished
      ? `<p class="mysterium-section-note">You found all three cards in hour ${me.finished_round}. You can still place tokens on other psychics.</p>`
      : `<div class="mysterium-guess-line" data-mysterum-explain="guess">`
        + (me.guess
          ? `<span>Your guess: ${esc(clue(me.guess).emoji)} ${esc(clueLabel(me.guess))}</span>${me.locked ? "<span>🔒 locked</span>" : ""}`
          : `<span>Pick a ${esc(pick((v.categories || []).find(c => c.id === me.category)?.name || { zh: "卡", en: "card" }))} card from the table.</span>`)
        + `</div>`;
    const actions = [];
    if (v.legal_actions.includes("lock") && me.guess && !me.locked) {
      actions.push(`<button type="button" class="mysterium-btn" data-my-act="lock" data-mysterum-explain="lock" ${disabledAttr(can("lock"))}>Lock guess</button>`);
    }
    if (v.legal_actions.includes("lock_tokens")) {
      actions.push(`<button type="button" class="mysterium-btn" data-my-act="lock-tokens" data-mysterum-explain="lock_tokens" ${disabledAttr(can("lock_tokens"))}>Done placing tokens</button>`);
    }
    return `<section class="mysterium-section" data-mysterum-explain="my_visions">`
      + `<h3>🌙 My visions (${visions.length})</h3>`
      + `<div class="mysterium-solved" style="margin-bottom:6px">${progress}</div>`
      + `${grid}${guessLine}`
      + (actions.length ? `<div class="mysterium-actions">${actions.join("")}</div>` : "")
      + `</section>`;
  }

  function psychicsHtml() {
    const v = view;
    const canToken = can("token");
    const cards = v.psychics.map(p => {
      const isMe = p.id === v.you;
      const dots = v.categories.map((cat, index) => {
        const cls = index < p.stage_index ? "is-done" : (index === p.stage_index && !p.finished ? "is-current" : "");
        return `<span class="${cls}" title="${esc(pick(cat.name))}"></span>`;
      }).join("");
      const solved = v.categories.filter(cat => p.solved?.[cat.id]).map(cat =>
        `<span class="mysterium-solved-item">${esc(clue(p.solved[cat.id]).emoji)} ${esc(clueLabel(p.solved[cat.id]))}</span>`).join("");
      const thumbs = (p.visions || []).map(id =>
        `<button type="button" class="mysterium-thumb" data-my-zoom="${esc(id)}" data-mysterum-explain="vision" aria-label="Vision card">`
        + `<img src="${esc(visionUrl(id))}" alt="" loading="lazy"></button>`).join("");
      const guessLine = p.finished
        ? `Finished in hour ${p.finished_round}`
        : (p.guess ? `Guess: ${esc(clue(p.guess).emoji)} ${esc(clueLabel(p.guess))}${p.locked ? " 🔒" : ""}` : "No guess yet");
      const placed = (v.tokens || []).filter(row => row.target === p.id).map(row =>
        `<span class="mysterium-token-note">${esc(psychicName(row.from))}: ${row.agree ? "👍" : "👎"}</span>`).join("");
      let tokenButtons = "";
      if (!isMe && v.legal_actions.includes("token") && p.guess && !p.finished) {
        const mine = v.my_tokens?.[p.id];
        tokenButtons = `<div class="mysterium-token-row" data-mysterum-explain="token">`
          + `<button type="button" class="mysterium-token${mine === true ? " is-on" : ""}" data-my-act="token" data-target="${esc(p.id)}" data-agree="1" ${disabledAttr(canToken)}>👍 Agree</button>`
          + `<button type="button" class="mysterium-token${mine === false ? " is-on" : ""}" data-my-act="token" data-target="${esc(p.id)}" data-agree="0" ${disabledAttr(canToken)}>👎 Disagree</button>`
          + `</div>`;
      }
      return `<article class="mysterium-psychic${isMe ? " is-me" : ""}" data-mysterum-explain="psychic">`
        + `<div class="mysterium-psychic-head">${badge(p.id)}<span class="mysterium-psychic-name">${esc(p.name)}${isMe ? " (you)" : ""}</span>`
        + `<span class="mysterium-progress" data-mysterum-explain="progress">${dots}</span></div>`
        + (solved ? `<div class="mysterium-solved">${solved}</div>` : "")
        + (thumbs ? `<div class="mysterium-thumbs">${thumbs}</div>` : "")
        + `<div class="mysterium-guess-line">${guessLine}</div>`
        + `${tokenButtons}${placed ? `<div class="mysterium-token-row">${placed}</div>` : ""}`
        + `</article>`;
    }).join("");
    return `<section class="mysterium-section" data-mysterum-explain="psychic"><h3>🔮 Psychics</h3>`
      + `<div class="mysterium-psychics">${cards}</div></section>`;
  }

  function ghostSendHtml() {
    const v = view;
    const gv = v.ghost_view || {};
    const hand = gv.hand || [];
    const pending = v.psychics.filter(p => v.pending.includes(p.id));
    if (!pending.some(p => p.id === recipient && !v.projected.includes(p.id))) {
      recipient = pending.find(p => !v.projected.includes(p.id))?.id || null;
    }
    const recipients = pending.map(p => {
      const targetId = gv.assignments?.[p.id]?.[p.category];
      const done = v.projected.includes(p.id);
      const selected = recipient === p.id;
      return `<button type="button" class="mysterium-recipient${selected ? " is-selected" : ""}${done ? " is-done" : ""}"`
        + ` data-my-recipient="${esc(p.id)}" data-mysterum-explain="recipient" ${done ? "disabled" : ""}>`
        + `<span class="mysterium-recipient-line">${badge(p.id)}<span>${esc(p.name)}</span></span>`
        + `<span class="mysterium-recipient-line"><span>${CATEGORY_ICONS[p.category] || ""} ${esc(categoryName(p.category))} → ${esc(clue(targetId).emoji)} ${esc(clueLabel(targetId))}</span></span>`
        + `<span class="mysterium-recipient-line"><span>${done ? "Vision sent ✓" : `${(p.visions || []).length} card(s) held`}</span></span>`
        + `</button>`;
    }).join("");
    const handHtml = hand.map((id, index) => visionHtml(id, {
      slot: index + 1,
      selectable: true,
      selected: handSelection.includes(id)
    })).join("");
    const target = psychicById(recipient);
    const canSend = can("project") && Boolean(recipient) && handSelection.length >= 1 && handSelection.length <= 4;
    const canDiscard = can("discard") && handSelection.length >= 1;
    return `<section class="mysterium-section" data-mysterum-explain="ghost_panel">`
      + `<h3>👻 Send visions</h3>`
      + `<p class="mysterium-section-note">Pick a psychic, then choose 1 to 4 hand cards. Each hand card can go to one psychic only.</p>`
      + `<div class="mysterium-recipients">${recipients}</div>`
      + `<div class="mysterium-visions">${handHtml}</div>`
      + `<div class="mysterium-actions">`
      + `<button type="button" class="mysterium-btn" data-my-act="send" data-mysterum-explain="send" ${disabledAttr(canSend)}>Send ${handSelection.length || ""} card${handSelection.length === 1 ? "" : "s"}${target ? ` to ${esc(target.name)}` : ""}</button>`
      + `<button type="button" class="mysterium-btn is-secondary" data-my-act="discard" data-mysterum-explain="discard" ${disabledAttr(canDiscard)}>🐦 Crow: redraw ${handSelection.length || ""}</button>`
      + `</div></section>`;
  }

  function waitGhostHtml() {
    const who = view.agent_ghost ? "🤖 The Agent ghost is choosing visions…" : "👻 The ghost is choosing visions…";
    return `<section class="mysterium-section" data-mysterum-explain="stage"><h3>${who}</h3>`
      + `<p class="mysterium-section-note">Study the vision cards you already hold while you wait.</p></section>`;
  }

  function roundEndHtml() {
    const rr = view.round_result;
    if (!rr) return "";
    const items = (rr.entries || []).map(entry => {
      const good = Boolean(entry.correct);
      const text = good
        ? (entry.finished ? `found all three cards (+${entry.level_gain} clairvoyancy)` : "correct, moves to the next category")
        : (entry.guess ? "wrong, keeps their vision cards" : "no guess");
      return `<li class="mysterium-result-item ${good ? "is-good" : "is-bad"}">${badge(entry.id)}`
        + `<strong>${esc(psychicName(entry.id))}</strong>`
        + `<span>${good ? "✓" : "✗"} ${esc(categoryName(entry.category))}: ${entry.guess ? `${esc(clue(entry.guess).emoji)} ${esc(clueLabel(entry.guess))}` : "—"}</span>`
        + `<span>${esc(text)}</span></li>`;
    }).join("");
    const tokenRows = (rr.tokens || []).map(row =>
      `<li class="mysterium-result-item${row.scored ? " is-good" : ""}">${badge(row.from)}`
      + `<span>${esc(psychicName(row.from))} ${row.agree ? "agreed" : "disagreed"} with ${esc(psychicName(row.target))}: `
      + `${row.scored ? "+1 clairvoyancy" : "no gain"}</span></li>`).join("");
    const readyNames = view.players.filter(p => p.ready).map(p => p.name).join(", ");
    const button = view.legal_actions.includes("next_round")
      ? `<button type="button" class="mysterium-btn" data-my-act="next-round" data-mysterum-explain="next_round" ${disabledAttr(can("next_round"))}>Next Round</button>`
      : `<span class="mysterium-ready">You are ready.</span>`;
    return `<section class="mysterium-section" data-mysterum-explain="round_result">`
      + `<h3>🕯️ Hour ${rr.round} review</h3>`
      + `<ul class="mysterium-result-list">${items}</ul>`
      + (tokenRows ? `<ul class="mysterium-result-list">${tokenRows}</ul>` : "")
      + `<div class="mysterium-actions">${button}<span class="mysterium-ready">Ready: ${esc(readyNames || "nobody yet")}</span></div>`
      + `</section>`;
  }

  function tokensStageHtml() {
    if (view.stage !== "tokens" || !view.legal_actions.includes("lock_tokens")) return "";
    return `<section class="mysterium-section" data-mysterum-explain="tokens_stage">`
      + `<h3>🔮 Clairvoyancy tokens</h3>`
      + `<p class="mysterium-section-note">All guesses are locked. Place agree or disagree tokens on other psychics, then confirm.</p>`
      + `<div class="mysterium-actions"><button type="button" class="mysterium-btn" data-my-act="lock-tokens" data-mysterum-explain="lock_tokens" ${disabledAttr(can("lock_tokens"))}>Done placing tokens</button></div>`
      + `</section>`;
  }

  function groupsHtml(phase2) {
    const v = view;
    const tallied = phase2.tallied;
    const canVote = can("vote");
    const canPick = v.is_ghost && v.stage === "culprit";
    const groups = (phase2.groups || []).map(group => {
      const cards = v.categories.map(cat =>
        `<span class="mysterium-group-card">${CATEGORY_ICONS[cat.id] || ""} ${esc(clue(group[cat.id]).emoji)} ${esc(clueLabel(group[cat.id]))}</span>`).join("");
      const isCulprit = Boolean(tallied) && phase2.culprit === group.number;
      const isAccused = Boolean(tallied) && tallied.accused === group.number;
      const selected = canPick ? culpritGroup === group.number : selectedGroup === group.number;
      const votes = tallied ? Object.values(phase2.votes || {}).filter(x => x === group.number).length : 0;
      const selectable = canVote || canPick;
      const owner = group.owner ? psychicName(group.owner) : "decoy";
      const classes = [
        "mysterium-group",
        selectable ? "is-selectable" : "",
        selected ? "is-selected" : "",
        isCulprit ? "is-culprit" : "",
        isAccused ? "is-accused" : ""
      ].filter(Boolean).join(" ");
      const overlay = canVote && selectedGroup === group.number
        ? `<div class="mysterium-group-overlay">`
          + `<button type="button" class="mysterium-btn" data-my-act="vote" data-group="${group.number}" data-mysterum-explain="vote" ${disabledAttr(canVote)}>Vote group ${group.number}</button>`
          + `<button type="button" class="mysterium-btn is-secondary" data-my-act="cancel-group" data-mysterum-explain="cancel">Cancel</button>`
          + `</div>`
        : "";
      return `<div class="${classes}" ${selectable ? `role="button" tabindex="0" data-my-group="${group.number}"` : ""} data-mysterum-explain="group">`
        + `<div class="mysterium-group-number"><span>Group ${group.number} · ${esc(owner)}</span>`
        + `${tallied ? `<span>${votes} vote${votes === 1 ? "" : "s"}</span>` : ""}`
        + `${isCulprit ? "<span>culprit</span>" : ""}${isAccused ? "<span>accused</span>" : ""}</div>`
        + `<div class="mysterium-group-cards">${cards}</div>${overlay}</div>`;
    }).join("");
    return `<section class="mysterium-section" data-mysterum-explain="phase2"><h3>🕵️ Suspect line-up</h3>`
      + `<div class="mysterium-groups">${groups}</div></section>`;
  }

  function ghostCulpritHtml() {
    const v = view;
    const hand = v.ghost_view?.hand || [];
    const handHtml = hand.map((id, index) => visionHtml(id, {
      slot: index + 1,
      selectable: true,
      selected: handSelection.includes(id)
    })).join("");
    const ready = can("culprit") && Boolean(culpritGroup) && handSelection.length === 3;
    return `<section class="mysterium-section" data-mysterum-explain="culprit">`
      + `<h3>👻 Name the culprit</h3>`
      + `<p class="mysterium-section-note">Click one group in the line-up, then choose exactly three hand cards. They are shuffled and revealed in three waves.</p>`
      + `<div class="mysterium-visions">${handHtml}</div>`
      + `<div class="mysterium-actions">`
      + `<button type="button" class="mysterium-btn" data-my-act="culprit" data-mysterum-explain="culprit" ${disabledAttr(ready)}>Reveal culprit vision${culpritGroup ? ` for group ${culpritGroup}` : ""}</button>`
      + `<button type="button" class="mysterium-btn is-secondary" data-my-act="discard" data-mysterum-explain="discard" ${disabledAttr(can("discard") && handSelection.length >= 1)}>🐦 Crow: redraw ${handSelection.length || ""}</button>`
      + `</div></section>`;
  }

  function voteStatusHtml(phase2) {
    const v = view;
    if (v.is_ghost) return "";
    let text;
    if (v.legal_actions.includes("vote")) {
      text = `You see ${phase2.revealed} shared vision card${phase2.revealed === 1 ? "" : "s"}. Click a group in the line-up to vote.`;
    } else if ((phase2.voted || []).includes(v.you)) {
      text = "Your vote is in. Waiting for the other clairvoyancy bands.";
    } else {
      text = `Your clairvoyancy band (${phase2.my_band}) votes after band ${phase2.band}.`;
    }
    return `<section class="mysterium-section" data-mysterum-explain="vote"><h3>🗳️ Straw poll</h3>`
      + `<p class="mysterium-section-note">${esc(text)}</p></section>`;
  }

  function tallyHtml(phase2) {
    const t = phase2.tallied;
    const win = Boolean(view.result?.win);
    const counts = Object.entries(t.counts || {}).map(([group, count]) => `Group ${group}: ${count}`).join(" · ");
    const tie = t.tie_break ? ` Tie broken by ${psychicName(t.tie_break)} (highest clairvoyancy).` : "";
    return `<section class="mysterium-section" data-mysterum-explain="tally">`
      + `<div class="mysterium-banner ${win ? "is-win" : "is-lose"}">${win ? "🎉 The culprit is exposed. Everyone wins!" : "💀 The wrong group was accused. Everyone loses."}</div>`
      + `<p class="mysterium-section-note">Votes: ${esc(counts || "none")}.${esc(tie)} Culprit: group ${phase2.culprit}. Accused: group ${t.accused}.</p>`
      + `</section>`;
  }

  function phase2Html() {
    const v = view;
    const phase2 = v.phase2 || { groups: [] };
    const sections = [];
    if (v.stage === "culprit") {
      sections.push(v.is_ghost
        ? ghostCulpritHtml()
        : `<section class="mysterium-section" data-mysterum-explain="stage"><h3>${v.agent_ghost ? "🤖 The Agent ghost is naming the culprit…" : "👻 The ghost is naming the culprit…"}</h3>`
          + `<p class="mysterium-section-note">Review the groups below while you wait.</p></section>`);
    }
    if ((phase2.cards || []).length) {
      sections.push(`<section class="mysterium-section" data-mysterum-explain="shared_vision">`
        + `<h3>🌙 Shared vision (${phase2.revealed}/3 revealed)</h3>`
        + `<div class="mysterium-visions">${phase2.cards.map(id => visionHtml(id)).join("")}</div></section>`);
    }
    sections.push(groupsHtml(phase2));
    if (v.stage === "vote") sections.push(voteStatusHtml(phase2));
    if (phase2.tallied) sections.push(tallyHtml(phase2));
    return `<div class="mysterium-layout"><div class="mysterium-main">${sections.join("")}</div>`
      + `<div class="mysterium-side">${psychicsHtml()}${logHtml()}</div></div>`;
  }

  function finalHtml() {
    const v = view;
    const r = v.result || {};
    let banner;
    if (!r.reason) {
      banner = `<div class="mysterium-banner">Final review</div>`;
    } else if (r.reason === "time_up") {
      banner = `<div class="mysterium-banner is-lose">💀 The seventh hour ended before every psychic finished. Everyone loses.</div>`;
    } else {
      banner = `<div class="mysterium-banner ${r.win ? "is-win" : "is-lose"}">${r.win ? "🎉 The culprit is exposed. Everyone wins!" : "💀 The wrong group was accused. Everyone loses."}</div>`;
    }
    const assignments = v.psychics.map(p => {
      const a = v.assignments?.[p.id] || {};
      const cards = v.categories.map(cat =>
        `<span class="mysterium-group-card">${CATEGORY_ICONS[cat.id] || ""} ${esc(clue(a[cat.id]).emoji)} ${esc(clueLabel(a[cat.id]))}</span>`).join("");
      return `<li class="mysterium-result-item">${badge(p.id)}<strong>${esc(p.name)}</strong>`
        + `<span>${cards}</span><span>Clairvoyancy ${p.level}</span></li>`;
    }).join("");
    const readyNames = v.players.filter(p => p.ready).map(p => p.name).join(", ");
    let confirm = `<span class="mysterium-ready">Game over.</span>`;
    if (v.stage === "final_review") {
      confirm = v.legal_actions.includes("confirm_end")
        ? `<button type="button" class="mysterium-btn" data-my-act="confirm-end" data-mysterum-explain="confirm_end" ${disabledAttr(can("confirm_end"))}>Confirm end</button>`
        : `<span class="mysterium-ready">You confirmed. Waiting for the others.</span>`;
    }
    const sections = [
      `<section class="mysterium-section" data-mysterum-explain="final">${banner}`
      + `<p class="mysterium-section-note">Ended in hour ${r.round ?? v.round}. Every combination is shown below.</p>`
      + `<div class="mysterium-actions">${confirm}<span class="mysterium-ready">Confirmed: ${esc(readyNames || "nobody yet")}</span></div></section>`,
      v.phase2?.tallied ? groupsHtml(v.phase2) + tallyHtml(v.phase2) : "",
      `<section class="mysterium-section" data-mysterum-explain="final"><h3>🗂️ Every psychic's cards</h3>`
      + `<ul class="mysterium-result-list">${assignments}</ul></section>`
    ].filter(Boolean);
    return `<div class="mysterium-layout"><div class="mysterium-main">${sections.join("")}</div>`
      + `<div class="mysterium-side">${psychicsHtml()}${logHtml()}</div></div>`;
  }

  function logLine(entry) {
    if (entry.kind === "project") return `H${entry.round}: ${(entry.cards || []).length} vision card(s) sent to ${psychicName(entry.psychic)}`;
    if (entry.kind === "discard") return `H${entry.round}: the ghost redrew ${entry.count} card(s)`;
    if (entry.kind === "reveal") return `H${entry.round}: guesses revealed (${entry.outcome})`;
    if (entry.kind === "phase2") return "Phase 2: suspect line-up";
    if (entry.kind === "culprit_chosen") return "The ghost prepared the shared vision";
    if (entry.kind === "tally") return `Vote result: group ${entry.accused} accused (${entry.win ? "correct" : "wrong"})`;
    if (entry.kind === "start") return `Game started (${entry.difficulty})`;
    return entry.kind;
  }

  function logHtml() {
    const entries = (view.history || []).slice(-14).reverse();
    if (!entries.length) return "";
    const lines = entries.map(entry => `<li>${esc(logLine(entry))}</li>`).join("");
    return `<details class="mysterium-section mysterium-log" data-mysterum-explain="log">`
      + `<summary>Log (${entries.length})</summary><ol class="mysterium-log-list">${lines}</ol></details>`;
  }

  function mainHtml() {
    const v = view;
    if (v.phase === 2 || v.stage === "culprit" || v.stage === "vote") return phase2Html();
    if (v.stage === "final_review" || v.stage === "game_over") return finalHtml();
    const main = [];
    if (v.stage === "ghost") main.push(v.is_ghost ? ghostSendHtml() : waitGhostHtml());
    main.push(myVisionsHtml());
    main.push(tableHtml());
    const side = [];
    if (v.stage === "round_end") side.push(roundEndHtml());
    side.push(tokensStageHtml());
    side.push(psychicsHtml());
    side.push(logHtml());
    return `<div class="mysterium-layout"><div class="mysterium-main">${main.filter(Boolean).join("")}</div>`
      + `<div class="mysterium-side">${side.filter(Boolean).join("")}</div></div>`;
  }

  function render() {
    if (!view) {
      surface.innerHTML = `<div class="mysterium-wait">Waiting to start · 由真人或 Agent 担任鬼魂</div>`;
      return;
    }
    refreshDynamicExplanations();
    surface.innerHTML = statusHtml() + mainHtml();
    hintWidget?.refresh?.();
  }

  /* ------------------------------------------------------------------ *
   * Actions
   * ------------------------------------------------------------------ */

  function send(action) {
    if (!connected() || busy) return;
    busy = true;
    clearTimeout(busyTimer);
    busyTimer = setTimeout(() => {
      busy = false;
      render();
    }, 4000);
    selectedClue = null;
    selectedGroup = null;
    render();
    const payload = { ...action, game_instance_id: view.game_instance_id };
    if (typeof sendAction === "function") sendAction(payload);
    else socket.emit("game:action", { room_id: roomId, action: payload });
  }

  function clearSelection() {
    let changed = false;
    if (selectedClue) { selectedClue = null; changed = true; }
    if (selectedGroup) { selectedGroup = null; changed = true; }
    if (handSelection.length) { handSelection = []; changed = true; }
    return changed;
  }

  function handleAction(el) {
    const act = el.dataset.myAct;
    if (act === "guess") {
      if (el.dataset.id) send({ type: "guess", card: el.dataset.id });
    } else if (act === "cancel-clue") {
      selectedClue = null;
      render();
    } else if (act === "lock") {
      send({ type: "lock" });
    } else if (act === "lock-tokens") {
      send({ type: "lock_tokens" });
    } else if (act === "token") {
      const target = el.dataset.target;
      const agree = el.dataset.agree === "1";
      if (view?.my_tokens && view.my_tokens[target] === agree) send({ type: "untoken", target });
      else send({ type: "token", target, agree });
    } else if (act === "send") {
      if (recipient && handSelection.length >= 1 && handSelection.length <= 4) {
        const cards = handSelection.slice();
        handSelection = [];
        send({ type: "project", psychic: recipient, cards });
      }
    } else if (act === "discard") {
      if (handSelection.length) {
        const cards = handSelection.slice();
        handSelection = [];
        send({ type: "discard", cards });
      }
    } else if (act === "next-round") {
      send({ type: "next_round" });
    } else if (act === "confirm-end") {
      send({ type: "confirm_end" });
    } else if (act === "vote") {
      const group = Number(el.dataset.group);
      if (Number.isInteger(group)) send({ type: "vote", group });
    } else if (act === "cancel-group") {
      selectedGroup = null;
      render();
    } else if (act === "culprit") {
      if (culpritGroup && handSelection.length === 3) {
        const cards = handSelection.slice();
        handSelection = [];
        send({ type: "culprit", group: culpritGroup, cards });
      }
    }
  }

  function toggleHand(id) {
    if (handSelection.includes(id)) handSelection = handSelection.filter(item => item !== id);
    else handSelection = [...handSelection, id];
    render();
  }

  function handleGroupPick(number) {
    if (view?.is_ghost && view.stage === "culprit") {
      culpritGroup = number;
    } else if (can("vote")) {
      selectedGroup = selectedGroup === number ? null : number;
    }
    render();
  }

  surface.addEventListener("click", event => {
    const act = event.target.closest("[data-my-act]");
    if (act) {
      handleAction(act);
      return;
    }
    const zoom = event.target.closest("[data-my-zoom]");
    if (zoom) {
      openLightbox(zoom.dataset.myZoom);
      return;
    }
    const hand = event.target.closest("[data-my-hand]");
    if (hand) {
      toggleHand(hand.dataset.myHand);
      return;
    }
    const rec = event.target.closest("[data-my-recipient]");
    if (rec && !rec.disabled) {
      recipient = rec.dataset.myRecipient;
      render();
      return;
    }
    const clueEl = event.target.closest("[data-my-clue]");
    if (clueEl) {
      const id = clueEl.dataset.myClue;
      selectedClue = selectedClue === id ? null : id;
      render();
      return;
    }
    const group = event.target.closest("[data-my-group]");
    if (group) {
      handleGroupPick(Number(group.dataset.myGroup));
      return;
    }
    if (!event.target.closest("button, a, input, select, details, summary") && clearSelection()) render();
  });

  surface.addEventListener("keydown", event => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const group = event.target.closest("[data-my-group]");
    if (!group || event.target.closest("button")) return;
    event.preventDefault();
    handleGroupPick(Number(group.dataset.myGroup));
  });

  /* ------------------------------------------------------------------ *
   * Lightbox and tooltip
   * ------------------------------------------------------------------ */

  function openLightbox(id) {
    returnFocus = document.activeElement;
    if (!lightbox) {
      lightbox = document.createElement("dialog");
      lightbox.className = "mysterium-lightbox";
      lightbox.addEventListener("click", event => {
        if (event.target === lightbox || event.target.closest("[data-my-close]")) lightbox.close();
      });
      lightbox.addEventListener("close", () => {
        if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
      });
      document.body.appendChild(lightbox);
    }
    lightbox.innerHTML = `<div class="mysterium-lightbox-bar"><span>Vision card</span>`
      + `<button type="button" class="mysterium-btn is-secondary" data-my-close="1">Close</button></div>`
      + `<img src="${esc(visionUrl(id))}" alt="">`;
    if (!lightbox.open) lightbox.showModal();
  }

  function hideTip() {
    clearTimeout(tipTimer);
    if (tooltip) tooltip.hidden = true;
  }

  function showTip(text, anchor) {
    if (!tooltip || !text) return;
    const box = anchor.getBoundingClientRect();
    tooltip.textContent = text;
    tooltip.hidden = false;
    const width = tooltip.offsetWidth;
    const height = tooltip.offsetHeight;
    const left = Math.min(Math.max(6, box.left + box.width / 2 - width / 2), window.innerWidth - width - 6);
    const above = box.top - height - 8;
    const top = above >= 6 ? above : Math.min(window.innerHeight - height - 6, box.bottom + 8);
    tooltip.style.left = `${Math.round(left)}px`;
    tooltip.style.top = `${Math.round(top)}px`;
  }

  surface.addEventListener("pointerover", event => {
    if (event.pointerType !== "mouse") return;
    const el = event.target.closest("[data-mysterum-tip]");
    if (el) showTip(el.dataset.mysterumTip, el);
  });
  surface.addEventListener("pointerout", event => {
    if (event.pointerType === "mouse") hideTip();
  });
  surface.addEventListener("click", event => {
    const el = event.target.closest("[data-mysterum-tip]");
    if (!el || el.dataset.myClue) return;
    showTip(el.dataset.mysterumTip, el);
    clearTimeout(tipTimer);
    tipTimer = setTimeout(hideTip, 3000);
  });
  window.addEventListener("resize", hideTip);
  window.addEventListener("blur", hideTip);
  document.addEventListener("scroll", hideTip, true);

  /* ------------------------------------------------------------------ *
   * Help, Explain and Hint
   * ------------------------------------------------------------------ */

  const MYSTERIUM_HELP_CONFIG = {
    gameId: GAME_ID,
    title: { zh: "诡秘豪宅 · Mysterium", en: "Mysterium" },
    basic: {
      win: {
        zh: "这是一款合作推理游戏。一名鬼魂（👻）不能说话，只能用幻象卡（🌙）提示灵媒（🔮）。七个小时内所有灵媒都找齐自己的嫌疑人、地点和凶器，再一起投票指认真凶，全员才算赢。",
        en: "This is a cooperative deduction game. A silent ghost (👻) guides the psychics (🔮) with vision cards (🌙) only. Everyone wins when every psychic finds their suspect, location and weapon within seven hours and the group then votes for the true culprit."
      },
      turn: {
        zh: "每个小时鬼魂给每位还没完成的灵媒发一到四张幻象卡。灵媒在当前类别的候选卡里选一张，Lock guess 锁定后本小时结算，猜对就进入下一类。",
        en: "Each hour the ghost gives one to four vision cards to every psychic who is still searching. A psychic picks one card from their current category and presses Lock guess, then the hour resolves and a correct guess moves them to the next category."
      },
      key: {
        zh: "幻象卡是超现实的图画，答案没有标准读法。灵媒要一起讨论画面里反复出现的东西和气氛，鬼魂则要想办法让目标卡和同类的其他卡区分开。",
        en: "Vision cards are surreal pictures with no single correct reading. Psychics talk about recurring objects and mood, and the ghost tries to make the target card stand apart from the other cards in the same category."
      }
    },
    sections: [
      {
        id: "start",
        label: { zh: "从哪里开始", en: "Where to start" },
        html: {
          zh: "<ol><li>房间设置里选鬼魂模式。真人鬼魂由第一席担任，需要三到七人。选 Agent 鬼魂（🤖）时不需要真人鬼魂，二到六位灵媒就能开局。</li><li>第一阶段共七个小时。候选卡分成嫌疑人（👤）、地点（🏛️）和凶器（🗡️）三行，每位灵媒要按这个顺序各找一张。</li><li>鬼魂发完幻象后，灵媒点选自己当前类别的候选卡并 Lock guess。所有灵媒锁定后进入回顾，全员点 Next Round 才进入下一个小时。</li><li>全部灵媒都找齐三张卡后进入第二阶段，鬼魂暗中指定一组真凶并发三张共享幻象卡，灵媒分三波投票。</li></ol>",
          en: "<ol><li>Pick the ghost mode in the room settings. A human ghost sits in the first seat and needs three to seven seats. With an Agent ghost (🤖) there is no human ghost and two to six psychics can start.</li><li>Phase one lasts seven hours. The clue cards are laid out in three rows for suspects (👤), locations (🏛️) and weapons (🗡️), and every psychic must find one of each in that order.</li><li>After the visions arrive, a psychic taps a card in their current category and presses Lock guess. When everyone has locked, the hour goes to review and continues only after all seats press Next Round.</li><li>Once every psychic has all three cards, phase two begins. The ghost secretly names one group as the culprit and sends three shared vision cards, and the psychics vote in three waves.</li></ol>"
        }
      },
      {
        id: "phase1",
        label: { zh: "第一阶段", en: "Phase one" },
        html: {
          zh: "<p>鬼魂（👻）手里始终有七张幻象卡（🌙）。每张手牌只能发给一位灵媒，每位灵媒每个小时只收一次。灵媒猜对后丢掉手头的幻象卡并前进一类，猜错则保留旧卡，下个小时鬼魂会追加新卡，所以拖得越久线索越多。</p><p>鬼魂可以在发牌时用乌鸦（🐦）弃掉任意数量的手牌并重抽。简单难度每小时一次，普通难度整局三次，困难难度整局一次。难度越高，桌面上的候选卡也越多。</p>",
          en: "<p>The ghost (👻) always holds seven vision cards (🌙). Each hand card can go to only one psychic, and each psychic receives one vision per hour. A correct guess discards that psychic's vision cards and moves them to the next category. A wrong guess keeps the old cards and the ghost adds more next hour, so clues pile up over time.</p><p>The ghost may spend a crow (🐦) to discard any number of hand cards and redraw. Easy allows one crow per hour, Normal three per game and Hard one per game. Higher difficulty also puts more cards on the table.</p>"
        }
      },
      {
        id: "tokens",
        label: { zh: "灵视等级", en: "Clairvoyancy" },
        html: {
          zh: "<p>三到六位灵媒（🔮）的对局里，每位灵媒有灵视指示物（🔮）。看到别人选定候选卡后，可以在他旁边放一枚同意（👍）或不同意（👎）的指示物，但不能放在自己的猜测上，也不能对同一个人放两枚。</p><p>结算时，猜对的灵媒会让同意的人前进一格，猜错的灵媒会让不同意的人前进一格。找齐第三张卡的灵媒按剩余小时数前进灵视等级。用过的指示物在第四个小时开始时全部归还。</p><p>灵视等级只影响第二阶段能看到几张共享幻象卡，所以它决定了投票时的信息量。</p>",
          en: "<p>With three to six psychics (🔮), each psychic gets clairvoyancy tokens (🔮). After another psychic places a guess you may put an agree (👍) or disagree (👎) token beside it. You cannot place one on your own guess or two on the same psychic.</p><p>When guesses resolve, an agree token on a correct guess or a disagree token on a wrong guess moves you one step on the clairvoyancy track. A psychic who finds their third card advances once for every hour still left. Spent tokens all return at the start of hour four.</p><p>Clairvoyancy matters only in phase two, where your level decides how many shared vision cards you see before voting.</p>"
        }
      },
      {
        id: "phase2",
        label: { zh: "第二阶段", en: "Phase two" },
        html: {
          zh: "<p>每位灵媒找齐的三张卡组成一组并编号。人少时系统会补上诱饵组，让投票不是二选一。</p><p>鬼魂暗中选一组作为真凶，再从手牌里选三张幻象卡分别指向真凶组的嫌疑人、地点和凶器。这三张卡会被洗混并分批公开。灵视等级较低的灵媒先看一张就投票，中等的看两张，最高的看三张。票数最多的组被指认，平票时由灵视等级最高的那一票决定。</p><p>指认正确全员获胜，指认错误或第七个小时结束时还有人没找齐三张卡，全员失败。</p>",
          en: "<p>The three cards found by each psychic form a numbered group. In small games the system adds decoy groups so the vote is not a coin flip.</p><p>The ghost secretly names one group as the culprit and picks three hand cards that point at that group's suspect, location and weapon. The three cards are shuffled and revealed in waves. Low level psychics vote after seeing one card, medium after two and high after all three. The group with the most votes is accused, and a tie is broken by the highest level voter.</p><p>A correct accusation wins the game for everyone. A wrong accusation, or a psychic still missing cards when the seventh hour ends, loses it for everyone.</p>"
        }
      },
      {
        id: "online",
        label: { zh: "线上适配", en: "Online notes" },
        html: {
          zh: "<p>本版一席对应一位灵媒，没有实现实体规则里两人或三人局一人操控两位灵媒的变体，人少时改用诱饵组。</p><p>实体规则用沙漏计时，这里改成所有人锁定后才结算，没有倒计时。实体规则里鬼魂每发一位灵媒就补一次手牌，这里改为每个小时开始时补满七张，方便 Agent 鬼魂一次决定整轮；中途手牌发空会立刻补满，牌堆也空了就不再发牌，直接进入解读。</p><p>鬼魂的分配表、手牌和真凶组在揭晓前只发给鬼魂自己。灵媒的幻象卡和猜测是公开的，方便一起讨论。</p>",
          en: "<p>One seat is one psychic here. The tabletop variant where one player controls two psychics in two or three player games is not used, and small games use decoy groups instead.</p><p>The tabletop game uses a sand timer. Here an hour resolves only after every psychic has locked, so there is no countdown. The ghost refills the hand to seven at the start of each hour instead of after every single projection, which lets the Agent ghost decide a whole round in one step. A hand that runs empty mid-hour is topped up at once; if the deck is empty too, the hour goes straight to the guesses.</p><p>The ghost's assignment sheet, hand and culprit group stay private until revealed. Vision cards and guesses are public so psychics can discuss them.</p>"
        }
      }
    ]
  };

  const EXPLANATIONS = {
    hour: {
      zh: "小时（🕯️）：第一阶段共七个小时。这里的数字是当前小时和剩余小时数，剩余小时数也是找齐第三张卡时的灵视等级奖励。",
      en: "Hour (🕯️): phase one lasts seven hours. This shows the current hour and how many remain, and the hours left are also the clairvoyancy bonus for finding your third card."
    },
    stage: {
      zh: "阶段：当前进行到哪一步。鬼魂发幻象、灵媒解读、放置灵视指示物、小时回顾，再到第二阶段的投票。",
      en: "Stage: which step is running now, from the ghost sending visions to interpretation, tokens, hour review and finally the vote."
    },
    ghost: {
      zh: "鬼魂（👻）：知道每位灵媒的正确答案，只能用幻象卡提示，不能说话。真人鬼魂坐在第一席，Agent 鬼魂（🤖）由房间 Agent 担任。",
      en: "Ghost (👻): knows every psychic's answers and can only hint with vision cards. A human ghost sits in the first seat, and an Agent ghost (🤖) is played by the room Agent."
    },
    role: {
      zh: "你的身份：鬼魂要给灵媒发幻象卡，灵媒要根据幻象找自己的三张卡。",
      en: "Your role: the ghost sends visions, and a psychic interprets them to find their own three cards."
    },
    difficulty: {
      zh: "难度：决定每类候选卡的数量和乌鸦（🐦）次数。候选卡越多越难区分，乌鸦越少越考验鬼魂的选牌。",
      en: "Difficulty: sets how many cards are on the table and how many crows (🐦) the ghost gets. More cards are harder to tell apart and fewer crows give the ghost less room."
    },
    crow: {
      zh: "乌鸦（🐦）：鬼魂弃掉手牌并重抽的次数。简单每小时一次，普通整局三次，困难整局一次。",
      en: "Crows (🐦): how many times the ghost may discard hand cards and redraw. One per hour on Easy, three per game on Normal, one per game on Hard."
    },
    ghost_panel: {
      zh: "发幻象：先点一位灵媒，再点一到四张手牌，然后 Send。手牌上的数字是鬼魂自己的编号，一张手牌只能给一位灵媒。",
      en: "Send visions: pick a psychic, tap one to four hand cards, then press Send. The number on a hand card is only the ghost's own slot and each card can go to one psychic."
    },
    recipient: {
      zh: "灵媒：这一行写着灵媒当前要找的类别和目标卡，箭头右边就是鬼魂要暗示的那张卡。已发过的灵媒本小时不能再发。",
      en: "Psychic: this row shows the category the psychic is searching and the target card the ghost must hint at. A psychic who already received a vision this hour cannot receive another."
    },
    hand: {
      zh: "鬼魂手牌（🌙）：幻象卡。点击可以选中或取消，选中的卡会发给当前选中的灵媒，或者用乌鸦换掉。",
      en: "Ghost hand (🌙): vision cards. Tap to select or deselect, then send them to the chosen psychic or redraw them with a crow."
    },
    send: {
      zh: "Send：把选中的手牌发给选中的灵媒。每位灵媒每个小时只收一次，每次一到四张。",
      en: "Send: give the selected hand cards to the selected psychic. Each psychic receives one vision of one to four cards per hour."
    },
    discard: {
      zh: "乌鸦换牌（🐦）：弃掉选中的手牌并立刻补满。每次换牌消耗一枚乌鸦。",
      en: "Crow redraw (🐦): discard the selected hand cards and refill the hand at once. Each redraw spends one crow."
    },
    table: {
      zh: "候选卡（🔍）：三行分别是嫌疑人（👤）、地点（🏛️）和凶器（🗡️）。你当前要找的那一行会高亮，卡片下方的徽章表示谁已经选定或猜中它。",
      en: "Clue cards (🔍): three rows for suspects (👤), locations (🏛️) and weapons (🗡️). Your current row is highlighted, and a badge under a card shows who picked or solved it."
    },
    clue: {
      zh: "候选卡：鬼魂要你找的嫌疑人、地点或凶器都在这里。点击卡片会出现 Guess 和 Cancel，选择后还可以再换，直到你按下 Lock guess。",
      en: "Clue card: the suspects, locations and weapons you may choose from. Tapping a card shows Guess and Cancel, and you can change your mind until you press Lock guess."
    },
    guess: {
      zh: "猜测：把你当前类别的这张候选卡选作本小时的答案。锁定前可以改，猜错会保留你的幻象卡。",
      en: "Guess: pick this card in your current category as your answer for the hour. You can change it until you lock, and a wrong guess keeps your vision cards."
    },
    cancel: {
      zh: "Cancel：收起这次选择，不会发送任何动作。",
      en: "Cancel: close this choice without sending anything."
    },
    vision: {
      zh: "幻象卡（🌙）：鬼魂发来的图像线索。点击可以放大查看。画面里的物件、颜色和气氛都可能是提示，没有唯一标准答案。",
      en: "Vision card (🌙): a picture clue from the ghost. Tap to enlarge it. Objects, colours and mood can all matter, and there is no single correct reading."
    },
    my_visions: {
      zh: "我的幻象（🌙）：鬼魂发给你的所有幻象卡。猜对后旧卡会被清掉，猜错则会累积。",
      en: "My visions (🌙): every vision card the ghost has given you. They are cleared after a correct guess and pile up after a wrong one."
    },
    progress: {
      zh: "进度：每位灵媒要按嫌疑人、地点、凶器的顺序找三张卡。实心圆点表示已经找齐，空心表示还没到。",
      en: "Progress: each psychic must find three cards in the order suspect, location, weapon. A filled dot is a card already found."
    },
    lock: {
      zh: "Lock guess：锁定本小时的猜测，锁定后不能再改。所有人都锁定后才会结算。",
      en: "Lock guess: commit your guess for this hour. It cannot be changed afterwards, and the hour resolves once everyone has locked."
    },
    lock_tokens: {
      zh: "Done placing tokens：表示你放完了灵视指示物（🔮）。所有人都确认后才结算。",
      en: "Done placing tokens: confirm that you have finished placing clairvoyancy tokens (🔮). The hour resolves after everyone confirms."
    },
    tokens_stage: {
      zh: "灵视指示物阶段（🔮）：所有人的猜测已经锁定，现在只放同意（👍）或不同意（👎）的指示物。",
      en: "Token stage (🔮): every guess is locked, so now only agree (👍) and disagree (👎) tokens can be placed."
    },
    token: {
      zh: "灵视指示物（🔮）：预测另一位灵媒的猜测对不对。猜对时同意的人前进一格，猜错时不同意的人前进一格。不能再放在自己身上，也不能对同一个人放两枚。",
      en: "Clairvoyancy token (🔮): predict whether another psychic's guess is right. Agree moves you one step when the guess is correct, and disagree moves you when it is wrong. You cannot place one on yourself or two on the same psychic."
    },
    psychic: {
      zh: "灵媒（🔮）：每位灵媒都要找自己的三张卡。卡片里显示他们的幻象卡、当前猜测和收到的指示物。",
      en: "Psychic (🔮): every psychic is searching for their own three cards. This card shows their vision cards, current guess and the tokens placed on them."
    },
    round_result: {
      zh: "小时回顾：这一小时每位灵媒猜了什么、对不对，以及指示物有没有得分。看完后所有人点 Next Round 才继续。",
      en: "Hour review: what each psychic guessed this hour, whether it was right, and which tokens scored. Everyone presses Next Round before play continues."
    },
    next_round: {
      zh: "Next Round：确认看完本小时的结算。全员确认后进入下一个小时。",
      en: "Next Round: confirm that you have read the hour's result. Play continues once every seat confirms."
    },
    phase2: {
      zh: "嫌疑人列队（🕵️）：每位灵媒的三张卡组成一组并编号，人少时会补上诱饵组。投票就是指认哪一组是真凶。",
      en: "Suspect line-up (🕵️): each psychic's three cards form a numbered group, with decoy groups added in small games. Voting means naming which group is the culprit."
    },
    group: {
      zh: "组：三张卡分别是一个嫌疑人、一个地点和一个凶器。鬼魂会暗中选其中一组做真凶。",
      en: "Group: three cards made of a suspect, a location and a weapon. The ghost secretly names one group as the culprit."
    },
    shared_vision: {
      zh: "共享幻象（🌙）：鬼魂为真凶组准备的三张卡，会被洗混并分批公开。灵视等级越高，投票前能看到的张数越多。",
      en: "Shared vision (🌙): the three cards the ghost prepared for the culprit group. They are shuffled and revealed in waves, and higher clairvoyancy means more cards before voting."
    },
    vote: {
      zh: "投票（🗳️）：轮到你这一波时点一组再按 Vote。每人一票，票数最多的组被指认，平票由灵视等级最高的投票者决定。",
      en: "Vote (🗳️): when your wave comes, tap a group and press Vote. Each psychic has one vote, the group with the most votes is accused, and a tie is broken by the highest level voter."
    },
    culprit: {
      zh: "指认真凶：鬼魂选一组做真凶，再选三张手牌作为共享幻象。三张卡最好分别指向真凶组的嫌疑人、地点和凶器。",
      en: "Name the culprit: the ghost picks one group as the culprit and three hand cards as the shared vision. Ideally the three cards point at the culprit group's suspect, location and weapon."
    },
    tally: {
      zh: "计票结果：每组得到的票数、被指认的组和真正的凶手组。指认正确全员获胜。",
      en: "Tally: the votes for each group, the accused group and the real culprit. A correct accusation wins the game for everyone."
    },
    final: {
      zh: "终局回顾：胜负结果和每位灵媒真正的三张卡。所有人点 Confirm end 后才结束。",
      en: "Final review: the outcome and every psychic's real three cards. The game ends after everyone presses Confirm end."
    },
    confirm_end: {
      zh: "Confirm end：确认看完终局回顾。全员确认后游戏结束。",
      en: "Confirm end: confirm that you have read the final review. The game ends once everyone confirms."
    },
    log: {
      zh: "日志：按时间倒序列出最近发生的公开事件，可以展开或收起。",
      en: "Log: the latest public events in reverse order. Expand or collapse it as needed."
    }
  };

  function refreshDynamicExplanations() {
    if (!view) return;
    Object.values(view.clues || {}).forEach(card => {
      const category = categoryName(card.category);
      EXPLANATIONS[`clue:${card.id}`] = {
        zh: `${card.name?.zh || card.id}（${card.emoji}）：一张${category}候选卡。鬼魂会用幻象卡暗示它，候选卡越多越难区分。`,
        en: `${card.name?.en || card.id} (${card.emoji}): a ${category.toLowerCase()} card. The ghost hints at it with vision cards, and more cards on the table make it harder to tell apart.`
      };
    });
  }

  function hintItems(zh) {
    const v = view;
    const me = psychicById(v.you);
    const items = [];
    if (v.is_ghost) {
      if (v.stage === "ghost") {
        const waiting = v.psychics.filter(p => v.pending.includes(p.id) && !v.projected.includes(p.id));
        if (waiting.length) {
          items.push({
            title: zh ? `先给还没收到幻象的 ${waiting.length} 位灵媒各发至少一张卡` : `Send at least one card to each of the ${waiting.length} psychics still waiting`,
            reason: zh ? "每位灵媒每个小时只收一次幻象，全部发完才能进入解读阶段。" : "Each psychic receives one vision per hour and the round only moves on once everyone has one."
          });
        }
        items.push({
          title: zh ? "挑与目标卡最像、又不沾其他候选卡的幻象卡" : "Pick cards that fit the target and not the other candidates",
          reason: zh ? "灵媒要把目标卡和同类其他卡区分开，指向越集中越好。" : "Psychics must tell the target apart from the other cards in the same category, so a focused hint works best."
        });
        if ((v.crows_left || 0) > 0) {
          items.push({
            title: zh ? `手牌都不沾边时用乌鸦换牌（剩 ${v.crows_left} 次）` : `Spend a crow when nothing in hand fits (${v.crows_left} left)`,
            reason: zh ? "换牌后立刻补满七张，常常能换到更贴近目标的手牌。" : "A redraw refills the hand at once and often finds a closer match."
          });
        }
      } else if (v.stage === "culprit") {
        items.push({
          title: zh ? "选一组真凶，再选三张分别指向它的嫌疑人、地点和凶器的手牌" : "Pick one culprit group, then three cards pointing at its suspect, location and weapon",
          reason: zh ? "三张卡会被洗混并分批公开，灵媒只能靠画面内容对应到这三张卡上。" : "The three cards are shuffled and revealed in waves, so each picture should clearly belong to one of the three answers."
        });
      } else if (v.stage === "round_end") {
        items.push({
          title: zh ? "看完小时回顾后点 Next Round" : "Read the hour review, then press Next Round",
          reason: zh ? "全员确认后才会开始下一个小时。" : "Play continues only after every seat confirms."
        });
      }
      return items;
    }

    if (!me) return items;
    if (v.stage === "ghost") {
      items.push({
        title: zh ? "先翻看已有的幻象卡，找反复出现的物件和气氛" : "Look through the vision cards you already hold for recurring objects and mood",
        reason: zh ? "鬼魂发完幻象后才能猜测，提前看可以省下讨论时间。" : "Guessing starts once the ghost finishes sending, so reading early saves discussion time."
      });
    } else if (v.stage === "guessing" || v.stage === "tokens") {
      if (v.legal_actions.includes("guess") && !me.guess) {
        items.push({
          title: zh ? `在${categoryName(me.category)}一行里选一张最贴合幻象的卡` : `Pick the ${categoryName(me.category).toLowerCase()} card that best matches your visions`,
          reason: zh ? "幻象卡是图画线索，没有标准读法，选你觉得最像的那张再锁定。" : "Vision cards are picture clues with no single correct reading, so pick the closest match and lock it."
        });
      } else if (v.legal_actions.includes("lock")) {
        items.push({
          title: zh ? "确定了就点 Lock guess，拿不准可以先换一张卡" : "Press Lock guess when you are sure, or pick a different card first",
          reason: zh ? "锁定后本小时不能再改，所有人锁定后立即结算。" : "A locked guess cannot change and the hour resolves as soon as everyone has locked."
        });
      }
      if (v.legal_actions.includes("token") && me.tokens_left > 0) {
        items.push({
          title: zh ? "给其他灵媒的猜测放一枚同意或不同意的指示物" : "Place an agree or disagree token on another psychic's guess",
          reason: zh ? "预测正确会前进一格灵视等级，等级越高第二阶段越早看到共享幻象卡。" : "A correct prediction moves you one step on the clairvoyancy track, and a higher level shows more shared cards in phase two."
        });
      }
      if (v.stage === "tokens" && v.legal_actions.includes("lock_tokens")) {
        items.push({
          title: zh ? "放完指示物后点 Done placing tokens" : "Press Done placing tokens when you have finished",
          reason: zh ? "所有人确认后本小时才会结算。" : "The hour resolves after everyone confirms."
        });
      }
      if (v.hours_left <= 2 && !me.finished) {
        items.push({
          title: zh ? `只剩 ${v.hours_left} 个小时，优先把自己剩下的类别猜出来` : `Only ${v.hours_left} hour(s) left, so focus on your own remaining categories`,
          reason: zh ? "只要有一位灵媒没找齐三张卡，全员都会输。" : "If any psychic is missing a card at the end, everyone loses."
        });
      }
    } else if (v.stage === "round_end") {
      items.push({
        title: zh ? "看小时回顾，再点 Next Round" : "Read the hour review, then press Next Round",
        reason: zh ? "全员确认后才会开始下一个小时。" : "Play continues only after every seat confirms."
      });
    } else if (v.stage === "culprit") {
      items.push({
        title: zh ? "先对比各组的三张卡，等共享幻象公开" : "Compare the three cards in each group while the shared vision is prepared",
        reason: zh ? "鬼魂的三张卡会分批公开，轮到你的等级波次才能投票。" : "The ghost's three cards are revealed in waves and you vote when your band comes up."
      });
    } else if (v.stage === "vote") {
      if (v.legal_actions.includes("vote")) {
        items.push({
          title: zh ? "把已公开的共享幻象逐张对照各组，选最吻合的一组投票" : "Match each revealed shared card to the groups and vote for the closest fit",
          reason: zh ? "三张卡分别指向真凶组的嫌疑人、地点和凶器，画面里出现的东西就是线索。" : "The three cards point at the culprit group's suspect, location and weapon, so the objects in each picture are the clues."
        });
      } else {
        items.push({
          title: zh ? "等你的灵视等级波次再投票" : "Wait for your clairvoyancy band to vote",
          reason: zh ? "越晚投票能看到的共享幻象卡越多。" : "Later bands see more shared vision cards before voting."
        });
      }
    } else if (v.stage === "final_review") {
      items.push({
        title: zh ? "看终局回顾并点 Confirm end" : "Read the final review and press Confirm end",
        reason: zh ? "全员确认后游戏才结束。" : "The game ends after everyone confirms."
      });
    }
    return items;
  }

  function hintHtml(language) {
    const zh = language !== "en";
    if (!view) return `<p>${zh ? "游戏开始后这里会告诉你现在最该做什么。" : "Advice appears here once the game starts."}</p>`;
    const items = hintItems(zh);
    if (!items.length) {
      return `<p>${zh ? "现在没有需要你决定的事，先看看别人的动静。" : "Nothing needs your decision right now, so watch what the others do."}</p>`;
    }
    const role = view.is_ghost ? (zh ? "鬼魂" : "Ghost") : (zh ? "灵媒" : "Psychic");
    const summary = zh
      ? `你是${role}，现在是第 ${view.round} 小时（${pick(STAGES[view.stage])}）。按下面的顺序做。`
      : `You are the ${role.toLowerCase()} in hour ${view.round} (${pick(STAGES[view.stage])}). Do these in order.`;
    return `<p class="mysterium-hint-summary">${esc(summary)}</p>`
      + `<ol class="mysterium-hint-list">${items.map(item =>
        `<li><strong>${esc(item.title)}</strong><p>${esc(item.reason)}</p></li>`).join("")}</ol>`;
  }

  function initWidgets() {
    if (typeof window.obgCreateHelp === "function" && !helpWidget) {
      helpWidget = window.obgCreateHelp(MYSTERIUM_HELP_CONFIG);
    }
    if (typeof window.obgCreateExplain === "function" && !explainWidget) {
      explainWidget = window.obgCreateExplain({
        gameId: GAME_ID,
        root: () => surface,
        button: explainButton,
        bypass: ["dialog"],
        explanations: EXPLANATIONS
      });
    }
    if (typeof window.obgCreateHint === "function" && !hintWidget) {
      hintWidget = window.obgCreateHint({
        gameId: GAME_ID,
        button: hintButton,
        title: { zh: "诡秘豪宅 · 提示", en: "Mysterium · Hint" },
        onOpen: () => {
          explainWidget?.exit();
          hideTip();
        },
        render: language => hintHtml(language)
      });
    }
    hintButton?.addEventListener("click", () => {
      // obgCreateHint only tracks the button state; the game opens the dialog.
      explainWidget?.exit();
      hideTip();
      helpWidget?.close?.();
      hintWidget?.open();
    });
    helpButton?.addEventListener("click", () => {
      explainWidget?.exit();
      hideTip();
      hintWidget?.close?.();
      helpWidget?.open();
    });
    explainButton?.addEventListener("click", () => {
      hideTip();
      explainWidget?.toggle();
    });
  }

  /* ------------------------------------------------------------------ *
   * Room settings card: human or Agent ghost, plus difficulty
   * ------------------------------------------------------------------ */

  let configRoomId = null;
  let agentEnablePending = false;
  let agentEnableError = "";
  const roomState = () => (typeof currentRoomState === "undefined" ? null : currentRoomState);
  const selectedGhostMode = () => (ghostSelect?.value === "agent" ? "agent" : "human");
  const selectedDifficulty = () => (["easy", "normal", "hard"].includes(difficultySelect?.value) ? difficultySelect.value : "normal");

  function renderConfigHints(state = roomState()) {
    if (ghostHint) {
      const agent = state?.agent || null;
      let text = "The first seat is the human ghost and everyone else is a psychic (3–7 seats).";
      let showSettings = false;
      let ready = false;
      if (selectedGhostMode() === "agent" && state?.status === "lobby") {
        const local = Boolean(window.obgRoomAgent?.hasLocalConfig?.());
        if (agent?.enabled && agent.configured) {
          const seats = Array.isArray(state?.players) ? state.players.length : 0;
          if (seats > AGENT_MAX_SEATS) {
            text = `The Agent ghost seats at most ${AGENT_MAX_SEATS} psychics. Remove a seat before starting.`;
          } else {
            text = "Agent ready: 2–6 psychics can start without a human ghost. ✓";
            ready = true;
          }
        } else if (!local) {
          text = "Save your Agent settings under Settings → Agent first.";
          showSettings = true;
        } else if (!agent?.enabled) {
          text = agentEnableError || (agentEnablePending ? "Turning on the room Agent…" : "The room Agent must be on before you start.");
        } else {
          text = agentEnableError || "Sending your Agent settings to the room…";
        }
      } else if (selectedGhostMode() === "agent") {
        text = "This game is hosted by the Agent ghost.";
      }
      ghostHint.textContent = text;
      ghostHint.classList.toggle("is-ready", ready);
      if (agentSettingsBtn) agentSettingsBtn.hidden = !showSettings;
    }
    if (difficultyHint) difficultyHint.textContent = DIFFICULTY_HINTS[selectedDifficulty()];
  }

  function syncGhostAgent() {
    const api = window.obgRoomAgent;
    const state = roomState();
    agentEnableError = "";
    if (state?.status !== "lobby" || !api?.setEnabled) {
      renderConfigHints(state);
      return;
    }
    const wantsAgent = selectedGhostMode() === "agent";
    if (Boolean(state.agent?.enabled) === wantsAgent || agentEnablePending) {
      renderConfigHints(state);
      return;
    }
    agentEnablePending = true;
    renderConfigHints(state);
    api.setEnabled(wantsAgent).then(response => {
      agentEnablePending = false;
      agentEnableError = response?.ok ? "" : (response?.message || (wantsAgent ? "Could not turn on the Agent." : "Could not turn off the Agent."));
      renderConfigHints();
    });
  }

  function updateMysterumConfigUI(state = roomState()) {
    if (!configBox) return;
    const visible = state?.game_type === GAME_ID && state.status === "lobby";
    configBox.classList.toggle("hidden", !visible);
    configBox.setAttribute("aria-hidden", (!visible).toString());
    if (!visible) {
      configRoomId = null;
      return;
    }
    if (configRoomId !== state.room_id) {
      configRoomId = state.room_id;
      if (ghostSelect) ghostSelect.value = state.game_config?.ghost_mode === "agent" ? "agent" : "human";
      if (difficultySelect) difficultySelect.value = state.game_config?.difficulty || "normal";
    }
    renderConfigHints(state);
  }

  window.getMysterumConfig = () => ({ ghost_mode: selectedGhostMode(), difficulty: selectedDifficulty() });
  window.updateMysterumConfigUI = updateMysterumConfigUI;
  ghostSelect?.addEventListener("change", () => {
    if (typeof updateRoomActionButtons === "function") updateRoomActionButtons();
    syncGhostAgent();
  });
  difficultySelect?.addEventListener("change", () => renderConfigHints());
  agentSettingsBtn?.addEventListener("click", () => window.obgRoomAgent?.openSettings?.());
  const previousMysteriumAgentSettingsChanged = window.obgOnAgentSettingsChanged;
  window.obgOnAgentSettingsChanged = () => {
    if (typeof previousMysteriumAgentSettingsChanged === "function") previousMysteriumAgentSettingsChanged();
    if (selectedGhostMode() === "agent") syncGhostAgent();
    else renderConfigHints();
  };

  /* ------------------------------------------------------------------ *
   * Socket wiring
   * ------------------------------------------------------------------ */

  function clearState() {
    view = null;
    signature = null;
    selectedClue = null;
    handSelection = [];
    recipient = null;
    selectedGroup = null;
    culpritGroup = null;
    busy = false;
    clearTimeout(busyTimer);
    explainWidget?.exit();
    hideTip();
    if (lightbox?.open) lightbox.close();
    render();
  }

  window.renderMysterumGameState = data => {
    if (data?.view?.game_id !== GAME_ID) return;
    if (typeof currentGameType !== "undefined" && currentGameType !== GAME_ID) return;
    if (data.room_id && typeof currentRoomState !== "undefined" && currentRoomState?.room_id !== data.room_id) return;
    const next = `${data.room_id || ""}:${data.view.game_instance_id}:${data.view.you}`;
    if (view?.game_instance_id && view.game_instance_id !== data.view.game_instance_id) {
      selectedClue = null;
      handSelection = [];
      recipient = null;
      selectedGroup = null;
      culpritGroup = null;
      explainWidget?.exit();
      hideTip();
    }
    if (next !== signature || data.view.step !== view?.step) {
      busy = false;
      clearTimeout(busyTimer);
    }
    signature = next;
    view = data.view;
    if (recipient && !view.pending.includes(recipient)) recipient = null;
    const hand = view.ghost_view?.hand || [];
    handSelection = handSelection.filter(id => hand.includes(id));
    if (selectedClue && !view.legal_actions.includes("guess")) selectedClue = null;
    if (selectedGroup && !view.legal_actions.includes("vote")) selectedGroup = null;
    render();
  };

  window.showMysterumHeaderActions = visible => {
    if (header) header.style.display = visible ? "flex" : "none";
    if (!visible) clearState();
  };

  function syncRoom(state) {
    if (state?.game_type !== GAME_ID || state.status === "lobby") clearState();
    updateMysterumConfigUI(state);
  }

  function sync() {
    if (typeof socket === "undefined") return;
    socket.on("room:state", syncRoom);
    socket.on("system:error", () => {
      busy = false;
      clearTimeout(busyTimer);
      render();
    });
    socket.on("disconnect", () => {
      busy = false;
      clearTimeout(busyTimer);
      render();
    });
    socket.on("connect", render);
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && lastGameStatePayload?.game_type === GAME_ID) {
      window.renderMysterumGameState(lastGameStatePayload);
    }
  }

  document.addEventListener("obg:help-lang", () => {
    hideTip();
    render();
  });

  initWidgets();
  render();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", sync, { once: true });
  else sync();
})();
