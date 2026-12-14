(() => {
  "use strict";
  const GEAR = [[1, 2], [3, 4], [5, 6]];
  const FLAP = [[1, 2], [2, 3], [4, 5], [5, 6]];
  const BRAKE = [2, 4, 6];
  const ICE = [2, 3, 4, 5];

  function myDice(view) {
    const role = view.your_role;
    return (view.dice[role] || []).filter((die) => !die.placed && !die.locked);
  }

  function spaceName(space, view, en) {
    if (!space) return "";
    if (space.startsWith("axis")) return en ? "Axis" : "轴线";
    if (space.startsWith("engine")) return en ? "Engines" : "引擎";
    if (space.startsWith("gear")) return (en ? "Landing gear " : "起落架 ") + GEAR[Number(space[4])].join("/");
    if (space.startsWith("flap")) return (en ? "Flaps " : "襟翼 ") + FLAP[Number(space[4])].join("/");
    if (space.startsWith("brake")) return (en ? "Brakes " : "刹车 ") + BRAKE[Number(space[5])];
    if (space === "ice_top" || space === "ice_bottom") {
      return (en ? "Ice brakes " : "结冰刹车 ") + ICE[Math.min(view.ice_level, ICE.length - 1)];
    }
    if (space.startsWith("radio")) return en ? "Radio" : "无线电";
    if (space.startsWith("conc")) return en ? "Concentration" : "集中区";
    if (space === "kerosene") return en ? "Kerosene" : "煤油";
    if (space === "intern") return en ? "Intern" : "实习生";
    return space;
  }

  function roundsLeft(view) {
    return Math.max(0, view.landing_index - view.altitude_index);
  }

  function targetAdvance(view) {
    if (view.final_round) return 0;
    if (view.scenario.auto_advance) return 1;
    const left = view.airport_index - view.position;
    if (left <= 0) return 0;
    const rounds = roundsLeft(view);
    if (rounds <= 0) return Math.min(2, left);
    const low = Math.max(0, left - 2 * (rounds - 1));
    const high = Math.min(2, left);
    if (low > high) return high;
    return Math.max(low, Math.min(high, Math.round(left / rounds)));
  }

  function speedBand(target, blue, orange) {
    if (target <= 0) return [-99, Math.floor(blue - 0.5)];
    if (target === 1) return [Math.ceil(blue + 0.5), Math.floor(orange - 0.5)];
    return [Math.ceil(orange + 0.5), 99];
  }

  function turnLimit(view) {
    const track = view.scenario.track;
    for (let offset = 0; offset < 2; offset += 1) {
      const index = view.position + offset;
      if (index > view.airport_index) break;
      const allowed = track[index].turn;
      if (allowed && !allowed.includes(view.axis)) return offset;
    }
    return 2;
  }

  window.getSkyTeamHints = (view, language) => {
    const en = language === "en";
    const model = { summary: "", items: [], notes: [] };
    const add = (title, reasons) => model.items.push({ priority: model.items.length + 1, title, reasons });
    const say = (zh, enText) => (en ? enText : zh);

    if (!view) {
      model.summary = say("还没开局，现在没有可做的事。", "The flight has not started, so there is nothing to do yet.");
      add(say("先在 Room Control 选机场并按 Start", "Pick an airport in Room Control and press Start"),
        [say("开局后每轮掷四颗骰子，轮流放到面板上。", "Each round you roll four dice and take turns placing them.")]);
      return model;
    }

    const role = view.your_role;
    const other = role === "pilot" ? "copilot" : "pilot";
    const roleName = role === "pilot" ? say("机长", "Pilot") : say("副机长", "Co-pilot");
    const panel = view.panel;

    if (view.game_over || view.phase === "game_over") {
      const result = view.result || {};
      model.summary = result.win
        ? say("飞机安全着陆，这局赢了。", "The plane landed safely. You won.")
        : say("这局失败了。", "This landing failed.");
      if (result.reason === "spin") add(say("轴线失控", "The axis spun out"), [say("轴线箭头到了红叉。下次两边点数别差太多。", "The axis reached a red cross. Keep the two dice closer next time.")]);
      else if (result.reason === "collision") add(say("撞上了别的飞机", "You hit another plane"), [say("前进时当前位置还有飞机。先用无线电清掉再走。", "You moved while planes sat on your space. Clear them with the radio first.")]);
      else if (result.reason === "overshoot") add(say("冲过了机场", "You flew past the airport"), [say("到机场后引擎总和要低于蓝标，才不会再前进。", "Once at the airport the engine total must stay below the blue marker.")]);
      else if (result.reason === "not_at_airport") add(say("高度用尽时还没到机场", "You ran out of altitude before the airport"), [say("前面几轮要早一点提速，别一直停在原地。", "Speed up earlier instead of holding back for too long.")]);
      else if (result.reason === "kerosene") add(say("煤油耗尽", "The kerosene ran out"), [say("每轮都要有人往煤油格放一颗小点数骰子。", "Someone has to put a low die on the fuel space every round.")]);
      else if (result.checks) add(say("看终局面板里没通过的检查", "Check the failed lines in the result panel"), [say("没通过的那一条就是这局输的原因。", "The failed line is what cost you the landing.")]);
      add(say("按 Play Again 用同样的设置再来一局", "Press Play Again to retry with the same setup"), [say("双方都确认后才会重新开局。", "It restarts once both players confirm.")]);
      return model;
    }

    if (view.phase === "round_end") {
      const notes = (view.round_report && view.round_report.notes) || [];
      model.summary = say("这一轮结束了，双方确认后才开始下一轮。", "The round is over. The next one starts after both players confirm.");
      if (notes.includes("final_round")) add(say("下一轮就是最终着陆轮", "The next round is the final landing round"), [say("引擎总和要低于刹车值，而且不能再前进。", "The engine total must stay below the brake value, and the plane must not move.")]);
      if (notes.includes("kerosene_idle")) add(say("这一轮没人放煤油，燃料少了 6", "Nobody filled the fuel space, so you lost six kerosene"), [say("下一轮记得放一颗小点数骰子。", "Put a low die there next round.")]);
      if (notes.includes("ice_discarded")) add(say("结冰刹车只放了一颗，作废了", "Only one ice brake die was placed, so it was discarded"), [say("上下两格要在同一轮都放满。", "Both spaces of a number must be filled in the same round.")]);
      add(view.ready.includes(view.you)
        ? say("你已经确认，等搭档", "You are ready, waiting for your partner")
        : say("按 Next Round 继续", "Press Next Round"), [say("轮末小结里写了这一轮发生了什么。", "The round summary lists what happened this round.")]);
      return model;
    }

    if (view.pending) {
      const mine = view.pending.from === role;
      model.summary = mine
        ? say("你已经把骰子放上合作卡，等搭档也放一颗。", "Your die is on Working Together. Wait for your partner to add one.")
        : say("搭档发动了合作卡，你必须也放一颗骰子。", "Your partner played Working Together, so you must add one die too.");
      if (!mine) add(say("选一颗骰子放上合作卡", "Put one of your dice on the card"), [say("两颗骰子会交换点数，然后各自拿回。", "The two dice swap values and come back to you.")]);
      return model;
    }

    if (view.reroll_window) {
      const mine = view.reroll_window[role];
      model.summary = mine
        ? say("你已经选好重掷，等搭档回应。", "You answered the reroll. Waiting for your partner.")
        : say("搭档用掉了一个重掷标记，你也要回应。", "Your partner spent a reroll token, so you must answer too.");
      if (!mine) {
        add(say("选没用的骰子重掷，或者直接跳过", "Reroll the dice you cannot use, or skip"), [say("跳过的骰子保持原样。", "Skipped dice keep their values.")]);
      }
      return model;
    }

    if (view.current !== role) {
      const name = (view.seats[view.current] || {}).name || (view.current === "pilot" ? say("机长", "the Pilot") : say("副机长", "the Co-pilot"));
      model.summary = say("现在轮到 " + name + "，你先看面板上已经放了什么。", "It is " + name + "'s turn. Watch what they place.");
      add(say("等搭档放完再看 Hint", "Check Hint again after your partner moves"), [say("对方放骰子的位置就是给你的信号。", "Where they place a die is their signal to you.")]);
      if (view.reroll_supply > 0) model.notes.push(say("公共区还有 " + view.reroll_supply + " 个重掷标记。", view.reroll_supply + " reroll token(s) are available."));
      return model;
    }

    // ---- my turn ---------------------------------------------------------- //
    const dice = myDice(view);
    const extras = view.extra[role] || [];
    const target = targetAdvance(view);
    const blocked = view.planes[view.position] > 0 && (target > 0 || view.scenario.auto_advance);
    const missing = [];
    if (panel.axis[role] === null) missing.push("axis");
    if (view.scenario.engines && panel.engine[role] === null) missing.push("engine");
    model.summary = say(
      "轮到你了，" + roleName + "还有 " + dice.length + " 颗骰子" + (extras.length ? "和 " + extras.length + " 张额外骰子" : "") + "。",
      "Your turn. You have " + dice.length + " dice" + (extras.length ? " and " + extras.length + " extra dice" : "") + " left."
    );

    if (missing.length && dice.length <= missing.length) {
      add(say("先把" + missing.map((space) => spaceName(space + "_" + role, view, en)).join("和") + "补上", "Fill " + missing.map((space) => spaceName(space + "_" + role, view, en)).join(" and ") + " first"),
        [say("这一轮还差 " + dice.length + " 颗骰子，强制区缺一颗就直接判负。", "You only have " + dice.length + " dice left, and a missing mandatory die loses the game.")]);
    }

    if (blocked) {
      const planesHere = view.planes[view.position];
      const hasOne = dice.some((die) => die.value === 1) || (view.coffee > 0 && dice.some((die) => die.value === 2));
      add(say("先清掉当前位置的 " + planesHere + " 架飞机", "Clear the " + planesHere + " plane(s) on your current space first"),
        [say("带着飞机前进会相撞。无线电放 1 就是清当前格" + (hasOne ? "，你手里有能用的骰子。" : "，你手里没有 1，可以用咖啡把 2 变成 1。"),
          "Moving while planes sit here is a collision. A 1 on the radio clears this space" + (hasOne ? ", and you hold one." : ". You have no 1, so use coffee to turn a 2 into a 1."))]);
    }

    const limit = turnLimit(view);
    if (target > 0 && limit < target && panel.axis[role] === null) {
      const track = view.scenario.track;
      const index = view.position + limit;
      const allowed = (track[index] && track[index].turn) || [];
      add(say("把轴线调到图标允许的位置", "Move the axis onto a mark the turn icon allows"),
        [say("离开第 " + index + " 格时轴线必须在 " + allowed.join(" / ") + "，现在是 " + view.axis + "。",
          "To leave space " + index + " the axis must sit on " + allowed.join(" / ") + ", and it is on " + view.axis + " now.")]);
    }

    if (view.scenario.engines && panel.engine[role] === null) {
      const blue = view.speed_markers[0];
      const orange = view.speed_markers[1];
      const band = speedBand(blocked ? 0 : target, blue, orange);
      const wind = view.wind || 0;
      const windText = wind ? say("（风 " + (wind > 0 ? "+" : "") + wind + "）", " (wind " + (wind > 0 ? "+" : "") + wind + ")") : "";
      let title;
      let reason;
      if (view.final_round) {
        title = say("最终轮：引擎总和要低于刹车值 " + view.brake_value, "Final round: the engine total must stay below the brake value " + view.brake_value);
        reason = say("这一轮不再前进，骰子越小越稳。", "The plane no longer moves, so low dice are safest.");
      } else if (blocked) {
        title = say("这一轮先别前进", "Do not advance this round");
        reason = say("飞机清掉之前，引擎总和要低于蓝标 " + blue + "。", "Until the planes are gone the engine total must stay below the blue marker " + blue + ".");
      } else if (target === 0) {
        title = say("这一轮不要前进", "Hold position this round");
        reason = say("引擎总和要低于蓝标 " + blue + windText + "。", "Keep the engine total below the blue marker " + blue + windText + ".");
      } else {
        title = say("让飞机前进 " + target + " 格", "Move the plane " + target + " space(s)");
        reason = say("引擎总和要落在 " + band[0] + " 到 " + (band[1] > 50 ? "不限" : band[1]) + " 之间" + windText + "。",
          "The engine total has to land between " + band[0] + " and " + (band[1] > 50 ? "any" : band[1]) + windText + ".");
      }
      add(title, [reason]);
    }

    const gearLeft = 3 - panel.gear.filter(Boolean).length;
    const flapLeft = 4 - panel.flaps.filter(Boolean).length;
    const brakeLeft = panel.brake.filter(Boolean).length;
    if (role === "pilot") {
      if (gearLeft > 0) {
        const next = panel.gear.indexOf(false);
        add(say("起落架还差 " + gearLeft + " 格", "Landing gear still needs " + gearLeft + " space(s)"),
          [say("下一格是 " + GEAR[next].join("/") + "。终局前必须全部亮绿灯。", "The next space takes " + GEAR[next].join("/") + ". All of them must be green before landing.")]);
      }
      if (view.scenario.modules.includes("ice_brakes")) {
        if (view.ice_level < ICE.length) {
          add(say("结冰刹车还没做完", "The ice brakes are not finished"),
            [say("当前数字是 " + ICE[view.ice_level] + "，上下两格要在同一轮都放满。", "The current number is " + ICE[view.ice_level] + ", and both of its spaces must be filled in the same round.")]);
        }
      } else if (brakeLeft < 3) {
        const next = panel.brake.indexOf(false);
        add(say("刹车还差 " + (3 - brakeLeft) + " 格", "Brakes still need " + (3 - brakeLeft) + " space(s)"),
          [say("下一格要放 " + BRAKE[next] + "。刹车值越高，终局越容易停住。", "The next space takes " + BRAKE[next] + ". A higher brake value makes the final stop easier.")]);
      }
    } else if (flapLeft > 0) {
      const next = panel.flaps.indexOf(false);
      add(say("襟翼还差 " + flapLeft + " 格", "Flaps still need " + flapLeft + " space(s)"),
        [say("必须按顺序，下一格是 " + FLAP[next].join("/") + "。", "They go in order, and the next space takes " + FLAP[next].join("/") + ".")]);
    }

    if (view.kerosene !== null && view.kerosene !== undefined && !view.scenario.modules.includes("kerosene_leak")) {
      const rounds = roundsLeft(view) + 1;
      if (6 * rounds > view.kerosene) {
        add(say("煤油只剩 " + view.kerosene + "，要补", "Only " + view.kerosene + " kerosene left, so refuel"),
          [say("整轮没人放会掉 6，放一颗小点数骰子最省。", "An empty space costs six, so a low die saves the most.")]);
      }
    }

    if (view.intern_board && view.intern_board.length && extras.length === 0) {
      const nearest = role === "pilot" ? view.intern_board[0] : view.intern_board[view.intern_board.length - 1];
      add(say("可以带一个实习生", "You can take an intern"),
        [say("放一颗点数不是 " + nearest + " 的骰子，就能拿到 " + nearest + " 这张额外骰子。", "Place a die that is not " + nearest + " to take " + nearest + " as an extra die.")]);
    }

    if (dice.length > missing.length && view.coffee < 3) {
      add(say("把用不上的骰子放进集中区", "Dump a spare die into Concentration"),
        [say("换来的咖啡能把别的骰子加减一，集中区自己不能用咖啡。", "The coffee shifts another die by one, and coffee cannot be used on Concentration itself.")]);
    }

    if (view.reroll_supply > 0 && dice.length >= 2) {
      model.notes.push(say("公共区有 " + view.reroll_supply + " 个重掷标记，骰子太烂就用掉一个。", view.reroll_supply + " reroll token(s) are available if your dice are poor."));
    }
    if (view.coffee > 0) model.notes.push(say("你有 " + view.coffee + " 个咖啡可以加减点数。", "You have " + view.coffee + " coffee to shift a die."));
    if (!model.items.length) add(say("挑一个亮起来的空格放骰子", "Pick a highlighted space and place a die"), [say("放不下的骰子最后都该进集中区。", "Anything you cannot place belongs in Concentration.")]);
    return model;
  };
})();
