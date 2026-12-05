(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "manila",
    "title": {
      "zh": "马尼拉",
      "en": "Manila"
    },
    "basic": {
      "win": {
        "zh": "任一股价达到 30 后，比现金加未抵押股票市值再减债务，最高者胜。",
        "en": "When any stock reaches 30, win with the most cash plus unmortgaged stock value minus debt."
      },
      "turn": {
        "zh": "竞拍港务长、安排船与职位，然后掷骰航行并按结果结算。",
        "en": "Auction the harbor master, place ships and workers, and resolve voyages with dice."
      },
      "key": {
        "zh": "把股票长期收益与船位、码头等短期投资的风险配合起来。",
        "en": "Balance long-term stock value with the risk of ship, harbor and special-position investments."
      }
    },
    "rules": {
      "en": "<h3>Cargo and wealth</h3><p>Nutmeg(🟫) pays 24 with three crew seats, Silk(🟪) pays 30 with three, Ginseng(🟩) pays 18 with three, and Jade(🟨) pays 36 with three. Goods use their own colored dice. Cash(💰) pays positions and bids, while stocks earn the printed market value only if not mortgaged.</p><h3>A voyage</h3><p>Bid for harbor master, who obtains the permitted stock and arranges three selected cargo boats under the setup constraints. Players place workers in successive rounds, paying the chosen spot. Dice move the matching boats. After three rolls, successful ships enter docks and failed ships go to the shipyards.</p><h3>Workers and special jobs</h3><p>Crew receive the cargo’s shared payout when it succeeds. Docks and shipyards pay for their matching arrival pattern. Pirates, pilots and insurance each use their specific timing and conditions, so read the selected position before paying. Pilots alter movement, and pirate outcomes depend on boats landing at their encounter positions.</p><h3>Stocks and end</h3><p>Successful cargos increase their stock prices. Any price reaching 30 ends the game after the required settlement. Final wealth is cash plus unmortgaged stock value minus mortgage debt. Tied wealth shares victory. Position selection and bids remain server-validated, and reviews wait for everyone’s confirmation.</p>"
    }
  });
})();
