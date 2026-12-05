(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "decrypto",
    "title": {
      "zh": "截码战",
      "en": "Decrypto"
    },
    "basic": {
      "win": {
        "zh": "团队取得两次拦截(🎯)获胜，或因两次误传(⚠)落败。",
        "en": "Your team wins with two intercepts(🎯) and loses with two miscommunications(⚠)."
      },
      "turn": {
        "zh": "加密员用三个线索描述自己的密码，队友解码，对手尝试拦截。",
        "en": "The encryptor gives three clues, teammates decode, and opponents attempt an interception."
      },
      "key": {
        "zh": "让队友理解关键词对应关系，同时不要让对手从历史线索看穿。",
        "en": "Make clues clear to teammates without revealing the keyword mapping to opponents."
      }
    },
    "rules": {
      "zh": "<h3>准备与信息</h3><p>玩家分成两队，每队有编号 1–4 的秘密关键词。队内能看自己的词，对手不能。每轮轮换加密员，系统给出三个不同编号的秘密密码。</p><h3>一轮流程</h3><p>加密员按密码顺序提交三个与对应关键词有关的线索。队友提交本队解码，对手根据线索与历史提交拦截。完成后统一公布结果。首轮没有足够历史时按界面提示跳过拦截。所有玩家确认 Next Round 后才轮换加密员。</p><h3>胜负</h3><p>本队解码错误增加一次误传(⚠)，对手正确拦截则对手获得一次拦截(🎯)。两次拦截获胜，两次误传失败。同轮同时达到胜负条件时按本实现判为平局，最终轮仍无人获胜也为平局。</p><h3>历史与回顾</h3><p>历史按关键词编号 1–4 归类已揭晓线索，悬停或手机点击可看作者与轮次。底部 History 可展开参考，保留输入和历史滚动位置。Last Round 按猜测方分组，逐位显示正确(✓)或错误(✗)。关闭回顾不代表确认，仍须各自 Next Round。游戏结束才公开两队全部关键词。</p>"
    }
  });
})();
