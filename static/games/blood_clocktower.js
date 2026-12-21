(() => {
  "use strict";

  const GAME_ID = "blood_clocktower";
  const EXPLAIN_ATTR = "data-boc-explain";
  const el = (name) => document.getElementById("bloodClocktower" + name);
  const panel = el("Panel");

  const BOC_HELP_CONFIG = {
    gameId: GAME_ID,
    title: { zh: "血染钟楼 · 暗流涌动", en: "Blood on the Clocktower · Trouble Brewing" },
    basic: {
      win: {
        zh: "善良阵营要找出并处决恶魔（😈），邪恶阵营要撑到只剩两名玩家存活。",
        en: "The good team wins by finding and executing the Demon (😈). The evil team wins when only two players are left alive."
      },
      turn: {
        zh: "夜晚有能力的玩家暗选目标，天亮后全员讨论、提名（🗳️）并表决，每天最多处决一人。",
        en: "At night, players with abilities pick targets in secret. By day everyone discusses, nominates (🗳️) and votes, and at most one player is executed per day."
      },
      key: {
        zh: "死者不会出局，还保留一张幽灵票。说书人只负责发信息和裁决，不参与胜负。",
        en: "Dead players stay in the game and keep one ghost vote. The Storyteller only hands out information and rules on disputes, and never takes a side."
      }
    },
    sections: [
      {
        id: "flow",
        label: { zh: "流程", en: "Flow" },
        html: {
          zh: "<p>一局分为夜晚和白天，循环进行，直到一方达成胜利条件。</p>"
            + "<ol>"
            + "<li>首夜没有击杀。7 人及以上时，邪恶阵营会得知队友和三个不在场的善良角色。</li>"
            + "<li>从第二夜起，恶魔每晚击杀一人，投毒者、僧侣、占卜师、管家在恶魔行动前后结算。</li>"
            + "<li>天亮后说书人把夜晚结果和私人情报发给对应玩家。</li>"
            + "<li>白天自由讨论。任何存活玩家都可以提名另一名玩家，随后全员表决。</li>"
            + "<li>得票达到存活人数的一半且严格最多的人进入处决台，黄昏时被处决。</li>"
            + "</ol>"
            + "<p>说书人可以是规则引擎，也可以是房间里的 Agent。Agent 只在合法选项里挑选结果，不会破坏规则。</p>",
          en: "<p>A game alternates between night and day until one team meets its win condition.</p>"
            + "<ol>"
            + "<li>There is no kill on the first night. With seven or more players the evil team learns its teammates and three good roles that are not in play.</li>"
            + "<li>From night two the Demon kills one player each night, and the Poisoner, Monk, Fortune Teller and Butler resolve around that kill.</li>"
            + "<li>At dawn the Storyteller hands out the night results and private information.</li>"
            + "<li>During the day anyone alive may nominate another player, and then everyone votes.</li>"
            + "<li>A nominee who reaches half of the living players and strictly outpolls every other nominee goes on the block and is executed at dusk.</li>"
            + "</ol>"
            + "<p>The Storyteller can be the rules engine or the room Agent. The Agent only picks among legal outcomes and can never break the rules.</p>"
        }
      },
      {
        id: "teams",
        label: { zh: "四个阵营", en: "Four teams" },
        html: {
          zh: "<p>暗流涌动共有 22 个角色，按四个阵营配置人数。</p>"
            + "<ul>"
            + "<li>镇民（🏘️）是善良阵营的主力，多数人每晚或白天能拿到情报。</li>"
            + "<li>外来者（🏚️）属于善良阵营，但能力通常对自己不利，还可能不知不觉帮倒忙。</li>"
            + "<li>爪牙（🗡️）属于邪恶阵营，知道恶魔是谁，负责搅局和掩护。</li>"
            + "<li>恶魔（😈）每晚击杀一人，是善良阵营唯一需要处决的目标。</li>"
            + "</ul>"
            + "<p>人数越多，爪牙越多。男爵在场时，会额外加入两名外来者。</p>",
          en: "<p>Trouble Brewing has 22 roles split across four teams, and the player count decides how many of each are used.</p>"
            + "<ul>"
            + "<li>Townsfolk (🏘️) are the backbone of the good team, and most of them gain information at night or by day.</li>"
            + "<li>Outsiders (🏚️) are also good, but their abilities usually burden them and can mislead the town.</li>"
            + "<li>Minions (🗡️) are evil, know who the Demon is, and exist to confuse and cover.</li>"
            + "<li>The Demon (😈) kills one player each night and is the only player good must execute.</li>"
            + "</ul>"
            + "<p>More players means more Minions. When the Baron is in play, two extra Outsiders are added.</p>"
        }
      },
      {
        id: "night",
        label: { zh: "夜晚", en: "Night" },
        html: {
          zh: "<p>夜晚行动按固定顺序结算：投毒者先下毒，僧侣再保护，恶魔最后击杀，然后处理死亡和信息。</p>"
            + "<ul>"
            + "<li>投毒者的毒会持续到第二天结束。中毒的玩家能力失效，并可能收到假信息。</li>"
            + "<li>僧侣保护的人当晚不会被恶魔杀死，但僧侣不能保护自己。</li>"
            + "<li>士兵不会被恶魔杀死，除非他中毒。</li>"
            + "<li>小恶魔可以选自己，传位给一名存活的爪牙。</li>"
            + "<li>守鸦人当晚死亡时会被唤醒，选一名玩家得知其角色。</li>"
            + "</ul>"
            + "<p>本局只在第二夜及之后的夜晚才有恶魔击杀。首夜只有信息和下毒。</p>",
          en: "<p>Night actions resolve in a fixed order: the Poisoner poisons, the Monk protects, the Demon kills, and then deaths and information are handled.</p>"
            + "<ul>"
            + "<li>Poison lasts until the end of the next day. A poisoned player has no ability and may receive false information.</li>"
            + "<li>The Monk's target survives the Demon that night, but a Monk can never protect himself.</li>"
            + "<li>The Soldier survives the Demon unless poisoned.</li>"
            + "<li>The Imp may target himself and pass the Demon to a living Minion.</li>"
            + "<li>The Ravenkeeper wakes when he dies at night and learns one player's role.</li>"
            + "</ul>"
            + "<p>The Demon only kills from night two onward. The first night is for information and poison only.</p>"
        }
      },
      {
        id: "day",
        label: { zh: "白天与表决", en: "Day and voting" },
        html: {
          zh: "<p>每名玩家每天只能提名一次，也只能被提名一次。被提名者得到的赞成票达到存活人数的一半，并且严格多于当天其他被提名者，才进入处决台。</p>"
            + "<ul>"
            + "<li>平票时处决台清空，当天无人被处决。</li>"
            + "<li>每天最多处决一人。</li>"
            + "<li>死者只剩一张幽灵票，用掉后不能再投。</li>"
            + "<li>管家只有在主人投赞成票时，管家自己的票才计入。</li>"
            + "<li>白天结束时，存活玩家过半数选择结束白天就会入夜。</li>"
            + "</ul>"
            + "<p>公开声称只是帮你整理发言记录，不会改变任何角色的真实能力。</p>",
          en: "<p>Each player may nominate once per day and be nominated once per day. A nominee goes on the block only by reaching half of the living players and strictly outpolling every other nominee of that day.</p>"
            + "<ul>"
            + "<li>A tie clears the block, so nobody is executed that day.</li>"
            + "<li>At most one execution happens per day.</li>"
            + "<li>A dead player has a single ghost vote and cannot vote after spending it.</li>"
            + "<li>The Butler's vote counts only when his master votes yes.</li>"
            + "<li>When a majority of the living players choose to end the day, night falls.</li>"
            + "</ul>"
            + "<p>A public claim only keeps the discussion readable and never changes what a role can do.</p>"
        }
      },
      {
        id: "ending",
        label: { zh: "胜负", en: "Winning" },
        html: {
          zh: "<ul>"
            + "<li>恶魔死亡时善良阵营获胜。</li>"
            + "<li>只剩两名玩家存活时邪恶阵营获胜。</li>"
            + "<li>圣徒被处决时邪恶阵营立刻获胜。</li>"
            + "<li>仅剩三人存活且当天无人被处决时，健康的市长让善良阵营获胜。</li>"
            + "<li>恶魔死亡时若仍有五人存活，健康的红唇女郎会变成新的小恶魔。</li>"
            + "</ul>"
            + "<p>游戏结束后会公开完整魔典和说书人的裁决记录。</p>",
          en: "<ul>"
            + "<li>Good wins when the Demon dies.</li>"
            + "<li>Evil wins when only two players are alive.</li>"
            + "<li>Evil wins at once if the Saint is executed.</li>"
            + "<li>If exactly three players live and nobody is executed that day, a healthy Mayor wins the game for good.</li>"
            + "<li>If the Demon dies while five or more players live, a healthy Scarlet Woman becomes the new Imp.</li>"
            + "</ul>"
            + "<p>When the game ends the full Grimoire and the Storyteller's rulings are revealed.</p>"
        }
      },
      {
        id: "icons",
        label: { zh: "图标速查", en: "Icons" },
        html: {
          zh: "<p>镇民（🏘️） · 外来者（🏚️） · 爪牙（🗡️） · 恶魔（😈） · 提名（🗳️） · 赞成（✅） · 反对（❌） · 猎手开枪（🔫） · 结束白天（🌙）</p>"
            + "<p>席位卡片上的标记：处决台（⚖️）表示当前会被处决的人，幽灵（👻）表示死者还剩幽灵票。</p>",
          en: "<p>Townsfolk (🏘️) · Outsider (🏚️) · Minion (🗡️) · Demon (😈) · Nominate (🗳️) · Yes (✅) · No (❌) · Slayer shot (🔫) · End day (🌙)</p>"
            + "<p>Seat marks: the block (⚖️) shows who would be executed right now, and the ghost (👻) shows a dead player who still has a ghost vote.</p>"
        }
      }
    ]
  };

  const BOC_EXPLAIN = {
    status: {
      zh: "当前阶段和计时。第几天第几夜、存活人数、表决门槛和本局说书人类型都显示在这里。",
      en: "The current phase and clock. It shows the day and night number, the living count, the vote threshold and which Storyteller runs this game."
    },
    role: {
      zh: "你的角色卡。只有你和邪恶队友（7 人以上）能看到真实角色，能力说明写的是你这个角色在本局的作用。",
      en: "Your role card. Only you and your evil teammates (at seven or more players) can see real roles. The ability text explains what your role does in this game."
    },
    evil: {
      zh: "邪恶阵营的首夜情报。7 人及以上时恶魔会得知爪牙和三个不在场的善良角色，爪牙会得知恶魔是谁。",
      en: "First-night knowledge for the evil team. At seven or more players the Demon learns the Minions and three good roles not in play, and each Minion learns who the Demon is."
    },
    claim: {
      zh: "公开声称。选一个角色让全桌知道你的说法，方便整理发言。它不会改变任何能力，只是记录。",
      en: "Public claim. Pick a role so the whole table knows what you say you are. It never changes an ability and is only a record."
    },
    claim_btn: {
      zh: "把你选中的角色登记为公开声称。邪恶阵营通常会声称一个不在场的善良角色。",
      en: "Register the selected role as your public claim. Evil players usually claim a good role that is not in play."
    },
    retract: {
      zh: "撤回公开声称。之后别人会看到你还没有声称任何角色。",
      en: "Retract your public claim so that you show no claimed role again."
    },
    circle: {
      zh: "城镇席位。每张卡片是一名玩家，显示座位号、存活状态、公开声称和当天的提名标记。",
      en: "Town seats. Each card is one player with a seat number, life status, public claim and the day's nomination marks."
    },
    seat: {
      zh: "玩家席位。亮起的席位可以点选为目标：夜晚行动、提名或猎手开枪都用它。被划掉名字的人已经死亡。",
      en: "A player seat. Highlighted seats can be picked as a target for a night action, a nomination or a Slayer shot. A struck-through name means the player is dead."
    },
    actions: {
      zh: "行动区。按钮会随阶段变化：夜晚选目标、白天提名和表决、黎明黄昏点 Next。",
      en: "The action area. Its buttons change with the phase: pick night targets, nominate and vote by day, and press Next at dawn and dusk."
    },
    night: {
      zh: "提交夜晚行动。选够目标数量后按下，行动会在所有人提交或超时后统一结算。",
      en: "Submit the night action. Pick the required number of targets and press. Actions resolve together once everyone has submitted or time runs out."
    },
    nominate: {
      zh: "提名。先在席位里点选一名玩家，再按这里发起表决。每人每天只能提名一次。",
      en: "Nominate. Pick one player among the seats, then press here to open a vote. Each player may nominate only once per day."
    },
    vote: {
      zh: "表决记录。显示谁提名了谁、门槛是多少、每个人投了赞成还是反对，以及谁进入了处决台。",
      en: "The vote record. It shows who nominated whom, the threshold, how each player voted, and who is on the block."
    },
    vote_yes: {
      zh: "投赞成票，同意处决被提名者。得票达到存活人数的一半才有效。",
      en: "Vote yes to execute the nominee. The vote only counts when it reaches half of the living players."
    },
    vote_no: {
      zh: "投反对票，不同意处决被提名者。",
      en: "Vote no and refuse to execute the nominee."
    },
    slay: {
      zh: "猎手开枪。全局只有一次机会，如果目标真是恶魔且你清醒，恶魔立刻死亡。",
      en: "Slayer shot. You get one shot per game, and if the target is truly the Demon while you are healthy, the Demon dies at once."
    },
    end_day: {
      zh: "结束白天。存活玩家过半数都选择结束，白天就会结束并进入夜晚。",
      en: "End the day. Once a majority of the living players choose this, the day ends and night falls."
    },
    next: {
      zh: "确认看完黎明或黄昏的结算。全员都点过之后才进入下一阶段。",
      en: "Confirm that you have read the dawn or dusk result. The next phase starts only after everyone has pressed it."
    },
    block: {
      zh: "处决台。当前得票最多且达到门槛的人，黄昏时会被处决。",
      en: "The block. The player with the most votes who also met the threshold will be executed at dusk."
    },
    info: {
      zh: "你的私人情报。说书人每晚发给能力者的信息只在这里显示，不会公开给其他人。",
      en: "Your private information. What the Storyteller tells your ability each night appears only here and is never shown to anyone else."
    },
    log: {
      zh: "公开记录。夜晚死亡、提名、表决和处决结果按时间倒序列出。",
      en: "The public log. Night deaths, nominations, votes and executions are listed in reverse order."
    },
    result: {
      zh: "终局。显示获胜阵营、胜利原因、完整魔典和说书人裁决记录。",
      en: "The endgame. It shows the winning team, the reason, the full Grimoire and the Storyteller's rulings."
    },
    grimoire: {
      zh: "完整魔典。每名玩家的真实角色、存活状态和公开声称都会在这里公开。",
      en: "The full Grimoire. Every player's real role, life status and public claim is revealed here."
    },
    storyteller: {
      zh: "说书人裁决记录。列出每一项裁决的来源（规则或 Agent）、是否回退和备注。",
      en: "The Storyteller's rulings. Each entry lists its source (rules or Agent), whether it fell back, and the note."
    }
  };

  let view = null;
  let activeRoom = null;
  let pending = false;
  let pendingRevision = null;
  let selection = [];
  let selectionKey = "";
  let configSignature = null;
  let agentEnablePending = false;
  let agentEnableError = "";
  let helpWidget = null;
  let explainWidget = null;
  let hintWidget = null;
  let feedback = null;
  let claimOptionsKey = "";

  const PHASE_TEXT = {
    storyteller: { zh: "说书人裁决中", en: "Storyteller is deciding" },
    night: { zh: "夜晚", en: "Night" },
    night_rk: { zh: "夜晚 · 守鸦人", en: "Night · Ravenkeeper" },
    dawn_review: { zh: "黎明 · 夜晚结算", en: "Dawn · night results" },
    day: { zh: "白天 · 讨论与提名", en: "Day · discuss and nominate" },
    dusk_review: { zh: "黄昏 · 处决结果", en: "Dusk · execution result" },
    game_over: { zh: "本局结束", en: "Game over" }
  };

  const NIGHT_PROMPT = {
    imp: {
      zh: "选择今晚要击杀的玩家。你也可以选自己，把恶魔传给一名存活的爪牙。",
      en: "Choose a player to kill tonight. You may also pick yourself to pass the Demon to a living Minion."
    },
    poisoner: {
      zh: "选择今晚要下毒的玩家，他会中毒到明天结束。",
      en: "Choose a player to poison. They stay poisoned until the end of tomorrow."
    },
    monk: {
      zh: "选择另一名玩家，今晚保护他不受恶魔伤害。",
      en: "Choose another player to protect from the Demon tonight."
    },
    fortune_teller: {
      zh: "选择两名玩家，你会得知其中是否有恶魔。",
      en: "Choose two players to learn whether a Demon is among them."
    },
    butler: {
      zh: "选择你的主人。只有主人投赞成票时，你的票才计入。",
      en: "Choose your master. Your vote counts only when your master votes yes."
    }
  };

  const language = () => (typeof window.obgHelpLang === "function" && window.obgHelpLang() === "en" ? "en" : "zh");
  const tr = (zh, en) => (language() === "en" ? en : zh);

  const ownId = () => view?.you?.player_id || (typeof playerId !== "undefined" ? playerId : null);
  const active = () => typeof currentGameType === "undefined" || currentGameType === GAME_ID;
  const connected = () => typeof socket !== "undefined" && socket.connected
    && (typeof roomSessionReady === "undefined" || roomSessionReady);
  const legal = (type) => Boolean(view?.legal_actions?.includes(type));
  const can = (type) => connected() && !pending && legal(type);
  const playerById = (pid) => (view?.players || []).find((player) => player.player_id === pid) || null;
  const nameFor = (pid) => playerById(pid)?.name || pid || "—";
  const roleById = (roleId) => (view?.roles || []).find((role) => role.id === roleId) || null;
  const roleName = (roleId) => {
    const role = roleById(roleId);
    return role ? tr(role.zh, role.en) : (roleId || "—");
  };
  const teamLabel = (team) => {
    const info = view?.teams?.[team];
    return info ? tr(info.zh, info.en) : (team || "");
  };
  const setText = (name, value) => {
    const element = el(name);
    if (element) element.textContent = value;
  };
  const setHidden = (name, hidden) => {
    const element = el(name);
    if (element) element.hidden = hidden;
  };
  const node = (tag, cls, text) => {
    const element = document.createElement(tag);
    if (cls) element.className = cls;
    if (text != null) element.textContent = text;
    return element;
  };
  const esc = (value) => String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

  function targetables() {
    if (!view) return { list: [], max: 1 };
    if (view.phase === "night" && legal("night_action") && view.night_prompt) {
      return { list: view.night_prompt.targets || [], max: view.night_prompt.pick || 1 };
    }
    if (view.phase === "night_rk" && legal("ravenkeeper") && view.rk_prompt) {
      return { list: view.rk_prompt.targets || [], max: 1 };
    }
    if (view.phase === "day") {
      const allowed = new Set();
      if (legal("nominate")) (view.nominate_targets || []).forEach((pid) => allowed.add(pid));
      if (legal("slay")) (view.slay_targets || []).forEach((pid) => allowed.add(pid));
      return { list: [...allowed], max: 1 };
    }
    return { list: [], max: 1 };
  }

  function pruneSelection() {
    const targets = targetables();
    selection = selection.filter((pid) => targets.list.includes(pid)).slice(0, targets.max);
  }

  function toggleSeat(pid) {
    const targets = targetables();
    if (!targets.list.includes(pid)) return;
    const index = selection.indexOf(pid);
    if (index >= 0) {
      selection.splice(index, 1);
    } else if (targets.max <= 1) {
      selection = [pid];
    } else {
      if (selection.length >= targets.max) selection.shift();
      selection.push(pid);
    }
    renderSeats();
    renderActions();
  }

  function renderStatus() {
    const phase = view?.phase;
    const text = !view
      ? tr("等待开始", "Waiting to start")
      : (PHASE_TEXT[phase] ? tr(PHASE_TEXT[phase].zh, PHASE_TEXT[phase].en) : phase);
    setText("Phase", text);
    setText("Clock", view ? tr("第 " + view.day + " 天 · 第 " + view.night + " 夜", "Day " + view.day + " · Night " + view.night) : "");
    setText("Alive", view ? tr("存活 " + view.alive_count, view.alive_count + " alive") : "");
    const threshold = view?.vote?.threshold;
    setText("Threshold", threshold ? tr("门槛 " + threshold + " 票", "Threshold " + threshold) : "");
    setHidden("Threshold", !threshold);
    const mode = view?.storyteller?.mode;
    setText("Storyteller", mode === "agent" ? tr("Agent 说书人", "Agent Storyteller") : tr("规则说书人", "Rules Storyteller"));
    setHidden("Storyteller", !mode);
  }

  function renderClaimOptions() {
    const select = el("ClaimSelect");
    if (!select) return;
    const roles = view?.roles || [];
    const key = roles.map((role) => role.id).join(",") + ":" + language();
    if (key !== claimOptionsKey) {
      claimOptionsKey = key;
      const previous = select.value;
      select.replaceChildren();
      const order = ["townsfolk", "outsider", "minion", "demon"];
      order.forEach((team) => {
        const groupRoles = roles.filter((role) => role.team === team);
        if (!groupRoles.length) return;
        const group = document.createElement("optgroup");
        group.label = teamLabel(team);
        groupRoles.forEach((role) => {
          const option = document.createElement("option");
          option.value = role.id;
          option.textContent = (role.emoji ? role.emoji + " " : "") + tr(role.zh, role.en);
          group.append(option);
        });
        select.append(group);
      });
      if (previous) select.value = previous;
    }
    const claimed = view?.you?.claim;
    if (claimed && select.value !== claimed) select.value = claimed;
  }

  function renderMe() {
    const you = view?.you;
    setText("RoleEmoji", you?.role_emoji || "🎭");
    setText("RoleName", you ? (tr(you.role_zh, you.role_en) || "—") : "—");
    const badge = el("RoleTeam");
    if (badge) {
      badge.textContent = you?.team === "evil" ? tr("邪恶阵营", "Evil team") : tr("善良阵营", "Good team");
      badge.classList.toggle("is-evil", you?.team === "evil");
    }
    setText("RoleAbility", you ? tr(you.ability_zh, you.ability_en) : tr("开局后会发到你的角色。", "Your role is dealt once the game starts."));
    const ghost = el("Ghost");
    if (ghost) {
      ghost.hidden = !you || you.alive;
      ghost.textContent = you?.ghost_vote
        ? tr("已死亡 · 还剩 1 张幽灵票", "Dead · 1 ghost vote left")
        : tr("已死亡 · 幽灵票已用", "Dead · ghost vote spent");
    }
    const evilBox = el("EvilInfo");
    if (evilBox) {
      const lines = [];
      if (you?.team === "evil") {
        const mates = (view.evil_team || []).filter((mate) => mate.player_id !== you.player_id);
        if (mates.length) {
          lines.push(tr("队友：", "Teammates: ") + mates
            .map((mate) => nameFor(mate.player_id) + "（" + roleName(mate.role) + "）").join("、"));
        } else if ((view.players || []).length < 7) {
          lines.push(tr("不足 7 人：邪恶阵营不会得知队友。", "Under 7 players: the evil team learns no teammates."));
        }
        if ((view.bluffs || []).length) {
          lines.push(tr("不在场的善良角色：", "Good roles not in play: ") + view.bluffs.map(roleName).join("、"));
        }
        if (you.master) lines.push(tr("你的主人：", "Your master: ") + nameFor(you.master));
      }
      evilBox.hidden = !lines.length;
      evilBox.replaceChildren(...lines.map((line) => node("div", "", line)));
    }
    renderClaimOptions();
    const claimable = can("claim");
    const select = el("ClaimSelect");
    if (select) select.disabled = !claimable;
    const claimBtn = el("ClaimBtn");
    if (claimBtn) claimBtn.disabled = !claimable || !select?.value;
    const retractBtn = el("RetractBtn");
    if (retractBtn) retractBtn.disabled = !claimable || !you?.claim;
    setText("ClaimLabel", tr("公开声称", "Public claim"));
    setText("ClaimBtn", "Claim");
    setText("RetractBtn", "Retract");
  }

  function renderSeats() {
    const container = el("Seats");
    if (!container) return;
    const targets = targetables();
    const block = view?.day_state?.block;
    const me = ownId();
    const mates = new Map((view?.evil_team || []).map((mate) => [mate.player_id, mate.role]));
    const review = view?.phase === "dawn_review" || view?.phase === "dusk_review";
    container.replaceChildren();
    (view?.players || []).forEach((player) => {
      const button = node("button", "boc-seat");
      button.type = "button";
      button.dataset.pid = player.player_id;
      button.setAttribute(EXPLAIN_ATTR, "seat");
      const targetable = targets.list.includes(player.player_id);
      const knownRole = player.role;
      const knownEvil = mates.has(player.player_id)
        || (player.player_id === me && view?.you?.team === "evil");
      button.classList.toggle("is-targetable", targetable);
      button.classList.toggle("is-me", player.player_id === me);
      button.classList.toggle("is-dead", !player.alive);
      button.classList.toggle("is-selected", selection.includes(player.player_id));
      button.classList.toggle("is-block", block?.player_id === player.player_id);
      button.classList.toggle("is-evil", knownEvil);
      button.disabled = !targetable;
      button.setAttribute("aria-pressed", String(selection.includes(player.player_id)));

      const top = node("span", "boc-seat-top");
      top.append(node("span", "boc-seat-num", String(player.seat)));
      const name = node("span", "boc-seat-name", player.name + (player.player_id === me ? tr("（你）", " (you)") : ""));
      top.append(name);
      if (player.is_bot) top.append(node("span", "boc-mark", "Bot"));
      button.append(top);

      const claim = node("span", "boc-seat-claim");
      if (player.claim) {
        claim.textContent = (player.claim_emoji ? player.claim_emoji + " " : "") + tr(player.claim_zh, player.claim_en);
        claim.classList.toggle("is-evil-claim", player.claim_team === "minion" || player.claim_team === "demon");
      } else {
        claim.textContent = tr("未声称角色", "No claim");
      }
      if (knownRole) {
        claim.textContent += " · " + tr("真实：", "Real: ") + (player.role_emoji ? player.role_emoji + " " : "") + tr(player.role_zh, player.role_en);
      }
      button.append(claim);

      const marks = node("span", "boc-seat-marks");
      if (block?.player_id === player.player_id) {
        marks.append(node("span", "boc-mark is-alert", "⚖️ " + tr("处决台 " + block.votes + " 票", "Block " + block.votes)));
      }
      if (!player.alive) {
        marks.append(node("span", "boc-mark", player.ghost_vote
          ? "👻 " + tr("已死亡 · 有幽灵票", "Dead · ghost vote")
          : tr("已死亡 · 无票", "Dead · no vote")));
      }
      if (view?.phase === "day") {
        if (player.nominated_today) marks.append(node("span", "boc-mark", tr("今日被提名", "Nominated today")));
        if (player.has_nominated_today) marks.append(node("span", "boc-mark", tr("今日已提名", "Has nominated")));
      }
      if (review && player.ready) marks.append(node("span", "boc-mark", tr("已确认", "Ready")));
      if (marks.childElementCount) button.append(marks);
      button.addEventListener("click", () => toggleSeat(player.player_id));
      container.append(button);
    });
    const hint = el("CircleHint");
    if (hint) {
      hint.textContent = targets.list.length
        ? tr("点亮的席位可以点选，最多选 " + targets.max + " 人。", "Highlighted seats are selectable, up to " + targets.max + ".")
        : tr("当前没有需要选择的目标。", "No target to pick right now.");
    }
  }

  function button(label, key, onClick, options = {}) {
    const element = node("button", options.cls || "", label);
    element.type = "button";
    element.disabled = Boolean(options.disabled);
    element.setAttribute(EXPLAIN_ATTR, key);
    element.addEventListener("click", onClick);
    return element;
  }

  function renderActions() {
    const prompt = el("Prompt");
    const box = el("ActionButtons");
    if (!prompt || !box) return;
    box.replaceChildren();
    setText("ActionTitle", tr("你的行动", "Your move"));
    if (!view) {
      prompt.textContent = tr("等待开局。", "Waiting for the game to start.");
      return;
    }
    const phase = view.phase;
    const you = view.you;
    let text = "";
    if (phase === "storyteller") {
      text = tr("说书人正在裁决，稍等片刻。", "The Storyteller is deciding. Hold on.");
    } else if (phase === "night") {
      if (legal("night_action") && view.night_prompt) {
        const hint = NIGHT_PROMPT[view.night_prompt.kind];
        text = hint ? tr(hint.zh, hint.en) : tr("选择你的夜晚目标。", "Pick your night target.");
      } else if (you?.night_action) {
        const names = (you.night_action.targets || []).map(nameFor).join("、");
        text = tr("已提交夜晚行动（" + names + "），等待结算。", "Night action submitted (" + names + "). Waiting for the resolution.");
      } else {
        text = tr("夜晚进行中，等待其他玩家行动。", "Night is in progress. Waiting for the other players.");
      }
    } else if (phase === "night_rk") {
      text = legal("ravenkeeper")
        ? tr("你在今晚死去。选一名玩家，得知他的角色。", "You died tonight. Pick a player to learn their role.")
        : tr("守鸦人正在选择目标。", "The Ravenkeeper is choosing a target.");
    } else if (phase === "dawn_review") {
      const deaths = (view.last_dawn?.deaths || []).map(nameFor);
      text = (deaths.length
        ? tr("昨晚死亡：" + deaths.join("、") + "。", "Died last night: " + deaths.join(", ") + ".")
        : tr("昨晚无人死亡。", "Nobody died last night."))
        + " " + tr("看完后点 Next 进入白天。", "Press Next when you are ready for the day.");
    } else if (phase === "day") {
      if (view.vote) {
        text = tr(nameFor(view.vote.nominator) + " 提名了 " + nameFor(view.vote.nominee) + "，请表决。",
          nameFor(view.vote.nominator) + " nominated " + nameFor(view.vote.nominee) + ". Cast your vote.");
      } else if (!you?.alive) {
        text = tr("你已经死亡，只能用幽灵票表决。", "You are dead and may only vote with your ghost vote.");
      } else if (legal("nominate")) {
        text = tr("点选一名玩家后可以提名，或直接结束白天。", "Pick a player to nominate, or end the day.");
      } else {
        text = tr("你今天已经提名过了。", "You have already nominated today.");
      }
    } else if (phase === "dusk_review") {
      const executed = view.last_dusk?.executed;
      text = (executed
        ? tr("今天被处决的是 " + nameFor(executed) + "。", "Executed today: " + nameFor(executed) + ".")
        : tr("今天无人被处决。", "Nobody was executed today."))
        + " " + tr("看完后点 Next 进入夜晚。", "Press Next when you are ready for the night.");
    } else if (phase === "game_over") {
      text = tr("本局已经结束，可以查看下方的魔典。", "The game is over. The Grimoire is below.");
    }
    prompt.textContent = text;

    const targets = targetables();
    const ready = selection.length === targets.max && selection.every((pid) => targets.list.includes(pid));
    if (legal("night_action")) {
      box.append(button(tr("确认夜晚行动", "Confirm night action"), "night",
        () => send("night_action", { targets: [...selection] }),
        { cls: "boc-primary", disabled: !can("night_action") || !ready }));
    }
    if (legal("ravenkeeper")) {
      box.append(button(tr("确认选择", "Confirm choice"), "night",
        () => send("ravenkeeper", { target: selection[0] || null }),
        { cls: "boc-primary", disabled: !can("ravenkeeper") || !ready }));
    }
    if (legal("vote")) {
      box.append(button(tr("✅ 赞成", "✅ Yes"), "vote_yes", () => send("vote", { choice: "yes" }),
        { cls: "boc-danger", disabled: !can("vote") }));
      box.append(button(tr("❌ 反对", "❌ No"), "vote_no", () => send("vote", { choice: "no" }),
        { cls: "boc-good", disabled: !can("vote") }));
    }
    if (legal("nominate")) {
      const nominee = selection[0] ? nameFor(selection[0]) : "";
      box.append(button(nominee ? tr("提名 " + nominee, "Nominate " + nominee) : tr("提名", "Nominate"), "nominate",
        () => send("nominate", { target: selection[0] || null }),
        { cls: "boc-primary", disabled: !can("nominate") || !(view.nominate_targets || []).includes(selection[0]) }));
    }
    if (legal("slay")) {
      const shot = selection[0] ? nameFor(selection[0]) : "";
      box.append(button(shot ? tr("🔫 向 " + shot + " 开枪", "🔫 Shoot " + shot) : tr("🔫 猎手开枪", "🔫 Slayer shot"), "slay",
        () => send("slay", { target: selection[0] || null }),
        { cls: "boc-danger", disabled: !can("slay") || !(view.slay_targets || []).includes(selection[0]) }));
    }
    if (legal("end_day")) {
      box.append(button(tr("🌙 结束白天", "🌙 End day"), "end_day", () => send("end_day"),
        { disabled: !can("end_day") }));
    }
    if (legal("next_round")) {
      box.append(button("Next ▶", "next", () => send("next_round"),
        { cls: "boc-primary", disabled: !can("next_round") }));
    }
    const feedbackNode = el("Feedback");
    if (feedbackNode) {
      feedbackNode.textContent = feedback?.text || "";
      feedbackNode.classList.toggle("is-ok", Boolean(feedback?.ok));
    }
  }

  function renderVote() {
    const section = el("Vote");
    const body = el("VoteBody");
    const meta = el("VoteMeta");
    if (!section || !body || !meta) return;
    body.replaceChildren();
    setText("VoteTitle", tr("表决", "Vote"));
    const rows = [];
    const chips = (ballots, label) => {
      const wrap = node("div", "boc-vote-chips");
      wrap.append(node("span", "boc-muted", label));
      Object.entries(ballots || {}).forEach(([pid, choice]) => {
        wrap.append(node("span", "boc-chip " + (choice === "yes" ? "is-yes" : "is-no"),
          nameFor(pid) + " " + (choice === "yes" ? "✅" : "❌")));
      });
      return wrap;
    };
    let summary = "";
    if (view?.vote) {
      const vote = view.vote;
      const cast = Object.keys(vote.ballots || {}).length;
      const total = (vote.eligible || []).length;
      rows.push(node("div", "", tr(nameFor(vote.nominator) + " 提名 " + nameFor(vote.nominee),
        nameFor(vote.nominator) + " nominated " + nameFor(vote.nominee))));
      rows.push(chips(vote.ballots, tr("已投 " + cast + " / " + total + "：", "Cast " + cast + " / " + total + ": ")));
      summary = tr("门槛 " + vote.threshold + " 票", "Threshold " + vote.threshold);
    } else {
      const history = view?.day_state?.nominations || [];
      const last = history[history.length - 1];
      if (last) {
        rows.push(node("div", "", tr(nameFor(last.nominator) + " 提名 " + nameFor(last.nominee) + "：" + last.count + " 票，门槛 " + last.threshold,
          nameFor(last.nominator) + " nominated " + nameFor(last.nominee) + ": " + last.count + " votes, threshold " + last.threshold)));
        rows.push(chips(last.ballots, tr("投票：", "Ballots: ")));
        summary = last.met ? tr("达到门槛", "Reached the threshold") : tr("未达门槛", "Below the threshold");
      }
    }
    const block = view?.day_state?.block;
    if (block) {
      const line = node("div", "", "⚖️ " + tr("处决台：" + nameFor(block.player_id) + "（" + block.votes + " 票）",
        "On the block: " + nameFor(block.player_id) + " (" + block.votes + " votes)"));
      line.setAttribute(EXPLAIN_ATTR, "block");
      rows.push(line);
    }
    const endVotes = (view?.day_state?.end_day_votes || []).length;
    if (view?.phase === "day" && endVotes) {
      rows.push(node("div", "boc-muted", tr("已有 " + endVotes + " 人选择结束白天（需过半数）。",
        endVotes + " players chose to end the day (a majority is needed).")));
    }
    const ready = (view?.ready || []).length;
    if ((view?.phase === "dawn_review" || view?.phase === "dusk_review") && ready) {
      rows.push(node("div", "boc-muted", tr("已确认 " + ready + " / " + (view.players || []).length,
        "Confirmed " + ready + " / " + (view.players || []).length)));
    }
    section.hidden = !rows.length;
    meta.textContent = summary;
    body.append(...rows);
  }

  function renderInfo() {
    const list = el("InfoList");
    if (!list) return;
    setText("InfoTitle", tr("你的情报", "Your info"));
    list.replaceChildren();
    const entries = [...(view?.you?.info || [])].reverse();
    if (!entries.length) {
      list.append(node("li", "boc-list-empty", tr("还没有收到情报。", "No information yet.")));
      return;
    }
    entries.forEach((entry) => {
      const item = node("li", "is-night", tr(entry.zh, entry.en));
      list.append(item);
    });
  }

  function renderLog() {
    const list = el("LogList");
    if (!list) return;
    setText("LogTitle", tr("公开记录", "Public log"));
    list.replaceChildren();
    const entries = [...(view?.log || [])].reverse();
    if (!entries.length) {
      list.append(node("li", "boc-list-empty", tr("还没有公开记录。", "Nothing public yet.")));
      return;
    }
    entries.slice(0, 40).forEach((entry) => {
      const item = node("li", entry.kind === "end" ? "is-end" : "", tr(entry.zh, entry.en));
      list.append(item);
    });
  }

  function renderOver() {
    const section = el("Over");
    if (!section) return;
    const over = Boolean(view?.game_over);
    section.hidden = !over;
    if (!over) return;
    const good = view.winning_team === "good";
    setText("OverTitle", good ? tr("🏆 善良阵营获胜", "🏆 Good wins") : tr("🏆 邪恶阵营获胜", "🏆 Evil wins"));
    const winners = (view.winner || []).map(nameFor).join("、");
    const reason = view.win_reason ? tr(view.win_reason.zh, view.win_reason.en) : "";
    setText("OverReason", reason + (winners ? " " + tr("获胜玩家：" + winners, "Winners: " + winners) : ""));
    const grimoire = el("Grimoire");
    if (grimoire) {
      grimoire.replaceChildren();
      (view.grimoire || []).forEach((row) => {
        const role = roleById(row.role);
        const evil = row.team === "minion" || row.team === "demon";
        const card = node("div", "boc-grimoire-row" + (evil ? " is-evil" : "") + (row.alive ? "" : " is-dead"));
        card.append(node("strong", "", row.seat + " · " + row.name));
        card.append(node("div", "", (role?.emoji ? role.emoji + " " : "") + roleName(row.role) + " · " + teamLabel(row.team)));
        if (row.believed && row.believed !== row.role) {
          card.append(node("div", "boc-muted", tr("以为自己是：", "Believes they are: ") + roleName(row.believed)));
        }
        if (row.claim) card.append(node("div", "boc-muted", tr("声称：", "Claimed: ") + roleName(row.claim)));
        card.append(node("div", "boc-muted", row.alive ? tr("存活", "Alive") : tr("已死亡", "Dead")));
        grimoire.append(card);
      });
    }
    const storyteller = el("StorytellerList");
    if (storyteller) {
      setText("StorytellerSummary", tr("说书人裁决记录", "Storyteller log"));
      storyteller.replaceChildren();
      const log = view.storyteller?.log || [];
      if (!log.length) {
        storyteller.append(node("li", "boc-list-empty", tr("没有裁决记录。", "No rulings recorded.")));
      }
      [...log].reverse().forEach((entry) => {
        const source = entry.source === "agent" ? "Agent" : (entry.source === "fallback" ? tr("回退规则", "Rule fallback") : tr("规则", "Rules"));
        const kinds = Object.keys(entry.choices || {}).join(", ");
        const fallbacks = (entry.fallbacks || []).length;
        let text = tr("第 " + entry.night + " 夜 · 第 " + entry.day + " 天", "Night " + entry.night + " · Day " + entry.day)
          + " · " + source + " · " + kinds;
        if (fallbacks) text += " · " + tr("回退 " + fallbacks + " 项", fallbacks + " fallback(s)");
        if (entry.note) text += " · " + entry.note;
        storyteller.append(node("li", "", text));
      });
    }
  }

  function deadlineForView() {
    const deadlines = view?.deadlines || {};
    if (!view) return null;
    if (view.phase === "night" || view.phase === "night_rk") return deadlines.night;
    if (view.phase === "dawn_review" || view.phase === "dusk_review") return deadlines.review;
    if (view.vote) return deadlines.vote;
    if (view.phase === "day") return deadlines.day;
    return null;
  }

  function updateCountdown() {
    const pill = el("Countdown");
    if (!pill) return;
    const at = deadlineForView();
    if (!at) {
      pill.hidden = true;
      return;
    }
    const remaining = Math.max(0, Math.round((at - Date.now()) / 1000));
    pill.hidden = false;
    pill.textContent = "⏱ " + Math.floor(remaining / 60) + ":" + String(remaining % 60).padStart(2, "0");
    pill.classList.toggle("is-warn", remaining <= 20);
  }

  function render() {
    if (!panel) return;
    if (view) {
      const key = [view.phase, view.window_id, view.day, view.night].join(":");
      if (key !== selectionKey) {
        selectionKey = key;
        selection = [];
        pending = false;
        pendingRevision = null;
        feedback = null;
      }
      pruneSelection();
    }
    renderStatus();
    renderMe();
    renderSeats();
    renderActions();
    renderVote();
    renderInfo();
    renderLog();
    renderOver();
    updateCountdown();
    if (explainWidget?.isActive?.()) explainWidget.refresh();
    hintWidget?.refresh?.();
  }

  function send(type, extra = {}) {
    if (!view || !can(type) || typeof sendAction !== "function") return;
    pending = true;
    pendingRevision = view.revision;
    feedback = null;
    render();
    sendAction({ type, game_token: view.game_token, window_id: view.window_id, ...extra });
  }

  function suspicionScores() {
    const result = new Map();
    const you = view?.you;
    if (!you) return result;
    const mates = new Set((view.evil_team || []).map((mate) => mate.player_id));
    const counts = {};
    view.players.forEach((player) => {
      if (player.claim) counts[player.claim] = (counts[player.claim] || 0) + 1;
    });
    const claimOf = new Map(view.players.map((player) => [player.player_id, player.claim]));
    view.players.forEach((player) => {
      if (player.player_id === you.player_id) return;
      let score = 0;
      if (you.team === "evil") score = mates.has(player.player_id) ? -10 : 1;
      if (!player.claim) {
        score += 0.6;
      } else {
        const role = roleById(player.claim);
        if (role && (role.team === "minion" || role.team === "demon")) score += 6;
        if (counts[player.claim] > 1) score += 1.5;
        if (player.claim === you.role) score += 3;
      }
      result.set(player.player_id, score);
    });
    const bump = (pid, delta) => {
      if (result.has(pid)) result.set(pid, result.get(pid) + delta);
    };
    (you.info || []).forEach((entry) => {
      const payload = entry.payload || {};
      if (entry.kind === "washerwoman" || entry.kind === "librarian") {
        (payload.players || []).forEach((pid) => {
          bump(pid, payload.role && claimOf.get(pid) === payload.role ? -3.8 : -0.8);
        });
      } else if (entry.kind === "investigator") {
        (payload.players || []).forEach((pid) => {
          bump(pid, payload.role && claimOf.get(pid) === payload.role ? 5 : 2);
        });
      } else if (entry.kind === "empath") {
        const delta = payload.count === 0 ? -1.5 : Number(payload.count || 0);
        (payload.neighbors || []).forEach((pid) => bump(pid, delta));
      } else if (entry.kind === "fortune_teller") {
        const delta = payload.answer === "yes" ? 2.5 : -0.8;
        (payload.players || []).forEach((pid) => bump(pid, delta));
      } else if (entry.kind === "undertaker" || entry.kind === "ravenkeeper") {
        const role = roleById(payload.role);
        bump(payload.player, role && (role.team === "minion" || role.team === "demon") ? 4 : -2);
      } else if (entry.kind === "spy") {
        (payload.grimoire || []).forEach((row) => {
          if (result.has(row.player_id)) {
            result.set(row.player_id, row.team === "minion" || row.team === "demon" ? -10 : 1);
          }
        });
      }
    });
    return result;
  }

  function adviceItems(L) {
    const t2 = (zh, en) => (L === "en" ? en : zh);
    const items = [];
    const you = view?.you;
    if (!you) return items;
    const scores = suspicionScores();
    const mates = new Set((view.evil_team || []).map((mate) => mate.player_id));
    const living = view.players.filter((player) => player.alive && player.player_id !== you.player_id);
    const ranked = living
      .map((player) => ({ player, score: scores.get(player.player_id) || 0 }))
      .sort((left, right) => right.score - left.score);
    const suspect = ranked[0] || null;
    const trusted = ranked[ranked.length - 1] || null;
    const reasonFor = (entry) => {
      const reasons = [];
      (you.info || []).forEach((info) => {
        const payload = info.payload || {};
        const names = payload.players || payload.neighbors || [];
        if (info.kind === "investigator" && names.includes(entry.player.player_id)) {
          reasons.push(t2("调查员情报指向他", "your Investigator info points at them"));
        }
        if (info.kind === "empath" && names.includes(entry.player.player_id) && payload.count > 0) {
          reasons.push(t2("共情者在他身边看到邪恶", "your Empath info saw evil next to them"));
        }
        if (info.kind === "fortune_teller" && names.includes(entry.player.player_id) && payload.answer === "yes") {
          reasons.push(t2("占卜师提示其中有恶魔", "your Fortune Teller info found a Demon"));
        }
        if ((info.kind === "undertaker" || info.kind === "ravenkeeper") && payload.player === entry.player.player_id) {
          reasons.push(t2("你确认过他的真实角色", "you confirmed their real role"));
        }
      });
      if (entry.player.claim === you.role) reasons.push(t2("他和你声称同一个角色", "they claim the same role as you"));
      if (!entry.player.claim) reasons.push(t2("他还没有公开身份", "they have made no public claim"));
      if (!reasons.length) reasons.push(t2("他的声称最缺少旁证", "their claim has the least support"));
      return reasons[0];
    };

    if (view.phase === "night" && legal("night_action") && view.night_prompt) {
      const kind = view.night_prompt.kind;
      if (kind === "imp" && suspect) {
        items.push({
          title: t2("优先：今晚击杀 " + suspect.player.name, "First: kill " + suspect.player.name + " tonight"),
          reason: t2("因为" + reasonFor(suspect) + "，而且他看起来最像会带节奏的人。",
            "Because " + reasonFor(suspect) + " and they look like the player driving the town.")
        });
      } else if (kind === "poisoner" && suspect) {
        items.push({
          title: t2("优先：今晚毒 " + suspect.player.name, "First: poison " + suspect.player.name + " tonight"),
          reason: t2("因为" + reasonFor(suspect) + "，毒掉他能让他明天给不出可靠信息。",
            "Because " + reasonFor(suspect) + ", and poison keeps them from giving reliable information tomorrow.")
        });
      } else if (kind === "monk" && trusted) {
        items.push({
          title: t2("优先：今晚保护 " + trusted.player.name, "First: protect " + trusted.player.name + " tonight"),
          reason: t2("因为他是目前最可信的人，保住他等于保住一条情报线。",
            "Because they are your most trusted player, and keeping them alive keeps an information line open.")
        });
      } else if (kind === "fortune_teller" && ranked.length >= 2) {
        items.push({
          title: t2("优先：查验 " + ranked[0].player.name + " 和 " + ranked[1].player.name,
            "First: test " + ranked[0].player.name + " and " + ranked[1].player.name),
          reason: t2("这两人是你最怀疑的对象，一次查验就能缩小范围。",
            "These are your two top suspects, so one check narrows the field quickly.")
        });
      } else if (kind === "butler" && trusted) {
        items.push({
          title: t2("优先：把 " + trusted.player.name + " 选为主人", "First: pick " + trusted.player.name + " as your master"),
          reason: t2("因为他最可能投出你想跟的票，你的票才不会浪费。",
            "Because they are the likeliest to vote the way you want to follow, so your vote is not wasted.")
        });
      }
    }
    if (view.phase === "night_rk" && legal("ravenkeeper") && suspect) {
      items.push({
        title: t2("优先：查验 " + suspect.player.name, "First: check " + suspect.player.name),
        reason: t2("因为" + reasonFor(suspect) + "，你的最后一条情报应该用在最不确定的人身上。",
          "Because " + reasonFor(suspect) + ", and your last piece of information should hit the most uncertain player.")
      });
    }
    if (view.vote && legal("vote")) {
      const nomineeId = view.vote.nominee;
      const score = scores.get(nomineeId) || 0;
      const yes = you.team === "evil"
        ? !mates.has(nomineeId)
        : (score >= 1.2 || (view.alive_count <= 4 && score >= -0.5));
      items.push({
        title: yes ? t2("优先：投赞成票", "First: vote yes") : t2("优先：投反对票", "First: vote no"),
        reason: you.team === "evil"
          ? t2("因为被提名的人不是你的队友，把票投出去能掩护恶魔。",
            "Because the nominee is not your teammate, and voting yes helps cover the Demon.")
          : (yes
            ? t2("因为" + reasonFor({ player: playerById(nomineeId) || { player_id: nomineeId, name: nameFor(nomineeId) } })
              + "，而且票数已经接近门槛。",
            "Because " + reasonFor({ player: playerById(nomineeId) || { player_id: nomineeId, name: nameFor(nomineeId) } })
              + " and the vote is close to the threshold.")
            : t2("因为目前没有证据指向他，贸然处决会帮邪恶阵营省一刀。",
              "Because no evidence points at them yet, and a blind execution saves evil a kill."))
      });
    }
    if (you.alive && !you.claim && legal("claim")) {
      if (you.team === "good") {
        items.push({
          title: t2("其次：公开声称你的真实角色", "Next: publicly claim your real role"),
          reason: t2("因为真话最容易和其他人的情报对上，藏着不说反而会让自己被怀疑。",
            "Because the truth is easiest to match with other players' information, while staying silent makes you look suspicious.")
        });
      } else {
        const claimed = new Set(view.players.filter((player) => player.claim).map((player) => player.claim));
        const bluff = (view.bluffs || []).find((roleId) => !claimed.has(roleId))
          || ["soldier", "monk", "empath", "chef", "washerwoman"].find((roleId) => !claimed.has(roleId) && roleById(roleId));
        if (bluff) {
          items.push({
            title: t2("其次：声称自己是" + roleName(bluff), "Next: claim " + roleName(bluff)),
            reason: t2("因为这个角色没人声称，而且不太容易立刻被信息位拆穿。",
              "Because nobody else claims it and it is hard to disprove right away.")
          });
        }
      }
    }
    if (view.phase === "day" && legal("nominate") && !view.vote && suspect) {
      if (suspect.score >= 1.5 || view.alive_count <= 4) {
        items.push({
          title: t2("其次：提名 " + suspect.player.name, "Next: nominate " + suspect.player.name),
          reason: t2("因为" + reasonFor(suspect) + "，现在提名能让大家把票集中到同一个人身上。",
            "Because " + reasonFor(suspect) + ", and nominating now lets everyone concentrate votes on one player.")
        });
      } else if (view.day < 3) {
        items.push({
          title: t2("其次：先别提名", "Next: hold your nomination"),
          reason: t2("因为现在还没有足够证据，过早提名只会暴露你的判断。",
            "Because there is not enough evidence yet, and an early nomination only exposes your read.")
        });
      }
    }
    if (view.phase === "day" && legal("end_day") && !view.vote) {
      const block = view.day_state?.block;
      if (block) {
        items.push({
          title: t2("最后：考虑结束白天并处决", "Last: consider ending the day to execute"),
          reason: t2("因为处决台上已经有人，结束白天就能看清他的真实身份。",
            "Because someone is on the block, and ending the day reveals their real role.")
        });
      }
    }
    if (legal("next_round")) {
      items.push({
        title: t2("最后：点 Next 继续", "Last: press Next to continue"),
        reason: t2("因为全员确认后才会进入下一阶段，卡在这里会拖慢整桌。",
          "Because the next phase waits for everyone, and stopping here slows the whole table.")
      });
    }
    return items.slice(0, 4);
  }

  function buildHint(L) {
    if (!view) {
      return "<p>" + esc(L === "en"
        ? "Advice for the current situation appears here once the game starts."
        : "开局后这里会给出当前局势的建议。") + "</p>";
    }
    if (view.game_over) {
      const t2 = (zh, en) => (L === "en" ? en : zh);
      return '<ol class="boc-hint-list"><li><strong>'
        + esc(t2("本局已结束：查看下方魔典", "The game is over: read the Grimoire below"))
        + "</strong>"
        + esc(t2("因为魔典会公开每个人的真实角色、死亡原因和说书人的每一次裁决，可以对照自己的判断复盘。",
          "Because the Grimoire reveals every real role, every death and each Storyteller ruling, so you can compare them with your own reads."))
        + "</li></ol>";
    }
    const items = adviceItems(L);
    if (!items.length) {
      return "<p>" + esc(L === "en"
        ? "Nothing urgent right now. Watch the table and wait for information."
        : "现在没有需要优先处理的事，先观察，等情报。") + "</p>";
    }
    return '<ol class="boc-hint-list">' + items.map((item) =>
      "<li><strong>" + esc(item.title) + "</strong>" + esc(item.reason) + "</li>").join("") + "</ol>";
  }

  function initWidgets() {
    if (helpWidget || typeof window.obgCreateHelp !== "function") return;
    helpWidget = window.obgCreateHelp(BOC_HELP_CONFIG);
    explainWidget = window.obgCreateExplain({
      gameId: GAME_ID,
      attribute: "data-boc-explain",
      explanations: BOC_EXPLAIN,
      button: el("ExplainBtn"),
      root: () => panel,
      bypass: ["#bloodClocktowerHelpBtn", "#bloodClocktowerHintBtn", "#bloodClocktowerExplainBtn"]
    });
    if (typeof window.obgCreateHint === "function") {
      hintWidget = window.obgCreateHint({
        gameId: GAME_ID,
        button: el("HintBtn"),
        title: { zh: "局势提示", en: "Situation hint" },
        render: buildHint
      });
    }
    el("HelpBtn")?.addEventListener("click", () => {
      explainWidget?.exit();
      helpWidget.open();
    });
    el("ExplainBtn")?.addEventListener("click", () => explainWidget?.toggle());
    el("HintBtn")?.addEventListener("click", () => hintWidget?.open());
  }

  const storytellerValue = (config) => (config?.storyteller === "agent" ? "agent" : "rules");
  const selectedStoryteller = () => (el("StorytellerSelect")?.value === "agent" ? "agent" : "rules");

  function optionList(select) {
    if (!select) return [];
    if (select.options && typeof select.options.length === "number") return Array.from(select.options);
    return Array.from(select.children || []).filter((node) => node && node.tagName === "option");
  }

  function setSelectValue(select, value, fallback) {
    if (!select) return;
    const text = String(value);
    if (!optionList(select).some((option) => option.value === text)) {
      const option = document.createElement("option");
      option.value = text;
      option.textContent = text;
      if (typeof select.appendChild === "function") select.appendChild(option);
      else if (typeof select.append === "function") select.append(option);
    }
    select.value = optionList(select).some((option) => option.value === text) ? text : String(fallback);
  }

  const TIMER_FIELDS = [
    ["DaySecondsSelect", "day_seconds", 480],
    ["NightSecondsSelect", "night_seconds", 120],
    ["VoteSecondsSelect", "vote_seconds", 60],
    ["ReviewSecondsSelect", "review_seconds", 180]
  ];

  function updateConfig(state) {
    const box = el("ConfigBox");
    if (!box) return;
    const visible = state?.game_type === GAME_ID;
    box.classList.toggle("hidden", !visible);
    box.setAttribute("aria-hidden", String(!visible));
    if (!visible) {
      configSignature = null;
      return;
    }
    const config = state.status !== "lobby" && view ? (view.config || {}) : (state.game_config || {});
    const storyteller = state.status === "lobby"
      ? (state.agent?.enabled ? "agent" : "rules")
      : storytellerValue(config);
    const signature = JSON.stringify([state.room_id, storyteller, ...TIMER_FIELDS.map(([, key]) => config[key] ?? null)]);
    if (signature !== configSignature) {
      configSignature = signature;
      const select = el("StorytellerSelect");
      if (select) select.value = storyteller;
      TIMER_FIELDS.forEach(([name, key, fallback]) => setSelectValue(el(name), config[key] ?? fallback, fallback));
    }
    const locked = !connected() || state.status !== "lobby";
    const storytellerSelect = el("StorytellerSelect");
    if (storytellerSelect) storytellerSelect.disabled = locked;
    TIMER_FIELDS.forEach(([name]) => {
      const select = el(name);
      if (select) select.disabled = locked;
    });
    renderStorytellerHint(state);
  }

  function renderStorytellerHint(state = typeof currentRoomState === "undefined" ? null : currentRoomState) {
    const hint = el("StorytellerHint");
    const settings = el("AgentSettingsBtn");
    if (!hint || !settings) return;
    const mode = selectedStoryteller();
    const agent = state?.agent || null;
    let text = mode === "agent"
      ? tr("Agent 说书人会在合法选项里挑选每晚的信息和开局配置，非法输出自动回退规则。",
        "The Agent Storyteller picks among legal options for setup and night information, and any invalid output falls back to the rules.")
      : tr("规则说书人由规则引擎直接裁决，开局即玩，不需要任何额外设置。",
        "The rules Storyteller is handled by the rules engine, so the game starts immediately with no extra setup.");
    let showSettings = false;
    let ready = false;
    if (mode === "agent" && state?.status === "lobby") {
      const local = Boolean(window.obgRoomAgent?.hasLocalConfig?.());
      if (agent?.enabled && agent.configured) {
        text = tr("Agent 已就绪，可以由 Agent 担任说书人。", "The Agent is ready to be the Storyteller.") + " ✓";
        ready = true;
      } else if (!local) {
        text = tr("需要先在 Settings → Agent 里保存 Agent 设置。", "Save your Agent settings in Settings → Agent first.");
        showSettings = true;
      } else if (!agent?.enabled) {
        text = agentEnableError || (agentEnablePending
          ? tr("正在为本房间开启 Agent…", "Turning the room Agent on…")
          : tr("开局前需要为本房间开启 Agent。", "The room Agent must be on before the game starts."));
      } else {
        text = tr("正在把 Agent 设置发送到房间…", "Sending the Agent settings to the room…");
      }
    }
    hint.textContent = text;
    hint.classList.toggle("is-ready", ready);
    settings.hidden = !showSettings;
  }

  function syncStorytellerAgent() {
    const api = window.obgRoomAgent;
    const state = typeof currentRoomState === "undefined" ? null : currentRoomState;
    agentEnableError = "";
    if (state?.status !== "lobby" || !api?.setEnabled) {
      renderStorytellerHint(state);
      return;
    }
    const wantsAgent = selectedStoryteller() === "agent";
    if (Boolean(state.agent?.enabled) === wantsAgent || agentEnablePending) {
      renderStorytellerHint(state);
      return;
    }
    agentEnablePending = true;
    renderStorytellerHint(state);
    api.setEnabled(wantsAgent).then((response) => {
      agentEnablePending = false;
      agentEnableError = response?.ok
        ? ""
        : (response?.message || (wantsAgent
          ? tr("无法开启 Agent。", "Could not turn the Agent on.")
          : tr("无法关闭 Agent。", "Could not turn the Agent off.")));
      renderStorytellerHint();
    });
  }

  window.getBloodClocktowerConfig = () => {
    const config = { storyteller: selectedStoryteller() };
    TIMER_FIELDS.forEach(([name, key, fallback]) => {
      const raw = Number(el(name)?.value);
      config[key] = Number.isFinite(raw) ? raw : fallback;
    });
    return config;
  };
  window.obgOnAgentSettingsChanged = () => {
    if (selectedStoryteller() === "agent") syncStorytellerAgent();
    else renderStorytellerHint();
  };
  window.renderBloodClocktowerGameState = (data) => {
    if (!active()) return;
    if (data?.game_type && data.game_type !== GAME_ID) return;
    if (data?.room_id && data.room_id !== currentRoomState?.room_id) return;
    const next = data?.view || data;
    if (!next || (next.game_id && next.game_id !== GAME_ID)) return;
    if (pending && Number.isFinite(next.revision) && next.revision !== pendingRevision) {
      // The server confirmed a newer state: unlock the controls without waiting for a phase change.
      pending = false;
      pendingRevision = null;
    }
    view = next;
    render();
    updateConfig(typeof currentRoomState === "undefined" ? null : currentRoomState);
  };
  window.showBloodClocktowerHeaderActions = (visible) => {
    const actions = el("HeaderActions");
    if (actions) actions.style.display = visible ? "flex" : "none";
    if (!visible) {
      view = null;
      pending = false;
      selection = [];
      selectionKey = "";
      feedback = null;
    }
    render();
  };

  function syncRoom(state) {
    if (state?.game_type !== GAME_ID) {
      activeRoom = null;
      updateConfig(state);
      view = null;
      selection = [];
      render();
      return;
    }
    if (state.room_id !== activeRoom || state.status === "lobby") {
      view = null;
      selection = [];
      selectionKey = "";
    }
    activeRoom = state.room_id;
    updateConfig(state);
    render();
  }

  function initialize() {
    if (!panel) return;
    initWidgets();
    el("ClaimBtn")?.addEventListener("click", () => {
      const role = el("ClaimSelect")?.value;
      if (role) send("claim", { role });
    });
    el("RetractBtn")?.addEventListener("click", () => send("claim", { role: null }));
    el("ClaimSelect")?.addEventListener("change", renderMe);
    el("StorytellerSelect")?.addEventListener("change", () => {
      if (typeof updateRoomActionButtons === "function") updateRoomActionButtons();
      syncStorytellerAgent();
    });
    TIMER_FIELDS.forEach(([name]) => {
      el(name)?.addEventListener("change", () => {
        if (typeof updateRoomActionButtons === "function") updateRoomActionButtons();
      });
    });
    el("AgentSettingsBtn")?.addEventListener("click", () => window.obgRoomAgent?.openSettings?.());
    if (typeof socket !== "undefined") {
      socket.on("room:state", syncRoom);
      socket.on("system:error", (error) => {
        if (!active() || !pending) return;
        pending = false;
        const message = typeof error === "string" ? error : error?.message || tr("操作失败，请重试。", "That action failed. Please try again.");
        feedback = { text: message, ok: false };
        render();
      });
      socket.on("disconnect", () => {
        pending = false;
        if (active()) render();
      });
      socket.on("connect", () => {
        if (active()) render();
      });
    }
    document.addEventListener("obg:help-lang", () => {
      if (!active()) return;
      claimOptionsKey = "";
      render();
      updateConfig(typeof currentRoomState === "undefined" ? null : currentRoomState);
    });
    setInterval(updateCountdown, 1000);
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && lastGameStatePayload?.game_type === GAME_ID) {
      window.renderBloodClocktowerGameState(lastGameStatePayload);
    } else {
      render();
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initialize, { once: true });
  else initialize();
})();
