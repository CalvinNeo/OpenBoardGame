(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "the_gang",
    "title": {
      "zh": "纸牌帮",
      "en": "The Gang"
    },
    "basic": {
      "win": {
        "zh": "全队共同把每个人的最佳扑克牌型从强到弱排对，逐关通关。",
        "en": "Work together to rank everyone’s best poker hand from strongest to weakest."
      },
      "turn": {
        "zh": "查看自己的两张底牌与公开牌，协作调整排名并确认揭牌或锁定。",
        "en": "Use your private hole cards and the board to arrange the ranking and confirm reveals or locks."
      },
      "key": {
        "zh": "用公共信息推断相对强弱，而不是只判断自己有没有一手好牌。",
        "en": "Infer relative hand strength from shared information rather than judging only your own hand."
      }
    },
    "rules": {
      "zh": "<h3>发牌与揭牌</h3><p>每人两张私人底牌，之后依次全员确认 Reveal，揭三张 Flop、一张 Turn 和一张 River。Mulligan(↻)花一枚团队筹码(💰)重发所有人底牌。Flop 后可用 ↑／↓ 或玩家下拉框调整排名，1 是最强。</p><h3>牌型与锁定</h3><p>从底牌和公共牌中组成最佳五张。强到弱为同花顺、四条、葫芦、同花、顺子、三条、两对、一对、高牌，同型比较点数与踢脚。完全同强的牌可互换位置。River 后全员 Ready(✓)启动短倒计时，改变排名或 Cancel Ready 会取消并重置所有人的准备。可选计时(⏱️)到时也会锁定。</p><h3>团队资源与难度</h3><p>失败扣一条团队生命(❤️)并重试该关，每第五关恢复一条但不超过上限。筹码(💰)可用于 Mulligan 或 Spy(👁️)，后者公开指定队友的一张随机底牌，完美通关可能奖励筹码。Novice 允许小误差并显示估算胜率，Normal 要求精确排名，Expert 隐藏手牌提示并加入任务(🎯)。</p><h3>回顾与隐私</h3><p>摊牌后保留实际顺序和预测，全部玩家 Next Round 后继续。未被 Spy 揭开的底牌在摊牌前保密。花色为黑桃(♠️)、红桃(♥️)、方块(♦️)、梅花(♣️)，A、K、Q、J 为常见牌面。Explain 查看禁用按钮也不会提交排名或消耗资源。</p>"
    }
  });
})();
