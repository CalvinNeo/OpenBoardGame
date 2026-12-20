(function (root) {
  "use strict";

  // Public-record statistics. Everything here comes from fields that every
  // player may see: finished quest records and revealed team ballots.
  function stats(view) {
    const table = {};
    view.players.forEach((player) => {
      table[player.player_id] = { fail: 0, ok: 0, approve: 0, reject: 0, badApprove: 0, goodReject: 0 };
    });
    const failed = new Set();
    (view.history || []).forEach((quest) => {
      quest.team.forEach((playerId) => {
        const row = table[playerId];
        if (!row) return;
        if (quest.result === "fail") row.fail += 1; else row.ok += 1;
      });
      if (quest.result === "fail") failed.add(quest.quest + ":" + quest.team.slice().sort().join(","));
    });
    (view.vote_history || []).forEach((vote) => {
      const key = vote.quest + ":" + vote.team.slice().sort().join(",");
      Object.entries(vote.ballots || {}).forEach(([playerId, choice]) => {
        const row = table[playerId];
        if (!row) return;
        if (choice === "approve") {
          row.approve += 1;
          if (vote.approved && failed.has(key)) row.badApprove += 1;
        } else {
          row.reject += 1;
          if (vote.approved && failed.has(key)) row.goodReject += 1;
        }
      });
    });
    return table;
  }

  // Higher means "more likely to be on the evil side" by public record alone.
  function suspicion(row) {
    return 2 * row.fail + row.badApprove - row.ok - row.goodReject;
  }

  function build(view, lang, options) {
    const zh = lang === "zh";
    const t = (en, cn) => (zh ? cn : en);
    const opts = options || {};
    const result = { summary: "", items: [], caveat: "" };
    const add = (kind, title, reason, next) => result.items.push({ kind, title, reason, next });

    if (opts.connected === false) {
      result.summary = t("Disconnected. The table may be out of date.", "连接已断开，牌桌可能不是最新状态。");
      add("reconnect", t("Reconnect first", "先重连"),
        t("Votes and quest cards submitted while offline are lost.", "离线期间提交的组队票和任务牌不会生效。"),
        t("Use Reconnect next to the game title.", "点击游戏标题旁的 Reconnect。"));
      return result;
    }
    if (!view) {
      result.summary = t("The game has not started.", "游戏还没开始。");
      add("lobby", t("Ready up in Room Control", "在 Room Control 准备"),
        t("Avalon needs 5 to 10 seats before the host can start.", "阿瓦隆需要 5 到 10 个席位才能开始。"),
        t("Press Ready, then let the host choose Start.", "先点 Ready，再由房主点 Start。"));
      return result;
    }
    const me = view.players.find((player) => player.player_id === view.you);
    if (!me) {
      result.summary = t("You are spectating.", "你正在旁观。");
      add("watch", t("Read the quest track", "查看任务进度"),
        t("You have no private role and cannot vote.", "你没有身份，也不能投票。"),
        t("Open the public log to follow proposals and results.", "展开公开日志查看组队与任务结果。"));
      return result;
    }

    const own = view.own || {};
    const info = own.night_info || [];
    const knownEvil = new Set(info.filter((entry) => entry.kind === "evil").map((entry) => entry.player_id));
    const teammates = new Set(info.filter((entry) => entry.kind === "teammate").map((entry) => entry.player_id));
    const candidates = info.filter((entry) => entry.kind === "merlin_candidate").map((entry) => entry.player_id);
    const loyalty = {};
    (own.lady_results || []).forEach((record) => { loyalty[record.target] = record.team; });
    const table = stats(view);
    const nameOf = (playerId) => view.players.find((player) => player.player_id === playerId)?.name || playerId;
    const listNames = (ids) => ids.map(nameOf).join(zh ? "、" : ", ");
    const questIndex = Math.min(view.quest_index, 4);
    const size = view.quest_sizes[questIndex];
    const needed = view.fails_required;
    const can = (kind) => view.legal_actions.includes(kind);
    const score = (playerId) => suspicion(table[playerId] || { fail: 0, ok: 0, badApprove: 0, goodReject: 0 });
    const bySeat = (a, b) => a.seat - b.seat;
    const goodSide = own.team === "good";

    result.summary = t(
      `Quest ${questIndex + 1}/5 · team of ${size} · ${needed} fail card(s) to fail · quests good ${view.successes} / evil ${view.fails}`,
      `第 ${questIndex + 1}/5 次任务 · 需 ${size} 人 · 需 ${needed} 张失败牌 · 任务比分 好人 ${view.successes} / 邪恶 ${view.fails}`);
    result.caveat = t(
      "Hint has no hidden information. It combines your own night knowledge with the public record only.",
      "Hint 不掌握任何隐藏身份，只根据你的夜晚信息和公开记录给出建议。");

    if (opts.pending) {
      add("waiting", t("Wait for the server", "等待服务端确认"),
        t("Your last submission is still being confirmed.", "你上一步操作还在确认中。"),
        t("Hint refreshes when the new state arrives.", "收到新状态后 Hint 会自动更新。"));
      return result;
    }

    if (view.phase === "setup") {
      const evil = { 5: 2, 6: 2, 7: 3, 8: 3, 9: 3, 10: 4 }[view.players.length] || 2;
      add("deal", t("Confirm the cast, then deal", "确认角色配置并发牌"),
        t(`This table has ${view.players.length - evil} good and ${evil} evil seats. Merlin and the Assassin are always in play and the remaining seats are filled automatically.`,
          `本局有 ${view.players.length - evil} 名好人和 ${evil} 名邪恶玩家。梅林和刺客必定在场，其余席位自动补齐。`),
        t("Seat 1 presses Deal Roles.", "由 1 号位点击 Deal Roles。"));
      add("roles", t("Keep Percival and Morgana together", "派西维尔和莫甘娜建议同时启用"),
        t("Percival without Morgana sees Merlin directly, which makes Merlin easy to find. Morgana is what makes Percival uncertain.",
          "没有莫甘娜时派西维尔能直接认出梅林，梅林很容易被刺杀。莫甘娜才能制造真假难辨。"),
        t("Tick Percival and Morgana before dealing.", "发牌前勾选派西维尔和莫甘娜。"));
      return result;
    }

    if (view.phase === "night") {
      add("ready", t("Read your role, then press Ready", "看清身份后点 Ready"),
        t("The first proposal starts only after every seat has confirmed.", "全部席位确认后才会进入第一次组队。"),
        t("Press Reveal in the private panel, then Ready.", "先点私密区的 Reveal，再点 Ready。"));
      if (own.role === "merlin") {
        add("merlin", t("Memorise the evil seats", "记住邪恶名单"),
          t(`You can see ${listNames([...knownEvil]) || "no one"}. Mordred is invisible to you. Naming evil players too early gets you assassinated.`,
            `你能看到 ${listNames([...knownEvil]) || "没有人"}。莫德雷德对你隐身。过早点名会让你被刺杀。`),
          t("Guide good players with indirect reasons.", "用间接理由引导好人，不要直接点名。"));
      } else if (own.role === "percival") {
        add("percival", t("Watch the Merlin candidates", "观察梅林候选"),
          t(`You saw ${listNames(candidates) || "nobody"}. One of them is Merlin and the other may be Morgana.`,
            `你看到的是 ${listNames(candidates) || "没有人"}，其中一位是梅林，另一位可能是莫甘娜。`),
          t("Protect whoever acts for good without exposing them.", "保护真正为好人出力的一方，但别把名字说死。"));
      } else if (own.team === "evil" && own.role !== "oberon") {
        add("evil", t("Know your teammates", "认准队友"),
          t(`Your teammates are ${listNames([...teammates]) || "unknown"}. Oberon is never shown to the evil team.`,
            `你的队友是 ${listNames([...teammates]) || "未知"}。奥伯伦不会出现在邪恶阵营的互认里。`),
          t("Avoid all rejecting together in the first quest.", "第一次任务不要全队一起投反对。"));
      } else if (own.role === "oberon") {
        add("oberon", t("You play alone", "你是孤狼"),
          t("You do not know your teammates and they do not know you.", "你不认识队友，队友也不认识你。"),
          t("Infer teammates from votes and failed quests.", "从投票和任务失败记录里推断队友。"));
      } else {
        add("servant", t("No night information", "你没有夜晚信息"),
          t("Your evidence is the vote record and quest results.", "你的依据是投票记录和任务结果。"),
          t("Open the public log and note who approves failed teams.", "展开公开日志，留意谁一直在同意失败队伍。"));
      }
      return result;
    }

    if (view.phase === "propose") {
      if (!can("propose")) {
        add("wait", t("Wait for the leader", "等待领袖组队"),
          t(`${nameOf(view.leader)} is choosing a team of ${size}.`, `${nameOf(view.leader)} 正在挑选 ${size} 名队员。`),
          t("Review how each seat voted in the public log.", "先在公开日志里回顾各席位的投票。"));
        return result;
      }
      const others = view.players.filter((player) => player.player_id !== view.you);
      if (goodSide) {
        const safe = view.players
          .filter((player) => !knownEvil.has(player.player_id) && loyalty[player.player_id] !== "evil")
          .sort((a, b) => score(a.player_id) - score(b.player_id) || bySeat(a, b));
        const picks = safe.slice(0, size).map((player) => player.player_id);
        add("propose", t(`Propose ${listNames(picks)}`, `建议队伍：${listNames(picks)}`),
          t("These seats have the cleanest public record and none of them is evil by your night knowledge.",
            "这些席位公开记录最干净，也不在你已知的邪恶名单里。"),
          t(`Select ${size} seats and press Propose team.`, `点选 ${size} 个座位后按 Propose team。`));
        if (own.role === "merlin") {
          add("mordred", t("Remember the blind spot", "留意梅林的盲区"),
            t("Mordred is hidden from you, so a clean-looking seat can still be evil.", "莫德雷德对你隐身，看起来干净的席位仍可能是邪恶玩家。"),
            t("Avoid explaining exactly how you chose the team.", "不要把选人理由说得太精确。"));
        } else {
          add("self", t("Including yourself is fine", "带上自己通常更可信"),
            t("A leader on their own team gives the table one more confirmed-safe member.", "领袖亲自上队能让队伍多一个确定的自己人。"),
            t("Click your own seat to add yourself.", "点击自己的座位即可加入队伍。"));
        }
      } else {
        const mates = others.filter((player) => teammates.has(player.player_id)).sort(bySeat);
        const filler = others.filter((player) => !teammates.has(player.player_id))
          .sort((a, b) => score(a.player_id) - score(b.player_id) || bySeat(a, b));
        const wantEvil = needed > 1 ? 2 : 1;
        const core = [view.you].concat(mates.slice(0, Math.max(0, wantEvil - 1)));
        const picks = core.concat(filler.map((player) => player.player_id)).slice(0, size);
        add("propose", t(`Propose ${listNames(picks)}`, `建议队伍：${listNames(picks)}`),
          t(`The quest needs ${needed} fail card(s). Putting one known teammate on the team keeps the option to fail it without exposing everyone.`,
            `本次任务需要 ${needed} 张失败牌。带上一名已知队友既能保留破坏的可能，又不会把邪恶阵营全暴露。`),
          t(`Select ${size} seats and press Propose team.`, `点选 ${size} 个座位后按 Propose team。`));
      }
      return result;
    }

    if (view.phase === "team_vote") {
      if (!can("vote")) {
        add("wait", t("Wait for the ballots", "等待投票"),
          t(`${view.submitted.length}/${view.players.length} votes are in. Choices stay hidden until everyone has voted.`,
            `已有 ${view.submitted.length}/${view.players.length} 人投票。全部提交前不会公开任何人的选择。`),
          t("Nothing to press right now.", "现在不用操作。"));
        return result;
      }
      const team = view.proposal || [];
      const lastWarning = view.vote_track >= 4;
      if (goodSide) {
        const evilOnTeam = team.filter((playerId) => knownEvil.has(playerId) || loyalty[playerId] === "evil");
        if (lastWarning) {
          add("approve", t("Approve this team", "同意这支队伍"),
            t("This is the fifth proposal of the quest. A rejection hands the whole game to evil.", "这是本次任务的第五次组队，再被否决邪恶阵营就直接获胜。"),
            t("Press Approve.", "点击同意。"));
        } else if (evilOnTeam.length) {
          add("reject", t("Reject this team", "反对这支队伍"),
            t(`${listNames(evilOnTeam)} ${evilOnTeam.length > 1 ? "are" : "is"} evil by your knowledge.`, `根据你的夜晚信息，${listNames(evilOnTeam)} 属于邪恶阵营。`),
            t("Press Reject, but give a reason you could know publicly.", "点击反对，但给出的理由要像是公开信息能得出的。"));
        } else {
          const risky = team.filter((playerId) => table[playerId] && table[playerId].fail > 0 && table[playerId].ok === 0);
          if (risky.length && own.role !== "merlin") {
            add("reject", t("Lean reject", "倾向反对"),
              t(`${listNames(risky)} ${risky.length > 1 ? "have" : "has"} been on failed quests and never on a successful one.`,
                `${listNames(risky)} 上过失败任务且没有上过成功任务。`),
              t("Press Reject unless someone convinced you otherwise.", "除非有人说服你，否则点击反对。"));
          } else {
            add("approve", t("Approve this team", "同意这支队伍"),
              t("No seat on this team is evil by your knowledge, and the public record shows no failed-quest regular.",
                "按你掌握的信息，这支队伍里没有邪恶玩家，公开记录也没有明显的失败任务常客。"),
              t("Press Approve.", "点击同意。"));
          }
        }
        if (own.role === "merlin") {
          add("hide", t("Do not explain too much", "别解释过头"),
            t("Merlin votes that always match the truth expose you to the Assassin.", "每次都精准投对会让你被刺客盯上。"),
            t("Mix in one plausible mistake early.", "前期可以故意留一次说得通的失误。"));
        }
      } else {
        const myEvil = team.filter((playerId) => playerId === view.you || teammates.has(playerId)).length;
        if (lastWarning) {
          add("reject", t("Reject and win", "反对即可获胜"),
            t("Five rejections in one quest give evil the game immediately.", "同一轮连续五次否决，邪恶阵营立即获胜。"),
            t("Press Reject.", "点击反对。"));
        } else if (needed > myEvil) {
          add("reject", t("Reject this team", "反对这支队伍"),
            t(`This quest needs ${needed} fail cards but only ${myEvil} known evil ${myEvil === 1 ? "seat is" : "seats are"} on the team. It cannot fail.`,
              `本次任务需要 ${needed} 张失败牌，而队伍里只有 ${myEvil} 名已知邪恶玩家，任务不可能失败。`),
            t("Press Reject.", "点击反对。"));
        } else if (myEvil >= 1) {
          add("approve", t("Approve this team", "同意这支队伍"),
            t(`${myEvil} known evil ${myEvil === 1 ? "seat is" : "seats are"} on the team, enough to fail the quest.`,
              `队伍里有 ${myEvil} 名已知邪恶玩家，足以让任务失败。`),
            t("Press Approve.", "点击同意。"));
        } else {
          add("reject", t("Reject this team", "反对这支队伍"),
            t("No known evil seat is on the team, so an approval only helps good.", "队伍里没有已知邪恶玩家，同意只会帮好人。"),
            t("Press Reject if rejecting fits your cover.", "如果反对符合你的伪装，就点击反对。"));
        }
      }
      return result;
    }

    if (view.phase === "quest") {
      if (!can("quest")) {
        add("wait", t("Wait for the quest cards", "等待任务牌"),
          t("Only team members play a card. The result shows fail count only, never who played it.",
            "只有任务队员可以出牌。结果只公开失败牌数量，不公开是谁打的。"),
          t("Nothing to press right now.", "现在不用操作。"));
        return result;
      }
      if (goodSide) {
        add("success", t("Play Success", "打出成功"),
          t("Good players must play success. The system rejects a fail card from a good seat.", "好人必须打成功。服务器会拒绝好人提交的失败牌。"),
          t("Press Success.", "点击成功。"));
      } else {
        const evilOnTeam = 1 + teamCount(view.proposal || [], teammates);
        if (evilOnTeam >= needed) {
          add("fail", t("Play Fail", "打出失败"),
            t(view.fails >= 2
              ? "Evil already has two failed quests. This fail card wins the game."
              : `This quest needs ${needed} fail card(s) and your side has ${evilOnTeam} on the team, so it can fail.`,
              view.fails >= 2
                ? "邪恶阵营已经失败两次任务，这张失败牌直接赢下这一局。"
                : `本次任务需要 ${needed} 张失败牌，队伍里有 ${evilOnTeam} 名邪恶玩家，任务可以失败。`),
            t("Press Fail.", "点击失败。"));
          add("hide", t("Consider your cover", "考虑伪装"),
            t("Failing early makes you the obvious suspect. Playing success now can buy trust for a later quest.",
              "过早失败会让你成为明显嫌疑人。现在打成功可以为后面的关键任务积累信任。"),
            t("Press Success if hiding matters more than this quest.", "如果伪装更重要，就点击成功。"));
        } else {
          add("success", t("Play Success to stay hidden", "打成功来隐藏身份"),
            t(`This quest needs ${needed} fail cards and only ${evilOnTeam} known evil ${evilOnTeam === 1 ? "seat is" : "seats are"} on the team. A fail card cannot fail it.`,
              `本次任务需要 ${needed} 张失败牌，队伍里只有 ${evilOnTeam} 名已知邪恶玩家，打失败也无法让任务失败。`),
            t("Press Success.", "点击成功。"));
        }
      }
      return result;
    }

    if (view.phase === "lady") {
      if (!can("lady")) {
        add("wait", t("Wait for the Lady of the Lake", "等待湖中女神"),
          t(`${nameOf(view.lady_holder)} is choosing a player to inspect.`, `${nameOf(view.lady_holder)} 正在选择查验对象。`),
          t("Nothing to press right now.", "现在不用操作。"));
        return result;
      }
      const eligible = view.players
        .filter((player) => player.player_id !== view.you && !(view.lady_history || []).includes(player.player_id));
      const ranked = eligible.slice().sort((a, b) => goodSide
        ? score(b.player_id) - score(a.player_id) || bySeat(a, b)
        : score(a.player_id) - score(b.player_id) || bySeat(a, b));
      const picks = ranked.slice(0, 2).map((player) => player.player_id);
      add("lady", t(`Inspect ${listNames(picks)}`, `建议查验：${listNames(picks)}`),
        goodSide
          ? t("These eligible seats look most suspicious by the public record and have never held the token.",
            "按公开记录，这些可查验席位最可疑，而且从未担任过湖中女神。")
          : t("These eligible seats look clean. Inspecting a likely-good player earns trust for whatever you claim later.",
            "这些可查验席位看起来最干净。查验一个大概率是好人的玩家，之后你公布任何结果都更可信。"),
        t("Click the seat, then confirm on the seat.", "点击座位，再在座位上确认。"));
      return result;
    }

    if (view.phase === "assassination") {
      if (!can("assassinate")) {
        add("wait", t("Wait for the Assassin", "等待刺客指认"),
          t("Good completed three quests, but evil gets one final guess at Merlin.", "好人完成了三次任务，但邪恶阵营还有一次指认梅林的机会。"),
          t("Nothing to press right now.", "现在不用操作。"));
        return result;
      }
      const pool = view.players
        .filter((player) => player.player_id !== view.you && !teammates.has(player.player_id) && loyalty[player.player_id] !== "evil")
        .sort((a, b) => score(a.player_id) - score(b.player_id) || bySeat(a, b));
      const picks = pool.slice(0, 3).map((player) => player.player_id);
      add("assassinate", t(`Consider ${listNames(picks)}`, `候选梅林：${listNames(picks)}`),
        t("These seats were on successful quests and avoided failed teams, which is how Merlin often behaves. Merlin may also be hiding among quieter seats.",
          "这些席位上过成功任务、避开了失败队伍，符合梅林常见的表现。不过真正的梅林也可能藏在更安静的席位里。"),
        t("Click a seat, then confirm on the seat.", "点击座位，再在座位上确认。"));
      return result;
    }

    if (view.phase === "final_review") {
      add("confirm_end", t("Confirm the final result", "确认终局结果"),
        t(`${view.ready.length}/${view.players.length} seats confirmed. Play Again unlocks only after everyone confirms.`,
          `已有 ${view.ready.length}/${view.players.length} 个席位确认。全部确认后才能再来一局。`),
        t("Press Confirm result.", "点击 Confirm result。"));
      return result;
    }
    if (view.phase === "game_over") {
      add("play_again", t("Play again", "再来一局"),
        t("Everyone confirmed the result.", "所有人都已确认终局结果。"),
        t("Use Play Again in Room Control.", "在 Room Control 里点 Play Again。"));
      return result;
    }

    if (can("next_round")) {
      add("next_round", t("Review, then press Next Round", "复核后点 Next Round"),
        t(`${view.ready.length}/${view.players.length} seats confirmed. The game continues only when everyone has reviewed the result.`,
          `已有 ${view.ready.length}/${view.players.length} 个席位确认。全部确认后流程才会继续。`),
        t("Press Next Round.", "点击 Next Round。"));
      return result;
    }

    add("wait", t("Wait for the other seats", "等待其他席位"),
      t("You have no action in this phase.", "当前阶段你没有可执行的行动。"),
      t("Nothing to press right now.", "现在不用操作。"));
    return result;
  }

  function teamCount(team, teammates) {
    return team.filter((playerId) => teammates.has(playerId)).length;
  }

  root.avalonHints = { build, stats, suspicion };
  if (typeof module !== "undefined" && module.exports) module.exports = { build, stats, suspicion };
})(typeof window !== "undefined" ? window : globalThis);
