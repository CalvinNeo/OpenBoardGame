(() => {
  "use strict";
  const panel = document.getElementById("dndStarterSetPanel"), surface = document.getElementById("dndSurface");
  const header = document.getElementById("dndStarterSetHeaderActions"), helpButton = document.getElementById("dndStarterSetHelpBtn");
  const explainButton = document.getElementById("dndStarterSetExplainBtn"), dialog = document.getElementById("dndStarterSetDialog"), tooltip = document.getElementById("dndTooltip");
  let view = null, signature = null, selection = null, selectedClass = null, busy = false, busyTimer = null;
  let tipTimer = null, drafts = {}, returnFocus = null, pendingQuick = null, lastPhase = null;
  let panelKind = null, logPage = -1, itemKey = null;
  const phaseNames = {setup:"组建冒险队伍",exploration:"自由探索",combat:"战斗",round_review:"战斗轮回顾",encounter_review:"遭遇回顾",final_review:"冒险结算",game_over:"冒险结束"};
  const details = {
    edition:"《龙与地下城》新手冒险中文线上适配，含两个模组：《边陲英雄》与《范戴尔的失落矿坑》，在房间设置里选择。默认 3–5 人：一名地下城主（DM）与 2–4 位冒险者，1–3 级；选择 Agent DM 时 2–4 人即可开局。使用自编场景摘要与自制地图，完整盒内特殊能力请由 DM 配合所用角色板裁定。",
    dm:"地下城主（📖 DM）描述场景、控制怪物、发起检定并裁定自由行动。第一席固定担任 DM。私有提示和笔记不会发送给冒险者。",
    hp:"生命（❤️ HP）：降至 0 会失去意识。回合开始进行死亡豁免；3 次成功稳定，3 次失败死亡。自然 20 恢复 1 HP，自然 1 计两次失败。普通治疗不能复活。",
    ac:"护甲等级（🛡️ AC）：攻击掷骰总和达到 AC 命中。攻击自然 1 必定失手，自然 20 必定命中且伤害骰翻倍；属性调整值不翻倍。",
    gold:"金币（💰）：队伍共同资源。首次解决任务获得一次性奖励；在补给点可用 50 金币购买一瓶治疗药水。",
    movement:"移动（👣）：每格 5 尺，斜向移动也计一格，困难地形（🟫）额外消耗一格。不能穿墙（⬛）或穿过敌人，可以穿过友方角色所在格但不能停在那里。离开敌人邻格可能触发一次自动借机攻击，脱离避免借机攻击。",
    initiative:"先攻（🎲）：d20+敏捷，数值高者先行动，同值按入场顺序。你的角色或 DM 的怪物回合开始后会高亮；每个完整战斗轮结束后由仍可行动的玩家点 Next Round。",
    action:"每回合有一个动作（⚡）、一个附赠动作（✦）和移动（👣），并在回合开始恢复一次反应。动作如潮可增加一个动作。分次移动后仍可攻击。",
    attack:"武器攻击（⚔️／🏹）：选武器和目标，在原地 Confirm。远程攻击身边有敌人时具有劣势，超常规射程具有劣势；墙体阻挡视线。游荡者每回合一次符合条件的偷袭自动结算。",
    spell:"施法（✨）：戏法不消耗法术位。每回合只能消耗一个法术位施法（2024）。标注 DM 裁定的法术只扣资源、记录专注，效果由 DM 执行；受到伤害时自动进行专注豁免。",
    slots:"法术位（🔹）：牧师、法师 1 级为 2 个一环位，2 级为 3 个，3 级为 4 个一环与 2 个二环位。长休恢复；戏法（0 环）无限使用。",
    potion:"治疗药水（🧪）：花费一瓶，恢复 2d4+2 HP；战斗中使用附赠动作，可给自己或接触范围内的友方服用（2024）。",
    stabilize:"援助倒地者（🩹）：动作，接触目标做 DC10 医药检定；成功使 0 HP 的角色稳定，不再进行死亡豁免。治疗恢复生命后解除昏迷，但仍需起身。",
    dodge:"闪避（🛡️）：花费动作；直到下次回合开始，对你的攻击具有劣势、你的敏捷豁免具有优势。被束缚或失去行动能力时失效。",
    dash:"疾走（👣）：花费动作，增加相当于速度的移动力。2 级游荡者也可花费附赠动作疾走。",
    disengage:"脱离（↗️，Disengage）：花费一个动作，本回合的移动不会触发借机攻击。它只保护你离开敌人身边，不会结束战斗；2 级游荡者可用附赠动作脱离。",
    stand:"起身（🧍）：消耗一半速度的移动力，移除倒地。被束缚时不能起身。",
    second_wind:"回气（💨）：战士花费附赠动作，恢复 1d10+等级 HP；初始两次，短休恢复一次、长休恢复全部。",
    action_surge:"动作如潮（⚡⚡）：2 级战士每次短休或长休间可使用一次，立即增加一个动作。",
    check:"d20 测试（🎲）：由 DM 指定属性／技能、DC、优势或劣势。玩家按按钮掷骰。技能熟练加 2；游荡者隐匿和巧手专精加 4。属性检定与普通豁免的自然 1／20不自动失败／成功。DC 在结果揭示前只对 DM 可见。",
    rest:"短休（⛺）：探索中花费一枚生命骰恢复生命，战士恢复部分职业资源。长休（🌙）：DM 在安全据点发起，恢复存活队员的生命和资源；每次离开安全区域后可再次长休。时长是线上适配。",
    ready:"Ready：确定当前角色板；准备后不能再次换角。所有席位准备完毕才开始冒险。",
    review:"结果回顾：保留地图、逐条行动和骰子结果，与你有关的条目突出显示。仍可行动的玩家点击 Next Round 后才继续；角色阵亡或无法行动的席位自动确认，机器人也自动确认，没有倒计时。",
    travel:"探索路线（🧭）：在「给 DM 发消息」里点「下一站」，按钮会把「我们前往…」填进输入框，发送后队伍出发、DM 描述新场景。真人 DM 局里出发由 DM 决定。允许在当前模组的各个地点之间自由往返；任务首次解决才奖励金币。",
    encounter:"遭遇（⚔️）：DM 启动当前场景的战斗，自动生成紧凑地图与先攻。怪物的普通攻击自动结算，特殊能力由 DM 裁定。冒险者人数较少时建议用裁定调整难度。",
    ruling:"DM 裁定：可和平解决或判定胜利，也可依据未自动实现的规则调整生命和状态。每次生命调整／解决遭遇必须填写理由并进入公共日志。不会重复发放奖励。",
    condition:"状态：中毒使攻击具有劣势；束缚禁止移动并影响攻击；倒地影响攻击、移动和起身；震慑跳过行动且使力量／敏捷豁免失败。其他复杂效果由 DM 裁定。",
    level:"等级（⭐）：DM 在探索中授予里程碑，最高 3 级。增加生命、生命骰、法术位和对应基础能力。3 级子职业、完整族裔能力与背景专长由 DM 配合所用角色板裁定。",
    character:"职业板：四种职业不重复。族裔和背景提供角色故事与部分已自动化能力；本版不是盒内角色卡逐项复刻。剩余能力请查 Help 并由 DM 裁定。",
    note:"DM 私有笔记（🔒）：只有当前 DM 收到此内容，随房间存档保存。叙述（📖）会公开给全队。",
    end_turn:"结束回合：交给下一位先攻角色。本轮所有生物行动后进入回顾，不立即进入下一轮。",
    auto_battle:"自动战斗（🤖）：本场遭遇中由系统替你行动，受伤先喝药，倒地先起身，对最近的敌人施法或攻击，够不着就先靠近，然后结束回合。轮到你掷的检定也会自动掷，每轮回顾自动确认，遭遇结束后恢复手动，再点一次随时接管。",
    finish:"冒险结算：完成至少一个任务并返回安全据点后，DM 写下结语，所有人确认后结束。队伍全部失去战斗能力则进入失败回顾。",
    map:"战术地图：每个地点使用同一张原创平面图，蓝底是冒险者，红底是敌人，金边表示当前行动者。点击可达格再 Confirm 移动。这里使用原创地图，不使用官方商业素材。",
    plan:"场景平面图：每个地点一张原创平面图，底图是本项目生成的原创 PNG 地图。字母标记房间与区域，名称列在图下方，门（🟫）可以通行，墙体（⬛）会挡住移动与视线，深色格是困难地形。探索时蓝底棋子是队伍位置，开战后同一张图直接用于移动与攻击。",
    foes:"敌人名册（⚔️）：列出本场战斗中每只怪物的生命（❤️ HP）、护甲（🛡️ AC）、攻击加值与伤害（⚔️／💥）、射程（🏹／🗡️）和它与你的距离（📍）。正在行动的怪物带金框，生命不超过一半的怪物标记为残血，已击败的怪物变灰并排在最后。",
    threat:"怪物攻击（⚔️ 加值／💥 伤害）：怪物攻击掷 d20 加攻击加值，总和达到你的护甲（🛡️ AC）即命中，命中造成伤害骰所示的伤害。近战怪物（🗡️）只能攻击相邻格，远程怪物（🏹）按射程计算且身边有敌人时具有劣势。",
    skills:"技能：角色熟练的技能，进行对应检定时加熟练值 2，游荡者的隐匿与巧手加 4。每张角色卡的「技能」行列出该角色全部熟练技能。",
    special:"金边选项（职业特性与法术）：金边按钮只属于当前角色的职业，例如战士的回气与动作如潮、游荡者的狡猾疾走与脱离，以及牧师和法师的法术卡。没有金边的按钮是所有角色都能使用的通用动作。每张角色卡下方列出技能、特性与法术。",
    say:"告诉 DM（💬）：探索阶段唯一的行动入口。用一句话说明你想做的事，例如打听消息、交涉、潜行或搜索；点快捷按钮（下一站、治疗药水、短休……）会把常用的话填进输入框，发送时规则引擎执行对应动作，DM 负责描述结果。Agent DM 会根据这句话叙述结果或发起检定；真人 DM 局里则作为公开留言。Agent DM 给出的下一步建议也会显示成按钮，点一下只把句子填进输入框、不会弹出输入法，再点「告诉 DM」发送。",
    agent_dm:"Agent 地下城主（🤖）：在房间设置里选择后，2–4 位冒险者不需要真人 DM，由 Agent 描述场景、发起检定、指挥怪物并裁定自由行动。战斗中仍然由你操作自己的角色。",
    quest:"主线任务（🎯）：当前模组的目标、已探索的地点和已解决的场景。状态条上的按钮会打开这份清单。",
    inventory:"物品与线索（🎒）：DM 交给队伍的地图、账簿、钥匙等剧情物件。条目是文字说明，拿到后会一直保留到本局结束。",
    journal:"冒险日志（📜）：本局全部历史，按块翻阅。每块 40 条，可以逐块前后翻，也可以直接跳到最新。台词里用 **…** 标出的关键信息会加粗显示。",
  };
  const DND_EXPLAIN = {
    edition: { zh: details.edition, en: "A Chinese online adaptation of the D&D starter adventures, with two modules picked in the room settings: Heroes of the Borderlands and Lost Mine of Phandelver. It seats 3 to 5 players by default, one Dungeon Master and 2 to 4 adventurers at levels 1 to 3, and picking Agent DM lets 2 to 4 players start without a human DM. It uses original scene summaries and maps, and any box set special abilities are ruled by the DM together with the character boards in use." },
    dm: { zh: details.dm, en: "The Dungeon Master (📖 DM) describes scenes, controls monsters, calls for checks and rules on free actions. The first seat is always the DM, and private prompts and notes are never sent to the adventurers." },
    hp: { zh: details.hp, en: "Hit points (❤️ HP): dropping to 0 knocks you unconscious. You make death saves at the start of your turn, where 3 successes stabilise you and 3 failures kill you. A natural 20 restores 1 HP and a natural 1 counts as two failures, and ordinary healing cannot revive the dead." },
    ac: { zh: details.ac, en: "Armor class (🛡️ AC): an attack hits when the total roll reaches your AC. A natural 1 always misses and a natural 20 always hits with doubled damage dice, while ability modifiers are not doubled." },
    gold: { zh: details.gold, en: "Gold (💰) is a shared party resource. The first time a quest is resolved you gain a one off reward, and a healing potion costs 50 gold at a supply point." },
    movement: { zh: details.movement, en: "Movement (👣): each square is 5 feet and a diagonal also counts as one square, while difficult terrain (🟫) costs an extra square. You cannot pass through walls (⬛) or enemies, and you may move through an ally's square but cannot stop there. Leaving an enemy's reach may trigger one automatic opportunity attack, and disengaging avoids it." },
    initiative: { zh: details.initiative, en: "Initiative (🎲): d20 plus Dexterity, highest acts first and ties follow entry order. Your character or the DM's monster is highlighted when its turn starts, and the players who can still act press Next Round after each full combat round." },
    action: { zh: details.action, en: "Each turn you have one action (⚡), one bonus action (✦) and movement (👣), and you regain one reaction at the start of your turn. Action Surge grants an extra action, and you may still attack after splitting your movement." },
    attack: { zh: details.attack, en: "Weapon attacks (⚔️ or 🏹): choose a weapon and a target, then Confirm in place. Ranged attacks have disadvantage with an enemy adjacent to you and beyond normal range, walls block line of sight, and a qualifying Rogue sneak attack resolves automatically once per turn." },
    spell: { zh: details.spell, en: "Casting (✨): cantrips cost no spell slot. You may spend only one spell slot per turn (2024). Spells marked for DM ruling only deduct resources and record concentration while the DM applies the effect, and taking damage triggers a concentration save automatically." },
    slots: { zh: details.slots, en: "Spell slots (🔹): a cleric or wizard has 2 first level slots at level 1, 3 at level 2, and 4 first level plus 2 second level slots at level 3. A long rest restores them and cantrips are unlimited." },
    potion: { zh: details.potion, en: "Healing potion (🧪): spend one to restore 2d4+2 HP. In combat it takes a bonus action and may be given to yourself or an ally within reach (2024)." },
    stabilize: { zh: details.stabilize, en: "Stabilising a fallen ally (🩹): spend an action and make a DC10 Medicine check on a target you can touch. Success stabilises a character at 0 HP so they stop making death saves, and healing wakes them but they must still stand up." },
    dodge: { zh: details.dodge, en: "Dodge (🛡️): spend an action and until the start of your next turn attacks against you have disadvantage while your Dexterity saves have advantage. It fails while restrained or incapacitated." },
    dash: { zh: details.dash, en: "Dash (👣): spend an action to gain extra movement equal to your speed. A level 2 Rogue may also dash as a bonus action." },
    disengage: { zh: details.disengage, en: "Disengage (↗️): spend an action so your movement this turn provokes no opportunity attacks. It only gets you out of reach and never ends the fight. A level 2 Rogue may also disengage as a bonus action." },
    stand: { zh: details.stand, en: "Stand up (🧍): spend half your speed as movement to stop being prone, which you cannot do while restrained." },
    second_wind: { zh: details.second_wind, en: "Second Wind (💨): a fighter spends a bonus action to restore 1d10 plus level HP. You start with two uses, regain one on a short rest and all of them on a long rest." },
    action_surge: { zh: details.action_surge, en: "Action Surge (⚡⚡): a level 2 fighter may use it once between short or long rests to gain one extra action immediately." },
    check: { zh: details.check, en: "d20 tests (🎲): the DM sets the ability or skill, the DC and advantage or disadvantage, and the player presses a button to roll. Skill proficiency adds 2 and a Rogue adds 4 to Stealth and Sleight of Hand. A natural 1 or 20 never means automatic failure or success on ability checks and ordinary saves, and the DC is visible only to the DM until the result is revealed." },
    rest: { zh: details.rest, en: "Short rest (⛺): during exploration spend one hit die to heal, and a fighter recovers some class resources. Long rest (🌙): the DM calls one at a safe haven to restore the hit points and resources of every surviving party member, and it becomes available again after you leave the safe area. The durations are an online adaptation." },
    ready: { zh: details.ready, en: "Ready: lock in your character board, after which you cannot swap again. The adventure begins once every seat is ready." },
    review: { zh: details.review, en: "Result review: the map, every action and every roll are kept, with entries about you highlighted. Play continues only after the players who can still act press Next Round, while a seat whose character is dead or unable to act confirms automatically, bots confirm on their own and there is no countdown." },
    travel: { zh: details.travel, en: "Exploration routes (🧭): tap a Next stop button in the Tell DM box and it fills in \"We travel to…\" for you. Sending it moves the party and the DM describes the new scene, while with a human DM the DM decides when the party leaves. You may move freely between the locations of the current module, and gold is rewarded only the first time a quest is resolved." },
    encounter: { zh: details.encounter, en: "Encounters (⚔️): the DM starts combat for the current scene, which generates a compact map and initiative automatically. Ordinary monster attacks resolve automatically while special abilities are ruled by the DM, and with fewer adventurers you may want to adjust difficulty by ruling." },
    ruling: { zh: details.ruling, en: "DM ruling: you may resolve a scene peacefully or declare victory, and adjust hit points and conditions for rules that are not automated. Every hit point adjustment and every resolved encounter needs a written reason that enters the public log, and rewards are never granted twice." },
    condition: { zh: details.condition, en: "Conditions: poison gives disadvantage on attacks, restrained stops movement and affects attacks, prone affects attacks, movement and standing up, and stunned skips your action while Strength and Dexterity saves fail. Other complex effects are ruled by the DM." },
    level: { zh: details.level, en: "Level (⭐): the DM grants milestones during exploration up to level 3, which adds hit points, hit dice, spell slots and the matching base abilities. Level 3 subclasses, full ancestry features and background feats are ruled by the DM together with the character boards in use." },
    character: { zh: details.character, en: "Character boards: the four classes are never duplicated. Ancestry and background provide the character's story and some automated abilities, and this build is not a line by line copy of the box set cards. Check Help for anything left and let the DM rule." },
    note: { zh: details.note, en: "DM private note (🔒): only the current DM receives this and it is saved with the room. Narration (📖) is shown to the whole party." },
    end_turn: { zh: details.end_turn, en: "End turn: pass play to the next character in initiative. The round goes to review once every creature has acted rather than starting the next round immediately." },
    auto_battle: { zh: details.auto_battle, en: "Auto-battle (🤖): for this encounter the system plays your character. It drinks a potion when hurt, stands up when prone, casts or strikes the nearest enemy, moves closer when out of reach and then ends the turn. It also rolls any check you are asked for and confirms each round review, control returns once the encounter ends, and tapping the button again hands play back at any time." },
    finish: { zh: details.finish, en: "Adventure finish: after resolving at least one quest and returning to a safe haven, the DM writes a closing note and everyone confirms to end. If the whole party is incapacitated you enter a defeat review instead." },
    map: { zh: details.map, en: "Tactical map: each location uses one original floor plan, where blue tiles are adventurers, red are enemies and a gold border marks the current actor. Click a reachable square and Confirm to move. The map is original artwork and uses no official commercial assets." },
    plan: { zh: details.plan, en: "Scene plan: every location has one original floor plan rendered as a generated PNG with the rules grid on top. Letters mark rooms and areas with their names listed under the plan, doors (🟫) can be passed, walls (⬛) block movement and line of sight, obstacles (🚧) block movement but not sight, and dark squares are difficult terrain. During exploration the blue pieces show the party, and combat uses the same plan for movement and attacks." },
    foes: { zh: details.foes, en: "Enemy roster (⚔️): lists every monster in this fight with its hit points (❤️ HP), armor class (🛡️ AC), attack bonus and damage (⚔️ and 💥), reach (🏹 or 🗡️) and its distance from you (📍). The monster that is acting gets a gold frame, a monster at half hit points or less is marked as bloodied, and defeated monsters are dimmed and listed last." },
    threat: { zh: details.threat, en: "Monster attacks (⚔️ bonus and 💥 damage): a monster rolls d20 plus its attack bonus and hits when the total reaches your armor class (🛡️ AC), dealing the listed damage dice on a hit. A melee monster (🗡️) only reaches adjacent squares while a ranged monster (🏹) uses its range and attacks with disadvantage when an enemy is next to it." },
    skills: { zh: details.skills, en: "Skills: a character adds the proficiency bonus 2 to checks with the skills they are trained in, and a rogue adds 4 to Stealth and Sleight of Hand. The skills row on each character card lists every trained skill." },
    special: { zh: details.special, en: "Gold bordered options (class features and spells): a gold button belongs only to the current character's class, such as a fighter's Second Wind and Action Surge, a rogue's Cunning Dash and Disengage, and the spell cards of a cleric or wizard. Plain buttons are actions every character can take, and each character card lists its skills, features and spells." },
    say: { zh: details.say, en: "Tell DM (💬): the single action entry during exploration. Describe what you want to do in one sentence, such as asking around, negotiating, sneaking or searching, or tap a quick button (next stop, healing potion, short rest…) to fill in a common line. Sending it runs the matching rules action and the DM describes the result. The Agent DM answers with narration or a check, while a human DM table simply logs it for everyone. Suggested next steps from the Agent DM also appear as buttons, and tapping one only fills in the sentence without opening the keyboard before you press Tell DM. Maps, ledgers and other plot objects the DM hands over are recorded in the inventory (🎒)." },
    agent_dm: { zh: details.agent_dm, en: "Agent Dungeon Master (🤖): pick it in the room settings and 2 to 4 adventurers can play without a human DM. The Agent describes scenes, calls for checks, runs the monsters and rules on free actions, while you still run your own character in combat." },
    quest: { zh: details.quest, en: "Main quest (🎯): the goal of the current module, the places you have explored and the scenes you have resolved. The button in the status bar opens this list." },
    inventory: { zh: details.inventory, en: "Items and clues (🎒): plot objects the DM hands to the party, such as maps, ledgers and keys. Entries are text descriptions and stay with the party until the adventure ends." },
    journal: { zh: details.journal, en: "Adventure log (📜): the complete history of this adventure, shown in blocks of 40 entries that you can page through or jump to the latest. Key facts marked with **…** in the narration are shown in bold." },
    dialog_close: { zh: "关闭当前对话框并回到冒险。", en: "Close the current dialog and return to the adventure." }
  };
  const explainAliases = {cast:"spell",move:"movement",resolve:"ruling",level_up:"level",cunning_dash:"dash",cunning_disengage:"disengage"};
  const explainText = key => details[explainAliases[key] || key] || view?.spells?.[key]?.text || view?.species?.[key]?.text || view?.classes?.[key]?.description || "";
  const detailKey = key => {
    const alias = explainAliases[key] || key;
    if (details[alias]) return alias;
    if (view?.spells?.[key]) return "spell";
    return "character";
  };
  const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[ch]));
  // Narration, scene and item text carry light markup: **bold** marks the key
  // facts. Escape first, then swap the pairs, so the text itself can never
  // inject markup.
  const rich = value => esc(value).replace(/\*\*([^*\n]+?)\*\*/g, "<strong>$1</strong>");
  // Every word the text can use for an item becomes a link. Catalog entries
  // and bag items win over the generic nouns, and longer terms win over
  // shorter ones, so "贡德伦的货单" is not split into "货单".
  const escRe = text => Array.from(String(text), ch => ".*+?^${}()|[]\\".includes(ch) ? "\\" + ch : ch).join("");
  const itemTerms = () => {
    const terms = [];
    for (const row of view?.item_links || []) for (const term of row.terms || []) if (term) terms.push({ key: row.key, term });
    for (const row of view?.item_nouns || []) if (row.term) terms.push({ key: `noun:${row.term}`, term: row.term });
    terms.sort((a, b) => b.term.length - a.term.length);
    return terms;
  };
  function linkItems(html) {
    const terms = itemTerms();
    if (!terms.length) return html;
    const byTerm = new Map(terms.map(t => [t.term, t]));
    const re = new RegExp(terms.map(t => escRe(t.term)).join("|"), "g");
    // Only the text between tags is rewritten; the tags themselves stay intact.
    return html.split(/(<[^>]+>)/).map(part => part.startsWith("<") ? part : part.replace(re, hit => {
      const found = byTerm.get(hit);
      return found ? `<button type="button" class="dnd-item-link" data-dnd-item="${esc(found.key)}" data-dnd-explain="inventory">${hit}</button>` : hit;
    })).join("");
  }
  const story = value => linkItems(rich(value));
  const explainAttrs = key => detailKey(key) === (explainAliases[key] || key)
    ? `data-dnd-explain="${detailKey(key)}"`
    : `data-dnd-explain="${detailKey(key)}" data-dnd-tip="${esc(explainText(key))}"`;
  const info = (label, key, cls = "") => `<span${cls ? ` class="${cls}"` : ""} tabindex="0" data-dnd-tip="${esc(explainText(key))}" data-dnd-explain="${detailKey(key)}">${esc(label)}</span>`;
  const connected = () => typeof socket !== "undefined" && socket.connected;
  const allowed = kind => view?.legal_actions.includes(kind) && !busy && connected();
  const hero = () => view?.heroes.find(h => h.id === view.you);
  const units = () => [...(view?.heroes || []), ...(view?.monsters || [])];
  const unit = id => units().find(u => u.id === id);
  const name = id => id === view?.dm ? (view.dm_name || "DM") : unit(id)?.name || view?.players.find(p => p.player_id === id)?.name || id;
  // Gold marks what belongs to one class. A feature also carries a small tag so
  // it reads as a class ability next to the universal actions.
  const featureTag = cls => cls.includes("dnd-feature") ? `<i class="dnd-special-tag">特性</i>` : "";
  const button = (label, command, key, enabled = true, cls = "") => `<button type="button" class="${cls}" data-dnd-command="${esc(JSON.stringify(command))}" ${explainAttrs(key)} ${!enabled || busy || !connected() ? "disabled" : ""}>${esc(label)}${featureTag(cls)}</button>`;
  const pickButton = (label, pick, key, enabled = true, cls = "") => `<button type="button" class="${cls}" data-dnd-pick="${esc(JSON.stringify(pick))}" ${explainAttrs(key)} ${!enabled || busy || !connected() ? "disabled" : ""}>${esc(label)}${featureTag(cls)}</button>`;
  // Auto-battle hands this seat's hero to the rules engine for the encounter.
  const autoSeats = () => view?.auto_battle || [];
  const autoToggle = on => `<button type="button" class="dnd-auto" aria-pressed="${on}" data-dnd-command="${esc(JSON.stringify({type:"auto_battle",enabled:!on}))}" data-dnd-explain="auto_battle" ${allowed("auto_battle")?"":"disabled"}>${on?"✋ 接管战斗":"🤖 自动战斗"}</button>`;
  // Exploration has one entry: a message to the DM. Quick buttons only fill
  // the message; sending it carries the tapped intent to the rules engine.
  const quickChip = (label, quick, key, enabled = true, cls = "") => {
    const active = !!pendingQuick && pendingQuick.intent === quick.intent && (pendingQuick.scene || "") === (quick.scene || "") && (pendingQuick.target || "") === (quick.target || "");
    return `<button type="button" class="dnd-chip ${cls}" data-dnd-quick="${esc(JSON.stringify(quick))}" aria-pressed="${active ? "true" : "false"}" ${explainAttrs(key)} ${!enabled || !allowed("say") ? "disabled" : ""}>${esc(label)}</button>`;
  };
  // The DM may suggest next steps. Like quick buttons they only fill the
  // message, but they carry no rule intent and never take focus, so a tap
  // never opens the on-screen keyboard. They share the chip row and have no
  // heading of their own.
  const optionChip = text => `<button type="button" class="dnd-chip dnd-option" data-dnd-option="${esc(text)}" aria-pressed="${drafts.dndSayText === text && !pendingQuick ? "true" : "false"}" data-dnd-explain="say" ${!allowed("say") ? "disabled" : ""}>${esc(text)}</button>`;
  const option = (id, label, selected) => `<option value="${esc(id)}" ${String(id) === String(selected) ? "selected" : ""}>${esc(label)}</option>`;
  function field(id, label, options, value, key = "ruling") {
    const chosen = drafts[id] ?? value;
    return `<div class="dnd-field"><label for="${id}">${label}</label><select id="${id}" data-dnd-draft data-dnd-explain="${key}">${options.map(([k, v]) => option(k, v, chosen)).join("")}</select></div>`;
  }
  function input(id, label, value, min, max) {
    return `<div class="dnd-field"><label for="${id}">${label}</label><input id="${id}" type="number" min="${min}" max="${max}" data-dnd-draft value="${esc(drafts[id] ?? value)}" data-dnd-explain="ruling"></div>`;
  }
  function inputText(id, label, value = "", max = 40) {
    return `<div class="dnd-field"><label for="${id}">${label}</label><input id="${id}" type="text" maxlength="${max}" data-dnd-draft value="${esc(drafts[id] ?? value)}" data-dnd-explain="inventory"></div>`;
  }
  function textArea(id, placeholder, value = "", max = 1200) {
    return `<textarea id="${id}" rows="2" maxlength="${max}" data-dnd-draft aria-label="${esc(placeholder)}" placeholder="${esc(placeholder)}">${esc(drafts[id] ?? value)}</textarea>`;
  }
  // Class features and spells are the options that belong to one class. The
  // gold border and the feature tag mark them wherever they can be used.
  const CLASS_FEATURES = {
    fighter:[["second_wind","回气",1,"second_wind"],["action_surge","动作如潮",2,"surge"]],
    rogue:[["attack","偷袭",1],["dash","狡猾疾走",2],["disengage","狡猾脱离",2]],
    cleric:[["spell","施法",1]],
    wizard:[["spell","施法",1]],
  };
  const featuresOf = (classId, level = 1) => (CLASS_FEATURES[classId] || []).filter(([, , min]) => level >= min);
  const skillChips = h => h.skills.map(id => info(view.skills[id].name, "skills", "dnd-skill-chip")).join("");
  const featureChips = h => featuresOf(h.class_id, h.level).map(([key, label, , count]) => info(count ? `${label} ×${h[count]}` : label, key, "dnd-skill-chip is-feature")).join("");
  const spellChips = h => view.classes[h.class_id].spells.map(id => info(view.spells[id].name, id, "dnd-skill-chip")).join("");
  const DND_CORE_KEYS = ["dm","check","action","attack","special","hp","movement","spell","slots","potion","rest","review"];
  const dndParas = lang => DND_CORE_KEYS.map(k => `<p>${esc(lang === "en" ? DND_EXPLAIN[k].en : details[k])}</p>`).join("");
  const DND_HELP_CONFIG = {
    gameId: "dnd_starter_set",
    title: { zh: "龙与地下城 · 新手冒险", en: "D&D starter adventures" },
    basic: {
      win: {
        zh: "这是一场合作叙事冒险而不是分数竞赛。DM 描述世界，冒险者决定故事走向，完成至少一个任务并回到安全据点后由 DM 写下结语结束冒险。",
        en: "This is a cooperative storytelling adventure rather than a race for points. The DM describes the world, the adventurers decide where the story goes, and the adventure ends once at least one quest is resolved and the party returns to a safe haven for the DM's closing note."
      },
      turn: {
        zh: "战斗中每个回合有一个动作(⚡)、一个附赠动作(✦)和移动(👣)，选择行动与目标后 Confirm，用完就结束回合。每个完整战斗轮结束后，仍可行动的玩家点 Next Round 才继续，角色阵亡或无法行动的席位自动确认。",
        en: "In combat each turn gives you one action (⚡), one bonus action (✦) and movement (👣), where you pick an action and a target, Confirm, and end your turn when you are done. Play continues past a full combat round only after the players who can still act press Next Round, while a seat whose character is dead or unable to act confirms automatically."
      },
      key: {
        zh: "规则只自动化了普通攻击、移动、法术位这些骨架，对话、躲藏、怪物特殊能力和复杂法术效果仍然由 DM 裁定，所以推进故事靠的是把意图说清楚，而不是找按钮。",
        en: "Only the skeleton is automated, such as ordinary attacks, movement and spell slots, while dialogue, hiding, monster special abilities and complex spell effects remain DM rulings, so the story moves forward by saying clearly what you intend rather than by hunting for a button."
      }
    },
    sections: [
      {
        id: "start",
        label: { zh: "从哪里开始", en: "Where to start" },
        html: {
          zh: `<p>${esc(details.edition)}</p><ol><li>默认第一席是地下城主(📖)；也可以在房间设置里选择 Agent DM，2–4 人即可开局。冒险者选择职业板、族裔和背景，点击选择角色，再 Ready。</li><li>探索阶段在行动栏用「告诉 DM」写下想做的事，或点快捷按钮把话填好再发送。DM 描述环境，发起检定(🎲)，决定何时进入战斗。每个地点都有一张原创平面图，探索时显示队伍位置，开战后同一张图用于移动与攻击。</li><li>战斗中选择行动与目标，或点击地图移动，敌人名册列出每只怪物的生命、护甲、攻击和距离。金边按钮是该职业的特性与法术，其余按钮是通用动作，每张角色卡下方列出技能、特性与法术。用完行动后结束回合。每轮由仍可行动的玩家点 Next Round 才继续，角色阵亡或无法行动的席位自动确认。点自动战斗（🤖）可让系统在本场遭遇中替你行动，再点一次随时接管。</li><li>在当前模组的地点之间移动(🧭)。《边陲英雄》从要塞(🏰)前往荒野(🌲)和洞窟(⛰️)，《范戴尔的失落矿坑》依次走过崔博尔小径、范达林镇、荒野线索与回声矿洞。两条路都可以交涉或战斗，遭遇如何收场由 DM 裁定，DM 授予最高 3 级里程碑，回到据点后可结算冒险。</li></ol>`,
          en: `<p>${esc(DND_EXPLAIN.edition.en)}</p><ol><li>The first seat is the Dungeon Master (📖) by default, or pick Agent DM in the room settings so 2 to 4 players can start. Adventurers pick a class board, an ancestry and a background, choose their character, then press Ready.</li><li>During exploration write what you want to do in the Tell DM box, or tap a quick button to fill in the line and send it. The DM describes the environment, calls for checks (🎲) and decides when combat begins. Every location has an original floor plan that shows the party during exploration and is used for movement and attacks in combat.</li><li>In combat choose an action and a target, or click the map to move, and the enemy roster lists each monster's hit points, armor class, attack and distance. Gold bordered buttons are class features and spells while plain buttons are universal actions, and each character card lists its skills, features and spells. End your turn once you are done, and play continues only after the players who can still act press Next Round, while a seat whose character is dead or unable to act confirms automatically. Tap Auto-battle (🤖) to let the system play your character for this encounter, and tap it again to take back control at any time.</li><li>Travel (🧭) between the locations of the current module. Heroes of the Borderlands runs from the keep (🏰) to the wilds (🌲) and the caves (⛰️), while Lost Mine of Phandelver runs along the Triboar Trail, Phandalin, the wilderness leads and Wave Echo Cave. Either way you may negotiate or fight, and the DM rules how an encounter ends, the DM grants milestones up to level 3, and the adventure can be finished once you are back at the haven.</li></ol>`
        }
      },
      {
        id: "core",
        label: { zh: "核心规则", en: "Core rules" },
        html: { zh: dndParas("zh"), en: dndParas("en") }
      },
      {
        id: "automation",
        label: { zh: "自动化边界", en: "What is automated" },
        html: {
          zh: "<p>已自动处理普通攻击、视线墙体、攻击优势与劣势、偷袭、基本状态、移动、一次反应借机攻击、死亡豁免、治疗、法术位和专注伤害豁免。借机攻击自动使用反应。移动可以穿过友方角色所在格但不能停在那里，精细掩体没有自动化。</p><p>对话、躲藏、隐形、光照、购物道具、怪物特殊能力、完整族裔特性、背景专长和子职业能力由 DM 裁定。法术的 DM 裁定标识意味着只记录资源与专注，未自动应用法术效果。</p><p>本版职业与遭遇为可玩线上适配。魔法飞弹与灼热射线在界面中集中同一目标，复杂的分配目标请由 DM 裁定。地图、中文描述与角色板均为重建内容，不代表官方授权译文或盒内全部卡牌。</p>",
          en: "<p>Ordinary attacks, line of sight and walls, attack advantage and disadvantage, sneak attacks, basic conditions, movement, one reaction opportunity attack, death saves, healing, spell slots and concentration saves are all automated. Opportunity attacks spend your reaction automatically, movement passes through an ally's square but cannot stop there, and fine cover is not automated.</p><p>Dialogue, hiding, invisibility, lighting, shopping, monster special abilities, full ancestry traits, background feats and subclass abilities are ruled by the DM. A spell marked for DM ruling only records resources and concentration without applying its effect automatically.</p><p>The classes and encounters here are a playable online adaptation. Magic Missile and Scorching Ray focus a single target in the interface, so ask the DM to rule on complicated target splits. The map, the Chinese text and the character boards are rebuilt content and are neither an official licensed translation nor the complete set of box cards.</p>"
        }
      },
      {
        id: "classes",
        label: { zh: "职业与族裔", en: "Classes and ancestry" },
        html: { zh: "<p>开始后在此显示职业与族裔说明。</p>", en: "<p>Class and ancestry descriptions appear here once the game starts.</p>" }
      },
      {
        id: "spells",
        label: { zh: "法术卡", en: "Spell cards" },
        html: { zh: "<p>开始后在此显示法术卡说明。</p>", en: "<p>Spell card descriptions appear here once the game starts.</p>" }
      },
      {
        id: "agent_dm",
        label: { zh: "Agent 地下城主", en: "Agent Dungeon Master" },
        html: {
          zh: "<p>在房间设置里选择 Agent DM 后，2–4 位冒险者不需要真人 DM：Agent 描述场景、发起检定、指挥怪物并裁定自由行动。探索阶段只有「给 DM 发消息」一个入口：直接写想做的事，或点「下一站」「治疗药水」「短休」等快捷按钮把话填进输入框再发送。Agent 给出的下一步建议也会变成按钮，点一下只填词，不会弹出输入法。Agent 的回应会进入冒险日志（📜），可以按块翻阅；它交给队伍的地图、账簿等物件会登记在物品栏（🎒）里。</p><p>战斗中由你操作自己的角色，移动、攻击、施法都在行动栏完成，也可以点自动战斗（🤖）让系统代打本场遭遇，Agent 只负责怪物回合与 DM 裁定。Agent 调用失败时牌桌会暂停并显示 Retry，不会替你做决定。</p>",
          en: "<p>Pick Agent DM in the room settings and 2 to 4 adventurers can play without a human DM: the Agent describes scenes, calls for checks, runs the monsters and rules on free actions. During exploration the Tell DM box is the only entry: write what you want to do, or tap a quick button such as Next stop, Healing potion or Short rest to fill in the line and send it. Suggested next steps from the Agent also appear as buttons that only fill in the line, and the Agent answers in the adventure log (📜), which you can page through in blocks, while maps, ledgers and other objects the Agent hands to the party are recorded in the inventory (🎒).</p><p>In combat you run your own character from the action bar, or tap Auto-battle (🤖) to let the system play this encounter for you, while the Agent handles monster turns and DM rulings. If an Agent call fails the table pauses with a Retry button and nothing is decided for you.</p>"
        }
      },
      {
        id: "controls",
        label: { zh: "界面操作", en: "Controls" },
        html: {
          zh: "<p>Help 查看规则，Explain 之后点选元素查看解释，按 Esc 关闭。点击空白处或按 Esc 取消选择。图标可以悬停查看，手机点击后显示 3 秒提示。存档和刷新重连会保留角色资源与进度。</p>",
          en: "<p>Help shows the rules, Explain lets you tap any element for a description, and Esc closes either one. Click blank space or press Esc to cancel a selection. Icons can be hovered for a tip, a tap on a phone shows one for 3 seconds, and saving or refreshing keeps your character resources and progress.</p>"
        }
      }
    ]
  };
  function refreshDndCatalogue() {
    const classes = DND_HELP_CONFIG.sections.find(s => s.id === "classes");
    const spells = DND_HELP_CONFIG.sections.find(s => s.id === "spells");
    if (classes) {
      const list = Object.values(view?.classes || {}).map(c => `<p><strong>${esc(c.emoji + " " + c.name)}</strong>：${esc(c.description)}</p>`).join("");
      const species = Object.values(view?.species || {}).map(s => `<p><strong>${esc(s.emoji + " " + s.name)}</strong>：${esc(s.text)}</p>`).join("");
      classes.html.zh = (list + species) || classes.html.zh;
      classes.html.en = classes.html.en;
    }
    if (spells) {
      const list = Object.values(view?.spells || {}).map(s => `<p><strong>${esc(s.emoji + " " + s.name)} · ${s.level} 环</strong>：${esc(s.text)}</p>`).join("");
      if (list) spells.html.zh = list;
    }
  }
  let dndHelpWidget = null;
  let dndExplainWidget = null;
  function initDndHelpExplain() {
    if (dndHelpWidget || typeof window.obgCreateHelp !== "function") return;
    dndHelpWidget = window.obgCreateHelp(DND_HELP_CONFIG);
    dndExplainWidget = window.obgCreateExplain({
      gameId: "dnd_starter_set",
      attribute: "data-dnd-explain",
      explanations: DND_EXPLAIN,
      button: explainButton,
      root: () => panel,
      bypass: ["#dndStarterSetHelpBtn", "#dndStarterSetExplainBtn", "#dndDialogClose"]
    });
    helpButton?.addEventListener("click", () => {
      dndExplainWidget?.exit();
      refreshDndCatalogue();
      dndHelpWidget.open();
    });
    explainButton?.addEventListener("click", () => dndExplainWidget?.toggle());
  }
  function hideTip() { tooltip.hidden = true; clearTimeout(tipTimer); }
  function showTip(el) {
    if (!el?.dataset.dndTip || dndExplainWidget?.isActive() || dndHelpWidget?.isOpen() || dialog.open) return;
    tooltip.textContent = el.dataset.dndTip; tooltip.hidden = false;
    const r = el.getBoundingClientRect(), t = tooltip.getBoundingClientRect();
    tooltip.style.left = `${Math.max(12, Math.min(innerWidth - t.width - 12, r.left))}px`;
    tooltip.style.top = `${Math.max(12, Math.min(innerHeight - t.height - 12, r.bottom + 7))}px`;
    clearTimeout(tipTimer); tipTimer = setTimeout(hideTip, 3000);
  }
  function logRows(rows) { return rows.map(row => `<div class="dnd-log-row ${row.actors.includes(view.you) ? "is-you" : ""} ${row.kind === "roll" ? "is-roll" : ""} ${row.kind === "chat" ? "is-chat" : ""} ${row.kind === "narration" ? "is-narration" : ""} ${row.kind === "item" ? "is-item" : ""}">${story(row.text)}</div>`).join(""); }
  function setup() {
    const mine = hero(), selected = selectedClass || mine?.class_id;
    const taken = view.heroes.filter(h => h.id !== view.you).map(h => h.class_id);
    let html = `<div class="dnd-box"><h3>${view.is_dm ? "📖 地下城主" : "选择你的冒险者"}</h3><p class="dnd-scene-copy">${view.adventure_emoji} 本局模组：<strong>${esc(view.adventure_name)}</strong> · ${esc(view.adventure_goal)}</p>`;
    if (view.agent_dm) html += `<p class="dnd-scene-copy">🤖 本局由 ${esc(view.dm_name)} 主持，不需要真人 DM。选择你的冒险者后点击 Ready。</p>`;
    if (view.is_dm) html += `<p class="dnd-scene-copy">你将主持这场冒险。准备好描述场景、扮演住民，让同伴决定故事如何展开。</p>${button("Ready",{type:"ready"},"ready",allowed("ready"),"dnd-primary")}`;
    else if (!view.players.some(p => p.player_id === view.you)) html += `<p class="dnd-muted">Spectator · 等待冒险者准备。</p>`;
    else {
      html += `<div class="dnd-cards">${Object.entries(view.classes).map(([id,c]) => `<button type="button" class="dnd-class" data-dnd-class="${id}" aria-pressed="${selected === id}" ${explainAttrs(id)} ${taken.includes(id) || !allowed("choose") ? "disabled" : ""}><span class="dnd-icon">${c.emoji}</span><strong>${c.name}</strong><small>${c.role}</small><span>❤️ ${c.hp} · 🛡️ ${c.ac}</span><small class="dnd-class-kit">技能：${esc(c.skills.map(s=>view.skills[s].name).join(" · "))}</small><small class="dnd-class-kit">特性：${esc((CLASS_FEATURES[id]||[]).map(([,label,min])=>min>1?`${label}（${min} 级）`:label).join(" · "))}</small>${c.spells.length?`<small class="dnd-class-kit">法术：${esc(c.spells.map(s=>view.spells[s].name).join(" · "))}</small>`:""}<small>${taken.includes(id) ? "已被选择" : c.description}</small></button>`).join("")}</div>`;
      html += `<div class="dnd-fields">${field("dndSpecies","族裔",Object.entries(view.species).map(([k,s]) => [k,`${s.emoji} ${s.name}`]),mine?.species || "human","character")}${field("dndBackground","背景",Object.entries(view.backgrounds).map(([k,s]) => [k,`${s.emoji} ${s.name}`]),mine?.background || "soldier","character")}</div>`;
      html += `<div class="dnd-actions">${button("选择角色",{type:"choose_form"},"character",!!selected && allowed("choose"),"dnd-primary")}${button(view.ready.includes(view.you) ? "Ready ✓" : "Ready",{type:"ready"},"ready",!!mine && allowed("ready"))}</div>`;
    }
    html += `<div class="dnd-people">${view.players.map(p => `<span>${view.ready.includes(p.player_id) ? "✓" : "○"} ${esc(p.name)} · ${p.player_id === view.dm ? "DM" : view.classes[view.heroes.find(h=>h.id===p.player_id)?.class_id]?.name || "未选职业"}</span>`).join("")}${view.agent_dm ? `<span>🤖 ${esc(view.dm_name)}</span>` : ""}</div></div>`;
    return html;
  }
  function heroCards() {
    return `<div class="dnd-heroes${view.phase==="combat"?" is-compact":""}">${view.heroes.map(h => `<article class="dnd-hero ${h.id === view.you ? "is-you" : ""} ${h.id === view.actor && view.phase === "combat" ? "is-active" : ""} ${!h.hp ? "is-fallen" : ""}" data-dnd-explain="character"><strong>${esc(h.emoji + " " + h.name)}${h.id===view.you ? " · You" : ""}</strong><div class="dnd-muted">${esc(view.species[h.species].name)} · ${esc(view.classes[h.class_id].name)} · ${info(`⭐ ${h.level}`,"level")}</div><div class="dnd-health"><span style="width:${Math.max(0,Math.min(100,h.hp/h.max_hp*100))}%"></span></div><div class="dnd-stats">${info(`❤️ ${h.hp}/${h.max_hp}`,"hp")}${info(`🛡️ ${h.ac}`,"ac")}${info(`🧪 ${h.potions}`,"potion")}${info(`🎲 ${h.hit_dice}d${view.classes[h.class_id].hit_die}`,"rest")}${view.classes[h.class_id].spells.length ? info(`🔹 ${h.slots[0]} / ${h.slots[1]}`,"slots") : ""}</div><div class="dnd-hero-skills" data-dnd-explain="special"><div class="dnd-skill-row"><span class="dnd-skill-label">技能</span>${skillChips(h)}</div>${featureChips(h)?`<div class="dnd-skill-row"><span class="dnd-skill-label">特性</span>${featureChips(h)}</div>`:""}${spellChips(h)?`<div class="dnd-skill-row"><span class="dnd-skill-label">法术</span>${spellChips(h)}</div>`:""}</div>${!h.hp ? `<div class="dnd-muted">${h.dead ? "💀 死亡" : h.stable ? "🩹 稳定" : `死亡豁免 ✓${h.death_success} / ✕${h.death_fail}`}</div>` : ""}${h.conditions.length ? `<div class="dnd-muted">${info(h.conditions.map(c=>view.conditions[c]).join(" · "),"condition")}</div>` : ""}${autoSeats().includes(h.id)?`<div class="dnd-muted">${info("🤖 自动战斗中","auto_battle")}</div>`:""}${h.concentration ? `<div class="dnd-muted">✨ 专注：${esc(view.spells[h.concentration].name)}</div>` : ""}</article>`).join("")}</div>`;
  }
  // Who is left to fight, with the numbers needed to pick a target. Exact
  // values come from the engine for every viewer; DM-only material stays out.
  function foeCard(m, ref) {
    const down=m.hp<=0, low=!down&&m.hp<=m.max_hp/2, acting=m.id===view.actor&&view.phase==="combat";
    const pct=Math.max(0,Math.min(100,m.hp/m.max_hp*100)), cell=`${String.fromCharCode(65+m.pos[0])}${m.pos[1]+1}`;
    const dmg=m.damage?`${m.damage[0]}d${m.damage[1]}${m.damage[2]>0?`+${m.damage[2]}`:""}`:"—";
    const bonus=m.attack>=0?`+${m.attack}`:String(m.attack), reach=m.range>1?`🏹 ${m.range*5} 尺`:"🗡️ 近战";
    const dist=ref?Math.max(Math.abs(m.pos[0]-ref.pos[0]),Math.abs(m.pos[1]-ref.pos[1])):null;
    const notes=[...m.conditions.map(c=>view.conditions[c]),m.dodging?"闪避中":null,m.marked?"曳光弹标记":null].filter(Boolean).join(" · ");
    const tags=[acting?`<span class="dnd-foe-tag is-acting">行动中</span>`:"",down?`<span class="dnd-foe-tag is-down">已击败</span>`:low?`<span class="dnd-foe-tag is-low">残血</span>`:""].join("");
    const tip=`${m.name} · ${cell} · ❤️ ${m.hp}/${m.max_hp} · 🛡️ ${m.ac} · ⚔️ ${bonus} · 💥 ${dmg} · ${reach}${dist==null?"":` · 📍 距${ref.id===view.you?"你":ref.name} ${dist*5} 尺`}${notes?` · ${notes}`:""}`;
    return `<article class="dnd-foe${down?" is-down":""}${acting?" is-current":""}" tabindex="0" data-dnd-explain="foes" data-dnd-tip="${esc(tip)}"><div class="dnd-foe-head">${m.art ? `<img class="dnd-foe-art" src="${esc(m.art)}" alt="${esc(m.name)}">` : `<b>${esc(m.emoji)}</b>`}<strong>${esc(m.name)}</strong>${tags}<span class="dnd-foe-hp">${info(`❤️ ${m.hp}/${m.max_hp}`,"hp")}</span></div><div class="dnd-health" role="img" aria-label="生命 ${m.hp}/${m.max_hp}"><span style="width:${pct}%"></span></div><div class="dnd-foe-stats">${info(`🛡️ ${m.ac}`,"ac","dnd-foe-ac")}${info(`⚔️ ${bonus}`,"threat","dnd-foe-threat")}${info(`💥 ${dmg}`,"threat","dnd-foe-threat")}${info(reach,"attack","dnd-foe-reach")}${dist==null?"":info(`📍 距${ref.id===view.you?"你":ref.name} ${dist*5} 尺`,"movement","dnd-foe-dist")}</div>${notes?`<div class="dnd-foe-note">${esc(notes)}</div>`:""}</article>`;
  }
  function foes() {
    const list=(view.monsters||[]).filter(m=>m&&m.max_hp);
    if(!list.length||!view.initiative.length) return "";
    const ref=view.is_dm?unit(view.actor):hero(), alive=list.filter(m=>m.hp>0).length;
    const sorted=[...list].sort((a,b)=>(a.hp>0?0:1)-(b.hp>0?0:1)||String(a.id).localeCompare(String(b.id),undefined,{numeric:true}));
    return `<section class="dnd-foes" aria-label="敌人名册"><div class="dnd-foes-title">${info(`⚔️ 敌人 · 剩余 ${alive}/${list.length}`,"foes")}</div><div class="dnd-foes-grid">${sorted.map(m=>foeCard(m,ref)).join("")}</div></section>`;
  }
  function exploration() {
    return `${plan()}<div class="dnd-box"><div class="dnd-regions" data-dnd-tip="所在区域：队伍现在在「${esc(view.regions[view.scene_info.region].name)}」。"><span class="dnd-region-label">📍 所在区域</span>${Object.entries(view.regions).map(([id,r])=>`<span class="dnd-region ${view.scene_info.region===id ? "is-here" : ""}">${r.emoji} ${r.name}</span>`).join("")}</div><h3 class="dnd-scene-title">${view.scene_info.emoji} ${esc(view.scene_info.name)}</h3><p class="dnd-scene-copy">${story(view.scene_info.text)}</p>${view.is_dm ? `<div class="dnd-routes">${view.routes.map(r=>pickButton(`${r.emoji} ${r.name}${r.complete?" ✓":""}`,{type:"travel",scene:r.id,label:r.name},"travel",allowed("travel"))).join("")}</div>${selection?.type==="travel"?selectionBox():""}` : ""}${view.is_dm ? `<div class="dnd-actions">${button("⚔️ 开始遭遇",{type:"encounter"},"encounter",allowed("encounter")&&view.can_encounter,"dnd-danger")}${button("🌙 全队长休",{type:"rest",kind:"long"},"rest",allowed("rest")&&view.scene_info.safe&&!view.rested)}</div>` : ""}</div>`;
  }
  const coord = (x, y) => `${String.fromCharCode(65 + x)}${y + 1}`;
  // Exploration and combat draw the same hand-drawn plan: exploration shows
  // the party on it, combat adds the monsters and the movement highlights.
  function gridCells(combat) {
    const m = view.map, art = !!m.art, walls = new Set((m.walls || []).map(p => p.join(","))), tough = new Set((m.rough || []).map(p => p.join(",")));
    const blocks = new Set((m.blocks || []).map(p => p.join(",")));
    const doors = new Set((m.doors || []).map(p => p.join(","))), rooms = {}, props = {};
    (m.rooms || []).forEach(r => { rooms[`${r.x},${r.y}`] = r; });
    (m.props || []).forEach(p => { props[`${p.x},${p.y}`] = p; });
    const cells = [];
    for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) {
      const key = `${x},${y}`, u = units().find(t => t.pos[0] === x && t.pos[1] === y), wall = walls.has(key), door = doors.has(key), rough = tough.has(key), block = blocks.has(key);
      const room = rooms[key], prop = props[key];
      const reachable = combat && view.moves.some(t => t.x === x && t.y === y), selected = combat && selection?.type === "move" && selection.x === x && selection.y === y;
      const dead = u && (u.hp === 0 || u.health === "击败");
      const label = [coord(x, y), u ? u.name : "", u?.max_hp ? `❤️ ${u.hp}/${u.max_hp} · 🛡️ ${u.ac}` : "", room ? `${room.id} ${room.name}` : "",
        prop ? prop.label : "", door ? "门" : "", wall ? "墙体" : block ? "障碍物" : rough ? "困难地形" : ""].filter(Boolean).join(" · ");
      const cls = ["dnd-cell", wall ? "is-wall" : "", door ? "is-door" : "", rough ? "is-rough" : "", block ? "is-block" : "", reachable ? "is-reachable" : "", selected ? "is-selected" : "",
        u ? u.side === "heroes" ? "is-hero" : "is-monster" : "", u?.id === view.actor ? "is-current" : "", dead ? "is-defeated" : "", prop ? "has-prop" : ""].filter(Boolean).join(" ");
      const body = `${u ? (u.art ? `<span class="dnd-token-art" style="background-image:url('${esc(u.art)}')" aria-hidden="true"></span>` : esc(u.emoji)) : art ? "" : prop ? `<span class="dnd-prop">${esc(prop.emoji)}</span>` : wall ? "⬛" : block ? "🚧" : rough ? "·" : ""}${u?.side === "monsters" ? `<small>${esc(u.id.slice(1))}</small>` : ""}${room ? `<i class="dnd-room-tag${String(room.id).length > 1 ? " is-wide" : ""}">${esc(room.id)}</i>` : ""}`;
      cells.push(combat
        ? `<button type="button" class="${cls}" aria-label="${esc(label)}" data-dnd-cell="${x},${y}" data-dnd-at="${x},${y}" data-dnd-explain="${u ? "character" : "movement"}" data-dnd-tip="${esc(label)}">${body}</button>`
        : `<div class="${cls}" aria-label="${esc(label)}" data-dnd-at="${x},${y}" data-dnd-explain="plan" data-dnd-tip="${esc(label)}">${body}</div>`);
    }
    return cells.join("");
  }
  function gridAttrs() {
    const m = view.map;
    const art = m.art || "";
    return `data-dnd-terrain="${esc(m.terrain || "field")}"${art ? ' data-dnd-art="1"' : ""} style="--dnd-cols:${m.width};--dnd-aspect:${(m.width / m.height).toFixed(4)};--dnd-gap:${m.width > 11 ? 1 : 2}px${art ? `;background-image:url('${esc(art)}')` : ""}"`;
  }
  function roomChips() {
    const rooms = view.map.rooms || [];
    if (!rooms.length) return "";
    return `<div class="dnd-rooms" aria-label="房间与区域">${rooms.map(r => `<span class="dnd-room-chip" data-dnd-explain="plan" data-dnd-tip="${esc(r.id + " · " + r.name)}"><b>${esc(r.id)}</b>${esc(r.name)}</span>`).join("")}</div>`;
  }
  function map() {
    return `<section class="dnd-map-box"><div class="dnd-row dnd-map-title"><strong>${view.scene_info.emoji} ${esc(view.scene_info.name)}</strong>${info(`第 ${view.round} 轮`,"review")}</div><div class="dnd-grid" aria-label="战术地图" ${gridAttrs()}>${gridCells(true)}</div>${selection?.type==="move"?selectionBox():""}${roomChips()}<div class="dnd-legend">${info("👣 1 格 = 5 尺","movement")}${info("🟫 困难地形","movement")}${info("⬛ 墙体","map")}${info("🚧 障碍物","plan")}${info("🚪 门","plan")}${info("🔵 队伍 / 🔴 敌人","map")}</div><div class="dnd-initiative" aria-label="先攻顺序">${view.initiative.map(i=>{const u=unit(i.id);return `<span class="${i.id===view.actor?"is-current":""}" data-dnd-explain="initiative" data-dnd-tip="${esc(name(i.id)+" · "+details.initiative)}" tabindex="0">${u?.art ? `<img class="dnd-init-art" src="${esc(u.art)}" alt="" aria-hidden="true">` : `<b>${esc(u?.emoji||"🎲")}</b>`}<em>${esc(view.classes[u?.class_id]?.name||name(i.id))}</em><i>${i.total}</i></span>`;}).join("")}</div></section>`;
  }
  function plan() {
    const m = view.map;
    if (!m?.width) return "";
    return `<section class="dnd-map-box dnd-plan"><div class="dnd-row dnd-map-title"><strong>🗺️ 平面图</strong>${info("👣 1 格 = 5 尺","movement")}</div><div class="dnd-grid" aria-label="场景平面图" ${gridAttrs()}>${gridCells(false)}</div>${roomChips()}</section>`;
  }
  function selectionBox() {
    if(!selection) return "";
    const needsTarget=["attack","cast","potion","stabilize"].includes(selection.type);
    let targets=[];
    if(needsTarget) {
      const active=view.phase==="combat"?unit(view.actor):hero();
      const friendly=selection.type!=="attack" && (selection.type!=="cast" || ["heal","armor","manual"].includes(view.spells[selection.spell].kind));
      targets=units().filter(t=>friendly?t.side==="heroes"&&!t.dead:t.side!==active?.side&&t.hp!==0&&t.health!=="击败");
      if(selection.type==="cast"&&view.spells[selection.spell].kind==="manual") targets=units().filter(t=>!t.dead&&t.hp!==0&&t.health!=="击败");
      if(selection.type==="cast"&&view.spells[selection.spell].kind==="armor") targets=targets.filter(t=>t.id===active?.id);
      if(selection.type==="stabilize") targets=targets.filter(t=>t.hp===0&&!t.stable);
    }
    return `<div class="dnd-selection"><strong>${esc(selection.label||"")}</strong>${selection.type==="cast"?`<p class="dnd-muted">${esc(view.spells[selection.spell].text)}</p>`:""}${needsTarget?`<div class="dnd-targets">${targets.map(t=>{const stats=t.max_hp?` · ❤️ ${t.hp}/${t.max_hp} · 🛡️ ${t.ac}`:t.health?` · ${t.health}`:"";const face=t.art?`<img class="dnd-target-art" src="${esc(t.art)}" alt="" aria-hidden="true">`:esc(t.emoji);return `<button type="button" data-dnd-target="${esc(t.id)}" aria-pressed="${selection.target===t.id}" ${explainAttrs(selection.type==="cast"?selection.spell:selection.type)}>${face} ${esc(t.name)}${esc(stats)}</button>`;}).join("")}</div>`:""}<div class="dnd-actions">${button("Confirm",{type:"confirm"},selection.type,(!needsTarget||!!selection.target)&&allowed(selection.type),"dnd-primary")}${button("Cancel",{type:"cancel"},selection.type)}</div></div>`;
  }
  function spells(h, combat, open=true) {
    const list=view.classes[h.class_id].spells;
    if(!list.length) return "";
    return `<details data-dnd-detail="spells" ${combat&&open?"open":""}><summary>✨ 法术卡 · ${info(`🔹 ${h.slots[0]} / ${h.slots[1]}`,"slots")}</summary>${combat?"":`<p class="dnd-muted">施法要选法术位和目标，所以这里直接施放，不走「给 DM 发消息」。探索中只有治疗、护甲和标注 DM 裁定的法术可用。</p>`}<div class="dnd-spell-list" data-dnd-scroll="spells">${list.map(id=>{
      const s=view.spells[id];
      const can=allowed("cast")&&(!combat||(s.bonus?h.bonus_left:h.action_left)>0)&&(!combat||!s.level||!h.slot_used);
      const slots=s.level===0?[0]:[1,2].filter(n=>n>=s.level&&h.slots[n-1]>0);
      if(!slots.length) slots.push(s.level);
      return slots.map(slot=>pickButton(`${s.emoji} ${s.name} · ${slot?`${slot}环`:"戏法"}${s.kind==="manual"?" · DM 裁定":""}`,{type:"cast",spell:id,slot,label:`${s.emoji} ${s.name}`},id,can&&(!slot||h.slots[slot-1]>0)&&(combat||["heal","armor","manual"].includes(s.kind)),"dnd-special")).join("");
    }).join("")}</div></details>`;
  }
  // One compact row of chips: the DM's suggested next steps first, then the
  // routes and the party's own common actions. There are no group headings,
  // so the message box stays the focus.
  function quickChips(h) {
    const items=view.routes.map(r=>({label:`→ ${r.name}${r.complete?" ✓":""}`,quick:{intent:"travel",scene:r.id,text:`我们前往【${r.name}】。`},key:"travel",cls:"dnd-place"}));
    const mine=[];
    if(h.potions>0&&allowed("potion")) mine.push({label:`🧪 治疗药水 ×${h.potions}`,quick:{intent:"potion",target:h.id,text:"我喝一瓶治疗药水。"},key:"potion"});
    const fallen=view.heroes.find(x=>x.id!==h.id&&x.hp===0&&!x.dead&&!x.stable);
    if(fallen&&allowed("stabilize")) mine.push({label:`🩹 稳定 ${fallen.name}`,quick:{intent:"stabilize",target:fallen.id,text:`我为 ${fallen.name} 做医药检定。`},key:"stabilize"});
    if(h.class_id==="fighter"&&h.second_wind>0&&allowed("second_wind")) mine.push({label:`💨 回气 ×${h.second_wind}`,quick:{intent:"second_wind",text:"我使用回气恢复体力。"},key:"second_wind",cls:"dnd-special"});
    if(allowed("rest")&&h.hp>0&&h.hit_dice>0) mine.push({label:"⛺ 短休",quick:{intent:"rest",text:"我想短休，恢复一下。"},key:"rest"});
    if(view.scene===view.shop&&allowed("buy_potion")&&view.gold>=50) mine.push({label:"🧪 买药水 💰50",quick:{intent:"buy_potion",text:"我想买一瓶治疗药水。"},key:"gold"});
    const all=[...items,...mine];
    const suggestions=view.dm_options||[];
    if(!all.length&&!suggestions.length) return "";
    return `<div class="dnd-quick" aria-label="快捷输入">${suggestions.map(optionChip).join("")}${all.map(i=>quickChip(i.label,i.quick,i.key,true,i.cls||"")).join("")}</div>`;
  }
  function commands() {
    const combat=view.phase==="combat", h=combat?unit(view.actor):hero();
    const wide=!!window.matchMedia?.("(min-width:641px)").matches;
    const sayBox=view.legal_actions.includes("say")?`<div class="dnd-say" data-dnd-explain="say">${!combat&&!view.is_dm&&h?quickChips(h):""}<div class="dnd-say-row">${textArea("dndSayText","告诉 DM 你想做什么（打听、交涉、潜行、搜索……）","",400)}${button("💬 告诉 DM",{type:"say_form"},"say",allowed("say"),"dnd-primary")}</div></div>`:"";
    const autoBtn=combat&&!view.is_dm&&hero()&&view.legal_actions.includes("auto_battle")?autoToggle(autoSeats().includes(view.you)):"";
    const autoRow=autoBtn?`<div class="dnd-actions dnd-auto-row">${autoBtn}</div>`:"";
    let html=`<section class="dnd-box"><h3>${combat?`🎲 ${esc(name(view.actor))} 的回合`:view.is_dm?"📖 地下城主桌面":"给 DM 发消息"}</h3>`;
    if(view.pending_check) {
      const check=view.pending_check, label=view.abilities[check.ability]||view.skills[check.ability].name;
      html+=`<div class="dnd-selection"><strong>${esc(name(check.target))} · ${label}${check.kind==="save"?"豁免":"检定"}</strong><p class="dnd-muted">${check.mode===1?"优势：掷两次取高":check.mode===-1?"劣势：掷两次取低":"普通 d20"}${view.is_dm?` · DC ${check.dc}`:""}</p><div class="dnd-actions">${button("🎲 掷骰",{type:"roll_check"},"check",allowed("roll_check"),"dnd-primary")}${view.is_dm?button("Cancel",{type:"cancel_check"},"check",allowed("cancel_check")):""}</div></div>`;
    }
    if(!combat) html+=sayBox;
    if(combat&&h) html+=`<div class="dnd-stats">${info(`⚡ ${h.action_left??"—"}`,"action")}${info(`✦ ${h.bonus_left??"—"}`,"action")}${info(`👣 ${h.move_left==null?"—":h.move_left*5} 尺`,"movement")}${view.is_dm&&h.side==="monsters"?info(`❤️ ${h.hp}/${h.max_hp} · 🛡️ ${h.ac}`,"hp"):""}</div>`;
    if(!["travel","move","resolve","finish","level_up"].includes(selection?.type)) html+=selectionBox();
    if(combat&&view.current_turn!==view.you) html+=`<p class="dnd-muted" style="margin-top:10px">等待 ${esc(name(view.current_turn))} 操作；行动与骰子结果会实时显示。</p>`+autoRow;
    if(h&&((combat&&view.current_turn===view.you)||(!combat&&!view.is_dm))) {
      if(combat) {
        const weapons=h.side==="monsters"?["monster"]:view.classes[h.class_id].weapons;
        // One row for the whole turn: weapons, the universal moves, then the
        // hero's own items and class features. They wrap together instead of
        // taking three rows on a phone.
        let row=`${weapons.map(id=>pickButton(id==="monster"?"⚔️ 普通攻击":`${view.weapons[id].emoji} ${view.weapons[id].name}`,{type:"attack",weapon:id,label:id==="monster"?"普通攻击":view.weapons[id].name},"attack",allowed("attack"))).join("")}${["dodge","dash","disengage"].map((type,i)=>button(["🛡️ 闪避","👣 疾走","↗️ 脱离"][i],{type},type,allowed(type))).join("")}${h.conditions.includes("prone")?button("🧍 起身",{type:"stand"},"stand",allowed("stand")&&h.move_left>=3):""}`;
        if(h.side==="heroes") {
          row+=`${pickButton("🧪 治疗药水",{type:"potion",label:"治疗药水 · 2d4+2"},"potion",allowed("potion")&&h.potions>0&&(!combat||h.bonus_left>0))}${pickButton("🩹 稳定倒地者",{type:"stabilize",label:"医药检定 · DC10"},"stabilize",allowed("stabilize")&&(!combat||h.action_left>0))}`;
          if(h.class_id==="fighter") row+=button(`💨 回气 ${h.second_wind}`,{type:"second_wind"},"second_wind",allowed("second_wind")&&h.second_wind>0&&(!combat||h.bonus_left>0),"dnd-special dnd-feature")+(h.level>=2?button("⚡ 动作如潮",{type:"action_surge"},"action_surge",allowed("action_surge")&&h.surge>0,"dnd-special dnd-feature"):"");
          if(h.class_id==="rogue"&&h.level>=2) row+=button("✦ 狡猾疾走",{type:"cunning_dash"},"dash",h.bonus_left>0,"dnd-special dnd-feature")+button("✦ 狡猾脱离",{type:"cunning_disengage"},"disengage",h.bonus_left>0,"dnd-special dnd-feature");
        }
        html+=`<div class="dnd-actions">${row}</div>`;
      }
      // End turn and the auto-battle toggle share one row, so the spell cards
      // stay close under the actions; the toggle shows alone while waiting.
      if(combat) html+=`<div class="dnd-actions${autoBtn?" dnd-auto-row":""}">${button("结束回合 →",{type:"end_turn"},"end_turn",allowed("end_turn"),"dnd-primary")}${autoBtn}</div>`;
      if(h.side==="heroes") html+=`<div style="margin-top:12px">${spells(h,combat,wide)}</div>`;
    }
    if(combat&&sayBox) html+=`<details class="dnd-combat-say" data-dnd-detail="combatsay"><summary>💬 给 DM 发消息</summary>${sayBox}</details>`;
    html+=`</section>`;
    if(view.is_dm) html+=dmTools();
    return html;
  }
  function dmTools() {
    const targets=units().map(u=>[u.id,u.name]), heroOptions=view.heroes.map(h=>[h.id,h.name]), combat=view.phase==="combat";
    let html=`<section class="dnd-box dnd-dm"><details data-dnd-detail="dmguide" open><summary>🔒 场景提示 · DM</summary><p class="dnd-muted">${esc(view.dm_scene)}</p></details>`;
    html+=`<details data-dnd-detail="check"><summary>🎲 发起检定</summary>${field("dndCheckTarget","角色",heroOptions,heroOptions[0]?.[0],"check")}${field("dndCheckAbility","检定",[...Object.entries(view.abilities),...Object.entries(view.skills).map(([k,s])=>[k,s.name])],"perception","check")}<div class="dnd-fields">${input("dndDC","DC",12,5,30)}${field("dndCheckMode","掷骰",[[0,"普通"],[1,"优势"],[-1,"劣势"]],0,"check")}</div>${field("dndCheckKind","类别",[["check","属性／技能"],["save","属性豁免"]],"check","check")}${button("发起检定",{type:"check_form"},"check",allowed("request_check"))}</details>`;
    html+=`<details data-dnd-detail="narrate"><summary>📖 叙述与私有笔记</summary>${textArea("dndNarration","向全队描述当前情景")}${button("发布叙述",{type:"narrate_form"},"dm",allowed("narrate"))}<div style="margin-top:10px">${textArea("dndNote","DM 私有笔记",view.dm_note,4000)}${button("Save",{type:"note_form"},"note",allowed("note"))}</div></details>`;
    html+=`<details data-dnd-detail="items"><summary>🎒 物品与线索</summary>${inputText("dndItemName","名称","",40)}${textArea("dndItemText","说明（会显示在冒险者的物品栏里）","",600)}${button("登记物品",{type:"item_form"},"inventory",allowed("item_add"))}<div class="dnd-item-list">${(view.items||[]).map(row=>`<div class="dnd-item-row"><div><strong>${esc(row.name)}</strong><p>${rich(row.text)}</p></div>${button("移除",{type:"item_remove",id:row.id},"inventory",allowed("item_remove"))}</div>`).join("")||`<p class="dnd-muted">还没有登记物品。</p>`}</div></details>`;
    html+=`<details data-dnd-detail="ruling"><summary>⚖️ 裁定与资源</summary>${field("dndRulingTarget","目标",targets,targets[0]?.[0])}${input("dndDelta","HP ±",-1,-100,100)}${textArea("dndReason","裁定理由（公开）")}${button("调整生命",{type:"hp_form"},"ruling",allowed("adjust_hp"))}${field("dndCondition","状态",Object.entries(view.conditions),"poisoned","condition")}<div class="dnd-actions">${button("添加状态",{type:"condition_form",enabled:true},"condition",allowed("condition"))}${button("移除状态",{type:"condition_form",enabled:false},"condition",allowed("condition"))}</div><div class="dnd-actions">${pickButton("和平解决",{type:"resolve",outcome:"peace",label:"和平解决当前任务"},"ruling",allowed("resolve"))}${pickButton("判定胜利",{type:"resolve",outcome:"victory",label:"裁定当前遭遇胜利"},"ruling",allowed("resolve"))}</div>${!combat?`<div class="dnd-actions">${pickButton("⭐ 里程碑升级",{type:"level_up",label:"队伍提升一级（最高 3 级）"},"level",allowed("level_up")&&view.heroes.every(h=>h.level<3))}${pickButton("完成冒险",{type:"finish",label:"使用裁定理由作为结语，结束冒险"},"finish",allowed("finish")&&view.completed.length>0&&view.scene_info.safe)}</div>`:""}${["resolve","finish","level_up"].includes(selection?.type)?selectionBox():""}</details></section>`;
    return html;
  }
  function reviewPanel() {
    const auto=view.auto_ready||[], mineAuto=auto.includes(view.you), fallback=view.confirm_fallback===view.you;
    const autoFight=autoSeats();
    const title=view.phase==="round_review"?`第 ${view.round} 轮结束`:view.outcome==="defeat"?"冒险暂告一段落":view.phase==="final_review"||view.phase==="game_over"?"冒险纪事":"遭遇已结算";
    return `<div class="dnd-box dnd-review"><h3>${esc(title)}</h3><div class="dnd-scroll" data-dnd-scroll="report">${logRows(view.report)}</div><div class="dnd-people">${view.players.map(p=>`<span>${view.ready.includes(p.player_id)?"✓":"○"} ${esc(p.name)}${auto.includes(p.player_id)?" · 自动":""}${autoFight.includes(p.player_id)?" · 🤖 自动战斗":""}</span>`).join("")}</div>${view.game_over?`<p class="dnd-muted" style="margin-top:10px">已解决 ${view.completed.length} 个场景 · 💰 ${view.gold} 金币 · ${view.outcome==="defeat"?"队伍失败":"冒险完成"}</p>`:mineAuto?`<p class="dnd-muted" style="margin-top:10px">角色无法行动，已自动确认。</p>`:autoFight.includes(view.you)?`<p class="dnd-muted" style="margin-top:10px">自动战斗中，已自动确认。</p>`:`${fallback?`<p class="dnd-muted" style="margin-top:10px">其他席位都无法行动，需要你确认后继续。</p>`:""}<div class="dnd-actions">${button(view.ready.includes(view.you)?"Ready ✓":"Next Round",{type:"next_round"},"review",allowed("next_round"),"dnd-primary")}</div>`}</div>`;
  }
  // The shared Game panel header shows the chosen module; the manifest title
  // stays as the fallback outside a running game.
  function syncPanelTitle() {
    const el=document.querySelector('.game-panel[data-game-theme="dnd_starter_set"] .game-panel-title h2');
    if(!el) return;
    const fallback=(typeof GAME_ASSETS!=="undefined"&&GAME_ASSETS.dnd_starter_set?.panelTitle)||"🐉 边陲英雄";
    const text=view?.adventure_name?`${view.adventure_emoji} ${view.adventure_name}`:fallback;
    if(el.textContent!==text) el.textContent=text;
  }
  const baseSetGamePanelVisibility=window.setGamePanelVisibility;
  if(typeof baseSetGamePanelVisibility==="function"&&!baseSetGamePanelVisibility.dndWrapped){
    const wrapped=(...args)=>{const result=baseSetGamePanelVisibility(...args);syncPanelTitle();return result;};
    wrapped.dndWrapped=true;window.setGamePanelVisibility=wrapped;
  }
  // --- status tools and reference panels ---------------------------------
  // Gold, the main quest, the inventory, the character sheets and the full
  // log share one compact row in the status bar. Each opens a dialog so the
  // board itself stays short.
  const LOG_BLOCK = 40;
  const toolButton = (icon, label, kind, key) => `<button type="button" class="dnd-tool" data-dnd-panel="${kind}" ${explainAttrs(key)} aria-label="${esc(label)}"><span class="dnd-tool-icon" aria-hidden="true">${icon}</span><span class="dnd-tool-text">${esc(label)}</span></button>`;
  const statusTools = () => `<div class="dnd-status-tools"><span class="dnd-badge">${info(`💰 ${view.gold}`,"gold")}</span>${toolButton("🎯","主线","quest","quest")}${toolButton("🎒","物品","items","inventory")}${toolButton("👤","角色","hero","character")}${toolButton("📜","日志","log","journal")}</div>`;
  function questPanel() {
    const visited=view.visited_scenes||[], total=view.scene_total||visited.length;
    return `<div class="dnd-quest"><p class="dnd-quest-goal"><strong>${view.adventure_emoji} ${esc(view.adventure_name)}</strong>${esc(view.adventure_goal)}</p><p class="dnd-muted">已探索 ${visited.length} / ${total} 个地点 · 已解决 ${view.completed.length} 个场景</p><div class="dnd-quest-list">${visited.map(s=>`<div class="dnd-quest-row${s.complete?" is-done":""}${s.here?" is-here":""}"><span class="dnd-quest-emoji">${s.emoji}</span><div><strong>${esc(s.name)}</strong><small>${esc(s.region)}${s.complete?" · ✓ 已解决":""}${s.here?" · 📍 当前":""}</small></div></div>`).join("")}</div></div>`;
  }
  // Maps come with a drawn picture; a generic sketch says so.
  const itemArt = row => row.art ? `<img class="dnd-item-art" src="${esc(row.art)}" alt="${esc(row.name)}">${row.art_sketch?`<small class="dnd-item-art-note">示意草图，具体内容以上面的文字为准</small>`:""}` : "";
  // The bag lists what the party holds. Where to get something the party does
  // not hold is answered when the player taps the word in the story, not here.
  function itemsPanel() {
    const rows=view.items||[];
    if(!rows.length) return `<p class="dnd-muted">还没有物品。DM 交给队伍的地图、账簿、钥匙等剧情物件会登记在这里。</p>`;
    return `<div class="dnd-item-list">${rows.map(row=>`<div class="dnd-item-row"><div><strong>🎒 ${esc(row.name)}</strong><p>${story(row.text)}</p>${itemArt(row)}${row.scene_name?`<small>${esc(row.scene_name)}</small>`:""}</div></div>`).join("")}</div>`;
  }
  const heroPanel = () => view.heroes.length ? heroCards() : `<p class="dnd-muted">还没有冒险者选定角色。</p>`;
  // The log is long, so it is read in blocks. The navigation is one short
  // line: a counter, two arrows and a jump to the newest block.
  const logPageCount = () => Math.max(1, Math.ceil((view.history||[]).length/LOG_BLOCK));
  const logPageIndex = () => (logPage<0 ? logPageCount()-1 : Math.min(logPage, logPageCount()-1));
  function logPanel() {
    const rows=view.history||[], pages=logPageCount(), page=logPageIndex();
    const slice=rows.slice(page*LOG_BLOCK,(page+1)*LOG_BLOCK);
    const total=view.history_total??rows.length, dropped=view.history_dropped||0;
    return `<div class="dnd-log-panel"><div class="dnd-log-nav"><span>共 ${total} 条 · 第 ${page+1}/${pages} 块</span><span class="dnd-log-nav-btns"><button type="button" class="dnd-log-nav-btn" data-dnd-log-nav="prev" aria-label="上一块" ${page<=0?"disabled":""}>‹</button><button type="button" class="dnd-log-nav-btn" data-dnd-log-nav="next" aria-label="下一块" ${page>=pages-1?"disabled":""}>›</button><button type="button" class="dnd-log-nav-btn" data-dnd-log-nav="last" ${page>=pages-1?"disabled":""}>最新</button></span></div>${dropped?`<p class="dnd-muted">最早的 ${dropped} 条超出保留上限，未显示。</p>`:""}<div class="dnd-scroll dnd-log-scroll" data-dnd-scroll="log" data-dnd-page="${page}">${logRows(slice)||`<p class="dnd-muted">还没有日志。</p>`}</div></div>`;
  }
  // Tapping an item word in the text answers two questions: is it in the bag,
  // and if not, where can the party get it?
  function itemLookup(key) {
    const link=(view?.item_links||[]).find(r=>r.key===key);
    if(link) return {name:link.name, owned:link.owned, text:link.text, hint:link.hint, scene:link.scene, art:link.art||"", art_sketch:Boolean(link.art_sketch), showcase:Boolean(link.showcase), note:link.note||""};
    if(String(key).startsWith("noun:")) {
      const term=String(key).slice(5), noun=(view?.item_nouns||[]).find(r=>r.term===term);
      return {name:term, owned:false, text:"", hint:noun?.hint||"", scene:"", art:"", art_sketch:false, showcase:false, note:""};
    }
    return null;
  }
  function itemPanel() {
    const info=itemLookup(itemKey);
    if(!info) return `<p class="dnd-muted">没有这件物品的记录。</p>`;
    if(info.owned) return `<div class="dnd-item-card is-owned"><strong>🎒 物品栏里有「${esc(info.name)}」</strong><p>${story(info.text)}</p>${itemArt(info)}${info.scene?`<small>获得地点：${esc(info.scene)}</small>`:""}</div>`;
    // Marks and emblems are illustrations, not bag items: show what they look like.
    if(info.showcase) return `<div class="dnd-item-card is-showcase"><strong>${esc(info.name)}</strong>${itemArt(info)}<p>${rich(info.note||info.hint||"")}</p></div>`;
    return `<div class="dnd-item-card"><strong>还没有「${esc(info.name)}」</strong><p>${rich(info.hint||"目前没有这件物品的获取线索。可以让 DM 把它交给队伍，或在 DM 面板的「物品与线索」里登记。")}</p></div>`;
  }
  const PANELS = {
    quest: ["🎯 主线任务", questPanel],
    items: ["🎒 物品与线索", itemsPanel],
    hero: ["👤 角色详情", heroPanel],
    log: ["📜 冒险日志", logPanel],
    item: ["🔎 物品线索", itemPanel],
  };
  const dialogTitle = document.getElementById("dndDialogTitle"), dialogBody = document.getElementById("dndDialogBody");
  function paintPanel() {
    const spec=PANELS[panelKind];
    if(!spec||!view) return;
    const before=dialogBody.querySelector('[data-dnd-scroll="log"]');
    const keep=before?{page:before.dataset.dndPage,top:before.scrollTop}:null;
    dialogTitle.textContent=spec[0];
    dialogBody.innerHTML=spec[1]();
    const after=dialogBody.querySelector('[data-dnd-scroll="log"]');
    if(after) after.scrollTop=keep&&keep.page===after.dataset.dndPage?keep.top:(logPage<0?after.scrollHeight:0);
  }
  function openItem(key, trigger) { itemKey=key; openPanel("item", trigger); }
  function openPanel(kind, trigger) {
    if(!PANELS[kind]||!view) return;
    panelKind=kind;
    if(kind==="log") logPage=-1;
    returnFocus=trigger||document.activeElement;
    if(!dialog.open) dialog.showModal();
    paintPanel();
  }
  function recentBox() {
    const total=view.history_total??view.history.length;
    return `<details class="dnd-box dnd-recent" data-dnd-detail="recent"><summary>最近行动 · ${rich(view.history.at(-1)?.text || "")}</summary><div class="dnd-scroll" data-dnd-scroll="recent">${logRows(view.history.slice(-6))}</div><div class="dnd-recent-foot"><button type="button" class="dnd-link" data-dnd-panel="log" ${explainAttrs("journal")}>📜 查看全部 ${total} 条</button></div></details>`;
  }
  function render() {
    if(!view) return;
    const scrolls={}, opened={};
    surface.querySelectorAll("[data-dnd-scroll]").forEach(el=>{scrolls[el.dataset.dndScroll]=el.scrollTop;});
    surface.querySelectorAll("details[data-dnd-detail]").forEach(el=>{opened[el.dataset.dndDetail]=el.open;});
    const focused=document.activeElement?.id, focusStart=document.activeElement?.selectionStart, focusEnd=document.activeElement?.selectionEnd;
    const reviewing=["round_review","encounter_review","final_review","game_over"].includes(view.phase);
    const combatNow=view.phase==="combat", phaseChanged=lastPhase!==view.phase;
    lastPhase=view.phase;
    // In combat the recent log follows the action buttons, so the map and the
    // buttons stay together on the first screen.
    const recent=reviewing?"":recentBox();
    const yours=allowed("ready")||allowed("next_round")||allowed("roll_check")||(view.phase==="combat"&&view.current_turn===view.you);
    document.body.classList.toggle("dnd-needs-action",!!yours);
    const subtitle=view.agent_dm&&view.dm_acting?"🤖 Agent DM 正在行动…":reviewing?(view.ready.includes(view.you)?(autoSeats().includes(view.you)?"自动战斗中，已自动确认":(view.auto_ready||[]).includes(view.you)?"角色无法行动，无需确认":"已确认，等待其他人"):view.confirm_fallback===view.you?"其他席位都无法行动，请确认以继续":"请确认后继续"):view.phase==="combat"?`${name(view.actor)} 的回合${autoSeats().includes(view.actor)?" · 🤖 自动":""}`:view.pending_check?`等待 ${name(view.pending_check.target)} 掷骰`:view.phase==="setup"?(yours?"轮到你：选择角色并准备":"等待其他冒险者"):view.is_dm?"轮到你：描述世界，回应选择":yours?"轮到你：告诉 DM 想做什么":"等待其他冒险者";
    const content=view.phase==="setup"?setup():`<div class="dnd-columns${combatNow?" is-combat":""}"><main>${view.phase==="exploration"?exploration():view.initiative.length?map():exploration()}${combatNow?"":recent}</main><aside>${foes()}${reviewing?reviewPanel():commands()}${combatNow?recent:""}</aside></div>`;
    // The game body sits directly in the Game panel: no extra frame and no
    // second title bar. The shared panel header already names the game.
    surface.innerHTML=`<div class="dnd-status ${yours?"is-yours":""}" data-dnd-explain="edition"><strong>${esc(phaseNames[view.phase])}</strong><span class="dnd-status-sub">${!connected()?"Disconnected":busy?"Sending…":esc(subtitle)}</span>${statusTools()}</div><div class="dnd-content${view.phase==="combat"?" is-combat":""}">${content}</div>`;
    syncPanelTitle();
    surface.querySelectorAll("[data-dnd-scroll]").forEach(el=>{if(scrolls[el.dataset.dndScroll]!=null)el.scrollTop=scrolls[el.dataset.dndScroll];});
    // Spell cards default open on wide screens and closed on phones, so a phase
    // change takes the new default instead of the previous phase's state.
    surface.querySelectorAll("details[data-dnd-detail]").forEach(el=>{const key=el.dataset.dndDetail;if(opened[key]!=null&&!(phaseChanged&&key==="spells"))el.open=opened[key];});
    const next=focused&&document.getElementById(focused);
    if(next&&surface.contains(next)){next.focus({preventScroll:true});if(typeof focusStart==="number"&&next.type!=="number")next.setSelectionRange?.(focusStart,focusEnd);}
  }
  function send(command) {
    if(!view||busy||!connected()) return;
    busy=true; hideTip(); render();
    sendAction({...command,game_instance_id:view.game_instance_id,window_id:view.window_id});
    clearTimeout(busyTimer); busyTimer=setTimeout(()=>{busy=false;render();},5000);
  }
  const value = id => document.getElementById(id)?.value ?? drafts[id];
  function handleCommand(command) {
    const type=command.type;
    if(type==="cancel"){selection=null;render();return;}
    if(type==="choose_form") {send({type:"choose",class_id:selectedClass||hero()?.class_id,species:value("dndSpecies"),background:value("dndBackground")});return;}
    if(type==="check_form") {send({type:"request_check",target:value("dndCheckTarget"),ability:value("dndCheckAbility"),kind:value("dndCheckKind"),mode:Number(value("dndCheckMode")),dc:Number(value("dndDC"))});return;}
    if(type==="say_form") {const text=(value("dndSayText")||"").trim();if(text){const quick=pendingQuick&&pendingQuick.text.trim()===text?pendingQuick:null;const action={type:"say",text};if(quick){action.intent=quick.intent;if(quick.scene)action.scene=quick.scene;if(quick.target)action.target=quick.target;}drafts.dndSayText="";pendingQuick=null;send(action);}return;}
    if(type==="narrate_form"||type==="note_form") {const id=type==="narrate_form"?"dndNarration":"dndNote";send({type:type==="narrate_form"?"narrate":"note",text:value(id)||""});return;}
    if(type==="item_form") {const name=(value("dndItemName")||"").trim(), text=(value("dndItemText")||"").trim(); if(name&&text){drafts.dndItemName="";drafts.dndItemText="";send({type:"item_add",name,text});} return;}
    if(type==="hp_form") {send({type:"adjust_hp",target:value("dndRulingTarget"),delta:Number(value("dndDelta")),reason:value("dndReason")||""});return;}
    if(type==="condition_form") {send({type:"condition",target:value("dndRulingTarget"),condition:value("dndCondition"),enabled:command.enabled});return;}
    if(type==="confirm") {
      if(!selection) return;
      const {label,...action}=selection;
      if(["finish","resolve"].includes(action.type)) action.reason=value("dndReason")||"";
      selection=null;send(action);return;
    }
    send(command);
  }
  surface.addEventListener("input",e=>{if(e.target.matches("[data-dnd-draft]")){drafts[e.target.id]=e.target.value;if(e.target.id==="dndSayText"&&pendingQuick&&e.target.value!==pendingQuick.text)pendingQuick=null;}});
  surface.addEventListener("change",e=>{if(e.target.matches("[data-dnd-draft]"))drafts[e.target.id]=e.target.value;});
  surface.addEventListener("click",event=>{
    const panelButton=event.target.closest("[data-dnd-panel]");
    if(panelButton){openPanel(panelButton.dataset.dndPanel,panelButton);return;}
    const itemLink=event.target.closest("[data-dnd-item]");
    if(itemLink){openItem(itemLink.dataset.dndItem,itemLink);return;}
    if(busy) return;
    const command=event.target.closest("[data-dnd-command]"), pick=event.target.closest("[data-dnd-pick]"), cls=event.target.closest("[data-dnd-class]"), target=event.target.closest("[data-dnd-target]"), cell=event.target.closest("[data-dnd-cell]"), quick=event.target.closest("[data-dnd-quick]"), suggestion=event.target.closest("[data-dnd-option]");
    if(command){handleCommand(JSON.parse(command.dataset.dndCommand));return;}
    if(suggestion){pendingQuick=null;drafts.dndSayText=suggestion.dataset.dndOption;selection=null;document.getElementById("dndSayText")?.blur();render();return;}
    if(quick){const q=JSON.parse(quick.dataset.dndQuick);pendingQuick=q;drafts.dndSayText=q.text;selection=null;document.getElementById("dndSayText")?.blur();render();return;}
    if(pick){selection=JSON.parse(pick.dataset.dndPick);render();return;}
    if(cls){selectedClass=cls.dataset.dndClass;render();return;}
    if(target&&selection){selection.target=target.dataset.dndTarget;render();return;}
    if(cell){const [x,y]=cell.dataset.dndCell.split(",").map(Number);if(view.moves.some(m=>m.x===x&&m.y===y)&&allowed("move")){selection={type:"move",x,y,label:`移动到 ${String.fromCharCode(65+x)}${y+1}`};render();}else showTip(cell);return;}
    const tip=event.target.closest("[data-dnd-tip]");if(tip){showTip(tip);return;}
    if(!event.target.closest("button,input,textarea,select,label,summary,details")){selection=null;hideTip();render();}
  });
  document.addEventListener("keydown",event=>{
    if(panel.classList.contains("hidden"))return;
    if(event.key==="Escape"){dndExplainWidget?.exit();hideTip();if(!dialog.open){selection=null;pendingQuick=null;render();}}
  },true);
  surface.addEventListener("pointerover",e=>{if(e.pointerType==="mouse")showTip(e.target.closest("[data-dnd-tip]"));});
  surface.addEventListener("pointerout",e=>{if(e.pointerType==="mouse")hideTip();});
  surface.addEventListener("focusin",e=>showTip(e.target.closest("[data-dnd-tip]")));
  surface.addEventListener("focusout",hideTip);
  document.getElementById("dndDialogClose").addEventListener("click",()=>dialog.close());
  // The close event is queued: a new panel may already be open by the time it fires.
  dialog.addEventListener("close",()=>{if(dialog.open)return;panelKind=null;logPage=-1;itemKey=null;if(returnFocus?.isConnected)returnFocus.focus();});
  dialog.addEventListener("click",event=>{
    const itemLink=event.target.closest("[data-dnd-item]");
    if(itemLink){openItem(itemLink.dataset.dndItem,itemLink);return;}
    const nav=event.target.closest("[data-dnd-log-nav]");
    if(nav){
      const page=logPageIndex();
      logPage=nav.dataset.dndLogNav==="prev"?Math.max(0,page-1):nav.dataset.dndLogNav==="next"?Math.min(logPageCount()-1,page+1):-1;
      paintPanel();return;
    }
    if(event.target!==dialog)return;
    const r=dialog.getBoundingClientRect();
    if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();
  });
  window.addEventListener("resize",hideTip);window.addEventListener("blur",hideTip);document.addEventListener("scroll",hideTip,true);
  function clear(){view=null;signature=null;selection=null;selectedClass=null;drafts={};pendingQuick=null;panelKind=null;logPage=-1;itemKey=null;busy=false;clearTimeout(busyTimer);dndExplainWidget?.exit();hideTip();document.body.classList.remove("dnd-needs-action");if(dialog.open)dialog.close();surface.innerHTML='<div class="dnd-wait">Waiting to start · 由真人或 Agent 担任地下城主</div>';syncPanelTitle();}
  window.renderDndStarterSetGameState = data => {
    if(data?.view?.game_id!=="dnd_starter_set"||currentGameType!=="dnd_starter_set")return;
    if(data.room_id&&currentRoomState?.room_id!==data.room_id)return;
    const next=`${data.room_id}:${data.view.game_instance_id}:${data.view.window_id}:${data.view.you}`;
    if(view?.game_instance_id&&view.game_instance_id!==data.view.game_instance_id){drafts={};selectedClass=null;pendingQuick=null;}
    if(next!==signature){selection=null;hideTip();}
    if(next!==signature||view?.revision!==data.view.revision){busy=false;clearTimeout(busyTimer);}
    signature=next;view=data.view;render();
    if(dialog.open&&panelKind)paintPanel();
  };
  window.showDndStarterSetHeaderActions = visible => {
    header.style.display=visible?"flex":"none";
    if(!visible){dndExplainWidget?.exit();dndHelpWidget?.close();hideTip();clear();}
    if(typeof syncRoomControlsExplainButton==="function")syncRoomControlsExplainButton();
  };
  // --- room settings: human DM or Agent DM -----------------------------------
  const configBox = document.getElementById("dndStarterSetConfigBox");
  const dmSelect = document.getElementById("dndStarterSetDmSelect");
  const dmHint = document.getElementById("dndStarterSetDmHint");
  const adventureSelect = document.getElementById("dndStarterSetAdventureSelect");
  const adventureHint = document.getElementById("dndStarterSetAdventureHint");
  const agentSettingsBtn = document.getElementById("dndStarterSetAgentSettingsBtn");
  let configRoomId = null, agentEnablePending = false, agentEnableError = "", agentEnableFailed = false;
  let agentConfigurePending = false, agentConfigureError = "";
  const roomState = () => (typeof currentRoomState === "undefined" ? null : currentRoomState);
  const selectedDmMode = () => (dmSelect?.value === "agent" ? "agent" : "human");
  const adventureOption = value => (value && adventureSelect?.querySelector(`option[value="${value}"]`) ? value : "borderlands");
  const selectedAdventure = () => adventureOption(adventureSelect?.value);

  function renderAdventureHint() {
    if (adventureHint) adventureHint.textContent = adventureSelect?.selectedOptions?.[0]?.dataset.hint || "";
  }

  function renderDmHint(state = roomState()) {
    if (!dmHint || !agentSettingsBtn) return;
    const agent = state?.agent || null;
    const local = Boolean(window.obgRoomAgent?.hasLocalConfig?.());
    let text = "第一席真人担任地下城主（DM），2–4 位冒险者，共 3–5 人。", showSettings = false, ready = false;
    if (selectedDmMode() === "agent" && state?.status === "lobby") {
      if (agent?.enabled && agent.configured) {
        text = "Agent 已就绪：2–4 位冒险者即可开局，不需要真人 DM。 ✓"; ready = true;
      } else if (!local) {
        text = "需要先在 Settings → Agent 里保存 Agent 设置（接口地址、API key 和模型都要填）。"; showSettings = true;
      } else if (!agent?.enabled) {
        text = agentEnableError || (agentEnablePending ? "正在为本房间开启 Agent…" : "开局前需要为本房间开启 Agent。");
        showSettings = Boolean(agentEnableError);
      } else {
        text = agentConfigureError || (agentConfigurePending ? "正在把 Agent 设置发送到房间…" : "正在把 Agent 设置发送到房间…");
        showSettings = Boolean(agentConfigureError);
      }
    } else if (selectedDmMode() === "agent") {
      text = "本局由 Agent 地下城主主持。";
    }
    dmHint.textContent = text;
    dmHint.classList.toggle("is-ready", ready);
    agentSettingsBtn.hidden = !showSettings;
    // Start stays in step with the Agent's readiness.
    if (typeof updateRoomActionButtons === "function") updateRoomActionButtons();
  }

  // The Agent DM needs the room's Agent on and configured. That is two round
  // trips, so this runs again on every room state until both are done. A
  // failure stops the retries until the player picks Agent DM again or saves
  // new Agent settings.
  function syncDmAgent(state = roomState(), { retry = false } = {}) {
    const api = window.obgRoomAgent;
    if (retry) { agentEnableError = ""; agentEnableFailed = false; agentConfigureError = ""; }
    const agent = state?.agent || {};
    if (state?.game_type !== "dnd_starter_set" || state.status !== "lobby" || !api?.setEnabled) { renderDmHint(state); return; }
    const wantsAgent = selectedDmMode() === "agent";
    if (!wantsAgent) {
      if (!agent.enabled && !agentEnablePending) {
        agentEnablePending = true; renderDmHint(state);
        api.setEnabled(false).then(response => {
          agentEnablePending = false;
          agentEnableError = response?.ok ? "" : (response?.message || "无法关闭 Agent。");
          renderDmHint();
        });
        return;
      }
      renderDmHint(state); return;
    }
    if (agent.enabled && agent.configured) { renderDmHint(state); return; }
    if (!api.hasLocalConfig?.()) { renderDmHint(state); return; }
    if (agent.enabled) {
      if (agentConfigurePending || agentConfigureError || !api.configure) { renderDmHint(state); return; }
      agentConfigurePending = true; renderDmHint(state);
      api.configure().then(response => {
        agentConfigurePending = false;
        agentConfigureError = response?.ok ? "" : (response?.message || "无法把 Agent 设置发送到房间。");
        renderDmHint();
      });
      return;
    }
    if (agentEnablePending || agentEnableFailed) { renderDmHint(state); return; }
    agentEnablePending = true; renderDmHint(state);
    api.setEnabled(true).then(response => {
      agentEnablePending = false;
      agentEnableError = response?.ok ? "" : (response?.message || "无法开启 Agent。");
      agentEnableFailed = !response?.ok;
      renderDmHint();
    });
  }

  // Start waits for the room's Agent while Agent DM is chosen, so the table
  // never starts into the server's guard error.
  function startBlocker(state = roomState()) {
    if (state?.game_type !== "dnd_starter_set" || state.status !== "lobby" || selectedDmMode() !== "agent") return "";
    const agent = state.agent || {};
    if (agent.enabled && agent.configured) return "";
    if (!window.obgRoomAgent?.hasLocalConfig?.()) {
      return "Agent DM needs Agent settings. Open Settings > Agent and save the endpoint URL, API key and model.";
    }
    if (!agent.enabled) {
      if (agentEnablePending) return "Turning on the Agent for this room...";
      return agentEnableError
        ? `Agent DM could not turn on the room's Agent: ${agentEnableError}`
        : "Agent DM needs the room's Agent turned on. Pick Agent DM again to retry.";
    }
    if (agentConfigurePending) return "Sending Agent settings to the room...";
    return agentConfigureError
      ? `Agent DM settings were rejected: ${agentConfigureError}`
      : "Agent DM is waiting for the room's Agent settings. Open Settings > Agent and save them.";
  }
  window.obgRoomStartBlocker = startBlocker;

  function updateDndStarterSetConfigUI(state = roomState()) {
    if (!configBox) return;
    const visible = state?.game_type === "dnd_starter_set";
    configBox.classList.toggle("hidden", !visible);
    configBox.setAttribute("aria-hidden", (!visible).toString());
    if (!visible) { configRoomId = null; return; }
    const inGame = state.status !== "lobby";
    if (configRoomId !== state.room_id || (inGame && view?.game_id === "dnd_starter_set")) {
      configRoomId = state.room_id;
      if (dmSelect) dmSelect.value = (inGame && view?.dm_mode === "agent") || (!inGame && state.game_config?.dm_mode === "agent") ? "agent" : "human";
      if (adventureSelect) adventureSelect.value = adventureOption((inGame && view?.adventure) || state.game_config?.adventure);
    }
    if (dmSelect) dmSelect.disabled = inGame;
    if (adventureSelect) adventureSelect.disabled = inGame;
    renderDmHint(state);
    renderAdventureHint();
  }
  window.getDndStarterSetConfig = () => ({ dm_mode: selectedDmMode(), adventure: selectedAdventure() });
  window.updateDndStarterSetConfigUI = updateDndStarterSetConfigUI;
  dmSelect?.addEventListener("change", () => {
    if (typeof updateRoomActionButtons === "function") updateRoomActionButtons();
    syncDmAgent(undefined, { retry: true });
  });
  adventureSelect?.addEventListener("change", () => {
    renderAdventureHint();
    if (typeof updateRoomActionButtons === "function") updateRoomActionButtons();
  });
  agentSettingsBtn?.addEventListener("click", () => window.obgRoomAgent?.openSettings?.());
  const previousDndAgentSettingsChanged = window.obgOnAgentSettingsChanged;
  window.obgOnAgentSettingsChanged = () => {
    if (typeof previousDndAgentSettingsChanged === "function") previousDndAgentSettingsChanged();
    if (selectedDmMode() === "agent") syncDmAgent(undefined, { retry: true }); else renderDmHint();
  };

  function roomSync(state){
    if(state?.game_type!=="dnd_starter_set"||state.status==="lobby")clear();
    updateDndStarterSetConfigUI(state);
    // Keep the room's Agent in step with the chosen mode, even when the choice
    // was made before the room state arrived or after a reconnect.
    if(state?.game_type==="dnd_starter_set"&&state.status==="lobby")syncDmAgent(state);
  }
  function sync(){socket.on("room:state",roomSync);socket.on("system:error",()=>{busy=false;clearTimeout(busyTimer);render();});socket.on("disconnect",()=>{busy=false;clearTimeout(busyTimer);render();});socket.on("connect",render);if(typeof currentRoomState!=="undefined")roomSync(currentRoomState);if(typeof lastGameStatePayload!=="undefined"&&lastGameStatePayload?.game_type==="dnd_starter_set")window.renderDndStarterSetGameState(lastGameStatePayload);}
  initDndHelpExplain();
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",sync,{once:true});else sync();
})();
