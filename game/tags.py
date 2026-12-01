from dataclasses import dataclass
from typing import Dict, List, Tuple


@dataclass(frozen=True)
class GameTag:
    tag_id: str
    label: str
    emoji: str
    description: str


# Keep this tuple in display order. Tags intentionally overlap: they describe both
# broad board-game families and useful table experiences/mechanisms.
GAME_TAGS: Tuple[GameTag, ...] = (
    GameTag("filler", "毛线", "🧶", "Light, quick, and easy to teach"),
    GameTag("push_your_luck", "赌狗", "🎰", "Push-your-luck, dice, or betting"),
    GameTag("puzzle", "解谜", "🧩", "Logic, deduction, or code breaking"),
    GameTag("euro", "德式", "⚙️", "Strategy, efficiency, and resource management"),
    GameTag("ameritrash", "美式", "💥", "Theme-first conflict or adventure"),
    GameTag("cooperative", "合作", "🤝", "Players work toward a shared victory"),
    GameTag("bluffing", "诈唬", "🎭", "Bluffing, hidden roles, or social deduction"),
    GameTag("trick_taking", "吃墩", "🃏", "Trick-taking or climbing card play"),
    GameTag("auction", "竞拍", "🔨", "Auctions, bidding, or market valuation"),
    GameTag("creative", "创意", "🎨", "Drawing, clues, words, or imagination"),
    GameTag("abstract", "抽象", "♟️", "Spatial or combinatorial strategy"),
)

GAME_TAG_BY_ID: Dict[str, GameTag] = {tag.tag_id: tag for tag in GAME_TAGS}
GAME_TAG_ORDER: Dict[str, int] = {tag.tag_id: index for index, tag in enumerate(GAME_TAGS)}


# Game IDs live here rather than in the browser so every client receives the same
# classification. The tuple order does not affect filtering; GAME_TAGS controls
# display order.
GAME_TAG_IDS: Dict[str, Tuple[str, ...]] = {
    "sea_salt_paper": ("filler", "push_your_luck"),
    "coup": ("filler", "bluffing"),
    "faraway": ("filler", "euro"),
    "kingdomino": ("filler", "abstract", "euro"),
    "codenames": ("filler", "puzzle", "creative"),
    "town77": ("filler", "puzzle", "abstract"),
    "cockroach_poker": ("filler", "bluffing"),
    "machi_koro": ("filler", "euro", "push_your_luck"),
    "werewolf": ("bluffing",),
    "dice_throne": ("ameritrash", "push_your_luck"),
    "colt_express": ("ameritrash", "bluffing"),
    "dnd_starter_set": ("ameritrash", "cooperative", "creative"),
    "the_mind": ("filler", "cooperative"),
    "word_sync": ("filler", "creative"),
    "moshimo_yusha": ("filler", "bluffing"),
    "night_of_the_ninja": ("filler", "bluffing"),
    "exploding_kittens": ("filler", "push_your_luck", "bluffing"),
    "mall_of_horror": ("ameritrash", "bluffing"),
    "gloomhaven": ("ameritrash", "cooperative", "euro"),
    "the_crew": ("cooperative", "trick_taking", "puzzle"),
    "maskmen": ("filler", "trick_taking"),
    "startups": ("filler", "euro", "bluffing"),
    "natsumemo": ("filler", "bluffing", "push_your_luck"),
    "skull_king": ("trick_taking",),
    "deception": ("puzzle", "bluffing", "creative"),
    "mind_the_lines": ("filler", "cooperative", "creative"),
    "power_grid": ("euro", "auction"),
    "a_feast_for_odin": ("euro",),
    "orloj": ("euro",),
    "challengers": ("filler", "euro"),
    "dune_imperium": ("euro", "ameritrash"),
    "las_vegas": ("filler", "push_your_luck"),
    "for_sale": ("filler", "auction", "bluffing"),
    "modern_art": ("euro", "auction", "bluffing"),
    "bag_of_chips": ("filler", "push_your_luck"),
    "cheaty_mages": ("filler", "push_your_luck", "bluffing"),
    "terra_nova": ("euro",),
    "boomerang_australia": ("filler",),
    "spirit_island": ("euro", "cooperative"),
    "red_doors": ("filler", "bluffing", "push_your_luck"),
    "cryptid": ("puzzle",),
    "eternal_decks": ("puzzle", "cooperative"),
    "take_time": ("puzzle", "cooperative"),
    "abraca_what": ("filler", "puzzle", "bluffing"),
    "acquire": ("euro", "auction"),
    "age_of_war": ("filler", "push_your_luck", "ameritrash"),
    "aidixit": ("filler", "creative"),
    "ark_nova": ("euro",),
    "azul": ("euro", "abstract"),
    "sagrada": ("euro", "abstract"),
    "blitz_sketch": ("filler", "creative"),
    "blokus": ("abstract",),
    "chromino": ("filler", "abstract"),
    "rummikub": ("abstract", "puzzle"),
    "hive": ("abstract",),
    "bohnanza_dice": ("filler", "push_your_luck"),
    "bomb_busters": ("puzzle", "cooperative"),
    "cabo": ("filler", "puzzle", "bluffing"),
    "pokemon_adventure": ("filler", "push_your_luck", "puzzle"),
    "castles_of_burgundy": ("euro",),
    "carcassonne": ("euro",),
    "catan_starfarers": ("euro", "ameritrash"),
    "cat_in_box": ("puzzle", "trick_taking"),
    "celestia": ("filler", "push_your_luck", "ameritrash"),
    "century_spice_road": ("euro",),
    "citadels": ("euro", "bluffing"),
    "coyote": ("filler", "push_your_luck", "bluffing"),
    "bubble_shooter": ("filler", "puzzle"),
    "compress": ("filler", "puzzle"),
    "criminal_dance": ("filler", "bluffing"),
    "cyber_pictures": ("filler", "creative"),
    "dadada": ("filler", "cooperative", "creative"),
    "davinci_code": ("filler", "puzzle"),
    "decrypto": ("puzzle", "creative"),
    "draw_guess": ("filler", "creative"),
    "dumb_questions": ("filler", "creative"),
    "emerald_skulls": ("filler", "push_your_luck", "auction"),
    "fake_artist": ("filler", "bluffing", "creative"),
    "fang_niao": ("filler",),
    "felix": ("filler", "bluffing", "auction"),
    "flip7": ("filler", "push_your_luck"),
    "forest_shuffle": ("euro",),
    "gizmos": ("euro",),
    "gaia_project": ("euro",),
    "gold_rush": ("push_your_luck", "ameritrash"),
    "guandan": ("trick_taking",),
    "halli_galli": ("filler",),
    "hanabi": ("puzzle", "cooperative"),
    "high_society": ("filler", "auction"),
    "hot_streak": ("filler", "push_your_luck", "auction"),
    "impression_flower": ("filler", "creative"),
    "in_a_grove": ("filler", "puzzle", "bluffing"),
    "incan_gold": ("filler", "push_your_luck", "ameritrash"),
    "isle_of_skye": ("euro", "auction"),
    "istanbul": ("euro",),
    "grand_austria_hotel": ("euro",),
    "kobayakawa": ("filler", "push_your_luck", "bluffing"),
    "kronologic": ("puzzle",),
    "kumata": ("filler", "abstract"),
    "ace_of_spades": ("ameritrash", "push_your_luck", "cooperative"),
    "balatro": ("puzzle", "push_your_luck"),
    "lost_code": ("puzzle", "push_your_luck"),
    "love_letter": ("filler", "puzzle", "bluffing"),
    "manila": ("push_your_luck", "euro", "auction"),
    "nine_upper": ("filler", "bluffing", "creative"),
    "no_thanks": ("filler", "push_your_luck", "auction"),
    "bohnanza": ("filler", "euro"),
    "not_a_hat": ("filler", "bluffing"),
    "patchwork": ("euro", "abstract"),
    "perfect_mismatch": ("filler", "creative"),
    "point_salad": ("filler", "euro"),
    "poison": ("filler", "push_your_luck"),
    "ponzi_scheme": ("euro", "bluffing"),
    "project_l": ("euro", "abstract"),
    "ra": ("euro", "auction"),
    "rebel_princess": ("trick_taking",),
    "scout": ("filler", "trick_taking"),
    "six_nimmt": ("filler",),
    "skull": ("filler", "bluffing"),
    "splendor": ("euro",),
    "splendor_pokemon": ("euro",),
    "subtext": ("filler", "creative"),
    "tacta": ("filler", "abstract"),
    "tagiron": ("puzzle",),
    "texas_holdem": ("push_your_luck", "bluffing"),
    "ticket_to_ride": ("filler", "euro"),
    "the_gang": ("push_your_luck", "cooperative"),
    "things_in_rings": ("filler", "puzzle", "cooperative"),
    "trekking_history": ("euro",),
    "tucano": ("filler", "push_your_luck"),
    "turing_machine": ("puzzle",),
    "twelve_rivers": ("filler", "euro"),
    "witch_cauldron": ("filler", "bluffing", "push_your_luck"),
    "wandering_towers": ("filler", "euro", "ameritrash"),
    "wavelength": ("filler", "cooperative", "creative"),
    "semantic_guess": ("puzzle", "creative"),
    "dare_words": ("filler", "creative"),
    "witchs_brew": ("euro", "bluffing"),
    "wriggle_roulette": ("filler", "push_your_luck", "bluffing"),
    "word_decode": ("filler", "puzzle", "creative"),
    "yahtzee": ("filler", "push_your_luck"),
    "give_me_or_him": ("filler", "cooperative", "creative"),
    "trio": ("filler", "puzzle"),
    "mushroom_picking": ("filler", "euro"),
    "find_diff": ("filler", "puzzle"),
    "factory_funner": ("puzzle", "euro", "abstract"),
    "for_northwood": ("puzzle", "trick_taking"),
    "thats_life": ("filler", "push_your_luck"),
}


def get_game_tags(game_id: str) -> List[GameTag]:
    tag_ids = GAME_TAG_IDS.get(game_id, ())
    selected = set(tag_ids)
    return [tag for tag in GAME_TAGS if tag.tag_id in selected]


def serialize_game_tags(game_id: str) -> List[Dict[str, object]]:
    return [
        {
            "id": tag.tag_id,
            "label": tag.label,
            "emoji": tag.emoji,
            "description": tag.description,
            "order": GAME_TAG_ORDER[tag.tag_id],
        }
        for tag in get_game_tags(game_id)
    ]
