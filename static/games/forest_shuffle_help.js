(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "forest_shuffle",
    "title": {
      "zh": "森森不息",
      "en": "Forest Shuffle"
    },
    "basic": {
      "win": {
        "zh": "通过森林中的树木、动物、植物及其组合获得最高分。",
        "en": "Build the highest-scoring forest from trees, animals and plants."
      },
      "turn": {
        "zh": "抽两张牌，或支付手牌打出一棵树或一个半张动物植物。",
        "en": "Draw two cards or pay cards to play a tree or one half of an animal or plant card."
      },
      "key": {
        "zh": "围绕树种和动物关系建立协同，留意第三张冬季牌导致结束。",
        "en": "Build scoring synergies while watching for the third winter card."
      }
    },
    "rules": {
      "zh": "<h3>抽牌与打牌</h3><p>抽牌可从牌库或空地取，遵守手牌上限。打牌费用通过弃出手牌支付到空地，分割牌只能打其中一半，放在树的对应边。树木为动物植物提供位置，不同边位不可混淆。</p><h3>效果与协同</h3><p>牌面分别显示费用、即时效果、触发条件和计分。按要求支付同色牌可能触发奖励，不要把所有印出的分数都当成即时分。动物植物依赖本树或全森林的指定图标，详细数量与条件以当前卡牌参考为准。洞穴与某些效果保存的牌按其文本计分。</p><h3>冬季与终局</h3><p>冬季牌逐步出现，第三张出现立即结束并按全部森林和洞穴条件计分。空地达到清空条件时按系统处理，不能无限保留。Help 的规则语言可在标题栏切换，不会改变房间卡牌语言。</p>"
    }
  });
})();
