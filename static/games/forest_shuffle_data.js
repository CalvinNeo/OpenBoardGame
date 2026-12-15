/* Forest Shuffle reference data for the browser: per-species effect, bonus and scoring text.
 * Mirrors game/forest_shuffle.py. Loaded before forest_shuffle.js through GAME_ASSETS. */
(function () {
  "use strict";

  window.FOREST_SHUFFLE_REFERENCE = {
    "species": {
      "beech": {
        "effect": {
          "en": "Draw 1 card",
          "zh": "抽 1 张牌"
        },
        "bonus": null,
        "score": {
          "en": "5 pts when you own 4 or more Beeches",
          "zh": "拥有 4 棵以上山毛榉时得 5 分"
        },
        "short": {
          "en": "5 if 4+ Beeches",
          "zh": "4 棵以上得 5 分"
        },
        "detail": {
          "en": "Tree. Effect: draw 1 card. It scores 5 points when you own 4 or more Beeches, counting Violet Carpenter Bees on Beech trees. Otherwise it scores 0.",
          "zh": "树木牌。效果：抽 1 张牌。计分：当你拥有 4 棵以上山毛榉时得 5 分（山毛榉上的紫木蜂也计入），否则 0 分。"
        }
      },
      "birch": {
        "effect": {
          "en": "Draw 1 card",
          "zh": "抽 1 张牌"
        },
        "bonus": null,
        "score": {
          "en": "1 pt",
          "zh": "1 分"
        },
        "short": {
          "en": "1 pt",
          "zh": "1 分"
        },
        "detail": {
          "en": "Tree. Effect: draw 1 card. It always scores 1 point.",
          "zh": "树木牌。效果：抽 1 张牌。计分：固定 1 分。"
        }
      },
      "douglas_fir": {
        "effect": null,
        "bonus": {
          "en": "Extra turn",
          "zh": "额外回合"
        },
        "score": {
          "en": "5 pts",
          "zh": "5 分"
        },
        "short": {
          "en": "5 pts",
          "zh": "5 分"
        },
        "detail": {
          "en": "Tree. Bonus: take an extra turn when you pay only with cards carrying the Douglas Fir symbol. It scores 5 points.",
          "zh": "树木牌。奖励：全部用带花旗松符号的牌支付时获得额外回合。计分：固定 5 分。"
        }
      },
      "horse_chestnut": {
        "effect": null,
        "bonus": null,
        "score": {
          "en": "All your Horse Chestnuts share 1/4/9/16/25/36/49 pts for 1 to 7 or more",
          "zh": "所有七叶树共享 1/4/9/16/25/36/49 分，对应 1 到 7 棵及以上"
        },
        "short": {
          "en": "Set of 1-7: 1..49",
          "zh": "1 到 7 棵成组"
        },
        "detail": {
          "en": "Tree. All of your Horse Chestnuts share one group score of 1, 4, 9, 16, 25, 36 or 49 points for 1 to 7 or more trees. Violet Carpenter Bees on Chestnut trees count.",
          "zh": "树木牌。你的所有七叶树共享一组分数：1、4、9、16、25、36、49 分，分别对应 1 到 7 棵及以上。七叶树上的紫木蜂也计入。"
        }
      },
      "linden_tree": {
        "effect": null,
        "bonus": null,
        "score": {
          "en": "3 pts if you have the most Lindens at the table, otherwise 1",
          "zh": "你的椴树为全场最多时得 3 分，否则 1 分"
        },
        "short": {
          "en": "3 if most Lindens",
          "zh": "椴树最多得 3 分"
        },
        "detail": {
          "en": "Tree. It scores 3 points when you have the most Lindens at the table, counting Violet Carpenter Bees on Linden trees. Otherwise it scores 1 point.",
          "zh": "树木牌。计分：当你的椴树为全场最多（含椴树上的紫木蜂）时得 3 分，否则 1 分。"
        }
      },
      "oak": {
        "effect": null,
        "bonus": {
          "en": "Extra turn",
          "zh": "额外回合"
        },
        "score": {
          "en": "10 pts when you own all 8 tree species",
          "zh": "集齐 8 种树种得 10 分"
        },
        "short": {
          "en": "10 if 8 species",
          "zh": "集齐 8 种得 10 分"
        },
        "detail": {
          "en": "Tree. Bonus: take an extra turn when you pay only with cards carrying the Oak symbol. It scores 10 points when you own all 8 tree species, otherwise 0.",
          "zh": "树木牌。奖励：全部用带橡树符号的牌支付时获得额外回合。计分：集齐 8 种树种时得 10 分，否则 0 分。"
        }
      },
      "silver_fir": {
        "effect": null,
        "bonus": {
          "en": "Free pawed animal",
          "zh": "免费打出 1 张有爪动物"
        },
        "score": {
          "en": "2 pts for every card attached to this tree",
          "zh": "这棵树上每有 1 张牌得 2 分"
        },
        "short": {
          "en": "2 per card here",
          "zh": "树上每张牌 2 分"
        },
        "detail": {
          "en": "Tree. Bonus: place one pawed animal for free. It scores 2 points for every card attached to this tree.",
          "zh": "树木牌。奖励：免费打出 1 张有爪动物。计分：这棵树上每有 1 张牌得 2 分。"
        }
      },
      "sycamore": {
        "effect": null,
        "bonus": null,
        "score": {
          "en": "1 pt for every tree card you own",
          "zh": "每有 1 张树木牌得 1 分"
        },
        "short": {
          "en": "1 per tree card",
          "zh": "每张树木牌 1 分"
        },
        "detail": {
          "en": "Tree. It scores 1 point for every tree card you own. Saplings count as trees.",
          "zh": "树木牌。计分：你每拥有 1 张树木牌得 1 分，树苗也计入。"
        }
      },
      "camberwell_beauty": {
        "effect": null,
        "bonus": null,
        "score": {
          "en": "Butterfly sets of 1/2/3/4/5 different species score 0/3/6/12/20",
          "zh": "1/2/3/4/5 种不同蝴蝶成组时得 0/3/6/12/20 分"
        },
        "short": {
          "en": "Sets: 0/3/6/12/20",
          "zh": "成组 0/3/6/12/20"
        },
        "detail": {
          "en": "Top slot. Butterflies score in sets. For each group of different butterfly species you own, a set of 1, 2, 3, 4 or 5 species scores 0, 3, 6, 12 or 20 points.",
          "zh": "上方位置。蝴蝶按组计分。你拥有的每一组不同蝴蝶中，含 1、2、3、4、5 种时分别得 0、3、6、12、20 分。"
        }
      },
      "large_tortoiseshell": {
        "effect": null,
        "bonus": null,
        "score": {
          "en": "Butterfly sets of 1/2/3/4/5 different species score 0/3/6/12/20",
          "zh": "1/2/3/4/5 种不同蝴蝶成组时得 0/3/6/12/20 分"
        },
        "short": {
          "en": "Sets: 0/3/6/12/20",
          "zh": "成组 0/3/6/12/20"
        },
        "detail": {
          "en": "Top slot. Butterflies score in sets. For each group of different butterfly species you own, a set of 1, 2, 3, 4 or 5 species scores 0, 3, 6, 12 or 20 points.",
          "zh": "上方位置。蝴蝶按组计分。你拥有的每一组不同蝴蝶中，含 1、2、3、4、5 种时分别得 0、3、6、12、20 分。"
        }
      },
      "peacock_butterfly": {
        "effect": null,
        "bonus": null,
        "score": {
          "en": "Butterfly sets of 1/2/3/4/5 different species score 0/3/6/12/20",
          "zh": "1/2/3/4/5 种不同蝴蝶成组时得 0/3/6/12/20 分"
        },
        "short": {
          "en": "Sets: 0/3/6/12/20",
          "zh": "成组 0/3/6/12/20"
        },
        "detail": {
          "en": "Top slot. Butterflies score in sets. For each group of different butterfly species you own, a set of 1, 2, 3, 4 or 5 species scores 0, 3, 6, 12 or 20 points.",
          "zh": "上方位置。蝴蝶按组计分。你拥有的每一组不同蝴蝶中，含 1、2、3、4、5 种时分别得 0、3、6、12、20 分。"
        }
      },
      "purple_emperor": {
        "effect": null,
        "bonus": null,
        "score": {
          "en": "Butterfly sets of 1/2/3/4/5 different species score 0/3/6/12/20",
          "zh": "1/2/3/4/5 种不同蝴蝶成组时得 0/3/6/12/20 分"
        },
        "short": {
          "en": "Sets: 0/3/6/12/20",
          "zh": "成组 0/3/6/12/20"
        },
        "detail": {
          "en": "Top slot. Butterflies score in sets. For each group of different butterfly species you own, a set of 1, 2, 3, 4 or 5 species scores 0, 3, 6, 12 or 20 points.",
          "zh": "上方位置。蝴蝶按组计分。你拥有的每一组不同蝴蝶中，含 1、2、3、4、5 种时分别得 0、3、6、12、20 分。"
        }
      },
      "silver_washed_fritillary": {
        "effect": null,
        "bonus": null,
        "score": {
          "en": "Butterfly sets of 1/2/3/4/5 different species score 0/3/6/12/20",
          "zh": "1/2/3/4/5 种不同蝴蝶成组时得 0/3/6/12/20 分"
        },
        "short": {
          "en": "Sets: 0/3/6/12/20",
          "zh": "成组 0/3/6/12/20"
        },
        "detail": {
          "en": "Top slot. Butterflies score in sets. For each group of different butterfly species you own, a set of 1, 2, 3, 4 or 5 species scores 0, 3, 6, 12 or 20 points.",
          "zh": "上方位置。蝴蝶按组计分。你拥有的每一组不同蝴蝶中，含 1、2、3、4、5 种时分别得 0、3、6、12、20 分。"
        }
      },
      "bullfinch": {
        "effect": null,
        "bonus": null,
        "score": {
          "en": "2 pts for every insect card",
          "zh": "每有 1 张昆虫牌得 2 分"
        },
        "short": {
          "en": "2 per insect",
          "zh": "每张昆虫 2 分"
        },
        "detail": {
          "en": "Top slot. It scores 2 points for every insect card in your forest.",
          "zh": "上方位置。计分：森林中每有 1 张昆虫牌得 2 分。"
        }
      },
      "chaffinch": {
        "effect": null,
        "bonus": null,
        "score": {
          "en": "5 pts on a Beech, otherwise 0",
          "zh": "放在山毛榉上得 5 分，否则 0 分"
        },
        "short": {
          "en": "5 on a Beech",
          "zh": "山毛榉上 5 分"
        },
        "detail": {
          "en": "Top slot. It scores 5 points when it sits on a Beech. Otherwise it scores 0.",
          "zh": "上方位置。计分：放在山毛榉上得 5 分，否则 0 分。"
        }
      },
      "eurasian_jay": {
        "effect": {
          "en": "Extra turn",
          "zh": "额外回合"
        },
        "bonus": null,
        "score": {
          "en": "3 pts",
          "zh": "3 分"
        },
        "short": {
          "en": "3 pts",
          "zh": "3 分"
        },
        "detail": {
          "en": "Top slot. Effect: take an extra turn. It scores 3 points.",
          "zh": "上方位置。效果：获得额外回合。计分：3 分。"
        }
      },
      "goshawk": {
        "effect": null,
        "bonus": null,
        "score": {
          "en": "3 pts for every bird card, including itself",
          "zh": "每有 1 张鸟类牌得 3 分（含自己）"
        },
        "short": {
          "en": "3 per bird",
          "zh": "每张鸟 3 分"
        },
        "detail": {
          "en": "Top slot. It scores 3 points for every bird card in your forest, including itself.",
          "zh": "上方位置。计分：森林中每有 1 张鸟类牌得 3 分，包含自己。"
        }
      },
      "great_spotted_woodpecker": {
        "effect": {
          "en": "Draw 1 card",
          "zh": "抽 1 张牌"
        },
        "bonus": null,
        "score": {
          "en": "10 pts when you have the most tree cards at the table",
          "zh": "你的树木牌为全场最多时得 10 分"
        },
        "short": {
          "en": "10 if most trees",
          "zh": "树木最多得 10 分"
        },
        "detail": {
          "en": "Top slot. Effect: draw 1 card. It scores 10 points when you have the most tree cards at the table, counting saplings and Violet Carpenter Bees. Otherwise it scores 0.",
          "zh": "上方位置。效果：抽 1 张牌。计分：当你的树木牌为全场最多（树苗和紫木蜂也计入）时得 10 分，否则 0 分。"
        }
      },
      "red_squirrel": {
        "effect": null,
        "bonus": null,
        "score": {
          "en": "5 pts on an Oak, otherwise 0",
          "zh": "放在橡树上得 5 分，否则 0 分"
        },
        "short": {
          "en": "5 on an Oak",
          "zh": "橡树上 5 分"
        },
        "detail": {
          "en": "Top slot. It scores 5 points when it sits on an Oak. Otherwise it scores 0.",
          "zh": "上方位置。计分：放在橡树上得 5 分，否则 0 分。"
        }
      },
      "tawny_owl": {
        "effect": {
          "en": "Draw 1 card",
          "zh": "抽 1 张牌"
        },
        "bonus": {
          "en": "Draw 2 cards",
          "zh": "抽 2 张牌"
        },
        "score": {
          "en": "5 pts",
          "zh": "5 分"
        },
        "short": {
          "en": "5 pts",
          "zh": "5 分"
        },
        "detail": {
          "en": "Top slot. Effect: draw 1 card. Bonus: draw 2 more cards. It scores 5 points.",
          "zh": "上方位置。效果：抽 1 张牌。奖励：再抽 2 张牌。计分：5 分。"
        }
      },
      "chanterelle": {
        "effect": {
          "en": "From your next turn: draw 1 card whenever you play a tree",
          "zh": "从下回合起：每打出一棵树抽 1 张牌"
        },
        "bonus": null,
        "score": {
          "en": "0 pts",
          "zh": "0 分"
        },
        "short": {
          "en": "0 pts",
          "zh": "0 分"
        },
        "detail": {
          "en": "Bottom slot. From your next turn, draw 1 card whenever you play a tree card. It scores 0 points.",
          "zh": "底部位置。从你的下个回合起，每打出一张树木牌就抽 1 张牌。计分：0 分。"
        }
      },
      "fly_agaric": {
        "effect": {
          "en": "From your next turn: draw 1 card whenever you play a pawed animal",
          "zh": "从下回合起：每打出一张有爪动物抽 1 张牌"
        },
        "bonus": null,
        "score": {
          "en": "0 pts",
          "zh": "0 分"
        },
        "short": {
          "en": "0 pts",
          "zh": "0 分"
        },
        "detail": {
          "en": "Bottom slot. From your next turn, draw 1 card whenever you play a pawed animal. It scores 0 points.",
          "zh": "底部位置。从你的下个回合起，每打出一张有爪动物就抽 1 张牌。计分：0 分。"
        }
      },
      "parasol_mushroom": {
        "effect": {
          "en": "From your next turn: draw 1 card whenever a bottom slot is filled",
          "zh": "从下回合起：每有牌放入底部位置抽 1 张牌"
        },
        "bonus": null,
        "score": {
          "en": "0 pts",
          "zh": "0 分"
        },
        "short": {
          "en": "0 pts",
          "zh": "0 分"
        },
        "detail": {
          "en": "Bottom slot. From your next turn, draw 1 card whenever a card is placed into a bottom slot. It scores 0 points.",
          "zh": "底部位置。从你的下个回合起，每有牌放入底部位置就抽 1 张牌。计分：0 分。"
        }
      },
      "penny_bun": {
        "effect": {
          "en": "From your next turn: draw 1 card whenever a top slot is filled",
          "zh": "从下回合起：每有牌放入顶部位置抽 1 张牌"
        },
        "bonus": null,
        "score": {
          "en": "0 pts",
          "zh": "0 分"
        },
        "short": {
          "en": "0 pts",
          "zh": "0 分"
        },
        "detail": {
          "en": "Bottom slot. From your next turn, draw 1 card whenever a card is placed into a top slot. It scores 0 points.",
          "zh": "底部位置。从你的下个回合起，每有牌放入顶部位置就抽 1 张牌。计分：0 分。"
        }
      },
      "common_toad": {
        "effect": null,
        "bonus": null,
        "score": {
          "en": "5 pts each when 2 toads share one bottom slot",
          "zh": "两只蟾蜍共用同一底部位置时各得 5 分"
        },
        "short": {
          "en": "5 as a pair",
          "zh": "成对各 5 分"
        },
        "detail": {
          "en": "Bottom slot. Two Common Toads may share one bottom slot. Each scores 5 points when paired. A single toad scores 0.",
          "zh": "底部位置。两只普通蟾蜍可以共用同一个底部位置。成对时每只 5 分，单独一只 0 分。"
        }
      },
      "blackberries": {
        "effect": null,
        "bonus": null,
        "score": {
          "en": "2 pts for every plant card",
          "zh": "每有 1 张植物牌得 2 分"
        },
        "short": {
          "en": "2 per plant",
          "zh": "每张植物 2 分"
        },
        "detail": {
          "en": "Bottom slot. It scores 2 points for every plant card in your forest.",
          "zh": "底部位置。计分：森林中每有 1 张植物牌得 2 分。"
        }
      },
      "fireflies": {
        "effect": null,
        "bonus": null,
        "score": {
          "en": "Sets of 1/2/3/4 Fireflies score 0/10/15/20",
          "zh": "1/2/3/4 张萤火虫成组时得 0/10/15/20 分"
        },
        "short": {
          "en": "Sets: 0/10/15/20",
          "zh": "成组 0/10/15/20"
        },
        "detail": {
          "en": "Bottom slot. All of your Fireflies score together as one group: 0, 10, 15 or 20 points for 1, 2, 3 or 4 Fireflies.",
          "zh": "底部位置。你的所有萤火虫作为一组计分：1、2、3、4 张分别得 0、10、15、20 分。"
        }
      },
      "fire_salamander": {
        "effect": null,
        "bonus": {
          "en": "Free pawed animal",
          "zh": "免费打出 1 张有爪动物"
        },
        "score": {
          "en": "Sets of 1/2/3 score 5/15/25",
          "zh": "1/2/3 张成组时得 5/15/25 分"
        },
        "short": {
          "en": "Sets: 5/15/25",
          "zh": "成组 5/15/25"
        },
        "detail": {
          "en": "Bottom slot. Bonus: place one pawed animal for free. All of your Fire Salamanders score together: 5, 15 or 25 points for 1, 2 or 3.",
          "zh": "底部位置。奖励：免费打出 1 张有爪动物。计分：你的所有火蝾螈作为一组，1、2、3 张分别得 5、15、25 分。"
        }
      },
      "hedgehog": {
        "effect": null,
        "bonus": {
          "en": "Draw 1 card",
          "zh": "抽 1 张牌"
        },
        "score": {
          "en": "2 pts for every butterfly card",
          "zh": "每有 1 张蝴蝶牌得 2 分"
        },
        "short": {
          "en": "2 per butterfly",
          "zh": "每张蝴蝶 2 分"
        },
        "detail": {
          "en": "Bottom slot. Bonus: draw 1 card. It scores 2 points for every butterfly card in your forest.",
          "zh": "底部位置。奖励：抽 1 张牌。计分：森林中每有 1 张蝴蝶牌得 2 分。"
        }
      },
      "mole": {
        "effect": null,
        "bonus": null,
        "score": {
          "en": "0 pts",
          "zh": "0 分"
        },
        "short": {
          "en": "0 pts",
          "zh": "0 分"
        },
        "detail": {
          "en": "Bottom slot. It scores 0 points. Its extra multi-play effect is not implemented in this build.",
          "zh": "底部位置。计分：0 分。它的额外多次出牌效果在本版本中尚未实现。"
        }
      },
      "moss": {
        "effect": null,
        "bonus": null,
        "score": {
          "en": "10 pts when you own 10 or more tree cards",
          "zh": "拥有 10 张以上树木牌时得 10 分"
        },
        "short": {
          "en": "10 if 10+ trees",
          "zh": "10 棵树得 10 分"
        },
        "detail": {
          "en": "Bottom slot. It scores 10 points when you own 10 or more tree cards, counting saplings and Violet Carpenter Bees. Otherwise it scores 0.",
          "zh": "底部位置。计分：当你拥有 10 张以上树木牌（树苗和紫木蜂也计入）时得 10 分，否则 0 分。"
        }
      },
      "pond_turtle": {
        "effect": {
          "en": "Draw 1 card",
          "zh": "抽 1 张牌"
        },
        "bonus": null,
        "score": {
          "en": "5 pts",
          "zh": "5 分"
        },
        "short": {
          "en": "5 pts",
          "zh": "5 分"
        },
        "detail": {
          "en": "Bottom slot. Effect: draw 1 card. It scores 5 points.",
          "zh": "底部位置。效果：抽 1 张牌。计分：5 分。"
        }
      },
      "stag_beetle": {
        "effect": null,
        "bonus": {
          "en": "Free bird",
          "zh": "免费打出 1 张鸟类牌"
        },
        "score": {
          "en": "1 pt for every pawed animal",
          "zh": "每有 1 张有爪动物得 1 分"
        },
        "short": {
          "en": "1 per pawed",
          "zh": "每张有爪 1 分"
        },
        "detail": {
          "en": "Bottom slot. Bonus: place one bird for free. It scores 1 point for every pawed animal in your forest.",
          "zh": "底部位置。奖励：免费打出 1 张鸟类牌。计分：森林中每有 1 张有爪动物得 1 分。"
        }
      },
      "tree_ferns": {
        "effect": {
          "en": "Draw 1 card",
          "zh": "抽 1 张牌"
        },
        "bonus": null,
        "score": {
          "en": "6 pts for every amphibian card",
          "zh": "每有 1 张两栖动物得 6 分"
        },
        "short": {
          "en": "6 per amphibian",
          "zh": "每张两栖 6 分"
        },
        "detail": {
          "en": "Bottom slot. Effect: draw 1 card. It scores 6 points for every amphibian card in your forest.",
          "zh": "底部位置。效果：抽 1 张牌。计分：森林中每有 1 张两栖动物得 6 分。"
        }
      },
      "tree_frog": {
        "effect": null,
        "bonus": null,
        "score": {
          "en": "5 pts for every Gnat",
          "zh": "每有 1 张蚋得 5 分"
        },
        "short": {
          "en": "5 per Gnat",
          "zh": "每张蚋 5 分"
        },
        "detail": {
          "en": "Bottom slot. It scores 5 points for every Gnat in your forest.",
          "zh": "底部位置。计分：森林中每有 1 张蚋得 5 分。"
        }
      },
      "wild_strawberries": {
        "effect": null,
        "bonus": null,
        "score": {
          "en": "10 pts when you own all 8 tree species",
          "zh": "集齐 8 种树种得 10 分"
        },
        "short": {
          "en": "10 if 8 species",
          "zh": "集齐 8 种得 10 分"
        },
        "detail": {
          "en": "Bottom slot. It scores 10 points when you own all 8 tree species. Otherwise it scores 0.",
          "zh": "底部位置。计分：集齐 8 种树种时得 10 分，否则 0 分。"
        }
      },
      "wood_ant": {
        "effect": null,
        "bonus": null,
        "score": {
          "en": "2 pts for every card in a bottom slot",
          "zh": "每个底部位置的牌每张 2 分"
        },
        "short": {
          "en": "2 per bottom card",
          "zh": "底部每张 2 分"
        },
        "detail": {
          "en": "Bottom slot. It scores 2 points for every card sitting in a bottom slot across your whole forest.",
          "zh": "底部位置。计分：你的森林里所有底部位置的牌，每张 2 分。"
        }
      },
      "barbastelle_bat": {
        "effect": null,
        "bonus": null,
        "score": {
          "en": "5 pts when you own 3 or more different bat species",
          "zh": "拥有 3 种以上不同蝙蝠时得 5 分"
        },
        "short": {
          "en": "5 if 3+ bat kinds",
          "zh": "3 种蝙蝠得 5 分"
        },
        "detail": {
          "en": "Side slot. Every bat scores 5 points when you own 3 or more different bat species. Otherwise it scores 0.",
          "zh": "侧边位置。计分：当你拥有 3 种以上不同蝙蝠时，每只蝙蝠得 5 分，否则 0 分。"
        }
      },
      "bechsteins_bat": {
        "effect": null,
        "bonus": null,
        "score": {
          "en": "5 pts when you own 3 or more different bat species",
          "zh": "拥有 3 种以上不同蝙蝠时得 5 分"
        },
        "short": {
          "en": "5 if 3+ bat kinds",
          "zh": "3 种蝙蝠得 5 分"
        },
        "detail": {
          "en": "Side slot. Every bat scores 5 points when you own 3 or more different bat species. Otherwise it scores 0.",
          "zh": "侧边位置。计分：当你拥有 3 种以上不同蝙蝠时，每只蝙蝠得 5 分，否则 0 分。"
        }
      },
      "brown_long_eared_bat": {
        "effect": null,
        "bonus": null,
        "score": {
          "en": "5 pts when you own 3 or more different bat species",
          "zh": "拥有 3 种以上不同蝙蝠时得 5 分"
        },
        "short": {
          "en": "5 if 3+ bat kinds",
          "zh": "3 种蝙蝠得 5 分"
        },
        "detail": {
          "en": "Side slot. Every bat scores 5 points when you own 3 or more different bat species. Otherwise it scores 0.",
          "zh": "侧边位置。计分：当你拥有 3 种以上不同蝙蝠时，每只蝙蝠得 5 分，否则 0 分。"
        }
      },
      "greater_horseshoe_bat": {
        "effect": null,
        "bonus": null,
        "score": {
          "en": "5 pts when you own 3 or more different bat species",
          "zh": "拥有 3 种以上不同蝙蝠时得 5 分"
        },
        "short": {
          "en": "5 if 3+ bat kinds",
          "zh": "3 种蝙蝠得 5 分"
        },
        "detail": {
          "en": "Side slot. Every bat scores 5 points when you own 3 or more different bat species. Otherwise it scores 0.",
          "zh": "侧边位置。计分：当你拥有 3 种以上不同蝙蝠时，每只蝙蝠得 5 分，否则 0 分。"
        }
      },
      "european_hare": {
        "effect": null,
        "bonus": null,
        "score": {
          "en": "1 pt per hare you own, for every hare",
          "zh": "每只野兔按森林中野兔总数得分"
        },
        "short": {
          "en": "N pts each",
          "zh": "按野兔总数"
        },
        "detail": {
          "en": "Side slot. Hares may stack in the same side slot. Each hare scores 1 point for every hare in your forest, so n hares score n squared in total.",
          "zh": "侧边位置。野兔可以叠放在同一个侧边位置。每只野兔按森林中野兔总数得分，所以 n 只共得 n² 分。"
        }
      },
      "beech_marten": {
        "effect": {
          "en": "Draw 1 card",
          "zh": "抽 1 张牌"
        },
        "bonus": null,
        "score": {
          "en": "5 pts for every fully occupied tree",
          "zh": "每有 1 棵四边占满的树得 5 分"
        },
        "short": {
          "en": "5 per full tree",
          "zh": "每棵满树 5 分"
        },
        "detail": {
          "en": "Side slot. Effect: draw 1 card. It scores 5 points for every tree whose four sides are all occupied.",
          "zh": "侧边位置。效果：抽 1 张牌。计分：每有 1 棵四面都占满的树得 5 分。"
        }
      },
      "brown_bear": {
        "effect": {
          "en": "Move every clearing card under your cave",
          "zh": "把林间空地的牌全部放入你的洞穴"
        },
        "bonus": {
          "en": "Draw 1 card and take an extra turn",
          "zh": "抽 1 张牌并获得额外回合"
        },
        "score": {
          "en": "0 pts, but cave cards score 1 each",
          "zh": "0 分，洞穴里每张牌 1 分"
        },
        "short": {
          "en": "0 (cave 1 each)",
          "zh": "0（洞穴 1 分/张）"
        },
        "detail": {
          "en": "Side slot. Effect: move every card from the clearing under your cave. Bonus: draw 1 card and take an extra turn. It scores 0 points, but each cave card is worth 1 point.",
          "zh": "侧边位置。效果：把林间空地的所有牌移入你的洞穴。奖励：抽 1 张牌并获得额外回合。计分：本身 0 分，但洞穴里每张牌值 1 分。"
        }
      },
      "european_badger": {
        "effect": null,
        "bonus": {
          "en": "Free pawed animal",
          "zh": "免费打出 1 张有爪动物"
        },
        "score": {
          "en": "2 pts",
          "zh": "2 分"
        },
        "short": {
          "en": "2 pts",
          "zh": "2 分"
        },
        "detail": {
          "en": "Side slot. Bonus: place one pawed animal for free. It scores 2 points.",
          "zh": "侧边位置。奖励：免费打出 1 张有爪动物。计分：2 分。"
        }
      },
      "european_fat_dormouse": {
        "effect": null,
        "bonus": null,
        "score": {
          "en": "15 pts when a bat sits on the opposite side of its tree",
          "zh": "所在树的对面位置有蝙蝠时得 15 分"
        },
        "short": {
          "en": "15 facing a bat",
          "zh": "对面有蝙蝠 15 分"
        },
        "detail": {
          "en": "Side slot. It scores 15 points when a bat sits on the opposite side of the same tree. Otherwise it scores 0.",
          "zh": "侧边位置。计分：同一棵树的对面位置有蝙蝠时得 15 分，否则 0 分。"
        }
      },
      "fallow_deer": {
        "effect": null,
        "bonus": {
          "en": "Draw 2 cards",
          "zh": "抽 2 张牌"
        },
        "score": {
          "en": "3 pts for every cloven-hoofed animal",
          "zh": "每有 1 张偶蹄动物得 3 分"
        },
        "short": {
          "en": "3 per cloven",
          "zh": "每张偶蹄 3 分"
        },
        "detail": {
          "en": "Side slot. Bonus: draw 2 cards. It scores 3 points for every cloven-hoofed animal in your forest, including itself.",
          "zh": "侧边位置。奖励：抽 2 张牌。计分：森林中每有 1 张偶蹄动物得 3 分，包含自己。"
        }
      },
      "gnat": {
        "effect": {
          "en": "Free-play any number of bats",
          "zh": "免费打出任意张蝙蝠"
        },
        "bonus": null,
        "score": {
          "en": "1 pt for every bat card",
          "zh": "每有 1 张蝙蝠得 1 分"
        },
        "short": {
          "en": "1 per bat",
          "zh": "每张蝙蝠 1 分"
        },
        "detail": {
          "en": "Side slot. Effect: place any number of bats for free. It scores 1 point for every bat card in your forest.",
          "zh": "侧边位置。效果：免费打出任意数量的蝙蝠。计分：森林中每有 1 张蝙蝠得 1 分。"
        }
      },
      "lynx": {
        "effect": null,
        "bonus": null,
        "score": {
          "en": "10 pts when you own a Roe Deer",
          "zh": "拥有至少 1 张狍时得 10 分"
        },
        "short": {
          "en": "10 with a Roe Deer",
          "zh": "有狍得 10 分"
        },
        "detail": {
          "en": "Side slot. It scores 10 points when you own at least one Roe Deer. Otherwise it scores 0.",
          "zh": "侧边位置。计分：拥有至少 1 张狍时得 10 分，否则 0 分。"
        }
      },
      "raccoon": {
        "effect": {
          "en": "Tuck any hand cards under your cave, then draw the same number",
          "zh": "把任意张手牌放入洞穴，再抽同样数量"
        },
        "bonus": null,
        "score": {
          "en": "0 pts, but cave cards score 1 each",
          "zh": "0 分，洞穴里每张牌 1 分"
        },
        "short": {
          "en": "0 (cave 1 each)",
          "zh": "0（洞穴 1 分/张）"
        },
        "detail": {
          "en": "Side slot. Effect: tuck any number of hand cards under your cave, then draw that many cards. It scores 0 points, but each cave card is worth 1 point.",
          "zh": "侧边位置。效果：把任意数量的手牌放入洞穴，然后抽取同样数量的牌。计分：本身 0 分，但洞穴里每张牌值 1 分。"
        }
      },
      "red_deer": {
        "effect": null,
        "bonus": {
          "en": "Free deer",
          "zh": "免费打出 1 张鹿类牌"
        },
        "score": {
          "en": "1 pt for every tree card and plant card",
          "zh": "树木牌和植物牌每张 1 分"
        },
        "short": {
          "en": "1 per tree+plant",
          "zh": "树+植物各 1 分"
        },
        "detail": {
          "en": "Side slot. Bonus: place one deer for free. It scores 1 point for every tree card and every plant card in your forest.",
          "zh": "侧边位置。奖励：免费打出 1 张鹿类牌。计分：森林中每张树木牌和每张植物牌各 1 分。"
        }
      },
      "red_fox": {
        "effect": {
          "en": "Draw 1 card for every hare you own",
          "zh": "每有 1 只野兔抽 1 张牌"
        },
        "bonus": null,
        "score": {
          "en": "2 pts for every hare",
          "zh": "每有 1 只野兔得 2 分"
        },
        "short": {
          "en": "2 per hare",
          "zh": "每只野兔 2 分"
        },
        "detail": {
          "en": "Side slot. Effect: draw 1 card for every hare in your forest. It scores 2 points for every hare.",
          "zh": "侧边位置。效果：森林中每有 1 只野兔抽 1 张牌。计分：每有 1 只野兔得 2 分。"
        }
      },
      "roe_deer": {
        "effect": null,
        "bonus": {
          "en": "Draw 1 card",
          "zh": "抽 1 张牌"
        },
        "score": {
          "en": "3 pts for every card with this card's tree symbol",
          "zh": "与本牌树符号相同的牌每张 3 分"
        },
        "short": {
          "en": "3 per same symbol",
          "zh": "同符号每张 3 分"
        },
        "detail": {
          "en": "Side slot. Bonus: draw 1 card. It scores 3 points for every visible card in your forest that carries the same printed tree symbol as this Roe Deer, including itself.",
          "zh": "侧边位置。奖励：抽 1 张牌。计分：森林中每张与本牌印刷树符号相同的可见牌得 3 分，包含自己。"
        }
      },
      "squeaker": {
        "effect": null,
        "bonus": null,
        "score": {
          "en": "1 pt",
          "zh": "1 分"
        },
        "short": {
          "en": "1 pt",
          "zh": "1 分"
        },
        "detail": {
          "en": "Side slot. It always scores 1 point.",
          "zh": "侧边位置。计分：固定 1 分。"
        }
      },
      "violet_carpenter_bee": {
        "effect": null,
        "bonus": null,
        "score": {
          "en": "0 pts, but it counts as one extra tree card",
          "zh": "0 分，但计树时算作 1 张树木牌"
        },
        "short": {
          "en": "0 (+1 tree)",
          "zh": "0（算 1 棵树）"
        },
        "detail": {
          "en": "Side slot. It scores 0 points. It counts as one extra tree card for Beech, Horse Chestnut, Linden, Great Spotted Woodpecker and Moss.",
          "zh": "侧边位置。计分：0 分。它在山毛榉、七叶树、椴树、大斑啄木鸟和苔藓的统计中算作 1 张额外的树木牌。"
        }
      },
      "wild_boar": {
        "effect": null,
        "bonus": null,
        "score": {
          "en": "10 pts when you own a Squeaker",
          "zh": "拥有至少 1 张小野猪时得 10 分"
        },
        "short": {
          "en": "10 with a Squeaker",
          "zh": "有小野猪得 10 分"
        },
        "detail": {
          "en": "Side slot. It scores 10 points when you own at least one Squeaker. Otherwise it scores 0.",
          "zh": "侧边位置。计分：拥有至少 1 张小野猪时得 10 分，否则 0 分。"
        }
      },
      "wolf": {
        "effect": {
          "en": "Draw 1 card for every deer you own",
          "zh": "每有 1 张鹿类牌抽 1 张牌"
        },
        "bonus": {
          "en": "Extra turn",
          "zh": "额外回合"
        },
        "score": {
          "en": "5 pts for every deer card",
          "zh": "每有 1 张鹿类牌得 5 分"
        },
        "short": {
          "en": "5 per deer",
          "zh": "每张鹿 5 分"
        },
        "detail": {
          "en": "Side slot. Effect: draw 1 card for every deer in your forest. Bonus: take an extra turn. It scores 5 points for every deer.",
          "zh": "侧边位置。效果：森林中每有 1 张鹿类牌抽 1 张牌。奖励：获得额外回合。计分：每有 1 张鹿类牌得 5 分。"
        }
      },
      "sapling": {
        "effect": null,
        "bonus": null,
        "score": {
          "en": "0 pts, a universal tree",
          "zh": "0 分，通用树"
        },
        "short": {
          "en": "0, universal tree",
          "zh": "0，通用树"
        },
        "detail": {
          "en": "A sapling is any hand card played face down as a tree. It offers four slots, scores 0 points and does not count as a tree species.",
          "zh": "树苗是把任意一张手牌背面朝上当作树木打出。它提供四个位置，本身 0 分，也不算任何树种。"
        }
      },
      "cave": {
        "effect": null,
        "bonus": null,
        "score": {
          "en": "1 pt for every card under your cave",
          "zh": "洞穴下每有 1 张牌得 1 分"
        },
        "short": {
          "en": "1 per cave card",
          "zh": "每张 1 分"
        },
        "detail": {
          "en": "Every card tucked under your cave scores 1 point at the end of the game.",
          "zh": "终局时，洞穴下每压 1 张牌得 1 分。"
        }
      }
    }
  };
})();
