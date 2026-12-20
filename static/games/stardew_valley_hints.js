/* Stardew Valley Hint content. Loaded before stardew_valley.js.
 * Exposes window.getStardewValleyHints(view, language) -> { summary, items, notes }.
 * The hint reads only the public view, so it never sees hidden information.
 */
(() => {
  "use strict";

  const MAX_ITEMS = 4;
  const MINE_RANK = { stairs: 7, gem: 6, ore: 5, chest: 4, geode: 3, bug: 2, stone2: 1, stone: 1, event: 0, monster: -1 };

  window.getStardewValleyHints = (view, language) => {
    const en = language === "en";
    const say = (zh, enText) => (en ? enText : zh);
    const model = { summary: "", items: [], notes: [] };
    const add = (title, reasons) => {
      if (model.items.length >= MAX_ITEMS) return;
      const list = [].concat(reasons).filter(Boolean);
      if (!list.length) return;
      model.items.push({ priority: model.items.length + 1, title, reasons: list });
    };

    if (!view) {
      model.summary = say("还没开局，现在没有可做的事。", "The game has not started, so there is nothing to do yet.");
      add(say("在 Room Control 选好局数和难度，再按 Start", "Pick the length and difficulty in Room Control, then press Start"),
        [say("局数决定有 8 轮还是 16 轮，难度决定要不要修好社区中心。", "The length decides between 8 and 16 rounds, and the difficulty decides whether the Community Center must be restored.")]);
      return model;
    }

    const catalog = view.catalog || {};
    const nameOf = (meta) => {
      if (!meta) return "";
      return en ? (meta.en || meta.zh || "") : (meta.zh || meta.en || "");
    };
    const players = view.players || [];
    const playerName = (pid) => {
      const row = players.find((player) => player.player_id === pid);
      return row ? row.name : say("其他玩家", "another player");
    };
    const me = players.find((player) => player.player_id === view.you) || null;
    const legal = view.legal_actions || [];
    const base = (entry) => String(entry || "").replace(/\+$/, "");
    const resMeta = (entry) => (catalog.resources || {})[base(entry)] || { cat: "unknown", zh: base(entry), en: base(entry), icon: "❔" };
    const entryCats = (entry) => {
      const meta = resMeta(entry);
      if (meta.cat === "fish") {
        const cats = [];
        if (meta.water === "crab") cats.push("crab");
        if (meta.legendary) cats.push("legendary");
        cats.push("fish");
        return cats;
      }
      return [meta.cat];
    };
    const goals = view.goals || [];
    const goalOpen = (id) => goals.some((goal) => goal.id === id && !goal.done);
    const goalRow = (id) => goals.find((goal) => goal.id === id) || null;
    const bundles = view.bundles || [];
    const unrevealed = bundles.filter((bundle) => !bundle.revealed && !bundle.done);
    const needs = {};
    bundles.filter((bundle) => bundle.revealed && !bundle.done).forEach((bundle) => {
      (bundle.req || []).forEach((req) => {
        if (req.remaining > 0) needs[req.cat] = (needs[req.cat] || 0) + req.remaining;
      });
    });
    const heartCost = players.length;
    const hearts = (view.shared || {}).hearts || 0;
    const gold = (view.shared || {}).gold || 0;
    const inventory = me ? me.inventory || [] : [];
    const countCat = (cat) => inventory.filter((entry) => entryCats(entry).includes(cat)).length;
    const countBase = (id) => inventory.filter((entry) => base(entry) === id).length;
    const actionOpen = (loc, act) => ((view.location_actions || {})[loc] || []).includes(act);
    const roomName = (id) => nameOf((catalog.rooms || {})[id]);
    const difficulty = (view.config || {}).difficulty || "sprout";
    const bundlesRequired = difficulty !== "sprout";
    const fillRound = (round) => (en
      ? "Round " + round + " is complete. Review the board, then press Next Round."
      : "第 " + round + " 轮结束，看一下进度再按 Next Round。");

    if (view.game_over) {
      model.summary = say("这一局结束了。", "This game is over.");
      if (legal.includes("confirm_end")) {
        add(say("看完终局面板后按 Confirm", "Read the final panel, then press Confirm"),
          [say("所有真人都确认后才会出现 Play Again。", "Play Again appears once every human player has confirmed.")]);
      } else if (legal.includes("play_again")) {
        add(say("按 Play Again 再来一局", "Press Play Again for another game"),
          [say("玩家、局数和难度都保持不变。", "The players, length and difficulty stay the same.")]);
      } else {
        add(say("等其他真人确认", "Wait for the other humans to confirm"),
          [say("终局面板会一直留在这里，可以慢慢看。", "The final panel stays on screen, so take your time.")]);
      }
      return model;
    }

    if (view.phase === "setup") {
      const waiting = view.setup_waiting || [];
      if (waiting.includes(view.you) && legal.includes("choose_role")) {
        model.summary = say("先选职业和起始工具。", "Choose your profession and starting tool first.");
        const reasons = [say("职业整局不能换，它决定你最擅长做什么。", "Your profession lasts the whole game and decides what you do best.")];
        if (goalOpen("mine") || goalOpen("museum")) {
          reasons.push(say("这局有矿井或博物馆遗愿，矿工(⛏️)能多拿矿石。", "This game has a mine or museum goal, and the Miner(⛏️) gives extra ore."));
        } else if (goalOpen("legendary")) {
          reasons.push(say("这局要钓传说之鱼，渔夫(🎣)每次钓鱼多掷 1 颗骰子。", "This game needs legendary fish, and the Fisher(🎣) rolls one extra die each time."));
        } else {
          reasons.push(say("农夫(🌾)浇水更快，适合稳定产出作物和金币。", "The Farmer(🌾) waters faster, which gives steady crops and gold."));
        }
        add(say("先选职业", "Pick a profession first"), reasons);
        add(say("再选起始工具，然后按 Confirm", "Then pick a starting tool and press Confirm"),
          [say("工具要升级后才变强，先选你打算常用的那件。", "Tools only get strong after upgrades, so pick the one you will use most."),
           say("其他人也选完后，第 1 轮就开始。", "The first round starts once everyone has chosen.")]);
      } else {
        model.summary = say("等其他玩家选职业。", "Wait for the other players to choose.");
        add(say("等所有人都选完", "Wait until everyone has chosen"),
          [say("还差：" + waiting.map(playerName).join("、") + "。", "Still choosing: " + waiting.map(playerName).join(", ") + ".")]);
      }
      return model;
    }

    if (view.phase === "round_end") {
      model.summary = fillRound(view.round);
      if (legal.includes("next_round")) {
        add(say("按 Next Round 进入下一轮", "Press Next Round to continue"),
          [say("所有真人都按过之后才会继续。先看一眼遗愿进度和包裹。", "The next round starts once every human has pressed it. Check goal progress and bundles first.")]);
      } else {
        add(say("等其他真人按 Next Round", "Wait for the others to press Next Round"),
          [say("这一轮的结算会一直留在记录里。", "This round's result stays in the move log.")]);
      }
      return model;
    }

    const pending = view.pending;
    if (pending && pending.player === view.you) {
      model.summary = say("轮到你做一个选择。", "You have a choice to make.");
      if (pending.kind === "quality") {
        add(say("选一株准备卖掉的作物翻成优质", "Flip a crop you plan to sell to quality"),
          [say("优质作物卖价多 2 金币，捐包裹时算同一类。", "A quality crop sells for 2 more gold and still counts as the same category for bundles.")]);
      } else if (pending.kind === "crow") {
        add(say("让乌鸦吃掉最不值钱的那株", "Let the crow eat your cheapest crop"),
          [say("乌鸦一定要吃掉一株，选售价最低的损失最小。", "The crow always eats one crop, so lose the one with the lowest sale value.")]);
      } else if (pending.kind === "upgrade") {
        const names = (pending.cards || []).map((id) => nameOf((catalog.upgrades || {})[id])).filter(Boolean).join(" / ");
        add(say("选一张你常用的升级", "Pick an upgrade you will use often"),
          [say("候选是：" + (names || "—") + "。", "Your options: " + (names || "—") + "."),
           say("优先选能反复生效的那张，比如每次浇水、钓鱼或下矿都有加成的。", "Prefer one that triggers every time you water, fish or mine.")]);
      } else if (pending.kind === "mine") {
        const grid = (view.mine || {}).grid || [];
        const options = (pending.options || []).map((option) => {
          const reward = ((grid[option.row] || [])[option.col]) || "";
          return { reward, name: nameOf((catalog.mine_rewards || {})[reward]), rank: MINE_RANK[reward] ?? 0 };
        }).sort((first, second) => second.rank - first.rank);
        const best = options[0];
        const mineGoal = goalRow("mine");
        if (mineGoal && !mineGoal.done && options.some((option) => option.reward === "stairs")) {
          add(say("选下层楼梯", "Take the stairs down"),
            [say("「到达矿井底层」还差 " + Math.max(0, mineGoal.target - mineGoal.current) + " 层，楼梯推进得最快。", "The mine-bottom goal still needs " + Math.max(0, mineGoal.target - mineGoal.current) + " level(s), and stairs are the fastest way down.")]);
        } else if (best) {
          add(say("优先拿" + best.name, "Take the " + best.name + " first"),
            [say("按现在的局势，古物和矿石比石头更值钱。", "Right now artifacts and ore are worth more than stone."),
             say("只有行列交叉的格子能选，点亮的格子就是骰子掷出来的位置。", "Only crossings of your rolled rows and columns are open; the highlighted cells are your choices.")]);
        }
      } else if (pending.kind === "friend") {
        const villager = nameOf((catalog.villagers || {})[pending.villager]);
        const loved = pending.loved || [];
        if (loved.length) {
          add(say("送" + villager + "喜欢的礼物", "Give " + villager + " a loved gift"),
            [say("喜欢的类别得 2 颗爱心，普通礼物只有 1 颗。", "A loved category gives 2 hearts, while a normal gift gives only 1.")]);
        } else {
          add(say("送一件" + villager + "不讨厌的礼物", "Give " + villager + " something they do not hate"),
            [say("没有喜欢的类别可送时，送普通礼物也能拿到 1 颗爱心。", "With no loved category in your backpack, a normal gift still gives 1 heart.")]);
        }
        if (pending.marry_ok) {
          add(say("想求婚前先确认对方是朋友", "Only propose once you are already friends"),
            [say("结婚后每回合多 1 个行动，但这一局要先成为朋友。", "Marriage gives one extra action every turn, but you must be friends first.")]);
        }
      }
      return model;
    }

    if (((view.overflow || {})[view.you] || []).length) {
      model.summary = say("背包满了，必须丢掉一些。", "Your backpack is full, so something has to go.");
      add(say("只留包裹和遗愿还缺的东西", "Keep only what the bundles and goals still need"),
        [say("先看 Bundles 标签里还差哪几类，再留对应的资源。", "Check the Bundles tab for the categories still missing, then keep those."),
         say("售价最低、又没人要的优先丢掉。", "Discard the cheapest items nobody needs first.")]);
      return model;
    }

    if (!me) {
      model.summary = say("你在观战。", "You are spectating.");
      return model;
    }

    const where = me.location || null;
    const turn = view.turn || {};
    const effects = turn.end_effects || {};
    const canAct = legal.includes("act") && view.current_turn === view.you;
    const locName = (id) => nameOf((catalog.locations || {})[id]);
    const actName = (id) => nameOf((catalog.actions || {})[id]);
    const goTitle = (loc, act) => {
      const place = locName(loc);
      const action = actName(act);
      if (where === loc) return say("在" + place + action, action + " at the " + place);
      if (!where) return say("去" + place + action, "Go to the " + place + " for " + action);
      return say("去" + place + action, "Head to the " + place + " for " + action);
    };

    const effectAdvice = () => {
      if (!legal.includes("end_effect")) return false;
      if (effects.staircase) {
        const mineGoal = goalRow("mine");
        add(say("回合结束时用楼梯下矿", "Use the staircase at the end of your turn"),
          [mineGoal && !mineGoal.done
            ? say("「到达矿井底层」还差 " + Math.max(0, mineGoal.target - mineGoal.current) + " 层，楼梯不占行动。", "The mine-bottom goal still needs " + Math.max(0, mineGoal.target - mineGoal.current) + " level(s), and the staircase is free.")
            : say("下层矿石更好，楼梯不占行动次数。", "Deeper levels give better ore, and the staircase costs no action.")]);
        return true;
      }
      if ((effects.upgrade_tool || null)) {
        const toolsGoal = goalRow("tools");
        add(say("回合结束时升级工具", "Upgrade your tool at the end of your turn"),
          [toolsGoal && !toolsGoal.done
            ? say("「升级工具」还差 " + Math.max(0, toolsGoal.target - toolsGoal.current) + " 次，而且升级不占行动。", "The tool goal still needs " + Math.max(0, toolsGoal.target - toolsGoal.current) + " upgrade(s), and upgrading costs no action.")
            : say("工具变强后，以后每次行动收益都更高。", "A stronger tool pays off on every later action.")]);
        return true;
      }
      if ((effects.remove_joja || []).length) {
        add(say("回合结束时移除一块 Joja", "Remove a Joja tile at the end of your turn"),
          [bundlesRequired
            ? say("被封住的行动会一直用不了，工匠难度还要求结束时场上没有 Joja。", "A blocked action stays blocked, and Artisan difficulty needs no Joja tiles left at the end.")
            : say("被封住的行动会一直用不了，移除后大家都能用。", "A blocked action stays blocked until someone removes the tile.")]);
        return true;
      }
      if ((effects.pet || []).length) {
        add(say("回合结束时安抚一只动物", "Pet an animal at the end of your turn"),
          [say("开心的动物给出优质产品，卖价多 2 金币。", "A happy animal gives quality products that sell for 2 more gold.")]);
        return true;
      }
      return false;
    };

    if (canAct && turn.stage === "end") {
      model.summary = say("行动用完了。", "No actions left this turn.");
      const used = effectAdvice();
      if (legal.includes("ship") && inventory.length) {
        add(say("用出货箱换金币", "Use the shipping bin for gold"),
          [say("季节卡有出货图标时，本回合可以把用不上的资源换成金币。", "When the season card shows shipping, you may turn spare resources into gold once this turn.")]);
      } else if (!used) {
        add(say("按 End Turn 结束回合", "Press End Turn"),
          [say("行动已经用完，把回合交给下一位玩家。", "Your actions are spent, so pass the turn to the next player.")]);
      }
      if (model.items.length < MAX_ITEMS && legal.includes("end_turn")) {
        add(say("处理完就按 End Turn", "Press End Turn when you are done"),
          [say("回合结束效果不占行动，用完再结束回合。", "Turn-end effects are free, so use them before you end the turn.")]);
      }
      return model;
    }

    if (!canAct) {
      const actor = pending?.player || view.actor || view.current_turn;
      model.summary = actor
        ? (en ? "It is " + playerName(actor) + "'s turn." : "现在轮到 " + playerName(actor) + "。")
        : say("结算中。", "Resolving.");
      const missing = Object.keys(needs).filter((cat) => needs[cat] > 0).map((cat) => needs[cat] + "×" + cat).slice(0, 3);
      add(say("先看 Bundles 标签，想好轮到你时去哪", "Check the Bundles tab and plan where to go on your turn"),
        [unrevealed.length
          ? say("还有 " + unrevealed.length + " 个房间没翻面，翻面要 " + heartCost + " 颗爱心。", unrevealed.length + " room(s) are still face down, and revealing costs " + heartCost + " heart(s).")
          : say("已翻开的包裹还缺东西，轮到你时优先去补。", "Revealed bundles are still missing items, so plan to fill those first."),
         missing.length ? say("目前最缺：" + missing.join("、") + "。", "Most needed now: " + missing.join(", ") + ".") : ""]);
      return model;
    }

    model.summary = (where
      ? (en ? "You are at the " + locName(where) + " with " + turn.actions_left + " action(s) left."
        : "你在" + locName(where) + "，还剩 " + turn.actions_left + " 个行动。")
      : (en ? "Pick a location to start. You have " + turn.actions_left + " action(s)."
        : "先选一个地点开始，还剩 " + turn.actions_left + " 个行动。"));

    const candidates = [];
    const push = (weight, loc, act, reasons) => {
      if (!actionOpen(loc, act)) return;
      candidates.push({ weight, title: goTitle(loc, act), reasons: [].concat(reasons).filter(Boolean) });
    };

    // 1. Donate what a revealed bundle still needs.
    const donatable = bundles.filter((bundle) => bundle.revealed && !bundle.done).map((bundle) => {
      const wanted = (bundle.req || []).filter((req) => req.remaining > 0 && countCat(req.cat) > 0);
      return { bundle, wanted };
    }).filter((row) => row.wanted.length);
    if (donatable.length) {
      const first = donatable[0];
      push(100, "town", "community", [
        say("你背包里的东西正好是「" + roomName(first.bundle.room) + "」包裹还差的。", "Your backpack holds what the " + roomName(first.bundle.room) + " bundle still needs."),
        say("这一类还差 " + first.wanted[0].remaining + " 件，捐完离修好房间更近一步。", first.wanted[0].remaining + " more of that category are needed, and donating brings the room closer to done.")
      ]);
    }
    const vaultNeed = (needs.gold || 0) > 0 && gold > 0;
    if (vaultNeed && !donatable.length) {
      push(95, "town", "community", [
        say("金库包裹可以直接捐金币，还差 " + needs.gold + "。", "The vault bundle takes gold directly and still needs " + needs.gold + "."),
        say("现在有 " + gold + " 金币，先补一部分。", "You have " + gold + " gold now, so chip away at it.")
      ]);
    }

    // 2. Reveal rooms.
    if (unrevealed.length && hearts >= heartCost) {
      push(bundlesRequired ? 92 : 62, "town", "community", [
        say("还有 " + unrevealed.length + " 个房间没翻面，翻开才知道要捐什么。", unrevealed.length + " room(s) are still face down, so you cannot see what they need yet."),
        say("翻面要 " + heartCost + " 颗爱心，现在有 " + hearts + " 颗。", "Revealing costs " + heartCost + " heart(s) and you have " + hearts + ".")
      ]);
    }

    // 3. Museum.
    const gems = countCat("artifact") + countCat("mineral");
    const freeSlots = ((view.museum || {}).slots || []).filter((slot) => slot == null).length;
    const museumGoal = goalRow("museum");
    if (gems > 0 && freeSlots > 0) {
      push(museumGoal && !museumGoal.done ? 88 : 72, "forge", "museum", [
        say("背包里有 " + gems + " 件古物或矿物，每捐 1 件得 1 颗爱心。", "You carry " + gems + " artifact(s) or mineral(s), and each donation gives 1 heart."),
        museumGoal && !museumGoal.done
          ? say("「重建博物馆」还差 " + Math.max(0, museumGoal.target - museumGoal.current) + " 件。", "The museum goal still needs " + Math.max(0, museumGoal.target - museumGoal.current) + " more.")
          : say("爱心用来翻房间，翻开房间才能做包裹。", "Hearts pay for revealing rooms, and rooms unlock bundles.")
      ]);
    }

    // 4. Geodes.
    const geodes = countBase("geode");
    if (geodes > 0) {
      push(76, "forge", "geode", [
        say("背包里有 " + geodes + " 个晶球，打开能得到古物、矿物、矿石或金币。", "You carry " + geodes + " geode(s). Opening them gives artifacts, minerals, ore or gold."),
        say("晶球放着不占好处，去铁匠铺一次全开。", "Geodes do nothing in your bag, so crack them all at the forge.")
      ]);
    }

    // 5. Mine.
    const mineGoal = goalRow("mine");
    const mineLevel = (view.mine || {}).level || 1;
    const mineBottom = (view.mine || {}).bottom || 12;
    if (mineGoal && !mineGoal.done && mineLevel < mineBottom) {
      push(84, "mountain", "mine", [
        say("「到达矿井底层」还差 " + Math.max(0, mineGoal.target - mineGoal.current) + " 层。", "The mine-bottom goal still needs " + Math.max(0, mineGoal.target - mineGoal.current) + " level(s)."),
        say("探索时掷骰选交叉格，拿到楼梯就能往下。", "Roll dice, pick a crossing, and take the stairs when they show up.")
      ]);
    } else if (goalOpen("tools") || goalOpen("museum") || needs.ore || needs.geode) {
      push(58, "mountain", "mine", [
        say("矿井能出矿石、晶球和古物，正好补上现在的缺口。", "The mine gives ore, geodes and artifacts, which covers what the valley lacks now."),
        say("矿层越深矿石越好，第 5 层起出铁，第 9 层起出金。", "Deeper levels give better ore: iron from level 5 and gold ore from level 9.")
      ]);
    }

    // 6. Water crops.
    const field = view.field || [];
    const planted = field.filter(Boolean).length;
    const nearlyRipe = field.slice(-2).filter(Boolean).length;
    if (planted > 0) {
      push(nearlyRipe ? 78 : 66, "farm", "water", [
        say("田里有 " + planted + " 株作物，浇水让它们往右走，走出最右格就收获。", "There are " + planted + " crop(s) in the field. Watering moves them right until they are harvested."),
        nearlyRipe ? say("最右两格已经有作物，再浇一次就能收获。", "A crop is already in the last two slots, so one watering may harvest it.") : ""
      ]);
    }

    // 7. Collect animal products.
    const animals = view.animals || [];
    if (animals.length) {
      push(Math.min(74, 56 + animals.length * 4), "farm", "collect_animals", [
        say("农场有 " + animals.length + " 只动物，采集能拿到产品换金币或捐包裹。", "The farm has " + animals.length + " animal(s). Collecting gives products to sell or donate."),
        animals.some((animal) => animal.happy) ? say("开心的动物给优质产品，卖价更高。", "Happy animals give quality products that sell for more.") : ""
      ]);
    }

    // 8. Buy animals.
    const animalsGoal = goalRow("animals");
    const built = (view.buildings || {}).built || [];
    if (animalsGoal && !animalsGoal.done) {
      const canBuy = Object.keys(catalog.animals || {}).some((id) => {
        const meta = catalog.animals[id];
        return built.includes(meta.building) && meta.cost <= gold;
      });
      if (canBuy) {
        push(86, "ranch", "buy_animals", [
          say("「饲养牲畜」还差 " + Math.max(0, animalsGoal.target - animalsGoal.current) + " 只。", "The animal goal still needs " + Math.max(0, animalsGoal.target - animalsGoal.current) + " more."),
          say("鸡舍或畜棚已经建好，共享金币有 " + gold + "。", "A coop or barn is built and the team has " + gold + " gold.")
        ]);
      } else if (!built.includes("coop") && !built.includes("barn")) {
        candidates.push({
          weight: 64,
          title: say("先建鸡舍或畜棚", "Build a coop or barn first"),
          reasons: [say("「饲养牲畜」还差 " + Math.max(0, animalsGoal.target - animalsGoal.current) + " 只，但没有鸡舍或畜棚就买不了动物。", "The animal goal still needs " + Math.max(0, animalsGoal.target - animalsGoal.current) + " more, but animals need a coop or barn first.")]
        });
      }
    }

    // 9. Build.
    const buildingsGoal = goalRow("buildings");
    if (buildingsGoal && !buildingsGoal.done) {
      const available = ((view.buildings || {}).available || []).filter((id) => !built.includes(id));
      const affordable = available.some((id) => {
        const cost = (catalog.buildings[id] || {}).cost || {};
        return cost.gold <= gold && countBase("wood") >= (cost.wood || 0) && countBase("stone") >= (cost.stone || 0);
      });
      if (affordable) {
        push(82, "mountain", "building", [
          say("「建造建筑」还差 " + Math.max(0, buildingsGoal.target - buildingsGoal.current) + " 座，你背包里的材料够建一座。", "The building goal still needs " + Math.max(0, buildingsGoal.target - buildingsGoal.current) + " more, and you carry enough to build one."),
          say("鸡舍和畜棚还能解锁动物。", "A coop or barn also unlocks animals.")
        ]);
      }
    }

    // 10. Make a friend.
    const friendsGoal = goalRow("friends");
    const heartsShort = unrevealed.length > 0 && hearts < heartCost;
    if (friendsGoal && !friendsGoal.done) {
      push(80, "town", "friend", [
        say("「广交朋友」还差 " + Math.max(0, friendsGoal.target - friendsGoal.current) + " 位。", "The friends goal still needs " + Math.max(0, friendsGoal.target - friendsGoal.current) + " more."),
        say("送对方喜欢的类别得 2 颗爱心，生日当季再加 1 颗。", "A loved category gives 2 hearts, and a birthday in this season adds 1.")
      ]);
    } else if (heartsShort) {
      push(70, "town", "friend", [
        say("翻一个房间要 " + heartCost + " 颗爱心，现在只有 " + hearts + " 颗。", "Revealing a room costs " + heartCost + " heart(s) and you have " + hearts + "."),
        say("交一个朋友至少得 1 颗爱心，送喜欢的礼物得 2 颗。", "Making a friend gives at least 1 heart, and 2 for a loved gift.")
      ]);
    }

    // 11. Fishing.
    const fishTrack = view.fish_track || [];
    if (fishTrack.length) {
      const fishGoal = goalOpen("legendary");
      const fishNeed = (needs.fish || 0) + (needs.legendary || 0) + (needs.crab || 0);
      const waters = [
        ["mountain", "fish_lake", "lake"],
        ["forest", "fish_river", "river"],
        ["beach", "fish_ocean", "ocean"]
      ];
      waters.forEach((row) => {
        const matches = fishTrack.filter((entry) => ((catalog.resources || {})[base(entry)] || {}).water === row[2]).length;
        if (!matches || !actionOpen(row[0], row[1])) return;
        push(fishGoal ? 74 : (fishNeed ? 60 : 34), row[0], row[1], [
          say("鱼道上有 " + matches + " 条这个水域的鱼，每个对应骰面钓走最值钱的一条。", "The track holds " + matches + " fish for this water, and each matching die face takes the most valuable one."),
          fishGoal ? say("「钓起传说之鱼」还没完成，渔夫职业还能多掷 1 颗骰子。", "The legendary-fish goal is still open, and the Fisher profession rolls one extra die.") : ""
        ]);
      });
    }

    // 12. Store: seeds and sales.
    const seeds = (catalog.seeds || {})[view.season] || [];
    const emptySlot = field.some((slot) => slot == null);
    const goldGoal = goalRow("gold");
    if ((seeds.length || built.includes("greenhouse")) && emptySlot && gold >= 1) {
      push(needs.crop || (goldGoal && !goldGoal.done) ? 52 : 36, "town", "shop", [
        say("田里还有空位，花 1 金币买种子，买下立刻种下。", "The field has an empty slot. A seed costs 1 gold and is planted at once."),
        say("之后浇水让作物走到最右格就能收获。", "Water afterwards to move the crop to the last slot and harvest it.")
      ]);
    } else if (goldGoal && !goldGoal.done && inventory.length) {
      push(44, "town", "shop", [
        say("「攒下金币」还差 " + Math.max(0, goldGoal.target - goldGoal.current) + "，杂货店可以卖资源。", "The gold goal still needs " + Math.max(0, goldGoal.target - goldGoal.current) + ", and the store buys resources.")
      ]);
    }

    candidates.sort((first, second) => second.weight - first.weight);
    candidates.slice(0, MAX_ITEMS - 1).forEach((candidate) => add(candidate.title, candidate.reasons));

    if (where && (turn.moves_left || 0) > 0 && (turn.actions_left || 0) >= 2) {
      add(say("两个行动之间移动 1 次", "Move once between your two actions"),
        [say("移动不花行动，路上还能捡最多 " + (turn.forage_limit || 1) + " 个采集或树木版块。", "Moving costs no action and you may pick up to " + (turn.forage_limit || 1) + " forage or tree tile(s) on the way.")]);
    } else if (!where) {
      add(say("点一个地点卡开始第 1 个行动", "Press a location card to take your first action"),
        [say("回合开始时你还没有位置，点哪个地点就在哪里行动。", "You start the turn without a location, so your first press decides where you act.")]);
    }

    if (model.items.length < MAX_ITEMS) effectAdvice();

    model.notes.push(say("行动做完后再按 End Turn；回合结束效果不占行动次数。", "Press End Turn when your actions are done. Turn-end effects cost no action."));
    if (unrevealed.length && hearts < heartCost) {
      model.notes.push(say("爱心不够翻房间（要 " + heartCost + " 颗，现在 " + hearts + " 颗）：去博物馆捐古物或交朋友都能拿爱心。", "Not enough hearts to reveal a room (" + heartCost + " needed, " + hearts + " now): donate to the museum or make a friend."));
    }
    return model;
  };
})();
