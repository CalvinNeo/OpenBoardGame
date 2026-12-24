from game.ace_of_spades import AceOfSpadesGame, ACTION_SCHEMA as ACE_OF_SPADES_ACTION_SCHEMA, CONFIG_SCHEMA as ACE_OF_SPADES_CONFIG_SCHEMA
from game.cv_life import CvLifeGame, ACTION_SCHEMA as CV_LIFE_ACTION_SCHEMA, CONFIG_SCHEMA as CV_LIFE_CONFIG_SCHEMA
from game.heat import HeatGame, ACTION_SCHEMA as HEAT_ACTION_SCHEMA, CONFIG_SCHEMA as HEAT_CONFIG_SCHEMA
from game.pandemic import PandemicGame, ACTION_SCHEMA as PANDEMIC_ACTION_SCHEMA, CONFIG_SCHEMA as PANDEMIC_CONFIG_SCHEMA
from game.balatro import BalatroGame, ACTION_SCHEMA as BALATRO_ACTION_SCHEMA, CONFIG_SCHEMA as BALATRO_CONFIG_SCHEMA
from game.flower_fields import FlowerFieldsGame, ACTION_SCHEMA as FLOWER_FIELDS_ACTION_SCHEMA, CONFIG_SCHEMA as FLOWER_FIELDS_CONFIG_SCHEMA
from game.castle_combo import CastleComboGame, ACTION_SCHEMA as CASTLE_COMBO_ACTION_SCHEMA, CONFIG_SCHEMA as CASTLE_COMBO_CONFIG_SCHEMA
from game.codenames import CodenamesGame, ACTION_SCHEMA as CODENAMES_ACTION_SCHEMA, CONFIG_SCHEMA as CODENAMES_CONFIG_SCHEMA
from game.codenames_duet import CodenamesDuetGame, ACTION_SCHEMA as CODENAMES_DUET_ACTION_SCHEMA, CONFIG_SCHEMA as CODENAMES_DUET_CONFIG_SCHEMA
from game.cockroach_poker import CockroachPokerGame, ACTION_SCHEMA as COCKROACH_POKER_ACTION_SCHEMA, CONFIG_SCHEMA as COCKROACH_POKER_CONFIG_SCHEMA
from game.rummikub import RummikubGame, ACTION_SCHEMA as RUMMIKUB_ACTION_SCHEMA, CONFIG_SCHEMA as RUMMIKUB_CONFIG_SCHEMA
from game.machi_koro import MachiKoroGame, ACTION_SCHEMA as MACHI_KORO_ACTION_SCHEMA, CONFIG_SCHEMA as MACHI_KORO_CONFIG_SCHEMA
from game.marrakech import MarrakechGame, ACTION_SCHEMA as MARRAKECH_ACTION_SCHEMA, CONFIG_SCHEMA as MARRAKECH_CONFIG_SCHEMA
from game.thats_life import ThatsLifeGame, ACTION_SCHEMA as THATS_LIFE_ACTION_SCHEMA, CONFIG_SCHEMA as THATS_LIFE_CONFIG_SCHEMA
from game.dice_throne import DiceThroneGame, ACTION_SCHEMA as DICE_THRONE_ACTION_SCHEMA, CONFIG_SCHEMA as DICE_THRONE_CONFIG_SCHEMA
from game.colt_express import ColtExpressGame, ACTION_SCHEMA as COLT_EXPRESS_ACTION_SCHEMA, CONFIG_SCHEMA as COLT_EXPRESS_CONFIG_SCHEMA
from game.dnd_starter_set import DndStarterSetGame, ACTION_SCHEMA as DND_STARTER_ACTION_SCHEMA, CONFIG_SCHEMA as DND_STARTER_CONFIG_SCHEMA
from game.the_mind import TheMindGame, ACTION_SCHEMA as THE_MIND_ACTION_SCHEMA, CONFIG_SCHEMA as THE_MIND_CONFIG_SCHEMA
from game.word_sync import WordSyncGame, ACTION_SCHEMA as WORD_SYNC_ACTION_SCHEMA, CONFIG_SCHEMA as WORD_SYNC_CONFIG_SCHEMA
from game.moshimo_yusha import MoshimoYushaGame, ACTION_SCHEMA as MOSHIMO_YUSHA_ACTION_SCHEMA, CONFIG_SCHEMA as MOSHIMO_YUSHA_CONFIG_SCHEMA
from game.night_of_the_ninja import NightOfTheNinjaGame, ACTION_SCHEMA as NIGHT_NINJA_ACTION_SCHEMA, CONFIG_SCHEMA as NIGHT_NINJA_CONFIG_SCHEMA
from game.werewolf import WerewolfGame, ACTION_SCHEMA as WEREWOLF_ACTION_SCHEMA, CONFIG_SCHEMA as WEREWOLF_CONFIG_SCHEMA
from game.gloomhaven import GloomhavenGame, ACTION_SCHEMA as GLOOMHAVEN_ACTION_SCHEMA, CONFIG_SCHEMA as GLOOMHAVEN_CONFIG_SCHEMA
from game.mall_of_horror import MallOfHorrorGame, ACTION_SCHEMA as MALL_OF_HORROR_ACTION_SCHEMA, CONFIG_SCHEMA as MALL_OF_HORROR_CONFIG_SCHEMA
from game.exploding_kittens import ExplodingKittensGame, ACTION_SCHEMA as EXPLODING_KITTENS_ACTION_SCHEMA, CONFIG_SCHEMA as EXPLODING_KITTENS_CONFIG_SCHEMA
from game.the_crew import TheCrewGame, ACTION_SCHEMA as THE_CREW_ACTION_SCHEMA, CONFIG_SCHEMA as THE_CREW_CONFIG_SCHEMA
from game.maskmen import MaskmenGame, ACTION_SCHEMA as MASKMEN_ACTION_SCHEMA, CONFIG_SCHEMA as MASKMEN_CONFIG_SCHEMA
from game.startups import StartupsGame, ACTION_SCHEMA as STARTUPS_ACTION_SCHEMA, CONFIG_SCHEMA as STARTUPS_CONFIG_SCHEMA
from game.natsumemo import NatsumemoGame, ACTION_SCHEMA as NATSUMEMO_ACTION_SCHEMA, CONFIG_SCHEMA as NATSUMEMO_CONFIG_SCHEMA
from game.skull_king import SkullKingGame, ACTION_SCHEMA as SKULL_KING_ACTION_SCHEMA, CONFIG_SCHEMA as SKULL_KING_CONFIG_SCHEMA
from game.deception import DeceptionGame, ACTION_SCHEMA as DECEPTION_ACTION_SCHEMA, CONFIG_SCHEMA as DECEPTION_CONFIG_SCHEMA
from game.mind_the_lines import MindTheLinesGame, ACTION_SCHEMA as MIND_THE_LINES_ACTION_SCHEMA, CONFIG_SCHEMA as MIND_THE_LINES_CONFIG_SCHEMA
from game.power_grid import PowerGridGame, ACTION_SCHEMA as POWER_GRID_ACTION_SCHEMA, CONFIG_SCHEMA as POWER_GRID_CONFIG_SCHEMA
from game.a_feast_for_odin import AFeastForOdinGame, ACTION_SCHEMA as ODIN_ACTION_SCHEMA, CONFIG_SCHEMA as ODIN_CONFIG_SCHEMA
from game.orloj import OrlojGame, ACTION_SCHEMA as ORLOJ_ACTION_SCHEMA, CONFIG_SCHEMA as ORLOJ_CONFIG_SCHEMA
from game.las_vegas import LasVegasGame, ACTION_SCHEMA as LAS_VEGAS_ACTION_SCHEMA, CONFIG_SCHEMA as LAS_VEGAS_CONFIG_SCHEMA
from game.for_sale import ForSaleGame, ACTION_SCHEMA as FOR_SALE_ACTION_SCHEMA, CONFIG_SCHEMA as FOR_SALE_CONFIG_SCHEMA
from game.modern_art import ModernArtGame, ACTION_SCHEMA as MODERN_ART_ACTION_SCHEMA, CONFIG_SCHEMA as MODERN_ART_CONFIG_SCHEMA
from game.cheaty_mages import (
    CheatyMagesGame,
    ACTION_SCHEMA as CHEATY_MAGES_ACTION_SCHEMA,
    CONFIG_SCHEMA as CHEATY_MAGES_CONFIG_SCHEMA,
)
from game.sea_salt_paper import SeaSaltPaperGame, ACTION_SCHEMA as SEA_SALT_PAPER_ACTION_SCHEMA, CONFIG_SCHEMA as SEA_SALT_PAPER_CONFIG_SCHEMA
from game.dead_mans_draw import DeadMansDrawGame, ACTION_SCHEMA as DEAD_MANS_DRAW_ACTION_SCHEMA, CONFIG_SCHEMA as DEAD_MANS_DRAW_CONFIG_SCHEMA
from game.coup import CoupGame, ACTION_SCHEMA as COUP_ACTION_SCHEMA, CONFIG_SCHEMA as COUP_CONFIG_SCHEMA
from game.faraway import FarawayGame, ACTION_SCHEMA as FARAWAY_ACTION_SCHEMA, CONFIG_SCHEMA as FARAWAY_CONFIG_SCHEMA
from game.kingdomino import KingdominoGame, ACTION_SCHEMA as KINGDOMINO_ACTION_SCHEMA, CONFIG_SCHEMA as KINGDOMINO_CONFIG_SCHEMA
from game.harmonies import HarmoniesGame, ACTION_SCHEMA as HARMONIES_ACTION_SCHEMA, CONFIG_SCHEMA as HARMONIES_CONFIG_SCHEMA
from game.acquire import AcquireGame
from game.kumata import KumataGame, ACTION_SCHEMA as KUMATA_ACTION_SCHEMA, CONFIG_SCHEMA as KUMATA_CONFIG_SCHEMA
from game.sky_team import SkyTeamGame, ACTION_SCHEMA as SKY_TEAM_ACTION_SCHEMA, CONFIG_SCHEMA as SKY_TEAM_CONFIG_SCHEMA
from game.cat_palette import CatPaletteGame, ACTION_SCHEMA as CAT_PALETTE_ACTION_SCHEMA, CONFIG_SCHEMA as CAT_PALETTE_CONFIG_SCHEMA
from game.camel_up import CamelUpGame, ACTION_SCHEMA as CAMEL_UP_ACTION_SCHEMA, CONFIG_SCHEMA as CAMEL_UP_CONFIG_SCHEMA
from game.cascadia import CascadiaGame, ACTION_SCHEMA as CASCADIA_ACTION_SCHEMA, CONFIG_SCHEMA as CASCADIA_CONFIG_SCHEMA
from game.registry import GameDefinition, register_game

register_game(GameDefinition(
    game_id=FlowerFieldsGame.game_id, name="Flower Fields", name_zh="花田筑梦",
    min_players=FlowerFieldsGame.min_players, max_players=FlowerFieldsGame.max_players, turn_mode="turn",
    action_schema=FLOWER_FIELDS_ACTION_SCHEMA, config_schema=FLOWER_FIELDS_CONFIG_SCHEMA,
    module=FlowerFieldsGame, serialize=FlowerFieldsGame.serialize, deserialize=FlowerFieldsGame.deserialize,
))

register_game(GameDefinition(
    game_id=HarmoniesGame.game_id, name="Harmonies", name_zh="自然和弦",
    min_players=HarmoniesGame.min_players, max_players=HarmoniesGame.max_players, turn_mode="turn",
    action_schema=HARMONIES_ACTION_SCHEMA, config_schema=HARMONIES_CONFIG_SCHEMA,
    module=HarmoniesGame, serialize=HarmoniesGame.serialize, deserialize=HarmoniesGame.deserialize,
))

from game.pergola import (
    ACTION_SCHEMA as PERGOLA_ACTION_SCHEMA,
    CONFIG_SCHEMA as PERGOLA_CONFIG_SCHEMA,
    PergolaGame,
)

register_game(GameDefinition(
    game_id=PergolaGame.game_id, name="Pergola", name_zh="闲庭花语",
    min_players=PergolaGame.min_players, max_players=PergolaGame.max_players, turn_mode="turn",
    action_schema=PERGOLA_ACTION_SCHEMA, config_schema=PERGOLA_CONFIG_SCHEMA,
    module=PergolaGame, serialize=PergolaGame.serialize, deserialize=PergolaGame.deserialize,
))

register_game(GameDefinition(
    game_id=SeaSaltPaperGame.game_id, name="Sea Salt & Paper", name_zh="海盐折纸",
    min_players=SeaSaltPaperGame.min_players, max_players=SeaSaltPaperGame.max_players, turn_mode="turn",
    action_schema=SEA_SALT_PAPER_ACTION_SCHEMA, config_schema=SEA_SALT_PAPER_CONFIG_SCHEMA,
    module=SeaSaltPaperGame, serialize=SeaSaltPaperGame.serialize, deserialize=SeaSaltPaperGame.deserialize,
))
register_game(GameDefinition(
    game_id=CoupGame.game_id, name="Coup", name_zh="政变",
    min_players=CoupGame.min_players, max_players=CoupGame.max_players, turn_mode="turn",
    action_schema=COUP_ACTION_SCHEMA, config_schema=COUP_CONFIG_SCHEMA,
    module=CoupGame, serialize=CoupGame.serialize, deserialize=CoupGame.deserialize,
))
register_game(GameDefinition(
    game_id=FarawayGame.game_id, name="Faraway", name_zh="遥远之地",
    min_players=FarawayGame.min_players, max_players=FarawayGame.max_players, turn_mode="simultaneous",
    action_schema=FARAWAY_ACTION_SCHEMA, config_schema=FARAWAY_CONFIG_SCHEMA,
    module=FarawayGame, serialize=FarawayGame.serialize, deserialize=FarawayGame.deserialize,
))
register_game(GameDefinition(
    game_id=KingdominoGame.game_id, name="Kingdomino", name_zh="多米诺王国",
    min_players=KingdominoGame.min_players, max_players=KingdominoGame.max_players, turn_mode="turn",
    action_schema=KINGDOMINO_ACTION_SCHEMA, config_schema=KINGDOMINO_CONFIG_SCHEMA,
    module=KingdominoGame, serialize=KingdominoGame.serialize, deserialize=KingdominoGame.deserialize,
))

register_game(GameDefinition(
    game_id=DeadMansDrawGame.game_id, name="Dead Man's Draw", name_zh="亡者神抽",
    min_players=DeadMansDrawGame.min_players, max_players=DeadMansDrawGame.max_players, turn_mode="turn",
    action_schema=DEAD_MANS_DRAW_ACTION_SCHEMA, config_schema=DEAD_MANS_DRAW_CONFIG_SCHEMA,
    module=DeadMansDrawGame, serialize=DeadMansDrawGame.serialize, deserialize=DeadMansDrawGame.deserialize,
))
from game.challengers import ChallengersGame, ACTION_SCHEMA as CHALLENGERS_ACTION_SCHEMA, CONFIG_SCHEMA as CHALLENGERS_CONFIG_SCHEMA
from game.dune_imperium import DuneImperiumGame, ACTION_SCHEMA as DUNE_IMPERIUM_ACTION_SCHEMA, CONFIG_SCHEMA as DUNE_IMPERIUM_CONFIG_SCHEMA
from game.abraca_what import AbracaWhatGame
from game.ai_dixit import AiDixitGame
from game.age_of_war import AgeOfWarGame
from game.ark_nova import ArkNovaGame
from game.gaia_project import GaiaProjectGame
from game.gaia_project_data import ACTION_SCHEMA as GAIA_PROJECT_ACTION_SCHEMA, CONFIG_SCHEMA as GAIA_PROJECT_CONFIG_SCHEMA
from game.azul import AzulGame
from game.azul_sintra import (
    AzulSintraGame,
    ACTION_SCHEMA as AZUL_SINTRA_ACTION_SCHEMA,
    CONFIG_SCHEMA as AZUL_SINTRA_CONFIG_SCHEMA,
)
from game.azul_summer_pavilion import (
    AzulSummerPavilionGame,
    ACTION_SCHEMA as AZUL_SUMMER_PAVILION_ACTION_SCHEMA,
    CONFIG_SCHEMA as AZUL_SUMMER_PAVILION_CONFIG_SCHEMA,
)
from game.sagrada import SagradaGame, ACTION_SCHEMA as SAGRADA_ACTION_SCHEMA, CONFIG_SCHEMA as SAGRADA_CONFIG_SCHEMA
from game.bohnanza_dice import BohnanzaDiceGame
from game.bomb_busters import BombBustersGame
from game.boomerang_australia import (
    BoomerangAustraliaGame,
    ACTION_SCHEMA as BOOMERANG_AUSTRALIA_ACTION_SCHEMA,
    CONFIG_SCHEMA as BOOMERANG_AUSTRALIA_CONFIG_SCHEMA,
)
from game.cabo import CaboGame
from game.cryptid import CryptidGame
from game.cryptid_data import ACTION_SCHEMA as CRYPTID_ACTION_SCHEMA, CONFIG_SCHEMA as CRYPTID_CONFIG_SCHEMA
from game.castles_of_burgundy import CastlesOfBurgundyGame
from game.castles_of_burgundy_data import ACTION_SCHEMA as BURGUNDY_ACTION_SCHEMA, CONFIG_SCHEMA as BURGUNDY_CONFIG_SCHEMA
from game.cat_in_box import CatInBoxGame
from game.celestia import CelestiaGame
from game.century_spice_road import CenturySpiceRoadGame
from game.citadels import CitadelsGame
from game.criminal_dance import CriminalDanceGame
from game.coyote import CoyoteGame
from game.cyber_pictures import CyberPicturesGame
from game.davinci_code import DaVinciCodeGame
from game.decrypto import DecryptoGame
from game.dumb_questions import DumbQuestionsGame
from game.draw_guess import DrawGuessGame
from game.emerald_skulls import EmeraldSkullsGame
from game.fang_niao import FangNiaoGame
from game.fake_artist import FakeArtistGame
from game.felix import FelixGame
from game.flip7 import Flip7Game
from game.forest_shuffle import ForestShuffleGame
from game.gold_rush import GoldRushGame
from game.gizmos import GizmosGame
from game.guandan import GuandanGame
from game.halli_galli import HalliGalliGame
from game.hanabi import HanabiGame
from game.hive import HiveGame, ACTION_SCHEMA as HIVE_ACTION_SCHEMA, CONFIG_SCHEMA as HIVE_CONFIG_SCHEMA
from game.high_society import HighSocietyGame
from game.hot_streak import HotStreakGame
from game.impression_flower import ImpressionFlowerGame
from game.incan_gold import IncanGoldGame
from game.in_a_grove import InAGroveGame
from game.isle_of_skye import IsleOfSkyeGame
from game.istanbul import IstanbulGame
from game.grand_austria_hotel import GrandAustriaHotelGame
from game.grand_austria_hotel_data import ACTION_SCHEMA as GRAND_AUSTRIA_ACTION_SCHEMA, CONFIG_SCHEMA as GRAND_AUSTRIA_CONFIG_SCHEMA
from game.kobayakawa import KobayakawaGame
from game.kronologic import KronologicGame
from game.lost_code import LostCodeGame
from game.love_letter import (
    LoveLetterGame,
    ACTION_SCHEMA as LOVE_LETTER_ACTION_SCHEMA,
    CONFIG_SCHEMA as LOVE_LETTER_CONFIG_SCHEMA,
)
from game.manila import ManilaGame, START_POSITION_MAX
from game.nine_upper import NineUpperGame
from game.no_thanks import NoThanksGame, ACTION_SCHEMA as NO_THANKS_ACTION_SCHEMA, CONFIG_SCHEMA as NO_THANKS_CONFIG_SCHEMA
from game.bohnanza import BohnanzaGame, ACTION_SCHEMA as BOHNANZA_ACTION_SCHEMA, CONFIG_SCHEMA as BOHNANZA_CONFIG_SCHEMA
from game.not_a_hat import NotAHatGame, ACTION_SCHEMA as NOT_A_HAT_ACTION_SCHEMA, CONFIG_SCHEMA as NOT_A_HAT_CONFIG_SCHEMA
from game.patchwork import PatchworkGame
from game.perfect_mismatch import PerfectMismatchGame
from game.compress import CompressGame, ACTION_SCHEMA as COMPRESS_ACTION_SCHEMA, CONFIG_SCHEMA as COMPRESS_CONFIG_SCHEMA
from game.point_salad import PointSaladGame
from game.poison import PoisonGame
from game.ponzi_scheme import PonziSchemeGame
from game.red_doors import RedDoorsGame
from game.red_doors_data import ACTION_SCHEMA as RED_DOORS_ACTION_SCHEMA, CONFIG_SCHEMA as RED_DOORS_CONFIG_SCHEMA
from game.ponzi_scheme_data import ACTION_SCHEMA as PONZI_SCHEME_ACTION_SCHEMA, CONFIG_SCHEMA as PONZI_SCHEME_CONFIG_SCHEMA
from game.project_l import ProjectLGame
from game.ra import RaGame
from game.rebel_princess import RebelPrincessGame
from game.scout import ScoutGame
from game.six_nimmt import SixNimmtGame
from game.the_gang import TheGangGame
from game.take_time import TakeTimeGame
from game.eternal_decks import EternalDecksGame
from game.eternal_decks_data import ACTION_SCHEMA as ETERNAL_DECKS_ACTION_SCHEMA, CONFIG_SCHEMA as ETERNAL_DECKS_CONFIG_SCHEMA
from game.take_time_data import ACTION_SCHEMA as TAKE_TIME_ACTION_SCHEMA, CONFIG_SCHEMA as TAKE_TIME_CONFIG_SCHEMA
from game.things_in_rings import ThingsInRingsGame
from game.yahtzee import YahtzeeGame
from game.town77 import Town77Game, ACTION_SCHEMA as TOWN77_ACTION_SCHEMA, CONFIG_SCHEMA as TOWN77_CONFIG_SCHEMA

register_game(
    GameDefinition(
        game_id=BalatroGame.game_id,
        name="Balatro",
        name_zh="小丑牌",
        min_players=1,
        max_players=1,
        turn_mode="turn",
        action_schema=BALATRO_ACTION_SCHEMA,
        config_schema=BALATRO_CONFIG_SCHEMA,
        module=BalatroGame,
        serialize=BalatroGame.serialize,
        deserialize=BalatroGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=Town77Game.game_id, name="Town 77", name_zh="七彩小镇",
        min_players=1, max_players=5, turn_mode="turn",
        action_schema=TOWN77_ACTION_SCHEMA, config_schema=TOWN77_CONFIG_SCHEMA,
        module=Town77Game, serialize=Town77Game.serialize, deserialize=Town77Game.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=CockroachPokerGame.game_id,
        name="Cockroach Poker",
        name_zh="德国蟑螂",
        min_players=CockroachPokerGame.min_players,
        max_players=CockroachPokerGame.max_players,
        turn_mode="turn",
        action_schema=COCKROACH_POKER_ACTION_SCHEMA,
        config_schema=COCKROACH_POKER_CONFIG_SCHEMA,
        module=CockroachPokerGame,
        serialize=CockroachPokerGame.serialize,
        deserialize=CockroachPokerGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=RummikubGame.game_id,
        name="Rummikub",
        name_zh="拉密",
        min_players=RummikubGame.min_players,
        max_players=RummikubGame.max_players,
        turn_mode="turn",
        action_schema=RUMMIKUB_ACTION_SCHEMA,
        config_schema=RUMMIKUB_CONFIG_SCHEMA,
        module=RummikubGame,
        serialize=RummikubGame.serialize,
        deserialize=RummikubGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=ThatsLifeGame.game_id,
        name="That's Life! (Verflixxt!)",
        name_zh="糟了个糕",
        min_players=ThatsLifeGame.min_players,
        max_players=ThatsLifeGame.max_players,
        turn_mode="turn",
        action_schema=THATS_LIFE_ACTION_SCHEMA,
        config_schema=THATS_LIFE_CONFIG_SCHEMA,
        module=ThatsLifeGame,
        serialize=ThatsLifeGame.serialize,
        deserialize=ThatsLifeGame.deserialize,
    )
)
register_game(
    GameDefinition(
        game_id=CodenamesGame.game_id, name="Codenames", name_zh="行动代号",
        min_players=4, max_players=8, turn_mode="simultaneous",
        action_schema=CODENAMES_ACTION_SCHEMA, config_schema=CODENAMES_CONFIG_SCHEMA,
        module=CodenamesGame, serialize=CodenamesGame.serialize, deserialize=CodenamesGame.deserialize,
    )
)
register_game(
    GameDefinition(
        game_id=CodenamesDuetGame.game_id, name="Codenames: Duet", name_zh="行动代号：二重奏",
        min_players=CodenamesDuetGame.min_players, max_players=CodenamesDuetGame.max_players, turn_mode="turn",
        action_schema=CODENAMES_DUET_ACTION_SCHEMA, config_schema=CODENAMES_DUET_CONFIG_SCHEMA,
        module=CodenamesDuetGame, serialize=CodenamesDuetGame.serialize, deserialize=CodenamesDuetGame.deserialize,
    )
)
from game.chromino import ChrominoGame, ACTION_SCHEMA as CHROMINO_ACTION_SCHEMA, CONFIG_SCHEMA as CHROMINO_CONFIG_SCHEMA
from game.splendor import SplendorGame
from game.splendor_pokemon import PokemonSplendorGame
from game.pokemon_adventure import (
    PokemonAdventureGame,
    ACTION_SCHEMA as POKEMON_ADVENTURE_ACTION_SCHEMA,
    CONFIG_SCHEMA as POKEMON_ADVENTURE_CONFIG_SCHEMA,
)
from game.blokus import BlokusGame
from game.blitz_sketch import BlitzSketchGame
from game.bubble_shooter import (
    BubbleShooterGame,
    ACTION_SCHEMA as BUBBLE_SHOOTER_ACTION_SCHEMA,
    CONFIG_SCHEMA as BUBBLE_SHOOTER_CONFIG_SCHEMA,
)
from game.carcassonne import CarcassonneGame
from game.catan_starfarers import CatanStarfarersGame
from game.skull import SkullGame
from game.spirit_island import SpiritIslandGame
from game.spirit_island import ACTION_SCHEMA as SPIRIT_ISLAND_ACTION_SCHEMA, CONFIG_SCHEMA as SPIRIT_ISLAND_CONFIG_SCHEMA
from game.terra_nova import TerraNovaGame
from game.terra_nova import ACTION_SCHEMA as TERRA_NOVA_ACTION_SCHEMA, CONFIG_SCHEMA as TERRA_NOVA_CONFIG_SCHEMA
from game.subtext import SubtextGame
from game.trekking_history import TrekkingHistoryGame
from game.texas_holdem import TexasHoldemGame
from game.wavelength import WavelengthGame
from game.word_decode import WordDecodeGame
from game.wandering_towers import WanderingTowersGame
from game.semantic_guess import (
    ACTION_SCHEMA as SEMANTIC_GUESS_ACTION_SCHEMA,
    CONFIG_SCHEMA as SEMANTIC_GUESS_CONFIG_SCHEMA,
    SemanticGuessGame,
)
from game.tagiron import TagironGame
from game.tacta import TactaGame
from game.turing_machine import TuringMachineGame
from game.tucano import TucanoGame
from game.witchs_brew import WitchsBrewGame
from game.witch_cauldron import (
    WitchCauldronGame,
    ACTION_SCHEMA as WITCH_CAULDRON_ACTION_SCHEMA,
    CONFIG_SCHEMA as WITCH_CAULDRON_CONFIG_SCHEMA,
)
from game.wriggle_roulette import WriggleRouletteGame
from game.dare_words import (
    DareWordsGame,
    ACTION_SCHEMA as DARE_WORDS_ACTION_SCHEMA,
    CONFIG_SCHEMA as DARE_WORDS_CONFIG_SCHEMA,
)
from game.ticket_to_ride import (
    TicketToRideGame,
    ACTION_SCHEMA as TICKET_TO_RIDE_ACTION_SCHEMA,
    CONFIG_SCHEMA as TICKET_TO_RIDE_CONFIG_SCHEMA,
)
from game.give_me_or_him import (
    GiveMeOrHimGame,
    ACTION_SCHEMA as GIVE_ME_OR_HIM_ACTION_SCHEMA,
    CONFIG_SCHEMA as GIVE_ME_OR_HIM_CONFIG_SCHEMA,
)
from game.twelve_rivers import (
    TwelveRiversGame,
    ACTION_SCHEMA as TWELVE_RIVERS_ACTION_SCHEMA,
    CONFIG_SCHEMA as TWELVE_RIVERS_CONFIG_SCHEMA,
)
from game.dadada import (
    DadadaGame,
    ACTION_SCHEMA as DADADA_ACTION_SCHEMA,
    CONFIG_SCHEMA as DADADA_CONFIG_SCHEMA,
)
from game.trio import (
    TrioGame,
    ACTION_SCHEMA as TRIO_ACTION_SCHEMA,
    CONFIG_SCHEMA as TRIO_CONFIG_SCHEMA,
)
from game.entropy_cats import (
    EntropyCatsGame,
    ACTION_SCHEMA as ENTROPY_CATS_ACTION_SCHEMA,
    CONFIG_SCHEMA as ENTROPY_CATS_CONFIG_SCHEMA,
)
from game.find_diff import (
    FindDiffGame,
    ACTION_SCHEMA as FIND_DIFF_ACTION_SCHEMA,
    CONFIG_SCHEMA as FIND_DIFF_CONFIG_SCHEMA,
)
from game.mushroom_picking import (
    MushroomPickingGame,
    ACTION_SCHEMA as MUSHROOM_PICKING_ACTION_SCHEMA,
    CONFIG_SCHEMA as MUSHROOM_PICKING_CONFIG_SCHEMA,
)
from game.mushroom_fight import (
    MushroomFightGame,
    ACTION_SCHEMA as MUSHROOM_FIGHT_ACTION_SCHEMA,
    CONFIG_SCHEMA as MUSHROOM_FIGHT_CONFIG_SCHEMA,
)
from game.factory_funner import (
    FactoryFunnerGame,
    ACTION_SCHEMA as FACTORY_FUNNER_ACTION_SCHEMA,
    CONFIG_SCHEMA as FACTORY_FUNNER_CONFIG_SCHEMA,
)
from game.bag_of_chips import (
    BagOfChipsGame,
    ACTION_SCHEMA as BAG_OF_CHIPS_ACTION_SCHEMA,
    CONFIG_SCHEMA as BAG_OF_CHIPS_CONFIG_SCHEMA,
)
from game.for_northwood import (
    ForNorthwoodGame,
    ACTION_SCHEMA as FOR_NORTHWOOD_ACTION_SCHEMA,
    CONFIG_SCHEMA as FOR_NORTHWOOD_CONFIG_SCHEMA,
)

register_game(
    GameDefinition(
        game_id=BagOfChipsGame.game_id,
        name="Bag of Chips",
        name_zh="来包洋芋片",
        min_players=BagOfChipsGame.min_players,
        max_players=BagOfChipsGame.max_players,
        turn_mode="simultaneous",
        action_schema=BAG_OF_CHIPS_ACTION_SCHEMA,
        config_schema=BAG_OF_CHIPS_CONFIG_SCHEMA,
        module=BagOfChipsGame,
        serialize=BagOfChipsGame.serialize,
        deserialize=BagOfChipsGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=MachiKoroGame.game_id,
        name="Machi Koro",
        name_zh="骰子街",
        min_players=MachiKoroGame.min_players,
        max_players=MachiKoroGame.max_players,
        turn_mode="turn",
        action_schema=MACHI_KORO_ACTION_SCHEMA,
        config_schema=MACHI_KORO_CONFIG_SCHEMA,
        module=MachiKoroGame,
        serialize=MachiKoroGame.serialize,
        deserialize=MachiKoroGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=MarrakechGame.game_id,
        name="Marrakech",
        name_zh="马拉喀什",
        min_players=MarrakechGame.min_players,
        max_players=MarrakechGame.max_players,
        turn_mode="turn",
        action_schema=MARRAKECH_ACTION_SCHEMA,
        config_schema=MARRAKECH_CONFIG_SCHEMA,
        module=MarrakechGame,
        serialize=MarrakechGame.serialize,
        deserialize=MarrakechGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=WerewolfGame.game_id, name="Werewolf", name_zh="狼人杀",
        min_players=WerewolfGame.min_players, max_players=WerewolfGame.max_players,
        turn_mode="simultaneous", action_schema=WEREWOLF_ACTION_SCHEMA,
        config_schema=WEREWOLF_CONFIG_SCHEMA, module=WerewolfGame,
        serialize=WerewolfGame.serialize, deserialize=WerewolfGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=GiveMeOrHimGame.game_id,
        name="Give Me! Or Him?",
        name_zh="给我！还是他？",
        min_players=GiveMeOrHimGame.min_players,
        max_players=GiveMeOrHimGame.max_players,
        turn_mode="turn",
        action_schema=GIVE_ME_OR_HIM_ACTION_SCHEMA,
        config_schema=GIVE_ME_OR_HIM_CONFIG_SCHEMA,
        module=GiveMeOrHimGame,
        serialize=GiveMeOrHimGame.serialize,
        deserialize=GiveMeOrHimGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=DadadaGame.game_id,
        name="DADADA",
        name_zh="哒哒哒",
        min_players=DadadaGame.min_players,
        max_players=DadadaGame.max_players,
        turn_mode="turn",
        action_schema=DADADA_ACTION_SCHEMA,
        config_schema=DADADA_CONFIG_SCHEMA,
        module=DadadaGame,
        serialize=DadadaGame.serialize,
        deserialize=DadadaGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=TwelveRiversGame.game_id,
        name="12 Rivers",
        name_zh="十二河谷",
        min_players=TwelveRiversGame.min_players,
        max_players=TwelveRiversGame.max_players,
        turn_mode="turn",
        action_schema=TWELVE_RIVERS_ACTION_SCHEMA,
        config_schema=TWELVE_RIVERS_CONFIG_SCHEMA,
        module=TwelveRiversGame,
        serialize=TwelveRiversGame.serialize,
        deserialize=TwelveRiversGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=TicketToRideGame.game_id,
        name="Ticket to Ride",
        name_zh="铁路环游",
        min_players=TicketToRideGame.min_players,
        max_players=TicketToRideGame.max_players,
        turn_mode="turn",
        action_schema=TICKET_TO_RIDE_ACTION_SCHEMA,
        config_schema=TICKET_TO_RIDE_CONFIG_SCHEMA,
        module=TicketToRideGame,
        serialize=TicketToRideGame.serialize,
        deserialize=TicketToRideGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=ChrominoGame.game_id,
        name="Chromino",
        name_zh="缤纷多米诺",
        min_players=ChrominoGame.min_players,
        max_players=ChrominoGame.max_players,
        turn_mode="turn",
        action_schema=CHROMINO_ACTION_SCHEMA,
        config_schema=CHROMINO_CONFIG_SCHEMA,
        module=ChrominoGame,
        serialize=ChrominoGame.serialize,
        deserialize=ChrominoGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=DiceThroneGame.game_id, name="Dice Throne", name_zh="王权骰铸",
        min_players=2, max_players=2, turn_mode="turn",
        action_schema=DICE_THRONE_ACTION_SCHEMA, config_schema=DICE_THRONE_CONFIG_SCHEMA,
        module=DiceThroneGame, serialize=DiceThroneGame.serialize, deserialize=DiceThroneGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=TheMindGame.game_id, name="The Mind", name_zh="心意相通",
        min_players=2, max_players=4, turn_mode="simultaneous",
        action_schema=THE_MIND_ACTION_SCHEMA, config_schema=THE_MIND_CONFIG_SCHEMA,
        module=TheMindGame, serialize=TheMindGame.serialize, deserialize=TheMindGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=MoshimoYushaGame.game_id,
        name="If You Have a Brave",
        name_zh="如果勇者在的话就好了",
        min_players=MoshimoYushaGame.min_players,
        max_players=MoshimoYushaGame.max_players,
        turn_mode="simultaneous",
        action_schema=MOSHIMO_YUSHA_ACTION_SCHEMA,
        config_schema=MOSHIMO_YUSHA_CONFIG_SCHEMA,
        module=MoshimoYushaGame,
        serialize=MoshimoYushaGame.serialize,
        deserialize=MoshimoYushaGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=NightOfTheNinjaGame.game_id, name="Night of the Ninja", name_zh="忍者杀",
        min_players=4, max_players=11, turn_mode="simultaneous",
        action_schema=NIGHT_NINJA_ACTION_SCHEMA, config_schema=NIGHT_NINJA_CONFIG_SCHEMA,
        module=NightOfTheNinjaGame, serialize=NightOfTheNinjaGame.serialize, deserialize=NightOfTheNinjaGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=MallOfHorrorGame.game_id, name="Mall of Horror", name_zh="僵尸商场",
        min_players=3, max_players=6, turn_mode="simultaneous",
        action_schema=MALL_OF_HORROR_ACTION_SCHEMA, config_schema=MALL_OF_HORROR_CONFIG_SCHEMA,
        module=MallOfHorrorGame, serialize=MallOfHorrorGame.serialize, deserialize=MallOfHorrorGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=GloomhavenGame.game_id, name="Gloomhaven", name_zh="幽港迷城",
        min_players=1, max_players=4, turn_mode="turn",
        action_schema=GLOOMHAVEN_ACTION_SCHEMA, config_schema=GLOOMHAVEN_CONFIG_SCHEMA,
        module=GloomhavenGame, serialize=GloomhavenGame.serialize, deserialize=GloomhavenGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=ExplodingKittensGame.game_id, name="Exploding Kittens", name_zh="爆炸猫",
        min_players=2, max_players=5, turn_mode="turn",
        action_schema=EXPLODING_KITTENS_ACTION_SCHEMA, config_schema=EXPLODING_KITTENS_CONFIG_SCHEMA,
        module=ExplodingKittensGame, serialize=ExplodingKittensGame.serialize, deserialize=ExplodingKittensGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=TheCrewGame.game_id, name="The Crew (1 / 2)", name_zh="宇航员",
        min_players=2, max_players=5, turn_mode="turn",
        action_schema=THE_CREW_ACTION_SCHEMA, config_schema=THE_CREW_CONFIG_SCHEMA,
        module=TheCrewGame, serialize=TheCrewGame.serialize, deserialize=TheCrewGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=MaskmenGame.game_id, name="Maskmen", name_zh="面具摔跤手",
        min_players=2, max_players=6, turn_mode="turn",
        action_schema=MASKMEN_ACTION_SCHEMA, config_schema=MASKMEN_CONFIG_SCHEMA,
        module=MaskmenGame, serialize=MaskmenGame.serialize, deserialize=MaskmenGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=NatsumemoGame.game_id, name="Natsumemo", name_zh="暑假日记",
        min_players=3, max_players=6, turn_mode="simultaneous",
        action_schema=NATSUMEMO_ACTION_SCHEMA, config_schema=NATSUMEMO_CONFIG_SCHEMA,
        module=NatsumemoGame, serialize=NatsumemoGame.serialize, deserialize=NatsumemoGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=StartupsGame.game_id, name="Startups", name_zh="初创公司",
        min_players=3, max_players=7, turn_mode="turn",
        action_schema=STARTUPS_ACTION_SCHEMA, config_schema=STARTUPS_CONFIG_SCHEMA,
        module=StartupsGame, serialize=StartupsGame.serialize, deserialize=StartupsGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=SkullKingGame.game_id, name="Skull King", name_zh="骷髅王",
        min_players=2, max_players=8, turn_mode="turn",
        action_schema=SKULL_KING_ACTION_SCHEMA, config_schema=SKULL_KING_CONFIG_SCHEMA,
        module=SkullKingGame, serialize=SkullKingGame.serialize, deserialize=SkullKingGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=MindTheLinesGame.game_id, name="Mind the Lines", name_zh="出神入画",
        min_players=2, max_players=8, turn_mode="simultaneous",
        action_schema=MIND_THE_LINES_ACTION_SCHEMA, config_schema=MIND_THE_LINES_CONFIG_SCHEMA,
        module=MindTheLinesGame, serialize=MindTheLinesGame.serialize, deserialize=MindTheLinesGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=PowerGridGame.game_id, name="Power Grid", name_zh="电力公司",
        min_players=2, max_players=6, turn_mode="turn",
        action_schema=POWER_GRID_ACTION_SCHEMA, config_schema=POWER_GRID_CONFIG_SCHEMA,
        module=PowerGridGame, serialize=PowerGridGame.serialize, deserialize=PowerGridGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=NoThanksGame.game_id, name="No Thanks!", name_zh="不了不了",
        min_players=NoThanksGame.min_players, max_players=NoThanksGame.max_players,
        turn_mode="turn", action_schema=NO_THANKS_ACTION_SCHEMA,
        config_schema=NO_THANKS_CONFIG_SCHEMA, module=NoThanksGame,
        serialize=NoThanksGame.serialize, deserialize=NoThanksGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=BohnanzaGame.game_id, name="Bohnanza", name_zh="种豆得金（纸牌版）",
        min_players=BohnanzaGame.min_players, max_players=BohnanzaGame.max_players,
        turn_mode="turn", action_schema=BOHNANZA_ACTION_SCHEMA,
        config_schema=BOHNANZA_CONFIG_SCHEMA, module=BohnanzaGame,
        serialize=BohnanzaGame.serialize, deserialize=BohnanzaGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=NotAHatGame.game_id, name="That's Not a Hat", name_zh="似帽非帽",
        min_players=NotAHatGame.min_players, max_players=NotAHatGame.max_players,
        turn_mode="turn", action_schema=NOT_A_HAT_ACTION_SCHEMA,
        config_schema=NOT_A_HAT_CONFIG_SCHEMA, module=NotAHatGame,
        serialize=NotAHatGame.serialize, deserialize=NotAHatGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=AFeastForOdinGame.game_id, name="A Feast for Odin", name_zh="奥丁的盛宴",
        min_players=1, max_players=4, turn_mode="turn",
        action_schema=ODIN_ACTION_SCHEMA, config_schema=ODIN_CONFIG_SCHEMA,
        module=AFeastForOdinGame, serialize=AFeastForOdinGame.serialize, deserialize=AFeastForOdinGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=OrlojGame.game_id, name="Orloj: The Prague Astronomical Clock", name_zh="布拉格天文钟",
        min_players=2, max_players=4, turn_mode="turn",
        action_schema=ORLOJ_ACTION_SCHEMA, config_schema=ORLOJ_CONFIG_SCHEMA,
        module=OrlojGame, serialize=OrlojGame.serialize, deserialize=OrlojGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=ChallengersGame.game_id, name="Challengers!", name_zh="冠军挑战者",
        min_players=1, max_players=8, turn_mode="simultaneous",
        action_schema=CHALLENGERS_ACTION_SCHEMA, config_schema=CHALLENGERS_CONFIG_SCHEMA,
        module=ChallengersGame, serialize=ChallengersGame.serialize,
        deserialize=ChallengersGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=DuneImperiumGame.game_id, name="Dune: Imperium", name_zh="沙丘：帝国",
        min_players=2, max_players=4, turn_mode="turn",
        action_schema=DUNE_IMPERIUM_ACTION_SCHEMA, config_schema=DUNE_IMPERIUM_CONFIG_SCHEMA,
        module=DuneImperiumGame, serialize=DuneImperiumGame.serialize,
        deserialize=DuneImperiumGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=GrandAustriaHotelGame.game_id, name="Grand Austria Hotel", name_zh="奥地利大饭店",
        min_players=2, max_players=4, turn_mode="turn",
        action_schema=GRAND_AUSTRIA_ACTION_SCHEMA, config_schema=GRAND_AUSTRIA_CONFIG_SCHEMA,
        module=GrandAustriaHotelGame, serialize=GrandAustriaHotelGame.serialize,
        deserialize=GrandAustriaHotelGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=HiveGame.game_id,
        name="Hive",
        name_zh="昆虫棋",
        min_players=HiveGame.min_players,
        max_players=HiveGame.max_players,
        turn_mode="turn",
        action_schema=HIVE_ACTION_SCHEMA,
        config_schema=HIVE_CONFIG_SCHEMA,
        module=HiveGame,
        serialize=HiveGame.serialize,
        deserialize=HiveGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=LasVegasGame.game_id,
        name="Las Vegas",
        name_zh="拉斯维加斯",
        min_players=LasVegasGame.min_players,
        max_players=LasVegasGame.max_players,
        turn_mode="turn",
        action_schema=LAS_VEGAS_ACTION_SCHEMA,
        config_schema=LAS_VEGAS_CONFIG_SCHEMA,
        module=LasVegasGame,
        serialize=LasVegasGame.serialize,
        deserialize=LasVegasGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=ModernArtGame.game_id,
        name="Modern Art",
        name_zh="现代艺术",
        min_players=ModernArtGame.min_players,
        max_players=ModernArtGame.max_players,
        turn_mode="turn",
        action_schema=MODERN_ART_ACTION_SCHEMA,
        config_schema=MODERN_ART_CONFIG_SCHEMA,
        module=ModernArtGame,
        serialize=ModernArtGame.serialize,
        deserialize=ModernArtGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=ForSaleGame.game_id,
        name="For Sale",
        name_zh="地产达人",
        min_players=ForSaleGame.min_players,
        max_players=ForSaleGame.max_players,
        turn_mode="turn",
        action_schema=FOR_SALE_ACTION_SCHEMA,
        config_schema=FOR_SALE_CONFIG_SCHEMA,
        module=ForSaleGame,
        serialize=ForSaleGame.serialize,
        deserialize=ForSaleGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=CheatyMagesGame.game_id,
        name="Cheaty Mages!",
        name_zh="诈赌巫师",
        min_players=CheatyMagesGame.min_players,
        max_players=CheatyMagesGame.max_players,
        turn_mode="turn",
        action_schema=CHEATY_MAGES_ACTION_SCHEMA,
        config_schema=CHEATY_MAGES_CONFIG_SCHEMA,
        module=CheatyMagesGame,
        serialize=CheatyMagesGame.serialize,
        deserialize=CheatyMagesGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=LoveLetterGame.game_id,
        name="Love Letter",
        name_zh="情书",
        min_players=LoveLetterGame.min_players,
        max_players=LoveLetterGame.max_players,
        turn_mode="turn",
        action_schema=LOVE_LETTER_ACTION_SCHEMA,
        config_schema=LOVE_LETTER_CONFIG_SCHEMA,
        module=LoveLetterGame,
        serialize=LoveLetterGame.serialize,
        deserialize=LoveLetterGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=TerraNovaGame.game_id,
        name="Terra Nova",
        name_zh="神秘小地",
        min_players=TerraNovaGame.min_players,
        max_players=TerraNovaGame.max_players,
        turn_mode="turn",
        action_schema=TERRA_NOVA_ACTION_SCHEMA,
        config_schema=TERRA_NOVA_CONFIG_SCHEMA,
        module=TerraNovaGame,
        serialize=TerraNovaGame.serialize,
        deserialize=TerraNovaGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=BoomerangAustraliaGame.game_id,
        name="Boomerang: Australia",
        name_zh="世界巡游（澳洲）",
        min_players=BoomerangAustraliaGame.min_players,
        max_players=BoomerangAustraliaGame.max_players,
        turn_mode="simultaneous",
        action_schema=BOOMERANG_AUSTRALIA_ACTION_SCHEMA,
        config_schema=BOOMERANG_AUSTRALIA_CONFIG_SCHEMA,
        module=BoomerangAustraliaGame,
        serialize=BoomerangAustraliaGame.serialize,
        deserialize=BoomerangAustraliaGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=SpiritIslandGame.game_id,
        name="Spirit Island",
        name_zh="灵迹岛",
        min_players=SpiritIslandGame.min_players,
        max_players=SpiritIslandGame.max_players,
        turn_mode="simultaneous",
        action_schema=SPIRIT_ISLAND_ACTION_SCHEMA,
        config_schema=SPIRIT_ISLAND_CONFIG_SCHEMA,
        module=SpiritIslandGame,
        serialize=SpiritIslandGame.serialize,
        deserialize=SpiritIslandGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=RedDoorsGame.game_id,
        name="Red Doors and the Murderer's Key",
        name_zh="红色的门和杀人鬼的钥匙",
        min_players=RedDoorsGame.min_players,
        max_players=RedDoorsGame.max_players,
        turn_mode="turn",
        action_schema=RED_DOORS_ACTION_SCHEMA,
        config_schema=RED_DOORS_CONFIG_SCHEMA,
        module=RedDoorsGame,
        serialize=RedDoorsGame.serialize,
        deserialize=RedDoorsGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=CryptidGame.game_id,
        name="Cryptid",
        name_zh="诡影寻踪",
        min_players=CryptidGame.min_players,
        max_players=CryptidGame.max_players,
        turn_mode="turn",
        action_schema=CRYPTID_ACTION_SCHEMA,
        config_schema=CRYPTID_CONFIG_SCHEMA,
        module=CryptidGame,
        serialize=CryptidGame.serialize,
        deserialize=CryptidGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=PonziSchemeGame.game_id,
        name="Ponzi Scheme",
        name_zh="庞氏骗局",
        min_players=PonziSchemeGame.min_players,
        max_players=PonziSchemeGame.max_players,
        turn_mode="turn",
        action_schema=PONZI_SCHEME_ACTION_SCHEMA,
        config_schema=PONZI_SCHEME_CONFIG_SCHEMA,
        module=PonziSchemeGame,
        serialize=PonziSchemeGame.serialize,
        deserialize=PonziSchemeGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=EternalDecksGame.game_id,
        name="Eternal Decks",
        name_zh="永恒牌",
        min_players=EternalDecksGame.min_players,
        max_players=EternalDecksGame.max_players,
        turn_mode="turn",
        action_schema=ETERNAL_DECKS_ACTION_SCHEMA,
        config_schema=ETERNAL_DECKS_CONFIG_SCHEMA,
        module=EternalDecksGame,
        serialize=EternalDecksGame.serialize,
        deserialize=EternalDecksGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=TakeTimeGame.game_id,
        name="Take Time",
        name_zh="时序谜局",
        min_players=TakeTimeGame.min_players,
        max_players=TakeTimeGame.max_players,
        turn_mode="turn",
        action_schema=TAKE_TIME_ACTION_SCHEMA,
        config_schema=TAKE_TIME_CONFIG_SCHEMA,
        module=TakeTimeGame,
        serialize=TakeTimeGame.serialize,
        deserialize=TakeTimeGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=GaiaProjectGame.game_id,
        name="Gaia Project",
        name_zh="盖亚计划",
        min_players=GaiaProjectGame.min_players,
        max_players=GaiaProjectGame.max_players,
        turn_mode="turn",
        action_schema=GAIA_PROJECT_ACTION_SCHEMA,
        config_schema=GAIA_PROJECT_CONFIG_SCHEMA,
        module=GaiaProjectGame,
        serialize=GaiaProjectGame.serialize,
        deserialize=GaiaProjectGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=CastlesOfBurgundyGame.game_id,
        name="The Castles of Burgundy",
        name_zh="勃艮第城堡",
        min_players=CastlesOfBurgundyGame.min_players,
        max_players=CastlesOfBurgundyGame.max_players,
        turn_mode="turn",
        action_schema=BURGUNDY_ACTION_SCHEMA,
        config_schema=BURGUNDY_CONFIG_SCHEMA,
        module=CastlesOfBurgundyGame,
        serialize=CastlesOfBurgundyGame.serialize,
        deserialize=CastlesOfBurgundyGame.deserialize,
    )
)

ACQUIRE_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "play_tile"},
                "tile": {"type": "string", "minLength": 2, "maxLength": 3},
            },
            "required": ["type", "tile"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "choose_chain"},
                "chain_id": {"type": "string", "enum": ["worldwide", "sackson", "festival", "imperial", "american", "continental", "tower"]},
            },
            "required": ["type", "chain_id"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "dispose_stock"},
                "sell": {"type": "integer", "minimum": 0},
                "trade": {"type": "integer", "minimum": 0},
                "hold": {"type": "integer", "minimum": 0},
            },
            "required": ["type", "sell", "trade", "hold"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "buy_stocks"},
                "chain_ids": {
                    "type": "array",
                    "items": {"type": "string", "enum": ["worldwide", "sackson", "festival", "imperial", "american", "continental", "tower"]},
                    "maxItems": 3,
                },
                "declare_end": {"type": "boolean"},
            },
            "required": ["type", "chain_ids", "declare_end"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "end_turn"},
                "declare_end": {"type": "boolean"},
            },
            "required": ["type", "declare_end"],
            "additionalProperties": False,
        },
    ],
}

ACQUIRE_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "seed": {
            "oneOf": [
                {"type": "integer"},
                {"type": "string", "minLength": 1, "maxLength": 80},
            ]
        }
    },
    "additionalProperties": False,
}

HIGH_SOCIETY_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "bid"},
                "money_values": {
                    "type": "array",
                    "items": {"type": "integer", "enum": [1000, 2000, 3000, 4000, 6000, 8000, 10000, 12000, 15000, 20000, 25000]},
                    "minItems": 1,
                    "uniqueItems": True,
                },
            },
            "required": ["type", "money_values"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "pass"}}, "required": ["type"], "additionalProperties": False},
        {
            "type": "object",
            "properties": {
                "type": {"const": "choose_faux_pas_discard"},
                "card_id": {"type": "string", "pattern": "^luxury_(10|[1-9])$"},
            },
            "required": ["type", "card_id"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "next_round"}}, "required": ["type"], "additionalProperties": False},
    ],
}

HIGH_SOCIETY_CONFIG_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
}

POISON_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "play_card"},
                "card_id": {
                    "type": "string",
                    "pattern": r"^poison-(?:(?:red|blue|purple)-(?:1|2|4|5|7)|toxic-4)-\d{2}$",
                    "maxLength": 32,
                },
                "cauldron_index": {"type": "integer", "minimum": 0, "maximum": 2},
            },
            "required": ["type", "card_id", "cauldron_index"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "next_round"}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "play_again"}},
            "required": ["type"],
            "additionalProperties": False,
        },
    ],
}

POISON_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "seed": {
            "oneOf": [
                {"type": "integer"},
                {"type": "string", "minLength": 1, "maxLength": 80},
            ]
        }
    },
    "additionalProperties": False,
}

BOHNANZA_DICE_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {"type": {"const": "roll"}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "save_dice"},
                "die_ids": {
                    "type": "array",
                    "items": {"type": "string", "pattern": r"^(?:dark-[12]|light-[123])$"},
                    "minItems": 1,
                    "maxItems": 5,
                    "uniqueItems": True,
                },
            },
            "required": ["type", "die_ids"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "repeat_roll"}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "harvest"}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "keep_growing"}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "play_again"}},
            "required": ["type"],
            "additionalProperties": False,
        },
    ],
}

BOHNANZA_DICE_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "seed": {
            "oneOf": [
                {"type": "integer"},
                {"type": "string", "minLength": 1, "maxLength": 80},
            ]
        }
    },
    "additionalProperties": False,
}

EMERALD_SKULLS_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "buy_dice"},
                "count": {"type": "integer", "minimum": 3, "maximum": 7},
            },
            "required": ["type", "count"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "place_bet"},
                "bet_id": {
                    "type": "string",
                    "enum": [
                        "pick_bust",
                        "mad_nargash",
                        "grim_grin",
                        "emerald_skull",
                        "busted_fowl",
                        "final_jewel",
                        "empty_hands",
                        "empty_shiny",
                    ],
                },
            },
            "required": ["type", "bet_id"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "roll"}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "place_dice"},
                "level": {"type": "integer", "minimum": 1, "maximum": 5},
                "die_ids": {
                    "type": "array",
                    "items": {"type": "string", "pattern": "^die-[1-7]$"},
                    "minItems": 1,
                    "maxItems": 7,
                    "uniqueItems": True,
                },
            },
            "required": ["type", "level", "die_ids"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "spend_reroll_cube"}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "pick_nose"},
                "die_id": {"type": "string", "pattern": "^die-[1-7]$"},
            },
            "required": ["type", "die_id"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"enum": ["pass_bet", "continue_roll", "chicken_out", "accept_bust", "next_turn", "play_again"]}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "choose_payout"},
                "option_id": {
                    "type": "string",
                    "enum": ["standard", "mad_nargash", "grim_grin", "emerald_skull"],
                },
            },
            "required": ["type", "option_id"],
            "additionalProperties": False,
        },
    ],
}

EMERALD_SKULLS_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "seed": {
            "oneOf": [
                {"type": "integer"},
                {"type": "string", "minLength": 1, "maxLength": 80},
            ]
        }
    },
    "additionalProperties": False,
}

WRIGGLE_ROULETTE_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "grab"},
                "count": {"type": "integer", "minimum": 0, "maximum": 6},
                "cycle_no": {"type": "integer", "minimum": 1},
            },
            "required": ["type", "count", "cycle_no"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "ready_reveal"},
                "cycle_no": {"type": "integer", "minimum": 1},
            },
            "required": ["type", "cycle_no"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "next_round"},
                "round_no": {"type": "integer", "minimum": 1},
            },
            "required": ["type", "round_no"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "play_again"}},
            "required": ["type"],
            "additionalProperties": False,
        },
    ],
}

WRIGGLE_ROULETTE_CONFIG_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
}

CATAN_STARFARERS_RESOURCE_BUNDLE_SCHEMA = {
    "type": "object",
    "properties": {
        resource: {"type": "integer", "minimum": 0, "maximum": 20}
        for resource in ("ore", "fuel", "carbon", "food", "goods")
    },
    "additionalProperties": False,
}

CATAN_STARFARERS_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {
                    "enum": [
                        "roll_production",
                        "cancel_trade_offer",
                        "start_flight",
                        "read_encounter_prompt",
                        "reveal_encounter_result",
                        "end_flight",
                        "next_turn",
                        "play_again",
                        "withdraw_trade_response",
                    ]
                }
            },
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "discard_resources"},
                "resources": CATAN_STARFARERS_RESOURCE_BUNDLE_SCHEMA,
            },
            "required": ["type", "resources"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "choose_steal_target"},
                "target_player_id": {"type": "string", "minLength": 1, "maxLength": 80},
            },
            "required": ["type", "target_player_id"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "open_trade_offer"},
                "give": CATAN_STARFARERS_RESOURCE_BUNDLE_SCHEMA,
                "want": CATAN_STARFARERS_RESOURCE_BUNDLE_SCHEMA,
            },
            "required": ["type", "give", "want"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "submit_trade_response"},
                "response": {"type": "string", "enum": ["accept", "counter"]},
                "give": CATAN_STARFARERS_RESOURCE_BUNDLE_SCHEMA,
                "want": CATAN_STARFARERS_RESOURCE_BUNDLE_SCHEMA,
            },
            "required": ["type", "response"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "accept_trade_response"},
                "response_player_id": {"type": "string", "minLength": 1, "maxLength": 80},
            },
            "required": ["type", "response_player_id"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "trade_with_supply"},
                "give_resource": {"type": "string", "enum": ["ore", "fuel", "carbon", "food", "goods"]},
                "receive_resource": {"type": "string", "enum": ["ore", "fuel", "carbon", "food", "goods"]},
            },
            "required": ["type", "give_resource", "receive_resource"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "build_ship"},
                "ship_type": {"type": "string", "enum": ["colony", "trade"]},
                "spaceport_id": {"type": "string", "minLength": 1, "maxLength": 160},
                "node_id": {"type": "string", "minLength": 1, "maxLength": 80},
            },
            "required": ["type", "ship_type", "spaceport_id", "node_id"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "build_spaceport"},
                "colony_id": {"type": "string", "minLength": 1, "maxLength": 160},
            },
            "required": ["type", "colony_id"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "build_upgrade"},
                "upgrade_type": {"type": "string", "enum": ["booster", "cannon", "freight"]},
            },
            "required": ["type", "upgrade_type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "choose_encounter"},
                "choice": {"type": "string", "minLength": 1, "maxLength": 40},
            },
            "required": ["type", "choice"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "move_ship_step"},
                "ship_id": {"type": "string", "minLength": 1, "maxLength": 160},
                "node_id": {"type": "string", "minLength": 1, "maxLength": 80},
            },
            "required": ["type", "ship_id", "node_id"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"enum": ["finish_ship_move", "establish_colony", "establish_trade_station"]},
                "ship_id": {"type": "string", "minLength": 1, "maxLength": 160},
            },
            "required": ["type", "ship_id"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "choose_friendship_card"},
                "card_id": {"type": "string", "minLength": 1, "maxLength": 80},
            },
            "required": ["type", "card_id"],
            "additionalProperties": False,
        },
    ],
}

CATAN_STARFARERS_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "setup_mode": {
            "type": "string",
            "enum": ["beginner", "strategic", "explorer", "wild_space"],
        },
        "language": {"type": "string", "enum": ["en", "zh"]},
    },
    "additionalProperties": False,
}

BOMB_BUSTERS_WIRE_ID_SCHEMA = {
    "type": "string",
    "pattern": r"^w-[0-9a-f]{16}$",
    "maxLength": 18,
}

BOMB_BUSTERS_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "place_initial_info"},
                "wire_id": BOMB_BUSTERS_WIRE_ID_SCHEMA,
                "label": {"type": "string", "maxLength": 8},
            },
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "dual_cut"},
                "own_wire_id": BOMB_BUSTERS_WIRE_ID_SCHEMA,
                "target_wire_id": BOMB_BUSTERS_WIRE_ID_SCHEMA,
                "declaration": {"type": "string", "maxLength": 8},
                "number_cards": {"type": "array", "items": {"type": "integer", "minimum": 1, "maximum": 12}, "minItems": 2, "maxItems": 2, "uniqueItems": True},
                "recipient_id": {"type": "string", "maxLength": 100},
            },
            "required": ["type", "own_wire_id", "target_wire_id"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "double_detector_cut"},
                "own_wire_id": BOMB_BUSTERS_WIRE_ID_SCHEMA,
                "number_cards": {"type": "array", "items": {"type": "integer", "minimum": 1, "maximum": 12}, "minItems": 2, "maxItems": 2, "uniqueItems": True},
                "recipient_id": {"type": "string", "maxLength": 100},
                "target_wire_ids": {
                    "type": "array",
                    "items": BOMB_BUSTERS_WIRE_ID_SCHEMA,
                    "minItems": 2,
                    "maxItems": 2,
                    "uniqueItems": True,
                },
            },
            "required": ["type", "own_wire_id", "target_wire_ids"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "resolve_detector_choice"},
                "wire_id": BOMB_BUSTERS_WIRE_ID_SCHEMA,
            },
            "required": ["type", "wire_id"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "solo_cut"},
                "number_cards": {"type": "array", "items": {"type": "integer", "minimum": 1, "maximum": 12}, "minItems": 2, "maxItems": 2, "uniqueItems": True},
                "recipient_id": {"type": "string", "maxLength": 100},
                "wire_ids": {
                    "type": "array",
                    "items": BOMB_BUSTERS_WIRE_ID_SCHEMA,
                    "minItems": 2,
                    "maxItems": 4,
                    "uniqueItems": True,
                },
            },
            "required": ["type", "wire_ids"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "reveal_red_wires"}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "continue_mission"}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"enum": ["mission_choice", "special_cut", "use_equipment"]},
                "choice": {"type": ["string", "integer"]},
                "equipment_id": {"type": "string", "maxLength": 40},
                "wire_id": BOMB_BUSTERS_WIRE_ID_SCHEMA,
                "own_wire_id": BOMB_BUSTERS_WIRE_ID_SCHEMA,
                "target_wire_id": BOMB_BUSTERS_WIRE_ID_SCHEMA,
                "wire_ids": {"type": "array", "items": BOMB_BUSTERS_WIRE_ID_SCHEMA, "maxItems": 70, "uniqueItems": True},
                "own_wire_ids": {"type": "array", "items": BOMB_BUSTERS_WIRE_ID_SCHEMA, "maxItems": 2, "uniqueItems": True},
                "target_wire_ids": {"type": "array", "items": BOMB_BUSTERS_WIRE_ID_SCHEMA, "maxItems": 70, "uniqueItems": True},
                "number_cards": {"type": "array", "items": {"type": "integer", "minimum": 1, "maximum": 12}, "minItems": 2, "maxItems": 2, "uniqueItems": True},
                "player_id": {"type": "string", "maxLength": 100},
                "recipient_id": {"type": "string", "maxLength": 100},
                "player_ids": {"type": "array", "items": {"type": "string", "maxLength": 100}, "maxItems": 2, "uniqueItems": True},
                "rack_id": {"type": "string", "maxLength": 120},
                "constraint": {"enum": list("ABCDEFGHIJKL") + ["none"]},
                "value": {"type": "integer", "minimum": 1, "maximum": 12},
                "amount": {"type": "integer", "minimum": -3, "maximum": 3},
                "declaration": {"type": "string", "maxLength": 8},
            },
            "required": ["type"],
            "additionalProperties": False,
        },
    ],
}

BOMB_BUSTERS_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "practice_preset": {
            "type": "string",
            "enum": ["short_practice", "standard_practice", "high_risk_practice"],
        },
        "mission_id": {"type": "integer", "minimum": 1, "maximum": 66},
    },
    "additionalProperties": False,
}

FELIX_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "choose_card"},
                "card_id": {"type": "string", "minLength": 3, "maxLength": 40},
            },
            "required": ["type", "card_id"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "bid"},
                "amount": {"type": "integer", "minimum": 1, "maximum": 200},
            },
            "required": ["type", "amount"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "pass"}}, "required": ["type"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "buy_for_one"}}, "required": ["type"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "next_round"}}, "required": ["type"], "additionalProperties": False},
    ],
}

FELIX_CONFIG_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
}

TACTA_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "place_card"},
                "deck_end": {"type": "string", "enum": ["top", "bottom"]},
                "face": {"type": "string", "enum": ["front", "back"]},
                "source_connector_id": {"type": "string", "pattern": "^c[0-9]+$"},
                "target_card_id": {"type": "string", "minLength": 3, "maxLength": 80},
                "target_connector_id": {"type": "string", "pattern": "^c[0-9]+$"},
                "symmetry_index": {"type": "integer", "minimum": 0, "maximum": 23},
                "board_revision": {"type": "integer", "minimum": 0},
            },
            "required": [
                "type",
                "deck_end",
                "face",
                "source_connector_id",
                "target_card_id",
                "target_connector_id",
                "symmetry_index",
                "board_revision",
            ],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "place_isolated"},
                "deck_end": {"type": "string", "enum": ["top", "bottom"]},
                "face": {"type": "string", "enum": ["front", "back"]},
                "isolated_slot_id": {"type": "string", "pattern": "^iso_[0-9]+_[0-9]+$"},
                "board_revision": {"type": "integer", "minimum": 0},
            },
            "required": ["type", "deck_end", "face", "isolated_slot_id", "board_revision"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "choose_pass_suit"},
                "suit": {"type": "string", "enum": ["circle", "square", "triangle"]},
            },
            "required": ["type", "suit"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "next_round"}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "confirm_end"}},
            "required": ["type"],
            "additionalProperties": False,
        },
    ],
}

TACTA_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "mode": {"type": "string", "enum": ["standard", "quick", "limited_space", "sabotage"]},
        "active_suits": {
            "type": "array",
            "items": {"type": "string", "enum": ["circle", "square", "triangle"]},
            "minItems": 1,
            "maxItems": 3,
            "uniqueItems": True,
        },
        "seed": {
            "oneOf": [
                {"type": "integer"},
                {"type": "string", "minLength": 1, "maxLength": 80},
            ]
        },
    },
    "additionalProperties": False,
}

SUBTEXT_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "submit_drawing"},
                "drawing": {
                    "type": "array",
                    "minItems": 1,
                    "maxItems": 100,
                    "items": {
                        "type": "array",
                        "minItems": 1,
                        "maxItems": 300,
                        "items": {
                            "type": "array",
                            "minItems": 2,
                            "maxItems": 2,
                            "items": {"type": "number", "minimum": 0, "maximum": 1},
                        },
                    },
                },
            },
            "required": ["type", "drawing"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "submit_guess"},
                "slot_id": {"type": "string", "pattern": "^[A-G]$"},
            },
            "required": ["type", "slot_id"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "next_round"}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "play_again"}},
            "required": ["type"],
            "additionalProperties": False,
        },
    ],
}

SUBTEXT_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "word_column": {"type": "integer", "minimum": 1, "maximum": 5},
        "seed": {
            "oneOf": [
                {"type": "integer"},
                {"type": "string", "minLength": 1, "maxLength": 80},
            ]
        },
    },
    "additionalProperties": False,
}

REBEL_PRINCESS_ACTION_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {
            "type": "string",
            "enum": [
                "pass_cards",
                "setup_choice",
                "choose_card",
                "play_card",
                "use_princess",
                "skip",
                "next_round_ready",
            ],
        },
        "card_id": {"type": "string", "minLength": 3, "maxLength": 20},
        "card_ids": {
            "type": "array",
            "items": {"type": "string", "minLength": 3, "maxLength": 20},
            "maxItems": 12,
            "uniqueItems": True,
        },
        "suit": {"type": "string", "enum": ["queen", "fairy", "pet", "prince"]},
        "target_player_id": {"type": "string", "minLength": 1, "maxLength": 80},
        "hand_card_id": {"type": "string", "minLength": 3, "maxLength": 20},
        "trick_card_id": {"type": "string", "minLength": 3, "maxLength": 20},
        "give_card_id": {"type": "string", "minLength": 3, "maxLength": 20},
        "keep_card_id": {"type": "string", "minLength": 3, "maxLength": 20},
        "use_snow_white": {"type": "boolean"},
        "use_pea_princess": {"type": "boolean"},
    },
    "required": ["type"],
    "additionalProperties": False,
}

REBEL_PRINCESS_CONFIG_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
}

CABO_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "initial_peek"},
                "slots": {
                    "type": "array",
                    "items": {"type": "integer", "minimum": 0, "maximum": 3},
                    "minItems": 2,
                    "maxItems": 2,
                },
            },
            "required": ["type", "slots"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "draw_deck"}}, "required": ["type"], "additionalProperties": False},
        {
            "type": "object",
            "properties": {"type": {"const": "draw_discard"}, "slot": {"type": "integer", "minimum": 0}},
            "required": ["type", "slot"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "replace_card"}, "slot": {"type": "integer", "minimum": 0}},
            "required": ["type", "slot"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "discard_drawn"}}, "required": ["type"], "additionalProperties": False},
        {
            "type": "object",
            "properties": {
                "type": {"const": "attempt_match"},
                "slots": {
                    "type": "array",
                    "items": {"type": "integer", "minimum": 0},
                    "minItems": 2,
                    "maxItems": 4,
                },
            },
            "required": ["type", "slots"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "call_cabo"}}, "required": ["type"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "skip_choice"}}, "required": ["type"], "additionalProperties": False},
        {
            "type": "object",
            "properties": {
                "type": {"const": "use_choice_action"},
                "choice_type": {"type": "string", "enum": ["peek", "spy", "swap"]},
                "target": {"type": "object"},
            },
            "required": ["type", "choice_type", "target"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "next_round"}}, "required": ["type"], "additionalProperties": False},
    ],
}

CABO_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "target_score": {"type": "integer", "minimum": 1},
        "shooting_moon": {"type": "boolean"},
        "score_reset": {"type": "boolean"},
        "double_swap": {"type": "boolean"},
        "deck_counts": {
            "type": "object",
            "additionalProperties": {"type": "integer", "minimum": 0},
        },
    },
    "additionalProperties": False,
}

COYOTE_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {"type": {"const": "bid"}, "bid": {"type": "integer", "minimum": 1}},
            "required": ["type", "bid"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "challenge"}}, "required": ["type"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "next_round"}}, "required": ["type"], "additionalProperties": False},
    ],
}

COYOTE_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "max_penalties": {"type": "integer", "minimum": 1},
    },
    "additionalProperties": False,
}

IN_A_GROVE_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "peek_suspects"},
                "suspect_indexes": {
                    "type": "array",
                    "items": {"type": "integer", "minimum": 0, "maximum": 2},
                    "minItems": 1,
                    "maxItems": 2,
                    "uniqueItems": True,
                },
            },
            "required": ["type", "suspect_indexes"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "place_bet"},
                "suspect_index": {"type": "integer", "minimum": 0, "maximum": 2},
            },
            "required": ["type", "suspect_index"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "next_round"}},
            "required": ["type"],
            "additionalProperties": False,
        },
    ],
}

IN_A_GROVE_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "inspection_mode": {"type": "string", "enum": ["choose_one", "both"], "default": "choose_one"},
    },
    "additionalProperties": False,
}

TAGIRON_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "ask_question"},
                "question_id": {"type": "integer", "minimum": 1, "maximum": 21},
                "choice": {"type": "integer"},
            },
            "required": ["type", "question_id"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "guess_tiles"},
                "tiles": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "number": {"type": "integer", "minimum": 0, "maximum": 9},
                            "color": {"type": "string", "enum": ["red", "blue", "green"]},
                        },
                        "required": ["number", "color"],
                        "additionalProperties": False,
                    },
                    "minItems": 1,
                    "maxItems": 5,
                },
            },
            "required": ["type", "tiles"],
            "additionalProperties": False,
        },
    ],
}

TAGIRON_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {},
    "additionalProperties": False,
}

DAVINCI_CODE_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "arrange_initial_tiles"},
                "ordered_tile_ids": {
                    "type": "array",
                    "items": {"type": "string", "minLength": 1, "maxLength": 40},
                    "minItems": 1,
                },
            },
            "required": ["type", "ordered_tile_ids"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "guess_tile"},
                "target_player_id": {"type": "string", "minLength": 1, "maxLength": 80},
                "target_index": {"type": "integer", "minimum": 0},
                "declared_color": {"type": "string", "enum": ["dark", "light"]},
                "declared_value": {
                    "oneOf": [
                        {"type": "integer", "minimum": 0, "maximum": 11},
                        {"const": "dash"},
                    ]
                },
            },
            "required": ["type", "target_player_id", "target_index", "declared_color", "declared_value"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "continue_guess"}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "stop_turn"}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "reveal_own_tile"},
                "tile_index": {"type": "integer", "minimum": 0},
            },
            "required": ["type", "tile_index"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "insert_pending_tile"},
                "insert_index": {"type": "integer", "minimum": 0},
            },
            "required": ["type", "insert_index"],
            "additionalProperties": False,
        },
    ],
}

DAVINCI_CODE_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "mode": {"type": "string", "enum": ["standard", "advanced"]},
    },
    "additionalProperties": False,
}

GIZMOS_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "pick_energy"},
                "color": {"type": "string", "enum": ["red", "yellow", "blue", "black"]},
            },
            "required": ["type", "color"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "file_display"},
                "card_id": {"type": "string", "minLength": 1, "maxLength": 120},
            },
            "required": ["type", "card_id"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "build_display"},
                "card_id": {"type": "string", "minLength": 1, "maxLength": 120},
            },
            "required": ["type", "card_id"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "build_archive"},
                "card_id": {"type": "string", "minLength": 1, "maxLength": 120},
            },
            "required": ["type", "card_id"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "research"},
                "level": {"type": "integer", "enum": [1, 2, 3]},
            },
            "required": ["type", "level"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "resolve_research"},
                "choice": {"type": "string", "enum": ["none", "file", "build"]},
                "card_id": {"type": "string", "minLength": 1, "maxLength": 120},
                "return_order": {
                    "type": "array",
                    "items": {"type": "string", "minLength": 1, "maxLength": 120},
                },
            },
            "required": ["type", "choice", "return_order"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "resolve_effect"},
                "effect_id": {"type": "integer", "minimum": 1},
            },
            "required": ["type", "effect_id"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "pass_effects"}}, "required": ["type"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "pass_turn"}}, "required": ["type"], "additionalProperties": False},
    ],
}

GIZMOS_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "seed": {
            "oneOf": [
                {"type": "integer"},
                {"type": "string"},
                {"type": "null"},
            ]
        },
    },
    "additionalProperties": False,
}

TURING_MACHINE_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "set_proposal"},
                "code": {
                    "type": "array",
                    "items": {"type": "integer", "minimum": 1, "maximum": 5},
                    "minItems": 3,
                    "maxItems": 3,
                },
            },
            "required": ["type", "code"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "test_criterion"},
                "slot": {"type": "string", "minLength": 1, "maxLength": 8},
            },
            "required": ["type", "slot"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "next_round"}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "submit_guess"},
                "code": {
                    "type": "array",
                    "items": {"type": "integer", "minimum": 1, "maximum": 5},
                    "minItems": 3,
                    "maxItems": 3,
                },
            },
            "required": ["type", "code"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "give_up"}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "update_notes"},
                "notes": {"type": "object"},
            },
            "required": ["type", "notes"],
            "additionalProperties": False,
        },
    ],
}

TURING_MACHINE_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "mode": {"type": "string", "enum": ["simple", "expert"]},
        "scenario_source": {"type": "string", "enum": ["preset", "random"]},
        "difficulty": {"type": "string", "enum": ["easy", "standard", "hard", "expert"]},
        "preset_id": {"type": "string", "minLength": 1, "maxLength": 80},
        "seed": {"type": "string", "maxLength": 80},
    },
    "additionalProperties": False,
}

SKULL_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {"type": {"const": "play_card"}, "card_type": {"enum": ["rose", "skull"]}},
            "required": ["type", "card_type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "start_bid"}, "bid": {"type": "integer", "minimum": 1}},
            "required": ["type", "bid"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "raise_bid"}, "bid": {"type": "integer", "minimum": 1}},
            "required": ["type", "bid"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "pass_bid"}}, "required": ["type"], "additionalProperties": False},
        {
            "type": "object",
            "properties": {"type": {"const": "reveal_card"}, "target_player_id": {"type": "string"}},
            "required": ["type", "target_player_id"],
            "additionalProperties": False,
        },
    ],
}

SKULL_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "target_wins": {"type": "integer", "minimum": 1},
    },
    "additionalProperties": False,
}

CAT_IN_BOX_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "discard"},
                "card_value": {"type": "integer", "minimum": 1, "maximum": 9},
            },
            "required": ["type", "card_value"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "bid"},
                "bid": {"type": "integer", "enum": [1, 2, 3]},
            },
            "required": ["type", "bid"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "play_card"},
                "card_value": {"type": "integer", "minimum": 1, "maximum": 9},
                "color": {"type": "string", "enum": ["red", "blue", "yellow", "green"]},
            },
            "required": ["type", "card_value", "color"],
            "additionalProperties": False,
        },
    ],
}

CAT_IN_BOX_CONFIG_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
}

TREKKING_HISTORY_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "take_card"},
                "slot_index": {"type": "integer", "minimum": 0, "maximum": 5},
                "spend_crystals": {"type": "integer", "minimum": 0},
                "wild_choices": {
                    "type": "array",
                    "items": {"type": "integer", "minimum": 0, "maximum": 3},
                },
            },
            "required": ["type", "slot_index"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "take_ancestor"},
                "spend_crystals": {"type": "integer", "minimum": 0},
                "wild_choices": {
                    "type": "array",
                    "items": {"type": "integer", "minimum": 0, "maximum": 3},
                },
            },
            "required": ["type", "wild_choices"],
            "additionalProperties": False,
        },
    ],
}

TREKKING_HISTORY_CONFIG_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
}

KOBAYAKAWA_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "next_round"},
                "round": {"type": "integer", "minimum": 1},
                "review_id": {"type": "integer", "minimum": 0},
            },
            "required": ["type", "round", "review_id"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "draw_card"}}, "required": ["type"], "additionalProperties": False},
        {
            "type": "object",
            "properties": {"type": {"const": "keep_drawn"}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "discard_drawn"}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "replace_kobayakawa"}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "fight"}}, "required": ["type"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "pass"}}, "required": ["type"], "additionalProperties": False},
    ],
}

KOBAYAKAWA_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "starting_tokens": {"type": "integer", "minimum": 0},
        "end_mode": {"type": "string", "enum": ["bankrupt", "rounds"]},
        "round_limit": {"type": "integer", "minimum": 1},
    },
    "additionalProperties": False,
}

TUCANO_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "draft_column"},
                "column": {"type": "integer", "minimum": 0, "maximum": 2},
            },
            "required": ["type", "column"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "resolve_toucan"},
                "toucan_index": {"type": "integer", "minimum": 0},
                "fruit": {"type": "string", "minLength": 1, "maxLength": 40},
                "target_player": {"type": "string", "minLength": 1, "maxLength": 80},
            },
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "skip_toucan"},
                "toucan_index": {"type": "integer", "minimum": 0},
            },
            "required": ["type"],
            "additionalProperties": False,
        },
    ],
}

TUCANO_CONFIG_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
}

WITCHS_BREW_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "select_roles"},
                "roles": {
                    "type": "array",
                    "items": {"type": "string", "minLength": 1, "maxLength": 40},
                    "minItems": 5,
                    "maxItems": 5,
                },
            },
            "required": ["type", "roles"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "play_role"},
                "role": {"type": "string", "minLength": 1, "maxLength": 40},
            },
            "required": ["type", "role"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "respond"},
                "response": {"type": "string", "enum": ["claim_full", "take_favor"]},
            },
            "required": ["type", "response"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "resolve_action"},
                "skip": {"type": "boolean"},
                "pay_ingredient": {"type": "string", "enum": ["red", "green", "white"]},
                "gain_ingredients": {"type": "object", "additionalProperties": {"type": "integer", "minimum": 0}},
                "extra_ingredient": {"type": "string", "enum": ["red", "green", "white"]},
                "stack": {"type": "string", "enum": ["iron", "copper", "silver"]},
                "payment": {"type": "object", "additionalProperties": {"type": "integer", "minimum": 0}},
                "augment_gold": {"type": "integer", "minimum": 0},
                "augment_ingredients": {"type": "object", "additionalProperties": {"type": "integer", "minimum": 0}},
            },
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "choose_loss"},
                "loss": {"type": "object", "additionalProperties": {"type": "integer", "minimum": 0}},
            },
            "required": ["type", "loss"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "next_round"}}, "required": ["type"], "additionalProperties": False},
    ],
}

WITCHS_BREW_CONFIG_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
}

RA_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {"type": "object", "properties": {"type": {"const": "draw_tile"}}, "required": ["type"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "invoke_ra"}}, "required": ["type"], "additionalProperties": False},
        {
            "type": "object",
            "properties": {
                "type": {"const": "play_god"},
                "tile_ids": {
                    "type": "array",
                    "items": {"type": "string", "minLength": 1, "maxLength": 40},
                    "minItems": 1,
                    "maxItems": 8,
                },
            },
            "required": ["type", "tile_ids"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "bid"}, "disk": {"type": "integer", "minimum": 1, "maximum": 16}},
            "required": ["type", "disk"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "pass"}}, "required": ["type"], "additionalProperties": False},
        {
            "type": "object",
            "properties": {
                "type": {"const": "resolve_disaster"},
                "tile_ids": {
                    "type": "array",
                    "items": {"type": "string", "minLength": 1, "maxLength": 40},
                    "maxItems": 8,
                },
            },
            "required": ["type", "tile_ids"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "next_round"}}, "required": ["type"], "additionalProperties": False},
    ],
}

RA_CONFIG_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
}

SIX_NIMMT_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {"type": {"const": "select_card"}, "value": {"type": "integer", "minimum": 1, "maximum": 104}},
            "required": ["type", "value"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "choose_row"}, "row_index": {"type": "integer", "minimum": 0, "maximum": 3}},
            "required": ["type", "row_index"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "ack_turn_summary"}},
            "required": ["type"],
            "additionalProperties": False,
        },
    ],
}

SIX_NIMMT_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "selection_timeout_sec": {"type": "number", "minimum": 0},
        "row_choice_timeout_sec": {"type": "number", "minimum": 0},
    },
    "additionalProperties": False,
}

DRAW_GUESS_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {"type": {"enum": ["next_round", "confirm_end"]}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "submit_drawing"}, "image_data": {"type": "string", "minLength": 1}},
            "required": ["type", "image_data"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "submit_guess"}, "text": {"type": "string", "minLength": 1}},
            "required": ["type", "text"],
            "additionalProperties": False,
        },
    ],
}

DRAW_GUESS_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "language": {"type": "string", "enum": ["en", "zh"]},
        "guess_method": {"type": "string", "enum": ["normal", "cv"]},
        "show_answer_length": {"type": "boolean"},
        "prompt_pool": {
            "type": "array",
            "items": {
                "oneOf": [
                    {"type": "string"},
                    {
                        "type": "object",
                        "properties": {"text": {"type": "string"}, "quickdraw": {"type": "string"}},
                        "required": ["text"],
                        "additionalProperties": False,
                    },
                ]
            },
        },
    },
    "additionalProperties": False,
}

BLITZ_SKETCH_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "submit_drawing"},
                "image_data": {"type": "string", "minLength": 1},
                "index": {"type": "integer", "minimum": 0},
            },
            "required": ["type", "image_data"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "submit_guess"}, "text": {"type": "string", "minLength": 1}},
            "required": ["type", "text"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "skip_guess"}}, "required": ["type"], "additionalProperties": False},
    ],
}

BLITZ_SKETCH_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "draw_total": {"type": "integer", "minimum": 1},
        "guess_total": {"type": "integer", "minimum": 1},
        "draw_time_sec": {"type": "number", "enum": [1, 1.5, 2, 2.5, 3, 4]},
        "skip_reveal_sec": {"type": "integer", "minimum": 0},
    },
    "additionalProperties": False,
}

FAKE_ARTIST_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {"type": {"const": "choose_color"}, "color": {"type": "string", "minLength": 1}},
            "required": ["type", "color"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "submit_stroke"},
                "points": {
                    "type": "array",
                    "minItems": 1,
                    "items": {
                        "type": "array",
                        "minItems": 2,
                        "maxItems": 2,
                        "items": {"type": "number"},
                    },
                },
            },
            "required": ["type", "points"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "submit_vote"}, "target_id": {"type": "string", "minLength": 1}},
            "required": ["type", "target_id"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "submit_final_guess"}, "text": {"type": "string", "minLength": 1}},
            "required": ["type", "text"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "play_again"}}, "required": ["type"], "additionalProperties": False},
    ],
}

FAKE_ARTIST_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "rounds": {"type": "integer", "minimum": 1},
        "turn_time_sec": {"type": "number", "minimum": 1},
    },
    "additionalProperties": False,
}

THINGS_IN_RINGS_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "submit_seed_clue"},
                "hand_index": {"type": "integer", "minimum": 0},
                "memberships": {
                    "type": "array",
                    "items": {"type": "boolean"},
                    "minItems": 1,
                    "maxItems": 3,
                },
            },
            "required": ["type", "hand_index", "memberships"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "submit_play"},
                "hand_index": {"type": "integer", "minimum": 0},
                "zone_id": {"type": "string", "pattern": "^[01]{1,3}$"},
            },
            "required": ["type", "hand_index", "zone_id"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "judge_play"},
                "memberships": {
                    "type": "array",
                    "items": {"type": "boolean"},
                    "minItems": 1,
                    "maxItems": 3,
                },
            },
            "required": ["type", "memberships"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "give_up"}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "play_again"}},
            "required": ["type"],
            "additionalProperties": False,
        },
    ],
}

THINGS_IN_RINGS_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "ring_count": {"type": "integer", "minimum": 1, "maximum": 3},
        "ring_types": {
            "type": "array",
            "items": {"type": "string", "enum": ["word", "attribute", "context"]},
            "minItems": 1,
            "maxItems": 3,
            "uniqueItems": True,
        },
        "judge_mode": {"type": "string", "enum": ["knower", "agent"]},
    },
    "additionalProperties": False,
}

CYBER_PICTURES_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {"type": {"const": "submit_crafting"}, "submission": {"type": "object"}},
            "required": ["type", "submission"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "submit_guesses"},
                "guesses": {"type": "object", "additionalProperties": {"type": "string"}},
            },
            "required": ["type", "guesses"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "next_round"}}, "required": ["type"], "additionalProperties": False},
    ],
}

CYBER_PICTURES_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "allow_duplicate_targets": {"type": "boolean"},
        "disabled_tools": {"type": "array", "items": {"type": "string"}},
    },
    "additionalProperties": False,
}

FLIP7_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {"type": "object", "properties": {"type": {"const": "flip"}}, "required": ["type"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "stay"}}, "required": ["type"], "additionalProperties": False},
        {
            "type": "object",
            "properties": {"type": {"const": "choose_target"}, "target_player_id": {"type": "string"}},
            "required": ["type", "target_player_id"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "next_round"}}, "required": ["type"], "additionalProperties": False},
    ],
}

FLIP7_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "target_score": {"type": "integer", "minimum": 1},
    },
    "additionalProperties": False,
}

YAHTZEE_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {"type": "object", "properties": {"type": {"const": "roll"}}, "required": ["type"], "additionalProperties": False},
        {
            "type": "object",
            "properties": {"type": {"const": "toggle_lock"}, "index": {"type": "integer", "minimum": 0, "maximum": 4}},
            "required": ["type", "index"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "score"},
                "category": {
                    "type": "string",
                    "enum": [
                        "ones",
                        "twos",
                        "threes",
                        "fours",
                        "fives",
                        "sixes",
                        "three_kind",
                        "four_kind",
                        "full_house",
                        "small_straight",
                        "large_straight",
                        "yahtzee",
                        "chance",
                    ],
                },
            },
            "required": ["type", "category"],
            "additionalProperties": False,
        },
    ],
}

YAHTZEE_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "bot_strategy": {"type": "string", "enum": ["classic", "dynamic_programming"]},
    },
    "additionalProperties": False,
}

WANDERING_TOWERS_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "play_card"},
                "card_index": {"type": "integer", "minimum": 0},
            },
            "required": ["type", "card_index"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "choose_target"},
                "target_type": {"type": "string", "enum": ["wizard", "tower"]},
                "target_id": {"type": "string"},
            },
            "required": ["type", "target_type", "target_id"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "reroll_dice"}}, "required": ["type"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "accept_roll"}}, "required": ["type"], "additionalProperties": False},
        {
            "type": "object",
            "properties": {"type": {"const": "discard_move"}, "tower_id": {"type": "string"}},
            "required": ["type", "tower_id"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "cast_spell"},
                "spell": {"type": "string", "enum": ["move_wizard", "move_tower"]},
                "target_id": {"type": "string"},
            },
            "required": ["type", "spell", "target_id"],
            "additionalProperties": False,
        },
    ],
}

WANDERING_TOWERS_CONFIG_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
}

ISTANBUL_ACTION_SCHEMA = {
    "type": "object",
    "properties": {"type": {"type": "string"}},
    "required": ["type"],
    "additionalProperties": True,
}

ISTANBUL_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "layout": {"type": "string", "enum": ["standard", "random"]},
    },
    "additionalProperties": False,
}

HALLI_GALLI_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {"type": "object", "properties": {"type": {"const": "flip"}}, "required": ["type"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "ring"}}, "required": ["type"], "additionalProperties": False},
    ],
}

HALLI_GALLI_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "deck_mode": {"type": "string", "enum": ["base", "extended"]},
        "flip_reveal_delay_ms": {"type": "integer", "minimum": 0},
        "flip_wait_ms": {"type": "integer", "minimum": 0},
    },
    "additionalProperties": False,
}

GOLD_RUSH_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {"type": {"const": "play_card"}, "hand_index": {"type": "integer", "minimum": 0}},
            "required": ["type", "hand_index"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "draw_card"}}, "required": ["type"], "additionalProperties": False},
        {
            "type": "object",
            "properties": {"type": {"const": "invest"}, "invest": {"type": "boolean"}},
            "required": ["type", "invest"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "place_gold"}, "mine_id": {"type": "integer", "minimum": 0, "maximum": 4}},
            "required": ["type", "mine_id"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "confirm_end"}}, "required": ["type"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "play_again"}}, "required": ["type"], "additionalProperties": False},
    ],
}

GOLD_RUSH_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "mode": {"type": "string", "enum": ["hand", "classic"]},
    },
    "additionalProperties": False,
}

INCAN_GOLD_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {"type": {"const": "decide"}, "choice": {"type": "string", "enum": ["continue", "leave"]}},
            "required": ["type", "choice"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "next_round"}}, "required": ["type"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "play_again"}}, "required": ["type"], "additionalProperties": False},
    ],
}

INCAN_GOLD_CONFIG_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
}

AGE_OF_WAR_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "select_target"},
                "target_type": {"type": "string", "enum": ["central", "player"]},
                "castle_id": {"type": "string", "minLength": 1},
                "defender_id": {"type": "string"},
            },
            "required": ["type", "target_type", "castle_id"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "roll"}}, "required": ["type"], "additionalProperties": False},
        {
            "type": "object",
            "properties": {
                "type": {"const": "fill_line"},
                "line_index": {"type": "integer", "minimum": 0},
                "die_indices": {
                    "type": "array",
                    "items": {"type": "integer", "minimum": 0, "maximum": 6},
                    "minItems": 1,
                    "maxItems": 7,
                    "uniqueItems": True,
                },
            },
            "required": ["type", "line_index"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "discard_die"}, "die_index": {"type": "integer", "minimum": 0}},
            "required": ["type", "die_index"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "play_again"}}, "required": ["type"], "additionalProperties": False},
    ],
}

AGE_OF_WAR_CONFIG_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
}

AI_DIXIT_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "submit_story"},
                "card_id": {"type": "string", "minLength": 1},
                "clue": {"type": "string", "minLength": 1},
            },
            "required": ["type", "card_id", "clue"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "submit_card"}, "card_id": {"type": "string", "minLength": 1}},
            "required": ["type", "card_id"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "submit_vote"}, "card_id": {"type": "string", "minLength": 1}},
            "required": ["type", "card_id"],
            "additionalProperties": False,
        },
    ],
}

AI_DIXIT_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "deck_root": {"type": "string"},
        "selected_decks": {"type": "array", "items": {"type": "string"}},
        "hand_size": {"type": "integer", "minimum": 1},
        "target_score": {"type": "integer", "minimum": 1},
        "reshuffle_discard": {"type": "boolean"},
        "player_colors": {"type": "array", "items": {"type": "string"}},
    },
    "additionalProperties": False,
}

IMPRESSION_FLOWER_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {"type": {"const": "submit_drawing"}, "image_data": {"type": "string", "minLength": 1}},
            "required": ["type", "image_data"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "submit_matches"},
                "matches": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {"drawing_id": {"type": "string"}, "word": {"type": "string"}},
                        "required": ["drawing_id", "word"],
                        "additionalProperties": False,
                    },
                    "minItems": 1,
                },
            },
            "required": ["type", "matches"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "review_vote"},
                "drawing_id": {"type": "string"},
                "vote": {"type": "integer", "enum": [-1, 0, 1]},
            },
            "required": ["type", "drawing_id", "vote"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "continue_game"}}, "required": ["type"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "end_game"}}, "required": ["type"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "confirm_end"}}, "required": ["type"], "additionalProperties": False},
    ],
}

IMPRESSION_FLOWER_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "word_pool": {"type": "array", "items": {"type": "string"}},
        "rounds_per_guesser": {"type": "integer", "minimum": 1},
        "base_stamps": {"type": "integer", "minimum": 1},
        "score_mode": {"type": "string", "enum": ["round", "fixed"]},
        "score_per_correct": {"type": "integer", "minimum": 1},
        "allow_review_votes": {"type": "boolean"},
        "stamp_shapes": {
            "type": "array",
            "items": {"type": "string", "enum": ["circle", "triangle", "square", "bar"]},
        },
        "stamp_colors": {"type": "array", "items": {"type": "string"}},
        "stamp_size": {"type": "integer", "minimum": 1},
        "bar_ratio": {"type": "number", "minimum": 0.01},
        "canvas_size": {"type": "integer", "minimum": 1},
        "mask_size": {"type": "integer", "minimum": 1},
    },
    "additionalProperties": False,
}

DECRYPTO_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "submit_clues"},
                "clues": {
                    "type": "array",
                    "items": {"type": "string", "minLength": 1},
                    "minItems": 3,
                    "maxItems": 3,
                },
            },
            "required": ["type", "clues"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "submit_decrypt"},
                "guess": {
                    "type": "array",
                    "items": {"type": "integer", "minimum": 1, "maximum": 4},
                    "minItems": 3,
                    "maxItems": 3,
                },
            },
            "required": ["type", "guess"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "submit_intercept"},
                "guess": {
                    "type": "array",
                    "items": {"type": "integer", "minimum": 1, "maximum": 4},
                    "minItems": 3,
                    "maxItems": 3,
                },
            },
            "required": ["type", "guess"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "next_round"}},
            "required": ["type"],
            "additionalProperties": False,
        },
    ],
}

DECRYPTO_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "word_packs": {"type": "array", "items": {"type": "string"}},
        "max_rounds": {"type": "integer", "minimum": 1},
        "bot_strategy": {"type": "string"},
        "bot_clue_directness": {"type": "number", "minimum": 0, "maximum": 1},
    },
    "additionalProperties": False,
}

ABRACA_WHAT_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "cast_spell"},
                "spell_type": {"type": "integer", "minimum": 0, "maximum": 7},
            },
            "required": ["type", "spell_type"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "roll_dice"}}, "required": ["type"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "take_secret"}}, "required": ["type"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "end_turn"}}, "required": ["type"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "play_again"}}, "required": ["type"], "additionalProperties": False},
        {
            "type": "object",
            "properties": {"type": {"const": "start_next_round"}},
            "required": ["type"],
            "additionalProperties": False,
        },
    ],
}

ABRACA_WHAT_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "target_score": {"type": "integer", "minimum": 1},
    },
    "additionalProperties": False,
}

SPLENDOR_TOKEN_COUNTS_SCHEMA = {
    "type": "object",
    "properties": {
        "white": {"type": "integer", "minimum": 0},
        "blue": {"type": "integer", "minimum": 0},
        "green": {"type": "integer", "minimum": 0},
        "red": {"type": "integer", "minimum": 0},
        "black": {"type": "integer", "minimum": 0},
        "gold": {"type": "integer", "minimum": 0},
    },
    "additionalProperties": False,
}

SPLENDOR_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "take_tokens"},
                "colors": {
                    "type": "array",
                    "items": {"enum": ["white", "blue", "green", "red", "black"]},
                    "minItems": 3,
                    "maxItems": 3,
                    "uniqueItems": True,
                },
            },
            "required": ["type", "colors"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "take_tokens_same"},
                "color": {"enum": ["white", "blue", "green", "red", "black"]},
            },
            "required": ["type", "color"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "reserve_market"},
                "tier": {"enum": ["tier1", "tier2", "tier3"]},
                "index": {"type": "integer", "minimum": 0},
            },
            "required": ["type", "tier", "index"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "reserve_deck"},
                "tier": {"enum": ["tier1", "tier2", "tier3"]},
            },
            "required": ["type", "tier"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "buy_market"},
                "tier": {"enum": ["tier1", "tier2", "tier3"]},
                "index": {"type": "integer", "minimum": 0},
                "payment": SPLENDOR_TOKEN_COUNTS_SCHEMA,
            },
            "required": ["type", "tier", "index"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "buy_reserved"},
                "reserved_index": {"type": "integer", "minimum": 0},
                "payment": SPLENDOR_TOKEN_COUNTS_SCHEMA,
            },
            "required": ["type", "reserved_index"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "discard_tokens"},
                "tokens": SPLENDOR_TOKEN_COUNTS_SCHEMA,
            },
            "required": ["type", "tokens"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "choose_noble"},
                "noble_id": {"type": "string"},
            },
            "required": ["type", "noble_id"],
            "additionalProperties": False,
        },
    ],
}

SPLENDOR_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "target_score": {"type": "integer", "minimum": 1},
    },
    "additionalProperties": False,
}

SPLENDOR_POKEMON_TOKEN_COUNTS_SCHEMA = {
    "type": "object",
    "properties": {
        "red": {"type": "integer", "minimum": 0},
        "blue": {"type": "integer", "minimum": 0},
        "yellow": {"type": "integer", "minimum": 0},
        "green": {"type": "integer", "minimum": 0},
        "pink": {"type": "integer", "minimum": 0},
        "purple": {"type": "integer", "minimum": 0},
    },
    "additionalProperties": False,
}

SPLENDOR_POKEMON_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "take_tokens"},
                "colors": {
                    "type": "array",
                    "items": {"enum": ["red", "blue", "yellow", "green", "pink"]},
                    "minItems": 1,
                    "maxItems": 3,
                    "uniqueItems": True,
                },
            },
            "required": ["type", "colors"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "take_tokens_same"},
                "color": {"enum": ["red", "blue", "yellow", "green", "pink"]},
            },
            "required": ["type", "color"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "reserve_market"},
                "tier": {"enum": ["lv1", "lv2", "lv3"]},
                "index": {"type": "integer", "minimum": 0},
            },
            "required": ["type", "tier", "index"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "reserve_deck"},
                "tier": {"enum": ["lv1", "lv2", "lv3"]},
            },
            "required": ["type", "tier"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "buy_market"},
                "tier": {"enum": ["lv1", "lv2", "lv3", "rare", "legendary"]},
                "index": {"type": "integer", "minimum": 0},
                "payment": SPLENDOR_POKEMON_TOKEN_COUNTS_SCHEMA,
            },
            "required": ["type", "tier", "index"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "buy_reserved"},
                "reserved_index": {"type": "integer", "minimum": 0},
                "payment": SPLENDOR_POKEMON_TOKEN_COUNTS_SCHEMA,
            },
            "required": ["type", "reserved_index"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "evolve"},
                "base_id": {"type": "string"},
                "target_id": {"type": "string"},
            },
            "required": ["type", "base_id", "target_id"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "skip_evolution"}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "discard_tokens"},
                "tokens": SPLENDOR_POKEMON_TOKEN_COUNTS_SCHEMA,
            },
            "required": ["type", "tokens"],
            "additionalProperties": False,
        },
    ],
}

SPLENDOR_POKEMON_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "target_score": {"type": "integer", "minimum": 1},
    },
    "additionalProperties": False,
}

POINT_SALAD_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "take_point"},
                "pile_index": {"type": "integer", "minimum": 0, "maximum": 2},
                "flip_ids": {"type": "array", "items": {"type": "integer", "minimum": 1}},
            },
            "required": ["type", "pile_index"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "take_veggies"},
                "positions": {
                    "type": "array",
                    "items": {"type": "integer", "minimum": 0, "maximum": 5},
                    "minItems": 1,
                    "maxItems": 2,
                },
                "flip_ids": {"type": "array", "items": {"type": "integer", "minimum": 1}},
            },
            "required": ["type", "positions"],
            "additionalProperties": False,
        },
    ],
}

POINT_SALAD_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {},
    "additionalProperties": False,
}

BLOKUS_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "place_piece"},
                "piece_id": {"type": "string"},
                "rotation": {"type": "integer", "enum": [0, 90, 180, 270]},
                "flip": {"type": "boolean"},
                "x": {"type": "integer", "minimum": 0, "maximum": 19},
                "y": {"type": "integer", "minimum": 0, "maximum": 19},
            },
            "required": ["type", "piece_id", "rotation", "flip", "x", "y"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "give_up"}},
            "required": ["type"],
            "additionalProperties": False,
        },
    ],
}

BLOKUS_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "bot_strategy": {"type": "string", "enum": ["heuristic", "territory"]},
    },
    "additionalProperties": False,
}

PERFECT_MISMATCH_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "set_slider"},
                "slider_index": {"type": "integer", "minimum": 0},
                "value": {"type": "integer", "minimum": 0, "maximum": 10},
            },
            "required": ["type", "slider_index", "value"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "submit_guess"},
                "choice_index": {"type": "integer", "minimum": 0, "maximum": 4},
            },
            "required": ["type", "choice_index"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "reveal"}}, "required": ["type"], "additionalProperties": False},
        {
            "type": "object",
            "properties": {"type": {"const": "next_round"}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "confirm_end"}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "play_again"}},
            "required": ["type"],
            "additionalProperties": False,
        },
    ],
}

PERFECT_MISMATCH_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "slider_count": {"type": "integer", "minimum": 1, "maximum": 5},
    },
    "additionalProperties": False,
}

DUMB_QUESTIONS_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {"type": {"const": "select_category"}, "category": {"type": "string"}},
            "required": ["type", "category"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "submit_answer"}, "answer_text": {"type": "string", "minLength": 1}},
            "required": ["type", "answer_text"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "reveal_next_card"}}, "required": ["type"], "additionalProperties": False},
        {
            "type": "object",
            "properties": {
                "type": {"const": "place_card"},
                "slot": {"type": "integer", "minimum": 0, "maximum": 4},
                "card_id": {"type": "string", "minLength": 1},
            },
            "required": ["type", "slot", "card_id"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "move_card"},
                "slot": {"type": "integer", "minimum": 0, "maximum": 4},
                "direction": {"type": "string", "enum": ["up", "down"]},
            },
            "required": ["type", "slot", "direction"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "finish_ranking"}}, "required": ["type"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "continue_next_round"}}, "required": ["type"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "confirm_end"}}, "required": ["type"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "play_again"}}, "required": ["type"], "additionalProperties": False},
    ],
}

DUMB_QUESTIONS_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "rounds_per_guesser": {"type": "integer", "minimum": 1, "maximum": 3},
    },
    "additionalProperties": False,
}

NINE_UPPER_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "select_difficulty"},
                "difficulty": {"type": "integer", "minimum": 1, "maximum": 3},
            },
            "required": ["type", "difficulty"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "submit_statement"},
                "statement": {"type": "string", "maxLength": 280},
            },
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "skip_term"}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "choose_honest"},
                "player_id": {"type": "string", "minLength": 1},
            },
            "required": ["type", "player_id"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "next_round"}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "play_again"}},
            "required": ["type"],
            "additionalProperties": False,
        },
    ],
}

NINE_UPPER_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "rounds_per_thinker": {"type": "integer", "minimum": 1, "maximum": 2},
        "seed": {
            "oneOf": [
                {"type": "integer"},
                {"type": "string", "minLength": 1, "maxLength": 80},
            ]
        },
    },
    "additionalProperties": False,
}

HANABI_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "give_clue"},
                "target_player_id": {"type": "string"},
                "clue_type": {"type": "string", "enum": ["color", "rank"]},
                "value": {"oneOf": [{"type": "string"}, {"type": "integer"}]},
            },
            "required": ["type", "target_player_id", "clue_type", "value"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "discard"},
                "card_index": {"type": "integer", "minimum": 0},
            },
            "required": ["type", "card_index"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "play"},
                "card_index": {"type": "integer", "minimum": 0},
            },
            "required": ["type", "card_index"],
            "additionalProperties": False,
        },
    ],
}

HANABI_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "final_round_countdown": {"type": "boolean"},
    },
    "additionalProperties": False,
}

THE_GANG_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "move_rank"},
                "player_id": {"type": "string"},
                "to_index": {"type": "integer", "minimum": 0},
            },
            "required": ["type", "player_id", "to_index"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "toggle_ready"}}, "required": ["type"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "reveal_next"}}, "required": ["type"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "mulligan"}}, "required": ["type"], "additionalProperties": False},
        {
            "type": "object",
            "properties": {"type": {"const": "spy"}, "target_player_id": {"type": "string"}},
            "required": ["type", "target_player_id"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "lock_in"}}, "required": ["type"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "next_round"}}, "required": ["type"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "play_again"}}, "required": ["type"], "additionalProperties": False},
    ],
}

THE_GANG_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "mode": {"type": "string", "enum": ["novice", "normal", "expert"]},
        "starting_lives": {"type": "integer", "minimum": 1},
        "max_lives": {"type": "integer", "minimum": 1},
        "starting_tokens": {"type": "integer", "minimum": 0},
        "token_drop_rate": {"type": "number", "minimum": 0, "maximum": 1},
        "round_time_limit_sec": {"type": "integer", "minimum": 0},
        "ready_countdown_ms": {"type": "integer", "minimum": 0},
        "odds_samples": {"type": "integer", "minimum": 10},
    },
    "additionalProperties": False,
}

FANG_NIAO_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "play_birds"},
                "bird_type": {
                    "type": "string",
                    "enum": [
                        "flamingo",
                        "owl",
                        "toucan",
                        "duck",
                        "pelican",
                        "parrot",
                        "sparrow",
                        "magpie",
                    ],
                },
                "row_index": {"type": "integer", "minimum": 0, "maximum": 3},
                "side": {"type": "string", "enum": ["left", "right"]},
            },
            "required": ["type", "bird_type", "row_index", "side"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "bank_birds"},
                "bird_type": {
                    "type": "string",
                    "enum": [
                        "flamingo",
                        "owl",
                        "toucan",
                        "duck",
                        "pelican",
                        "parrot",
                        "sparrow",
                        "magpie",
                    ],
                },
            },
            "required": ["type", "bird_type"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "end_turn"}}, "required": ["type"], "additionalProperties": False},
    ],
}

FANG_NIAO_CONFIG_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
}

CARCASSONNE_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "place_tile"},
                "x": {"type": "integer"},
                "y": {"type": "integer"},
                "rotation": {"type": "integer", "enum": [0, 90, 180, 270]},
            },
            "required": ["type", "x", "y", "rotation"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "place_meeple"},
                "feature": {"type": "string", "enum": ["road", "city", "field", "monastery"]},
                "segment": {"type": ["integer", "null"], "minimum": 0},
            },
            "required": ["type", "feature", "segment"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "skip_meeple"}}, "required": ["type"], "additionalProperties": False},
    ],
}

CARCASSONNE_CONFIG_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
}

AZUL_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "take_tiles"},
                "source": {"type": "string", "enum": ["factory", "center"]},
                "source_index": {"type": "integer", "minimum": 0},
                "color": {"type": "string", "enum": ["blue", "yellow", "red", "black", "white"]},
                "target_row": {"type": "integer", "minimum": -1, "maximum": 4},
            },
            "required": ["type", "source", "color", "target_row"],
            "additionalProperties": False,
        },
    ],
}

AZUL_CONFIG_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
}

PROJECT_L_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {"type": "object", "properties": {"type": {"const": "take_level1"}}, "required": ["type"], "additionalProperties": False},
        {
            "type": "object",
            "properties": {
                "type": {"const": "take_puzzle"},
                "source": {"const": "market"},
                "deck": {"type": "string", "enum": ["white", "black"]},
                "index": {"type": "integer", "minimum": 0, "maximum": 3},
            },
            "required": ["type", "source", "deck", "index"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "take_puzzle"},
                "source": {"const": "deck"},
                "deck": {"type": "string", "enum": ["white", "black"]},
            },
            "required": ["type", "source", "deck"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "upgrade_piece"},
                "from_piece_id": {"type": "string"},
                "to_piece_id": {"type": "string"},
            },
            "required": ["type", "from_piece_id", "to_piece_id"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "place_piece"},
                "puzzle_index": {"type": "integer", "minimum": 0},
                "piece_id": {"type": "string"},
                "rotation": {"type": "integer", "enum": [0, 90, 180, 270]},
                "flip": {"type": "boolean"},
                "row": {"type": "integer", "minimum": 0},
                "col": {"type": "integer", "minimum": 0},
            },
            "required": ["type", "puzzle_index", "piece_id", "rotation", "flip", "row", "col"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "master_action"},
                "placements": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "puzzle_index": {"type": "integer", "minimum": 0},
                            "piece_id": {"type": "string"},
                            "rotation": {"type": "integer", "enum": [0, 90, 180, 270]},
                            "flip": {"type": "boolean"},
                            "row": {"type": "integer", "minimum": 0},
                            "col": {"type": "integer", "minimum": 0},
                        },
                        "required": ["puzzle_index", "piece_id", "rotation", "flip", "row", "col"],
                        "additionalProperties": False,
                    },
                },
            },
            "required": ["type", "placements"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "finishing_place"},
                "puzzle_index": {"type": "integer", "minimum": 0},
                "piece_id": {"type": "string"},
                "rotation": {"type": "integer", "enum": [0, 90, 180, 270]},
                "flip": {"type": "boolean"},
                "row": {"type": "integer", "minimum": 0},
                "col": {"type": "integer", "minimum": 0},
            },
            "required": ["type", "puzzle_index", "piece_id", "rotation", "flip", "row", "col"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "finishing_done"}}, "required": ["type"], "additionalProperties": False},
    ],
}

PROJECT_L_CONFIG_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
}

TEXAS_HOLDEM_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {"type": "object", "properties": {"type": {"const": "fold"}}, "required": ["type"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "check"}}, "required": ["type"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "call"}}, "required": ["type"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "all_in"}}, "required": ["type"], "additionalProperties": False},
        {
            "type": "object",
            "properties": {"type": {"const": "bet"}, "amount": {"type": "integer", "minimum": 1}},
            "required": ["type", "amount"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "raise"}, "amount": {"type": "integer", "minimum": 1}},
            "required": ["type", "amount"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "next_hand"}}, "required": ["type"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "rebuy"}}, "required": ["type"], "additionalProperties": False},
    ],
}

TEXAS_HOLDEM_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "starting_chips": {"type": "integer", "minimum": 1},
        "small_blind": {"type": "integer", "minimum": 1},
        "big_blind": {"type": "integer", "minimum": 1},
    },
    "additionalProperties": False,
}

WORD_DECODE_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "submit_hints"},
                "hints": {
                    "type": "array",
                    "items": {"type": "string"},
                    "minItems": 2,
                    "maxItems": 2,
                },
            },
            "required": ["type", "hints"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "submit_guesses"},
                "base_guess": {"type": "string"},
                "hidden_guesses": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "target_player_id": {"type": "string"},
                            "guess": {"type": "string"},
                        },
                        "required": ["target_player_id", "guess"],
                        "additionalProperties": False,
                    },
                },
            },
            "required": ["type", "base_guess", "hidden_guesses"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "update_guess_draft"},
                "base_guess": {"type": "string"},
                "hidden_guesses": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "target_player_id": {"type": "string"},
                            "guess": {"type": "string"},
                        },
                        "required": ["target_player_id", "guess"],
                        "additionalProperties": False,
                    },
                },
            },
            "required": ["type", "base_guess", "hidden_guesses"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "next_round"}}, "required": ["type"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "end_game"}}, "required": ["type"], "additionalProperties": False},
    ],
}

WORD_DECODE_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "guess_time_limit_sec": {"type": "integer", "enum": [0, 60, 120]},
    },
    "additionalProperties": False,
}

PATCHWORK_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {"type": "object", "properties": {"type": {"const": "advance"}}, "required": ["type"], "additionalProperties": False},
        {
            "type": "object",
            "properties": {
                "type": {"const": "buy_patch"},
                "patch_id": {"type": "string"},
                "rotation": {"type": "integer", "enum": [0, 90, 180, 270]},
                "flip": {"type": "boolean"},
                "x": {"type": "integer", "minimum": 0, "maximum": 8},
                "y": {"type": "integer", "minimum": 0, "maximum": 8},
            },
            "required": ["type", "patch_id", "rotation", "flip", "x", "y"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "place_bonus_patch"},
                "x": {"type": "integer", "minimum": 0, "maximum": 8},
                "y": {"type": "integer", "minimum": 0, "maximum": 8},
            },
            "required": ["type", "x", "y"],
            "additionalProperties": False,
        },
    ],
}

PATCHWORK_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "seed": {"type": "integer"},
    },
    "additionalProperties": False,
}

ISLE_OF_SKYE_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "submit_prices"},
                "discard_tile_id": {"type": "string", "minLength": 1},
                "priced_tiles": {
                    "type": "array",
                    "minItems": 2,
                    "maxItems": 2,
                    "items": {
                        "type": "object",
                        "properties": {
                            "tile_id": {"type": "string", "minLength": 1},
                            "price": {"type": "integer", "minimum": 1},
                        },
                        "required": ["tile_id", "price"],
                        "additionalProperties": False,
                    },
                },
            },
            "required": ["type", "discard_tile_id", "priced_tiles"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "buy_tile"},
                "seller_id": {"type": "string", "minLength": 1},
                "tile_id": {"type": "string", "minLength": 1},
            },
            "required": ["type", "seller_id", "tile_id"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "pass_buy"}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "place_tile"},
                "tile_id": {"type": "string", "minLength": 1},
                "x": {"type": "integer"},
                "y": {"type": "integer"},
                "rotation": {"type": "integer", "enum": [0, 90, 180, 270]},
            },
            "required": ["type", "tile_id", "x", "y", "rotation"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "return_tile"},
                "tile_id": {"type": "string", "minLength": 1},
            },
            "required": ["type", "tile_id"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "finish_build"}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "ready_next_round"}},
            "required": ["type"],
            "additionalProperties": False,
        },
    ],
}

ISLE_OF_SKYE_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "seed": {"type": "integer"},
    },
    "additionalProperties": False,
}

FOREST_SHUFFLE_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "draw_cards"},
                "sources": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "oneOf": [
                            {
                                "type": "object",
                                "properties": {"zone": {"const": "deck"}},
                                "required": ["zone"],
                                "additionalProperties": False,
                            },
                            {
                                "type": "object",
                                "properties": {"zone": {"const": "clearing"}, "card_id": {"type": "string", "minLength": 1}},
                                "required": ["zone", "card_id"],
                                "additionalProperties": False,
                            },
                        ],
                    },
                    "minItems": 1,
                    "maxItems": 2,
                },
            },
            "required": ["type", "sources"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "play_card"},
                "card_id": {"type": "string", "minLength": 1},
                "half_index": {"type": "integer", "minimum": 0, "maximum": 1},
                "target_tree_id": {"type": "string", "minLength": 1},
                "play_as": {"type": "string", "enum": ["sapling"]},
                "pay_card_ids": {
                    "type": "array",
                    "items": {"type": "string", "minLength": 1},
                    "maxItems": 3,
                },
            },
            "required": ["type", "card_id"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "finish_pending"}}, "required": ["type"], "additionalProperties": False},
        {
            "type": "object",
            "properties": {
                "type": {"const": "resolve_raccoon"},
                "card_ids": {
                    "type": "array",
                    "items": {"type": "string", "minLength": 1},
                },
            },
            "required": ["type", "card_ids"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "confirm_end"}}, "required": ["type"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "play_again"}}, "required": ["type"], "additionalProperties": False},
    ],
}

FOREST_SHUFFLE_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "language": {"type": "string", "enum": ["en", "zh"]},
        "opening_mulligan_if_no_tree": {"type": "boolean"},
        "seed": {"type": ["integer", "string"]},
    },
    "additionalProperties": False,
}

ARK_NOVA_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {"type": {"const": "choose_map"}, "map_id": {"enum": ["map0", "map1a", "map2a", "map3a", "map4a", "map5a", "map6a"]}},
            "required": ["type", "map_id"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "use_harbor"}, "card_id": {"type": "string", "pattern": "^[1-5][0-9]{2}$"}},
            "required": ["type", "card_id"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "keep_initial_cards"},
                "card_ids": {
                    "type": "array",
                    "items": {"type": "string", "pattern": "^[1-5][0-9]{2}$"},
                    "minItems": 4,
                    "maxItems": 4,
                    "uniqueItems": True,
                },
            },
            "required": ["type", "card_ids"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "cards"},
                "choose_effect_order": {"type": "boolean"},
                "choose_card_sources": {"type": "boolean"},
                "mode": {"type": "string", "enum": ["draw", "snap"]},
                "x_tokens": {"type": "integer", "minimum": 0, "maximum": 5},
                "use_multiplier_tokens": {"type": "integer", "minimum": 0, "maximum": 8},
                "display_card_id": {"type": "string", "pattern": "^[1-5][0-9]{2}$"},
                "market_card_ids": {
                    "type": "array",
                    "items": {"type": "string", "pattern": "^[1-5][0-9]{2}$"},
                    "maxItems": 4,
                    "uniqueItems": True,
                },
                "discard_ids": {
                    "type": "array",
                    "items": {"type": "string", "pattern": "^[1-5][0-9]{2}$"},
                    "maxItems": 4,
                    "uniqueItems": True,
                },
            },
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "build"},
                "choose_effect_order": {"type": "boolean"},
                "x_tokens": {"type": "integer", "minimum": 0, "maximum": 5},
                "use_multiplier_tokens": {"type": "integer", "minimum": 0, "maximum": 8},
                "buildings": {
                    "type": "array",
                    "minItems": 1,
                    "maxItems": 5,
                    "items": {
                        "type": "object",
                        "properties": {
                            "building_type": {"type": "string", "minLength": 1, "maxLength": 80},
                            "building_id": {"type": "string", "minLength": 1, "maxLength": 80},
                            "size": {"type": "integer", "minimum": 1, "maximum": 5},
                            "cells": {
                                "type": "array",
                                "items": {"type": "string", "pattern": "^[A-I][1-7]$"},
                                "minItems": 1,
                                "maxItems": 5,
                                "uniqueItems": True,
                            },
                        },
                        "required": ["building_type", "cells"],
                        "additionalProperties": False,
                    },
                },
            },
            "required": ["type", "buildings"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "animals"},
                "continue_action": {"type": "boolean"},
                "choose_effect_order": {"type": "boolean"},
                "x_tokens": {"type": "integer", "minimum": 0, "maximum": 5},
                "use_multiplier_tokens": {"type": "integer", "minimum": 0, "maximum": 8},
                "gain_reputation": {"type": "boolean"},
                "plays": {
                    "type": "array",
                    "minItems": 1,
                    "maxItems": 2,
                    "items": {
                        "type": "object",
                        "properties": {
                            "card_id": {
                                "type": "string",
                                "pattern": "^(?:4[0-9]{2}|5(?:[01][0-9]|2[0-8]))$",
                            },
                            "enclosure_id": {"type": "string", "minLength": 1, "maxLength": 80},
                            "source": {"type": "string", "enum": ["hand", "display"]},
                        },
                        "required": ["card_id", "enclosure_id"],
                        "additionalProperties": False,
                    },
                },
            },
            "required": ["type", "plays"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "association"},
                "choose_effect_order": {"type": "boolean"},
                "x_tokens": {"type": "integer", "minimum": 0, "maximum": 5},
                "use_multiplier_tokens": {"type": "integer", "minimum": 0, "maximum": 8},
                "tasks": {
                    "type": "array",
                    "minItems": 1,
                    "maxItems": 4,
                    "items": {
                        "type": "object",
                        "properties": {
                            "task": {
                                "type": "string",
                                "enum": [
                                    "reputation",
                                    "gain_2_reputation",
                                    "partner_zoo",
                                    "take_partner_zoo",
                                    "university",
                                    "take_university",
                                    "support_project",
                                    "support_conservation_project",
                                ],
                            },
                            "continent": {"type": "string", "enum": ["africa", "americas", "asia", "australia", "europe"]},
                            "university_id": {"type": "string", "minLength": 1, "maxLength": 80},
                            "project_id": {"type": "string", "pattern": "^1[0-3][0-9]$"},
                            "project_card_id": {"type": "string", "pattern": "^1[0-3][0-9]$"},
                            "slot": {"type": "integer", "minimum": 1, "maximum": 3},
                            "slot_position": {"type": "integer", "minimum": 1, "maximum": 3},
                            "release_animal_id": {
                                "type": "string",
                                "pattern": "^(?:4[0-9]{2}|5(?:[01][0-9]|2[0-8]))$",
                            },
                            "animal_id": {
                                "type": "string",
                                "pattern": "^(?:4[0-9]{2}|5(?:[01][0-9]|2[0-8]))$",
                            },
                            "wild_token_card_id": {"type": "string", "enum": ["215", "218"]},
                            "wild_token_card_ids": {
                                "type": "array", "maxItems": 2, "uniqueItems": True,
                                "items": {"type": "string", "enum": ["215", "218"]},
                            },
                            "reward_id": {"type": "string", "minLength": 1, "maxLength": 80},
                        },
                        "required": ["task"],
                        "additionalProperties": False,
                    },
                },
                "donate": {"oneOf": [{"type": "boolean"}, {"type": "integer", "minimum": 2, "maximum": 12}]},
            },
            "required": ["type", "tasks"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "sponsors"},
                "continue_action": {"type": "boolean"},
                "choose_effect_order": {"type": "boolean"},
                "mode": {"type": "string", "enum": ["play", "break"]},
                "x_tokens": {"type": "integer", "minimum": 0, "maximum": 5},
                "use_multiplier_tokens": {"type": "integer", "minimum": 0, "maximum": 8},
                "card_ids": {
                    "type": "array",
                    "items": {"type": "string", "pattern": "^2[0-6][0-9]$"},
                    "maxItems": 6,
                    "uniqueItems": True,
                },
                "unique_building_placements": {"type": "object"},
            },
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "gain_x"},
                "action_card": {"type": "string", "enum": ["cards", "build", "animals", "association", "sponsors"]},
                "use_multiplier_tokens": {"type": "integer", "minimum": 0, "maximum": 8},
            },
            "required": ["type", "action_card"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "skip_extra_action"}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "resolve_choice"},
                "choice_id": {"type": "string", "minLength": 1, "maxLength": 160},
                "selection": {},
            },
            "required": ["type", "choice_id", "selection"],
            "additionalProperties": False,
        },
    ],
}

ARK_NOVA_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "seed": {"oneOf": [{"type": "integer"}, {"type": "string", "minLength": 1, "maxLength": 80}]},
        "map_id": {"const": "map0"},
        "map_mode": {"enum": ["map0", "choose"], "default": "map0"},
    },
    "additionalProperties": False,
}

MANILA_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {"type": {"const": "bid"}, "amount": {"type": "integer", "minimum": 1}},
            "required": ["type", "amount"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "pass_bid"}}, "required": ["type"], "additionalProperties": False},
        {
            "type": "object",
            "properties": {"type": {"const": "buy_stock"}, "cargo": {"type": "string"}},
            "required": ["type", "cargo"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "pay_bid"}}, "required": ["type"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "skip_buy"}}, "required": ["type"], "additionalProperties": False},
        {
            "type": "object",
            "properties": {"type": {"const": "select_cargo"}, "cargo": {"type": "array", "items": {"type": "string"}, "minItems": 3, "maxItems": 3},
            },
            "required": ["type", "cargo"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "set_positions"},
                "positions": {"type": "array", "items": {"type": "integer", "minimum": 0, "maximum": START_POSITION_MAX}, "minItems": 3, "maxItems": 3},
            },
            "required": ["type", "positions"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "place_worker"},
                "location": {"type": "object"},
            },
            "required": ["type", "location"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "pass"}}, "required": ["type"], "additionalProperties": False},
        {
            "type": "object",
            "properties": {"type": {"const": "pledge_stock"}, "cargo": {"type": "string"}},
            "required": ["type", "cargo"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "pilot_move"},
                "size": {"type": "string", "enum": ["small", "big"]},
                "cargo": {"type": "string"},
                "delta": {"type": "integer", "minimum": -2, "maximum": 2},
            },
            "required": ["type", "size", "cargo", "delta"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "pilot_split"},
                "size": {"type": "string", "enum": ["big"]},
                "cargo_a": {"type": "string"},
                "cargo_b": {"type": "string"},
                "delta_a": {"type": "integer", "minimum": -1, "maximum": 1},
                "delta_b": {"type": "integer", "minimum": -1, "maximum": 1},
            },
            "required": ["type", "size", "cargo_a", "cargo_b", "delta_a", "delta_b"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "pirate_action"},
                "mode": {"type": "string", "enum": ["board", "plunder", "skip"]},
                "cargo": {"type": "string"},
                "result": {"type": "string", "enum": ["port", "shipyard"]},
            },
            "required": ["type", "mode"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "next_round"}}, "required": ["type"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "play_again"}}, "required": ["type"], "additionalProperties": False},
    ],
}

MANILA_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "starting_cash": {"type": "integer", "minimum": 0},
        "initial_stocks": {"type": "integer", "minimum": 0},
        "loan_amount": {"type": "integer", "minimum": 0},
        "loan_repay": {"type": "integer", "minimum": 0},
    },
    "additionalProperties": False,
}

SCOUT_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "ready_hand"},
                "flip": {"type": "boolean"},
            },
            "required": ["type", "flip"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "show"},
                "start_index": {"type": "integer", "minimum": 0},
                "end_index": {"type": "integer", "minimum": 0},
            },
            "required": ["type", "start_index", "end_index"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "scout"},
                "take_side": {"type": "string", "enum": ["left", "right"]},
                "insert_index": {"type": "integer", "minimum": 0},
                "insert_face": {"type": "string", "enum": ["a", "b"]},
            },
            "required": ["type", "take_side", "insert_index", "insert_face"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "scout_and_show"},
                "take_side": {"type": "string", "enum": ["left", "right"]},
                "insert_index": {"type": "integer", "minimum": 0},
                "insert_face": {"type": "string", "enum": ["a", "b"]},
            },
            "required": ["type", "take_side", "insert_index", "insert_face"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "finish_scout_and_show"},
            },
            "required": ["type"],
            "additionalProperties": False,
        },
    ],
}

SCOUT_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "seed": {"type": ["string", "integer", "number"]},
    },
    "additionalProperties": False,
}

CITADELS_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {"type": {"const": "next_round"}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "draft_character"},
                "rank": {"type": "integer", "minimum": 1, "maximum": 9},
            },
            "required": ["type", "rank"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "choose_income"},
                "choice": {"type": "string", "enum": ["gold", "cards"]},
            },
            "required": ["type", "choice"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "choose_draw"},
                "card_id": {"type": "string", "minLength": 1},
            },
            "required": ["type", "card_id"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "collect_tax"}}, "required": ["type"], "additionalProperties": False},
        {
            "type": "object",
            "properties": {
                "type": {"const": "use_assassin"},
                "target_rank": {"type": "integer", "minimum": 2, "maximum": 9},
            },
            "required": ["type", "target_rank"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "use_thief"},
                "target_rank": {"type": "integer", "minimum": 3, "maximum": 9},
            },
            "required": ["type", "target_rank"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "magician_swap"},
                "target_player_id": {"type": "string", "minLength": 1},
            },
            "required": ["type", "target_player_id"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "magician_redraw"},
                "card_ids": {
                    "type": "array",
                    "items": {"type": "string", "minLength": 1},
                    "minItems": 1,
                    "uniqueItems": True,
                },
            },
            "required": ["type", "card_ids"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "build"},
                "card_id": {"type": "string", "minLength": 1},
            },
            "required": ["type", "card_id"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "destroy_district"},
                "target_player_id": {"type": "string", "minLength": 1},
                "district_id": {"type": "string", "minLength": 1},
            },
            "required": ["type", "target_player_id", "district_id"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "end_turn"}}, "required": ["type"], "additionalProperties": False},
    ],
}

CITADELS_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "winning_city_size": {"type": "integer", "enum": [7, 8]},
    },
    "additionalProperties": False,
}

CENTURY_SPICE_ROAD_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "play"},
                "card_id": {"type": "string"},
                "upgrades": {
                    "type": "array",
                    "items": {"type": "string", "enum": ["yellow", "red", "green"]},
                    "maxItems": 3,
                },
                "times": {"type": "integer", "minimum": 0},
            },
            "required": ["type", "card_id"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "acquire"},
                "index": {"type": "integer", "minimum": 0, "maximum": 5},
                "payments": {
                    "type": "array",
                    "items": {"type": "string", "enum": ["yellow", "red", "green", "brown"]},
                    "maxItems": 5,
                },
            },
            "required": ["type", "index", "payments"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "rest"}}, "required": ["type"], "additionalProperties": False},
        {
            "type": "object",
            "properties": {
                "type": {"const": "claim"},
                "index": {"type": "integer", "minimum": 0, "maximum": 4},
            },
            "required": ["type", "index"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "discard"},
                "spices": {
                    "type": "object",
                    "properties": {
                        "yellow": {"type": "integer", "minimum": 0},
                        "red": {"type": "integer", "minimum": 0},
                        "green": {"type": "integer", "minimum": 0},
                        "brown": {"type": "integer", "minimum": 0},
                    },
                    "additionalProperties": False,
                },
            },
            "required": ["type", "spices"],
            "additionalProperties": False,
        },
    ],
}

CENTURY_SPICE_ROAD_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "seed": {
            "oneOf": [
                {"type": "integer"},
                {"type": "string", "minLength": 1, "maxLength": 80},
            ]
        }
    },
    "additionalProperties": False,
}

CELESTIA_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {"type": "object", "properties": {"type": {"const": "roll_dice"}}, "required": ["type"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "solo_leave"}}, "required": ["type"], "additionalProperties": False},
        {
            "type": "object",
            "properties": {
                "type": {"const": "passenger_choice"},
                "choice": {"type": "string", "enum": ["stay", "leave"]},
            },
            "required": ["type", "choice"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "play_power"},
                "card_id": {"type": "string"},
                "target_player_id": {"type": "string"},
                "dice_indexes": {
                    "type": "array",
                    "items": {"type": "integer", "minimum": 0, "maximum": 3},
                    "maxItems": 4,
                },
            },
            "required": ["type", "card_id"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "pass_special"}}, "required": ["type"], "additionalProperties": False},
        {
            "type": "object",
            "properties": {
                "type": {"const": "captain_resolve"},
                "method": {"type": "string", "enum": ["cards", "telescope"]},
                "treasure_id": {"type": "string"},
            },
            "required": ["type", "method"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "captain_fail"}}, "required": ["type"], "additionalProperties": False},
        {
            "type": "object",
            "properties": {
                "type": {"const": "jetpack_decision"},
                "use": {"type": "boolean"},
            },
            "required": ["type", "use"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "next_journey"}}, "required": ["type"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "play_again"}}, "required": ["type"], "additionalProperties": False},
    ],
}

CELESTIA_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "target_score": {"type": "integer", "minimum": 1},
    },
    "additionalProperties": False,
}

LOST_CODE_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {"type": "object", "properties": {"type": {"const": "roll_dice"}}, "required": ["type"], "additionalProperties": False},
        {
            "type": "object",
            "properties": {"type": {"const": "pass_shortcut"}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "take_shortcut"},
                "guesses": {
                    "type": "array",
                    "items": {"type": "integer", "minimum": 0, "maximum": 8},
                    "minItems": 1,
                    "maxItems": 3,
                    "uniqueItems": True,
                },
            },
            "required": ["type", "guesses"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "modify_die"},
                "die_index": {"type": "integer", "minimum": 0, "maximum": 2},
                "symbol": {"type": "string"},
            },
            "required": ["type", "die_index", "symbol"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "confirm_dice"}}, "required": ["type"], "additionalProperties": False},
        {
            "type": "object",
            "properties": {
                "type": {"const": "submit_guess"},
                "wheel_id": {"type": "string"},
                "min": {"type": "integer", "minimum": 0},
                "max": {"type": "integer", "minimum": 0},
            },
            "required": ["type", "wheel_id", "min", "max"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "replace_stone"},
                "symbol": {"type": "string"},
            },
            "required": ["type", "symbol"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "skip_exchange"}}, "required": ["type"], "additionalProperties": False},
        {
            "type": "object",
            "properties": {
                "type": {"const": "submit_final_guesses"},
                "guesses": {
                    "type": "object",
                    "additionalProperties": {
                        "type": "array",
                        "items": {"type": "integer", "minimum": 0, "maximum": 8},
                        "maxItems": 3,
                        "uniqueItems": True,
                    },
                },
            },
            "required": ["type", "guesses"],
            "additionalProperties": False,
        },
    ],
}

LOST_CODE_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "mode": {"type": "string", "enum": ["standard", "intro", "x_race"]},
        "deadly_shortcut": {"type": "boolean"},
        "curse_of_temple": {"type": "boolean"},
    },
    "additionalProperties": False,
}

CRIMINAL_DANCE_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "play_card"},
                "card_id": {"type": "string", "minLength": 1},
                "target_player_id": {"type": "string", "minLength": 1},
                "your_card_id": {"type": "string", "minLength": 1},
                "target_card_id": {"type": "string", "minLength": 1},
            },
            "required": ["type", "card_id"],
            "additionalProperties": True,
        },
        {"type": "object", "properties": {"type": {"const": "play_again"}}, "required": ["type"], "additionalProperties": False},
    ],
}

CRIMINAL_DANCE_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "enable_boy": {"type": "boolean"},
        "enable_chief": {"type": "boolean"},
        "detective_activation_rule": {"type": "string", "enum": ["hand_leq_3", "round_ge_2", "always"]},
        "dog_fail_behavior": {"type": "string", "enum": ["discard", "give_to_target"]},
        "boy_visibility_mode": {"type": "string", "enum": ["boy_knows_criminal", "mutual"]},
        "scoring_enabled": {"type": "boolean"},
        "target_score_by_player_count": {
            "type": "object",
            "additionalProperties": {"type": "integer", "minimum": 1},
        },
    },
    "additionalProperties": False,
}

WAVELENGTH_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {"type": {"const": "submit_clue"}, "clue": {"type": "string", "minLength": 1, "maxLength": 200}},
            "required": ["type", "clue"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "submit_team_guess"}, "pos": {"type": "number", "minimum": -1.0, "maximum": 1.0}},
            "required": ["type", "pos"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "update_team_guess"}, "pos": {"type": "number", "minimum": -1.0, "maximum": 1.0}},
            "required": ["type", "pos"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "submit_side_guess"}, "side": {"type": "string", "enum": ["LEFT", "RIGHT"]}},
            "required": ["type", "side"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "continue_next_round"}},
            "required": ["type"],
            "additionalProperties": False,
        },
    ],
}

WAVELENGTH_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "target_score": {"type": "integer", "minimum": 1},
        "starting_score_second_team": {"type": "integer", "minimum": 0},
        "enable_catch_up_rule": {"type": "boolean"},
    },
    "additionalProperties": False,
}

GUANDAN_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "play"},
                "card_ids": {
                    "type": "array",
                    "items": {"type": "integer"},
                    "minItems": 1,
                },
            },
            "required": ["type", "card_ids"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "pass"}}, "required": ["type"], "additionalProperties": False},
        {
            "type": "object",
            "properties": {"type": {"const": "tribute_select"}, "card_id": {"type": "integer"}},
            "required": ["type", "card_id"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "return_select"}, "card_id": {"type": "integer"}},
            "required": ["type", "card_id"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "next_round"}}, "required": ["type"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "play_again"}}, "required": ["type"], "additionalProperties": False},
    ],
}

GUANDAN_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "hard_bomb_beats_soft": {"type": "boolean"},
        "require_partner_not_last_for_a": {"type": "boolean"},
        # "agent" hands every bot seat to the room Agent, one agent per bot.
        "bot_mode": {"type": "string", "enum": ["auto", "heuristic", "nn", "agent"]},
        "bot_nn_checkpoint": {"type": "string", "maxLength": 240},
        "bot_think_time_ms": {"type": "integer", "minimum": 40, "maximum": 120000},
        "bot_mcts_max_time_ms": {"type": ["integer", "null"], "minimum": 25, "maximum": 120000},
        "bot_minimax_max_time_ms": {"type": ["integer", "null"], "minimum": 25, "maximum": 120000},
    },
    "additionalProperties": False,
}

HOT_STREAK_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "draft_ticket"},
                "stack_id": {
                    "type": "string",
                    "enum": ["blaze", "dash", "ripple", "comet", "yes", "no"],
                },
                "mode": {"type": "string", "enum": ["safe", "risky"]},
                "double_bet_id": {"type": ["string", "null"], "minLength": 1, "maxLength": 160},
            },
            "required": ["type", "stack_id", "mode"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "submit_race_cards"},
                "card_ids": {
                    "type": "array",
                    "items": {"type": "string", "minLength": 3, "maxLength": 100},
                    "minItems": 1,
                    "maxItems": 2,
                    "uniqueItems": True,
                },
            },
            "required": ["type", "card_ids"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "advance_race"},
                "expected_step_index": {"type": "integer", "minimum": 0},
            },
            "required": ["type", "expected_step_index"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "next_round"}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "play_again"}},
            "required": ["type"],
            "additionalProperties": False,
        },
    ],
}

HOT_STREAK_CONFIG_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
}

KRONOLOGIC_CHARACTER_IDS = ["archivist", "conductor", "engineer", "patron", "singer", "courier"]
KRONOLOGIC_LOCATION_IDS = ["grand_hall", "archive", "rehearsal", "backstage", "dressing_room", "orchestra_pit"]
KRONOLOGIC_CASE_IDS = [
    "sealed-score-01",
    "sealed-score-02",
    "sealed-score-03",
    "sealed-score-04",
    "sealed-score-05",
]
KRONOLOGIC_ANSWER_PROPERTIES = {
    "type": {"type": "string"},
    "character_id": {"type": "string", "enum": KRONOLOGIC_CHARACTER_IDS},
    "location_id": {"type": "string", "enum": KRONOLOGIC_LOCATION_IDS},
    "time": {"type": "integer", "minimum": 1, "maximum": 6},
}

KRONOLOGIC_ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "ask"},
                "query_type": {"const": "time"},
                "location_id": {"type": "string", "enum": KRONOLOGIC_LOCATION_IDS},
                "time": {"type": "integer", "minimum": 1, "maximum": 6},
            },
            "required": ["type", "query_type", "location_id", "time"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "ask"},
                "query_type": {"const": "character"},
                "location_id": {"type": "string", "enum": KRONOLOGIC_LOCATION_IDS},
                "character_id": {"type": "string", "enum": KRONOLOGIC_CHARACTER_IDS},
            },
            "required": ["type", "query_type", "location_id", "character_id"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {**KRONOLOGIC_ANSWER_PROPERTIES, "type": {"const": "start_accusation"}},
            "required": ["type", "character_id", "location_id", "time"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {**KRONOLOGIC_ANSWER_PROPERTIES, "type": {"const": "join_accusation"}},
            "required": ["type", "character_id", "location_id", "time"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "decline_accusation"}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "ready_next_turn"}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "set_note_mark"},
                "time": {"type": "integer", "minimum": 1, "maximum": 6},
                "location_id": {"type": "string", "enum": KRONOLOGIC_LOCATION_IDS},
                "character_id": {"type": "string", "enum": KRONOLOGIC_CHARACTER_IDS},
                "mark": {"type": "string", "enum": ["unknown", "possible", "excluded", "confirmed"]},
            },
            "required": ["type", "time", "location_id", "character_id", "mark"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "set_note_count"},
                "query_type": {"const": "time"},
                "location_id": {"type": "string", "enum": KRONOLOGIC_LOCATION_IDS},
                "time": {"type": "integer", "minimum": 1, "maximum": 6},
                "count": {"type": ["integer", "null"], "minimum": 0, "maximum": 6},
            },
            "required": ["type", "query_type", "location_id", "time", "count"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "set_note_count"},
                "query_type": {"const": "character"},
                "location_id": {"type": "string", "enum": KRONOLOGIC_LOCATION_IDS},
                "character_id": {"type": "string", "enum": KRONOLOGIC_CHARACTER_IDS},
                "count": {"type": ["integer", "null"], "minimum": 0, "maximum": 6},
            },
            "required": ["type", "query_type", "location_id", "character_id", "count"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "play_again"}},
            "required": ["type"],
            "additionalProperties": False,
        },
    ],
}

KRONOLOGIC_CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "language": {"type": "string", "enum": ["zh", "en"]},
        "case_source": {"type": "string", "enum": ["random", "preset"]},
        "difficulty": {"type": "string", "enum": ["any", "1", "2", "3"]},
        "case_id": {"type": "string", "enum": KRONOLOGIC_CASE_IDS},
        "seed": {
            "oneOf": [
                {"type": "integer"},
                {"type": "string", "maxLength": 80},
            ]
        },
    },
    "additionalProperties": False,
}

register_game(
    GameDefinition(
        game_id=CaboGame.game_id,
        name="Cabo",
        name_zh="卡波",
        min_players=CaboGame.min_players,
        max_players=CaboGame.max_players,
        turn_mode="turn",
        action_schema=CABO_ACTION_SCHEMA,
        config_schema=CABO_CONFIG_SCHEMA,
        module=CaboGame,
        serialize=CaboGame.serialize,
        deserialize=CaboGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=GuandanGame.game_id,
        name="Guandan",
        name_zh="掼蛋",
        min_players=GuandanGame.min_players,
        max_players=GuandanGame.max_players,
        turn_mode="turn",
        action_schema=GUANDAN_ACTION_SCHEMA,
        config_schema=GUANDAN_CONFIG_SCHEMA,
        module=GuandanGame,
        serialize=GuandanGame.serialize,
        deserialize=GuandanGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=TexasHoldemGame.game_id,
        name="Texas Hold'em",
        name_zh="德州扑克",
        min_players=TexasHoldemGame.min_players,
        max_players=TexasHoldemGame.max_players,
        turn_mode="turn",
        action_schema=TEXAS_HOLDEM_ACTION_SCHEMA,
        config_schema=TEXAS_HOLDEM_CONFIG_SCHEMA,
        module=TexasHoldemGame,
        serialize=TexasHoldemGame.serialize,
        deserialize=TexasHoldemGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=CoyoteGame.game_id,
        name="Coyote",
        name_zh="猜狐狸",
        min_players=CoyoteGame.min_players,
        max_players=CoyoteGame.max_players,
        turn_mode="turn",
        action_schema=COYOTE_ACTION_SCHEMA,
        config_schema=COYOTE_CONFIG_SCHEMA,
        module=CoyoteGame,
        serialize=CoyoteGame.serialize,
        deserialize=CoyoteGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=InAGroveGame.game_id,
        name="In a Grove",
        name_zh="竹林之中",
        min_players=InAGroveGame.min_players,
        max_players=InAGroveGame.max_players,
        turn_mode="turn",
        action_schema=IN_A_GROVE_ACTION_SCHEMA,
        config_schema=IN_A_GROVE_CONFIG_SCHEMA,
        module=InAGroveGame,
        serialize=InAGroveGame.serialize,
        deserialize=InAGroveGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=TagironGame.game_id,
        name="Tagiron",
        name_zh="逻辑对决",
        min_players=TagironGame.min_players,
        max_players=TagironGame.max_players,
        turn_mode="turn",
        action_schema=TAGIRON_ACTION_SCHEMA,
        config_schema=TAGIRON_CONFIG_SCHEMA,
        module=TagironGame,
        serialize=TagironGame.serialize,
        deserialize=TagironGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=TuringMachineGame.game_id,
        name="Turing Machine",
        name_zh="图灵机",
        min_players=TuringMachineGame.min_players,
        max_players=TuringMachineGame.max_players,
        turn_mode="simultaneous",
        action_schema=TURING_MACHINE_ACTION_SCHEMA,
        config_schema=TURING_MACHINE_CONFIG_SCHEMA,
        module=TuringMachineGame,
        serialize=TuringMachineGame.serialize,
        deserialize=TuringMachineGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=DaVinciCodeGame.game_id,
        name="Da Vinci Code",
        name_zh="达芬奇密码",
        min_players=DaVinciCodeGame.min_players,
        max_players=DaVinciCodeGame.max_players,
        turn_mode="turn",
        action_schema=DAVINCI_CODE_ACTION_SCHEMA,
        config_schema=DAVINCI_CODE_CONFIG_SCHEMA,
        module=DaVinciCodeGame,
        serialize=DaVinciCodeGame.serialize,
        deserialize=DaVinciCodeGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=SixNimmtGame.game_id,
        name="6 nimmt!",
        name_zh="谁是牛头王",
        min_players=SixNimmtGame.min_players,
        max_players=SixNimmtGame.max_players,
        turn_mode="simultaneous",
        action_schema=SIX_NIMMT_ACTION_SCHEMA,
        config_schema=SIX_NIMMT_CONFIG_SCHEMA,
        module=SixNimmtGame,
        serialize=SixNimmtGame.serialize,
        deserialize=SixNimmtGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=GizmosGame.game_id,
        name="Gizmos",
        name_zh="巧妙装置",
        min_players=GizmosGame.min_players,
        max_players=GizmosGame.max_players,
        turn_mode="turn",
        action_schema=GIZMOS_ACTION_SCHEMA,
        config_schema=GIZMOS_CONFIG_SCHEMA,
        module=GizmosGame,
        serialize=GizmosGame.serialize,
        deserialize=GizmosGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=SplendorGame.game_id,
        name="Splendor",
        name_zh="璀璨宝石",
        min_players=SplendorGame.min_players,
        max_players=SplendorGame.max_players,
        turn_mode="turn",
        action_schema=SPLENDOR_ACTION_SCHEMA,
        config_schema=SPLENDOR_CONFIG_SCHEMA,
        module=SplendorGame,
        serialize=SplendorGame.serialize,
        deserialize=SplendorGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=PokemonSplendorGame.game_id,
        name="Splendor: Pokemon",
        name_zh="璀璨宝石：宝可梦",
        min_players=PokemonSplendorGame.min_players,
        max_players=PokemonSplendorGame.max_players,
        turn_mode="turn",
        action_schema=SPLENDOR_POKEMON_ACTION_SCHEMA,
        config_schema=SPLENDOR_POKEMON_CONFIG_SCHEMA,
        module=PokemonSplendorGame,
        serialize=PokemonSplendorGame.serialize,
        deserialize=PokemonSplendorGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=PokemonAdventureGame.game_id,
        name="Pokémon Paper Safari",
        name_zh="宝可梦奇遇",
        min_players=PokemonAdventureGame.min_players,
        max_players=PokemonAdventureGame.max_players,
        turn_mode="turn",
        action_schema=POKEMON_ADVENTURE_ACTION_SCHEMA,
        config_schema=POKEMON_ADVENTURE_CONFIG_SCHEMA,
        module=PokemonAdventureGame,
        serialize=PokemonAdventureGame.serialize,
        deserialize=PokemonAdventureGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=PointSaladGame.game_id,
        name="Point Salad",
        name_zh="得分沙拉",
        min_players=PointSaladGame.min_players,
        max_players=PointSaladGame.max_players,
        turn_mode="turn",
        action_schema=POINT_SALAD_ACTION_SCHEMA,
        config_schema=POINT_SALAD_CONFIG_SCHEMA,
        module=PointSaladGame,
        serialize=PointSaladGame.serialize,
        deserialize=PointSaladGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=AbracaWhatGame.game_id,
        name="Abraca What",
        name_zh="出包魔法师",
        min_players=AbracaWhatGame.min_players,
        max_players=AbracaWhatGame.max_players,
        turn_mode="turn",
        action_schema=ABRACA_WHAT_ACTION_SCHEMA,
        config_schema=ABRACA_WHAT_CONFIG_SCHEMA,
        module=AbracaWhatGame,
        serialize=AbracaWhatGame.serialize,
        deserialize=AbracaWhatGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=SkullGame.game_id,
        name="Skull",
        name_zh="骷髅牌",
        min_players=SkullGame.min_players,
        max_players=SkullGame.max_players,
        turn_mode="turn",
        action_schema=SKULL_ACTION_SCHEMA,
        config_schema=SKULL_CONFIG_SCHEMA,
        module=SkullGame,
        serialize=SkullGame.serialize,
        deserialize=SkullGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=CatInBoxGame.game_id,
        name="Cat in the Box",
        name_zh="盒中猫",
        min_players=CatInBoxGame.min_players,
        max_players=CatInBoxGame.max_players,
        turn_mode="turn",
        action_schema=CAT_IN_BOX_ACTION_SCHEMA,
        config_schema=CAT_IN_BOX_CONFIG_SCHEMA,
        module=CatInBoxGame,
        serialize=CatInBoxGame.serialize,
        deserialize=CatInBoxGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=DrawGuessGame.game_id,
        name="Draw & Guess",
        name_zh="你画我猜",
        min_players=DrawGuessGame.min_players,
        max_players=DrawGuessGame.max_players,
        turn_mode="simultaneous",
        action_schema=DRAW_GUESS_ACTION_SCHEMA,
        config_schema=DRAW_GUESS_CONFIG_SCHEMA,
        module=DrawGuessGame,
        serialize=DrawGuessGame.serialize,
        deserialize=DrawGuessGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=BlitzSketchGame.game_id,
        name="Blitz Sketch",
        name_zh="极速画猜",
        min_players=BlitzSketchGame.min_players,
        max_players=BlitzSketchGame.max_players,
        turn_mode="simultaneous",
        action_schema=BLITZ_SKETCH_ACTION_SCHEMA,
        config_schema=BLITZ_SKETCH_CONFIG_SCHEMA,
        module=BlitzSketchGame,
        serialize=BlitzSketchGame.serialize,
        deserialize=BlitzSketchGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=FakeArtistGame.game_id,
        name="A Fake Artist Goes to New York",
        name_zh="伪装艺术",
        min_players=FakeArtistGame.min_players,
        max_players=FakeArtistGame.max_players,
        turn_mode="turn",
        action_schema=FAKE_ARTIST_ACTION_SCHEMA,
        config_schema=FAKE_ARTIST_CONFIG_SCHEMA,
        module=FakeArtistGame,
        serialize=FakeArtistGame.serialize,
        deserialize=FakeArtistGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=ThingsInRingsGame.game_id,
        name="Things in Rings",
        name_zh="环中物语",
        min_players=ThingsInRingsGame.min_players,
        max_players=ThingsInRingsGame.max_players,
        turn_mode="turn",
        action_schema=THINGS_IN_RINGS_ACTION_SCHEMA,
        config_schema=THINGS_IN_RINGS_CONFIG_SCHEMA,
        module=ThingsInRingsGame,
        serialize=ThingsInRingsGame.serialize,
        deserialize=ThingsInRingsGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=CyberPicturesGame.game_id,
        name="Cyber Pictures",
        name_zh="赛博猜图",
        min_players=CyberPicturesGame.min_players,
        max_players=CyberPicturesGame.max_players,
        turn_mode="simultaneous",
        action_schema=CYBER_PICTURES_ACTION_SCHEMA,
        config_schema=CYBER_PICTURES_CONFIG_SCHEMA,
        module=CyberPicturesGame,
        serialize=CyberPicturesGame.serialize,
        deserialize=CyberPicturesGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=DecryptoGame.game_id,
        name="Decrypto",
        name_zh="截码战",
        min_players=DecryptoGame.min_players,
        max_players=DecryptoGame.max_players,
        turn_mode="simultaneous",
        action_schema=DECRYPTO_ACTION_SCHEMA,
        config_schema=DECRYPTO_CONFIG_SCHEMA,
        module=DecryptoGame,
        serialize=DecryptoGame.serialize,
        deserialize=DecryptoGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=WordDecodeGame.game_id,
        name="猜字解底",
        name_zh="猜字解底",
        min_players=WordDecodeGame.min_players,
        max_players=WordDecodeGame.max_players,
        turn_mode="simultaneous",
        action_schema=WORD_DECODE_ACTION_SCHEMA,
        config_schema=WORD_DECODE_CONFIG_SCHEMA,
        module=WordDecodeGame,
        serialize=WordDecodeGame.serialize,
        deserialize=WordDecodeGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=ImpressionFlowerGame.game_id,
        name="Impression Flower",
        name_zh="印象花语",
        min_players=ImpressionFlowerGame.min_players,
        max_players=ImpressionFlowerGame.max_players,
        turn_mode="simultaneous",
        action_schema=IMPRESSION_FLOWER_ACTION_SCHEMA,
        config_schema=IMPRESSION_FLOWER_CONFIG_SCHEMA,
        module=ImpressionFlowerGame,
        serialize=ImpressionFlowerGame.serialize,
        deserialize=ImpressionFlowerGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=BlokusGame.game_id,
        name="Blokus",
        name_zh="角斗士棋",
        min_players=BlokusGame.min_players,
        max_players=BlokusGame.max_players,
        turn_mode="turn",
        action_schema=BLOKUS_ACTION_SCHEMA,
        config_schema=BLOKUS_CONFIG_SCHEMA,
        module=BlokusGame,
        serialize=BlokusGame.serialize,
        deserialize=BlokusGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=ProjectLGame.game_id,
        name="Project L",
        name_zh="L计划",
        min_players=ProjectLGame.min_players,
        max_players=ProjectLGame.max_players,
        turn_mode="turn",
        action_schema=PROJECT_L_ACTION_SCHEMA,
        config_schema=PROJECT_L_CONFIG_SCHEMA,
        module=ProjectLGame,
        serialize=ProjectLGame.serialize,
        deserialize=ProjectLGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=AiDixitGame.game_id,
        name="AI Dixit",
        name_zh="AI 画物语",
        min_players=AiDixitGame.min_players,
        max_players=AiDixitGame.max_players,
        turn_mode="simultaneous",
        action_schema=AI_DIXIT_ACTION_SCHEMA,
        config_schema=AI_DIXIT_CONFIG_SCHEMA,
        module=AiDixitGame,
        serialize=AiDixitGame.serialize,
        deserialize=AiDixitGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=Flip7Game.game_id,
        name="Flip7flash",
        name_zh="翻转七",
        min_players=Flip7Game.min_players,
        max_players=Flip7Game.max_players,
        turn_mode="turn",
        action_schema=FLIP7_ACTION_SCHEMA,
        config_schema=FLIP7_CONFIG_SCHEMA,
        module=Flip7Game,
        serialize=Flip7Game.serialize,
        deserialize=Flip7Game.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=YahtzeeGame.game_id,
        name="Yahtzee",
        name_zh="快艇骰子",
        min_players=YahtzeeGame.min_players,
        max_players=YahtzeeGame.max_players,
        turn_mode="turn",
        action_schema=YAHTZEE_ACTION_SCHEMA,
        config_schema=YAHTZEE_CONFIG_SCHEMA,
        module=YahtzeeGame,
        serialize=YahtzeeGame.serialize,
        deserialize=YahtzeeGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=IstanbulGame.game_id,
        name="Istanbul",
        name_zh="伊斯坦堡",
        min_players=IstanbulGame.min_players,
        max_players=IstanbulGame.max_players,
        turn_mode="turn",
        action_schema=ISTANBUL_ACTION_SCHEMA,
        config_schema=ISTANBUL_CONFIG_SCHEMA,
        module=IstanbulGame,
        serialize=IstanbulGame.serialize,
        deserialize=IstanbulGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=GoldRushGame.game_id,
        name="Gold Rush",
        name_zh="淘金热",
        min_players=GoldRushGame.min_players,
        max_players=GoldRushGame.max_players,
        turn_mode="turn",
        action_schema=GOLD_RUSH_ACTION_SCHEMA,
        config_schema=GOLD_RUSH_CONFIG_SCHEMA,
        module=GoldRushGame,
        serialize=GoldRushGame.serialize,
        deserialize=GoldRushGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=IncanGoldGame.game_id,
        name="Incan Gold",
        name_zh="印加宝藏",
        min_players=IncanGoldGame.min_players,
        max_players=IncanGoldGame.max_players,
        turn_mode="simultaneous",
        action_schema=INCAN_GOLD_ACTION_SCHEMA,
        config_schema=INCAN_GOLD_CONFIG_SCHEMA,
        module=IncanGoldGame,
        serialize=IncanGoldGame.serialize,
        deserialize=IncanGoldGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=CelestiaGame.game_id,
        name="Celestia",
        name_zh="空中之城",
        min_players=CelestiaGame.min_players,
        max_players=CelestiaGame.max_players,
        turn_mode="turn",
        action_schema=CELESTIA_ACTION_SCHEMA,
        config_schema=CELESTIA_CONFIG_SCHEMA,
        module=CelestiaGame,
        serialize=CelestiaGame.serialize,
        deserialize=CelestiaGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=AgeOfWarGame.game_id,
        name="Age of War",
        name_zh="战国时代",
        min_players=AgeOfWarGame.min_players,
        max_players=AgeOfWarGame.max_players,
        turn_mode="turn",
        action_schema=AGE_OF_WAR_ACTION_SCHEMA,
        config_schema=AGE_OF_WAR_CONFIG_SCHEMA,
        module=AgeOfWarGame,
        serialize=AgeOfWarGame.serialize,
        deserialize=AgeOfWarGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=KobayakawaGame.game_id,
        name="Kobayakawa",
        name_zh="小早川",
        min_players=KobayakawaGame.min_players,
        max_players=KobayakawaGame.max_players,
        turn_mode="turn",
        action_schema=KOBAYAKAWA_ACTION_SCHEMA,
        config_schema=KOBAYAKAWA_CONFIG_SCHEMA,
        module=KobayakawaGame,
        serialize=KobayakawaGame.serialize,
        deserialize=KobayakawaGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=TucanoGame.game_id,
        name="Tucano",
        name_zh="巨嘴鸟",
        min_players=TucanoGame.min_players,
        max_players=TucanoGame.max_players,
        turn_mode="turn",
        action_schema=TUCANO_ACTION_SCHEMA,
        config_schema=TUCANO_CONFIG_SCHEMA,
        module=TucanoGame,
        serialize=TucanoGame.serialize,
        deserialize=TucanoGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=WitchsBrewGame.game_id,
        name="Witch's Brew",
        name_zh="女巫的佳酿",
        min_players=WitchsBrewGame.min_players,
        max_players=WitchsBrewGame.max_players,
        turn_mode="turn",
        action_schema=WITCHS_BREW_ACTION_SCHEMA,
        config_schema=WITCHS_BREW_CONFIG_SCHEMA,
        module=WitchsBrewGame,
        serialize=WitchsBrewGame.serialize,
        deserialize=WitchsBrewGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=RaGame.game_id,
        name="Ra",
        name_zh="太阳神",
        min_players=RaGame.min_players,
        max_players=RaGame.max_players,
        turn_mode="turn",
        action_schema=RA_ACTION_SCHEMA,
        config_schema=RA_CONFIG_SCHEMA,
        module=RaGame,
        serialize=RaGame.serialize,
        deserialize=RaGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=RebelPrincessGame.game_id,
        name="Rebel Princess",
        name_zh="叛逆公主",
        min_players=RebelPrincessGame.min_players,
        max_players=RebelPrincessGame.max_players,
        turn_mode="turn",
        action_schema=REBEL_PRINCESS_ACTION_SCHEMA,
        config_schema=REBEL_PRINCESS_CONFIG_SCHEMA,
        module=RebelPrincessGame,
        serialize=RebelPrincessGame.serialize,
        deserialize=RebelPrincessGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=ScoutGame.game_id,
        name="Scout",
        name_zh="马戏星探",
        min_players=ScoutGame.min_players,
        max_players=ScoutGame.max_players,
        turn_mode="turn",
        action_schema=SCOUT_ACTION_SCHEMA,
        config_schema=SCOUT_CONFIG_SCHEMA,
        module=ScoutGame,
        serialize=ScoutGame.serialize,
        deserialize=ScoutGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=HalliGalliGame.game_id,
        name="Halli Galli",
        name_zh="德国心脏病",
        min_players=HalliGalliGame.min_players,
        max_players=HalliGalliGame.max_players,
        turn_mode="turn",
        action_schema=HALLI_GALLI_ACTION_SCHEMA,
        config_schema=HALLI_GALLI_CONFIG_SCHEMA,
        module=HalliGalliGame,
        serialize=HalliGalliGame.serialize,
        deserialize=HalliGalliGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=PerfectMismatchGame.game_id,
        name="Perfect Mismatch",
        name_zh="绝妙误解",
        min_players=PerfectMismatchGame.min_players,
        max_players=PerfectMismatchGame.max_players,
        turn_mode="simultaneous",
        action_schema=PERFECT_MISMATCH_ACTION_SCHEMA,
        config_schema=PERFECT_MISMATCH_CONFIG_SCHEMA,
        module=PerfectMismatchGame,
        serialize=PerfectMismatchGame.serialize,
        deserialize=PerfectMismatchGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=CompressGame.game_id,
        name="Compress",
        name_zh="脑力压缩",
        min_players=CompressGame.min_players,
        max_players=CompressGame.max_players,
        turn_mode="turn",
        action_schema=COMPRESS_ACTION_SCHEMA,
        config_schema=COMPRESS_CONFIG_SCHEMA,
        module=CompressGame,
        serialize=CompressGame.serialize,
        deserialize=CompressGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=HanabiGame.game_id,
        name="Hanabi",
        name_zh="花火",
        min_players=HanabiGame.min_players,
        max_players=HanabiGame.max_players,
        turn_mode="turn",
        action_schema=HANABI_ACTION_SCHEMA,
        config_schema=HANABI_CONFIG_SCHEMA,
        module=HanabiGame,
        serialize=HanabiGame.serialize,
        deserialize=HanabiGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=TheGangGame.game_id,
        name="The Gang",
        name_zh="纸牌帮",
        min_players=TheGangGame.min_players,
        max_players=TheGangGame.max_players,
        turn_mode="simultaneous",
        action_schema=THE_GANG_ACTION_SCHEMA,
        config_schema=THE_GANG_CONFIG_SCHEMA,
        module=TheGangGame,
        serialize=TheGangGame.serialize,
        deserialize=TheGangGame.deserialize,
    )
)
register_game(
    GameDefinition(
        game_id=FangNiaoGame.game_id,
        name="Square Bird",
        name_zh="方鸟",
        min_players=FangNiaoGame.min_players,
        max_players=FangNiaoGame.max_players,
        turn_mode="turn",
        action_schema=FANG_NIAO_ACTION_SCHEMA,
        config_schema=FANG_NIAO_CONFIG_SCHEMA,
        module=FangNiaoGame,
        serialize=FangNiaoGame.serialize,
        deserialize=FangNiaoGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=CarcassonneGame.game_id,
        name="Carcassonne",
        name_zh="卡卡颂",
        min_players=CarcassonneGame.min_players,
        max_players=CarcassonneGame.max_players,
        turn_mode="turn",
        action_schema=CARCASSONNE_ACTION_SCHEMA,
        config_schema=CARCASSONNE_CONFIG_SCHEMA,
        module=CarcassonneGame,
        serialize=CarcassonneGame.serialize,
        deserialize=CarcassonneGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=AzulGame.game_id,
        name="Azul",
        name_zh="花砖物语",
        min_players=AzulGame.min_players,
        max_players=AzulGame.max_players,
        turn_mode="turn",
        action_schema=AZUL_ACTION_SCHEMA,
        config_schema=AZUL_CONFIG_SCHEMA,
        module=AzulGame,
        serialize=AzulGame.serialize,
        deserialize=AzulGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=AzulSintraGame.game_id,
        name="Azul: Stained Glass of Sintra",
        name_zh="花砖物语：琉璃之光",
        min_players=AzulSintraGame.min_players,
        max_players=AzulSintraGame.max_players,
        turn_mode="turn",
        action_schema=AZUL_SINTRA_ACTION_SCHEMA,
        config_schema=AZUL_SINTRA_CONFIG_SCHEMA,
        module=AzulSintraGame,
        serialize=AzulSintraGame.serialize,
        deserialize=AzulSintraGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=AzulSummerPavilionGame.game_id,
        name="Azul: Summer Pavilion",
        name_zh="花砖物语：夏日行宫",
        min_players=AzulSummerPavilionGame.min_players,
        max_players=AzulSummerPavilionGame.max_players,
        turn_mode="turn",
        action_schema=AZUL_SUMMER_PAVILION_ACTION_SCHEMA,
        config_schema=AZUL_SUMMER_PAVILION_CONFIG_SCHEMA,
        module=AzulSummerPavilionGame,
        serialize=AzulSummerPavilionGame.serialize,
        deserialize=AzulSummerPavilionGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=SagradaGame.game_id,
        name="Sagrada",
        name_zh="圣家族大教堂",
        min_players=SagradaGame.min_players,
        max_players=SagradaGame.max_players,
        turn_mode="turn",
        action_schema=SAGRADA_ACTION_SCHEMA,
        config_schema=SAGRADA_CONFIG_SCHEMA,
        module=SagradaGame,
        serialize=SagradaGame.serialize,
        deserialize=SagradaGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=TrekkingHistoryGame.game_id,
        name="Trekking through History",
        name_zh="历史奇旅",
        min_players=TrekkingHistoryGame.min_players,
        max_players=TrekkingHistoryGame.max_players,
        turn_mode="turn",
        action_schema=TREKKING_HISTORY_ACTION_SCHEMA,
        config_schema=TREKKING_HISTORY_CONFIG_SCHEMA,
        module=TrekkingHistoryGame,
        serialize=TrekkingHistoryGame.serialize,
        deserialize=TrekkingHistoryGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=WanderingTowersGame.game_id,
        name="Wandering Towers",
        name_zh="巫师飞塔",
        min_players=WanderingTowersGame.min_players,
        max_players=WanderingTowersGame.max_players,
        turn_mode="turn",
        action_schema=WANDERING_TOWERS_ACTION_SCHEMA,
        config_schema=WANDERING_TOWERS_CONFIG_SCHEMA,
        module=WanderingTowersGame,
        serialize=WanderingTowersGame.serialize,
        deserialize=WanderingTowersGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=PatchworkGame.game_id,
        name="Patchwork",
        name_zh="拼布艺术",
        min_players=PatchworkGame.min_players,
        max_players=PatchworkGame.max_players,
        turn_mode="turn",
        action_schema=PATCHWORK_ACTION_SCHEMA,
        config_schema=PATCHWORK_CONFIG_SCHEMA,
        module=PatchworkGame,
        serialize=PatchworkGame.serialize,
        deserialize=PatchworkGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=IsleOfSkyeGame.game_id,
        name="Isle of Skye",
        name_zh="斯凯岛",
        min_players=IsleOfSkyeGame.min_players,
        max_players=IsleOfSkyeGame.max_players,
        turn_mode="turn",
        action_schema=ISLE_OF_SKYE_ACTION_SCHEMA,
        config_schema=ISLE_OF_SKYE_CONFIG_SCHEMA,
        module=IsleOfSkyeGame,
        serialize=IsleOfSkyeGame.serialize,
        deserialize=IsleOfSkyeGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=ForestShuffleGame.game_id,
        name="Forest Shuffle",
        name_zh="森森不息",
        min_players=ForestShuffleGame.min_players,
        max_players=ForestShuffleGame.max_players,
        turn_mode="turn",
        action_schema=FOREST_SHUFFLE_ACTION_SCHEMA,
        config_schema=FOREST_SHUFFLE_CONFIG_SCHEMA,
        module=ForestShuffleGame,
        serialize=ForestShuffleGame.serialize,
        deserialize=ForestShuffleGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=ArkNovaGame.game_id,
        name="Ark Nova",
        name_zh="方舟动物园",
        min_players=ArkNovaGame.min_players,
        max_players=ArkNovaGame.max_players,
        turn_mode="turn",
        action_schema=ARK_NOVA_ACTION_SCHEMA,
        config_schema=ARK_NOVA_CONFIG_SCHEMA,
        module=ArkNovaGame,
        serialize=ArkNovaGame.serialize,
        deserialize=ArkNovaGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=ManilaGame.game_id,
        name="Manila",
        name_zh="马尼拉",
        min_players=ManilaGame.min_players,
        max_players=ManilaGame.max_players,
        turn_mode="turn",
        action_schema=MANILA_ACTION_SCHEMA,
        config_schema=MANILA_CONFIG_SCHEMA,
        module=ManilaGame,
        serialize=ManilaGame.serialize,
        deserialize=ManilaGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=CitadelsGame.game_id,
        name="Citadels",
        name_zh="富饶之城",
        min_players=CitadelsGame.min_players,
        max_players=CitadelsGame.max_players,
        turn_mode="turn",
        action_schema=CITADELS_ACTION_SCHEMA,
        config_schema=CITADELS_CONFIG_SCHEMA,
        module=CitadelsGame,
        serialize=CitadelsGame.serialize,
        deserialize=CitadelsGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=CenturySpiceRoadGame.game_id,
        name="Century: Spice Road",
        name_zh="香料之路",
        min_players=CenturySpiceRoadGame.min_players,
        max_players=CenturySpiceRoadGame.max_players,
        turn_mode="turn",
        action_schema=CENTURY_SPICE_ROAD_ACTION_SCHEMA,
        config_schema=CENTURY_SPICE_ROAD_CONFIG_SCHEMA,
        module=CenturySpiceRoadGame,
        serialize=CenturySpiceRoadGame.serialize,
        deserialize=CenturySpiceRoadGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=LostCodeGame.game_id,
        name="The Lost Code",
        name_zh="迷失代码",
        min_players=LostCodeGame.min_players,
        max_players=LostCodeGame.max_players,
        turn_mode="turn",
        action_schema=LOST_CODE_ACTION_SCHEMA,
        config_schema=LOST_CODE_CONFIG_SCHEMA,
        module=LostCodeGame,
        serialize=LostCodeGame.serialize,
        deserialize=LostCodeGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=CriminalDanceGame.game_id,
        name="Criminal Dance",
        name_zh="犯人在跳舞",
        min_players=CriminalDanceGame.min_players,
        max_players=CriminalDanceGame.max_players,
        turn_mode="turn",
        action_schema=CRIMINAL_DANCE_ACTION_SCHEMA,
        config_schema=CRIMINAL_DANCE_CONFIG_SCHEMA,
        module=CriminalDanceGame,
        serialize=CriminalDanceGame.serialize,
        deserialize=CriminalDanceGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=WavelengthGame.game_id,
        name="Wavelength",
        name_zh="电波同步",
        min_players=WavelengthGame.min_players,
        max_players=WavelengthGame.max_players,
        turn_mode="simultaneous",
        action_schema=WAVELENGTH_ACTION_SCHEMA,
        config_schema=WAVELENGTH_CONFIG_SCHEMA,
        module=WavelengthGame,
        serialize=WavelengthGame.serialize,
        deserialize=WavelengthGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=AcquireGame.game_id,
        name="Acquire",
        name_zh="并购",
        min_players=AcquireGame.min_players,
        max_players=AcquireGame.max_players,
        turn_mode="turn",
        action_schema=ACQUIRE_ACTION_SCHEMA,
        config_schema=ACQUIRE_CONFIG_SCHEMA,
        module=AcquireGame,
        serialize=AcquireGame.serialize,
        deserialize=AcquireGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=DumbQuestionsGame.game_id,
        name="Dumb Questions to Ask Your Friends",
        name_zh="问非所答",
        min_players=DumbQuestionsGame.min_players,
        max_players=DumbQuestionsGame.max_players,
        turn_mode="simultaneous",
        action_schema=DUMB_QUESTIONS_ACTION_SCHEMA,
        config_schema=DUMB_QUESTIONS_CONFIG_SCHEMA,
        module=DumbQuestionsGame,
        serialize=DumbQuestionsGame.serialize,
        deserialize=DumbQuestionsGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=NineUpperGame.game_id,
        name="9UPPER",
        name_zh="瞎掰王",
        min_players=NineUpperGame.min_players,
        max_players=NineUpperGame.max_players,
        turn_mode="simultaneous",
        action_schema=NINE_UPPER_ACTION_SCHEMA,
        config_schema=NINE_UPPER_CONFIG_SCHEMA,
        module=NineUpperGame,
        serialize=NineUpperGame.serialize,
        deserialize=NineUpperGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=HighSocietyGame.game_id,
        name="High Society",
        name_zh="上流社会",
        min_players=HighSocietyGame.min_players,
        max_players=HighSocietyGame.max_players,
        turn_mode="turn",
        action_schema=HIGH_SOCIETY_ACTION_SCHEMA,
        config_schema=HIGH_SOCIETY_CONFIG_SCHEMA,
        module=HighSocietyGame,
        serialize=HighSocietyGame.serialize,
        deserialize=HighSocietyGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=FelixGame.game_id,
        name="Felix: The Cat in the Sack",
        name_zh="袋中菲力猫",
        min_players=FelixGame.min_players,
        max_players=FelixGame.max_players,
        turn_mode="turn",
        action_schema=FELIX_ACTION_SCHEMA,
        config_schema=FELIX_CONFIG_SCHEMA,
        module=FelixGame,
        serialize=FelixGame.serialize,
        deserialize=FelixGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=TactaGame.game_id,
        name="TACTA",
        name_zh="塔克塔",
        min_players=TactaGame.min_players,
        max_players=TactaGame.max_players,
        turn_mode="turn",
        action_schema=TACTA_ACTION_SCHEMA,
        config_schema=TACTA_CONFIG_SCHEMA,
        module=TactaGame,
        serialize=TactaGame.serialize,
        deserialize=TactaGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=SubtextGame.game_id,
        name="Subtext",
        name_zh="画外之意",
        min_players=SubtextGame.min_players,
        max_players=SubtextGame.max_players,
        turn_mode="simultaneous",
        action_schema=SUBTEXT_ACTION_SCHEMA,
        config_schema=SUBTEXT_CONFIG_SCHEMA,
        module=SubtextGame,
        serialize=SubtextGame.serialize,
        deserialize=SubtextGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=HotStreakGame.game_id,
        name="Hot Streak",
        name_zh="火热连胜",
        min_players=HotStreakGame.min_players,
        max_players=HotStreakGame.max_players,
        turn_mode="turn",
        action_schema=HOT_STREAK_ACTION_SCHEMA,
        config_schema=HOT_STREAK_CONFIG_SCHEMA,
        module=HotStreakGame,
        serialize=HotStreakGame.serialize,
        deserialize=HotStreakGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=PoisonGame.game_id,
        name="Poison",
        name_zh="毒药",
        min_players=PoisonGame.min_players,
        max_players=PoisonGame.max_players,
        turn_mode="turn",
        action_schema=POISON_ACTION_SCHEMA,
        config_schema=POISON_CONFIG_SCHEMA,
        module=PoisonGame,
        serialize=PoisonGame.serialize,
        deserialize=PoisonGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=BohnanzaDiceGame.game_id,
        name="Bohnanza: Das Würfelspiel",
        name_zh="种豆：骰子游戏",
        min_players=BohnanzaDiceGame.min_players,
        max_players=BohnanzaDiceGame.max_players,
        turn_mode="turn",
        action_schema=BOHNANZA_DICE_ACTION_SCHEMA,
        config_schema=BOHNANZA_DICE_CONFIG_SCHEMA,
        module=BohnanzaDiceGame,
        serialize=BohnanzaDiceGame.serialize,
        deserialize=BohnanzaDiceGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=EmeraldSkullsGame.game_id,
        name="Emerald Skulls",
        name_zh="翡翠骰骨",
        min_players=EmeraldSkullsGame.min_players,
        max_players=EmeraldSkullsGame.max_players,
        turn_mode="turn",
        action_schema=EMERALD_SKULLS_ACTION_SCHEMA,
        config_schema=EMERALD_SKULLS_CONFIG_SCHEMA,
        module=EmeraldSkullsGame,
        serialize=EmeraldSkullsGame.serialize,
        deserialize=EmeraldSkullsGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=WriggleRouletteGame.game_id,
        name="Wriggle Roulette",
        name_zh="鳗载而归",
        min_players=WriggleRouletteGame.min_players,
        max_players=WriggleRouletteGame.max_players,
        turn_mode="turn",
        action_schema=WRIGGLE_ROULETTE_ACTION_SCHEMA,
        config_schema=WRIGGLE_ROULETTE_CONFIG_SCHEMA,
        module=WriggleRouletteGame,
        serialize=WriggleRouletteGame.serialize,
        deserialize=WriggleRouletteGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=CatanStarfarersGame.game_id,
        name="CATAN: Starfarers",
        name_zh="星际卡坦",
        min_players=CatanStarfarersGame.min_players,
        max_players=CatanStarfarersGame.max_players,
        turn_mode="turn",
        action_schema=CATAN_STARFARERS_ACTION_SCHEMA,
        config_schema=CATAN_STARFARERS_CONFIG_SCHEMA,
        module=CatanStarfarersGame,
        serialize=CatanStarfarersGame.serialize,
        deserialize=CatanStarfarersGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=BombBustersGame.game_id,
        name="Bomb Busters",
        name_zh="炸弹克星",
        min_players=BombBustersGame.min_players,
        max_players=BombBustersGame.max_players,
        turn_mode="turn",
        action_schema=BOMB_BUSTERS_ACTION_SCHEMA,
        config_schema=BOMB_BUSTERS_CONFIG_SCHEMA,
        module=BombBustersGame,
        serialize=BombBustersGame.serialize,
        deserialize=BombBustersGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=KronologicGame.game_id,
        name="Kronologic: Paris 1920",
        name_zh="时空神探：巴黎 1920",
        min_players=KronologicGame.min_players,
        max_players=KronologicGame.max_players,
        turn_mode="turn",
        action_schema=KRONOLOGIC_ACTION_SCHEMA,
        config_schema=KRONOLOGIC_CONFIG_SCHEMA,
        module=KronologicGame,
        serialize=KronologicGame.serialize,
        deserialize=KronologicGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=DeceptionGame.game_id, name="Deception: Murder in Hong Kong", name_zh="犯罪现场",
        min_players=4, max_players=12, turn_mode="simultaneous",
        action_schema=DECEPTION_ACTION_SCHEMA, config_schema=DECEPTION_CONFIG_SCHEMA,
        module=DeceptionGame, serialize=DeceptionGame.serialize, deserialize=DeceptionGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=DndStarterSetGame.game_id,
        name="D&D Starter Set: Heroes of the Borderlands",
        name_zh="龙与地下城：边陲英雄",
        min_players=DndStarterSetGame.min_players,
        max_players=DndStarterSetGame.max_players,
        turn_mode="turn",
        action_schema=DND_STARTER_ACTION_SCHEMA,
        config_schema=DND_STARTER_CONFIG_SCHEMA,
        module=DndStarterSetGame,
        serialize=DndStarterSetGame.serialize,
        deserialize=DndStarterSetGame.deserialize,
    )
)


register_game(
    GameDefinition(
        game_id=ColtExpressGame.game_id,
        name="Colt Express",
        name_zh="柯尔特快车",
        min_players=ColtExpressGame.min_players,
        max_players=ColtExpressGame.max_players,
        turn_mode="turn_based",
        action_schema=COLT_EXPRESS_ACTION_SCHEMA,
        config_schema=COLT_EXPRESS_CONFIG_SCHEMA,
        module=ColtExpressGame,
        serialize=ColtExpressGame.serialize,
        deserialize=ColtExpressGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=SemanticGuessGame.game_id,
        name="Semantic Guess",
        name_zh="词语雷达",
        min_players=SemanticGuessGame.min_players,
        max_players=SemanticGuessGame.max_players,
        turn_mode="turn",
        action_schema=SEMANTIC_GUESS_ACTION_SCHEMA,
        config_schema=SEMANTIC_GUESS_CONFIG_SCHEMA,
        module=SemanticGuessGame,
        serialize=SemanticGuessGame.serialize,
        deserialize=SemanticGuessGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=WordSyncGame.game_id,
        name="Word Sync",
        name_zh="同频共词",
        min_players=WordSyncGame.min_players,
        max_players=WordSyncGame.max_players,
        turn_mode="simultaneous",
        action_schema=WORD_SYNC_ACTION_SCHEMA,
        config_schema=WORD_SYNC_CONFIG_SCHEMA,
        module=WordSyncGame,
        serialize=WordSyncGame.serialize,
        deserialize=WordSyncGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=WitchCauldronGame.game_id,
        name="Witch's Cauldron",
        name_zh="女巫坩埚",
        min_players=WitchCauldronGame.min_players,
        max_players=WitchCauldronGame.max_players,
        turn_mode="turn",
        action_schema=WITCH_CAULDRON_ACTION_SCHEMA,
        config_schema=WITCH_CAULDRON_CONFIG_SCHEMA,
        module=WitchCauldronGame,
        serialize=WitchCauldronGame.serialize,
        deserialize=WitchCauldronGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=DareWordsGame.game_id,
        name="Dare to Make Words",
        name_zh="胆敢造词",
        min_players=DareWordsGame.min_players,
        max_players=DareWordsGame.max_players,
        turn_mode="turn",
        action_schema=DARE_WORDS_ACTION_SCHEMA,
        config_schema=DARE_WORDS_CONFIG_SCHEMA,
        module=DareWordsGame,
        serialize=DareWordsGame.serialize,
        deserialize=DareWordsGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=TrioGame.game_id,
        name="Trio",
        name_zh="回忆三重奏",
        min_players=TrioGame.min_players,
        max_players=TrioGame.max_players,
        turn_mode="turn",
        action_schema=TRIO_ACTION_SCHEMA,
        config_schema=TRIO_CONFIG_SCHEMA,
        module=TrioGame,
        serialize=TrioGame.serialize,
        deserialize=TrioGame.deserialize,
    )
)

register_game(GameDefinition(
        game_id=EntropyCatsGame.game_id,
        name="Entropy Cats",
        name_zh="熵增猫",
        min_players=EntropyCatsGame.min_players,
        max_players=EntropyCatsGame.max_players,
        turn_mode="turn",
        action_schema=ENTROPY_CATS_ACTION_SCHEMA,
        config_schema=ENTROPY_CATS_CONFIG_SCHEMA,
        module=EntropyCatsGame,
        serialize=EntropyCatsGame.serialize,
        deserialize=EntropyCatsGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=BubbleShooterGame.game_id,
        name="Bubble Shooter",
        name_zh="泡泡龙",
        min_players=BubbleShooterGame.min_players,
        max_players=BubbleShooterGame.max_players,
        turn_mode="simultaneous",
        action_schema=BUBBLE_SHOOTER_ACTION_SCHEMA,
        config_schema=BUBBLE_SHOOTER_CONFIG_SCHEMA,
        module=BubbleShooterGame,
        serialize=BubbleShooterGame.serialize,
        deserialize=BubbleShooterGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=MushroomPickingGame.game_id,
        name="Mushroom Picking",
        name_zh="上山捡菌",
        min_players=MushroomPickingGame.min_players,
        max_players=MushroomPickingGame.max_players,
        turn_mode="turn",
        action_schema=MUSHROOM_PICKING_ACTION_SCHEMA,
        config_schema=MUSHROOM_PICKING_CONFIG_SCHEMA,
        module=MushroomPickingGame,
        serialize=MushroomPickingGame.serialize,
        deserialize=MushroomPickingGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=MushroomFightGame.game_id,
        name="Mushroom Fight",
        name_zh="菇菌奋战",
        min_players=MushroomFightGame.min_players,
        max_players=MushroomFightGame.max_players,
        turn_mode="turn",
        action_schema=MUSHROOM_FIGHT_ACTION_SCHEMA,
        config_schema=MUSHROOM_FIGHT_CONFIG_SCHEMA,
        module=MushroomFightGame,
        serialize=MushroomFightGame.serialize,
        deserialize=MushroomFightGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=FindDiffGame.game_id,
        name="Spot the Difference",
        name_zh="大家来找茬",
        min_players=FindDiffGame.min_players,
        max_players=FindDiffGame.max_players,
        turn_mode="simultaneous",
        action_schema=FIND_DIFF_ACTION_SCHEMA,
        config_schema=FIND_DIFF_CONFIG_SCHEMA,
        module=FindDiffGame,
        serialize=FindDiffGame.serialize,
        deserialize=FindDiffGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=FactoryFunnerGame.game_id,
        name="Factory Funner",
        name_zh="工厂乐翻天",
        min_players=FactoryFunnerGame.min_players,
        max_players=FactoryFunnerGame.max_players,
        turn_mode="simultaneous",
        action_schema=FACTORY_FUNNER_ACTION_SCHEMA,
        config_schema=FACTORY_FUNNER_CONFIG_SCHEMA,
        module=FactoryFunnerGame,
        serialize=FactoryFunnerGame.serialize,
        deserialize=FactoryFunnerGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=ForNorthwoodGame.game_id,
        name="For Northwood!",
        name_zh="为了北境森林",
        min_players=ForNorthwoodGame.min_players,
        max_players=ForNorthwoodGame.max_players,
        turn_mode="turn",
        action_schema=FOR_NORTHWOOD_ACTION_SCHEMA,
        config_schema=FOR_NORTHWOOD_CONFIG_SCHEMA,
        module=ForNorthwoodGame,
        serialize=ForNorthwoodGame.serialize,
        deserialize=ForNorthwoodGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=AceOfSpadesGame.game_id,
        name="Ace of Spades",
        name_zh="黑桃大牌客",
        min_players=AceOfSpadesGame.min_players,
        max_players=AceOfSpadesGame.max_players,
        turn_mode="turn",
        action_schema=ACE_OF_SPADES_ACTION_SCHEMA,
        config_schema=ACE_OF_SPADES_CONFIG_SCHEMA,
        module=AceOfSpadesGame,
        serialize=AceOfSpadesGame.serialize,
        deserialize=AceOfSpadesGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=KumataGame.game_id,
        name="Kumata",
        name_zh="库玛搭搭",
        min_players=KumataGame.min_players,
        max_players=KumataGame.max_players,
        turn_mode="turn",
        action_schema=KUMATA_ACTION_SCHEMA,
        config_schema=KUMATA_CONFIG_SCHEMA,
        module=KumataGame,
        serialize=KumataGame.serialize,
        deserialize=KumataGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=HeatGame.game_id,
        name="HEAT: Pedal to the Metal",
        name_zh="热力狂飙",
        min_players=HeatGame.min_players,
        max_players=HeatGame.max_players,
        turn_mode="simultaneous",
        action_schema=HEAT_ACTION_SCHEMA,
        config_schema=HEAT_CONFIG_SCHEMA,
        module=HeatGame,
        serialize=HeatGame.serialize,
        deserialize=HeatGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=CastleComboGame.game_id,
        name="Castle Combo",
        name_zh="城堡嘉年华",
        min_players=CastleComboGame.min_players,
        max_players=CastleComboGame.max_players,
        turn_mode="turn",
        action_schema=CASTLE_COMBO_ACTION_SCHEMA,
        config_schema=CASTLE_COMBO_CONFIG_SCHEMA,
        module=CastleComboGame,
        serialize=CastleComboGame.serialize,
        deserialize=CastleComboGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=CvLifeGame.game_id,
        name="CV: The Game of Life",
        name_zh="人生履历",
        min_players=CvLifeGame.min_players,
        max_players=CvLifeGame.max_players,
        turn_mode="turn",
        action_schema=CV_LIFE_ACTION_SCHEMA,
        config_schema=CV_LIFE_CONFIG_SCHEMA,
        module=CvLifeGame,
        serialize=CvLifeGame.serialize,
        deserialize=CvLifeGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=PandemicGame.game_id,
        name="Pandemic",
        name_zh="瘟疫危机",
        min_players=PandemicGame.min_players,
        max_players=PandemicGame.max_players,
        turn_mode="turn",
        action_schema=PANDEMIC_ACTION_SCHEMA,
        config_schema=PANDEMIC_CONFIG_SCHEMA,
        module=PandemicGame,
        serialize=PandemicGame.serialize,
        deserialize=PandemicGame.deserialize,
    )
)

from game.turn_the_tide import TurnTheTideGame, ACTION_SCHEMA as TURN_THE_TIDE_ACTION_SCHEMA, CONFIG_SCHEMA as TURN_THE_TIDE_CONFIG_SCHEMA
from game.dnup import DnupGame, ACTION_SCHEMA as DNUP_ACTION_SCHEMA, CONFIG_SCHEMA as DNUP_CONFIG_SCHEMA
from game.isle_of_cats import IsleOfCatsGame, ACTION_SCHEMA as ISLE_OF_CATS_ACTION_SCHEMA, CONFIG_SCHEMA as ISLE_OF_CATS_CONFIG_SCHEMA

register_game(
    GameDefinition(
        game_id=DnupGame.game_id,
        name="dnup",
        name_zh="翻转牌组",
        min_players=DnupGame.min_players,
        max_players=DnupGame.max_players,
        turn_mode="turn",
        action_schema=DNUP_ACTION_SCHEMA,
        config_schema=DNUP_CONFIG_SCHEMA,
        module=DnupGame,
        serialize=DnupGame.serialize,
        deserialize=DnupGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=TurnTheTideGame.game_id,
        name="Turn the Tide",
        name_zh="洪水警报",
        min_players=TurnTheTideGame.min_players,
        max_players=TurnTheTideGame.max_players,
        turn_mode="simultaneous",
        action_schema=TURN_THE_TIDE_ACTION_SCHEMA,
        config_schema=TURN_THE_TIDE_CONFIG_SCHEMA,
        module=TurnTheTideGame,
        serialize=TurnTheTideGame.serialize,
        deserialize=TurnTheTideGame.deserialize,
    )
)

register_game(
    GameDefinition(
        game_id=IsleOfCatsGame.game_id,
        name="The Isle of Cats",
        name_zh="猫岛奇缘",
        min_players=IsleOfCatsGame.min_players,
        max_players=IsleOfCatsGame.max_players,
        turn_mode="turn",
        action_schema=ISLE_OF_CATS_ACTION_SCHEMA,
        config_schema=ISLE_OF_CATS_CONFIG_SCHEMA,
        module=IsleOfCatsGame,
        serialize=IsleOfCatsGame.serialize,
        deserialize=IsleOfCatsGame.deserialize,
    )
)

register_game(GameDefinition(
    game_id=SkyTeamGame.game_id, name="Sky Team", name_zh="天合小队",
    min_players=SkyTeamGame.min_players, max_players=SkyTeamGame.max_players, turn_mode="turn",
    action_schema=SKY_TEAM_ACTION_SCHEMA, config_schema=SKY_TEAM_CONFIG_SCHEMA,
    module=SkyTeamGame, serialize=SkyTeamGame.serialize, deserialize=SkyTeamGame.deserialize,
))

from game.ctrl import CtrlGame, ACTION_SCHEMA as CTRL_ACTION_SCHEMA, CONFIG_SCHEMA as CTRL_CONFIG_SCHEMA

register_game(GameDefinition(
    game_id=CtrlGame.game_id, name="Ctrl", name_zh="卡卡立方",
    min_players=CtrlGame.min_players, max_players=CtrlGame.max_players, turn_mode="turn",
    action_schema=CTRL_ACTION_SCHEMA, config_schema=CTRL_CONFIG_SCHEMA,
    module=CtrlGame, serialize=CtrlGame.serialize, deserialize=CtrlGame.deserialize,
))

from game.gamblers_game import GamblersGame, ACTION_SCHEMA as GAMBLERS_GAME_ACTION_SCHEMA, CONFIG_SCHEMA as GAMBLERS_GAME_CONFIG_SCHEMA

register_game(GameDefinition(
    game_id=GamblersGame.game_id, name="A Gambler's Game", name_zh="赌狗的游戏",
    min_players=GamblersGame.min_players, max_players=GamblersGame.max_players, turn_mode="turn",
    action_schema=GAMBLERS_GAME_ACTION_SCHEMA, config_schema=GAMBLERS_GAME_CONFIG_SCHEMA,
    module=GamblersGame, serialize=GamblersGame.serialize, deserialize=GamblersGame.deserialize,
))

from game.gambler_gamble import GamblerGambleGame, ACTION_SCHEMA as GAMBLER_GAMBLE_ACTION_SCHEMA, CONFIG_SCHEMA as GAMBLER_GAMBLE_CONFIG_SCHEMA
from game.hanamikoji import HanamikojiGame, ACTION_SCHEMA as HANAMIKOJI_ACTION_SCHEMA, CONFIG_SCHEMA as HANAMIKOJI_CONFIG_SCHEMA

register_game(GameDefinition(
    game_id=GamblerGambleGame.game_id, name="Gambler × Gamble!!", name_zh="豪赌之夜",
    min_players=GamblerGambleGame.min_players, max_players=GamblerGambleGame.max_players, turn_mode="turn",
    action_schema=GAMBLER_GAMBLE_ACTION_SCHEMA, config_schema=GAMBLER_GAMBLE_CONFIG_SCHEMA,
    module=GamblerGambleGame, serialize=GamblerGambleGame.serialize, deserialize=GamblerGambleGame.deserialize,
))

register_game(GameDefinition(
    game_id=HanamikojiGame.game_id, name="Hanamikoji", name_zh="花见小路",
    min_players=HanamikojiGame.min_players, max_players=HanamikojiGame.max_players, turn_mode="turn",
    action_schema=HANAMIKOJI_ACTION_SCHEMA, config_schema=HANAMIKOJI_CONFIG_SCHEMA,
    module=HanamikojiGame, serialize=HanamikojiGame.serialize, deserialize=HanamikojiGame.deserialize,
))

from game.catan import CatanGame, ACTION_SCHEMA as CATAN_ACTION_SCHEMA, CONFIG_SCHEMA as CATAN_CONFIG_SCHEMA

register_game(GameDefinition(
    game_id=CatanGame.game_id, name="Catan", name_zh="卡坦岛",
    min_players=CatanGame.min_players, max_players=CatanGame.max_players, turn_mode="turn",
    action_schema=CATAN_ACTION_SCHEMA, config_schema=CATAN_CONFIG_SCHEMA,
    module=CatanGame, serialize=CatanGame.serialize, deserialize=CatanGame.deserialize,
))

from game.top_ten import TopTenGame, ACTION_SCHEMA as TOP_TEN_ACTION_SCHEMA, CONFIG_SCHEMA as TOP_TEN_CONFIG_SCHEMA

register_game(GameDefinition(
    game_id=TopTenGame.game_id, name="Top Ten", name_zh="脑洞量表",
    min_players=TopTenGame.min_players, max_players=TopTenGame.max_players, turn_mode="simultaneous",
    action_schema=TOP_TEN_ACTION_SCHEMA, config_schema=TOP_TEN_CONFIG_SCHEMA,
    module=TopTenGame, serialize=TopTenGame.serialize, deserialize=TopTenGame.deserialize,
))

register_game(GameDefinition(
    game_id=CatPaletteGame.game_id, name="Cat Palette", name_zh="猫咪调色盘",
    min_players=CatPaletteGame.min_players, max_players=CatPaletteGame.max_players, turn_mode="turn",
    action_schema=CAT_PALETTE_ACTION_SCHEMA, config_schema=CAT_PALETTE_CONFIG_SCHEMA,
    module=CatPaletteGame, serialize=CatPaletteGame.serialize, deserialize=CatPaletteGame.deserialize,
))

register_game(GameDefinition(
    game_id=CamelUpGame.game_id, name="Camel Up", name_zh="骆驼大赛",
    min_players=CamelUpGame.min_players, max_players=CamelUpGame.max_players, turn_mode="turn",
    action_schema=CAMEL_UP_ACTION_SCHEMA, config_schema=CAMEL_UP_CONFIG_SCHEMA,
    module=CamelUpGame, serialize=CamelUpGame.serialize, deserialize=CamelUpGame.deserialize,
))

register_game(GameDefinition(
    game_id=CascadiaGame.game_id, name="Cascadia", name_zh="卡斯卡迪亚",
    min_players=CascadiaGame.min_players, max_players=CascadiaGame.max_players, turn_mode="turn",
    action_schema=CASCADIA_ACTION_SCHEMA, config_schema=CASCADIA_CONFIG_SCHEMA,
    module=CascadiaGame, serialize=CascadiaGame.serialize, deserialize=CascadiaGame.deserialize,
))

from game.evergreen import EvergreenGame, ACTION_SCHEMA as EVERGREEN_ACTION_SCHEMA, CONFIG_SCHEMA as EVERGREEN_CONFIG_SCHEMA

register_game(GameDefinition(
    game_id=EvergreenGame.game_id, name="Evergreen", name_zh="苍翠之星",
    min_players=EvergreenGame.min_players, max_players=EvergreenGame.max_players, turn_mode="simultaneous",
    action_schema=EVERGREEN_ACTION_SCHEMA, config_schema=EVERGREEN_CONFIG_SCHEMA,
    module=EvergreenGame, serialize=EvergreenGame.serialize, deserialize=EvergreenGame.deserialize,
))

from game.war_chest import WarChestGame, ACTION_SCHEMA as WAR_CHEST_ACTION_SCHEMA, CONFIG_SCHEMA as WAR_CHEST_CONFIG_SCHEMA

register_game(GameDefinition(
    game_id=WarChestGame.game_id, name="War Chest", name_zh="战争之匣",
    min_players=WarChestGame.min_players, max_players=WarChestGame.max_players, turn_mode="turn",
    action_schema=WAR_CHEST_ACTION_SCHEMA, config_schema=WAR_CHEST_CONFIG_SCHEMA,
    module=WarChestGame, serialize=WarChestGame.serialize, deserialize=WarChestGame.deserialize,
))

from game.bluff_in_zoo import BluffInZooGame, ACTION_SCHEMA as BLUFF_IN_ZOO_ACTION_SCHEMA, CONFIG_SCHEMA as BLUFF_IN_ZOO_CONFIG_SCHEMA

register_game(GameDefinition(
    game_id=BluffInZooGame.game_id, name="Bluff in Zoo", name_zh="动物园吹牛",
    min_players=BluffInZooGame.min_players, max_players=BluffInZooGame.max_players, turn_mode="turn",
    action_schema=BLUFF_IN_ZOO_ACTION_SCHEMA, config_schema=BLUFF_IN_ZOO_CONFIG_SCHEMA,
    module=BluffInZooGame, serialize=BluffInZooGame.serialize, deserialize=BluffInZooGame.deserialize,
))

from game.new_york_zoo import NewYorkZooGame, ACTION_SCHEMA as NEW_YORK_ZOO_ACTION_SCHEMA, CONFIG_SCHEMA as NEW_YORK_ZOO_CONFIG_SCHEMA

register_game(GameDefinition(
    game_id=NewYorkZooGame.game_id, name="New York Zoo", name_zh="纽约动物园",
    min_players=NewYorkZooGame.min_players, max_players=NewYorkZooGame.max_players, turn_mode="turn",
    action_schema=NEW_YORK_ZOO_ACTION_SCHEMA, config_schema=NEW_YORK_ZOO_CONFIG_SCHEMA,
    module=NewYorkZooGame, serialize=NewYorkZooGame.serialize, deserialize=NewYorkZooGame.deserialize,
))

from game.seti import SetiGame, ACTION_SCHEMA as SETI_ACTION_SCHEMA, CONFIG_SCHEMA as SETI_CONFIG_SCHEMA

register_game(GameDefinition(
    game_id=SetiGame.game_id, name="SETI", name_zh="搜寻地外文明",
    min_players=SetiGame.min_players, max_players=SetiGame.max_players, turn_mode="turn",
    action_schema=SETI_ACTION_SCHEMA, config_schema=SETI_CONFIG_SCHEMA,
    module=SetiGame, serialize=SetiGame.serialize, deserialize=SetiGame.deserialize,
))

from game.onitama import OnitamaGame, ACTION_SCHEMA as ONITAMA_ACTION_SCHEMA, CONFIG_SCHEMA as ONITAMA_CONFIG_SCHEMA
from game.pack_stack import PackStackGame, ACTION_SCHEMA as PACK_STACK_ACTION_SCHEMA, CONFIG_SCHEMA as PACK_STACK_CONFIG_SCHEMA

register_game(GameDefinition(
    game_id=OnitamaGame.game_id, name="Onitama", name_zh="形意棋",
    min_players=OnitamaGame.min_players, max_players=OnitamaGame.max_players, turn_mode="turn",
    action_schema=ONITAMA_ACTION_SCHEMA, config_schema=ONITAMA_CONFIG_SCHEMA,
    module=OnitamaGame, serialize=OnitamaGame.serialize, deserialize=OnitamaGame.deserialize,
))

register_game(GameDefinition(
    game_id=PackStackGame.game_id, name="Pack & Stack", name_zh="搬家达人",
    min_players=PackStackGame.min_players, max_players=PackStackGame.max_players, turn_mode="turn",
    action_schema=PACK_STACK_ACTION_SCHEMA, config_schema=PACK_STACK_CONFIG_SCHEMA,
    module=PackStackGame, serialize=PackStackGame.serialize, deserialize=PackStackGame.deserialize,
))

from game.r_eco import REcoGame, ACTION_SCHEMA as R_ECO_ACTION_SCHEMA, CONFIG_SCHEMA as R_ECO_CONFIG_SCHEMA

register_game(GameDefinition(
    game_id=REcoGame.game_id, name="R-Eco", name_zh="废物利用",
    min_players=REcoGame.min_players, max_players=REcoGame.max_players, turn_mode="turn",
    action_schema=R_ECO_ACTION_SCHEMA, config_schema=R_ECO_CONFIG_SCHEMA,
    module=REcoGame, serialize=REcoGame.serialize, deserialize=REcoGame.deserialize,
))

from game.duanzhang_quyi import (
    DuanzhangQuyiGame,
    ACTION_SCHEMA as DUANZHANG_QUYI_ACTION_SCHEMA,
    CONFIG_SCHEMA as DUANZHANG_QUYI_CONFIG_SCHEMA,
)

register_game(GameDefinition(
    game_id=DuanzhangQuyiGame.game_id, name="Duanzhang Quyi", name_zh="断章取义",
    min_players=DuanzhangQuyiGame.min_players, max_players=DuanzhangQuyiGame.max_players, turn_mode="simultaneous",
    action_schema=DUANZHANG_QUYI_ACTION_SCHEMA, config_schema=DUANZHANG_QUYI_CONFIG_SCHEMA,
    module=DuanzhangQuyiGame, serialize=DuanzhangQuyiGame.serialize, deserialize=DuanzhangQuyiGame.deserialize,
))

from game.cat_sunday import CatSundayGame, ACTION_SCHEMA as CAT_SUNDAY_ACTION_SCHEMA, CONFIG_SCHEMA as CAT_SUNDAY_CONFIG_SCHEMA

register_game(GameDefinition(
    game_id=CatSundayGame.game_id, name="Cat's Sunday", name_zh="喵星人的星期天",
    min_players=CatSundayGame.min_players, max_players=CatSundayGame.max_players, turn_mode="simultaneous",
    action_schema=CAT_SUNDAY_ACTION_SCHEMA, config_schema=CAT_SUNDAY_CONFIG_SCHEMA,
    module=CatSundayGame, serialize=CatSundayGame.serialize, deserialize=CatSundayGame.deserialize,
))

from game.muffin_time import (
    MuffinTimeGame,
    ACTION_SCHEMA as MUFFIN_TIME_ACTION_SCHEMA,
    CONFIG_SCHEMA as MUFFIN_TIME_CONFIG_SCHEMA,
)

register_game(GameDefinition(
    game_id=MuffinTimeGame.game_id, name="Muffin Time", name_zh="吸爆松饼",
    min_players=MuffinTimeGame.min_players, max_players=MuffinTimeGame.max_players, turn_mode="turn",
    action_schema=MUFFIN_TIME_ACTION_SCHEMA, config_schema=MUFFIN_TIME_CONFIG_SCHEMA,
    module=MuffinTimeGame, serialize=MuffinTimeGame.serialize, deserialize=MuffinTimeGame.deserialize,
))

from game.avalon import AvalonGame, ACTION_SCHEMA as AVALON_ACTION_SCHEMA, CONFIG_SCHEMA as AVALON_CONFIG_SCHEMA

register_game(GameDefinition(
    game_id=AvalonGame.game_id, name="The Resistance: Avalon", name_zh="阿瓦隆",
    min_players=AvalonGame.min_players, max_players=AvalonGame.max_players, turn_mode="simultaneous",
    action_schema=AVALON_ACTION_SCHEMA, config_schema=AVALON_CONFIG_SCHEMA,
    module=AvalonGame, serialize=AvalonGame.serialize, deserialize=AvalonGame.deserialize,
))

from game.skyscraper import (
    SkyscraperGame,
    ACTION_SCHEMA as SKYSCRAPER_ACTION_SCHEMA,
    CONFIG_SCHEMA as SKYSCRAPER_CONFIG_SCHEMA,
)

register_game(GameDefinition(
    game_id=SkyscraperGame.game_id, name="GoTown", name_zh="摩天大楼",
    min_players=SkyscraperGame.min_players, max_players=SkyscraperGame.max_players, turn_mode="turn",
    action_schema=SKYSCRAPER_ACTION_SCHEMA, config_schema=SKYSCRAPER_CONFIG_SCHEMA,
    module=SkyscraperGame, serialize=SkyscraperGame.serialize, deserialize=SkyscraperGame.deserialize,
))

from game.just_one import JustOneGame, ACTION_SCHEMA as JUST_ONE_ACTION_SCHEMA, CONFIG_SCHEMA as JUST_ONE_CONFIG_SCHEMA

register_game(GameDefinition(
    game_id=JustOneGame.game_id, name="Just One", name_zh="独家暗语",
    min_players=JustOneGame.min_players, max_players=JustOneGame.max_players, turn_mode="simultaneous",
    action_schema=JUST_ONE_ACTION_SCHEMA, config_schema=JUST_ONE_CONFIG_SCHEMA,
    module=JustOneGame, serialize=JustOneGame.serialize, deserialize=JustOneGame.deserialize,
))

from game.embalming_girl import (
    EmbalmingGirlGame,
    ACTION_SCHEMA as EMBALMING_GIRL_ACTION_SCHEMA,
    CONFIG_SCHEMA as EMBALMING_GIRL_CONFIG_SCHEMA,
)

register_game(GameDefinition(
    game_id=EmbalmingGirlGame.game_id, name="Embalming Girl", name_zh="冰冷的她醒来之前",
    min_players=EmbalmingGirlGame.min_players, max_players=EmbalmingGirlGame.max_players, turn_mode="turn",
    action_schema=EMBALMING_GIRL_ACTION_SCHEMA, config_schema=EMBALMING_GIRL_CONFIG_SCHEMA,
    module=EmbalmingGirlGame, serialize=EmbalmingGirlGame.serialize, deserialize=EmbalmingGirlGame.deserialize,
))

from game.everdell import EverdellGame, ACTION_SCHEMA as EVERDELL_ACTION_SCHEMA, CONFIG_SCHEMA as EVERDELL_CONFIG_SCHEMA

register_game(GameDefinition(
    game_id=EverdellGame.game_id, name="Everdell", name_zh="仙境幽谷",
    min_players=EverdellGame.min_players, max_players=EverdellGame.max_players, turn_mode="turn",
    action_schema=EVERDELL_ACTION_SCHEMA, config_schema=EVERDELL_CONFIG_SCHEMA,
    module=EverdellGame, serialize=EverdellGame.serialize, deserialize=EverdellGame.deserialize,
))

from game.spire import SpireGame, ACTION_SCHEMA as SPIRE_ACTION_SCHEMA, CONFIG_SCHEMA as SPIRE_CONFIG_SCHEMA

register_game(GameDefinition(
    game_id=SpireGame.game_id, name="Slay the Spire: The Board Game", name_zh="尖塔奇兵",
    min_players=SpireGame.min_players, max_players=SpireGame.max_players, turn_mode="simultaneous",
    action_schema=SPIRE_ACTION_SCHEMA, config_schema=SPIRE_CONFIG_SCHEMA,
    module=SpireGame, serialize=SpireGame.serialize, deserialize=SpireGame.deserialize,
))

from game.kariba import (
    KaribaGame,
    ACTION_SCHEMA as KARIBA_ACTION_SCHEMA,
    CONFIG_SCHEMA as KARIBA_CONFIG_SCHEMA,
)

register_game(GameDefinition(
    game_id=KaribaGame.game_id, name="Kariba", name_zh="卡里巴湖",
    min_players=KaribaGame.min_players, max_players=KaribaGame.max_players, turn_mode="turn",
    action_schema=KARIBA_ACTION_SCHEMA, config_schema=KARIBA_CONFIG_SCHEMA,
    module=KaribaGame, serialize=KaribaGame.serialize, deserialize=KaribaGame.deserialize,
))

from game.stardew_valley import (
    StardewValleyGame,
    ACTION_SCHEMA as STARDEW_VALLEY_ACTION_SCHEMA,
    CONFIG_SCHEMA as STARDEW_VALLEY_CONFIG_SCHEMA,
)

register_game(GameDefinition(
    game_id=StardewValleyGame.game_id, name="Stardew Valley: The Board Game", name_zh="星露谷物语",
    min_players=StardewValleyGame.min_players, max_players=StardewValleyGame.max_players, turn_mode="turn",
    action_schema=STARDEW_VALLEY_ACTION_SCHEMA, config_schema=STARDEW_VALLEY_CONFIG_SCHEMA,
    module=StardewValleyGame, serialize=StardewValleyGame.serialize, deserialize=StardewValleyGame.deserialize,
))

from game.survive import (
    SurviveGame,
    ACTION_SCHEMA as SURVIVE_ACTION_SCHEMA,
    CONFIG_SCHEMA as SURVIVE_CONFIG_SCHEMA,
)

register_game(GameDefinition(
    game_id=SurviveGame.game_id, name="Survive: Escape from Atlantis!", name_zh="逃离亚特兰蒂斯",
    min_players=SurviveGame.min_players, max_players=SurviveGame.max_players, turn_mode="turn",
    action_schema=SURVIVE_ACTION_SCHEMA, config_schema=SURVIVE_CONFIG_SCHEMA,
    module=SurviveGame, serialize=SurviveGame.serialize, deserialize=SurviveGame.deserialize,
))

from game.mythical_dice import (
    MythicalDiceGame,
    ACTION_SCHEMA as MYTHICAL_DICE_ACTION_SCHEMA,
    CONFIG_SCHEMA as MYTHICAL_DICE_CONFIG_SCHEMA,
)

register_game(GameDefinition(
    game_id=MythicalDiceGame.game_id, name="Mythical Dice", name_zh="神骰鬼脸",
    min_players=MythicalDiceGame.min_players, max_players=MythicalDiceGame.max_players, turn_mode="turn",
    action_schema=MYTHICAL_DICE_ACTION_SCHEMA, config_schema=MYTHICAL_DICE_CONFIG_SCHEMA,
    module=MythicalDiceGame, serialize=MythicalDiceGame.serialize, deserialize=MythicalDiceGame.deserialize,
))

from game.haitang_poetry_society import (
    HaitangPoetrySocietyGame,
    ACTION_SCHEMA as HAITANG_POETRY_SOCIETY_ACTION_SCHEMA,
    CONFIG_SCHEMA as HAITANG_POETRY_SOCIETY_CONFIG_SCHEMA,
)

register_game(GameDefinition(
    game_id=HaitangPoetrySocietyGame.game_id,
    name="Dream of the Red Chamber: Haitang Poetry Society",
    name_zh="红楼梦：海棠诗社",
    min_players=HaitangPoetrySocietyGame.min_players,
    max_players=HaitangPoetrySocietyGame.max_players,
    turn_mode="turn",
    action_schema=HAITANG_POETRY_SOCIETY_ACTION_SCHEMA,
    config_schema=HAITANG_POETRY_SOCIETY_CONFIG_SCHEMA,
    module=HaitangPoetrySocietyGame,
    serialize=HaitangPoetrySocietyGame.serialize,
    deserialize=HaitangPoetrySocietyGame.deserialize,
))

from game.double_seven import (
    DoubleSevenGame,
    ACTION_SCHEMA as DOUBLE_SEVEN_ACTION_SCHEMA,
    CONFIG_SCHEMA as DOUBLE_SEVEN_CONFIG_SCHEMA,
)

register_game(GameDefinition(
    game_id=DoubleSevenGame.game_id, name="Double Seven", name_zh="七开得胜",
    min_players=DoubleSevenGame.min_players, max_players=DoubleSevenGame.max_players, turn_mode="turn",
    action_schema=DOUBLE_SEVEN_ACTION_SCHEMA, config_schema=DOUBLE_SEVEN_CONFIG_SCHEMA,
    module=DoubleSevenGame, serialize=DoubleSevenGame.serialize, deserialize=DoubleSevenGame.deserialize,
))

from game.blood_clocktower import (
    BloodClocktowerGame,
    ACTION_SCHEMA as BLOOD_CLOCKTOWER_ACTION_SCHEMA,
    CONFIG_SCHEMA as BLOOD_CLOCKTOWER_CONFIG_SCHEMA,
)

register_game(GameDefinition(
    game_id=BloodClocktowerGame.game_id, name="Blood on the Clocktower", name_zh="血染钟楼",
    min_players=BloodClocktowerGame.min_players, max_players=BloodClocktowerGame.max_players,
    turn_mode="simultaneous",
    action_schema=BLOOD_CLOCKTOWER_ACTION_SCHEMA, config_schema=BLOOD_CLOCKTOWER_CONFIG_SCHEMA,
    module=BloodClocktowerGame, serialize=BloodClocktowerGame.serialize,
    deserialize=BloodClocktowerGame.deserialize,
))

from game.mysterium import (
    MysteriumGame,
    ACTION_SCHEMA as MYSTERIUM_ACTION_SCHEMA,
    CONFIG_SCHEMA as MYSTERIUM_CONFIG_SCHEMA,
)

register_game(GameDefinition(
    game_id=MysteriumGame.game_id, name="Mysterium", name_zh="诡秘豪宅",
    min_players=MysteriumGame.min_players, max_players=MysteriumGame.max_players,
    turn_mode="simultaneous",
    action_schema=MYSTERIUM_ACTION_SCHEMA, config_schema=MYSTERIUM_CONFIG_SCHEMA,
    module=MysteriumGame, serialize=MysteriumGame.serialize,
    deserialize=MysteriumGame.deserialize,
))

from game.battleship import (
    BattleshipGame,
    ACTION_SCHEMA as BATTLESHIP_ACTION_SCHEMA,
    CONFIG_SCHEMA as BATTLESHIP_CONFIG_SCHEMA,
)


from game.spots import (
    SpotsGame,
    ACTION_SCHEMA as SPOTS_ACTION_SCHEMA,
    CONFIG_SCHEMA as SPOTS_CONFIG_SCHEMA,
)

register_game(GameDefinition(
    game_id=SpotsGame.game_id, name="Spots", name_zh="斑点狗",
    min_players=SpotsGame.min_players, max_players=SpotsGame.max_players, turn_mode="turn",
    action_schema=SPOTS_ACTION_SCHEMA, config_schema=SPOTS_CONFIG_SCHEMA,
    module=SpotsGame, serialize=SpotsGame.serialize, deserialize=SpotsGame.deserialize,
))

register_game(GameDefinition(
    game_id=BattleshipGame.game_id, name="Battleship", name_zh="海战棋",
    min_players=BattleshipGame.min_players, max_players=BattleshipGame.max_players, turn_mode="turn",
    action_schema=BATTLESHIP_ACTION_SCHEMA, config_schema=BATTLESHIP_CONFIG_SCHEMA,
    module=BattleshipGame, serialize=BattleshipGame.serialize, deserialize=BattleshipGame.deserialize,
))
from game.secret_hitler import (
    SecretHitlerGame,
    ACTION_SCHEMA as SECRET_HITLER_ACTION_SCHEMA,
    CONFIG_SCHEMA as SECRET_HITLER_CONFIG_SCHEMA,
)

register_game(GameDefinition(
    game_id=SecretHitlerGame.game_id, name="Secret Hitler", name_zh="揭秘希特勒",
    min_players=SecretHitlerGame.min_players, max_players=SecretHitlerGame.max_players,
    turn_mode="simultaneous",
    action_schema=SECRET_HITLER_ACTION_SCHEMA, config_schema=SECRET_HITLER_CONFIG_SCHEMA,
    module=SecretHitlerGame, serialize=SecretHitlerGame.serialize,
    deserialize=SecretHitlerGame.deserialize,
))

from game.im_the_boss import (
    ImTheBossGame,
    ACTION_SCHEMA as IM_THE_BOSS_ACTION_SCHEMA,
    CONFIG_SCHEMA as IM_THE_BOSS_CONFIG_SCHEMA,
)

register_game(GameDefinition(
    game_id=ImTheBossGame.game_id, name="I'm the Boss!",
    name_zh="我是大老板",
    min_players=ImTheBossGame.min_players, max_players=ImTheBossGame.max_players, turn_mode="turn",
    action_schema=IM_THE_BOSS_ACTION_SCHEMA, config_schema=IM_THE_BOSS_CONFIG_SCHEMA,
    module=ImTheBossGame, serialize=ImTheBossGame.serialize, deserialize=ImTheBossGame.deserialize,
))

from game.got_five import (
    GotFiveGame,
    ACTION_SCHEMA as GOT_FIVE_ACTION_SCHEMA,
    CONFIG_SCHEMA as GOT_FIVE_CONFIG_SCHEMA,
)

register_game(GameDefinition(
    game_id=GotFiveGame.game_id, name="Got Five!",
    name_zh="五猜缤纷",
    min_players=GotFiveGame.min_players, max_players=GotFiveGame.max_players, turn_mode="turn",
    action_schema=GOT_FIVE_ACTION_SCHEMA, config_schema=GOT_FIVE_CONFIG_SCHEMA,
    module=GotFiveGame, serialize=GotFiveGame.serialize, deserialize=GotFiveGame.deserialize,
))

from game.russian_roulette import (
    RussianRouletteGame,
    ACTION_SCHEMA as RUSSIAN_ROULETTE_ACTION_SCHEMA,
    CONFIG_SCHEMA as RUSSIAN_ROULETTE_CONFIG_SCHEMA,
)

register_game(GameDefinition(
    game_id=RussianRouletteGame.game_id, name="World Championship Russian Roulette",
    name_zh="赌命大赛",
    min_players=RussianRouletteGame.min_players, max_players=RussianRouletteGame.max_players,
    turn_mode="simultaneous",
    action_schema=RUSSIAN_ROULETTE_ACTION_SCHEMA, config_schema=RUSSIAN_ROULETTE_CONFIG_SCHEMA,
    module=RussianRouletteGame, serialize=RussianRouletteGame.serialize,
    deserialize=RussianRouletteGame.deserialize,
))

from game.formula_d import (
    FormulaDGame,
    ACTION_SCHEMA as FORMULA_D_ACTION_SCHEMA,
    CONFIG_SCHEMA as FORMULA_D_CONFIG_SCHEMA,
)

register_game(GameDefinition(
    game_id=FormulaDGame.game_id, name="Formula D", name_zh="极限方程式",
    min_players=FormulaDGame.min_players, max_players=FormulaDGame.max_players,
    turn_mode="turn",
    action_schema=FORMULA_D_ACTION_SCHEMA, config_schema=FORMULA_D_CONFIG_SCHEMA,
    module=FormulaDGame, serialize=FormulaDGame.serialize,
    deserialize=FormulaDGame.deserialize,
))

from game.fromage import (
    FromageGame,
    ACTION_SCHEMA as FROMAGE_ACTION_SCHEMA,
    CONFIG_SCHEMA as FROMAGE_CONFIG_SCHEMA,
)

register_game(GameDefinition(
    game_id=FromageGame.game_id, name="Fromage",
    name_zh="奶酪世家",
    min_players=FromageGame.min_players, max_players=FromageGame.max_players,
    turn_mode="simultaneous",
    action_schema=FROMAGE_ACTION_SCHEMA, config_schema=FROMAGE_CONFIG_SCHEMA,
    module=FromageGame, serialize=FromageGame.serialize,
    deserialize=FromageGame.deserialize,
))

from game.get_on_board import (
    GetOnBoardGame,
    ACTION_SCHEMA as GET_ON_BOARD_ACTION_SCHEMA,
    CONFIG_SCHEMA as GET_ON_BOARD_CONFIG_SCHEMA,
)

register_game(GameDefinition(
    game_id=GetOnBoardGame.game_id, name="Get on Board: New York",
    name_zh="请上车：纽约",
    min_players=GetOnBoardGame.min_players, max_players=GetOnBoardGame.max_players,
    turn_mode="turn",
    action_schema=GET_ON_BOARD_ACTION_SCHEMA, config_schema=GET_ON_BOARD_CONFIG_SCHEMA,
    module=GetOnBoardGame, serialize=GetOnBoardGame.serialize,
    deserialize=GetOnBoardGame.deserialize,
))


from game.tofu_shifu import (
    TofuShifuGame,
    ACTION_SCHEMA as TOFU_SHIFU_ACTION_SCHEMA,
    CONFIG_SCHEMA as TOFU_SHIFU_CONFIG_SCHEMA,
)

register_game(GameDefinition(
    game_id=TofuShifuGame.game_id, name="Tofu Shifu", name_zh="豆腐大师",
    min_players=TofuShifuGame.min_players, max_players=TofuShifuGame.max_players, turn_mode="turn",
    action_schema=TOFU_SHIFU_ACTION_SCHEMA, config_schema=TOFU_SHIFU_CONFIG_SCHEMA,
    module=TofuShifuGame, serialize=TofuShifuGame.serialize,
    deserialize=TofuShifuGame.deserialize,
))

from game.moon_adventure import (
    MoonAdventureGame,
    ACTION_SCHEMA as MOON_ADVENTURE_ACTION_SCHEMA,
    CONFIG_SCHEMA as MOON_ADVENTURE_CONFIG_SCHEMA,
)

register_game(GameDefinition(
    game_id=MoonAdventureGame.game_id, name="Moon Adventure", name_zh="月面探险",
    min_players=MoonAdventureGame.min_players, max_players=MoonAdventureGame.max_players,
    turn_mode="turn",
    action_schema=MOON_ADVENTURE_ACTION_SCHEMA, config_schema=MOON_ADVENTURE_CONFIG_SCHEMA,
    module=MoonAdventureGame, serialize=MoonAdventureGame.serialize,
    deserialize=MoonAdventureGame.deserialize,
))

from game.tower_tongues import (
    TowerTonguesGame,
    ACTION_SCHEMA as TOWER_TONGUES_ACTION_SCHEMA,
    CONFIG_SCHEMA as TOWER_TONGUES_CONFIG_SCHEMA,
)

register_game(GameDefinition(
    game_id=TowerTonguesGame.game_id, name="Tower Tongues", name_zh="塔语",
    min_players=TowerTonguesGame.min_players, max_players=TowerTonguesGame.max_players,
    turn_mode="simultaneous",
    action_schema=TOWER_TONGUES_ACTION_SCHEMA, config_schema=TOWER_TONGUES_CONFIG_SCHEMA,
    module=TowerTonguesGame, serialize=TowerTonguesGame.serialize,
    deserialize=TowerTonguesGame.deserialize,
))

from game.black_stories import (
    BlackStoriesGame,
    ACTION_SCHEMA as BLACK_STORIES_ACTION_SCHEMA,
    CONFIG_SCHEMA as BLACK_STORIES_CONFIG_SCHEMA,
)

register_game(GameDefinition(
    game_id=BlackStoriesGame.game_id, name="Black Stories", name_zh="海龟汤",
    min_players=BlackStoriesGame.min_players, max_players=BlackStoriesGame.max_players,
    turn_mode="simultaneous",
    action_schema=BLACK_STORIES_ACTION_SCHEMA, config_schema=BLACK_STORIES_CONFIG_SCHEMA,
    module=BlackStoriesGame, serialize=BlackStoriesGame.serialize,
    deserialize=BlackStoriesGame.deserialize,
))

from game.blueprints import (
    BlueprintsGame,
    ACTION_SCHEMA as BLUEPRINTS_ACTION_SCHEMA,
    CONFIG_SCHEMA as BLUEPRINTS_CONFIG_SCHEMA,
)

register_game(GameDefinition(
    game_id=BlueprintsGame.game_id, name="Blueprints", name_zh="蓝图",
    min_players=BlueprintsGame.min_players, max_players=BlueprintsGame.max_players,
    turn_mode="turn",
    action_schema=BLUEPRINTS_ACTION_SCHEMA, config_schema=BLUEPRINTS_CONFIG_SCHEMA,
    module=BlueprintsGame, serialize=BlueprintsGame.serialize,
    deserialize=BlueprintsGame.deserialize,
))

from game.wingspan import (
    ACTION_SCHEMA as WINGSPAN_ACTION_SCHEMA,
    CONFIG_SCHEMA as WINGSPAN_CONFIG_SCHEMA,
    WingspanGame,
)

register_game(GameDefinition(
    game_id=WingspanGame.game_id, name="Wingspan", name_zh="展翅翱翔",
    min_players=WingspanGame.min_players, max_players=WingspanGame.max_players, turn_mode="turn",
    action_schema=WINGSPAN_ACTION_SCHEMA, config_schema=WINGSPAN_CONFIG_SCHEMA,
    module=WingspanGame, serialize=WingspanGame.serialize, deserialize=WingspanGame.deserialize,
))
