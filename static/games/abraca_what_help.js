(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "abraca_what",
    "title": {
      "zh": "出包魔法师",
      "en": "Abraca What"
    },
    "basic": {
      "win": {
        "zh": "率先达到 8 分，并按本轮得分规则处理同时达标。",
        "en": "Reach eight points, resolving simultaneous qualification using the final-round scoring rule."
      },
      "turn": {
        "zh": "猜自己看不见的法术并至少施放一次，继续施法时数字不能降低。",
        "en": "Attempt at least one unseen spell, with nondecreasing spell numbers if you continue."
      },
      "key": {
        "zh": "观察其他人的手牌和已用法术数量，判断自己最可能持有什么。",
        "en": "Use visible opposing hands and spent spell counts to infer your own spells."
      }
    },
    "rules": {
      "zh": "<h3>准备与施法</h3><p>每人初始生命(❤️)6、分数(⭐)0，手牌五张，自己不可见而其他人可见。两人移出 12 张秘密牌，三人 6 张，四五人 4 张。声明一个法术编号，持有则打出并结算，否则掉 1 生命并立即结束。继续施放的编号必须不低于上一次，停手或失败后补回五张。</p><h3>八种法术</h3><p>1 古龙(🐉)：掷 1–3，其他人失去该数量生命，误施法则自己失去该数量。2 幽灵(👻)：其他人各掉 1，自己回 1。3 美梦(💤)：掷 1–3 回血。4 猫头鹰(🦉)：取一张秘密牌。5 雷暴(⚡)：左右邻居各掉 1，两人时对手只掉 1。6 暴风雪(❄️)：左邻掉 1。7 火球(🔥)：右邻掉 1。8 药水(🧪)：自己回 1。生命上限 6。</p><h3>轮末计分</h3><p>他人生命归零时施法者加 3，其他存活者加 1。自己误施法归零则其他存活者各加 1。成功施法清空手牌加 3。每张秘密牌(🔒)在自己存活时另加 1。达标并列比较最终轮所得分，而非重新比较累计分。</p><h3>隐私与回顾</h3><p>轮末揭示剩余手牌但秘密牌仍保密。法术显示的 used／total 只计弃牌，不包括手里或秘密区。灰色法术不能当前施放但仍可 Explain。全员 Next Round 才继续，终局全员 Confirm Results 后才能 Play Again。</p>"
    }
  });
})();
