(function () {
  "use strict";
  const GAME_ID = "tower_tongues";
  const PREFIX = "towerTongues";
  const ATTR = "data-tt-explain";
  const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ESCAPES[ch]);
  const lang = () => (typeof window.obgHelpLang === "function" && window.obgHelpLang() === "en" ? "en" : "zh");
  const tx = (pair) => {
    if (pair == null) return "";
    if (typeof pair === "string") return pair;
    return pair[lang()] ?? pair.zh ?? pair.en ?? "";
  };

  const LEGEND = {
    noun: { zh: "无标记", en: "no mark" },
    verb: { zh: "下方横杠", en: "bar below" },
    place: { zh: "外框", en: "box" },
    person: { zh: "左上圆点", en: "dot, top left" },
    func: { zh: "右上小圈", en: "ring, top right" },
    num: { zh: "竖画数量", en: "stroke count" }
  };
  const GATE_TITLES = ["Choose the translation", "Fill the missing word", "Write the reply"];

  const HELP = {
    gameId: GAME_ID,
    compact: true,
    title: { zh: "塔语", en: "Tower Tongues" },
    basic: {
      win: {
        zh: "拼对最后的回信就算打开这一层塔。结算按确认的字数、失误次数和提示次数计分。",
        en: "Solve the final reply to open this floor of the tower. Scoring counts confirmed glyphs, misses and hints used."
      },
      turn: {
        zh: "没有回合。随时读残卷、给字配词、整页验证、回答翻译关。",
        en: "There are no turns. Read fragments, match words to glyphs, verify whole pages and answer the translation gates whenever you like."
      },
      key: {
        zh: "形状相同的字属于同一个词族，词缀标记代表词类，逐词注疏按位置对齐。",
        en: "Glyphs that share a shape belong to one word family, affix marks show the word class, and glosses line up word by word."
      }
    },
    sections: [
      {
        id: "read",
        label: { zh: "读残卷", en: "Reading" },
        html: {
          zh: "<p>每段残卷是一行字形加一行逐词注疏，注疏和字形按位置一一对齐，所以语序和否定词的位置直接看得出来。部分注疏开局就给出，其余显示问号。</p><p>点任意一个字，词典会定位到它。读过的残卷会记下每个字出现的次数。</p>",
          en: "<p>Each fragment is one line of script above one line of word-by-word gloss. The two lines are aligned by position, so word order and the position of the negator are visible. Some glosses are given at the start, the rest show a question mark.</p><p>Click any glyph to locate it in the lexicon. Reading a fragment counts how often you have seen each glyph.</p>"
        }
      },
      {
        id: "lexicon",
        label: { zh: "词典与验证", en: "Lexicon and verification" },
        html: {
          zh: "<p>词典每页四个字。先点一个字，再点词库里的一个词完成配对，还可以写一句只有自己看得到的备注。</p><p>这一页的四个字都在足够多的已读残卷里出现过时，才能整页验证。验证只告诉你对了几个，四个字全对才确认。失败后这一页会锁定，换读一段别的残卷才能再验。</p>",
          en: "<p>The lexicon holds four glyphs per page. Click a glyph, then click a word in the bank to match it, and add a private memo if you like.</p><p>A page can be verified once all four glyphs appear in enough fragments you have read. Verification only tells you how many are right, and all four must be right to confirm. After a miss the page locks until you read a different fragment.</p>"
        }
      },
      {
        id: "clues",
        label: { zh: "五种线索", en: "Five clues" },
        html: {
          zh: "<ul><li>形状相同的字属于同一个词族，认识一个就能带出一串。</li><li>词缀标记说明词类，动词下方有横杠，地点有方框，人物左上有点，虚词右上有小圈。</li><li>同一个字在不同残卷里出现，前后已注的词不同，可以交叉定位。</li><li>句首的虚词是主语，紧挨在动词前面的虚词是否定词。</li><li>数词的竖画数量就是数目。</li></ul>",
          en: "<ul><li>Glyphs with the same shape belong to one word family, so learning one word unlocks its relatives.</li><li>Affix marks show the word class, a bar below for verbs, a box for places, a dot for persons, a small ring for function words.</li><li>The same glyph appears in several fragments with different known neighbours, so you can cross-check it.</li><li>A function word at the start is the subject, and one right before a verb is the negator.</li><li>A numeral shows its value as the number of strokes.</li></ul>"
        }
      },
      {
        id: "gates",
        label: { zh: "翻译关", en: "Gates" },
        html: {
          zh: "<p>三道翻译关按顺序解锁，解锁条件是确认足够的字，并且读懂铭文里用到的每个字。</p><ul><li>选译，从四个译文里选一个，干扰项会在主语、否定或数词上做手脚。</li><li>补词，译文缺一个词，点出铭文里对应的字。</li><li>回信，按正确语序用字库拼出整句话，这是你第一次用这门语言写字。</li></ul>",
          en: "<p>Three gates unlock in order once you have confirmed enough glyphs and can read every glyph in the inscription.</p><ul><li>Choose, pick the correct translation out of four, where the wrong ones tweak the subject, the negation or the numeral.</li><li>Fill, the translation misses one word, so click the glyph that belongs in the blank.</li><li>Reply, tap glyphs in the right word order to write the whole sentence, your first time writing in the language.</li></ul>"
        }
      },
      {
        id: "modes",
        label: { zh: "多人与计分", en: "Players and scoring" },
        html: {
          zh: "<p>一人是独行，两到四人是同行。同行时残卷和翻译关全队共用，词典各自私有。开局配置里可以打开共享已确认的字，一人确认全队可见。</p><p>计分是每确认一个字 2 分，验证失败扣 1 分，提示按级别扣 1 到 3 分，翻译关首次答对 3 分，拼对回信 10 分。</p>",
          en: "<p>One player is solo, two to four play together. In a shared game the fragments and gates are common while each lexicon stays private. The room settings can share confirmed glyphs so one player's confirmation is visible to everyone.</p><p>Scoring gives 2 points per confirmed glyph, minus 1 per failed verification, minus 1 to 3 per hint, plus 3 for a gate solved on the first try, plus 10 for the final reply.</p>"
        }
      }
    ]
  };

  const EXPLAIN = {
    status: {
      zh: "已确认的字数除以本局总字数。确认的字会在所有残卷里自动显示译文。",
      en: "Confirmed glyphs over the total for this floor. Confirmed glyphs auto-translate in every fragment."
    },
    score: {
      zh: "你的分数。每确认一个字 2 分，验证失败扣 1 分，提示扣 1 到 3 分，翻译关首次答对 3 分，拼对回信 10 分。",
      en: "Your score. 2 per confirmed glyph, minus 1 per failed verification, minus 1 to 3 per hint, plus 3 for a gate solved first try, plus 10 for the final reply."
    },
    tabs: { zh: "在残卷和翻译关之间切换。", en: "Switch between fragments and translation gates." },
    reader: {
      zh: "残卷阅读区。上排是字形，下排是逐词注疏，按位置一一对齐。",
      en: "Fragment reader. The top row is the script, the bottom row is the word-by-word gloss, aligned by position."
    },
    fragment_tab: {
      zh: "残卷页签。带圆点的是没读过的，带锁的残卷要通过翻译关才解锁。",
      en: "Fragment tab. A dot marks an unread fragment, a lock marks one that opens after a gate."
    },
    token: {
      zh: "一个字形。点击会在词典里定位它。词缀标记说明词类，形状说明词族。",
      en: "One glyph. Click to locate it in the lexicon. The affix mark shows its word class, the shape shows its family."
    },
    gloss: {
      zh: "这个位置的注疏。蓝色是开局给的注疏，绿色是你已确认的，灰色问号是还没认出来的。",
      en: "The gloss for this slot. Blue is a given gloss, green is one you confirmed, grey is still unknown."
    },
    lexicon: {
      zh: "词典。每页四个字，给每个字从词库里选一个词，整页一起验证。",
      en: "Lexicon. Each page holds four glyphs. Pick a word for each from the bank, then verify the whole page."
    },
    page: {
      zh: "词典页。这一页的四个字都在足够多的已读残卷里出现过，才能验证。",
      en: "Lexicon page. All four glyphs must appear in enough read fragments before the page can be verified."
    },
    entry: {
      zh: "词典条目，包含字形、词类、出现次数和当前配的词。点击选中它，再点词库里的词完成配对。",
      en: "Lexicon entry with the glyph, word class, sightings and the current match. Click to select it, then click a bank word."
    },
    category: {
      zh: "词类标记。动词下方有横杠，地点有方框，人物左上有点，虚词右上有小圈，数词直接画竖。",
      en: "Word-class mark. Verbs have a bar below, places a box, persons a dot, function words a small ring, numerals are plain strokes."
    },
    bank: {
      zh: "词库。点一个词，把它配给当前选中的字。已经确认过的词会变灰。",
      en: "Word bank. Click a word to match it to the selected glyph. Confirmed words are dimmed."
    },
    verify: {
      zh: "整页验证。只告诉你对了几个，全对才确认。失败后要换读一段残卷才能再验。",
      en: "Verify the whole page. You only learn how many are right, and all four must be right to confirm. After a miss, read a different fragment before retrying."
    },
    memo: { zh: "私人备注，只有你自己看得到。", en: "Private memo, visible only to you." },
    gates: {
      zh: "三道翻译关，按顺序解锁，需要先确认足够的字。",
      en: "Three translation gates that unlock in order once enough glyphs are confirmed."
    },
    gate_choose: {
      zh: "选译。读懂铭文，从四个译文里选出正确的一个。",
      en: "Choose. Read the inscription and pick the correct translation."
    },
    gate_fill: {
      zh: "补词。译文缺了一个词，点铭文里对应的那个字。",
      en: "Fill. The translation has one word missing, so click the glyph that fills the blank."
    },
    gate_reply: {
      zh: "回信。按正确语序从字库里点出这句话，点已选的字可以撤回。",
      en: "Reply. Tap glyphs in the right word order to write the sentence, and tap a chosen glyph to remove it."
    },
    final: {
      zh: "终局结算，列出每位玩家的确认字数、失误、提示和得分。所有人确认后才能再来一局。",
      en: "Final breakdown of confirmed glyphs, misses, hints and score. Everyone must confirm before Play Again."
    },
    confirm_end: {
      zh: "确认结算。所有玩家都确认后，Room Control 才允许再来一局。",
      en: "Confirm the results. Play Again unlocks after every player confirms."
    },
    lexicon_toggle: {
      zh: "打开或收起词典。手机上词典会从右侧滑出。",
      en: "Open or collapse the lexicon. On phones it slides in from the right."
    },
    log: { zh: "行动记录，包含读残卷、验证、翻译关和提示。", en: "Move log with reading, verification, gates and hints." },
    legend: { zh: "词类标记图例。", en: "Legend of word-class marks." }
  };

  function init() {
    if (typeof window.obgCreateHelp !== "function" || typeof window.obgCreateExplain !== "function") return;
    const byId = (suffix) => document.getElementById(PREFIX + suffix);
    const panel = byId("Panel");
    if (!panel || panel.dataset.initialized) return;
    panel.dataset.initialized = "true";

    let view = null;
    let activeRoom = null;
    let tab = "read";
    let fragmentId = null;
    let pageIndex = 0;
    let selectedGlyph = null;
    let lexiconOpen = typeof window.matchMedia === "function" ? window.matchMedia("(min-width: 900px)").matches : true;
    const replyDraft = {};
    let busy = false;
    let requestTimer = null;
    let tooltipTimer = null;
    let toastTimer = null;
    let press = null;
    let moved = false;
    let shapeById = new Map();
    let bankById = new Map();

    const help = window.obgCreateHelp(HELP);
    const explain = window.obgCreateExplain({
      gameId: GAME_ID,
      attribute: ATTR,
      explanations: EXPLAIN,
      root: () => panel,
      button: byId("ExplainBtn"),
      bypass: ["#" + PREFIX + "HelpBtn", "#" + PREFIX + "ExplainBtn", "#" + PREFIX + "HintBtn"]
    });
    let hintWidget = null;

    const conceptText = (cid) => {
      const entry = bankById.get(cid);
      if (!entry) return "";
      return lang() === "en" ? entry.en : entry.zh;
    };

    function drawGlyph(info) {
      let body = "";
      if (info.cat === "num") {
        const count = info.strokes || 1;
        const start = 24 - (count - 1) * 5;
        for (let index = 0; index < count; index += 1) body += `<path d="M${start + index * 10} 14V40"/>`;
        if (info.ring) body += '<circle cx="24" cy="27" r="20"/>';
      } else {
        const shape = shapeById.get(info.shape);
        const paths = shape ? shape.paths : ["M24 8V40", "M8 24H40"];
        body = paths.map((d) => `<path d="${esc(d)}"/>`).join("");
      }
      let affix = "";
      if (info.cat === "verb") affix = '<path class="tt-affix" d="M8 50H40"/>';
      else if (info.cat === "place") affix = '<path class="tt-affix" d="M3 3H45V45H3Z"/>';
      else if (info.cat === "person") affix = '<circle class="tt-affix-fill" cx="7" cy="7" r="3.4"/>';
      else if (info.cat === "func") affix = '<circle class="tt-affix" cx="41" cy="7" r="3.6"/>';
      return `<svg class="tt-glyph" viewBox="0 0 48 54" aria-hidden="true" focusable="false">${body}${affix}</svg>`;
    }

    const glyphSVG = (gid) => drawGlyph((view && view.glyphs[gid]) || { cat: "noun", shape: 0 });

    function glyphTile(gid, options = {}) {
      const info = (view && view.glyphs[gid]) || { cat: "noun" };
      const label = info.known ? `${gid}: ${conceptText(info.known)}` : `${gid}: unknown`;
      const attrs = [
        `data-tt-glyph="${esc(gid)}"`,
        `data-tt-glyph-ctx="${options.ctx || "reader"}"`,
        `data-tt-explain="token"`,
        `aria-label="${esc(label)}"`
      ];
      if (options.gate) attrs.push(`data-tt-gate="${esc(options.gate)}"`);
      if (options.pressed) attrs.push('aria-pressed="true"');
      if (options.disabled) attrs.push("disabled");
      return `<button type="button" class="tt-tile ${options.cls || ""}" ${attrs.join(" ")}>${glyphSVG(gid)}</button>`;
    }

    function toast(message) {
      const node = byId("Toast");
      if (!node) return;
      node.textContent = message;
      node.classList.remove("hidden");
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => node.classList.add("hidden"), 3500);
    }

    function hideTip() {
      clearTimeout(tooltipTimer);
      const node = byId("Tooltip");
      if (node) node.classList.add("hidden");
    }

    function showTip(node) {
      hideTip();
      const tip = byId("Tooltip");
      if (!tip) return;
      tip.textContent = node.dataset.ttTip;
      tip.classList.remove("hidden");
      const rect = node.getBoundingClientRect();
      const box = tip.getBoundingClientRect();
      tip.style.left = `${Math.max(12, Math.min(window.innerWidth - box.width - 12, rect.left))}px`;
      tip.style.top = `${Math.max(12, Math.min(window.innerHeight - box.height - 12, rect.bottom + 6))}px`;
      tooltipTimer = setTimeout(hideTip, 3000);
    }

    function send(action) {
      if (busy || typeof socket === "undefined") return;
      busy = true;
      socket.emit("game:action", { action });
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { busy = false; render(); }, 6000);
      render();
    }

    function renderFragmentTabs() {
      return view.fragments.map((fragment, index) => {
        const cls = fragment.id === fragmentId ? "is-active" : "";
        const mark = !fragment.unlocked ? "🔒" : fragment.read ? "" : "●";
        return `<button type="button" class="tt-chip ${cls}" data-tt-fragment="${esc(fragment.id)}" data-tt-explain="fragment_tab" ${fragment.unlocked ? "" : "disabled"}>`
          + `<span class="tt-chip-num">${index + 1}</span><span>${esc(tx(fragment.title))}</span>`
          + (mark ? `<span class="tt-chip-mark">${mark}</span>` : "") + "</button>";
      }).join("");
    }

    function renderReader() {
      const fragment = view.fragments.find((item) => item.id === fragmentId) || view.fragments[0];
      if (!fragment) return "";
      const tokens = fragment.tokens.map((token) => {
        const text = token.gloss ? conceptText(token.gloss) : "?";
        const cls = token.given ? "is-given" : token.gloss ? "is-known" : "is-unknown";
        return `<div class="tt-token">${glyphTile(token.gid, { ctx: "reader" })}`
          + `<span class="tt-gloss ${cls}" data-tt-explain="gloss">${esc(text)}</span></div>`;
      }).join("");
      const remaining = fragment.tokens.filter((token) => !token.gloss).length;
      const sentence = fragment.sentence
        ? `<p class="tt-sentence">${esc(tx(fragment.sentence))}</p>`
        : `<p class="tt-sentence tt-muted">${remaining} glyph${remaining === 1 ? "" : "s"} still unknown here</p>`;
      return `<div class="tt-fragments" data-tt-explain="fragment_tab">${renderFragmentTabs()}</div>`
        + `<div class="tt-reader-head"><h3>${esc(tx(fragment.title))}</h3>`
        + `<span class="tt-reader-meta">${fragment.bonus ? "Bonus" : fragment.read ? "Read" : "New"}</span></div>`
        + `<div class="tt-token-row">${tokens}</div>${sentence}`;
    }

    function renderEntry(entry) {
      const selected = entry.gid === selectedGlyph;
      const assigned = entry.known || entry.given || entry.guess;
      const state = entry.known ? "known" : entry.given ? "given" : entry.guess ? "guess" : "none";
      const word = assigned ? conceptText(assigned) : "—";
      const seenOk = entry.seen >= entry.required;
      const tip = `Seen in ${entry.seen} of the ${entry.required} fragments needed to verify`;
      const canClear = Boolean(entry.guess) && !entry.known && !entry.given;
      return `<div class="tt-entry ${state} ${selected ? "is-selected" : ""}" data-tt-entry="${esc(entry.gid)}">`
        + `<button type="button" class="tt-entry-glyph" data-tt-glyph="${esc(entry.gid)}" data-tt-glyph-ctx="lexicon" data-tt-explain="entry" aria-pressed="${selected}" aria-label="${esc(entry.gid)}">${glyphSVG(entry.gid)}</button>`
        + '<div class="tt-entry-body"><div class="tt-entry-top">'
        + `<span data-tt-explain="category">${esc(tx(view.categories[entry.cat]))}</span>`
        + `<span class="tt-seen ${seenOk ? "is-ok" : ""}" data-tt-tip="${esc(tip)}" tabindex="0">${entry.seen}/${entry.required}</span>`
        + `</div><div class="tt-entry-word ${state}" data-tt-explain="gloss">${esc(word)}${entry.given && !entry.known ? " · given" : ""}</div>`
        + (entry.memo ? `<div class="tt-memo">${esc(entry.memo)}</div>` : "")
        + "</div>"
        + (canClear ? `<button type="button" class="tt-clear" data-tt-clear="${esc(entry.gid)}" aria-label="Clear ${esc(entry.gid)}">×</button>` : "")
        + "</div>";
    }

    function renderMemo() {
      if (!selectedGlyph) return "";
      let memo = "";
      view.pages.forEach((page) => {
        page.glyphs.forEach((entry) => { if (entry.gid === selectedGlyph) memo = entry.memo || ""; });
      });
      return '<div class="tt-memo-box" data-tt-explain="memo">'
        + `<label for="${PREFIX}Memo">Memo · ${esc(selectedGlyph)}</label>`
        + `<div class="tt-memo-row"><input id="${PREFIX}Memo" class="input-zoom-guard" type="text" maxlength="40" value="${esc(memo)}" autocomplete="off">`
        + '<button type="button" data-tt-memo-save>Save</button></div></div>';
    }

    function renderBank() {
      const groups = new Map();
      view.bank.forEach((word) => {
        if (!groups.has(word.cat)) groups.set(word.cat, []);
        groups.get(word.cat).push(word);
      });
      return Array.from(groups.entries()).map(([cat, words]) => {
        const chips = words.map((word) => {
          const primary = lang() === "en" ? word.en : word.zh;
          const secondary = lang() === "en" ? word.zh : word.en;
          return `<button type="button" class="tt-word ${word.used ? "is-used" : ""}" data-tt-word="${esc(word.id)}" data-tt-explain="bank" ${word.used ? "disabled" : ""}>`
            + (word.icon ? `<span aria-hidden="true">${esc(word.icon)}</span>` : "")
            + `<span>${esc(primary)}</span><small>${esc(secondary)}</small></button>`;
        }).join("");
        return `<div class="tt-bank-group"><h4>${esc(tx(view.categories[cat]))}</h4><div class="tt-bank-words">${chips}</div></div>`;
      }).join("");
    }

    function renderLegend() {
      const rows = Object.keys(LEGEND).map((cat) => {
        const sample = cat === "num" ? { cat, strokes: 3 } : { cat, shape: 0 };
        return `<div class="tt-legend-row">${drawGlyph(sample)}<span>${esc(tx(view.categories[cat]))}</span>`
          + `<span class="tt-muted">${esc(tx(LEGEND[cat]))}</span></div>`;
      }).join("");
      return `<details class="tt-legend" data-tt-explain="legend"><summary>Legend</summary>${rows}</details>`;
    }

    function renderLexicon() {
      if (!view.pages.length) return "";
      const page = view.pages[pageIndex] || view.pages[0];
      const unknown = page.glyphs.filter((entry) => !entry.known && !entry.given);
      const missingGuess = unknown.some((entry) => !entry.guess);
      const pages = view.pages.map((item, index) => {
        const cls = index === pageIndex ? "is-active" : "";
        return `<button type="button" class="${cls}" data-tt-page="${index}" data-tt-explain="page">${index + 1}${item.solved ? " ✓" : ""}</button>`;
      }).join("");
      const verifyLabel = page.solved ? "Page confirmed"
        : page.locked ? "Read a different fragment first"
        : !page.ready ? "Read more fragments"
        : missingGuess ? "Assign every unknown glyph"
        : "Verify page";
      const disabled = page.solved || page.locked || !page.ready || missingGuess || busy;
      const feedback = view.feedback && view.feedback.page === pageIndex
        ? `<span class="tt-feedback">${view.feedback.solved ? "Confirmed" : `${view.feedback.correct} / ${view.feedback.total} correct`}</span>`
        : "";
      return '<div class="tt-lex-head"><h3>Lexicon</h3><div class="tt-pages">' + pages + "</div>"
        + '<button type="button" class="tt-dock-close" data-tt-lexicon-close aria-label="Close lexicon">Close</button></div>'
        + `<div class="tt-entries">${page.glyphs.map(renderEntry).join("")}</div>`
        + `<div class="tt-verify-row"><button type="button" class="primary" data-tt-verify="${pageIndex}" data-tt-explain="verify" ${disabled ? "disabled" : ""}>${verifyLabel}</button>${feedback}</div>`
        + renderMemo()
        + `<div class="tt-bank" data-tt-explain="bank">${renderBank()}</div>`
        + renderLegend();
    }

    function gateReason(gate) {
      if (gate.solved || gate.unlocked) return "";
      if (!gate.order_ok) return "Solve the previous gate first.";
      if (gate.missing.length) return `Confirm ${gate.missing.length} more glyph${gate.missing.length === 1 ? "" : "s"} used in this inscription.`;
      const need = gate.threshold - view.progress.known;
      return need > 0 ? `Confirm ${need} more glyph${need === 1 ? "" : "s"} to unlock.` : "";
    }

    function renderGates() {
      return view.gates.map((gate, index) => {
        const status = gate.solved ? "solved" : gate.unlocked ? "open" : "locked";
        const reason = gateReason(gate);
        const missing = !gate.unlocked && gate.missing.length
          ? `<div class="tt-token-row">${gate.missing.slice(0, 12).map((gid) => glyphTile(gid, { ctx: "gate", disabled: true })).join("")}</div>`
          : "";
        let body = "";
        if (gate.kind === "choose") {
          const options = gate.options.map((option, optionIndex) =>
            `<button type="button" class="tt-option ${gate.answer === optionIndex ? "is-correct" : ""}" data-tt-option="${optionIndex}" data-tt-gate="${esc(gate.id)}" data-tt-explain="gate_choose" ${gate.solved || !gate.unlocked || busy ? "disabled" : ""}>${esc(tx(option))}</button>`).join("");
          body = `<div class="tt-token-row">${gate.glyphs.map((gid) => glyphTile(gid, { ctx: "gate" })).join("")}</div>`
            + `<div class="tt-options">${options}</div>`;
        } else if (gate.kind === "fill") {
          const tiles = gate.glyphs.map((gid) => glyphTile(gid, {
            ctx: "fill", gate: gate.id,
            cls: gate.answer_gid === gid ? "is-correct" : "",
            pressed: gate.answer_gid === gid,
            disabled: gate.solved || !gate.unlocked || busy
          })).join("");
          body = `<div class="tt-token-row">${tiles}</div><p class="tt-prompt">${esc(tx(gate.prompt))}</p>`;
        } else {
          const draft = replyDraft[gate.id] || [];
          const draftTiles = draft.length
            ? draft.map((gid, draftIndex) => `<button type="button" class="tt-tile" data-tt-draft="${draftIndex}" data-tt-draft-gate="${esc(gate.id)}" data-tt-explain="gate_reply" aria-label="Remove ${esc(gid)}">${glyphSVG(gid)}</button>`).join("")
            : '<span class="tt-muted">Tap glyphs below in word order</span>';
          const tiles = gate.tiles.map((gid) => `<button type="button" class="tt-tile" data-tt-tile="${esc(gid)}" data-tt-tile-gate="${esc(gate.id)}" data-tt-explain="gate_reply" ${gate.solved ? "disabled" : ""} aria-label="${esc(gid)}">${glyphSVG(gid)}</button>`).join("");
          body = `<p class="tt-prompt">${esc(tx(gate.prompt))}</p>`
            + `<div class="tt-draft" aria-label="Your reply">${draftTiles}</div>`
            + `<div class="tt-tiles">${tiles}</div>`
            + `<div class="tt-inline"><button type="button" class="primary" data-tt-send="${esc(gate.id)}" ${gate.solved || !gate.unlocked || !draft.length || busy ? "disabled" : ""}>Send reply</button>`
            + `<button type="button" data-tt-draft-clear="${esc(gate.id)}" ${draft.length ? "" : "disabled"}>Clear</button></div>`;
        }
        const gateFeedback = view.gate_feedback && view.gate_feedback.gate === gate.id
          ? `<p class="tt-gate-feedback ${view.gate_feedback.correct ? "is-good" : "is-bad"}">${view.gate_feedback.correct ? "Correct" : "Not quite, try again"}</p>`
          : "";
        return `<article class="tt-gate is-${status}" data-tt-explain="gates">`
          + `<header><h3>${index + 1}. ${GATE_TITLES[index] || "Gate"}</h3><span class="tt-gate-state">${status}</span></header>`
          + (reason ? `<p class="tt-gate-need">${esc(reason)}</p>` : "")
          + missing + body + gateFeedback + "</article>";
      }).join("");
    }

    function renderFinal() {
      if (!view.summary) return "";
      const cards = view.summary.map((row) => {
        const solved = row.gates.filter((gate) => gate.solved).length;
        const cells = [
          ["Confirmed", row.verified], ["Revealed", row.revealed], ["Misses", row.fails],
          ["Hints", row.hints], ["Gates", `${solved}/${row.gates.length}`], ["Score", row.score]
        ].map(([label, value]) => `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join("");
        return `<div class="tt-summary-card"><h4>${esc(row.name)}</h4><dl>${cells}</dl></div>`;
      }).join("");
      const ready = view.ready.includes(view.you);
      const action = view.game_over
        ? "<span>All results confirmed. Use Play Again in Room Control.</span>"
        : ready ? "<span>Waiting for the table…</span>"
        : `<button type="button" class="primary" data-tt-confirm-end data-tt-explain="confirm_end" ${busy ? "disabled" : ""}>Confirm final results</button>`;
      const solver = view.finish ? view.players.find((player) => player.player_id === view.finish.solved_by) : null;
      return `<h3>Floor complete${solver ? ` · ${esc(solver.name)} wrote the reply` : ""}</h3>${cards}<div class="tt-inline">${action}</div>`;
    }

    function logText(entry) {
      const who = entry.name || "Player";
      switch (entry.kind) {
        case "read": return `${who} read a new fragment`;
        case "verify_ok": return `${who} confirmed page ${entry.page + 1} (${entry.correct}/${entry.total})`;
        case "verify_fail": return `${who} missed page ${entry.page + 1} (${entry.correct}/${entry.total})`;
        case "gate_ok": return `${who} solved gate ${entry.gate}`;
        case "gate_fail": return `${who} missed gate ${entry.gate}`;
        case "hint": return `${who} took a level ${entry.level} hint`;
        case "confirm": return `${who} confirmed the results`;
        default: return `${who}: ${entry.kind}`;
      }
    }

    function hintMarkup(language) {
      const labels = language === "en"
        ? ["Where to look", "Which glyph to compare", "Reveal one glyph"]
        : ["该看哪里", "该对比哪个字", "直接揭示一个字"];
      const enabled = Boolean(view) && view.stage === "explore" && !busy;
      const buttons = [1, 2, 3].map((level) =>
        `<button type="button" data-tt-hint="${level}" ${enabled ? "" : "disabled"}>${labels[level - 1]} (−${level})</button>`).join("");
      const hint = view && view.hint;
      let body = `<p class="tt-muted">${language === "en" ? "Pick a level. Every hint costs points." : "选一个级别，提示会扣分。"}</p>`;
      if (hint) {
        body = `<p class="tt-hint-text">${esc(language === "en" ? hint.en : hint.zh)}</p>`;
        if (hint.glyphs && hint.glyphs.length) body += `<div class="tt-token-row">${hint.glyphs.map(glyphSVG).join("")}</div>`;
      }
      return `<div class="tt-hint"><div class="tt-inline">${buttons}</div>${body}</div>`;
    }

    function render() {
      if (!view) return;
      byId("Lobby").classList.add("hidden");
      byId("Table").classList.remove("hidden");
      if (!fragmentId || !view.fragments.some((item) => item.id === fragmentId && item.unlocked)) {
        const first = view.fragments.find((item) => item.unlocked) || view.fragments[0];
        fragmentId = first ? first.id : null;
      }
      if (pageIndex >= view.pages.length) pageIndex = 0;
      if (selectedGlyph && !view.glyphs[selectedGlyph]) selectedGlyph = null;
      byId("Progress").textContent = `Confirmed ${view.progress.known} / ${view.progress.total} · ${tx(view.pack.name)}`;
      const me = view.players.find((player) => player.player_id === view.you);
      byId("Score").textContent = me ? `Score ${me.score}` : "";
      panel.querySelectorAll("[data-tt-tab]").forEach((button) => {
        button.setAttribute("aria-selected", String(button.dataset.ttTab === tab));
      });
      byId("Reader").classList.toggle("hidden", tab !== "read");
      byId("Gates").classList.toggle("hidden", tab !== "gates");
      byId("Reader").innerHTML = renderReader();
      byId("Gates").innerHTML = renderGates();
      byId("Lexicon").innerHTML = renderLexicon();
      byId("Final").innerHTML = renderFinal();
      byId("Final").classList.toggle("hidden", !view.summary);
      byId("Log").innerHTML = view.log.slice(-24).map((entry) => `<p>${esc(logText(entry))}</p>`).join("") || "<p>No moves yet.</p>";
      byId("LogCount").textContent = view.log.length ? `(${view.log.length})` : "";
      const lexicon = byId("Lexicon");
      lexicon.classList.toggle("is-open", lexiconOpen);
      lexicon.classList.toggle("is-closed", !lexiconOpen);
      byId("Backdrop").classList.toggle("is-open", lexiconOpen);
      byId("LexiconToggle").setAttribute("aria-expanded", String(lexiconOpen));
      explain.refresh();
      if (hintWidget) hintWidget.refresh();
    }

    function renderState(data) {
      if (!data || data.game_type !== GAME_ID || !data.view) return;
      if (typeof currentRoomState !== "undefined" && currentRoomState && currentRoomState.room_id
          && currentRoomState.room_id !== data.room_id) return;
      activeRoom = data.room_id;
      view = data.view;
      busy = false;
      clearTimeout(requestTimer);
      hideTip();
      shapeById = new Map((view.shapes || []).map((shape) => [shape.id, shape]));
      bankById = new Map((view.bank || []).map((word) => [word.id, word]));
      render();
    }

    function syncConfigBox() {
      const box = document.getElementById(PREFIX + "ConfigBox");
      if (!box) return;
      const show = Boolean(typeof currentRoomState !== "undefined" && currentRoomState
        && typeof currentGameType !== "undefined" && currentGameType === GAME_ID
        && currentRoomState.status === "lobby");
      box.classList.toggle("hidden", !show);
      box.setAttribute("aria-hidden", String(!show));
    }

    function clearState() {
      view = null;
      fragmentId = null;
      pageIndex = 0;
      selectedGlyph = null;
      Object.keys(replyDraft).forEach((key) => { delete replyDraft[key]; });
      busy = false;
      clearTimeout(requestTimer);
      hideTip();
      help.close();
      explain.exit();
      if (hintWidget) hintWidget.close();
      byId("Lobby").classList.remove("hidden");
      byId("Table").classList.add("hidden");
    }

    function syncRoom(room) {
      const lobby = room && room.game_type === GAME_ID && room.status === "lobby";
      if (!room || room.game_type !== GAME_ID || lobby || activeRoom !== room.room_id) clearState();
      activeRoom = room && room.game_type === GAME_ID ? room.room_id : null;
      syncConfigBox();
    }

    function handleGlyph(button) {
      const gid = button.dataset.ttGlyph;
      const context = button.dataset.ttGlyphCtx;
      if (context === "fill") {
        send({ type: "answer_gate", gate: button.dataset.ttGate, token: gid });
        return;
      }
      if (context === "gate") return;
      selectedGlyph = gid;
      const page = view.pages.findIndex((item) => item.glyphs.some((entry) => entry.gid === gid));
      if (page >= 0) pageIndex = page;
      lexiconOpen = true;
      render();
      const node = panel.querySelector(`[data-tt-entry="${gid}"]`);
      if (node && typeof node.scrollIntoView === "function") node.scrollIntoView({ block: "nearest" });
    }

    function verifyPage() {
      const page = view.pages[pageIndex];
      const mapping = {};
      page.glyphs.forEach((entry) => {
        if (!entry.known && !entry.given) mapping[entry.gid] = entry.guess || "";
      });
      send({ type: "verify_page", page: pageIndex, mapping });
    }

    function saveMemo() {
      const input = byId("Memo");
      if (!input || !selectedGlyph) return;
      send({ type: "note", glyph: selectedGlyph, memo: input.value });
    }

    if (typeof window.obgCreateHint === "function") {
      hintWidget = window.obgCreateHint({
        gameId: GAME_ID,
        button: byId("HintBtn"),
        title: { zh: "提示", en: "Hint" },
        onOpen: () => { explain.exit(); help.close(); hideTip(); },
        render: (language) => hintMarkup(language),
        onClick: (event) => {
          const button = event.target.closest("[data-tt-hint]");
          if (button && !button.disabled) send({ type: "hint", level: Number(button.dataset.ttHint) });
        }
      });
    }

    panel.addEventListener("pointerdown", (event) => { press = { x: event.clientX, y: event.clientY }; moved = false; });
    panel.addEventListener("pointermove", (event) => {
      if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) moved = true;
    });
    panel.addEventListener("pointercancel", () => { moved = true; press = null; });
    panel.addEventListener("click", (event) => {
      if (moved) { moved = false; return; }
      const target = event.target;
      const fragmentButton = target.closest("[data-tt-fragment]");
      if (fragmentButton) {
        if (fragmentButton.disabled) return;
        fragmentId = fragmentButton.dataset.ttFragment;
        send({ type: "read_fragment", fragment: fragmentId });
        return;
      }
      const tabButton = target.closest("[data-tt-tab]");
      if (tabButton) { tab = tabButton.dataset.ttTab; render(); return; }
      const pageButton = target.closest("[data-tt-page]");
      if (pageButton) { pageIndex = Number(pageButton.dataset.ttPage); selectedGlyph = null; render(); return; }
      const glyphButton = target.closest("[data-tt-glyph]");
      if (glyphButton && !glyphButton.disabled) { handleGlyph(glyphButton); return; }
      const wordButton = target.closest("[data-tt-word]");
      if (wordButton && !wordButton.disabled) {
        if (!selectedGlyph) { toast("Select a glyph first"); return; }
        send({ type: "note", glyph: selectedGlyph, concept: wordButton.dataset.ttWord });
        return;
      }
      const clearButton = target.closest("[data-tt-clear]");
      if (clearButton) { send({ type: "note", glyph: clearButton.dataset.ttClear, concept: "" }); return; }
      const verifyButton = target.closest("[data-tt-verify]");
      if (verifyButton && !verifyButton.disabled) { verifyPage(); return; }
      const optionButton = target.closest("[data-tt-option]");
      if (optionButton && !optionButton.disabled) {
        send({ type: "answer_gate", gate: optionButton.dataset.ttGate, option: Number(optionButton.dataset.ttOption) });
        return;
      }
      const tileButton = target.closest("[data-tt-tile]");
      if (tileButton && !tileButton.disabled) {
        const gateId = tileButton.dataset.ttTileGate;
        const gate = view.gates.find((item) => item.id === gateId);
        const draft = (replyDraft[gateId] || []).concat(tileButton.dataset.ttTile);
        if (gate && draft.length <= gate.glyphs.length) replyDraft[gateId] = draft;
        render();
        return;
      }
      const draftButton = target.closest("[data-tt-draft]");
      if (draftButton) {
        const gateId = draftButton.dataset.ttDraftGate;
        const draft = (replyDraft[gateId] || []).slice();
        draft.splice(Number(draftButton.dataset.ttDraft), 1);
        replyDraft[gateId] = draft;
        render();
        return;
      }
      const draftClear = target.closest("[data-tt-draft-clear]");
      if (draftClear) { replyDraft[draftClear.dataset.ttDraftClear] = []; render(); return; }
      const sendButton = target.closest("[data-tt-send]");
      if (sendButton && !sendButton.disabled) {
        const gateId = sendButton.dataset.ttSend;
        const tokens = (replyDraft[gateId] || []).slice();
        replyDraft[gateId] = [];
        send({ type: "answer_gate", gate: gateId, tokens });
        return;
      }
      const memoButton = target.closest("[data-tt-memo-save]");
      if (memoButton) { saveMemo(); return; }
      const confirmButton = target.closest("[data-tt-confirm-end]");
      if (confirmButton && !confirmButton.disabled) { send({ type: "confirm_end" }); return; }
      const toggle = target.closest("[data-tt-lexicon-toggle]");
      if (toggle) { lexiconOpen = !lexiconOpen; render(); return; }
      if (target.closest("[data-tt-lexicon-close]")) { lexiconOpen = false; render(); return; }
      const tipNode = target.closest("[data-tt-tip]");
      if (tipNode && !tipNode.closest("button")) { showTip(tipNode); return; }
      if (!target.closest("button, summary, details, input, [data-tt-entry]") && selectedGlyph) {
        selectedGlyph = null;
        render();
      }
    });
    panel.addEventListener("pointerover", (event) => {
      const node = event.target.closest("[data-tt-tip]");
      if (event.pointerType === "mouse" && node && !node.closest("button")) showTip(node);
    });
    panel.addEventListener("pointerout", (event) => { if (event.target.closest("[data-tt-tip]")) hideTip(); });
    panel.addEventListener("focusin", (event) => { if (event.target.matches("[data-tt-tip]")) showTip(event.target); });
    panel.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && event.target.id === PREFIX + "Memo") { event.preventDefault(); saveMemo(); }
    });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      hideTip();
      if (selectedGlyph) { selectedGlyph = null; render(); }
    });
    document.addEventListener("obg:help-lang", () => { if (view) render(); });
    window.addEventListener("scroll", hideTip, true);
    window.addEventListener("resize", hideTip);

    byId("HelpBtn").addEventListener("click", () => help.open());
    byId("ExplainBtn").addEventListener("click", () => explain.toggle());
    const hintButton = byId("HintBtn");
    if (hintButton && hintWidget) hintButton.addEventListener("click", () => hintWidget.open());

    window.showTowerTonguesHeaderActions = (visible) => {
      const header = byId("HeaderActions");
      if (header) header.style.display = visible ? "flex" : "none";
      if (!visible) { help.close(); explain.exit(); if (hintWidget) hintWidget.close(); hideTip(); }
    };
    window.getTowerTonguesConfig = () => {
      const length = Number(byId("Length") && byId("Length").value);
      const difficulty = byId("Difficulty") && byId("Difficulty").value;
      return {
        pack: "potters",
        length: length === 12 ? 12 : 16,
        difficulty: ["easy", "standard", "hard"].includes(difficulty) ? difficulty : "standard",
        share_verified: Boolean(byId("Share") && byId("Share").checked)
      };
    };
    window.renderTowerTonguesGameState = renderState;

    if (typeof socket !== "undefined") {
      socket.on("room:state", syncRoom);
      socket.on("system:error", (payload) => {
        busy = false;
        clearTimeout(requestTimer);
        toast(typeof payload === "string" ? payload : (payload && payload.message) || "Action failed");
        render();
      });
      socket.on("connect", () => { if (view) render(); });
    }
    syncConfigBox();
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && lastGameStatePayload && lastGameStatePayload.game_type === GAME_ID) {
      renderState(lastGameStatePayload);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
