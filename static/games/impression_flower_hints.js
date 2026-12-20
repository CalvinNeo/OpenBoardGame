// Impression Flower Hint ranking. Pure logic, no DOM: the game script passes the
// player's own view plus a little UI state and gets back bilingual advice.
//
//   window.impressionFlowerHintTools.build(view, context, lang)
//   lang is "zh" or "en"; English stays the default for direct callers.
(function (root) {
  "use strict";

  function build(view, context, lang) {
    const zh = lang === "zh";
    const tr = (chinese, english) => (zh ? chinese : english);
    const items = [];
    const item = (title, reason, score) => items.push({ title, reason, score });
    const caveat = tr(
      "提示只用你看得见的信息，不会偷看其他出题者的词。",
      "Hints only use what you can see. They never peek at another setter's hidden word."
    );
    const result = (summary) => {
      items.sort((first, second) => second.score - first.score);
      return { summary, items: items.slice(0, 4), caveat };
    };
    const ui = context || {};

    if (!view) {
      item(
        tr("在 Room Control 里准备并开始", "Ready up and press Start in Room Control"),
        tr("需要 3–6 名玩家，人不够可以先加机器人。", "It needs 3–6 players. Add a bot if a seat is empty."),
        100
      );
      return result(tr("游戏还没开始。", "The game has not started."));
    }

    const legal = Array.isArray(view.legal_actions) ? view.legal_actions : [];
    const can = (type) => legal.includes(type);
    const players = Array.isArray(view.players) ? view.players : [];
    const total = players.length;
    const phase = view.phase;
    const config = view.config || {};
    const points = config.score_mode === "fixed"
      ? Number(config.score_per_correct) || 1
      : Number(view.round) || 1;
    const nameOf = (playerId) => players.find((player) => player.player_id === playerId)?.name || "Guest";


    if (view.game_over || phase === "game_over" || phase === "final_review") {
      const readyCount = Array.isArray(view.final_ready) ? view.final_ready.length : 0;
      if (can("confirm_end")) {
        const waiting = Math.max(0, total - readyCount);
        item(
          tr("按 Confirm Results 确认成绩", "Press Confirm Results"),
          tr(
            `还差 ${waiting} 人确认。所有人都确认之后才会出现 Play Again。`,
            `${waiting} player(s) still have to confirm. Play Again appears only after everyone confirms.`
          ),
          100
        );
      }
      if (view.game_over) {
        item(
          tr("按 Play Again 再来一局", "Press Play Again for another game"),
          tr("所有人都看过成绩了，用同样的玩家重新开一局。", "Everyone has confirmed, so start a fresh game with the same players."),
          95
        );
      }
      if (!can("confirm_end") && !view.game_over) {
        const waiting = Math.max(0, total - readyCount);
        item(
          tr("等其他人确认成绩", "Wait for the others to confirm"),
          tr(
            `你已经确认了，还差 ${waiting} 人。所有人都确认之后才会出现 Play Again。`,
            `You are confirmed. ${waiting} player(s) still to go. Play Again appears only after everyone confirms.`
          ),
          100
        );
      }
      const leader = Array.isArray(view.score_breakdown) && view.score_breakdown.length ? view.score_breakdown[0] : null;
      const summary = leader
        ? tr(`终局结算：${leader.name} 以 ${leader.total} 分领先。`, `Final scores: ${leader.name} leads with ${leader.total}.`)
        : tr("终局结算：确认成绩后才能再来一局。", "Final scores: confirm them before playing again.");
      return result(summary);
    }

    if (phase === "round_end") {
      const readyCount = Array.isArray(view.round_ready) ? view.round_ready.length : 0;
      const me = players.find((player) => player.player_id === view.you);
      if (can("continue_game")) {
        item(
          tr("看完回顾，再按 Next Round", "Read the review, then press Next Round"),
          tr(
            `所有人都按下之后才会开始下一关（目前 ${readyCount}/${total}）。先看看哪张画被配对了。`,
            `The next round starts only after everyone presses it (${readyCount}/${total} so far). Check which drawings were matched first.`
          ),
          100
        );
      } else if ((me && me.ready) || (Array.isArray(view.round_ready) && view.round_ready.includes(view.you))) {
        item(
          tr("等其他人确认", "Wait for the others"),
          tr(
            `你已经确认了，还差 ${Math.max(0, total - readyCount)} 人。`,
            `You are confirmed. ${Math.max(0, total - readyCount)} player(s) still to go.`
          ),
          100
        );
      }
      if (config.allow_review_votes && can("review_vote")) {
        item(
          tr("给别人的画点 👍 或 👎", "Vote 👍 or 👎 on other drawings"),
          tr("每个赞给作者加 1 分，每个踩减 1 分，分数接近时能拉开差距。你不能评价自己的画。", "Each up vote adds 1 point to the author and each down vote removes 1, which breaks close finishes. You cannot vote on your own drawing."),
          70
        );
      }
      if (can("end_game")) {
        item(
          tr("想收工就按 End Game", "Press End Game only if the table is done"),
          tr("结束会直接进入终局结算，当前分数就是最终成绩。", "Ending goes straight to the final breakdown and keeps the current scores."),
          30
        );
      }
      return result(tr("本轮结算：先看回顾，再决定继续还是结束。", "Round results: review the drawings, then continue or end."));
    }


    if (phase === "guess") {
      const drawings = Array.isArray(view.drawings) ? view.drawings : [];
      const bank = Array.isArray(view.word_bank) ? view.word_bank : [];
      const assigned = ui.matches ? Object.keys(ui.matches).length : 0;
      const decoys = Math.max(0, bank.length - drawings.length);
      if (!can("submit_matches")) {
        item(
          tr(`看 ${nameOf(view.guesser_id)} 配对`, `Watch ${nameOf(view.guesser_id)} match`),
          tr("你的得分取决于猜题者有没有给你的画配上正确的词。", "Your points depend on whether the guesser picks your word for your drawing."),
          100
        );
        item(
          tr("记住干扰词", "Note the decoys"),
          tr(`词库有 ${bank.length} 个词，画只有 ${drawings.length} 张，所以有 ${decoys} 个词用不上。`, `The bank holds ${bank.length} words for ${drawings.length} drawings, so ${decoys} words must stay unused.`),
          60
        );
        return result(tr("配对阶段：等猜题者完成配对。", "Matching: the guesser is pairing words with drawings."));
      }
      const remaining = Math.max(0, drawings.length - assigned);
      if (remaining > 0) {
        item(
          tr("先配最有把握的那张", "Pair the drawing you are surest about first"),
          tr(
            `每个词只能用一次，先定下最确定的一对，剩下的选择就少一个。还有 ${remaining} 张画没配词。`,
            `Each word can be used once, so a confident pair rules a word out for the rest. ${remaining} drawing(s) still need a word.`
          ),
          100
        );
      } else {
        item(
          tr("检查一遍再按 Submit Matches", "Recheck, then press Submit Matches"),
          tr("每张画都有词了。点画上的词可以退回词库重配，确认无误后再提交。", "Every drawing has a word. Tap a word on a drawing to send it back, then submit once you are happy."),
          100
        );
      }
      item(
        tr("把作者当成线索", "Use the author as a clue"),
        tr("猜题阶段作者是公开的。想想每位出题者爱用哪些形状，以及他会避开哪些词。", "Authors are public during matching. Think about which shapes each setter favours and which words they would avoid."),
        80
      );
      item(
        tr("记住有干扰词", "Remember the decoys"),
        tr(`词库有 ${bank.length} 个词，画只有 ${drawings.length} 张，一定有 ${decoys} 个词用不上。`, `The bank holds ${bank.length} words for ${drawings.length} drawings, so ${decoys} words must stay unused.`),
        60
      );
      return result(tr(`你是猜题者：把词配到画上（已配 ${assigned}/${drawings.length}）。`, `You are the guesser: pair words with drawings (${assigned}/${drawings.length} paired).`));
    }

    // phase === "draw"
    if (view.you === view.guesser_id) {
      item(
        tr("观察每位出题者的用色和形状", "Watch each setter's shapes and colours"),
        tr("等所有人都交稿后你要把词配到画上。作者是公开的，现在记住谁爱怎么画会很有用。", "Once everyone submits you pair words with the pictures. Authors are public, so noticing who draws what helps now."),
        100
      );
      item(
        tr("先看词库", "Read the word bank early"),
        tr("词库里有 2 个干扰词，提前想好哪些词最不可能被画出来。", "Two words in the bank are decoys. Decide early which ones are unlikely to have been drawn."),
        70
      );
      return result(tr("你是这一轮的猜题者，这一轮不用画画。", "You are the guesser this round, so you do not draw."));
    }


    if (!can("submit_drawing")) {
      item(
        tr("等其他人交稿", "Wait for the other setters"),
        tr("你的画已经交上去了。所有人交完之后会进入配对阶段。", "Your drawing is in. Matching starts once every setter has submitted."),
        100
      );
      return result(tr("你的画已经提交。", "Your drawing is submitted."));
    }

    const word = view.prompt_word || "";
    const stampsLeft = Number.isFinite(ui.stampsLeft) ? ui.stampsLeft : Number(view.stamps_this_round) || 0;
    const stampsMax = Number.isFinite(ui.stampsMax) ? ui.stampsMax : stampsLeft;
    if (stampsLeft <= 0) {
      item(
        tr("按 Submit Drawing 交稿", "Press Submit Drawing"),
        tr("印章已经用完。只有当最后一枚明显帮了倒忙，才先按 Undo 撤回再改。", "You have used every stamp. Undo only if the last stamp clearly hurt the picture."),
        100
      );
    } else {
      item(
        tr(`先盖出「${word}」最显眼的外形`, `Lead with the outline that says "${word}"`),
        tr(
          `猜对一张，猜题者和作者各得 ${points} 分。先定大轮廓再补细节，比把印章平均撒开更容易被认出来。`,
          `A correct match pays both the guesser and you ${points} point(s). Fix the big outline first and add detail second; scattered stamps read as noise.`
        ),
        100
      );
      item(
        tr("用 Mask（🧻）挖掉印章的一部分", "Cut a stamp with Mask (🧻)"),
        tr("整块印章太直白时，用废纸遮罩只留边缘或一角。遮罩会作用在选中的印章或下一枚印章上。", "When a whole shape is too literal, mask it down to an edge or a corner. The mask applies to the selected stamp or the next one."),
        80
      );
      item(
        tr("按住更久，颜色更实", "Hold longer for a darker stamp"),
        tr("轻点一下是浅色，适合背景和远处；按住半秒是最浓的颜色，留给主体。", "A quick tap leaves a pale stamp for backgrounds; half a second gives full colour for the parts that matter."),
        60
      );
      if (stampsLeft === 1) {
        item(
          tr("最后一枚留给最关键的细节", "Save the last stamp for the telling detail"),
          tr("只剩 1 枚。词库里有 2 个干扰词，用它画出和干扰词不同的那一处。", "Only 1 stamp left. Two words in the bank are decoys, so use it on the detail that separates your word from them."),
          70
        );
      }
    }
    return result(
      tr(`你是出题者：用印章画出「${word}」，还剩 ${stampsLeft}/${stampsMax} 枚印章。`, `You are a setter: stamp a picture of "${word}". ${stampsLeft} of ${stampsMax} stamps left.`)
    );
  }

  root.impressionFlowerHintTools = { build };
  if (typeof module !== "undefined" && module.exports) module.exports = { build };
})(typeof window !== "undefined" ? window : globalThis);
