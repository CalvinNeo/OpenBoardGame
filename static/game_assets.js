// Game assets are fetched only when entering that game. Keep URLs versioned when assets change.
const GAME_ASSETS = {
  "im_the_boss": {
    "scripts": ["/static/games/im_the_boss_hints.js?v=1", "/static/games/im_the_boss.js?v=3"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/im_the_boss.css?v=2"],
    "markup": "/static/games/im_the_boss.html?v=1",
    "panel": "imTheBossPanel",
    "panelTitle": "💼 I'm the Boss! · 我是大老板",
    "header": "showImTheBossHeaderActions"
  },
  "spots": {
    "scripts": [
      "/static/games/spots_hints.js?v=1",
      "/static/games/spots.js?v=4"
    ],
    "styles": [
      "/static/games/spots.css?v=4"
    ],
    "markup": "/static/games/spots.html?v=3",
    "panel": "spotsPanel",
    "panelTitle": "🐕 斑点狗",
    "header": "showSpotsHeaderActions"
  },
  "haitang_poetry_society": {
    "scripts": ["/static/games/haitang_poetry_society.js?v=2"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/haitang_poetry_society.css?v=2"],
    "markup": "/static/games/haitang_poetry_society.html?v=2",
    "panel": "haitangPoetrySocietyPanel",
    "panelTitle": "🌺 红楼梦：海棠诗社",
    "header": "showHaitangPoetrySocietyHeaderActions"
  },
  "top_ten": {
    "scripts": ["/static/games/top_ten.js?v=3"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/top_ten.css?v=3"],
    "markup": "/static/games/top_ten.html?v=1",
    "panel": "topTenPanel",
    "panelTitle": "脑洞量表 · Top Ten",
    "header": "showTopTenHeaderActions"
  },
  "cat_palette": {
    "scripts": ["/static/games/cat_palette.js?v=3"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/cat_palette.css?v=3"],
    "markup": "/static/games/cat_palette.html?v=2",
    "panel": "catPalettePanel",
    "panelTitle": "🎨 猫咪调色盘",
    "header": "showCatPaletteHeaderActions"
  },
  "evergreen": {
    "scripts": ["/static/games/evergreen_hints.js?v=1", "/static/games/evergreen.js?v=5"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/evergreen.css?v=4"],
    "markup": "/static/games/evergreen.html?v=2",
    "panel": "evergreenPanel",
    "panelTitle": "🌲 苍翠之星 · Evergreen",
    "header": "showEvergreenHeaderActions"
  },
  "fromage": {
    "scripts": ["/static/games/fromage.js?v=3"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/fromage.css?v=4"],
    "markup": "/static/games/fromage.html?v=1",
    "panel": "fromagePanel",
    "panelTitle": "🧀 奶酪世家 · Fromage",
    "header": "showFromageHeaderActions"
  },
  "everdell": {
    "scripts": ["/static/games/everdell_hints.js?v=1", "/static/games/everdell.js?v=4"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/everdell.css?v=2"],
    "markup": "/static/games/everdell.html?v=1",
    "panel": "everdellPanel",
    "panelTitle": "🌲 仙境幽谷 · Everdell",
    "header": "showEverdellHeaderActions"
  },
  "war_chest": {
    "scripts": ["/static/games/war_chest.js?v=6"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/war_chest.css?v=6"],
    "markup": "/static/games/war_chest.html?v=3",
    "panel": "warChestPanel",
    "panelTitle": "⚔️ 战争之匣 · War Chest",
    "header": "showWarChestHeaderActions"
  },
  "cv_life": {
    "scripts": ["/static/games/cv_life.js?v=7"],
    "styles": ["/static/games/cv_life.css?v=5"],
    "markup": "/static/games/cv_life.html?v=2",
    "panel": "cvLifePanel",
    "panelTitle": "📄 人生履历",
    "header": "showCvLifeHeaderActions"
  },
  "flower_fields": {
    "scripts": ["/static/games/flower_fields_hints.js?v=4", "/static/games/flower_fields.js?v=5"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/flower_fields.css?v=5"],
    "markup": "/static/games/flower_fields.html?v=5",
    "panel": "flowerFieldsPanel",
    "panelTitle": "🌼 花田筑梦",
    "header": "showFlowerFieldsHeaderActions"
  },
  "castle_combo": {
    "scripts": ["/static/games/castle_combo.js?v=5"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/castle_combo.css?v=6"],
    "markup": "/static/games/castle_combo.html?v=5",
    "panel": "castleComboPanel",
    "panelTitle": "🏰 城堡嘉年华",
    "header": "showCastleComboHeaderActions"
  },
  "pandemic": {
    "scripts": ["/static/games/pandemic_world.js?v=1", "/static/games/pandemic.js?v=8"],
    "styles": ["/static/games/pandemic.css?v=7"],
    "markup": "/static/games/pandemic.html?v=5",
    "panel": "pandemicPanel",
    "panelTitle": "🦠 瘟疫危机",
    "header": "showPandemicHeaderActions"
  },
  "ace_of_spades": {
    "scripts": ["/static/games/ace_of_spades.js?v=5"],
    "styles": ["/static/games/ace_of_spades.css?v=4"],
    "markup": "/static/games/ace_of_spades.html?v=4",
    "panel": "aceOfSpadesPanel",
    "panelTitle": "♠️ 黑桃大牌客",
    "header": "showAceOfSpadesHeaderActions"
  },
  "sea_salt_paper": {
    "scripts": ["/static/games/sea_salt_paper.js?v=6"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/sea_salt_paper.css?v=6"],
    "markup": "/static/games/sea_salt_paper.html?v=4",
    "panel": "seaSaltPaperPanel", "panelTitle": "海盐折纸", "header": "showSeaSaltPaperHeaderActions"
  },
  "dead_mans_draw": {
    "scripts": ["/static/games/dead_mans_draw_hints.js?v=2", "/static/games/dead_mans_draw.js?v=2"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/dead_mans_draw.css?v=2"],
    "markup": "/static/games/dead_mans_draw.html?v=2",
    "panel": "deadMansDrawPanel", "panelTitle": "亡者神抽", "header": "showDeadMansDrawHeaderActions"
  },
  "coup": {
    "scripts": ["/static/games/coup.js?v=3"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/coup.css?v=2"],
    "markup": "/static/games/coup.html?v=2",
    "panel": "coupPanel", "panelTitle": "政变", "header": "showCoupHeaderActions"
  },
  "heat": {
    "scripts": ["/static/games/heat.js?v=15"],
    "styles": ["/static/games/heat.css?v=11"],
    "markup": "/static/games/heat.html?v=11",
    "panel": "heatPanel",
    "panelTitle": "🏎️ 热力狂飙 · HEAT",
    "header": "showHeatHeaderActions"
  },
  "formula_d": {
    "scripts": ["/static/games/formula_d.js?v=2"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/formula_d.css?v=2"],
    "markup": "/static/games/formula_d.html?v=1",
    "panel": "formulaDPanel",
    "panelTitle": "🏎️ 极限方程式 · FORMULA D",
    "header": "showFormulaDHeaderActions"
  },
  "faraway": {
    "scripts": ["/static/games/faraway.js?v=2"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/faraway.css?v=1"],
    "markup": "/static/games/faraway.html?v=1",
    "panel": "farawayPanel", "panelTitle": "遥远之地", "header": "showFarawayHeaderActions"
  },
  "kingdomino": {
    "scripts": ["/static/games/kingdomino.js?v=5"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/kingdomino.css?v=4"],
    "markup": "/static/games/kingdomino.html?v=2",
    "panel": "kingdominoPanel", "panelTitle": "多米诺王国", "header": "showKingdominoHeaderActions"
  },
  "codenames": {
    "scripts": ["/static/games/codenames.js?v=4"],
    "styles": ["/static/games/codenames.css?v=3"],
    "markup": "/static/games/codenames.html?v=3",
    "panel": "codenamesPanel",
    "panelTitle": "Codenames",
    "header": "showCodenamesHeaderActions"
  },
  "codenames_duet": {
    "scripts": ["/static/games/codenames_duet.js?v=3"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/codenames_duet.css?v=5"],
    "markup": "/static/games/codenames_duet.html?v=3",
    "panel": "codenamesDuetPanel",
    "panelTitle": "行动代号：二重奏",
    "header": "showCodenamesDuetHeaderActions"
  },
  "town77": {
    "scripts": ["/static/games/town77.js?v=1"],
    "styles": ["/static/games/town77.css?v=1"],
    "markup": "/static/games/town77.html?v=1",
    "panel": "town77Panel",
    "panelTitle": "Town 77",
    "header": "showTown77HeaderActions"
  },
  "bohnanza": {
    "scripts": ["/static/games/bohnanza.js?v=3"],
    "styles": ["/static/games/bohnanza.css?v=3"],
    "markup": "/static/games/bohnanza.html?v=3",
    "panel": "bohnanzaPanel",
    "panelTitle": "Bohnanza · 种豆得金",
    "header": "showBohnanzaHeaderActions"
  },
  "modern_art": {
    "scripts": ["/static/games/modern_art.js?v=5"],
    "styles": ["/static/games/modern_art.css?v=5"],
    "markup": "/static/games/modern_art.html?v=5",
    "panel": "modernArtPanel",
    "panelTitle": "Modern Art",
    "header": "showModernArtHeaderActions"
  },
  "bluff_in_zoo": {
    "scripts": ["/static/games/bluff_in_zoo.js?v=5"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/bluff_in_zoo.css?v=2"],
    "markup": "/static/games/bluff_in_zoo.html?v=1",
    "panel": "bluffInZooPanel",
    "panelTitle": "动物园吹牛 · Bluff in Zoo",
    "header": "showBluffInZooHeaderActions"
  },
  "new_york_zoo": {
    "scripts": ["/static/games/new_york_zoo.js?v=9"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/new_york_zoo.css?v=9"],
    "markup": "/static/games/new_york_zoo.html?v=2",
    "panel": "newYorkZooPanel",
    "panelTitle": "🐘 纽约动物园",
    "header": "showNewYorkZooHeaderActions"
  },
  "cockroach_poker": {
    "scripts": ["/static/games/cockroach_poker_hints.js?v=2", "/static/games/cockroach_poker.js?v=3"],
    "styles": ["/static/games/cockroach_poker.css?v=3"],
    "markup": "/static/games/cockroach_poker.html?v=3",
    "panel": "cockroachPokerPanel",
    "panelTitle": "Cockroach Poker · 德国蟑螂",
    "header": "showCockroachPokerHeaderActions"
  },
  "rummikub": {
    "scripts": ["/static/games/rummikub.js?v=5"],
    "styles": ["/static/games/rummikub.css?v=5"],
    "markup": "/static/games/rummikub.html?v=5",
    "panel": "rummikubPanel",
    "panelTitle": "Rummikub · 拉密",
    "header": "showRummikubHeaderActions"
  },
  "word_sync": {
    "loadOnStart": true,
    "scripts": ["/static/games/word_sync.js?v=5"],
    "styles": ["/static/games/word_sync.css?v=6"],
    "markup": "/static/games/word_sync.html?v=3_h2",
    "panel": "wordSyncPanel",
    "panelTitle": "同频共词",
    "header": "showWordSyncHeaderActions"
  },
  "pokemon_adventure": {
    "scripts": ["/static/games/pokemon_adventure.js?v=3_h3"],
    "styles": ["/static/games/pokemon_adventure.css?v=3"],
    "markup": "/static/games/pokemon_adventure.html?v=2_h3",
    "panel": "pokemonAdventurePanel",
    "panelTitle": "🔴 宝可梦奇遇",
    "header": "showPokemonAdventureHeaderActions"
  },
  "chromino": {
    "scripts": ["/static/games/chromino.js?v=4_h3"],
    "styles": ["/static/games/chromino.css?v=4"],
    "markup": "/static/games/chromino.html?v=3_h3",
    "panel": "chrominoPanel",
    "panelTitle": "🟥 Chromino",
    "header": "showChrominoHeaderActions"
  },
  "colt_express": {
    "scripts": ["/static/games/colt_express.js?v=2_h3"],
    "styles": ["/static/games/colt_express.css?v=2"],
    "markup": "/static/games/colt_express.html?v=1_h3",
    "panel": "coltExpressPanel",
    "panelTitle": "🚂 柯尔特快车",
    "header": "showColtExpressHeaderActions"
  },
  "dnd_starter_set": {
    "scripts": ["/static/games/dnd_starter_set.js?v=32"],
    "styles": ["/static/games/dnd_starter_set.css?v=29"],
    "markup": "/static/games/dnd_starter_set.html?v=3",
    "panel": "dndStarterSetPanel",
    "panelTitle": "🐉 边陲英雄",
    "header": "showDndStarterSetHeaderActions"
  },
  "mysterum": {
    "scripts": ["/static/games/mysterum.js?v=7"],
    "styles": ["/static/games/mysterum.css?v=1"],
    "markup": "/static/games/mysterum.html?v=1",
    "panel": "mysterumPanel",
    "panelTitle": "🌙 诡秘豪宅",
    "header": "showMysterumHeaderActions"
  },
  "moshimo_yusha": {
    "scripts": ["/static/games/moshimo_yusha.js?v=2_h2"],
    "styles": ["/static/games/moshimo_yusha.css?v=3"],
    "markup": "/static/games/moshimo_yusha.html?v=3_h2",
    "panel": "moshimoYushaPanel",
    "panelTitle": "🗡️ 如果勇者在的话就好了",
    "header": "showMoshimoYushaHeaderActions"
  },
  "the_mind": {
    "scripts": ["/static/games/the_mind.js?v=2_h2"],
    "styles": ["/static/games/the_mind.css?v=4"],
    "markup": "/static/games/the_mind.html?v=2_h2",
    "panel": "theMindPanel",
    "panelTitle": "🧠 心意相通",
    "header": "showTheMindHeaderActions"
  },
  "werewolf": {
    "scripts": ["/static/games/werewolf.js?v=3"],
    "styles": ["/static/games/werewolf.css?v=1"],
    "markup": "/static/games/werewolf.html?v=1",
    "panel": "werewolfPanel",
    "panelTitle": "狼人杀",
    "header": "showWerewolfHeaderActions"
  },
  "avalon": {
    "scripts": ["/static/games/avalon_hints.js?v=1", "/static/games/avalon.js?v=2"],
    "styles": ["/static/games/avalon.css?v=2"],
    "markup": "/static/games/avalon.html?v=1",
    "panel": "avalonPanel",
    "panelTitle": "阿瓦隆",
    "header": "showAvalonHeaderActions"
  },
  "night_of_the_ninja": {
    "scripts": ["/static/games/night_of_the_ninja.js?v=3"],
    "styles": ["/static/games/night_of_the_ninja.css?v=4"],
    "markup": "/static/games/night_of_the_ninja.html?v=1",
    "panel": "nightNinjaPanel",
    "panelTitle": "🌙 忍者杀",
    "header": "showNightNinjaHeaderActions"
  },
  "gloomhaven": {
    "scripts": ["/static/games/gloomhaven.js?v=8"],
    "styles": ["/static/games/gloomhaven.css?v=5"],
    "markup": "/static/games/gloomhaven.html?v=3",
    "panel": "gloomhavenPanel",
    "header": "showGloomhavenHeaderActions"
  },
  "natsumemo": {
    "scripts": ["/static/games/natsumemo.js?v=4"],
    "styles": ["/static/games/natsumemo.css?v=4"],
    "markup": "/static/games/natsumemo.html?v=4",
    "panel": "natsumemoPanel",
    "panelTitle": "🌻 暑假日记",
    "header": "showNatsumemoHeaderActions"
  },
  "exploding_kittens": {
    "scripts": ["/static/games/exploding_kittens.js?v=3"],
    "styles": ["/static/games/exploding_kittens.css?v=3"],
    "markup": "/static/games/exploding_kittens.html?v=2",
    "panel": "explodingKittensPanel",
    "panelTitle": "💥 爆炸猫",
    "header": "showExplodingKittensHeaderActions"
  },
  "muffin_time": {
    "scripts": ["/static/games/muffin_time.js?v=4"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/muffin_time.css?v=4"],
    "markup": "/static/games/muffin_time.html?v=1",
    "panel": "muffinTimePanel",
    "panelTitle": "🧁 吸爆松饼",
    "header": "showMuffinTimeHeaderActions"
  },
  "mall_of_horror": {
    "scripts": ["/static/games/mall_of_horror.js?v=3"],
    "styles": ["/static/games/mall_of_horror.css?v=3"],
    "markup": "/static/games/mall_of_horror.html?v=2",
    "panel": "mallOfHorrorPanel",
    "header": "showMallOfHorrorHeaderActions"
  },
  "the_crew": {
    "scripts": [
      "/static/games/the_crew_help.js?v=1",
      "/static/games/the_crew.js?v=7"
    ],
    "styles": ["/static/games/the_crew.css?v=4"],
    "markup": "/static/games/the_crew.html?v=3",
    "panel": "theCrewPanel",
    "panelTitle": "🧑‍🚀 宇航员",
    "header": "showTheCrewHeaderActions"
  },
  "maskmen": {
    "scripts": ["/static/games/maskmen.js?v=3"],
    "styles": ["/static/games/maskmen.css?v=3"],
    "markup": "/static/games/maskmen.html?v=3",
    "panel": "maskmenPanel",
    "panelTitle": "🎭 面具摔跤手",
    "header": "showMaskmenHeaderActions"
  },
  "startups": {
    "scripts": ["/static/games/startups.js?v=7"],
    "styles": ["/static/games/startups.css?v=8"],
    "markup": "/static/games/startups.html?v=6",
    "panel": "startupsPanel",
    "panelTitle": "Startups",
    "header": "showStartupsHeaderActions"
  },
  "skull_king": {
    "panelTitle": "💀 Skull King",
    "scripts": ["/static/games/skull_king_hints.js?v=3", "/static/games/skull_king.js?v=8"],
    "styles": ["/static/games/skull_king.css?v=8"],
    "markup": "/static/games/skull_king.html?v=7",
    "panel": "skullKingPanel",
    "header": "showSkullKingHeaderActions"
  },
  "mythical_dice": {
    "panelTitle": "🎲 Mythical Dice",
    "scripts": ["/static/games/mythical_dice_hints.js?v=1", "/static/games/mythical_dice.js?v=3"],
    "styles": ["/static/games/mythical_dice.css?v=4"],
    "markup": "/static/games/mythical_dice.html?v=1",
    "panel": "mythicalDicePanel",
    "header": "showMythicalDiceHeaderActions"
  },
  "deception": {
    "panelTitle": "🔎 犯罪现场",
    "scripts": ["/static/games/deception.js?v=8"],
    "styles": ["/static/games/deception.css?v=9"],
    "markup": "/static/games/deception.html?v=6",
    "panel": "deceptionPanel",
    "header": "showDeceptionHeaderActions"
  },
  "mind_the_lines": {
    "scripts": [
      "/static/games/mind_the_lines_help.js?v=1",
      "/static/games/mind_the_lines.js?v=3"
    ],
    "styles": ["/static/games/mind_the_lines.css?v=2"],
    "markup": "/static/games/mind_the_lines.html?v=2",
    "panel": "mindTheLinesPanel",
    "header": "showMindTheLinesHeaderActions"
  },
  "power_grid": {
    "scripts": [
      "/static/games/power_grid_help.js?v=2",
      "/static/games/power_grid.js?v=8"
    ],
    "styles": ["/static/games/power_grid.css?v=7"],
    "markup": "/static/games/power_grid.html?v=4",
    "panel": "powerGridPanel",
    "panelTitle": "⚡ 电力公司",
    "header": "showPowerGridHeaderActions"
  },
  "ticket_to_ride": {
    "scripts": ["/static/games/ticket_to_ride_hints.js?v=2", "/static/games/ticket_to_ride.js?v=16"],
    "styles": ["/static/games/ticket_to_ride.css?v=13"],
    "markup": "/static/games/ticket_to_ride.html?v=8",
    "panel": "ticketToRidePanel",
    "panelTitle": "🚂 铁路环游",
    "header": "showTicketToRideHeaderActions"
  },
  "twelve_rivers": {
    "scripts": ["/static/games/twelve_rivers.js?v=9"],
    "styles": ["/static/games/twelve_rivers.css?v=7"],
    "markup": "/static/games/twelve_rivers.html?v=3",
    "panel": "twelveRiversPanel",
    "panelTitle": "🏞️ 十二河谷",
    "header": "showTwelveRiversHeaderActions"
  },
  "a_feast_for_odin": {
    "scripts": ["/static/games/a_feast_for_odin.js?v=3"],
    "styles": ["/static/games/a_feast_for_odin.css?v=3"],
    "markup": "/static/games/a_feast_for_odin.html?v=2",
    "panel": "odinPanel",
    "panelTitle": "🛡️ 奥丁的盛宴",
    "header": "showOdinHeaderActions"
  },
  "dice_throne": {
    "scripts": [
      "/static/games/dice_throne_help.js?v=1",
      "/static/games/dice_throne.js?v=15"
    ],
    "styles": ["/static/games/dice_throne.css?v=13"],
    "markup": "/static/games/dice_throne.html?v=6",
    "panel": "diceThronePanel",
    "header": "showDiceThroneHeaderActions"
  },
  "no_thanks": {
    "scripts": ["/static/games/no_thanks.js?v=4"],
    "styles": ["/static/games/no_thanks.css?v=4"],
    "markup": "/static/games/no_thanks.html?v=4",
    "panel": "noThanksPanel",
    "panelTitle": "No Thanks!",
    "header": "showNoThanksHeaderActions"
  },
  "dnup": {
    "scripts": ["/static/games/dnup_hints.js?v=1", "/static/games/dnup.js?v=3"],
    "styles": ["/static/games/dnup.css?v=3"],
    "markup": "/static/games/dnup.html?v=2",
    "panel": "dnupPanel",
    "panelTitle": "🔄 dnup",
    "header": "showDnupHeaderActions"
  },
  "turn_the_tide": {
    "scripts": ["/static/games/turn_the_tide.js?v=5"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/turn_the_tide.css?v=7"],
    "markup": "/static/games/turn_the_tide.html?v=2",
    "panel": "turnTheTidePanel",
    "panelTitle": "🌊 洪水警报",
    "header": "showTurnTheTideHeaderActions"
  },
  "moon_adventure": {
    "scripts": ["/static/games/moon_adventure.js?v=6"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/moon_adventure.css?v=5"],
    "markup": "/static/games/moon_adventure.html?v=2",
    "panel": "moonAdventurePanel",
    "panelTitle": "🌕 月面探险 · Moon Adventure",
    "header": "showMoonAdventureHeaderActions"
  },
  "battleship": {
    "scripts": ["/static/games/battleship.js?v=8"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/battleship.css?v=7"],
    "markup": "/static/games/battleship.html?v=2",
    "panel": "battleshipPanel",
    "panelTitle": "🚢 海战棋 · Battleship",
    "header": "showBattleshipHeaderActions"
  },
  "russian_roulette": {
    "scripts": ["/static/games/russian_roulette_hints.js?v=1", "/static/games/russian_roulette.js?v=3"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/russian_roulette.css?v=3"],
    "markup": "/static/games/russian_roulette.html?v=2",
    "panel": "russianRoulettePanel",
    "panelTitle": "🔫 赌命大赛",
    "header": "showRussianRouletteHeaderActions"
  },
  "secret_hitler": {
    "scripts": ["/static/games/secret_hitler.js?v=2"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/secret_hitler.css?v=3"],
    "markup": "/static/games/secret_hitler.html?v=1",
    "panel": "secretHitlerPanel",
    "panelTitle": "揭秘希特勒",
    "header": "showSecretHitlerHeaderActions"
  },
  "just_one": {
    "scripts": ["/static/games/just_one.js?v=3"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/just_one.css?v=4"],
    "markup": "/static/games/just_one.html?v=2",
    "panel": "justOnePanel",
    "panelTitle": "独家暗语 · Just One",
    "header": "showJustOneHeaderActions"
  },
  "cat_sunday": {
    "scripts": ["/static/games/cat_sunday.js?v=8"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/cat_sunday.css?v=5"],
    "markup": "/static/games/cat_sunday.html?v=1",
    "panel": "catSundayPanel",
    "panelTitle": "🐱 喵星人的星期天",
    "header": "showCatSundayHeaderActions"
  },
  "ctrl": {
    "scripts": ["/static/vendor/three.min.js?v=1", "/static/games/ctrl_hints.js?v=2", "/static/games/ctrl.js?v=3"],
    "styles": ["/static/games/ctrl.css?v=3"],
    "markup": "/static/games/ctrl.html?v=3",
    "panel": "ctrlPanel",
    "panelTitle": "🎲 卡卡立方 · Ctrl",
    "header": "showCtrlHeaderActions"
  },
  "orloj": {
    "scripts": [
      "/static/games/orloj_help.js?v=1",
      "/static/games/orloj.js?v=6"
    ],
    "styles": ["/static/games/orloj.css?v=4"],
    "markup": "/static/games/orloj.html?v=1",
    "panel": "orlojPanel",
    "panelTitle": "🕰️ 布拉格天文钟",
    "header": "showOrlojHeaderActions"
  },
  "challengers": {
    "scripts": ["/static/games/challengers.js?v=6_h3"],
    "styles": ["/static/games/challengers.css?v=5"],
    "markup": "/static/games/challengers.html?v=1_h3",
    "panel": "challengersPanel",
    "header": "showChallengersHeaderActions"
  },
  "dune_imperium": {
    "scripts": ["/static/games/dune_imperium.js?v=6_h3"],
    "styles": ["/static/games/dune_imperium.css?v=6"],
    "markup": "/static/games/dune_imperium.html?v=2_h3",
    "panel": "duneImperiumPanel",
    "panelTitle": "🏜️ 沙丘：帝国",
    "header": "showDuneImperiumHeaderActions"
  },
  "hive": {
    "scripts": ["/static/games/hive.js?v=3_h2"],
    "styles": ["/static/games/hive.css?v=4"],
    "markup": "/static/games/hive.html?v=4_h2",
    "panel": "hivePanel",
    "panelTitle": "🐝 昆虫棋",
    "header": "showHiveHeaderActions"
  },
  "cheaty_mages": {
    "scripts": [
      "/static/games/cheaty_mages.js?v=6"
    ],
    "styles": [
      "/static/cheaty_mages.css?v=4"
    ],
    "markup": "/static/games/cheaty_mages.html?v=2",
    "panel": "cheatyMagesPanel",
    "panelTitle": "🧙 诈赌巫师",
    "header": "showCheatyMagesHeaderActions"
  },
  "las_vegas": {
    "scripts": [
      "/static/games/las_vegas_hints.js?v=2",
      "/static/games/las_vegas.js?v=12"
    ],
    "styles": [
      "/static/las_vegas.css?v=10"
    ],
    "markup": "/static/games/las_vegas.html?v=7",
    "panel": "lasVegasPanel",
    "panelTitle": "🎲 拉斯维加斯",
    "header": "showLasVegasHeaderActions"
  },
  "for_sale": {
    "scripts": [
      "/static/games/for_sale.js?v=3"
    ],
    "styles": [
      "/static/for_sale.css?v=3"
    ],
    "panel": "forSalePanel",
    "panelTitle": "🏡 地产达人",
    "header": "showForSaleHeaderActions"
  },
  "blokus": {
    "scripts": [
      "/static/games/blokus_help.js?v=1",
      "/static/games/blokus.js?v=app_v9"
    ],
    "styles": [],
    "panel": "blokusPanel",
    "header": "showBlokusHeaderActions",
    "markup": "/static/games/blokus.html?v=3",
    "styleFragments": "/static/games/blokus.css?v=3"
  },
  "carcassonne": {
    "scripts": [
      "/static/games/carcassonne_help.js?v=1",
      "/static/games/carcassonne.js?v=app_v8"
    ],
    "styles": [],
    "panel": "carcassonnePanel",
    "panelTitle": "🏰 卡卡颂",
    "header": "showCarcassonneHeaderActions",
    "markup": "/static/games/carcassonne.html?v=1",
    "styleFragments": "/static/games/carcassonne.css?v=2"
  },
  "azul": {
    "scripts": [
      "/static/games/azul_help.js?v=1",
      "/static/games/azul.js?v=app_v10"
    ],
    "styles": [],
    "panel": "azulPanel",
    "header": "showAzulHeaderActions",
    "markup": "/static/games/azul.html?v=4",
    "styleFragments": "/static/games/azul.css?v=6"
  },
  "azul_sintra": {
    "scripts": [
      "/static/games/azul_sintra_hints.js?v=1",
      "/static/games/azul_sintra.js?v=4"
    ],
    "styles": ["/static/games/azul_sintra.css?v=5"],
    "markup": "/static/games/azul_sintra.html?v=2",
    "panel": "azulSintraPanel",
    "panelTitle": "💠 琉璃之光",
    "header": "showAzulSintraHeaderActions"
  },
  "azul_summer_pavilion": {
    "scripts": [
      "/static/games/azul_summer_pavilion_hints.js?v=1",
      "/static/games/azul_summer_pavilion.js?v=4"
    ],
    "styles": [
      "/static/games/compact_help.css?v=1",
      "/static/games/azul_summer_pavilion.css?v=4"
    ],
    "markup": "/static/games/azul_summer_pavilion.html?v=1",
    "panel": "azulPavilionPanel",
    "panelTitle": "☀️ 夏日行宫",
    "header": "showAzulPavilionHeaderActions"
  },
  "sagrada": {
    "scripts": [
      "/static/games/sagrada_help.js?v=1",
      "/static/games/sagrada.js?v=6"
    ],
    "styles": ["/static/games/sagrada.css?v=3"],
    "markup": "/static/games/sagrada.html?v=4",
    "panel": "sagradaPanel",
    "header": "showSagradaHeaderActions"
  },
  "draw_guess": {
    "scripts": [
      "/static/games/draw_guess.js?v=app_v5"
    ],
    "styles": [],
    "panel": "drawGuessPanel",
    "markup": "/static/games/draw_guess.html?v=2",
    "styleFragments": "/static/games/draw_guess.css?v=2",
    "header": "showDrawGuessHeaderActions",
    "panelTitle": "🎨 Draw & Guess"
  },
  "cyber_pictures": {
    "scripts": [
      "/static/games/cyber_pictures.js?v=app_v9"
    ],
    "styles": [],
    "panel": "cyberPicturesPanel",
    "panelTitle": "Cyber Pictures",
    "header": "showCyberPicturesHeaderActions",
    "markup": "/static/games/cyber_pictures.html?v=5",
    "styleFragments": "/static/games/cyber_pictures.css?v=6"
  },
  "blitz_sketch": {
    "scripts": [
      "/static/games/blitz_sketch.js?v=app_v4_h1"
    ],
    "styles": [],
    "panel": "blitzSketchPanel",
    "markup": "/static/games/blitz_sketch.html?v=1_h1",
    "styleFragments": "/static/games/blitz_sketch.css?v=1"
  },
  "fake_artist": {
    "scripts": [
      "/static/games/fake_artist_help.js?v=1",
      "/static/games/fake_artist.js?v=app_v6"
    ],
    "styles": [],
    "panel": "fakeArtistPanel",
    "header": "showFakeArtistHeaderActions",
    "markup": "/static/games/fake_artist.html?v=1",
    "styleFragments": "/static/games/fake_artist.css?v=1"
  },
  "things_in_rings": {
    "scripts": [
      "/static/games/things_in_rings_help.js?v=6",
      "/static/games/things_in_rings.js?v=app_v12"
    ],
    "styles": [],
    "panel": "thingsInRingsPanel",
    "header": "showThingsInRingsHeaderActions",
    "markup": "/static/games/things_in_rings.html?v=6",
    "styleFragments": "/static/games/things_in_rings.css?v=5"
  },
  "impression_flower": {
    "scripts": [
      "/static/games/impression_flower_hints.js?v=1",
      "/static/games/impression_flower.js?v=app_v5"
    ],
    "styles": [],
    "panel": "impressionFlowerPanel",
    "panelTitle": "🌸 印象花语",
    "header": "showImpressionFlowerHeaderActions",
    "markup": "/static/games/impression_flower.html?v=2",
    "styleFragments": "/static/games/impression_flower.css?v=2"
  },
  "gizmos": {
    "scripts": [
      "/static/games/gizmos.js?v=app_v6"
    ],
    "styles": [],
    "panel": "gizmosPanel",
    "panelTitle": "⚙️ Gizmos",
    "header": "showGizmosHeaderActions",
    "markup": "/static/games/gizmos.html?v=2",
    "styleFragments": "/static/games/gizmos.css?v=3"
  },
  "century_spice_road": {
    "scripts": [
      "/static/games/century_spice_road_help.js?v=1",
      "/static/games/century_spice_road.js?v=app_v9"
    ],
    "styles": [],
    "panel": "centurySpiceRoadPanel",
    "panelTitle": "🌶️ 香料之路",
    "header": "showCenturyHeaderActions",
    "markup": "/static/games/century_spice_road.html?v=2",
    "styleFragments": "/static/games/century_spice_road.css?v=3"
  },
  "splendor": {
    "scripts": [
      "/static/games/splendor.js?v=app_v5"
    ],
    "styles": [],
    "panel": "splendorPanel",
    "panelTitle": "💎 Splendor",
    "header": "showSplendorHeaderActions",
    "markup": "/static/games/splendor.html?v=2",
    "styleFragments": "/static/games/splendor.css?v=1"
  },
  "splendor_pokemon": {
    "scripts": [
      "/static/games/splendor_pokemon.js?v=app_v8"
    ],
    "styles": [],
    "panel": "pokemonSplendorPanel",
    "panelTitle": "💎 璀璨宝石：宝可梦",
    "header": "showPokemonSplendorHeaderActions",
    "markup": "/static/games/splendor_pokemon.html?v=3",
    "styleFragments": "/static/games/splendor_pokemon.css?v=4"
  },
  "project_l": {
    "scripts": [
      "/static/games/project_l.js?v=app_v5_h3"
    ],
    "styles": [],
    "panel": "projectLPanel",
    "panelTitle": "Project L",
    "header": "showProjectLHeaderActions",
    "markup": "/static/games/project_l.html?v=2_h3",
    "styleFragments": "/static/games/project_l.css?v=2"
  },
  "decrypto": {
    "scripts": [
      "/static/games/decrypto_help.js?v=1",
      "/static/games/decrypto.js?v=app_v16"
    ],
    "styles": [],
    "panel": "decryptoPanel",
    "panelTitle": "Decrypto",
    "header": "showDecryptoHeaderActions",
    "markup": "/static/games/decrypto.html?v=5",
    "styleFragments": "/static/games/decrypto.css?v=8"
  },
  "wavelength": {
    "scripts": [
      "/static/games/wavelength_help.js?v=1",
      "/static/games/wavelength.js?v=app_v8"
    ],
    "styles": [],
    "panel": "wavelengthPanel",
    "header": "showWavelengthHeaderActions",
    "markup": "/static/games/wavelength.html?v=3",
    "styleFragments": "/static/games/wavelength.css?v=5"
  },
  "dumb_questions": {
    "scripts": [
      "/static/games/dumb_questions.js?v=7"
    ],
    "styles": [],
    "panel": "dumbQuestionsPanel",
    "panelTitle": "问非所答",
    "header": "showDumbQuestionsHeaderActions",
    "markup": "/static/games/dumb_questions.html?v=2",
    "styleFragments": "/static/games/dumb_questions.css?v=5"
  },
  "nine_upper": {
    "scripts": [
      "/static/games/nine_upper_help.js?v=2",
      "/static/games/nine_upper.js?v=app_v5"
    ],
    "styles": [],
    "panel": "nineUpperPanel",
    "header": "showNineUpperHeaderActions",
    "markup": "/static/games/nine_upper.html?v=2",
    "styleFragments": "/static/games/nine_upper.css?v=2"
  },
  "word_decode": {
    "scripts": [
      "/static/games/word_decode_help.js?v=1",
      "/static/games/word_decode.js?v=app_v6"
    ],
    "styles": [],
    "panel": "wordDecodePanel",
    "header": "showWordDecodeHeaderActions",
    "markup": "/static/games/word_decode.html?v=1",
    "styleFragments": "/static/games/word_decode.css?v=1"
  },
  "trekking_history": {
    "scripts": [
      "/static/games/trekking_history_help.js?v=1",
      "/static/games/trekking.js?v=app_v5"
    ],
    "styles": [],
    "panel": "trekkingPanel",
    "header": "showTrekkingHeaderActions",
    "markup": "/static/games/trekking_history.html?v=1",
    "styleFragments": "/static/games/trekking_history.css?v=1"
  },
  "aidixit": {
    "scripts": [
      "/static/games/aidixit.js?v=app_v4_h13"
    ],
    "styles": [
      "/static/games/aidixit.css?v=11"
    ],
    "panel": "aidixitPanel",
    "panelTitle": "🖼️ AI 画物语",
    "header": "showAidixitHeaderActions",
    "markup": "/static/games/aidixit.html?v=2_h6"
  },
  "hanabi": {
    "scripts": [
      "/static/games/hanabi_hints.js?v=1",
      "/static/games/hanabi.js?v=app_v5_h5"
    ],
    "styles": [],
    "panel": "hanabiPanel",
    "panelTitle": "🎆 花火 · Hanabi",
    "header": "showHanabiHeaderActions",
    "markup": "/static/games/hanabi.html?v=3_h5",
    "styleFragments": "/static/games/hanabi.css?v=4"
  },
  "the_gang": {
    "scripts": [
      "/static/games/the_gang_help.js?v=1",
      "/static/games/gang.js?v=app_v6"
    ],
    "styles": [],
    "panel": "theGangPanel",
    "header": "showGangHeaderActions",
    "markup": "/static/games/the_gang.html?v=3",
    "styleFragments": "/static/games/the_gang.css?v=4"
  },
  "cat_in_box": {
    "scripts": [
      "/static/games/cat_in_box_help.js?v=1",
      "/static/games/cat_in_box.js?v=app_v6"
    ],
    "styles": [],
    "panel": "catInBoxPanel",
    "header": "showCatInBoxHeaderActions",
    "markup": "/static/games/cat_in_box.html?v=1",
    "styleFragments": "/static/games/cat_in_box.css?v=1"
  },
  "point_salad": {
    "scripts": [
      "/static/games/point_salad_help.js?v=1",
      "/static/games/point_salad.js?v=app_v6"
    ],
    "styles": [],
    "panel": "pointSaladPanel",
    "header": "showPointSaladHeaderActions",
    "markup": "/static/games/point_salad.html?v=2",
    "styleFragments": "/static/games/point_salad.css?v=2"
  },
  "forest_shuffle": {
    "scripts": [
      "/static/games/forest_shuffle_help.js?v=2",
      "/static/games/forest_shuffle_data.js?v=1",
      "/static/games/forest_shuffle.js?v=5"
    ],
    "styles": [],
    "panel": "forestShufflePanel",
    "header": "showForestShuffleHeaderActions",
    "markup": "/static/games/forest_shuffle.html?v=3",
    "styleFragments": "/static/games/forest_shuffle.css?v=6"
  },
  "patchwork": {
    "scripts": [
      "/static/games/patchwork.js?v=app_v9"
    ],
    "styles": [],
    "panel": "patchworkPanel",
    "panelTitle": "Patchwork · 拼布艺术",
    "header": "showPatchworkHeaderActions",
    "markup": "/static/games/patchwork.html?v=3",
    "styleFragments": "/static/games/patchwork.css?v=3"
  },
  "isle_of_skye": {
    "scripts": [
      "/static/games/isle_of_skye_help.js?v=1",
      "/static/games/isle_of_skye.js?v=app_v7"
    ],
    "styles": [],
    "panel": "skyePanel",
    "header": "showSkyeHeaderActions",
    "markup": "/static/games/isle_of_skye.html?v=1",
    "styleFragments": "/static/games/isle_of_skye.css?v=1"
  },
  "six_nimmt": {
    "scripts": [
      "/static/games/six_nimmt_help.js?v=1",
      "/static/games/six_nimmt.js?v=app_v8"
    ],
    "styles": [],
    "panel": "sixNimmtPanel",
    "panelTitle": "6 nimmt! · 谁是牛头王",
    "header": "showSixNimmtHeaderActions",
    "markup": "/static/games/six_nimmt.html?v=3",
    "styleFragments": "/static/games/six_nimmt.css?v=3"
  },
  "skull": {
    "panelTitle": "💀 Skull",
    "scripts": [
      "/static/games/skull.js?v=app_v5_h2"
    ],
    "styles": [],
    "panel": "skullPanel",
    "header": "showSkullHeaderActions",
    "markup": "/static/games/skull.html?v=2_h2"
  },
  "rebel_princess": {
    "scripts": [
      "/static/games/rebel_princess_help.js?v=1",
      "/static/games/rebel_princess_hints.js?v=2",
      "/static/games/rebel_princess.js?v=app_v8"
    ],
    "styles": [
      "/static/rebel_princess.css?v=6"
    ],
    "panel": "rebelPrincessPanel",
    "panelTitle": "👑 Rebel Princess",
    "header": "showRebelPrincessHeaderActions",
    "markup": "/static/games/rebel_princess.html?v=2"
  },
  "guandan": {
    "scripts": [
      "/static/games/guandan_help.js?v=4",
      "/static/games/guandan.js?v=app_v26"
    ],
    "styles": [],
    "panel": "guandanPanel",
    "panelTitle": "🃏 掼蛋",
    "header": "showGuandanHeaderActions",
    "markup": "/static/games/guandan.html?v=6",
    "styleFragments": "/static/games/guandan.css?v=10"
  },
  "cabo": {
    "panelTitle": "🃏 Cabo",
    "scripts": [
      "/static/games/cabo.js?v=app_v9_h2"
    ],
    "styles": [],
    "panel": "caboPanel",
    "header": "showCaboHeaderActions",
    "markup": "/static/games/cabo.html?v=3",
    "styleFragments": "/static/games/cabo.css?v=2"
  },
  "flip7": {
    "scripts": [
      "/static/games/flip7.js?v=app_v6"
    ],
    "styles": [],
    "panel": "flip7Panel",
    "panelTitle": "Flip 7",
    "header": "showFlip7HeaderActions",
    "markup": "/static/games/flip7.html?v=2",
    "styleFragments": "/static/games/flip7.css?v=3"
  },
  "hot_streak": {
    "scripts": [
      "/static/games/hot_streak.js?v=app_v9"
    ],
    "styles": [],
    "panel": "hotStreakPanel",
    "panelTitle": "🔥 Hot Streak",
    "header": "showHotStreakHeaderActions",
    "markup": "/static/games/hot_streak.html?v=6",
    "styleFragments": "/static/games/hot_streak.css?v=8"
  },
  "acquire": {
    "scripts": [
      "/static/games/acquire.js?v=app_v4"
    ],
    "styles": [],
    "panel": "acquirePanel",
    "panelTitle": "Acquire",
    "header": "showAcquireHeaderActions",
    "markup": "/static/games/acquire.html?v=4",
    "styleFragments": "/static/games/acquire.css?v=4"
  },
  "abraca_what": {
    "scripts": [
      "/static/games/abraca_what_help.js?v=1",
      "/static/games/abraca_what.js?v=app_v7"
    ],
    "styles": [],
    "panel": "abracaPanel",
    "panelTitle": "Abraca What",
    "header": "showAbracaHeaderActions",
    "markup": "/static/games/abraca_what.html?v=4",
    "styleFragments": "/static/games/abraca_what.css?v=4"
  },
  "fang_niao": {
    "scripts": [
      "/static/games/fang_niao_hints.js?v=1",
      "/static/games/fang_niao.js?v=app_v8"
    ],
    "styles": [],
    "panel": "fangNiaoPanel",
    "panelTitle": "方鸟",
    "header": "showFangNiaoHeaderActions",
    "markup": "/static/games/fang_niao.html?v=2",
    "styleFragments": "/static/games/fang_niao.css?v=3"
  },
  "perfect_mismatch": {
    "scripts": [
      "/static/games/perfect_mismatch.js?v=app_v6"
    ],
    "styles": [],
    "panel": "mismatchPanel",
    "panelTitle": "🎯 绝妙误解 · Perfect Mismatch",
    "header": "showMismatchHeaderActions",
    "markup": "/static/games/perfect_mismatch.html?v=3",
    "styleFragments": "/static/games/perfect_mismatch.css?v=4"
  },
  "compress": {
    "scripts": [
      "/static/games/compress.js?v=1_h3"
    ],
    "styles": [],
    "panel": "compressPanel",
    "header": "showCompressHeaderActions",
    "markup": "/static/games/compress.html?v=1_h3",
    "styleFragments": "/static/games/compress.css?v=1"
  },
  "bubble_shooter": {
    "scripts": [
      "/static/games/bubble_shooter.js?v=12"
    ],
    "styles": ["/static/games/bubble_shooter.css?v=11"],
    "panel": "bubbleShooterPanel",
    "panelTitle": "Bubble Shooter",
    "header": "showBubbleShooterHeaderActions",
    "markup": "/static/games/bubble_shooter.html?v=8"
  },
  "coyote": {
    "scripts": [
      "/static/games/coyote.js?v=2"
    ],
    "styles": [],
    "panel": "coyotePanel",
    "panelTitle": "Coyote",
    "header": "showCoyoteHeaderActions",
    "markup": "/static/games/coyote.html?v=2",
    "styleFragments": "/static/games/coyote.css?v=2"
  },
  "in_a_grove": {
    "scripts": [
      "/static/games/in_a_grove.js?v=app_v9"
    ],
    "styles": [],
    "panel": "inAGrovePanel",
    "panelTitle": "🎋 竹林之中",
    "header": "showInAGroveHeaderActions",
    "markup": "/static/games/in_a_grove.html?v=4",
    "styleFragments": "/static/games/in_a_grove.css?v=7"
  },
  "citadels": {
    "scripts": [
      "/static/games/citadels.js?v=app_v9"
    ],
    "styles": [],
    "panel": "citadelsPanel",
    "panelTitle": "👑 Citadels",
    "header": "showCitadelsHeaderActions",
    "markup": "/static/games/citadels.html?v=3",
    "styleFragments": "/static/games/citadels.css?v=3"
  },
  "tagiron": {
    "scripts": [
      "/static/games/tagiron_help.js?v=1",
      "/static/games/tagiron.js?v=app_v6"
    ],
    "styles": [],
    "panel": "tagironPanel",
    "header": "showTagironHeaderActions",
    "markup": "/static/games/tagiron.html?v=1",
    "styleFragments": "/static/games/tagiron.css?v=1"
  },
  "davinci_code": {
    "scripts": [
      "/static/games/davinci_code_help.js?v=1",
      "/static/games/davinci_code.js?v=app_v6"
    ],
    "styles": [],
    "panel": "davinciCodePanel",
    "panelTitle": "🔐 Da Vinci Code",
    "header": "showDaVinciCodeHeaderActions",
    "markup": "/static/games/davinci_code.html?v=2",
    "styleFragments": "/static/games/davinci_code.css?v=2"
  },
  "lost_code": {
    "scripts": [
      "/static/games/lost_code_help.js?v=1",
      "/static/games/lost_code.js?v=app_v6"
    ],
    "styles": [],
    "panel": "lostCodePanel",
    "header": "showLostCodeHeaderActions",
    "markup": "/static/games/lost_code.html?v=2",
    "styleFragments": "/static/games/lost_code.css?v=2"
  },
  "criminal_dance": {
    "scripts": [
      "/static/games/criminal_dance.js?v=app_v7"
    ],
    "styles": [
      "/static/criminal_dance.css?v=3"
    ],
    "panel": "criminalDancePanel",
    "panelTitle": "🕵️ 犯人在跳舞",
    "header": "showCriminalDanceHeaderActions",
    "markup": "/static/games/criminal_dance.html?v=4",
    "styleFragments": "/static/games/criminal_dance.css?v=1"
  },
  "turing_machine": {
    "scripts": [
      "/static/games/turing_machine.js?v=app_v7"
    ],
    "styles": [],
    "panel": "turingMachinePanel",
    "panelTitle": "Turing Machine",
    "header": "showTuringMachineHeaderActions",
    "markup": "/static/games/turing_machine.html?v=2",
    "styleFragments": "/static/games/turing_machine.css?v=2"
  },
  "harmonies": {
    "scripts": ["/static/games/harmonies_hints.js?v=3", "/static/games/harmonies.js?v=5"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/harmonies.css?v=5"],
    "markup": "/static/games/harmonies.html?v=4",
    "panel": "harmoniesPanel",
    "panelTitle": "自然和弦 · Harmonies",
    "header": "showHarmoniesHeaderActions"
  },
  "pergola": {
    "scripts": ["/static/games/pergola_hints.js?v=2", "/static/games/pergola.js?v=6"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/pergola.css?v=7"],
    "markup": "/static/games/pergola.html?v=3",
    "panel": "pergolaPanel",
    "panelTitle": "闲庭花语 · Pergola",
    "header": "showPergolaHeaderActions"
  },
  "cascadia": {
    "scripts": ["/static/games/cascadia.js?v=7"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/cascadia.css?v=3"],
    "markup": "/static/games/cascadia.html?v=1",
    "panel": "cascadiaPanel",
    "panelTitle": "卡斯卡迪亚 · Cascadia",
    "header": "showCascadiaHeaderActions"
  },
  "kumata": {
    "scripts": [
      "/static/games/kumata.js?v=5"
    ],
    "styles": [
      "/static/games/kumata.css?v=7"
    ],
    "panel": "kumataPanel",
    "panelTitle": "🌴 库玛搭搭 · Kumata",
    "header": "showKumataHeaderActions",
    "markup": "/static/games/kumata.html?v=3"
  },
  "kronologic": {
    "scripts": [
      "/static/games/kronologic_help.js?v=1",
      "/static/games/kronologic.js?v=app_v6"
    ],
    "styles": [],
    "panel": "kronologicPanel",
    "panelTitle": "🕰️ 时空神探",
    "header": "showKronologicHeaderActions",
    "markup": "/static/games/kronologic.html?v=2",
    "styleFragments": "/static/games/kronologic.css?v=3"
  },
  "halli_galli": {
    "scripts": [
      "/static/games/halli_galli.js?v=app_v4_h1"
    ],
    "styles": [],
    "panel": "halliPanel",
    "markup": "/static/games/halli_galli.html?v=1_h1",
    "styleFragments": "/static/games/halli_galli.css?v=1"
  },
  "texas_holdem": {
    "scripts": [
      "/static/games/texas_holdem.js?v=app_v7"
    ],
    "styles": [],
    "panel": "texasHoldemPanel",
    "markup": "/static/games/texas_holdem.html?v=2",
    "styleFragments": "/static/games/texas_holdem.css?v=2",
    "header": "showTexasHoldemHeaderActions"
  },
  "yahtzee": {
    "scripts": [
      "/static/games/yahtzee_help.js?v=1",
      "/static/games/yahtzee.js?v=app_v8"
    ],
    "styles": [],
    "panel": "yahtzeePanel",
    "markup": "/static/games/yahtzee.html?v=3",
    "styleFragments": "/static/games/yahtzee.css?v=3",
    "header": "showYahtzeeHeaderActions"
  },
  "istanbul": {
    "scripts": [
      "/static/games/istanbul_help.js?v=2",
      "/static/games/istanbul_hints.js?v=1",
      "/static/games/istanbul.js?v=5"
    ],
    "styles": [
      "/static/istanbul.css?v=2"
    ],
    "panel": "istanbulPanel",
    "header": "showIstanbulHeaderActions",
    "markup": "/static/games/istanbul.html?v=1",
    "styleFragments": "/static/games/istanbul.css?v=1"
  },
  "gold_rush": {
    "panelTitle": "Gold Rush",
    "scripts": [
      "/static/games/gold_rush_help.js?v=2",
      "/static/games/gold_rush_hints.js?v=2",
      "/static/games/gold_rush.js?v=app_v9"
    ],
    "styles": [],
    "panel": "goldRushPanel",
    "header": "showGoldRushHeaderActions",
    "markup": "/static/games/gold_rush.html?v=2",
    "styleFragments": "/static/games/gold_rush.css?v=4"
  },
  "age_of_war": {
    "panelTitle": "Age of War",
    "scripts": [
      "/static/games/age_of_war.js?v=app_v8"
    ],
    "styles": [],
    "panel": "ageOfWarPanel",
    "header": "showAgeOfWarHeaderActions",
    "markup": "/static/games/age_of_war.html?v=4",
    "styleFragments": "/static/games/age_of_war.css?v=5"
  },
  "wandering_towers": {
    "scripts": [
      "/static/games/wandering_towers_help.js?v=1",
      "/static/games/wandering_towers.js?v=app_v11"
    ],
    "styles": [],
    "panel": "wanderingTowersPanel",
    "panelTitle": "🧙 巫师飞塔",
    "header": "showWanderingTowersHeaderActions",
    "markup": "/static/games/wandering_towers.html?v=1",
    "styleFragments": "/static/games/wandering_towers.css?v=2"
  },
  "incan_gold": {
    "scripts": [
      "/static/games/incan_gold.js?v=app_v6"
    ],
    "styles": [],
    "panel": "incanGoldPanel",
    "panelTitle": "🏺 印加宝藏",
    "header": "showIncanGoldHeaderActions",
    "markup": "/static/games/incan_gold.html?v=3",
    "styleFragments": "/static/games/incan_gold.css?v=3"
  },
  "celestia": {
    "scripts": [
      "/static/games/celestia.js?v=app_v3"
    ],
    "styles": [],
    "panel": "celestiaPanel",
    "header": "showCelestiaHeaderActions",
    "markup": "/static/games/celestia.html?v=2",
    "styleFragments": "/static/games/celestia.css?v=2"
  },
  "manila": {
    "scripts": [
      "/static/games/manila_help.js?v=1",
      "/static/games/manila.js?v=app_v10"
    ],
    "styles": [],
    "panel": "manilaPanel",
    "panelTitle": "Manila · 马尼拉",
    "header": "showManilaHeaderActions",
    "markup": "/static/games/manila.html?v=2",
    "styleFragments": "/static/games/manila.css?v=4"
  },
  "kobayakawa": {
    "scripts": [
      "/static/games/kobayakawa.js?v=app_v6"
    ],
    "styles": [],
    "panel": "kobayakawaPanel",
    "header": "showKobayakawaHeaderActions",
    "panelTitle": "Kobayakawa",
    "markup": "/static/games/kobayakawa.html?v=3",
    "styleFragments": "/static/games/kobayakawa.css?v=3"
  },
  "high_society": {
    "scripts": [
      "/static/games/high_society.js?v=2"
    ],
    "styles": [],
    "panel": "highSocietyPanel",
    "panelTitle": "High Society",
    "header": "showHighSocietyHeaderActions",
    "markup": "/static/games/high_society.html?v=2",
    "styleFragments": "/static/games/high_society.css?v=2"
  },
  "poison": {
    "scripts": [
      "/static/games/poison_help.js?v=1",
      "/static/games/poison.js?v=app_v3"
    ],
    "styles": [],
    "panel": "poisonPanel",
    "panelTitle": "☠️ 毒药",
    "header": "showPoisonHeaderActions",
    "markup": "/static/games/poison.html?v=3",
    "styleFragments": "/static/games/poison.css?v=4"
  },
  "bohnanza_dice": {
    "scripts": [
      "/static/games/bohnanza_dice.js?v=app_v9"
    ],
    "styles": [],
    "panel": "bohnanzaDicePanel",
    "panelTitle": "🌱 种豆：骰子游戏",
    "header": "showBohnanzaDiceHeaderActions",
    "markup": "/static/games/bohnanza_dice.html?v=4",
    "styleFragments": "/static/games/bohnanza_dice.css?v=4"
  },
  "emerald_skulls": {
    "scripts": [
      "/static/games/emerald_skulls_help.js?v=2",
      "/static/games/emerald_skulls_hints.js?v=2",
      "/static/games/emerald_skulls.js?v=app_v12"
    ],
    "styles": [],
    "panel": "emeraldSkullsPanel",
    "header": "showEmeraldSkullsHeaderActions",
    "markup": "/static/games/emerald_skulls.html?v=4",
    "styleFragments": "/static/games/emerald_skulls.css?v=4"
  },
  "wriggle_roulette": {
    "scripts": [
      "/static/games/wriggle_roulette_help.js?v=1",
      "/static/games/wriggle_roulette.js?v=app_v2"
    ],
    "styles": [],
    "panel": "wriggleRoulettePanel",
    "panelTitle": "🌙 鳗载而归",
    "header": "showWriggleRouletteHeaderActions",
    "markup": "/static/games/wriggle_roulette.html?v=2",
    "styleFragments": "/static/games/wriggle_roulette.css?v=2"
  },
  "catan": {
    "loadOnStart": true,
    "scripts": [
      "/static/games/catan_hints.js?v=2",
      "/static/games/catan.js?v=2"
    ],
    "styles": [
      "/static/games/catan.css?v=3"
    ],
    "markup": "/static/games/catan.html?v=2",
    "panel": "catanPanel",
    "panelTitle": "🏝️ 卡坦岛",
    "header": "showCatanHeaderActions"
  },
  "catan_starfarers": {
    "scripts": [
      "/static/games/catan_starfarers_help.js?v=2",
      "/static/games/catan_starfarers.js?v=app_v8"
    ],
    "styles": [
      "/static/catan_starfarers.css?v=app_v6"
    ],
    "panel": "catanStarfarersPanel",
    "panelTitle": "🪐 星际卡坦",
    "header": "showCatanStarfarersHeaderActions",
    "markup": "/static/games/catan_starfarers.html?v=3"
  },
  "take_time": {
    "scripts": [
      "/static/games/take_time_hints.js?v=1",
      "/static/games/take_time.js?v=7"
    ],
    "styles": [
      "/static/games/compact_help.css?v=1",
      "/static/take_time.css?v=7"
    ],
    "panel": "takeTimePanel",
    "panelTitle": "⏳ 时序谜局",
    "header": "showTakeTimeHeaderActions",
    "markup": "/static/games/take_time.html?v=3"
  },
  "eternal_decks": {
    "scripts": [
      "/static/games/eternal_decks.js?v=4_h3"
    ],
    "styles": [
      "/static/eternal_decks.css?v=4"
    ],
    "panel": "eternalDecksPanel",
    "panelTitle": "♾️ 永恒牌",
    "header": "showEternalDecksHeaderActions",
    "markup": "/static/games/eternal_decks.html?v=2_h2"
  },
  "grand_austria_hotel": {
    "scripts": ["/static/games/grand_austria_hotel.js?v=5"],
    "styles": ["/static/games/grand_austria_hotel.css?v=5"],
    "panel": "grandAustriaPanel",
    "panelTitle": "🏨 奥地利大饭店",
    "header": "showGrandAustriaHeaderActions",
    "markup": "/static/games/grand_austria_hotel.html?v=2"
  },
  "ponzi_scheme": {
    "scripts": [
      "/static/games/ponzi_scheme.js?v=5"
    ],
    "styles": [
      "/static/ponzi_scheme.css?v=5"
    ],
    "panel": "ponziSchemePanel",
    "panelTitle": "🏦 庞氏骗局",
    "header": "showPonziSchemeHeaderActions",
    "markup": "/static/games/ponzi_scheme.html?v=1_h2"
  },
  "red_doors": {
    "scripts": [
      "/static/games/red_doors.js?v=4"
    ],
    "styles": [
      "/static/red_doors.css?v=3"
    ],
    "panel": "redDoorsPanel",
    "header": "showRedDoorsHeaderActions",
    "markup": "/static/games/red_doors.html?v=1"
  },
  "cryptid": {
    "scripts": [
      "/static/games/cryptid.js?v=6_h3"
    ],
    "styles": [
      "/static/cryptid.css?v=5"
    ],
    "panel": "cryptidPanel",
    "panelTitle": "🔎 诡影寻踪",
    "header": "showCryptidHeaderActions",
    "markup": "/static/games/cryptid.html?v=1_h3"
  },
  "witch_cauldron": {
    "scripts": [
      "/static/games/witch_cauldron.js?v=4"
    ],
    "styles": [
      "/static/games/witch_cauldron.css?v=3"
    ],
    "panel": "witchCauldronPanel",
    "panelTitle": "🫕 女巫坩埚",
    "header": "showWitchCauldronHeaderActions"
  },
  "boomerang_australia": {
    "scripts": [
      "/static/games/boomerang_australia.js?v=6"
    ],
    "styles": [
      "/static/boomerang_australia.css?v=4"
    ],
    "panel": "boomerangAustraliaPanel",
    "markup": "/static/games/boomerang_australia.html?v=1",
    "panelTitle": "🪃 世界巡游 · 澳洲",
    "header": "showBoomerangAustraliaHeaderActions"
  },
  "spirit_island": {
    "scripts": [
      "/static/games/spirit_island_help.js?v=1",
      "/static/games/spirit_island_map.js?v=1",
      "/static/games/spirit_island_navigation.js?v=1",
      "/static/games/spirit_island.js?v=5"
    ],
    "styles": [
      "/static/spirit_island.css?v=3"
    ],
    "panel": "spiritIslandPanel",
    "panelTitle": "🏝️ 灵迹岛",
    "header": "showSpiritIslandHeaderActions"
  },
  "terra_nova": {
    "scripts": [
      "/static/games/terra_nova_help.js?v=2",
      "/static/games/terra_nova_rules.js?v=1",
      "/static/games/terra_nova.js?v=5"
    ],
    "styles": [
      "/static/games/terra_nova.css?v=5"
    ],
    "markup": "/static/games/terra_nova.html?v=2",
    "panel": "terraNovaPanel",
    "panelTitle": "🌄 神秘小地",
    "header": "showTerraNovaHeaderActions"
  },
  "bomb_busters": {
    "scripts": [
      "/static/games/bomb_busters_campaign.js?v=4",
      "/static/games/bomb_busters_mission_picker.js?v=1",
      "/static/games/bomb_busters_effects.js?v=1",
      "/static/games/bomb_busters.js?v=app_v12"
    ],
    "styles": [],
    "panel": "bombBustersPanel",
    "panelTitle": "💣 炸弹克星",
    "header": "showBombBustersHeaderActions",
    "markup": "/static/games/bomb_busters.html?v=9",
    "styleFragments": "/static/games/bomb_busters.css?v=11"
  },
  "felix": {
    "scripts": [
      "/static/games/felix.js?v=app_v2_h3"
    ],
    "styles": [],
    "panel": "felixPanel",
    "panelTitle": "🐱 Felix: The Cat in the Sack",
    "header": "showFelixHeaderActions",
    "markup": "/static/games/felix.html?v=2_h3",
    "styleFragments": "/static/games/felix.css?v=2"
  },
  "tacta": {
    "scripts": [
      "/static/games/tacta.js?v=app_v12"
    ],
    "styles": [],
    "panel": "tactaPanel",
    "panelTitle": "TACTA · 塔克塔",
    "header": "showTactaHeaderActions",
    "markup": "/static/games/tacta.html?v=4",
    "styleFragments": "/static/games/tacta.css?v=6"
  },
  "subtext": {
    "panelTitle": "Subtext",
    "scripts": [
      "/static/games/subtext.js?v=app_v3"
    ],
    "styles": [],
    "panel": "subtextPanel",
    "header": "showSubtextHeaderActions",
    "markup": "/static/games/subtext.html?v=4",
    "styleFragments": "/static/games/subtext.css?v=3"
  },
  "tucano": {
    "panelTitle": "🌴 Tucano",
    "scripts": [
      "/static/games/tucano_help.js?v=1",
      "/static/games/tucano.js?v=app_v14"
    ],
    "styles": [
      "/static/tucano.css?v=app_v12"
    ],
    "panel": "tucanoPanel",
    "header": "showTucanoHeaderActions",
    "markup": "/static/games/tucano.html?v=9"
  },
  "witchs_brew": {
    "scripts": [
      "/static/games/witchs_brew.js?v=app_v4"
    ],
    "styles": [],
    "panel": "witchsBrewPanel",
    "panelTitle": "🧪 女巫的佳酿",
    "header": "showWitchsBrewHeaderActions",
    "markup": "/static/games/witchs_brew.html?v=2",
    "styleFragments": "/static/games/witchs_brew.css?v=4"
  },
  "ra": {
    "scripts": [
      "/static/games/ra_help.js?v=2",
      "/static/games/ra.js?v=app_v9"
    ],
    "styles": [],
    "panel": "raPanel",
    "header": "showRaHeaderActions",
    "markup": "/static/games/ra.html?v=2",
    "styleFragments": "/static/games/ra.css?v=2"
  },
  "scout": {
    "scripts": [
      "/static/games/scout.js?v=app_v6"
    ],
    "styles": [],
    "panel": "scoutPanel",
    "panelTitle": "🎪 Scout",
    "header": "showScoutHeaderActions",
    "markup": "/static/games/scout.html?v=3",
    "styleFragments": "/static/games/scout.css?v=3"
  },
  "ark_nova": {
    "scripts": [
      "/static/games/ark_nova_help.js?v=2",
      "/static/games/ark_nova.js?v=app_v27"
    ],
    "styles": [
      "/static/ark_nova.css?v=app_v23"
    ],
    "panel": "arkNovaPanel",
    "header": "showArkNovaHeaderActions",
    "markup": "/static/games/ark_nova.html?v=1"
  },
  "gaia_project": {
    "markup": "/static/games/gaia_project.html?v=2",
    "scripts": [
      "/static/games/gaia_project_help.js?v=8",
      "/static/games/gaia_project.js?v=gaia_v32"
    ],
    "styles": [
      "/static/gaia_project.css?v=gaia_v28"
    ],
    "panel": "gaiaProjectPanel",
    "panelTitle": "🌌 盖亚计划",
    "header": "showGaiaProjectHeaderActions"
  },
  "castles_of_burgundy": {
    "scripts": [
      "/static/games/castles_of_burgundy_hints.js?v=3",
      "/static/games/castles_of_burgundy.js?v=9"
    ],
    "styles": [
      "/static/castles_of_burgundy.css?v=9"
    ],
    "markup": "/static/games/castles_of_burgundy.html?v=4",
    "panel": "burgundyPanel",
    "panelTitle": "🏰 勃艮第城堡",
    "header": "showBurgundyHeaderActions"
  },
  "love_letter": {
    "scripts": [
      "/static/games/love_letter.js?v=3"
    ],
    "styles": [
      "/static/love_letter.css?v=2"
    ],
    "panel": "loveLetterPanel",
    "panelTitle": "💌 情书",
    "header": "showLoveLetterHeaderActions"
  },
  "semantic_guess": {
    "scripts": [
      "/static/games/semantic_guess_help.js?v=1",
      "/static/games/semantic_guess.js?v=8"
    ],
    "styles": ["/static/games/semantic_guess.css?v=3"],
    "markup": "/static/games/semantic_guess.html?v=5",
    "panel": "semanticGuessPanel",
    "panelTitle": "🧭 词语雷达",
    "header": "showSemanticGuessHeaderActions"
  },
  "dare_words": {
    "scripts": ["/static/games/dare_words.js?v=13"],
    "styles": ["/static/games/dare_words.css?v=4"],
    "markup": "/static/games/dare_words.html?v=7",
    "panel": "dareWordsPanel",
    "panelTitle": "🀄 胆敢造词",
    "header": "showDareWordsHeaderActions"
  },
  "black_stories": {
    "scripts": ["/static/games/black_stories.js?v=9"],
    "styles": ["/static/games/black_stories.css?v=6"],
    "markup": "/static/games/black_stories.html?v=4",
    "panel": "blackStoriesPanel",
    "panelTitle": "🐢 海龟汤",
    "header": "showBlackStoriesHeaderActions"
  },
  "not_a_hat": {
    "scripts": ["/static/games/not_a_hat.js?v=1"],
    "styles": ["/static/games/not_a_hat.css?v=1"],
    "markup": "/static/games/not_a_hat.html?v=1",
    "panel": "notAHatPanel",
    "panelTitle": "🎩 似帽非帽",
    "header": "showNotAHatHeaderActions"
  },
  "give_me_or_him": {
    "scripts": ["/static/games/give_me_or_him.js?v=2"],
    "styles": ["/static/games/give_me_or_him.css?v=1"],
    "markup": "/static/games/give_me_or_him.html?v=1",
    "panel": "giveMeOrHimPanel",
    "panelTitle": "🃏 给我！还是他？",
    "header": "showGiveMeOrHimHeaderActions"
  },
  "dadada": {
    "scripts": ["/static/games/dadada.js?v=6"],
    "styles": ["/static/games/dadada.css?v=2"],
    "markup": "/static/games/dadada.html?v=1",
    "panel": "dadadaPanel",
    "panelTitle": "🗣️ 哒哒哒",
    "header": "showDadadaHeaderActions"
  },
  "trio": {
    "scripts": ["/static/games/trio.js?v=2"],
    "styles": ["/static/games/trio.css?v=2"],
    "markup": "/static/games/trio.html?v=2",
    "panel": "trioPanel",
    "panelTitle": "🎴 回忆三重奏",
    "header": "showTrioHeaderActions"
  },
  "entropy_cats": {
    "scripts": ["/static/games/entropy_cats.js?v=5"],
    "styles": ["/static/games/entropy_cats.css?v=5"],
    "markup": "/static/games/entropy_cats.html?v=4",
    "panel": "entropyCatsPanel",
    "panelTitle": "🐈 熵增猫",
    "header": "showEntropyCatsHeaderActions"
  },
  "mushroom_picking": {
    "scripts": ["/static/games/mushroom_picking.js?v=2"],
    "styles": ["/static/games/mushroom_picking.css?v=2"],
    "markup": "/static/games/mushroom_picking.html?v=1",
    "panel": "mushroomPickingPanel",
    "panelTitle": "🍄 上山捡菌",
    "header": "showMushroomPickingHeaderActions"
  },
  "mushroom_fight": {
    "scripts": ["/static/games/mushroom_fight.js?v=5"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/mushroom_fight.css?v=4"],
    "markup": "/static/games/mushroom_fight.html?v=1",
    "panel": "mushroomFightPanel",
    "panelTitle": "🍄 菇菌奋战",
    "header": "showMushroomFightHeaderActions"
  },
  "find_diff": {
    "scripts": ["/static/games/find_diff.js?v=1"],
    "styles": ["/static/games/find_diff.css?v=1"],
    "markup": "/static/games/find_diff.html?v=1",
    "panel": "findDiffPanel",
    "panelTitle": "🔍 大家来找茬",
    "header": "showFindDiffHeaderActions"
  },
  "factory_funner": {
    "scripts": ["/static/games/factory_funner.js?v=10"],
    "styles": ["/static/games/factory_funner.css?v=9"],
    "markup": "/static/games/factory_funner.html?v=9",
    "panel": "factoryFunnerPanel",
    "panelTitle": "🏭 工厂乐翻天",
    "header": "showFactoryFunnerHeaderActions"
  },
  "marrakech": {
    "scripts": ["/static/games/marrakech.js?v=4"],
    "styles": ["/static/games/marrakech.css?v=4"],
    "markup": "/static/games/marrakech.html?v=4",
    "panel": "marrakechPanel",
    "panelTitle": "Marrakech",
    "header": "showMarrakechHeaderActions"
  },
  "thats_life": {
    "scripts": ["/static/games/thats_life.js?v=3"],
    "styles": ["/static/games/thats_life.css?v=2"],
    "markup": "/static/games/thats_life.html?v=3",
    "panel": "thatsLifePanel",
    "panelTitle": "糟了个糕！",
    "header": "showThatsLifeHeaderActions"
  },
  "machi_koro": {
    "scripts": ["/static/games/machi_koro_hints.js?v=3", "/static/games/machi_koro.js?v=8"],
    "styles": ["/static/games/machi_koro.css?v=6"],
    "markup": "/static/games/machi_koro.html?v=6",
    "panel": "machiKoroPanel",
    "panelTitle": "🎲 骰子街",
    "header": "showMachiKoroHeaderActions"
  },
  "bag_of_chips": {
    "scripts": ["/static/games/bag_of_chips.js?v=3"],
    "styles": ["/static/games/bag_of_chips.css?v=2"],
    "markup": "/static/games/bag_of_chips.html?v=2",
    "panel": "bagOfChipsPanel",
    "panelTitle": "来包洋芋片",
    "header": "showBagOfChipsHeaderActions"
  },
  "balatro": {
    "scripts": ["/static/games/balatro_hints.js?v=1", "/static/games/balatro.js?v=4"],
    "styles": ["/static/games/balatro.css?v=3"],
    "markup": "/static/games/balatro.html?v=3",
    "panel": "balatroPanel",
    "panelTitle": "🃏 Balatro",
    "header": "showBalatroHeaderActions"
  },
  "isle_of_cats": {
    "scripts": ["/static/games/isle_of_cats.js?v=13"],
    "styles": ["/static/games/isle_of_cats.css?v=10"],
    "markup": "/static/games/isle_of_cats.html?v=3",
    "panel": "isleOfCatsPanel",
    "panelTitle": "🐈 猫岛奇缘 · The Isle of Cats",
    "header": "showIsleOfCatsHeaderActions"
  },
  "for_northwood": {
    "scripts": ["/static/games/for_northwood.js?v=3"],
    "styles": ["/static/games/for_northwood.css?v=2"],
    "markup": "/static/games/for_northwood.html?v=2",
    "panel": "forNorthwoodPanel",
    "panelTitle": "🌲 For Northwood!",
    "header": "showForNorthwoodHeaderActions"
  },
  "sky_team": {
    "scripts": ["/static/games/sky_team_hints.js?v=1", "/static/games/sky_team.js?v=3"],
    "styles": ["/static/games/sky_team.css?v=4"],
    "markup": "/static/games/sky_team.html?v=2",
    "panel": "skyTeamPanel",
    "panelTitle": "✈️ 天合小队 · Sky Team",
    "header": "showSkyTeamHeaderActions"
  },
  "gamblers_game": {
    "scripts": ["/static/games/gamblers_game_hints.js?v=2", "/static/games/gamblers_game.js?v=2"],
    "styles": ["/static/games/gamblers_game.css?v=2"],
    "markup": "/static/games/gamblers_game.html?v=2",
    "panel": "gamblersGamePanel",
    "panelTitle": "🎰 赌狗的游戏",
    "header": "showGamblersGameHeaderActions"
  },
  "gambler_gamble": {
    "loadOnStart": true,
    "scripts": ["/static/games/gambler_gamble.js?v=6"],
    "styles": ["/static/games/gambler_gamble.css?v=5"],
    "markup": "/static/games/gambler_gamble.html?v=3",
    "panel": "gamblerGamblePanel",
    "panelTitle": "🎲 豪赌之夜",
    "header": "showGamblerGambleHeaderActions"
  },
  "hanamikoji": {
    "scripts": ["/static/games/hanamikoji_hints.js?v=4", "/static/games/hanamikoji.js?v=5"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/hanamikoji.css?v=4"],
    "markup": "/static/games/hanamikoji.html?v=1",
    "panel": "hanamikojiPanel",
    "panelTitle": "🌸 花见小路",
    "header": "showHanamikojiHeaderActions"
  },
  "camel_up": {
    "scripts": ["/static/games/camel_up_hints.js?v=1", "/static/games/camel_up.js?v=4"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/camel_up.css?v=4"],
    "markup": "/static/games/camel_up.html?v=2",
    "panel": "camelUpPanel",
    "panelTitle": "🐪 骆驼大赛",
    "header": "showCamelUpHeaderActions"
  },
  "seti": {
    "loadOnStart": true,
    "scripts": ["/static/games/seti.js?v=4"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/seti.css?v=4"],
    "markup": "/static/games/seti.html?v=1",
    "panel": "setiPanel",
    "panelTitle": "🛸 SETI · 搜寻地外文明",
    "header": "showSetiHeaderActions"
  },
  "onitama": {
    "loadOnStart": true,
    "scripts": ["/static/games/onitama.js?v=3"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/onitama.css?v=2"],
    "markup": "/static/games/onitama.html?v=2",
    "panel": "onitamaPanel",
    "panelTitle": "♟️ 形意棋 · Onitama",
    "header": "showOnitamaHeaderActions"
  },
  "r_eco": {
    "scripts": ["/static/games/r_eco_hints.js?v=2", "/static/games/r_eco.js?v=3"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/r_eco.css?v=3"],
    "markup": "/static/games/r_eco.html?v=3",
    "panel": "rEcoPanel",
    "panelTitle": "♻️ 废物利用 · R-Eco",
    "header": "showREcoHeaderActions"
  },
  "duanzhang_quyi": {
    "scripts": ["/static/games/duanzhang_quyi.js?v=8"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/duanzhang_quyi.css?v=5"],
    "markup": "/static/games/duanzhang_quyi.html?v=3",
    "panel": "duanzhangQuyiPanel",
    "panelTitle": "断章取义 · Duanzhang Quyi",
    "header": "showDuanzhangQuyiHeaderActions"
  },
  "pack_stack": {
    "scripts": ["/static/games/pack_stack.js?v=5"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/pack_stack.css?v=4"],
    "markup": "/static/games/pack_stack.html?v=1",
    "panel": "packStackPanel",
    "panelTitle": "📦 搬家达人 · Pack & Stack",
    "header": "showPackStackHeaderActions"
  },
  "skyscraper": {
    "scripts": ["/static/games/skyscraper_hints.js?v=1", "/static/games/skyscraper.js?v=5"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/skyscraper.css?v=4"],
    "markup": "/static/games/skyscraper.html?v=2",
    "panel": "skyscraperPanel",
    "panelTitle": "🏗️ 摩天大楼 · GoTown",
    "header": "showSkyscraperHeaderActions"
  },
  "kariba": {
    "scripts": ["/static/games/kariba_hints.js?v=1", "/static/games/kariba.js?v=6"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/kariba.css?v=4"],
    "markup": "/static/games/kariba.html?v=2",
    "panel": "karibaPanel",
    "panelTitle": "🦒 卡里巴湖 · Kariba",
    "header": "showKaribaHeaderActions"
  },
  "tofu_shifu": {
    "scripts": ["/static/games/tofu_shifu.js?v=5"],
    "styles": ["/static/games/tofu_shifu.css?v=4"],
    "markup": "/static/games/tofu_shifu.html?v=1",
    "panel": "tofuShifuPanel",
    "panelTitle": "🍲 豆腐大师 · Tofu Shifu",
    "header": "showTofuShifuHeaderActions"
  },
  "tower_tongues": {
    "scripts": ["/static/games/tower_tongues.js?v=1"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/tower_tongues.css?v=1"],
    "markup": "/static/games/tower_tongues.html?v=1",
    "panel": "towerTonguesPanel",
    "panelTitle": "🗣️ 塔语 · Tower Tongues",
    "header": "showTowerTonguesHeaderActions"
  },
  "double_seven": {
    "scripts": ["/static/games/double_seven_hints.js?v=1", "/static/games/double_seven.js?v=3"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/double_seven.css?v=4"],
    "markup": "/static/games/double_seven.html?v=1",
    "panel": "doubleSevenPanel",
    "panelTitle": "☘️ 七开得胜 · Double Seven",
    "header": "showDoubleSevenHeaderActions"
  },
  "survive": {
    "scripts": ["/static/games/survive_hints.js?v=1", "/static/games/survive.js?v=6"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/survive.css?v=3"],
    "markup": "/static/games/survive.html?v=2",
    "panel": "survivePanel",
    "panelTitle": "🌊 逃离亚特兰蒂斯 · Survive",
    "header": "showSurviveHeaderActions"
  },
  "stardew_valley": {
    "scripts": ["/static/games/stardew_valley_hints.js?v=1", "/static/games/stardew_valley.js?v=8"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/stardew_valley.css?v=6"],
    "markup": "/static/games/stardew_valley.html?v=2",
    "panel": "stardewValleyPanel",
    "panelTitle": "🌾 星露谷物语 · Stardew Valley",
    "header": "showStardewValleyHeaderActions"
  },
  "spire": {
    "scripts": ["/static/games/spire_hints.js?v=2", "/static/games/spire.js?v=4"],
    "styles": ["/static/games/spire.css?v=5"],
    "markup": "/static/games/spire.html?v=2",
    "panel": "spirePanel",
    "panelTitle": "🗼 尖塔奇兵 · Slay the Spire",
    "header": "showSpireHeaderActions"
  },
  "embalming_girl": {
    "scripts": ["/static/games/embalming_girl_hints.js?v=2", "/static/games/embalming_girl.js?v=4"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/embalming_girl.css?v=6"],
    "markup": "/static/games/embalming_girl.html?v=1",
    "panel": "embalmingGirlPanel",
    "panelTitle": "⚗️ 冰冷的她醒来之前",
    "header": "showEmbalmingGirlHeaderActions"
  },
  "blood_clocktower": {
    "scripts": ["/static/games/blood_clocktower.js?v=3"],
    "styles": ["/static/games/blood_clocktower.css?v=2"],
    "markup": "/static/games/blood_clocktower.html?v=1",
    "panel": "bloodClocktowerPanel",
    "panelTitle": "🕰️ 血染钟楼 · Blood on the Clocktower",
    "header": "showBloodClocktowerHeaderActions"
  },
  "got_five": {
    "scripts": ["/static/games/got_five.js?v=2"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/got_five.css?v=7"],
    "markup": "/static/games/got_five.html?v=2",
    "panel": "gotFivePanel",
    "panelTitle": "🖐️ 五猜缤纷",
    "header": "showGotFiveHeaderActions"
  },
  "get_on_board": {
    "scripts": ["/static/games/get_on_board.js?v=7"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/get_on_board.css?v=7"],
    "markup": "/static/games/get_on_board.html?v=3",
    "panel": "getOnBoardPanel",
    "panelTitle": "🚌 请上车：纽约",
    "header": "showGetOnBoardHeaderActions"
  },
  "blueprints": {
    "scripts": ["/static/games/blueprints.js?v=2"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/blueprints.css?v=2"],
    "markup": "/static/games/blueprints.html?v=1",
    "panel": "blueprintsPanel",
    "panelTitle": "📐 蓝图 · Blueprints",
    "header": "showBlueprintsHeaderActions"
  },
  "wingspan": {
    "scripts": ["/static/games/wingspan.js?v=8"],
    "styles": ["/static/games/compact_help.css?v=1", "/static/games/wingspan.css?v=5"],
    "markup": "/static/games/wingspan.html?v=1",
    "panel": "wingspanPanel",
    "panelTitle": "🦅 展翅翱翔 · Wingspan",
    "header": "showWingspanHeaderActions"
  }
};

const gameAssetLoads = new Map();
const loadedGameAssets = new Set();
const gameAssetErrors = new Map();
const gameResourceLoads = new Map();
const gameAssetProgress = new Map();
const GAME_ASSET_TIMEOUT_MS = 15000;
let gameStyleSlots = null;

function getGameStyleSlots() {
  if (gameStyleSlots) return gameStyleSlots;
  const sheet = document.getElementById("coreStyles")?.sheet;
  if (!sheet) throw new Error("Shared styles are not ready.");
  const slots = new Map();
  const visit = (rules) => {
    for (const rule of rules) {
      const marker = rule.media?.mediaText.match(/\bobg-game-[\w-]+\b/)?.[0];
      if (marker) {
        if (slots.has(marker)) throw new Error(`Duplicate game style group: ${marker}`);
        slots.set(marker, rule);
      } else if (rule.cssRules) {
        visit(rule.cssRules);
      }
    }
  };
  visit(sheet.cssRules);
  gameStyleSlots = slots;
  return slots;
}

function parseGameStyleFragments(source) {
  const fragments = [];
  let index = 0;
  while (index < source.length) {
    if (/\s/.test(source[index])) {
      index += 1;
      continue;
    }
    if (source.startsWith("/*", index)) {
      const end = source.indexOf("*/", index + 2);
      if (end < 0) throw new Error("Unclosed game style comment.");
      index = end + 2;
      continue;
    }
    const header = source.slice(index).match(/^@media\s+all,\s*(obg-game-[\w-]+)\s*\{/);
    if (!header) throw new Error("Invalid game style fragment.");
    const start = index;
    index += header[0].length;
    let depth = 1;
    let parentheses = 0;
    let quote = null;
    while (index < source.length && depth) {
      const char = source[index];
      if (char === "\\") {
        index += 2;
        continue;
      }
      if (quote) {
        if (char === quote) quote = null;
      } else if (char === '"' || char === "'") {
        quote = char;
      } else if (source.startsWith("/*", index)) {
        const end = source.indexOf("*/", index + 2);
        if (end < 0) throw new Error("Unclosed game style comment.");
        index = end + 2;
        continue;
      } else if (char === "(") parentheses += 1;
      else if (char === ")") parentheses -= 1;
      else if (!parentheses && char === "{") depth += 1;
      else if (!parentheses && char === "}") depth -= 1;
      index += 1;
    }
    if (depth || quote || parentheses) throw new Error("Incomplete game style fragment.");
    fragments.push({ marker: header[1], source: source.slice(start, index) });
  }
  return fragments;
}

function loadGameStyleFragments(gameType, url) {
  if (gameResourceLoads.has(url)) return gameResourceLoads.get(url);
  const request = (async () => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), GAME_ASSET_TIMEOUT_MS);
    const parser = document.createElement("style");
    parser.media = "not all";
    const inserted = [];
    try {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) throw new Error(`Could not load ${url}: ${response.status}`);
      const source = await response.text();
      const originals = parseGameStyleFragments(source);
      parser.textContent = source;
      document.head.appendChild(parser);
      const slots = getGameStyleSlots();
      const expected = new Set([...slots.keys()].filter((name) => name.startsWith(`obg-game-${gameType}-`)));
      const fragments = Array.from(parser.sheet.cssRules);
      // Validate the entire response before inserting anything, including HTML fallbacks.
      if (!expected.size || fragments.length !== expected.size || originals.length !== fragments.length) {
        throw new Error(`Invalid game styles: ${url}`);
      }
      const plans = fragments.map((fragment, index) => {
        const marker = fragment.media?.mediaText.match(/\bobg-game-[\w-]+\b/)?.[0];
        const slot = slots.get(marker);
        if (originals[index].marker !== marker || !expected.delete(marker) || !slot || slot.cssRules.length || !fragment.cssRules.length) {
          throw new Error(`Invalid game style group: ${url}`);
        }
        return { slot, source: originals[index].source };
      });
      for (const { slot, source } of plans) {
        inserted.push(slot);
        // Keep the raw declarations: CSSOM serialization can lose var() shorthand values.
        // The extra always-true media group preserves both specificity and source order.
        slot.insertRule(source, slot.cssRules.length);
      }
    } catch (error) {
      for (const slot of inserted) {
        while (slot.cssRules.length) slot.deleteRule(slot.cssRules.length - 1);
      }
      throw error;
    } finally {
      parser.remove();
      window.clearTimeout(timeout);
    }
  })().catch((error) => {
    gameResourceLoads.delete(url);
    throw error;
  });
  gameResourceLoads.set(url, request);
  return request;
}

function isGameAssetsLoaded(gameType) {
  return loadedGameAssets.has(gameType);
}

function shouldLoadGameAssets(state) {
  return Boolean(state?.game_type) && (GAME_ASSETS[state.game_type]?.loadOnStart !== true || state.status !== "lobby");
}

function syncGameAssetsStatus(gameType) {
  const status = document.getElementById("gameAssetsStatus");
  const message = document.getElementById("gameAssetsMessage");
  const retry = document.getElementById("gameAssetsRetryBtn");
  const room = typeof currentRoomState === "undefined" ? null : currentRoomState;
  const pending = Boolean(gameType) && room?.game_type === gameType && shouldLoadGameAssets(room) && !isGameAssetsLoaded(gameType);
  const failed = gameAssetErrors.has(gameType);
  const progress = gameAssetProgress.get(gameType);
  const completed = progress?.completed || 0;
  const total = progress?.total || 0;
  const percent = total ? Math.floor(completed / total * 100) : 0;
  const stage = progress?.stage || "Preparing game files…";
  const progressBar = document.getElementById("gameAssetsProgress");
  status.classList.toggle("hidden", !pending);
  status.classList.toggle("room-feedback-error", failed);
  status.setAttribute("aria-busy", String(pending && !failed));
  document.getElementById("gameAssetsTitle").textContent = failed ? "Loading interrupted" : "Preparing game";
  document.getElementById("gameAssetsPercent").textContent = `${percent}%`;
  document.getElementById("gameAssetsFill").style.width = `${percent}%`;
  progressBar.setAttribute("aria-valuenow", String(percent));
  progressBar.setAttribute("aria-valuetext", `${percent}% · ${completed} of ${total} files ready`);
  message.textContent = failed
    ? `${gameAssetErrors.get(gameType)?.message || "Could not load this game."} Retry to continue, or reload the page to restart the request.`
    : `${stage} ${completed} / ${total} files ready.`;
  retry.classList.toggle("hidden", !failed);
}

function waitForGameResource(request, url) {
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => reject(new Error(`Loading timed out: ${url}.`)), GAME_ASSET_TIMEOUT_MS);
    request.then(() => {
      window.clearTimeout(timeout);
      resolve();
    }, error => {
      window.clearTimeout(timeout);
      reject(error);
    });
  });
}

function loadGameResource(url, type) {
  if (gameResourceLoads.has(url)) return waitForGameResource(gameResourceLoads.get(url), url);
  const request = new Promise((resolve, reject) => {
    const element = document.createElement(type === "style" ? "link" : "script");
    if (type === "style") {
      element.rel = "stylesheet";
      element.href = url;
    } else {
      element.src = url;
      element.async = false;
    }
    element.onload = () => resolve();
    element.onerror = () => {
      element.remove();
      reject(new Error(`Could not load ${url}`));
    };
    document.head.appendChild(element);
  }).catch((error) => {
    gameResourceLoads.delete(url);
    throw error;
  });
  gameResourceLoads.set(url, request);
  return waitForGameResource(request, url);
}

function loadGameMarkup(url) {
  if (gameResourceLoads.has(url)) return gameResourceLoads.get(url);
  const request = (async () => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), GAME_ASSET_TIMEOUT_MS);
    try {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) throw new Error(`Could not load ${url}: ${response.status}`);
      const source = document.createElement("template");
      source.innerHTML = await response.text();
      const fragments = Array.from(source.content.children);
      // Validate the complete response before touching the live DOM (including HTML fallbacks).
      if (!fragments.length || fragments.some((fragment) =>
        fragment.tagName !== "TEMPLATE" || !fragment.dataset.gameTarget ||
        !["contents", "replace"].includes(fragment.dataset.gameMode) ||
        !document.getElementById(fragment.dataset.gameTarget)
      )) throw new Error(`Invalid game interface: ${url}`);
      fragments.forEach((fragment) => {
        const target = document.getElementById(fragment.dataset.gameTarget);
        if (fragment.dataset.gameMode === "contents") target.replaceChildren(fragment.content);
        else target.replaceWith(fragment.content);
      });
    } finally {
      window.clearTimeout(timeout);
    }
  })().catch((error) => {
    gameResourceLoads.delete(url);
    throw error;
  });
  gameResourceLoads.set(url, request);
  return request;
}

function ensureGameAssets(gameType) {
  if (isGameAssetsLoaded(gameType)) return Promise.resolve();
  if (gameAssetLoads.has(gameType)) return gameAssetLoads.get(gameType);
  gameAssetErrors.delete(gameType);
  const progress = {completed: 0, total: 0, stage: "Loading interface and styles…"};
  gameAssetProgress.set(gameType, progress);
  const track = request => request.then(() => {
    if (gameAssetProgress.get(gameType) !== progress || gameAssetErrors.has(gameType)) return;
    progress.completed += 1;
    if (typeof currentGameType !== "undefined") syncGameAssetsStatus(currentGameType);
  });
  const request = (async () => {
    const assets = GAME_ASSETS[gameType];
    if (!assets) throw new Error(`Unknown game: ${gameType}`);
    progress.total = assets.scripts.length + assets.styles.length + Number(Boolean(assets.markup)) + Number(Boolean(assets.styleFragments));
    // DOM and styles must exist before legacy game scripts bind their controls.
    await Promise.all([
      ...(assets.markup ? [track(loadGameMarkup(assets.markup))] : []),
      ...(assets.styleFragments ? [track(loadGameStyleFragments(gameType, assets.styleFragments))] : []),
      ...assets.styles.map((url) => track(loadGameResource(url, "style"))),
    ]);
    progress.stage = "Loading game logic…";
    if (typeof currentGameType !== "undefined") syncGameAssetsStatus(currentGameType);
    // Keep each game's helpers ahead of its entry point, including on retries.
    for (const url of assets.scripts) await track(loadGameResource(url, "script"));
    loadedGameAssets.add(gameType);
  })().catch((error) => {
    gameAssetLoads.delete(gameType);
    gameAssetErrors.set(gameType, error);
    throw error;
  }).finally(() => {
    if (typeof currentGameType !== "undefined") syncGameAssetsStatus(currentGameType);
  });
  gameAssetLoads.set(gameType, request);
  if (typeof currentGameType !== "undefined") syncGameAssetsStatus(currentGameType);
  return request;
}

document.getElementById("gameAssetsRetryBtn").addEventListener("click", () => {
  if (currentRoomState) renderRoomState(currentRoomState);
});
