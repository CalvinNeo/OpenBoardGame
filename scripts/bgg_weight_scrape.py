#!/usr/bin/env python3
"""
Scrape BGG Weight (averageweight) from a list of game URLs.

Usage:
  python scripts/bgg_weight_scrape.py
  python scripts/bgg_weight_scrape.py --out weights.json
"""

import argparse
import json
import re
from typing import Dict, Optional
from urllib.request import Request, urlopen

GAME_URLS = {
    "spots": "https://boardgamegeek.com/boardgame/372559/spots",
    "battleship": "https://boardgamegeek.com/boardgame/2425/battleship",
    "get_on_board": "https://boardgamegeek.com/boardgame/347013/get-on-board-new-york-london",
    "tofu_shifu": "https://boardgamegeek.com/boardgame/429661/tofu-shifu",
    "catan": "https://boardgamegeek.com/boardgame/13/catan",
    "new_york_zoo": "https://boardgamegeek.com/boardgame/300877/new-york-zoo",
    "war_chest": "https://boardgamegeek.com/boardgame/249259/war-chest",
    "top_ten": "https://boardgamegeek.com/boardgame/300905/top-ten",
    "gambler_gamble": "https://boardgamegeek.com/boardgame/436522/gambler-gamble",
    "hanamikoji": "https://boardgamegeek.com/boardgame/158600/hanamikoji",
    "embalming_girl": "https://boardgamegeek.com/boardgame/326054/leng-taibi-nu-gamu-jue-meruqian-ni-embalming-girl",
    "r_eco": "https://boardgamegeek.com/boardgame/15290/r-eco",
    "wingspan": "https://boardgamegeek.com/boardgame/266192/wingspan",
    "camel_up": "https://boardgamegeek.com/boardgame/260605/camel-up-second-edition",
    "skyscraper": "https://boardgamegeek.com/boardgame/235252/gotown",
    "spire": "https://boardgamegeek.com/boardgame/338960/slay-the-spire-the-board-game",
    "seti": "https://boardgamegeek.com/boardgame/418059/seti-search-for-extraterrestrial-intelligence",
    "evergreen": "https://boardgamegeek.com/boardgame/363307/evergreen",
    "everdell": "https://boardgamegeek.com/boardgame/199792/everdell",
    "ctrl": "https://boardgamegeek.com/boardgame/304679/ctrl",
    "azul_sintra": "https://boardgamegeek.com/boardgame/256226/azul-stained-glass-of-sintra",
    "azul_summer_pavilion": "https://boardgamegeek.com/boardgame/287954/azul-summer-pavilion",
    "castle_combo": "https://boardgamegeek.com/boardgame/416851/castle-combo",
    "sky_team": "https://boardgamegeek.com/boardgame/373106/sky-team",
    "isle_of_cats": "https://boardgamegeek.com/boardgame/281259/the-isle-of-cats",
    "haitang_poetry_society": "https://boardgamegeek.com/boardgame/452014/dream-of-the-red-chamber-haitang-poetry-society",
    "dnup": "https://boardgamegeek.com/boardgame/432456/dnup",
    "heat": "https://boardgamegeek.com/boardgame/366013/heat-pedal-to-the-metal",
    "formula_d": "https://boardgamegeek.com/boardgame/37904/formula-d",
    "flower_fields": "https://boardgamegeek.com/boardgame/424577/flower-fields",
    "sea_salt_paper": "https://boardgamegeek.com/boardgame/367220/sea-salt-and-paper",
    "dead_mans_draw": "https://boardgamegeek.com/boardgame/149155/dead-mans-draw",
    "russian_roulette": "https://boardgamegeek.com/boardgame/179245/world-championship-russian-roulette",
    "ace_of_spades": "https://boardgamegeek.com/boardgame/429861/ace-of-spades",
    "coup": "https://boardgamegeek.com/boardgame/131357/coup",
    "faraway": "https://boardgamegeek.com/boardgame/385761/faraway",
    "kingdomino": "https://boardgamegeek.com/boardgame/204583/kingdomino",
    "harmonies": "https://boardgamegeek.com/boardgame/414317/harmonies",
    "cascadia": "https://boardgamegeek.com/boardgame/295947/cascadia",
    "town77": "https://boardgamegeek.com/boardgame/402310/town-77",
    "codenames": "https://boardgamegeek.com/boardgame/178900/codenames",
    "codenames_duet": "https://boardgamegeek.com/boardgame/224037/codenames-duet",
    "bag_of_chips": "https://boardgamegeek.com/boardgame/344114/bag-of-chips",
    "modern_art": "https://boardgamegeek.com/boardgame/118/modern-art",
    "cockroach_poker": "https://boardgamegeek.com/boardgame/11971/cockroach-poker",
    "rummikub": "https://boardgamegeek.com/boardgame/811/rummikub",
    "machi_koro": "https://boardgamegeek.com/boardgame/143884/machi-koro",
    "thats_life": "https://boardgamegeek.com/boardgame/17240/thats-life",
    "marrakech": "https://boardgamegeek.com/boardgame/29223/marrakech",
    "werewolf": "https://boardgamegeek.com/boardgame/925/werewolf",
    "for_northwood": "https://boardgamegeek.com/boardgame/334590/for-northwood-a-solo-trick-taking-game",
    "dadada": "https://boardgamegeek.com/boardgame/420091/dadada",
    "factory_funner": "https://boardgamegeek.com/boardgame/183284/factory-funner",
    "six_nimmt": "https://boardgamegeek.com/boardgame/432/6-nimmt",
    "pokemon_adventure": "https://boardgamegeek.com/boardgame/39534/paper-safari",
    "chromino": "https://boardgamegeek.com/boardgame/13328/chromino",
    "patchwork": "https://boardgamegeek.com/boardgame/163412/patchwork",
    "skull_king": "https://boardgamegeek.com/boardgame/150145/skull-king",
    "mythical_dice": "https://boardgamegeek.com/boardgame/191071/mythical-dice",
    "exploding_kittens": "https://boardgamegeek.com/boardgame/172225/exploding-kittens",
    "gloomhaven": "https://boardgamegeek.com/boardgame/174430/gloomhaven",
    "night_of_the_ninja": "https://boardgamegeek.com/boardgame/306321/night-of-the-ninja",
    "the_mind": "https://boardgamegeek.com/boardgame/244992/the-mind",
    "moshimo_yusha": "https://boardgamegeek.com/boardgame/408266/moshimoyong-zhe-gairunonara-if-you-have-a-brave",
    "colt_express": "https://boardgamegeek.com/boardgame/158899/colt-express",
    "mall_of_horror": "https://boardgamegeek.com/boardgame/16772/mall-of-horror",
    "natsumemo": "https://boardgamegeek.com/boardgame/280811/natsumemo-natsumemo",
    "the_crew": "https://boardgamegeek.com/boardgame/284083/the-crew-the-quest-for-planet-nine",
    "maskmen": "https://boardgamegeek.com/boardgame/159581/maskmen",
    "startups": "https://boardgamegeek.com/boardgame/223770/startups",
    "sagrada": "https://boardgamegeek.com/boardgame/199561/sagrada",
    "deception": "https://boardgamegeek.com/boardgame/156129/deception-murder-in-hong-kong",
    "orloj": "https://boardgamegeek.com/boardgame/429405/orloj-the-prague-astronomical-clock",
    "challengers": "https://boardgamegeek.com/boardgame/359970/challengers",
    "las_vegas": "https://boardgamegeek.com/boardgame/117959/las-vegas",
    "for_sale": "https://boardgamegeek.com/boardgame/172/for-sale",
    "cv_life": "https://boardgamegeek.com/boardgame/143986/cv",
    "cheaty_mages": "https://boardgamegeek.com/boardgame/38194/cheaty-mages",
    "hive": "https://boardgamegeek.com/boardgame/2655/hive",
    "ticket_to_ride": "https://boardgamegeek.com/boardgame/9209/ticket-to-ride",
    "twelve_rivers": "https://boardgamegeek.com/boardgame/447649/12-rivers",
    "grand_austria_hotel": "https://boardgamegeek.com/boardgame/182874/grand-austria-hotel",
    "love_letter": "https://boardgamegeek.com/boardgame/129622/love-letter",
    "spirit_island": "https://boardgamegeek.com/boardgame/162886/spirit-island",
    # The implemented rules are BLACK MAZE DEEP, not the 2019 original.
    "red_doors": "https://boardgamegeek.com/boardgame/425634/black-maze-deep",
    "cryptid": "https://boardgamegeek.com/boardgame/246784/cryptid",
    "eternal_decks": "https://boardgamegeek.com/boardgame/424981/eternal-decks",
    "take_time": "https://boardgamegeek.com/boardgame/440540/take-time",
    "nine_upper": "https://boardgamegeek.com/boardgame/383053/9upper-xia-bai-wang",
    "terra_nova": "https://boardgamegeek.com/boardgame/364186/terra-nova",
    "boomerang_australia": "https://boardgamegeek.com/boardgame/296167/boomerang-australia",
    "gaia_project": "https://boardgamegeek.com/boardgame/220308/gaia-project",
    "castles_of_burgundy": "https://boardgamegeek.com/boardgame/84876/the-castles-of-burgundy",
    "abraca_what": "https://boardgamegeek.com/boardgame/163930/abracadawhat",
    "fang_niao": "https://boardgamegeek.com/boardgame/245476/cubirds",
    "cyber_pictures": "https://boardgamegeek.com/boardgame/284108/pictures",
    "gold_rush": "https://boardgamegeek.com/boardgame/290/gold-digger",
    "draw_guess": "https://boardgamegeek.com/boardgame/46213/telestrations",
    "aidixit": "https://boardgamegeek.com/boardgame/39856/dixit",
    "flip7": "https://boardgamegeek.com/boardgame/420087/flip-7",
    "hot_streak": "https://boardgamegeek.com/boardgame/446497/hot-streak",
    "poison": "https://boardgamegeek.com/boardgame/17025/poison",
    "bohnanza_dice": "https://boardgamegeek.com/boardgame/368093/bohnanza-das-wurfelspiel",
    "bohnanza": "https://boardgamegeek.com/boardgame/11/bohnanza",
    "emerald_skulls": "https://boardgamegeek.com/boardgame/421762/emerald-skulls",
    "wriggle_roulette": "https://boardgamegeek.com/boardgame/443829/wriggle-roulette",
    "catan_starfarers": "https://boardgamegeek.com/boardgame/282853/catan-starfarers",
    "bomb_busters": "https://boardgamegeek.com/boardgame/413246/bomb-busters",
    "got_five": "https://boardgamegeek.com/boardgame/453526/got-five",
    "felix": "https://boardgamegeek.com/boardgame/32125/felix-the-cat-in-the-sack",
    "perfect_mismatch": "https://boardgamegeek.com/boardgame/424482/perfect-mismatch",
    "age_of_war": "https://boardgamegeek.com/boardgame/28086/age-of-war",
    "wandering_towers": "https://boardgamegeek.com/boardgame/355483/wandering-towers",
    "tagiron": "https://boardgamegeek.com/boardgame/227466/break-the-code",
    "dumb_questions": "https://boardgamegeek.com/boardgame/423792/dumb-questions-to-ask-your-friends",
    "black_stories": "https://boardgamegeek.com/boardgame/18803/black-stories",
    "rebel_princess": "https://boardgamegeek.com/boardgame/381249/rebel-princess",
    "witchs_brew": "https://boardgamegeek.com/boardgame/34084/witchs-brew",
    "tacta": "https://boardgamegeek.com/boardgame/401636/tacta",
    "subtext": "https://boardgamegeek.com/boardgame/265684/subtext",
    "kronologic": "https://boardgamegeek.com/boardgame/402111/kronologic-paris-1920",
    "kumata": "https://boardgamegeek.com/boardgame/458956/kumata",
    "a_feast_for_odin": "https://boardgamegeek.com/boardgame/177736/a-feast-for-odin",
    "dune_imperium": "https://boardgamegeek.com/boardgame/316554/dune-imperium",
    "mind_the_lines": "https://boardgamegeek.com/boardgame/419639/mind-the-lines",
    "no_thanks": "https://boardgamegeek.com/boardgame/12942/no-thanks",
    "not_a_hat": "https://boardgamegeek.com/boardgame/375651/thats-not-a-hat",
    "trio": "https://boardgamegeek.com/boardgame/352515/trio",
    "power_grid": "https://boardgamegeek.com/boardgame/2651/power-grid",
    "pandemic": "https://boardgamegeek.com/boardgame/30549/pandemic",
    "turn_the_tide": "https://boardgamegeek.com/boardgame/1403/turn-the-tide",
    "blueprints": "https://boardgamegeek.com/boardgame/140933/blueprints",
    "pack_stack": "https://boardgamegeek.com/boardgame/37120/pack-stack",
    "onitama": "https://boardgamegeek.com/boardgame/160477/onitama",
    # dnd_starter_set: BGG boardgame/439848 (Heroes of the Borderlands, 2025) exists but
    # has no weight votes as of 2026-12-16, so the scraper still returns None for it.
    "dnd_starter_set": "https://boardgamegeek.com/boardgame/439848",
    # Balatro is a video game; BGG files it under /videogame/ but still exposes avgweight.
    "balatro": "https://boardgamegeek.com/videogame/412996/balatro",
    # word_decode is intentionally omitted: no BGG entry found as of 2026-12-16.
    # cat_sunday (喵星人的星期天) has no BGG entry of its own; T-Rex's Holiday is the
    # same design by the same studio under a dinosaur theme.
    "cat_sunday": "https://boardgamegeek.com/boardgame/289916/tyrannosauruss-holiday",
    "muffin_time": "https://boardgamegeek.com/boardgame/286735/muffin-time",
    "avalon": "https://boardgamegeek.com/boardgame/128882/the-resistance-avalon",
    "pergola": "https://boardgamegeek.com/boardgame/424573/pergola",
    "just_one": "https://boardgamegeek.com/boardgame/254640/just-one",
    "kariba": "https://boardgamegeek.com/boardgame/84732/kariba",
    "stardew_valley": "https://boardgamegeek.com/boardgame/332290/stardew-valley-the-board-game",
    "survive": "https://boardgamegeek.com/boardgame/142057/survive-escape-from-atlantis",
    "double_seven": "https://boardgamegeek.com/boardgame/437939/double-seven",
    "im_the_boss": "https://boardgamegeek.com/boardgame/115/im-the-boss",
    "blood_clocktower": "https://boardgamegeek.com/boardgame/240980/blood-on-the-clocktower",
    "mysterum": "https://boardgamegeek.com/boardgame/181304/mysterium",
    "secret_hitler": "https://boardgamegeek.com/boardgame/188834/secret-hitler",
    "fromage": "https://boardgamegeek.com/boardgame/384213/fromage",
    "moon_adventure": "https://boardgamegeek.com/boardgame/330403/moon-adventure",
}

BGG_DYNAMIC_INFO_URL = "https://api.geekdo.com/api/dynamicinfo?objecttype=thing&objectid={object_id}"


def _safe_float(value: object) -> Optional[float]:
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _extract_object_id(game_url: str) -> str:
    match = re.search(r"/(?:boardgame|videogame)/(\d+)(?:/|$)", game_url)
    if not match:
        raise ValueError(f"invalid BGG game URL: {game_url}")
    return match.group(1)


def _fetch_weight(game_url: str, timeout: int) -> Optional[float]:
    object_id = _extract_object_id(game_url)
    request = Request(
        BGG_DYNAMIC_INFO_URL.format(object_id=object_id),
        headers={"Accept": "application/json", "User-Agent": "OpenBoardGame weight lookup"},
    )
    with urlopen(request, timeout=timeout) as response:
        payload = json.loads(response.read().decode("utf-8"))

    stats = payload.get("item", {}).get("stats", {})
    weight = _safe_float(stats.get("avgweight"))
    num_weights = _safe_float(stats.get("numweights"))
    if weight is None or not num_weights:
        return None
    return weight


def scrape_weights(timeout_sec: int) -> Dict[str, Optional[float]]:
    results: Dict[str, Optional[float]] = {}
    for game_id, url in GAME_URLS.items():
        weight: Optional[float] = None
        try:
            weight = _fetch_weight(url, timeout_sec)
        except Exception:
            weight = None
        results[game_id] = weight
    return results


def main() -> int:
    parser = argparse.ArgumentParser(description="Scrape BGG averageweight values.")
    parser.add_argument("--timeout", type=int, default=30, help="Request timeout in seconds.")
    parser.add_argument("--out", type=str, default="", help="Write JSON output to a file.")
    args = parser.parse_args()

    results = scrape_weights(args.timeout)
    payload = json.dumps(results, indent=2, sort_keys=True)

    if args.out:
        with open(args.out, "w", encoding="utf-8") as f:
            f.write(payload + "\n")
    else:
        print(payload)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
