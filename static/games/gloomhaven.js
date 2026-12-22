(() => {
  "use strict";
  const $ = suffix => document.getElementById(`gloomhaven${suffix}`);
  const panel = $("Panel"), header = $("HeaderActions"), dialog = $("Dialog"), tooltip = $("Tooltip");
  const elementInfo = {fire:["🔥","火"],ice:["❄️","冰"],air:["🌬️","风"],earth:["🌿","土"],light:["☀️","光"],dark:["🌑","暗"]};
  const conditionInfo = {poison:["☠️","中毒"],wound:["🩸","创伤"],disarm:["⛔","缴械"],immobilize:["⛓️","定身"],stun:["💫","晕眩"],muddle:["🌀","困惑"],strengthen:["✨","强化"]};
  const monsters = {guard:["🪓","强盗守卫"],archer:["🏹","强盗弓手"],bones:["💀","活骸"]};
  const explanations = {
    scenario:["战术遭遇版", "你们是一支合作闯关的佣兵队伍，每关的目标都是击败两个房间里的全部怪物。单人游玩时，你控制两名佣兵，多人游玩时每人控制一名。这里采用初版的战斗框架，提供六种职业、精简能力牌和三个原创关卡。房主可以选择从哪一关开始，以及 0–2 的难度。难度会改变怪物的生命、攻击、陷阱伤害和奖励，打赢第三关就完成了这次远征。"],
    ready:["Ready · 准备", "先为自己控制的佣兵选职业，队伍里的职业不能重复。单人游玩时要分别选好两名佣兵。房主可以在所有人都还没点 Ready 时调整关卡和难度。选好后点 Ready，等全员准备完毕，大家就会拿到各自的能力牌，开始第一轮选牌。"],
    round:["Round · 轮次", "一轮是大家各行动一次的完整过程，轮到某一名佣兵或怪物行动的那一段叫它的回合。每轮先选两张牌，等全员提交后，再按先攻（⌛，决定行动早晚的数字）从小到大行动。也可以选择长休，用这一轮的行动机会换回用过的牌，具体做法见 Help 的休息说明。全部行动结束后，游戏会停在回顾界面。看完结果、处理好需要的休息，再点 Next Round，等全员确认后才开始下一轮。即使你的佣兵已退出本关，也仍然需要确认。"],
    cards:["Ability cards（🂠）· 能力牌", "能力牌决定你这次能做什么。每轮从手牌里选两张，先点的那张决定先攻（⌛），数字越小越早行动，然后点 Commit 提交。轮到你时，用其中一张的上半和另一张的下半，先用哪张都行。普通用法会把牌放进弃牌堆（🗂️），以后可以通过休息拿回来。如果实际执行了标有 Lost（🔥）的半区，整张牌就会失去，休息也拿不回来。觉得牌面能力不合适时，可以改用 Basic 基础动作，这样只会弃牌。"],
    half:["上半 / 下半行动", "你提交了两张牌，但不能把两张的全部内容都用一遍。这个回合最多用一张牌的上半，再用另一张牌的下半，顺序由你决定。点 Use 会执行该半区写出的能力。点上半的 Basic ⚔️ 2 会改为一次攻击值为 2 的近战攻击，点下半的 Basic 👣 2 则改为获得 2 点移动力。需要移动或选择目标时，先点地图上的高亮位置或目标按钮，再确认操作。Finish Move 放弃剩余移动力，Skip 跳过当前这项效果。两张牌处理完后点 End Turn，结束自己的回合。提前结束也可以，没用的已提交牌会进入弃牌堆。"],
    map:["Hex map · 六角地图", "地图上每个六角形是一格。移动（👣 Move）通常每走一格花 1 点移动力，进入困难地形（≋）要花 2 点。你可以穿过队友，但不能停在任何角色已经占据的格子上，也不能直接穿过敌人或障碍（🪨）。带跳跃（🪽 Jump）的移动能越过角色、障碍和困难地形，不过落点仍必须能站人，落在陷阱（⚠️）上也仍会受伤。普通移动经过陷阱时就会触发，伤害是 2 加当前难度。走进关门（🚪 Door）所在格会开门，第二个房间的怪物会在本轮加入战斗，所以开门前最好先看队友是否跟得上。"],
    attack:["Attack（⚔️）· 攻击", "攻击值是计算伤害的起点，并不保证扣掉同样多的生命。每次攻击都会自动抽一张攻击修正牌，例如攻击 3 抽到 +1，就先算成 4。随后扣除目标的护盾（🛡️），最低为 0。穿刺（↗）表示这次能忽略多少护盾。目标已经中毒（☠️）时，先把攻击值加 1，再算修正。优势表示抽两张修正牌、采用结果较好的那张，劣势则采用较差的那张，两者同时存在时照常只抽一张。强化（✨）会给你优势，困惑（🌀）或用远程攻击打相邻敌人会给你劣势。攻击附带的状态即使在伤害为 0 时也会生效。"],
    damage:["Damage · 伤害与抵消", "佣兵将要受伤时，游戏会暂停，让你决定怎么处理。点 Take Damage 就扣除相应的生命（❤️）。如果不想承受这次伤害，可以选一张手牌，或者切到 2 discards 选两张弃牌，再点 Lose & Prevent。这些牌会进入失去区（🔥 Lost），换来整次伤害归零，以后休息也拿不回它们。已经提交但还没用的两张牌不在手牌或弃牌堆里，不能拿来抵伤。抵消伤害也不会取消攻击附带的状态。生命归零就会耗尽，也就是退出本关的战斗。"],
    rest:["Rest · 休息", "休息是把弃牌（🗂️，用过但还能回收的牌）拿回手里的办法，代价是失去其中一张。失去的牌进入 Lost（🔥），普通休息不能再拿回来。两种休息都要求至少有两张弃牌。短休是在轮末回顾时点 Short Rest，随机选出一张要失去的牌，点 Accept 后拿回其余弃牌，不占下一轮行动。若想保住抽中的牌，可以点 Redraw，付出 1 点伤害重抽一次。长休则是在轮初选牌时点 Long Rest，这轮不出两张牌，而是在先攻（⌛）99 时休息。轮到你后，自己挑一张弃牌点 Lose & Rest，失去它并拿回其余弃牌，同时治疗 2 点、恢复用过的疾行靴（🥾）。因此，短休适合急着继续行动，长休适合能空出一轮来恢复的时候。"],
    elements:["Elements · 元素", "火（🔥）、冰（❄️）、风（🌬️）、土（🌿）、光（☀️）和暗（🌑）是所有佣兵共用的资源。有些牌会生成元素，但要等使用者的回合结束才会出现，因此不能马上用掉自己刚生成的那份元素。元素刚出现时是 Strong（●，强），轮末变成 Waning（◐，弱），再过一个轮末就变成 Inert（○，消失）。强和弱都能用。执行写有“可消费”对应元素的攻击时，在第一次确认目标前点 Use 元素按钮，就能用掉这份元素，让该项攻击的攻击值加 1。"],
    conditions:["Conditions · 状态", "状态是角色身上持续生效的额外效果。中毒（☠️）会让敌人攻击你时的攻击值加 1，下一次治疗只解毒，不恢复生命。创伤（🩸）会让你在自己的回合开始时受 1 点伤害，治疗能清除它。缴械（⛔）让你不能攻击，定身（⛓️）让你不能移动，晕眩（💫）让你不能正常出牌行动或使用道具。困惑（🌀）让攻击修正抽两张取较差的结果，强化（✨）则取较好的结果，两者抵消。中毒和创伤会一直留到被治疗，其他五种通常在你接下来的回合结束时消失。如果是在你自己的回合中获得，则会留到你下一次回合结束。"],
    monster:["Monsters · 怪物行动", "怪物由系统控制，你可以根据公开的怪物能力牌判断它们本轮会做什么。强盗守卫（🪓）、强盗弓手（🏹）和活骸（💀）各自按种类共用一张牌，牌上的先攻（⌛）决定行动早晚，移动和攻击的加减数值则加到怪物自身数值上。同类中带星号的精英（★）先行动，然后才是普通怪物。怪物会优先追逐最省移动力就能攻击到的佣兵，并尽量绕开陷阱。远程怪物也会尽量拉开距离，因为贴身射击要抽两张攻击修正、采用较差的结果。牌上写“不移动”时，它就会留在原地。"],
    initiative:["Initiative（⌛）· 先攻", "先攻是本轮的行动顺序数字，越小就越早行动。你先点选的那张牌提供这个数字，但不要求你先使用那张牌。所有佣兵提交后，大家的先攻和怪物本轮的能力牌才会一起公开。如果佣兵和怪物的数字相同，佣兵先行动。两名佣兵相同就比较另一张牌上的数字，仍相同才按固定佣兵编号决定。同类怪物中，精英（★，较强的怪物）排在普通怪物前面，再各按编号行动。"],
    items:["Items · 道具", "每名佣兵都有治疗药水（🧪）和疾行靴（🥾）。在自己的正常行动回合里点 Heal 3，可以喝药水治疗 3 点，但每关只能喝一次，休息也不会补充药水。疾行靴要在正在执行移动能力时点 Move +2，给这次移动增加 2 点移动力。靴子用过后暂时不能再用，完成长休后才会恢复。长休就是用一轮出牌行动的机会换回弃牌并治疗自己，详细步骤见 Help。处于晕眩（💫，无法正常行动的状态）时不能使用道具。"],
    loot:["Loot（💰）· 拾取与成绩", "怪物被击败后会在所在格掉落一枚金币（💰）。走过金币不会自动捡走，但如果你的回合结束时站在金币上，就会自动拾取。卡牌上的 Loot 也就是拾取能力，数字表示范围，例如拾取 1 会收走自己脚下和相邻、没有被墙或关门挡住的金币。每枚金币计入成绩时价值为 2 加当前难度。执行带经验奖励的牌面能力和过关都能获得经验（⭐）。本版的金币、经验和击杀数用来记录成绩，没有商店或升级系统。"],
  };
  const GLOOMHAVEN_EXPLAIN = {
    scenario: { zh: explanations.scenario[1], en: "A tactical encounter version. You are a cooperative mercenary party and the goal of every scenario is to defeat every monster in two rooms. In solo play you control two mercenaries and in multiplayer each player controls one. This uses the first edition combat framework with six classes, trimmed ability cards and three original scenarios. The host picks the starting scenario and a difficulty from 0 to 2, which changes monster health, attacks, trap damage and rewards, and winning the third scenario completes the expedition." },
    ready: { zh: explanations.ready[1], en: "Pick a class for each mercenary you control, and no class may repeat in the party. In solo play choose for both mercenaries. The host may still change scenario and difficulty until everyone has pressed Ready. Press Ready once chosen, and when the whole party is ready you receive your ability cards and the first round of card selection begins." },
    round: { zh: explanations.round[1], en: "A round is one full pass in which everyone acts once, and the stretch where one mercenary or monster acts is its turn. Each round you first select two cards, and once everyone commits you act in ascending initiative (⌛), the number that decides who acts when. You may also choose a long rest, trading this round's action for your used cards back, which Help explains. After every action resolves the game pauses on the review screen, and once you have read the result and handled any rest you press Next Round, which needs everyone to confirm before the next round starts. You must confirm even if your mercenary has dropped out of the scenario." },
    cards: { zh: explanations.cards[1], en: "Ability cards decide what you can do. Each round you pick two from your hand, the one you click first sets your initiative (⌛) where a lower number acts earlier, and then you press Commit. On your turn you use the top half of one card and the bottom half of the other, in either order. Ordinary use sends the card to the discard pile (🗂️) where a rest can bring it back, while actually performing a half marked Lost (🔥) loses the whole card so no rest recovers it. When the printed abilities do not fit you may use a Basic action instead, which only discards." },
    half: { zh: explanations.half[1], en: "You committed two cards but cannot use both in full. This turn you use at most the top half of one card and the bottom half of the other, in the order you choose. Press Use to perform what that half says. The top Basic ⚔️ 2 becomes a melee attack with value 2 and the bottom Basic 👣 2 becomes 2 points of movement. When movement or a target is needed, click a highlighted hex on the map or a target button first and then confirm. Finish Move gives up remaining movement and Skip passes the current effect. Press End Turn once both cards are handled, and ending early is fine since unused committed cards go to the discard pile." },
    map: { zh: explanations.map[1], en: "Every hexagon on the map is one space. Movement (👣 Move) usually costs 1 point per space and entering difficult terrain (≋) costs 2. You may pass through teammates but cannot stop on a space any figure occupies, and you cannot move through enemies or obstacles (🪨) at all. Movement with Jump (🪽) passes over figures, obstacles and difficult terrain, though the destination must still be standable and landing on a trap (⚠️) still hurts. Ordinary movement triggers traps as you pass, dealing 2 plus the current difficulty. Stepping onto a door (🚪) opens it and the second room's monsters join the fight this round, so check that your team can keep up before opening." },
    attack: { zh: explanations.attack[1], en: "The attack value is the starting point for damage and does not guarantee the same amount of health lost. Every attack draws one attack modifier card, so an attack 3 drawing +1 becomes 4, and then the target's shield (🛡️) is subtracted with a floor of 0. Pierce (↗) is how much shield the attack ignores. If the target is already poisoned (☠️) add 1 to the attack value before modifiers. Advantage draws two modifiers and takes the better one while disadvantage takes the worse, and having both still draws one. Strengthen (✨) gives you advantage while muddle (🌀) or a ranged attack against an adjacent enemy gives disadvantage. Conditions attached to the attack apply even when the damage is 0." },
    damage: { zh: explanations.damage[1], en: "When a mercenary is about to take damage the game pauses so you can decide. Take Damage deducts the health (❤️). To avoid it, pick one hand card or switch to 2 discards and pick two, then press Lose & Prevent. Those cards go to the lost area (🔥 Lost) and the whole instance becomes zero damage, and no rest brings them back. The two cards you committed but have not used are neither in hand nor in the discard pile and cannot pay for damage. Preventing damage does not cancel the conditions attached to the attack, and reaching zero health exhausts you, meaning you drop out of this scenario's fight." },
    rest: { zh: explanations.rest[1], en: "Resting returns your discards (🗂️, used cards you can still recover) to your hand at the cost of losing one of them, which goes to Lost (🔥) where an ordinary rest cannot reach. Both rests need at least two discards. A short rest is pressed at the round review, randomly picks the card to lose, and Accept returns the rest without costing next round's action, while Redraw lets you pay 1 damage to draw again to protect a card you want to keep. A long rest is chosen during card selection, where you skip playing two cards and rest at initiative (⌛) 99 instead, then on your turn pick the discard to lose yourself and press Lose & Rest to recover the others, heal 2 and restore used Boots (🥾). So a short rest suits continuing to act quickly and a long rest suits having a round to spare." },
    elements: { zh: explanations.elements[1], en: "Fire (🔥), ice (❄️), air (🌬️), earth (🌿), light (☀️) and dark (🌑) are shared by every mercenary. Some cards create an element but it only appears at the end of the user's turn, so you cannot spend the element you just created. A new element is Strong (●), becomes Waning (◐) at the end of a round and turns Inert (○) at the end of the next, and both strong and waning can be used. When performing an attack that says it may consume a matching element, press the Use element button before confirming the target the first time to spend it and add 1 to that attack's value." },
    conditions: { zh: explanations.conditions[1], en: "Conditions are ongoing extra effects on a figure. Poison (☠️) adds 1 to the attack value when an enemy attacks you and the next heal only cures it without restoring health. Wound (🩸) deals 1 damage at the start of your own turn and healing clears it. Disarm (⛔) stops you attacking, immobilize (⛓️) stops you moving, and stun (💫) stops you playing cards or using items normally. Muddle (🌀) makes attack modifiers draw two and take the worse result while strengthen (✨) takes the better, and the two cancel. Poison and wound stay until healed while the other five usually vanish at the end of your next turn, and gaining one on your own turn keeps it until the end of your following turn." },
    monster: { zh: explanations.monster[1], en: "Monsters are run by the system and you can read the public monster ability cards to judge what they will do this round. Bandit Guard (🪓), Bandit Archer (🏹) and Living Bones (💀) each share one card per type, where the initiative (⌛) on the card decides when they act and the movement and attack modifiers add to the monster's own values. Elites (★) of a type act before the normal ones. Monsters chase the mercenary they can attack with the least movement and avoid traps where they can. Ranged monsters also try to keep their distance because shooting while adjacent draws two attack modifiers and takes the worse one, and a card that says no movement keeps them in place." },
    initiative: { zh: explanations.initiative[1], en: "Initiative is this round's acting order where a lower number acts earlier. The card you click first provides the number but you do not have to use that card first. Once every mercenary commits, all initiatives and the monsters' ability cards for the round are revealed together. Mercenaries act before monsters on the same number, two mercenaries tie-break on the number of their other card and then on a fixed mercenary order, and among monsters of a type the elite (★) goes before the normal ones and then each acts by number." },
    items: { zh: explanations.items[1], en: "Every mercenary has a Healing Potion (🧪) and Boots (🥾). On your own normal turn press Heal 3 to drink the potion for 3 health, though only once per scenario and no rest refills it. Press Move +2 while performing a movement ability to add 2 movement to it. Used boots stay unavailable until a long rest restores them, and a long rest trades a round of card play to recover discards and heal, with the steps in Help. You cannot use items while stunned (💫, unable to act normally)." },
    loot: { zh: explanations.loot[1], en: "A defeated monster drops one coin (💰) on its space. Walking over a coin does not pick it up, but standing on one at the end of your turn collects it automatically. Loot on a card is the pickup ability and the number is its range, so Loot 1 collects coins under you and adjacent to you that no wall or closed door blocks. Each coin is worth 2 plus the current difficulty for your record. Performing card abilities with an experience reward and finishing a scenario both grant experience (⭐). Coins, experience and kills only track your record in this build, which has no shop or levelling." },
    card: { zh: "能力牌：每张牌分为上半和下半，分别写着可用的能力。每轮选两张，轮到你时用一张的上半和另一张的下半。牌上的先攻(⌛)数字越小越早行动。", en: "Ability card: each card has a top half and a bottom half describing what it can do. Each round you pick two and on your turn use the top of one and the bottom of the other. The initiative (⌛) printed on a card is lower when you act earlier." },
    dialog_close: { zh: "关闭当前对话框并回到地图。", en: "Close the current dialog and return to the map." },
    mode: { zh: "房间模式。经典模式是原本的战术遭遇。城主模式（Agent）在规则完全相同的基础上，由你的 Agent 担任城主，在开场、开门、轮末、佣兵倒下和遭遇结束时写旁白。两种模式都提供 💡 Hint，提示当前这一步该做什么。模式在房间设置里选择，开局后不能更改。", en: "Room mode. Classic is the original tactical encounter. Agent mode keeps exactly the same rules and adds a city lord played by your Agent, who narrates the opening, the door reveal, round ends, a fallen mercenary and the end of an encounter. Both modes offer 💡 Hint for what to do in the current step. The mode is chosen in the room settings and cannot change once the game starts." },
    narration: { zh: "城主旁白：Agent 用两三句话描述刚刚发生的事。它只使用公开信息，不会改变规则，也不会替你做决定。Agent 不可用时，这一段由内置文本代替。", en: "City lord narration: the Agent describes what just happened in two or three sentences. It only uses public information, never changes the rules and never decides for you. Built-in text stands in when the Agent is unavailable." },
    guide: { zh: "城主建议：城主 Agent 针对你当前这一步给出建议和理由时显示在这里，并提供一个『照做』按钮直接执行建议的动作。建议只基于你自己座位能看到的信息，你可以随时改用自己的判断。", en: "City lord advice: shown here when the city lord Agent suggests what to do in the step in front of you and explains why, with a Do it button that performs the suggested move. The advice only uses what your own seat can see, and you are free to decide differently." },
    info: { zh: "情报区：Order 是本轮先攻顺序，Enemies 是怪物本轮的能力牌和最近一次攻击，Log 是最近发生的行动记录。三者都是公开信息。", en: "Intel: Order is this round's initiative order, Enemies shows the monsters' ability cards for this round and the latest attack, and Log lists recent actions. All three are public information." },
    review: { zh: "回顾区：展示这一轮的结果。Pending 是还在等待确认的佣兵，每名佣兵都要按 Next Round 确认后才会进入下一轮。遭遇结束时这里会列出每一关的结果和每名佣兵的经验、金币与击杀，全部佣兵按 Confirm results 确认后，本局才正式结束。", en: "Review: shows how the round went. Pending lists the mercenaries still waiting, and every mercenary must confirm with Next Round before the next round begins. When the encounter ends this panel lists the result of each scenario and every mercenary's experience, gold and kills, and the game only finishes once every mercenary has pressed Confirm results." }
  };
  const help = `
    <h3>你们要一起完成什么？</h3>
    <p>你们控制一支佣兵队伍，在地图上移动、开门并击败怪物。佣兵就是你操控的角色。<strong>每关要清掉两个房间里的全部怪物，大家一起赢。</strong>单人玩时，你负责两名佣兵，多人玩时每人负责一名。本版有三个关卡，打赢第三关就完成远征。</p>

    <h3>先弄懂卡牌为什么会越打越少</h3>
    <p>佣兵靠<strong>能力牌</strong>行动。每张牌分为上半和下半，分别写着可用的能力。平常每轮选两张牌，轮到你时，用一张的上半和另一张的下半。例如，你可以用一张牌移动，再用另一张牌攻击。这里说的<strong>一轮（Round）</strong>，是全体佣兵和怪物各行动一次的完整过程。轮到某个角色行动的那一段，才叫它的<strong>回合（Turn）</strong>。</p>
    <p>牌有三个去处。<strong>手牌（🂠 Hand）</strong>是还拿在手里、可以选来出牌的牌。普通用过的牌会放进<strong>弃牌堆（🗂️ Discard）</strong>，暂时不能选，但休息后能拿回来。还有一些能力标着<strong>失去（🔥 Lost）</strong>，实际执行这种能力后，整张牌会进入失去区，普通休息也拿不回来。玩家有时把失去卡牌叫作“烧牌”，它和普通弃牌不是一回事。</p>
    <p>你不会在每轮开始时自动补满手牌，所以打几轮就得休息。每次休息又会失去一张牌，可反复使用的牌因此越来越少。生命（❤️）降到 0，或者轮初既凑不出两张手牌、又没有足够弃牌可以休息时，佣兵就会<strong>耗尽（Exhausted）</strong>，意思是退出本关战斗。因此，你既要保护生命，也要留意还能用多少张牌。</p>

    <h3>短休和长休到底是什么？</h3>
    <p><strong>休息就是付出一张弃牌，把其余弃牌拿回手里。</strong>短休和长休都要求弃牌堆里至少有两张牌，都不能拿回失去区里的牌，也都不需要先把手牌用光。同一名佣兵每轮只能完成一次休息。</p>
    <p><strong>短休（Short Rest）</strong>发生在一轮结束后的回顾界面。点 Short Rest，系统会随机挑一张弃牌让你失去。点 Accept 接受后，其余弃牌就回到手里，下一轮仍能正常出牌。如果特别想保住抽中的那张，可以点 Redraw，付出 1 点伤害重抽一次，第二次不会再抽中原来那张。短休不治疗，也不恢复道具。</p>
    <p><strong>长休（Long Rest）</strong>要在轮初选牌时决定。你这轮不提交两张能力牌，而是把自己的行动机会用来休息，本轮的行动顺序数字固定为 99。这个决定谁先谁后的数字叫<strong>先攻（⌛ Initiative）</strong>，越小越早，所以长休通常很晚才轮到。到你时，从弃牌中自己挑一张，点 Lose & Rest 将它失去，再拿回其余弃牌。作为花掉这轮出牌机会的补偿，你还会接受 2 点治疗，并恢复用过的疾行靴（🥾，能给移动额外加 2 点的道具）。治疗通常恢复生命，但如果你中了毒（☠️，会让你被攻击时更容易受伤的状态），这次治疗只解毒而不回血。</p>
    <p>比如你有四张弃牌，休息后会拿回其中三张、失去一张。短休让你接着战斗，但哪张牌失去由随机决定。长休让你自己挑，还能治疗，不过休息前怪物仍可能攻击你。急着支援队友时往往适合短休，有喘息空间时再考虑长休。</p>

    <h3>准备好角色，然后选本轮的两张牌</h3>
    <p>开局先给佣兵选职业，队伍里不能选重复职业。单人玩时要分别为两名佣兵选择，也要分别操作他们。房主可以在还没有人点 Ready 时调整关卡和难度。第一次玩可以从第 1 关、难度 0 开始。所有人点 Ready 后，就进入第一轮选牌。</p>
    <p>先看看怪物离你多远，再决定本轮想做什么，例如走近后攻击，或者留在原地治疗。依次点两张手牌，再点 <strong>Commit</strong> 提交。你<strong>先点的那张牌</strong>决定本轮先攻，但不要求你行动时先用它，也不要求用它的上半。只要大家还没全部提交，你就可以点 Undo Plan 撤回重选。需要长休时，直接点 Long Rest 即可。</p>
    <p>等所有还在场的佣兵提交后，大家的选牌和怪物本轮的能力牌才会一起公开。系统按先攻从小到大安排顺序。如果佣兵和怪物同数，佣兵先行动。两名佣兵同数时，先比较各自另一张牌的数字，仍相同才按固定佣兵编号决定。轮到别人时，你可以看行动队列和 Recent actions 里的记录，了解发生了什么。</p>

    <h3>轮到你时，怎样把两张牌用出来？</h3>
    <p><strong>一个回合最多用一张牌的上半和另一张牌的下半，顺序自己选。</strong>不能用两次上半，也不能把同一张牌的上下半都用掉。点某个半区的 Use，就开始执行上面写的能力。如果有多项效果，会按牌面顺序处理，处理完这一半才能用另一张。</p>
    <p>举个实际例子：蛮族选了“盾锋”（先攻 15，上半攻击 3）和“长矛突刺”（先攻 27，下半移动 3）。选牌时先点盾锋，所以提交后本轮先攻是 15。轮到蛮族后，可以先点长矛突刺<strong>下半的 Use</strong>，选地图上的高亮落点，再点 Move，花移动力走到怪物旁边。如果还有移动力但不想再走，点 Finish Move。然后点盾锋<strong>上半的 Use</strong>，选相邻怪物并点 Attack，发起一次攻击值为 3 的攻击。攻击值是计算伤害的起点，实际扣多少生命还要看后面介绍的攻击修正和护盾。这两张牌都普通弃置，之后休息还能拿回来。</p>
    <p>如果原来的计划做不成，任何一张牌的上半都可以改用 <strong>Basic ⚔️ 2</strong>，对相邻敌人进行一次攻击值为 2 的攻击。下半则可以改用 <strong>Basic 👣 2</strong>，获得 2 点移动力。基础动作仍然占用对应的上半或下半，但不会触发牌面上的失去、经验或其他效果，所以即使这个半区标有 Lost，也只会普通弃牌。</p>
    <p>不想执行当前效果时可以点 Skip，移动时则用 Finish Move 放弃剩余移动力。如果一项能力能攻击多个目标，就逐个选择并确认，每个目标只选一次，也可以跳过剩余目标。处理完后点 <strong>End Turn</strong> 结束自己的回合。你也可以提前结束，已经提交但没用掉的牌仍会进入弃牌堆。如果一个标有 Lost 的半区完全没有实际执行效果，也只会弃置。</p>

    <h3>地图上怎么走，什么时候开门？</h3>
    <p>地图上的六角形每个是一格。<strong>移动（👣 Move）</strong>的数字是这次有多少移动力，普通地面每走一格花 1 点，进入<strong>困难地形（≋）</strong>花 2 点。可以少走，也可以分几次选择落点，直到移动力用完或点 Finish Move。你能穿过队友，但不能停在任何角色占据的格子里，也不能直接穿过敌人或<strong>障碍（🪨）</strong>。</p>
    <p>带<strong>跳跃（🪽 Jump）</strong>的移动可以越过角色和障碍，经过困难地形也只花 1 点，但最后必须落在没有角色、没有障碍的格子上。普通移动经过<strong>陷阱（⚠️ Trap）</strong>就会触发，造成“2 加当前难度”的伤害，之后陷阱消失。跳跃可以跨过中途的陷阱，不过选择陷阱格作为落点仍会触发。</p>
    <p>走进<strong>门（🚪 Door）</strong>所在的格子，就会打开第二个房间。新出现的怪物本轮就会行动，如果它们的先攻已经过了，会在开门者结束回合后尽快行动。开门后你仍可花剩余移动力继续走，但最好先确认队友能否跟上，不要独自冲进新一群怪物中间。</p>

    <h3>攻击为什么不一定打出牌上写的伤害？</h3>
    <p><strong>攻击（⚔️ Attack）</strong>后的数字是攻击值。没有额外射程的攻击只能打相邻怪物。<strong>射程（🎯 Range）</strong>表示最远隔多少格，例如射程 3 可以打三格以内的敌人。目标还必须在<strong>视线</strong>内，也就是你和它之间没有墙或关闭的门挡住。本版的角色和障碍不挡视线，系统会高亮当前能选的目标。</p>
    <p>确认攻击后，系统会自动抽一张<strong>攻击修正牌</strong>，用来调整这次攻击值。它是另一副牌，不是你手里的能力牌。抽到 +1 就加 1，抽到 −1 就减 1，×0 表示这次伤害为 0，×2 表示攻击值翻倍。然后再扣掉目标的<strong>护盾（🛡️ Shield）</strong>。例如攻击 3 抽到 +1，对方有护盾 1，最终受到的伤害就是 3。伤害最低为 0。</p>
    <p><strong>穿刺（↗ Pierce）</strong>表示这次能忽略多少点护盾，例如穿刺 2 可以忽略护盾 2，但不会在对方没有护盾时额外加伤害。通过能力获得的临时护盾会持续到本轮结束，可以抵挡这期间的多次攻击，但挡不住陷阱或其他直接伤害。如果目标早已<strong>中毒（☠️）</strong>，则先把攻击值加 1，再抽修正和扣护盾。攻击新附加的中毒只影响之后的攻击。</p>
    <p>有时攻击会获得<strong>优势</strong>或<strong>劣势</strong>。优势会抽两张修正牌，采用结果较好的那张，劣势则取较差的那张。<strong>强化（✨）</strong>是一种让攻击有优势的状态，<strong>困惑（🌀）</strong>会让攻击有劣势。用远程攻击打紧挨着自己的怪物也有劣势，因此弓箭或法术通常适合拉开距离再用。优势和劣势同时存在时相互抵消，照常抽一张，多个相同来源也不会继续叠加抽牌。</p>
    <p>每名佣兵都有独立的 20 张修正牌，怪物则共用一副。每副有六张 0、五张 +1、五张 −1，以及 +2、−2、×0、×2 各一张。抽到 ×0 或 ×2 后，会在轮末把抽牌堆和弃掉的修正牌合在一起洗匀。抽牌堆提前用完时也会自动洗牌，这些都由系统处理。</p>

    <h3>受伤时，要扣生命还是用牌保命？</h3>
    <p>每次佣兵将受到伤害时，游戏会停下来让你选择。点 <strong>Take Damage</strong> 就扣除显示的生命值。如果这一击太危险，你可以选<strong>一张手牌</strong>，或者切到 <strong>2 discards</strong> 选<strong>两张弃牌</strong>，再点 <strong>Lose & Prevent</strong>。所选的牌会失去，换来<strong>整次伤害归零</strong>。例如要受 5 点伤害，失去一张手牌就能把这 5 点全挡掉。</p>
    <p>已经提交、还没执行的本轮牌暂时放在一旁，既不算手牌也不算弃牌，不能用来抵伤。已经执行完、进入弃牌堆的牌则可以。陷阱、短休重抽等其他来源的伤害也能这样抵消，但抵消伤害不能取消攻击附带的状态。即使攻击最终造成 0 点伤害，附加状态仍会生效。用牌保命能救急，不过会减少以后能行动的轮数。</p>

    <h3>治疗和身上的状态怎么处理？</h3>
    <p><strong>治疗（❤️ Heal）</strong>通常恢复指定数值的生命，但不会超过最大生命。写“自己”的能力只能治疗自己，带射程（🎯）的治疗可以选择范围和视线内的自己或队友。操作和攻击类似，选目标后点 Heal 确认。身上的<strong>状态</strong>是会持续一段时间的效果，治疗遇到其中的中毒和创伤时有特别规则。</p>
    <p><strong>中毒（☠️ Poison）</strong>会让攻击你的攻击值加 1，直到接受治疗。中毒时，下一次治疗只负责解毒，不恢复生命。比如你剩 3 点生命又中毒，喝治疗 3 的药水后仍是 3 点，但毒解了。</p>
    <p><strong>创伤（🩸 Wound）</strong>会在你每次回合开始时造成 1 点伤害，治疗能清除创伤并正常回血。如果中毒和创伤同时存在，一次治疗会把两者一起清除，但因为中毒，这次仍不回血。长休的治疗也遵守这些规则。</p>
    <p><strong>缴械（⛔ Disarm）</strong>让角色不能攻击，但还能移动或治疗。<strong>定身（⛓️ Immobilize）</strong>让角色不能移动，但还能攻击。<strong>晕眩（💫 Stun）</strong>让角色无法进行正常的出牌行动，也不能用道具，此时点 End Turn 结束回合即可。如果这一轮选的是长休，仍可完成长休。</p>
    <p><strong>困惑（🌀 Muddle）</strong>和<strong>强化（✨ Strengthen）</strong>分别让攻击获得前面说的劣势和优势。除了中毒、创伤要靠治疗解除，其他五种状态都会在角色接下来的回合结束时消失。如果状态是在角色自己的回合中获得，则会多留到它下一次回合结束。例如你本回合给自己强化，就能用于本回合剩下的攻击，以及下一次回合的攻击。</p>

    <h3>牌上写的“生成元素”和“消费元素”是什么？</h3>
    <p><strong>元素</strong>是场上所有佣兵共用的资源，包括火（🔥）、冰（❄️）、风（🌬️）、土（🌿）、光（☀️）和暗（🌑）。实际执行带“生成”字样的能力后，对应元素会在<strong>这名佣兵的回合结束时</strong>出现。因此，你不能用掉自己本回合刚生成、还没出现的那份元素，但后行动的队友可以接着用。</p>
    <p>元素刚生成时显示 <strong>Strong（●，强）</strong>，本轮结束后变成 <strong>Waning（◐，弱）</strong>，再过一个轮末就变成 <strong>Inert（○，消失）</strong>。强和弱都可以消费，也就是用掉这份元素。执行写着“可消费”对应元素的攻击时，在第一次确认目标前点 <strong>Use 元素</strong>按钮，就会让这一项攻击的攻击值加 1，并把元素变为消失。如果这一项攻击有多个目标，加成会用于它的每个目标。</p>
    <p>例如织法者先用能力生成火，自己的回合结束后，火才可用。后行动的佣兵如果有写着“可消费火”的攻击，就可以把它用掉。也可以把火留到下一轮，但它可能被队友先用掉，所以选牌时最好商量一下。</p>

    <h3>怪物会怎么行动？</h3>
    <p>怪物由系统控制。强盗守卫（🪓）、强盗弓手（🏹）和活骸（💀）会按种类各抽一张能力牌，同类怪物共用这张牌。牌上的先攻决定本轮什么时候行动，移动和攻击旁的加减数字则加在怪物本身的数值上。如果牌写着“不移动”，它就算离你很远也不会走近。同类中带星号的<strong>精英（★）</strong>是更强的怪物，它们先行动，再轮到普通怪物，各自按编号排序。</p>
    <p>怪物选定要追打的佣兵叫作<strong>聚焦</strong>。它先比较走到能攻击位置需要花多少移动力，优先选择花费最少的目标。如果相同，再比较当前距离和佣兵先攻。它会优先找不踩陷阱的路线，远程怪物也会尽量避开贴身射击的劣势。因此，离怪物最近的人不一定是它最后攻击的人，地形和是否已经进入射程都会影响选择。</p>

    <h3>一轮打完后怎么补牌，什么时候能继续？</h3>
    <p>所有角色行动结束后，游戏会停在回顾界面，保留地图和本轮记录。<strong>先看自己的剩余手牌，再决定是否短休。</strong>想继续正常出牌，就要保证下一轮至少有两张手牌。也可以留着至少两张弃牌，准备下一轮长休。决定好后点 Next Round，等所有玩家都确认才会继续。还在处理短休时不能确认，已经耗尽的佣兵所属玩家也要确认。</p>
    <p>有两个涉及抵伤的特殊情况：如果你选了长休，却在轮到自己前用弃牌抵伤，导致弃牌不足两张，这次长休就无法完成，只能结束回合。短休重抽的 1 点伤害也能用牌抵消，但若因此失去了系统刚选中的候选弃牌，系统会从剩余弃牌里重新选一张。如果没有弃牌剩下，休息就直接结束。</p>

    <h3>道具、金币和经验有什么用？</h3>
    <p>每名佣兵都有<strong>治疗药水（🧪）</strong>和<strong>疾行靴（🥾）</strong>。在自己的正常行动回合里点 Heal 3 可以喝药水治疗 3 点，每关只能用一次，长休也不会补充药水。疾行靴要在执行移动能力期间点 Move +2，让当前这次移动多出 2 点移动力。用过的靴子会暂时停用，完成长休才能再次使用。</p>
    <p>每只怪物被击败后会在原地掉一枚<strong>金币（💰 Gold）</strong>。路过不会捡走，但回合结束时会自动拾取自己脚下的金币。<strong>拾取（💰 Loot）</strong>能力能捡起范围内、有视线的金币，例如拾取 1 包括自己脚下和相邻格。每枚金币计入成绩时价值为 2 加当前难度。</p>
    <p><strong>经验（⭐ XP）</strong>来自实际执行标有经验奖励的牌面能力，以及过关奖励。使用 Basic 不会获得牌面的经验。本版把经验、金币和击杀数作为累计成绩，没有用金币买东西或用经验升级的环节。另外，织法者的<strong>回收（♻️）</strong>能力可以把此前失去的牌拿回手里，这是休息之外的特殊能力。执行它的那张牌随后才会失去，所以不能把自己一并拿回来。</p>

    <h3>怎样过关，又会在什么时候失败？</h3>
    <p>如果一轮结束时，两个房间的怪物都已经被击败，你们就赢下本关。只清掉第一间还不算赢，要开门清掉第二间。如果全部佣兵都耗尽，则本关失败。某一名佣兵先耗尽并不意味着全队输了，其余人仍可继续完成目标。</p>
    <p>过关后全员点 Continue 进入下一关，失败后全员点 Retry 重试当前关。进入新关或重试时，生命、能力牌和道具都会恢复，经验、金币与击杀数继续累计。第三关获胜后，整场远征结束。</p>
    <p>远征结束后会停在最终成绩面板，列出每一关的结果和每名佣兵的经验、金币与击杀。所有玩家都点 <strong>Confirm results</strong> 确认之后，才能在房间里开始新的一局。</p>

    <h3>界面操作和本版范围</h3>
    <p>单人控制两名佣兵时，用佣兵名字旁的页签切换。每名佣兵都显示职业图标、职业名和操控者的名字。手机上可以用 Room 1、Room 2 看各房间，All 显示全部已探索区域。情报区用 Order、Enemies、Log 三个页签收起次要信息。点 💡 Hint 可以看到当前该做什么、为什么，以及一个可以直接执行建议的按钮。点已选的牌、周围空白或按 Esc 可以取消尚未提交的选牌，弹窗中按 Esc 可以关闭说明。想查某个对象时，先点 Explain，再点带虚线的对象，查看后会自动退出解释模式。静态图标在电脑上可悬停查看提示，手机上点一下会显示 3 秒。</p>
    <p>这是采用《幽港迷城》初版战斗框架的战术遭遇版，使用六种初始职业、精简重写的能力牌和三个原创双房间关卡，不含完整剧情战役、召唤物、升级、退休、事件、商店或遗产解锁。具体数值以本版卡面为准。难度 0–2 会改变怪物数值、陷阱伤害和奖励，单人不会额外叠加原版的难度修正。本版视线按两个格子的中心连线计算，恰好贴边时，有一侧能通过就算看得见。机器人只使用自己可见的信息，可以作为练习队友。</p>
    <p><a href="https://online.flippingbook.com/view/642368833/" target="_blank" rel="noopener noreferrer">想进一步了解原版，可以阅读初版规则书</a></p>`;
  const ghHelpParts = help.split("<h3>").slice(1).map(chunk => {
    const cut = chunk.indexOf("</h3>");
    return { title: chunk.slice(0, cut).trim(), html: chunk.slice(cut + 5).trim() };
  });
  const ghHtml = index => (ghHelpParts[index] ? ghHelpParts[index].html : "");
  const GLOOMHAVEN_HELP_CONFIG = {
    gameId: "gloomhaven",
    title: { zh: "幽港迷城 · Gloomhaven", en: "Gloomhaven" },
    basic: {
      win: {
        zh: "你们控制一支佣兵队伍，在地图上移动、开门并击败怪物。每关要清掉两个房间里的全部怪物，大家一起赢，打赢第三关就完成远征。",
        en: "You control a mercenary party that moves across the map, opens doors and defeats monsters. Every scenario is won together by clearing all monsters from both rooms, and winning the third scenario completes the expedition."
      },
      turn: {
        zh: "每轮先选两张能力牌，轮到你时用一张的上半和另一张的下半，行动结束后点 End Turn。全部人行动完进入回顾，确认后下一轮才开始。",
        en: "Each round you select two ability cards, and on your turn you use the top half of one and the bottom half of the other before pressing End Turn. Once everyone has acted the game moves to review, and the next round starts only after confirmation."
      },
      key: {
        zh: "能力牌用一张少一张，休息又要再失去一张，所以真正的资源是牌而不是生命：什么时候休息、失去哪张牌，比这一回合多打几点伤害重要得多。",
        en: "Every ability card you spend is one fewer you hold and resting costs you another, so cards rather than health are the real resource: when to rest and which card to lose matters far more than a few extra damage this turn."
      }
    },
    sections: [
      { id: "goal", label: { zh: "你们要一起完成什么", en: "What you do together" }, html: { zh: ghHtml(0), en: "<p>You control a mercenary party that moves across the map, opens doors and defeats monsters. A mercenary is the character you play. <strong>Every scenario asks you to clear all monsters from both rooms, and the party wins together.</strong> In solo play you handle two mercenaries and in multiplayer each player handles one. This build has three scenarios and winning the third completes the expedition.</p>" } },
      { id: "cards", label: { zh: "卡牌为什么会越打越少", en: "Why your cards run out" }, html: { zh: ghHtml(1), en: "<p>Mercenaries act through <strong>ability cards</strong>. Each card has a top half and a bottom half describing what it can do, and normally each round you pick two and then use the top of one and the bottom of the other. A <strong>round</strong> is one full pass in which all mercenaries and monsters act once, while the stretch where a single figure acts is its <strong>turn</strong>.</p><p>Cards end up in three places. Your <strong>hand (🂠)</strong> holds cards you can still pick, ordinary used cards go to the <strong>discard pile (🗂️)</strong> where they cannot be picked but a rest recovers them, and abilities marked <strong>Lost (🔥)</strong> send the whole card to the lost area once actually performed, where an ordinary rest can never reach it. Players sometimes call losing a card burning it, which is not the same as an ordinary discard.</p><p>You never refill your hand automatically at the start of a round, so after a few rounds you must rest, and every rest costs you another card, which is why reusable cards keep shrinking. A mercenary becomes <strong>exhausted</strong> and drops out of the scenario when health (❤️) reaches 0, or when a round begins with neither two hand cards nor enough discards to rest. So protect both your health and your remaining cards.</p>" } },
      { id: "rest", label: { zh: "短休和长休", en: "Short and long rest" }, html: { zh: ghHtml(2), en: "<p><strong>Resting means paying one discard to get the rest of your discards back.</strong> Both rests need at least two cards in the discard pile, neither recovers cards from the lost area, and neither requires an empty hand. Each mercenary may complete only one rest per round.</p><p>A <strong>short rest</strong> happens at the review screen after a round. Press Short Rest and the system randomly picks one discard for you to lose, then Accept returns the others and you still act normally next round. To protect the card it picked you may press Redraw and pay 1 damage to draw again, and the second draw never repeats the first card. A short rest neither heals nor restores items.</p><p>A <strong>long rest</strong> is decided during card selection. Instead of committing two ability cards you spend your action for the round resting, and your initiative is fixed at 99. That ordering number is called <strong>initiative (⌛)</strong> and lower acts earlier, so a long rest usually comes very late. On your turn pick a discard yourself, press Lose & Rest to lose it and recover the others, and as compensation for giving up the round you also heal 2 and restore used Boots (🥾, the item that adds 2 movement). Healing normally restores health, but if you are poisoned (☠️) this heal only cures the poison.</p><p>With four discards you get three back and lose one. A short rest keeps you fighting but the lost card is random, while a long rest lets you choose and heals, though monsters may still attack you before you rest. A short rest usually fits when you must support the team quickly and a long rest fits when you have room to breathe.</p>" } },
      { id: "setup", label: { zh: "准备角色与选牌", en: "Set up and pick cards" }, html: { zh: ghHtml(3), en: "<p>Pick a class for each mercenary you control, with no duplicates in the party, then press Ready. Once everyone is ready you receive your ability cards and the first round of selection begins. Each round choose two cards from your hand where the one you click first sets your initiative, then press Commit.</p>" } },
      { id: "halves", label: { zh: "把两张牌用出来", en: "Using your two cards" }, html: { zh: ghHtml(4), en: "<p>You committed two cards but cannot use both in full. This turn you use at most the top half of one and the bottom half of the other, in the order you choose. Press Use to perform what that half says, or fall back to a Basic action when the printed abilities do not fit, which only discards. Press End Turn once both cards are handled, and ending early sends unused committed cards to the discard pile.</p>" } },
      { id: "map", label: { zh: "移动与开门", en: "Moving and opening doors" }, html: { zh: ghHtml(5), en: "<p>Each hexagon is one space and movement usually costs 1 point per space, with difficult terrain costing 2. You may pass through teammates but cannot stop on an occupied space or move through enemies and obstacles. Jump passes over all of those, though the destination must still be standable and traps still hurt. Ordinary movement triggers traps as you pass for 2 damage plus the current difficulty. Stepping onto a door opens it and the second room's monsters join this round, so make sure the team can keep up.</p>" } },
      { id: "attack", label: { zh: "攻击与伤害计算", en: "How attacks resolve" }, html: { zh: ghHtml(6), en: "<p>The attack value is only the starting point. Every attack draws an attack modifier card, then the target's shield is subtracted with a floor of 0, and pierce ignores part of that shield. Poison on the target adds 1 before modifiers. Advantage draws two modifiers and keeps the better one, disadvantage keeps the worse, and having both still draws one. Conditions attached to the attack apply even at 0 damage.</p>" } },
      { id: "damage", label: { zh: "受伤与抵消", en: "Taking or preventing damage" }, html: { zh: ghHtml(7), en: "<p>When a mercenary is about to take damage the game pauses. Take Damage deducts the health, or you may give up one hand card, or two discards, with Lose & Prevent to reduce the whole instance to zero. Those cards go to the lost area and no rest recovers them. Cards you committed but have not used cannot pay for damage, and preventing damage does not cancel the attack's conditions.</p>" } },
      { id: "healing", label: { zh: "治疗与状态", en: "Healing and conditions" }, html: { zh: ghHtml(8), en: "<p>Healing restores health and clears wound, while a heal on a poisoned mercenary only removes the poison. Conditions are ongoing effects: poison makes attacks against you stronger, wound damages you at the start of your turn, disarm stops attacks, immobilize stops movement, stun stops normal card play and items, muddle worsens your attack modifiers and strengthen improves them. Poison and wound stay until healed while the others usually end with your next turn.</p>" } },
      { id: "elements", label: { zh: "生成与消费元素", en: "Creating and consuming elements" }, html: { zh: ghHtml(9), en: "<p>Fire, ice, air, earth, light and dark are shared by the whole party. Some cards create an element but it only appears at the end of the user's turn, so you cannot spend what you just created. A new element is Strong, becomes Waning at the end of a round and Inert at the end of the next, and both strong and waning can be used. When an attack says it may consume a matching element, press the Use element button before confirming the target to spend it and add 1 to that attack.</p>" } },
      { id: "monsters", label: { zh: "怪物怎么行动", en: "How monsters act" }, html: { zh: ghHtml(10), en: "<p>Monsters are run by the system and the public monster ability cards tell you what they intend this round. Each monster type shares one card whose initiative decides when it acts and whose modifiers add to the monster's own values, with elites acting before normal monsters. Monsters chase the mercenary they can attack with the least movement and avoid traps, ranged monsters keep their distance because shooting while adjacent draws two modifiers and takes the worse, and a card that says no movement keeps them in place.</p>" } },
      { id: "roundend", label: { zh: "轮末补牌", en: "Refilling between rounds" }, html: { zh: ghHtml(11), en: "<p>You never refill your hand automatically, so a round ends with fewer cards than it started. Use the review screen to rest if you need cards back, then press Next Round. Every player must confirm before the next round begins, including mercenaries who have dropped out of the scenario.</p>" } },
      { id: "items", label: { zh: "道具、金币与经验", en: "Items, coins and experience" }, html: { zh: ghHtml(12), en: "<p>Each mercenary has a Healing Potion that heals 3 once per scenario and Boots that add 2 movement while performing a movement ability, restored by a long rest. Defeated monsters drop a coin and standing on one at the end of your turn picks it up, while the Loot ability collects coins in a range. Coins, experience and kills only record your results here, since this build has no shop or levelling.</p>" } },
      { id: "winlose", label: { zh: "过关与失败", en: "Winning and losing" }, html: { zh: ghHtml(13), en: "<p>A scenario is won by clearing every monster from both rooms, and winning the third scenario completes the expedition. You lose when every mercenary is exhausted, which happens at 0 health or when a round starts with too few cards to act or rest. The result stays on screen so everyone can review it.</p><p>When the expedition ends the final panel lists every scenario result and each mercenary's experience, coins and kills, and every player must press <strong>Confirm results</strong> before a new game can start.</p>" } },
      { id: "ui", label: { zh: "界面操作与本版范围", en: "Interface and scope" }, html: { zh: ghHtml(14), en: "<p>Mercenaries are labelled by class icon, class name and the name of the player who controls them, and the tabs next to that name switch between your own mercenaries. Room 1, Room 2 and All filter the map, and the intel tabs Order, Enemies and Log keep secondary information out of the way. Press 💡 Hint to see what to do next, why, and a button that performs the suggested move. Click blank space or press Esc to cancel a selection, and Esc also closes a dialog. Explain lets you inspect any highlighted item, including disabled ones, without acting. Static symbols can be hovered or tapped for a tip that disappears after three seconds on touch. This build is a tactical encounter adaptation with three original scenarios rather than the full campaign.</p>" } },
      { id: "agent", label: { zh: "城主模式（Agent）", en: "Agent mode" }, html: { zh: "<p>城主模式（Agent）和经典模式并行，规则完全一样，区别只在于谁来讲述。</p><p>房间设置里选择 Agent 模式并保存好 Agent 设置后，Agent 会担任『城主』。它在遭遇开场、推开门、每轮结束、佣兵倒下和遭遇结束时写两三句旁白，出现在地图上方的卷轴里，点 History 可以回看之前的旁白。</p><p>两种模式的上手方式相同。轮到你操作时，点 💡 Hint 会看到当前这一步该做什么、为什么，以及一个可以直接执行建议动作的按钮。你也可以完全按自己的想法操作。</p><p>Agent 只使用公开信息，不会替你决定，也不会改变任何规则。调用失败时游戏会暂停并提示重试。读过存档的房间如果缺少 Agent 设置，可以选择移除 Agent，此时旁白改由内置文本生成。</p>", en: "<p>Agent mode runs alongside classic mode with exactly the same rules. The only difference is who narrates.</p><p>Pick Agent mode in the room settings after saving your Agent settings and the Agent becomes the city lord. It writes two or three sentences when an encounter opens, when a door is revealed, at the end of each round, when a mercenary falls and when an encounter ends. The narration appears in the scroll above the map, and History shows earlier entries.</p><p>Both modes get you started the same way. When it is your move, press 💡 Hint to see what to do in the current step, why, and a button that performs the suggested move. You are free to play your own way instead.</p><p>The Agent only uses public information. It never decides for you and never changes a rule. If a model call fails the game pauses and offers a retry. A restored room without Agent settings can drop the Agent, in which case built-in text supplies the narration.</p>" } }
    ]
  };
  let gloomhavenHelpWidget = null;
  let gloomhavenExplainWidget = null;
  let gloomhavenHintWidget = null;
  function initGloomhavenHelpExplain() {
    if (gloomhavenHelpWidget || typeof window.obgCreateHelp !== "function") return;
    gloomhavenHelpWidget = window.obgCreateHelp(GLOOMHAVEN_HELP_CONFIG);
    gloomhavenExplainWidget = window.obgCreateExplain({
      gameId: "gloomhaven",
      attribute: "data-gh-explain",
      explanations: GLOOMHAVEN_EXPLAIN,
      button: $("ExplainBtn"),
      root: () => panel,
      bypass: ["#gloomhavenHelpBtn", "#gloomhavenHintBtn", "#gloomhavenExplainBtn", "#gloomhavenDialogClose"]
    });
    if (typeof window.obgCreateHint === "function") {
      gloomhavenHintWidget = window.obgCreateHint({
        gameId: "gloomhaven",
        button: $("HintBtn"),
        title: { zh: "幽港迷城 · 提示", en: "Gloomhaven · Hint" },
        render: (language) => hintHtml(language),
        onClick: (event) => {
          if (!event.target.closest("[data-gh-hint-apply]")) return;
          const action = advisedAction();
          gloomhavenHintWidget?.close();
          if (action) dispatch(action);
        }
      });
    }
    $("HintBtn")?.addEventListener("click", () => {
      gloomhavenExplainWidget?.exit();
      gloomhavenHintWidget?.open();
    });
    $("HelpBtn")?.addEventListener("click", () => {
      gloomhavenExplainWidget?.exit();
      gloomhavenHelpWidget.open();
    });
    $("ExplainBtn")?.addEventListener("click", () => gloomhavenExplainWidget?.toggle());
  }
  let view = null, heroId = null, selected = [], selectedAction = null, damagePile = "hand", pending = false;
  let pendingTimer, tipTimer, suppressTimer, suppressClick = false, focusBeforeDialog = null;
  let infoTab = "order", roomMode = 0, previousPositionRoom = null, lastNarrationId = 0;
  const narrowLayout = window.matchMedia("(max-width: 720px)");
  roomMode = narrowLayout.matches ? 1 : 0;
  narrowLayout.addEventListener("change", () => { roomMode = narrowLayout.matches ? previousPositionRoom || 1 : 0; if (view) renderMap(); });

  const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ESCAPES[ch]);
  const lang = () => (typeof window.obgHelpLang === "function" ? window.obgHelpLang() : "zh");
  const pick = (pair) => (typeof pair === "string" ? pair : pair ? (pair[lang()] ?? pair.zh ?? pair.en ?? "") : "");
  const roomState = () => (typeof currentRoomState === "undefined" ? null : currentRoomState);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const setText = (id, text) => { const n = $(id); if (n) n.textContent = text; };
  const hero = () => view?.heroes.find((h) => h.id === heroId);
  const ownHeroes = () => view?.heroes.filter((h) => h.owner === view.you) || [];
  const heroesOwn = (id) => !!view && view.heroes.some((h) => h.id === id && h.owner === view.you);
  const playerName = (pid) => view?.players.find((p) => p.player_id === pid)?.name || "Spectator";
  const classOf = (h) => (view?.classes && view.classes[h.class_id]) || { icon: "🧙", name: h?.class_id || "?", color: "#8a8f88" };
  const className = (h) => (h ? `${classOf(h).icon} ${classOf(h).name}` : "—");
  const monsterOf = (m) => (view?.monster_meta && view.monster_meta[m.kind]) || { icon: "👹", name: m.kind, name_en: m.kind };
  const unitName = (id) => {
    const h = view?.heroes.find((unit) => unit.id === id);
    if (h) return className(h);
    const m = view?.monsters.find((unit) => unit.id === id);
    if (m) return `${monsterOf(m).icon} ${monsterOf(m).name} ${m.number}${m.elite ? " ★" : ""}`;
    const attack = view?.last_attack;
    if (attack?.target === id) return attack.target_name || id;
    if (attack?.attacker === id) return attack.attacker_name || id;
    return id;
  };
  const opts = (type, hid = null) => view?.options.filter((o) => o.type === type && (!hid || o.hero_id === hid)) || [];
  const matching = (type, fields = {}) => opts(type).find((o) => Object.entries(fields).every(([k, v]) => JSON.stringify(o[k]) === JSON.stringify(v)));
  const sameOption = (a, b) => !!a && !!b && JSON.stringify(a) === JSON.stringify(b);
  const enabled = (option) => !!option && !pending && socket.connected;
  const NARRATION_KINDS = { intro: "开场", reveal: "开门", round_end: "轮末", exhaust: "倒下", ending: "结语" };
  const INFO_TABS = [["order", "⌛ Order"], ["enemies", "👹 Enemies"], ["log", "📜 Log"]];

  function tip(node, message, key) { node.dataset.ghTip = message; node.tabIndex = 0; if (key) node.dataset.ghExplain = key; return node; }
  function info(node, message, key) { node.dataset.ghTip = message; if (key) node.dataset.ghExplain = key; return node; }
  function button(text, action, key, cls = "") {
    const b = el("button", cls, text); b.type = "button"; b.disabled = !enabled(action);
    if (key) b.dataset.ghExplain = key;
    b.addEventListener("click", () => dispatch(action));
    return b;
  }
  function localButton(text, fn, key, cls = "") { const b = el("button", cls, text); b.type = "button"; if (key) b.dataset.ghExplain = key; b.addEventListener("click", fn); return b; }
  function dispatch(action) {
    if (!enabled(action) || !view.options.some((o) => sameOption(o, action))) return;
    pending = true; selectedAction = null; hideTip(); clearTimeout(pendingTimer);
    pendingTimer = setTimeout(() => { pending = false; render(); }, 3000);
    sendAction({ ...action, game_token: view.game_token, scenario_attempt: view.scenario_attempt, round: view.round, revision: view.revision });
    render();
  }
  function clearSelection() { selected = []; selectedAction = null; renderHand(); renderActions(); renderMap(); }
  function effectText(e) {
    let text = { attack: `⚔️ 攻击 ${e.value}${e.range > 1 ? ` · 🎯 射程 ${e.range}` : ""}`, move: `👣 移动 ${e.value}${e.jump ? " · 🪽 跳跃" : ""}`, heal: `❤️ 治疗 ${e.value}${e.range ? ` · 🎯 ${e.range}` : " · 自己"}`, shield: `🛡️ 护盾 ${e.value}`, loot: `💰 拾取 ${e.value}`, recover: "♻️ 回收所有失去的牌", strengthen: "✨ 强化自己" }[e.kind] || e.kind;
    if (e.targets > 1) text += ` · ${e.targets} 个目标`;
    if (e.pierce) text += ` · ↗ 穿刺 ${e.pierce}`;
    if (e.condition) text += ` · ${conditionInfo[e.condition].join(" ")}`;
    if (e.infuse) text += ` · 生成 ${elementInfo[e.infuse].join("")}`;
    if (e.consume) text += ` · 可消费 ${elementInfo[e.consume].join("")}`;
    return text;
  }
  function cardDescription(card) { return `${card.name}，先攻（⌛）${card.initiative}。上半：${card.top.map(effectText).join("；")}${card.top_loss ? "，执行后失去（🔥 Lost）" : ""}。下半：${card.bottom.map(effectText).join("；")}${card.bottom_loss ? "，执行后失去（🔥 Lost）" : ""}。${card.xp ? `实际执行牌面能力获得 ${card.xp} 经验（⭐）。` : ""}`; }
  function cardExplanation(card) {
    return {
      zh: `${card.name}（先攻 ⌛ ${card.initiative}）。上半：${card.top.map(effectText).join("，")}${card.top_loss ? "，实际执行后整张牌失去（🔥 Lost）" : ""}。下半：${card.bottom.map(effectText).join("，")}${card.bottom_loss ? "，实际执行后整张牌失去（🔥 Lost）" : ""}。每轮选两张牌，轮到你时用一张的上半和另一张的下半。${card.xp ? `实际执行牌面能力可获得 ${card.xp} 经验（⭐）。` : ""}`,
      en: `${card.name} (initiative ⌛ ${card.initiative}). Top half: ${card.top.map(effectText).join(", ")}${card.top_loss ? ", and the whole card is lost after you actually perform it (🔥 Lost)" : ""}. Bottom half: ${card.bottom.map(effectText).join(", ")}${card.bottom_loss ? ", and the whole card is lost after you actually perform it (🔥 Lost)" : ""}. Each round you pick two cards and on your turn use the top of one with the bottom of the other.${card.xp ? ` Performing a printed ability grants ${card.xp} experience (⭐).` : ""}`
    };
  }
  function heroExplanation(h) {
    const name = className(h);
    if (h.hp == null) return { zh: `${name}：由 ${playerName(h.owner)} 操控的佣兵。职业是 ${classOf(h).role}，生命 ${classOf(h).hp}，手牌上限 ${classOf(h).hand}。`, en: `${name}: a mercenary controlled by ${playerName(h.owner)}. Its role is ${classOf(h).role}, with ${classOf(h).hp} health and a hand of ${classOf(h).hand}.` };
    const conditions = Object.keys(h.conditions || {}).map((c) => conditionInfo[c][1]);
    return {
      zh: `${name}（${playerName(h.owner)}）：生命 ${h.hp}/${h.max_hp}，手牌 ${h.hand_count}，弃牌 ${h.discard_count}，失去 ${h.lost_count}${conditions.length ? `，状态：${conditions.join("、")}` : ""}${h.exhausted ? "，已耗尽并退出本关" : ""}。生命归零或轮初凑不出两张牌就会耗尽。`,
      en: `${name} (${playerName(h.owner)}): ${h.hp}/${h.max_hp} health, ${h.hand_count} in hand, ${h.discard_count} discarded, ${h.lost_count} lost${conditions.length ? `, conditions: ${conditions.join(", ")}` : ""}${h.exhausted ? ", exhausted and out of this scenario" : ""}. A mercenary is exhausted at zero health or when a round starts without two playable cards.`
    };
  }
  function refreshDynamicExplanations() {
    Object.keys(GLOOMHAVEN_EXPLAIN).filter((key) => key.startsWith("card:") || key.startsWith("hero:")).forEach((key) => delete GLOOMHAVEN_EXPLAIN[key]);
    if (!view) return;
    Object.values(view.cards || {}).forEach((card) => { GLOOMHAVEN_EXPLAIN[`card:${card.id}`] = cardExplanation(card); });
    (view.heroes || []).forEach((h) => { GLOOMHAVEN_EXPLAIN[`hero:${h.id}`] = heroExplanation(h); });
  }

  const advisedAction = () => view?.guide?.action || view?.hint?.action || null;
  function hintHtml(language) {
    const hint = view?.hint;
    if (!hint) return `<p>${language === "en" ? "No advice yet. Start or join a game first." : "还没有提示。先开始或加入一局游戏。"}</p>`;
    const text = (pair) => (typeof pair === "string" ? pair : pair ? (pair[language] ?? pair.zh ?? pair.en ?? "") : "");
    const guide = view.guide && (!view.guide.key || view.guide.key === hint.key) ? view.guide : null;
    const source = guide || hint;
    let html = `<p class="gh-hint-headline">${esc(text(source.headline))}</p>`;
    const steps = source.steps || [];
    if (steps.length) html += `<ol class="gh-hint-steps">${steps.map((step) => `<li>${esc(text(step))}</li>`).join("")}</ol>`;
    const reason = text(source.reason);
    if (reason) html += `<p class="gh-hint-reason"><strong>${language === "en" ? "Why" : "为什么"}: </strong>${esc(reason)}</p>`;
    const label = text(source.label);
    if (source.action && label) html += `<p><button type="button" class="gh-primary" data-gh-hint-apply="1">${language === "en" ? "Do it" : "照做"}: ${esc(label)}</button></p>`;
    return `${html}<p class="gh-hint-foot">${language === "en" ? "Advice only uses what your own seat can see." : "提示只使用你自己座位能看到的信息。"}</p>`;
  }

  function renderTop() {
    setText("Round", view.phase === "setup" ? "Company setup" : `Round ${view.round}`);
    const scenario = view.scenarios[view.scenario - 1];
    setText("ScenarioName", `${String(view.scenario).padStart(2, "0")} · ${scenario.name} · ${scenario.subtitle}`);
    const badge = $("ModeBadge");
    badge.classList.toggle("hidden", view.mode !== "agent");
    if (view.mode === "agent") { badge.textContent = "🏰 城主模式 · Agent"; badge.dataset.ghTip = "城主模式：Agent 负责旁白，规则不变。"; }
    const status = { setup: "Prepare the company", planning: "Choose your two cards", acting: view.damage ? "Damage · choose a response" : `Turn · ${unitName(view.current)}`, round_review: "Round complete · all players confirm", scenario_review: view.result?.final ? "Expedition complete · all players confirm" : view.result?.won ? "Victory · ready for the next encounter" : "Defeat · ready to retry", game_over: "Expedition complete" }[view.phase];
    setText("Status", !socket.connected ? "Disconnected · reconnecting…" : status);
  }
  function renderNarration() {
    const box = $("Narration"), rows = view.narration || [];
    const show = view.mode === "agent" || rows.length > 0;
    box.classList.toggle("hidden", !show);
    if (!show) return;
    const latest = rows[rows.length - 1];
    const line = $("NarrationText");
    setText("NarrationText", latest ? latest.text : "城主正在翻开卷轴……");
    $("NarrationMore").classList.toggle("hidden", rows.length < 2);
    if (latest && latest.id !== lastNarrationId) {
      lastNarrationId = latest.id;
      line.classList.remove("gh-fade-in"); void line.offsetWidth; line.classList.add("gh-fade-in");
    }
  }
  function renderSetup() {
    $("Setup").classList.toggle("hidden", view.phase !== "setup");
    if (view.phase !== "setup") return;
    $("ScenarioSelect").replaceChildren();
    view.scenarios.forEach((s) => { const n = el("option", "", `${s.id} · ${s.name}`); n.value = s.id; $("ScenarioSelect").append(n); });
    $("ScenarioSelect").value = view.scenario; $("Difficulty").value = view.difficulty;
    const lock = !opts("configure").length || pending;
    $("ScenarioSelect").disabled = lock; $("Difficulty").disabled = lock;
    setText("SetupReady", `${view.ready.length} / ${view.players.length} ready`);
    setText("SetupMode", view.mode === "agent" ? "🏰 城主模式（Agent）：规则不变，Agent 负责旁白。" : "⚔️ 经典模式：战术遭遇。");
    const tabs = $("SetupHeroes"); tabs.replaceChildren();
    ownHeroes().forEach((h) => { const b = localButton(className(h), () => { heroId = h.id; renderSetup(); }, "ready"); b.setAttribute("aria-pressed", String(h.id === heroId)); tabs.append(b); });
    const box = $("Classes"); box.replaceChildren();
    Object.entries(view.classes).forEach(([id, c]) => {
      const b = button("", matching("choose_class", { hero_id: heroId, class_id: id }), "ready", "gh-class");
      b.style.setProperty("--class-color", c.color);
      b.append(el("strong", "", `${c.icon} ${c.name}`), el("span", "gh-class-role", c.role), el("span", "gh-class-stats", `❤️ ${c.hp} · 🂠 ${c.hand}`));
      b.setAttribute("aria-pressed", String(hero()?.class_id === id));
      box.append(b);
    });
    const ready = opts("ready")[0] || opts("unready")[0];
    const readyBtn = $("Ready"); readyBtn.disabled = !enabled(ready);
    readyBtn.textContent = ready?.type === "unready" ? "Unready" : "Ready";
    readyBtn.onclick = () => dispatch(ready);
  }
  function renderHeroes() {
    const box = $("Heroes"); box.replaceChildren();
    view.heroes.forEach((h) => {
      const n = el("article", `gh-hero${view.current === h.id ? " is-current" : ""}${h.exhausted ? " is-exhausted" : ""}`);
      n.style.setProperty("--class-color", classOf(h).color);
      n.dataset.ghExplain = `hero:${h.id}`;
      n.append(el("strong", "gh-hero-name", className(h)));
      n.append(el("div", "gh-owner", `${playerName(h.owner)}${h.owner === view.you ? " · You" : ""}${h.exhausted ? " · Exhausted" : h.planned && view.phase === "planning" ? " · Ready ✓" : ""}`));
      if (h.hp != null) {
        const health = el("div", "gh-health"), fill = el("i");
        fill.style.width = `${Math.max(0, Math.min(100, h.hp / h.max_hp * 100))}%`;
        health.append(fill); n.append(health);
        const stats = el("div", "gh-stats");
        [[`❤️ ${h.hp}/${h.max_hp}`, "生命（❤️）：归零则耗尽。"], [`🂠 ${h.hand_count}`, "手牌（🂠）：只有本人能看到牌面。"], [`🗂️ ${h.discard_count}`, "弃牌（🗂️）：休息后可以回收。"], [`🔥 ${h.lost_count}`, "失去（🔥）：本关已经失去的牌。"]].forEach(([text, message]) => stats.append(tip(el("span", "", text), message)));
        n.append(stats);
        const conditions = Object.keys(h.conditions || {}).map((c) => conditionInfo[c].join(" ")).join(" · ");
        if (conditions) n.append(tip(el("div", "gh-owner", conditions), explanations.conditions[1]));
      }
      box.append(n);
    });
  }
  function renderElements() {
    const box = $("Elements"); box.replaceChildren();
    Object.entries(elementInfo).forEach(([key, [icon, name]]) => {
      const strength = (view.elements || {})[key] || 0;
      box.append(tip(el("span", `gh-element${!strength ? " is-empty" : strength === 2 ? " is-strong" : ""}`, `${icon}${["○", "◐", "●"][strength]}`), `${name}（${icon}）：${["Inert · 消失", "Waning · 弱", "Strong · 强"][strength]}。`, "elements"));
    });
  }
  const unitAt = (c) => view?.heroes.find((unit) => !unit.exhausted && unit.pos && unit.pos[0] === c.q && unit.pos[1] === c.r) || view?.monsters.find((unit) => unit.pos[0] === c.q && unit.pos[1] === c.r);
  const cellAction = (c) => { const unit = unitAt(c); return (unit && matching("target", { hero_id: heroId, target: unit.id })) || matching("move", { hero_id: heroId, q: c.q, r: c.r }) || null; };
  const svgEl = (tag, attrs = {}, text) => { const n = document.createElementNS("http://www.w3.org/2000/svg", tag); Object.entries(attrs).forEach(([k, v]) => n.setAttribute(k, String(v))); if (text != null) n.textContent = text; return n; };
  function renderMap() {
    if (!view || view.phase === "setup") return;
    const rooms = $("Rooms"); rooms.replaceChildren();
    const hasSecond = view.cells.some((c) => c.room === 2);
    [0, 1, 2].filter((r) => r !== 2 || hasSecond).forEach((r) => {
      const b = localButton(r ? `Room ${r}` : "All", () => { roomMode = r; renderMap(); }, "map");
      b.setAttribute("aria-pressed", String(roomMode === r));
      rooms.append(b);
    });
    const cells = view.cells.filter((c) => !roomMode || c.room === roomMode || c.terrain === "door" || cellAction(c));
    if (!cells.length) { $("Map").replaceChildren(); return; }
    const R = 30, step = Math.sqrt(3) * (R + 1);
    const centers = cells.map((c) => ({ c, x: step * (c.q + c.r / 2), y: 1.5 * R * c.r }));
    const minX = Math.min(...centers.map((p) => p.x)) - step * 0.6, maxX = Math.max(...centers.map((p) => p.x)) + step * 0.6;
    const minY = -R * 1.15, maxY = Math.max(...centers.map((p) => p.y)) + R * 1.2;
    const svg = svgEl("svg", { viewBox: `${minX} ${minY} ${maxX - minX} ${maxY - minY}`, role: "group", "aria-label": "Explored hex map" });
    centers.forEach(({ c, x, y }) => {
      const h = view.heroes.find((unit) => !unit.exhausted && unit.pos && unit.pos[0] === c.q && unit.pos[1] === c.r);
      const m = view.monsters.find((unit) => unit.pos[0] === c.q && unit.pos[1] === c.r);
      const unit = h || m;
      const action = cellAction(c);
      const selectedHere = sameOption(selectedAction, action);
      const g = svgEl("g", { class: `gh-hex${action ? " is-reachable" : ""}${selectedHere ? " is-selected" : ""}`, tabindex: 0, role: "button", "aria-disabled": String(!action), "data-gh-explain": "map", "data-q": c.q, "data-r": c.r });
      const terrain = { floor: "地面", obstacle: "障碍（🪨）", trap: "陷阱（⚠️）", difficult: "困难地形（≋）", door: c.open ? "已开启的门" : "关闭的门（🚪）" }[c.terrain];
      g.dataset.ghTip = `${unit ? `${unitName(unit.id)}，❤️ ${unit.hp}/${unit.max_hp}。` : ""}${terrain} · [${c.q}, ${c.r}]${c.coins ? ` · 💰 ${c.coins}` : ""}${action ? "。可点选并确认操作。" : ""}`;
      g.setAttribute("aria-label", g.dataset.ghTip);
      g.append(svgEl("polygon", { points: Array.from({ length: 6 }, (_, i) => { const a = (60 * i - 30) * Math.PI / 180; return `${x + R * Math.cos(a)},${y + R * Math.sin(a)}`; }).join(" ") }));
      if (unit) {
        const meta = h ? classOf(h) : monsterOf(m);
        g.append(svgEl("circle", { cx: x, cy: y - 4, r: 19, class: `gh-token${m ? " monster" : ""}${view.current === unit.id ? " active" : ""}`, style: `--token-color:${meta.color || "#4b8d9b"}` }));
        g.append(svgEl("text", { x, y: y - 6, class: "gh-token-icon" }, meta.icon));
        g.append(svgEl("text", { x, y: y + 24, class: "gh-hex-detail" }, `${m ? `${m.elite ? "★" : `#${m.number}`} · ` : ""}${unit.hp}♥`));
      } else {
        const icon = c.coins ? "💰" : { obstacle: "🪨", trap: "⚠️", difficult: "≋", door: c.open ? "◇" : "🚪" }[c.terrain] || "";
        g.append(svgEl("text", { x, y, class: "gh-terrain" }, icon));
      }
      const choose = () => { if (action && !pending && !gloomhavenExplainWidget?.isActive()) { selectedAction = action; renderMap(); renderActions(); } else showTip(g, true); };
      g.addEventListener("click", choose);
      g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choose(); } });
      svg.append(g);
    });
    $("Map").replaceChildren(svg);
    renderConfirm();
  }
  function renderConfirm() {
    const host = $("Map"); if (!host || !selectedAction) return;
    const target = selectedAction.type === "move" ? null : [...(view?.heroes || []), ...(view?.monsters || [])].find((unit) => unit.id === selectedAction.target);
    const at = selectedAction.type === "move" ? [selectedAction.q, selectedAction.r] : target?.pos;
    const hex = at && host.querySelector(`.gh-hex[data-q="${at[0]}"][data-r="${at[1]}"]`);
    if (!hex) return;
    const healing = view.active?.effects[view.active.index]?.kind === "heal";
    const box = el("div", "gh-confirm"); box.setAttribute("role", "group"); box.setAttribute("aria-label", "Confirm action");
    box.append(
      el("span", "gh-confirm-label", selectedAction.type === "move" ? `Move → [${at[0]}, ${at[1]}]` : `${healing ? "Heal" : "Attack"} → ${unitName(selectedAction.target)}`),
      button(selectedAction.type === "move" ? "Move" : healing ? "Heal" : "Attack", selectedAction, selectedAction.type === "move" ? "map" : "attack", "gh-primary"),
      localButton("Cancel", () => { selectedAction = null; renderMap(); }, "map"));
    host.append(box);
    const hostRect = host.getBoundingClientRect(), hexRect = hex.getBoundingClientRect();
    const left = Math.max(4, Math.min(hexRect.left - hostRect.left + hexRect.width / 2 - box.offsetWidth / 2, host.clientWidth - box.offsetWidth - 4));
    let top = hexRect.bottom - hostRect.top + 4;
    if (top + box.offsetHeight > host.clientHeight - 4) top = Math.max(4, hexRect.top - hostRect.top - box.offsetHeight - 4);
    box.style.left = `${Math.round(left)}px`; box.style.top = `${Math.round(top)}px`;
  }
  function renderInfo() {
    const tabs = $("InfoTabs"); tabs.replaceChildren();
    INFO_TABS.forEach(([id, label]) => { const b = localButton(label, () => { infoTab = id; renderInfo(); }, "info"); b.setAttribute("aria-pressed", String(infoTab === id)); tabs.append(b); });
    $("InfoOrder").classList.toggle("hidden", infoTab !== "order");
    $("InfoEnemies").classList.toggle("hidden", infoTab !== "enemies");
    $("InfoLog").classList.toggle("hidden", infoTab !== "log");
    const queue = $("Queue"); queue.replaceChildren();
    view.queue.forEach((id, index) => {
      const h = view.heroes.find((unit) => unit.id === id), m = view.monsters.find((unit) => unit.id === id);
      if (!h && !m) return;
      const initiative = h ? h.initiative : view.monster_cards[m.kind]?.initiative;
      const meta = h ? classOf(h) : monsterOf(m);
      queue.append(tip(el("span", `gh-initiative${view.current === id ? " is-current" : index < view.queue_index ? " is-done" : ""}`, `⌛ ${initiative ?? "?"} · ${meta.icon} ${meta.name}${m ? ` ${m.number}` : ""}`), `${unitName(id)} · 先攻 ${initiative ?? "尚未公开"}`, "initiative"));
    });
    if (!view.queue.length) queue.append(el("span", "gh-muted", "Order appears once everyone commits."));
    const cards = $("MonsterCards"); cards.replaceChildren();
    Object.entries(view.monster_cards || {}).forEach(([kind, card]) => {
      const meta = (view.monster_meta && view.monster_meta[kind]) || { icon: "👹", name: kind };
      const node = tip(el("div", "gh-monster-card"), explanations.monster[1], "monster");
      node.append(el("strong", "", `${meta.icon} ${meta.name} · ⌛ ${card.initiative}`), el("div", "", `${card.name} · ${card.move === null ? "不移动" : `👣 ${card.move >= 0 ? "+" : ""}${card.move}`} · ⚔️ ${card.attack >= 0 ? "+" : ""}${card.attack}${card.shield ? ` · 🛡️ ${card.shield}` : ""}${card.condition ? ` · ${conditionInfo[card.condition].join(" ")}` : ""}`));
      cards.append(node);
    });
    const attack = view.last_attack;
    $("LastAttack").classList.toggle("hidden", !attack);
    if (attack) {
      const mod = (value) => (value === "miss" ? "×0" : value === "double" ? "×2" : value > 0 ? `+${value}` : value);
      setText("LastAttack", `${unitName(attack.attacker)} → ${unitName(attack.target)} · [${attack.drawn.map(mod).join(" / ")}] → ⚔️ ${attack.damage}`);
      $("LastAttack").dataset.ghTip = explanations.attack[1];
    }
    const log = $("Log"), scroll = log.scrollTop; log.replaceChildren();
    [...view.log].reverse().forEach((row) => log.append(el("li", "", `R${row.round} · ${row.text}`)));
    log.scrollTop = scroll;
  }
  function renderGuide() {
    const box = $("Guide"), guide = view?.guide;
    const fresh = guide && view.hint && guide.key === view.hint.key ? guide : null;
    box.classList.toggle("hidden", !fresh);
    if (!fresh) return;
    box.replaceChildren(el("strong", "", "💡 城主建议"));
    box.append(el("p", "gh-guide-text", pick(fresh.headline)));
    const steps = (fresh.steps || []).slice(0, 2);
    if (steps.length) { const list = el("ul", "gh-guide-steps"); steps.forEach((step) => list.append(el("li", "", pick(step)))); box.append(list); }
    if (fresh.action && fresh.label) box.append(button(`${lang() === "en" ? "Do it" : "照做"}: ${pick(fresh.label)}`, fresh.action, "guide", "gh-primary"));
  }
  function renderActions() {
    if (!view || view.phase === "setup") return;
    const h = hero(), box = $("Actions"); box.replaceChildren();
    let message = "Spectating · hands are private.";
    if (h) {
      if (view.damage) {
        const d = view.damage;
        message = `${unitName(d.hero_id)} · ${d.source} → ${d.amount} damage`;
        box.append(button(`Take ${d.amount} Damage`, matching("damage", { hero_id: d.hero_id, cards: [] }), "damage", "gh-danger"));
        const lose = opts("damage", d.hero_id).find((o) => o.cards.length === selected.length && o.cards.length && o.cards.every((c) => selected.includes(c)));
        box.append(button("Lose & Prevent", lose, "damage", "gh-primary"));
        ["hand", "discard"].forEach((pile) => {
          const b = localButton(pile === "hand" ? "1 hand card" : "2 discards", () => { damagePile = pile; selected = []; renderHand(); renderActions(); }, "damage");
          b.setAttribute("aria-pressed", String(damagePile === pile));
          box.append(b);
        });
        message += ` · Select ${damagePile === "hand" ? "1 hand card" : "2 discarded cards"}, or take the damage.`;
      } else if (h.exhausted) message = "Exhausted · watch the company and confirm round results.";
      else if (view.phase === "planning") {
        if (h.planned) { message = `${className(h)} · Plan locked. Waiting for the company.`; box.append(button("Undo Plan", matching("undo_plan", { hero_id: h.id }), "cards")); }
        else {
          message = `${className(h)} · Choose 2 cards. First card sets initiative.`;
          box.append(button(selected.length === 2 ? `Commit · ⌛ ${view.cards[selected[0]].initiative}` : `Commit · ${selected.length}/2`, matching("plan", { hero_id: h.id, cards: selected }), "cards", "gh-primary"),
            button("Long Rest · ⌛ 99", matching("long_rest", { hero_id: h.id }), "rest"));
        }
      } else if (view.phase === "acting") {
        if (view.current !== h.id) message = view.active ? `${unitName(view.current)} · ${view.cards[view.active.card].name} · ${effectText(view.active.effects[view.active.index])}` : `Waiting for ${unitName(view.current)}.`;
        else if (h.resting) { message = "Long rest · choose one discarded card to lose."; if (opts("end_turn", h.id).length) box.append(button("End Turn", opts("end_turn", h.id)[0], "rest")); }
        else if (view.active) {
          const e = view.active.effects[view.active.index];
          message = `${view.cards[view.active.card].name} · ${effectText(e)}${e.kind === "move" ? ` · ${view.active.remaining} remaining · pick a highlighted hex` : ""}${opts("target", h.id).length ? " · pick a highlighted target on the map" : ""}`;
          if (opts("consume", h.id).length) box.append(button(`Use ${elementInfo[e.consume].join(" ")} · +1`, opts("consume", h.id)[0], "elements"));
          box.append(button(e.kind === "move" ? "Finish Move" : "Skip", opts("skip", h.id)[0], "half"));
        } else { message = `${className(h)} · Choose a card half, or End Turn.`; box.append(button("End Turn", matching("end_turn", { hero_id: h.id }), "half")); }
        opts("item", h.id).forEach((o) => box.append(button(o.item === "potion" ? "🧪 Heal 3" : "🥾 Move +2", o, "items")));
      } else message = "Review the map and results before continuing.";
    }
    setText("Command", message);
  }
  function renderHand() {
    if (!view || view.phase === "setup") return;
    const h = hero(), tabs = $("HeroTabs"); tabs.replaceChildren();
    ownHeroes().forEach((unit) => {
      const b = localButton(className(unit), () => { heroId = unit.id; selected = []; selectedAction = null; renderHand(); renderActions(); renderMap(); }, "cards");
      b.setAttribute("aria-pressed", String(h?.id === unit.id));
      tabs.append(b);
    });
    setText("HandTitle", h ? `${className(h)} · ${playerName(h.owner)}` : "Spectating");
    const box = $("Hand"), scroll = box.scrollTop; box.replaceChildren();
    if (!h) { $("Piles").classList.add("hidden"); return; }
    const takingDamage = !!view.damage && view.damage.hero_id === h.id && heroesOwn(h.id);
    const resting = view.current === h.id && h.resting && view.phase === "acting" && !view.damage;
    const acting = view.phase === "acting" && view.current === h.id && !takingDamage && !resting;
    const ids = takingDamage ? h[damagePile] : resting ? h.discard : acting || (h.planned && view.phase === "planning") ? h.played : h.hand;
    ids.forEach((cid) => {
      const card = view.cards[cid];
      const pickable = takingDamage || (!h.planned && view.phase === "planning");
      const n = el("article", `gh-card${selected.includes(cid) ? " is-selected" : ""}${pickable ? " is-pickable" : ""}`);
      n.style.setProperty("--class-color", classOf(h).color);
      n.dataset.ghExplain = `card:${cid}`; n.dataset.cardId = cid; n.setAttribute("aria-label", cardDescription(card));
      if (pickable) {
        n.tabIndex = 0; n.setAttribute("role", "button"); n.setAttribute("aria-pressed", String(selected.includes(cid)));
        if (pending || !socket.connected) n.setAttribute("aria-disabled", "true");
        const toggle = () => {
          if (gloomhavenExplainWidget?.isActive() || pending || !socket.connected) return;
          const max = takingDamage && damagePile === "hand" ? 1 : 2;
          if (selected.includes(cid)) selected = selected.filter((c) => c !== cid);
          else if (selected.length < max) selected.push(cid);
          else selected = [cid];
          renderHand(); renderActions();
        };
        n.addEventListener("click", (event) => { if (event.target.closest("button")) return; toggle(); });
        n.addEventListener("keydown", (event) => { if (event.target !== n) return; if (event.key === "Enter" || event.key === " ") { event.preventDefault(); toggle(); } });
      }
      const head = el("div", "gh-card-head");
      head.append(el("span", "gh-card-name", card.name), tip(el("span", "gh-card-init", `⌛ ${String(card.initiative).padStart(2, "0")}`), `先攻（⌛）${card.initiative}，越小越早。`, "initiative"));
      n.append(head);
      ["top", "bottom"].forEach((half) => {
        const part = el("div", "gh-card-half");
        const badges = `${card[half + "_loss"] ? "🔥 Lost" : ""}${card.xp ? ` ⭐ ${card.xp}` : ""}`.trim();
        const halfHead = el("div", "gh-card-half-head");
        halfHead.append(el("b", "", half === "top" ? "▲ 上半" : "▼ 下半"), el("span", "gh-card-badges", badges));
        part.append(halfHead, info(el("div", "gh-card-effects", card[half].map(effectText).join(" → ")), `${card[half].map(effectText).join("；")}${card[half + "_loss"] ? "。执行牌面能力后失去此牌（🔥 Lost）。" : "。执行后弃置。"}`, "half"));
        if (acting) {
          const actions = el("div", "gh-half-buttons");
          actions.append(button("Use", matching("half", { hero_id: h.id, card: cid, half, basic: false }), "half"), button(half === "top" ? "Basic ⚔️ 2" : "Basic 👣 2", matching("half", { hero_id: h.id, card: cid, half, basic: true }), "half"));
          part.append(actions);
        }
        n.append(part);
      });
      if (selected.includes(cid)) n.append(el("div", "gh-card-selection", takingDamage ? "Selected to lose" : `${selected.indexOf(cid) + 1} · ${selected.indexOf(cid) === 0 ? "⌛ Initiative" : "Second card"}`));
      if (resting) n.append(button("Lose & Rest", matching("rest_lose", { hero_id: h.id, card: cid }), "rest"));
      box.append(n);
    });
    box.scrollTop = scroll;
    $("Piles").classList.remove("hidden");
    setText("PileTitle", `Discard ${h.discard_count} · Lost ${h.lost_count}`);
    const piles = $("PileCards"); piles.replaceChildren();
    [[h.discard, "🗂️"], [h.lost, "🔥"]].forEach(([list, icon]) => list.forEach((cid) => piles.append(tip(el("span", "", `${icon} ${view.cards[cid].name}`), cardDescription(view.cards[cid]), "cards"))));
  }
  function renderReview() {
    const reviewing = ["round_review", "scenario_review", "game_over"].includes(view.phase);
    $("Review").classList.toggle("hidden", !reviewing);
    if (!reviewing) return;
    const final = !!view.result?.final, confirmed = view.end_ready || [];
    setText("ResultTitle", view.result ? `${view.result.won ? "🏆" : "🕯️"} ${view.result.won ? "遭遇胜利" : "公司耗尽"}${final ? " · 远征完成" : ""}` : `Round ${view.round} complete`);
    setText("ReadyCount", view.game_over ? "All players confirmed ✓" : `${(final ? confirmed : view.ready).length} / ${view.players.length} confirmed`);
    const results = $("Results"); results.replaceChildren();
    if (final) {
      const list = el("div", "gh-final-list");
      list.append(el("strong", "", "Expedition results · 远征成绩"));
      (view.results || []).forEach((row) => list.append(el("div", "gh-final-row", `Scenario ${row.scenario} · attempt ${row.attempt} · ${row.won ? "🏆 won" : "🕯️ lost"} · ${row.rounds} rounds`)));
      results.append(list);
    }
    if (!view.result) {
      const report = el("div", "gh-round-report");
      view.heroes.forEach((h) => {
        const rows = (view.round_report || []).filter((row) => row.hero_id === h.id);
        const group = el("div", `gh-report-group${h.owner === view.you ? " is-yours" : ""}`);
        group.append(el("strong", "", `${className(h)} · ${playerName(h.owner)}${h.owner === view.you ? " · You" : ""}`));
        rows.forEach((row) => group.append(el("div", "", row.text)));
        if (!rows.length) group.append(el("div", "", "No actions this round."));
        report.append(group);
      });
      results.append(report);
    }
    if (view.result) view.result.heroes.forEach((h) => results.append(tip(el("div", "gh-score", `${classOf(h).icon} ${classOf(h).name} · ⭐ ${h.xp} · 💰 ${h.gold} · ⚔️ ${h.kills} 击杀`), "经验（⭐）、金币（💰）与击杀为累计成绩。", "loot")));
    const box = $("RestOptions"); box.replaceChildren();
    ownHeroes().forEach((h) => {
      if (h.rest_pending) {
        const n = el("div", "gh-rest");
        n.append(el("span", "", `${className(h)} · 🔥 ${view.cards[h.rest_pending.card].name}`), button("Accept", matching("rest_accept", { hero_id: h.id }), "rest"), button("Redraw · 1 ❤️", matching("rest_redraw", { hero_id: h.id }), "rest"));
        box.append(n);
      } else if (opts("short_rest", h.id).length) box.append(button(`${className(h)} · Short Rest`, opts("short_rest", h.id)[0], "rest"));
    });
    const next = final ? opts("confirm_end")[0] : (opts("next_round")[0] || opts("continue")[0]);
    const nextBtn = $("Next");
    nextBtn.classList.toggle("hidden", !!view.game_over);
    nextBtn.disabled = !enabled(next);
    nextBtn.textContent = final ? (confirmed.includes(view.you) ? "Confirmed ✓" : "Confirm results")
      : view.ready.includes(view.you) ? "Ready ✓" : view.phase === "round_review" ? "Next Round" : view.result?.won ? "Continue" : "Retry";
    nextBtn.dataset.ghExplain = final ? "review" : "round";
    nextBtn.onclick = () => dispatch(next);
  }
  function render() {
    if (!view) return;
    document.getElementById("roomControlsPanel")?.classList.toggle("gh-your-turn", socket.connected && view.options.some((o) => !["undo_plan", "unready", "configure", "choose_class"].includes(o.type)));
    $("Battle").classList.toggle("hidden", view.phase === "setup");
    renderTop(); renderNarration(); renderSetup(); renderReview();
    if (view.phase !== "setup") { renderHeroes(); renderElements(); renderMap(); renderInfo(); renderActions(); renderGuide(); renderHand(); }
    gloomhavenHintWidget?.refresh();
  }

  function hideTip() { clearTimeout(tipTimer); tooltip.classList.add("hidden"); }
  function showTip(target, auto = false) {
    if (!target?.dataset.ghTip || gloomhavenExplainWidget?.isActive() || gloomhavenHelpWidget?.isOpen() || gloomhavenHintWidget?.isOpen() || dialog.open) return;
    clearTimeout(tipTimer); tooltip.textContent = target.dataset.ghTip; tooltip.classList.remove("hidden");
    const r = target.getBoundingClientRect(), b = tooltip.getBoundingClientRect();
    tooltip.style.left = `${Math.max(12, Math.min(r.left, innerWidth - b.width - 12))}px`;
    tooltip.style.top = `${r.bottom + b.height + 12 < innerHeight ? r.bottom + 6 : Math.max(12, r.top - b.height - 6)}px`;
    if (auto) tipTimer = setTimeout(hideTip, 3000);
  }
  function openNarrationHistory() {
    const body = $("DialogBody"); body.replaceChildren();
    setText("DialogTitle", "📜 城主旁白 · City lord");
    const rows = [...(view?.narration || [])].reverse();
    if (!rows.length) body.append(el("p", "", "还没有旁白。"));
    rows.forEach((row) => {
      const item = el("article", "gh-narration-item");
      item.append(el("small", "", `R${row.round} · ${NARRATION_KINDS[row.kind] || row.kind}${row.source === "builtin" ? " · 内置" : ""}`), el("p", "", row.text));
      body.append(item);
    });
    focusBeforeDialog = document.activeElement;
    if (!dialog.open) dialog.showModal();
  }
  $("NarrationMore")?.addEventListener("click", openNarrationHistory);
  $("DialogClose")?.addEventListener("click", () => dialog.close());
  dialog?.addEventListener("close", () => { if (focusBeforeDialog?.isConnected) focusBeforeDialog.focus({ preventScroll: true }); });

  document.addEventListener("keydown", (event) => { if (panel.classList.contains("hidden")) return; if (event.key === "Escape") { gloomhavenExplainWidget?.exit(); hideTip(); clearSelection(); } }, true);
  panel.addEventListener("pointerover", (event) => { if (event.pointerType === "mouse") showTip(event.target.closest("[data-gh-tip]")); });
  panel.addEventListener("pointerout", (event) => { if (event.pointerType === "mouse") hideTip(); });
  panel.addEventListener("focusin", (event) => { if (event.target.matches?.(":focus-visible")) showTip(event.target.closest("[data-gh-tip]")); });
  panel.addEventListener("focusout", hideTip);
  panel.addEventListener("click", (event) => {
    const target = event.target.closest("[data-gh-tip]");
    if (target && !event.target.closest("button, .gh-card, .gh-hex")) showTip(target, true);
    if (!event.target.closest("button, .gh-hex, select, details, dialog, .gh-card") && (selected.length || selectedAction)) clearSelection();
  });
  document.addEventListener("obg:help-lang", () => { if (view) { renderGuide(); } gloomhavenHintWidget?.refresh(); });
  document.addEventListener("scroll", hideTip, true);
  window.addEventListener("resize", () => { hideTip(); if (view) renderMap(); });
  window.addEventListener("blur", hideTip);

  function clearState() {
    document.getElementById("roomControlsPanel")?.classList.remove("gh-your-turn");
    view = null; heroId = null; selected = []; selectedAction = null; pending = false; suppressClick = false; lastNarrationId = 0;
    clearTimeout(pendingTimer); clearTimeout(suppressTimer);
    gloomhavenExplainWidget?.exit(); gloomhavenHintWidget?.close(); hideTip();
    if (dialog.open) dialog.close();
    ["Heroes", "Hand", "Map", "Actions", "Log", "Queue", "MonsterCards", "Elements", "InfoTabs", "Results", "RestOptions", "HeroTabs", "PileCards", "Classes", "SetupHeroes", "Guide"].forEach((id) => $(id)?.replaceChildren());
    ["Battle", "Setup", "Review", "Narration", "Guide", "LastAttack", "Piles"].forEach((id) => $(id)?.classList.add("hidden"));
    setText("Status", "Waiting to start");
    previousPositionRoom = null;
  }
  window.renderGloomhavenGameState = (data) => {
    if (data?.view?.game_id !== "gloomhaven" || currentGameType !== "gloomhaven" || (data.room_id && currentRoomState?.room_id !== data.room_id)) return;
    const incoming = data.view, phaseChanged = view?.phase !== incoming.phase, newGame = view?.game_token !== incoming.game_token;
    if (newGame) { heroId = null; selected = []; previousPositionRoom = null; lastNarrationId = 0; }
    if (phaseChanged || view?.damage?.hero_id !== incoming.damage?.hero_id) selected = [];
    if (view?.revision !== incoming.revision) { pending = false; clearTimeout(pendingTimer); selectedAction = null; }
    view = incoming;
    refreshDynamicExplanations();
    const forced = view.damage?.hero_id || view.current;
    if (forced && heroesOwn(forced)) heroId = forced;
    if (!ownHeroes().some((h) => h.id === heroId)) heroId = ownHeroes()[0]?.id || null;
    const h = hero(); if (h?.hand && view.phase === "planning" && !h.planned) selected = selected.filter((c) => h.hand.includes(c));
    if (h?.pos) { const r = view.cells.find((c) => c.q === h.pos[0] && c.r === h.pos[1])?.room; if (roomMode && r && r !== previousPositionRoom) roomMode = r; previousPositionRoom = r; }
    render();
  };
  window.clearGloomhavenState = clearState;
  window.showGloomhavenHeaderActions = (visible) => {
    header.style.display = visible ? "flex" : "none";
    if (!visible) clearState(); else syncLobbyConfig(roomState());
  };

  // Lobby card: pick classic or Agent mode. Agent mode drives the room's
  // Agent switch so the room and the mode can never disagree.
  const modeSelect = $("ModeSelect"), modeHint = $("ModeHint"), agentRow = $("AgentRow");
  let modePending = false, modeError = "";
  const selectedMode = () => (modeSelect?.value === "agent" ? "agent" : "classic");
  function renderModeHint(state) {
    if (!modeHint) return;
    const agent = state?.agent || null;
    const local = Boolean(window.obgRoomAgent?.hasLocalConfig?.());
    const wants = selectedMode() === "agent";
    let text = wants ? "Agent mode: your Agent is the city lord — it narrates while the rules stay the same." : "Classic mode: a tactical encounter. Switch to Agent mode for city-lord narration.";
    let showSettings = false;
    if (state && state.status === "lobby" && wants) {
      if (agent?.enabled && agent.configured) text += " Agent ready ✓";
      else if (!local) { text = "Save your Agent settings under Settings → Agent before starting Agent mode."; showSettings = true; }
      else if (!agent?.enabled) text = modeError || (modePending ? "Turning on the room Agent…" : "The room Agent must be on before you start.");
      else text = "Sending your Agent settings to the room…";
    }
    modeHint.textContent = text;
    agentRow?.classList.toggle("hidden", !showSettings);
  }
  function syncLobbyConfig(state) {
    const box = $("ConfigBox");
    const visible = Boolean(state && state.game_type === "gloomhaven" && state.status === "lobby");
    box?.classList.toggle("hidden", !visible);
    box?.setAttribute("aria-hidden", String(!visible));
    if (!visible) return;
    if (modeSelect && !modePending) modeSelect.value = state.agent?.enabled ? "agent" : "classic";
    if (modeSelect) modeSelect.disabled = modePending;
    renderModeHint(state);
    if (view) clearState();
  }
  modeSelect?.addEventListener("change", async () => {
    const api = window.obgRoomAgent;
    const wants = selectedMode() === "agent";
    modeError = "";
    if (!api?.setEnabled) { modeError = "Agent controls are unavailable."; renderModeHint(roomState()); return; }
    modePending = true; modeSelect.disabled = true; renderModeHint(roomState());
    const response = await api.setEnabled(wants);
    modePending = false; modeSelect.disabled = false;
    modeError = response?.ok ? "" : (response?.message || (wants ? "Could not turn on the room Agent." : "Could not turn off the room Agent."));
    const state = roomState();
    if (modeSelect) modeSelect.value = state?.agent?.enabled ? "agent" : "classic";
    renderModeHint(state);
  });
  $("AgentSettingsBtn")?.addEventListener("click", () => window.obgRoomAgent?.openSettings?.());
  window.getGloomhavenConfig = () => ({ mode: modeSelect ? selectedMode() : (roomState()?.agent?.enabled ? "agent" : "classic") });
  const previousGloomhavenAgentSettingsChanged = window.obgOnAgentSettingsChanged;
  window.obgOnAgentSettingsChanged = () => {
    if (typeof previousGloomhavenAgentSettingsChanged === "function") previousGloomhavenAgentSettingsChanged();
    renderModeHint(roomState());
  };

  function syncRoom(state) { if (state?.game_type !== "gloomhaven" || state.status === "lobby") clearState(); }
  function sync() {
    socket.on("room:state", (state) => { syncRoom(state); syncLobbyConfig(state); });
    socket.on("system:error", () => { pending = false; clearTimeout(pendingTimer); render(); });
    socket.on("disconnect", () => { pending = false; clearTimeout(pendingTimer); hideTip(); render(); });
    socket.on("connect", render);
    const state = roomState();
    if (state) { syncRoom(state); syncLobbyConfig(state); }
    if (typeof lastGameStatePayload !== "undefined" && lastGameStatePayload?.game_type === "gloomhaven") window.renderGloomhavenGameState(lastGameStatePayload);
  }
  initGloomhavenHelpExplain();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", sync, { once: true }); else sync();
})();
