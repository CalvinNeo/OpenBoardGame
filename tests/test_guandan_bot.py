import copy
import random
import time
import unittest
from unittest import mock

from game import guandan, guandan_ai


class GuandanBotBombAvoidanceTests(unittest.TestCase):
    def _assert_consistent_card_zones(self, state):
        hand_owners = {}
        for player_id, player in state["players"].items():
            for card in player["hand"]:
                card_id = card["id"]
                self.assertNotIn(
                    card_id,
                    hand_owners,
                    f"card {card_id} is in both {hand_owners.get(card_id)} and {player_id} hands",
                )
                hand_owners[card_id] = player_id

        public_card_ids = set(state.get("seen_cards") or [])
        current_trick = state.get("current_trick") or {}
        public_card_ids.update(current_trick.get("cards") or [])
        for cards in (state.get("trick_plays") or {}).values():
            if isinstance(cards, list):
                public_card_ids.update(card["id"] for card in cards)

        overlap = set(hand_owners) & public_card_ids
        self.assertFalse(overlap, f"public cards still present in player hands: {sorted(overlap)}")

    def _pick_labels(self, deck, labels):
        picked = []
        for label in labels:
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    picked.append(deck.pop(idx))
                    break
            else:
                raise AssertionError(f"missing card {label}")
        return picked

    def _pick_card_ids(self, hand, labels):
        remaining = list(hand)
        picked = []
        for label in labels:
            for idx, card in enumerate(remaining):
                if guandan._card_label(card) == label:
                    picked.append(remaining.pop(idx)["id"])
                    break
            else:
                raise AssertionError(f"missing card {label}")
        return picked

    def _make_single_response_state(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["config"]["bot_mode"] = "heuristic"

        deck = guandan._full_deck()
        low, high, lead = self._pick_labels(deck, ["♣️5", "♣️7", "♣️6"])
        opp_card, mate_card, opp2_card = deck[:3]

        state["players"]["bot"]["hand"] = [low, high]
        state["players"]["opp"]["hand"] = [opp_card]
        state["players"]["mate"]["hand"] = [mate_card]
        state["players"]["opp2"]["hand"] = [opp2_card]
        combo = guandan._evaluate_combo([lead], state["level_rank"], state.get("config", {}))
        state["current_trick"] = {
            "player_id": "opp",
            "cards": [lead["id"]],
            "combo": combo,
        }
        state["pass_count"] = 2
        state["trick_plays"] = {"opp": [lead], "mate": "pass", "opp2": "pass"}
        state["seen_cards"] = [lead["id"]]
        state["visible_card_id"] = None
        state["known_card_owners"] = {}
        self._assert_consistent_card_zones(state)
        return state, low, high

    def _make_high_single_big_joker_state(self):
        players = [
            {"player_id": "calvin", "name": "Calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot", "name": "Bot 3", "seat": 1, "is_bot": True},
            {"player_id": "leader", "name": "Leader", "seat": 2, "is_bot": False},
            {"player_id": "mate", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["config"]["bot_mode"] = "auto"

        deck = guandan._full_deck()
        state["players"]["bot"]["hand"] = self._pick_labels(
            deck,
            [
                "🃏B", "🃏B", "♠️2", "♥️2", "♣️K", "♦️Q", "♦️J",
                "♣️10", "♠️10", "♣️10", "♦️10", "♥️9", "♦️8", "♥️8",
                "♥️7", "♣️7", "♥️6", "♠️5", "♥️5", "♣️5", "♦️5",
                "♣️4", "♥️4", "♦️4", "♠️3", "♥️3", "♦️3",
            ],
        )
        lead = self._pick_labels(deck, ["🃏S"])[0]
        for player_id, count in (("leader", 15), ("mate", 20), ("calvin", 27)):
            state["players"][player_id]["hand"] = deck[:count]
            del deck[:count]

        combo = guandan._evaluate_combo([lead], state["level_rank"], state["config"])
        state["current_trick"] = {
            "player_id": "leader",
            "cards": [lead["id"]],
            "combo": combo,
        }
        state["trick_plays"] = {
            "calvin": "pass",
            "bot": "pass",
            "leader": [lead],
            "mate": "pass",
        }
        state["pass_count"] = 3
        state["seen_cards"] = [lead["id"]]
        state["known_card_owners"] = {}
        state["round_memories"] = []
        self._assert_consistent_card_zones(state)
        return state

    def _make_big_joker_after_teammate_overcall_state(self):
        players = [
            {"player_id": "leader", "name": "Calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "opp2", "name": "Opp 2", "seat": 2, "is_bot": False},
            {"player_id": "mate", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["level_rank"] = 2
        state["config"]["bot_mode"] = "auto"
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()
        state["players"]["bot"]["hand"] = self._pick_labels(
            deck,
            [
                "🃏B",
                "♦️A", "♦️A", "♠️A",
                "♠️K", "♦️K",
                "♠️J", "♥️J", "♣️J", "♦️J",
                "♦️10", "♥️10", "♦️10", "♣️10",
                "♣️9", "♦️8", "♣️8", "♦️5", "♣️5",
                "♣️4", "♠️4", "♦️4",
            ],
        )
        teammate_play = self._pick_labels(deck, ["♠️K"])
        enemy_play = self._pick_labels(deck, ["♦️2"])
        state["players"]["mate"]["hand"] = self._pick_labels(
            deck,
            [
                "♣️2",
                "♥️A", "♣️A", "♥️A",
                "♠️Q", "♦️Q", "♥️Q",
                "♦️J", "♣️J",
                "♠️10", "♠️10",
                "♥️9", "♠️9", "♠️9",
                "♦️7", "♠️7", "♠️7", "♣️7",
                "♦️6", "♥️6", "♣️6", "♠️6",
                "♥️5", "♦️4", "♣️3", "♥️3",
            ],
        )
        for player_id, count in (("leader", 16), ("opp2", 16)):
            state["players"][player_id]["hand"] = deck[:count]
            del deck[:count]

        state["current_trick"] = {
            "player_id": "leader",
            "cards": [enemy_play[0]["id"]],
            "combo": guandan._evaluate_combo(
                enemy_play,
                state["level_rank"],
                state.get("config", {}),
            ),
        }
        state["trick_plays"] = {
            "mate": teammate_play,
            "leader": enemy_play,
        }
        state["pass_count"] = 0
        state["seen_cards"] = [
            teammate_play[0]["id"],
            enemy_play[0]["id"],
            *(card["id"] for card in deck),
        ]
        state["known_card_owners"] = {}
        state["round_memories"] = []
        self._assert_consistent_card_zones(state)
        return state

    def _make_state(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"

        deck = guandan._full_deck()
        big = next(card for card in deck if card.get("joker") == "big")
        small = next(card for card in deck if card.get("joker") == "small")
        nines = [card for card in deck if card.get("rank") == 9 and not card.get("joker")][:4]

        state["players"]["bot"]["hand"] = [big] + nines
        for pid in state["players"]:
            if pid != "bot":
                state["players"][pid]["hand"] = []

        combo = guandan._evaluate_combo([small], state["level_rank"], state.get("config", {}))
        state["current_trick"] = {
            "player_id": "opp",
            "cards": [small["id"]],
            "combo": combo,
        }
        return state, big

    def _make_teammate_overcalled_single_state(self):
        """Recreate Bot 3's first bad Pass from the reviewed 2a4711 save."""
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "enemy", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "bot", "name": "Bot 3", "seat": 2, "is_bot": True},
            {"player_id": "enemy2", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["level_rank"] = 2
        state["config"]["bot_mode"] = "auto"

        deck = guandan._full_deck()
        state["players"]["bot"]["hand"] = self._pick_labels(
            deck,
            [
                "🃏S", "♠️2", "♥️2", "♦️A", "♣️K",
                "♣️J", "♦️J", "♥️J", "♠️J", "♥️J",
                "♣️10", "♣️10", "♣️9", "♠️9",
                "♣️8", "♦️8", "♠️8", "♠️8",
                "♣️7", "♦️7", "♣️7", "♣️4",
            ],
        )
        teammate_play = self._pick_labels(deck, ["♠️5"])
        enemy_play = self._pick_labels(deck, ["♦️10"])
        state["players"]["calvin"]["hand"] = deck[:22]
        state["players"]["enemy"]["hand"] = deck[22:48]
        state["players"]["enemy2"]["hand"] = deck[48:65]
        state["current_trick"] = {
            "player_id": "enemy",
            "cards": [card["id"] for card in enemy_play],
            "combo": guandan._evaluate_combo(
                enemy_play,
                state["level_rank"],
                state.get("config", {}),
            ),
        }
        state["trick_plays"] = {
            "calvin": teammate_play,
            "enemy": enemy_play,
        }
        state["pass_count"] = 0
        state["seen_cards"] = [
            teammate_play[0]["id"],
            enemy_play[0]["id"],
            *(card["id"] for card in deck[65:]),
        ]
        state["known_card_owners"] = {}
        state["round_memories"] = []
        self._assert_consistent_card_zones(state)
        return state

    def _make_empty_lead_bomb_state(self):
        players = [
            {"player_id": "p1", "name": "帅逼", "seat": 0, "is_bot": False},
            {"player_id": "p2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "bot3", "name": "Bot 3", "seat": 2, "is_bot": True},
            {"player_id": "p4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot3"
        state["current_trick"] = None
        state["trick_plays"] = {}
        state["config"]["bot_mode"] = "heuristic"
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()
        state["players"]["bot3"]["hand"] = self._pick_labels(
            deck,
            ["🃏S", "♠️A", "♣️A", "♥️9", "♦️9", "♣️9", "♠️8", "♠️8", "♦️8", "♥️8"],
        )
        state["players"]["p1"]["hand"] = deck[:14]
        state["players"]["p2"]["hand"] = deck[14:34]
        state["players"]["p4"]["hand"] = deck[34:51]
        return state

    def _make_short_enemy_bomb_lead_state(self):
        players = [
            {"player_id": "ccc", "name": "ccc", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "zara", "name": "Zara", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "B"
        state["level_rank"] = 2
        state["current_turn"] = "bot4"
        state["current_trick"] = None
        state["trick_plays"] = {}
        state["finish_order"] = []
        state["config"]["bot_mode"] = "heuristic"
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()
        state["players"]["bot4"]["hand"] = self._pick_labels(
            deck,
            ["♥️2", "♥️7", "♣️7", "♠️6", "♠️6", "♥️6", "♦️6"],
        )
        state["players"]["ccc"]["hand"] = self._pick_labels(deck, ["♥️6"])
        state["players"]["bot2"]["hand"] = self._pick_labels(
            deck,
            ["♠️A", "♥️A", "♦️K", "♥️Q", "♥️J", "♦️10", "♣️7", "♦️7"],
        )
        state["players"]["zara"]["hand"] = self._pick_labels(
            deck,
            [
                "♠️A", "♣️A", "♣️A", "♣️K", "♣️Q", "♣️J", "♥️10", "♣️10",
                "♦️10", "♠️9", "♠️7", "♠️7", "♠️3", "♥️3", "♦️3",
            ],
        )
        state["seen_cards"] = [card["id"] for card in deck]
        state["known_card_owners"] = {}
        state["round_memories"] = []
        self._assert_consistent_card_zones(state)
        return state

    def _make_fragmented_endgame_lead_state(self):
        players = [
            {"player_id": "ccc", "name": "ccc", "seat": 0, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 1, "is_bot": True},
            {"player_id": "zara", "name": "Zara", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot4"
        state["current_trick"] = None
        state["trick_plays"] = {}
        state["finish_order"] = []
        state["config"]["bot_mode"] = "heuristic"
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()
        state["players"]["ccc"]["hand"] = self._pick_labels(
            deck,
            ["🃏B", "♣️2", "♦️2", "♠️Q", "♠️Q", "♦️Q", "♥️8", "♥️3"],
        )
        state["players"]["bot3"]["hand"] = self._pick_labels(
            deck,
            [
                "🃏B", "🃏S", "♠️2", "♣️2", "♣️Q", "♠️9", "♠️8", "♠️7",
                "♥️7", "♦️7", "♠️6", "♦️6", "♠️5", "♥️5", "♣️5", "♦️5",
                "♠️4", "♣️4", "♣️4",
            ],
        )
        state["players"]["zara"]["hand"] = self._pick_labels(
            deck,
            [
                "♥️2", "♠️A", "♥️A", "♠️K", "♠️J", "♥️J", "♣️J", "♦️J",
                "♥️10", "♣️10", "♥️8", "♣️8", "♦️8", "♠️7", "♠️6", "♣️5",
                "♦️4", "♠️3", "♣️3", "♣️3", "♦️3",
            ],
        )
        state["players"]["bot4"]["hand"] = self._pick_labels(
            deck,
            ["🃏S", "♥️A", "♣️A", "♣️A", "♥️10", "♦️10", "♦️10", "♣️7", "♥️6", "♠️3"],
        )
        state["seen_cards"] = [card["id"] for card in deck]
        state["known_card_owners"] = {}
        state["round_memories"] = []
        self._assert_consistent_card_zones(state)
        return state

    def _make_midgame_orphan_cleanup_state(self):
        players = [
            {"player_id": "ccc", "name": "ccc", "seat": 0, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 1, "is_bot": True},
            {"player_id": "zara", "name": "Zara", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot3"
        state["current_trick"] = None
        state["trick_plays"] = {}
        state["finish_order"] = []
        state["config"]["bot_mode"] = "heuristic"
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()
        state["players"]["ccc"]["hand"] = self._pick_labels(
            deck,
            ["♣️2", "♦️2", "♥️3"],
        )
        state["players"]["bot3"]["hand"] = self._pick_labels(
            deck,
            [
                "🃏B", "♠️2", "♣️2", "♠️9", "♠️8", "♠️7", "♥️7",
                "♦️7", "♠️6", "♦️6", "♠️4", "♣️4", "♣️4",
            ],
        )
        state["players"]["zara"]["hand"] = self._pick_labels(
            deck,
            [
                "♥️2", "♠️A", "♥️A", "♠️J", "♥️J", "♣️J", "♦️J",
                "♥️10", "♣️10", "♥️8", "♣️8", "♦️8", "♠️7",
                "♠️6", "♣️5", "♦️4", "♠️3", "♣️3", "♣️3", "♦️3",
            ],
        )
        state["players"]["bot4"]["hand"] = self._pick_labels(
            deck,
            ["🃏S", "♣️7", "♥️6"],
        )
        state["seen_cards"] = [card["id"] for card in deck]
        state["known_card_owners"] = {}
        state["round_memories"] = []
        self._assert_consistent_card_zones(state)
        return state

    def _make_full_house_tail_cleanup_state(self):
        players = [
            {"player_id": "ccc", "name": "ccc", "seat": 0, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 1, "is_bot": True},
            {"player_id": "zara", "name": "Zara", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot3"
        state["current_trick"] = None
        state["trick_plays"] = {}
        state["finish_order"] = []
        state["config"]["bot_mode"] = "heuristic"
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()
        state["players"]["ccc"]["hand"] = self._pick_labels(
            deck,
            ["♥️2", "♠️9", "♦️9", "♦️9", "♣️7", "♣️7", "♠️5", "♥️5", "♥️5"],
        )
        state["players"]["bot3"]["hand"] = self._pick_labels(
            deck,
            ["♥️2", "♥️A", "♥️Q", "♠️J", "♣️J", "♥️9", "♥️8", "♥️8", "♣️8"],
        )
        state["players"]["zara"]["hand"] = self._pick_labels(
            deck,
            ["♠️A", "♥️A", "♣️A", "♦️A", "♠️K", "♣️K", "♠️Q", "♦️Q", "♥️J", "♥️J"],
        )
        state["players"]["bot4"]["hand"] = self._pick_labels(
            deck,
            [
                "♠️2", "♦️Q", "♠️7", "♥️7", "♦️7", "♦️7", "♠️6",
                "♦️6", "♠️4", "♥️4", "♥️4", "♣️4", "♦️4",
            ],
        )
        state["seen_cards"] = [card["id"] for card in deck]
        state["known_card_owners"] = {}
        state["round_memories"] = []
        self._assert_consistent_card_zones(state)
        return state

    def _make_deep_structured_response_state(
        self,
        trick_labels,
        bot_labels,
        leader_left=21,
        teammate_left=26,
        opp2_left=26,
    ):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "mate", "name": "工", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot2"
        state["config"]["bot_mode"] = "heuristic"
        state["config"]["bot_endgame_threshold"] = 0
        state["trick_plays"] = {}

        # Replacing the deal must also replace its randomly exposed card.
        state.update(known_card_owners={}, round_memories=[], visible_card_id=None)
        deck = guandan._full_deck()
        trick_cards = self._pick_labels(deck, trick_labels)
        bot_hand = self._pick_labels(deck, bot_labels)

        state["players"]["calvin"]["hand"] = deck[:leader_left]
        state["players"]["bot2"]["hand"] = bot_hand
        state["players"]["mate"]["hand"] = deck[leader_left : leader_left + teammate_left]
        start = leader_left + teammate_left
        state["players"]["bot4"]["hand"] = deck[start : start + opp2_left]

        trick_combo = guandan._evaluate_combo(trick_cards, state["level_rank"], state.get("config", {}))
        state["current_trick"] = {
            "player_id": "calvin",
            "cards": [card["id"] for card in trick_cards],
            "combo": trick_combo,
        }
        state["trick_plays"]["calvin"] = trick_cards
        return state

    def test_wild_structure_ranking_prioritizes_bomb_upgrade_over_other_shapes(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["level_rank"] = 2

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        hand = [
            pick_label(label)
            for label in [
                "♥️2",
                "♠️8", "♥️8", "♣️8",
                "♠️3", "♥️4", "♣️6", "♦️7",
                "♣️K", "♦️J",
            ]
        ]

        ranked = guandan._guandan_ai.call(guandan, "_wild_structure_ranked_candidates", hand, state["level_rank"])
        self.assertTrue(ranked)
        self.assertEqual(ranked[0].get("kind"), "bomb")
        self.assertEqual(ranked[0].get("rank"), 8.0)

    def test_wild_structure_ranking_values_straight_when_no_bomb_upgrade_exists(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["level_rank"] = 2

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        hand = [
            pick_label(label)
            for label in [
                "♥️2",
                "♠️3", "♥️4", "♣️6", "♦️7",
                "♣️9", "♦️J", "♣️K", "♦️A",
            ]
        ]

        ranked = guandan._guandan_ai.call(guandan, "_wild_structure_ranked_candidates", hand, state["level_rank"])
        self.assertTrue(ranked)
        self.assertEqual(ranked[0].get("kind"), "straight")
        self.assertEqual(ranked[0].get("high_value"), 7.0)

    def test_five_of_kind_prefers_full_bomb_without_straight_kicker_use(self):
        state, _big = self._make_state()
        deck = guandan._full_deck()
        state["players"]["bot"]["hand"] = self._pick_labels(
            deck,
            ["♠️5", "♥️5", "♣️5", "♦️5", "♠️5", "♣️9", "♦️J"],
        )

        candidates = guandan._guandan_ai.call(
            guandan,
            "_find_bomb_candidates",
            state["players"]["bot"]["hand"],
            state["level_rank"],
        )
        rank_five_sizes = sorted(
            len(candidate["cards"])
            for candidate in candidates
            if candidate.get("type") == "bomb" and candidate.get("rank_value") == guandan._point_order_value(5, state["level_rank"])
        )
        self.assertEqual(rank_five_sizes, [4, 5])

    def test_five_of_kind_keeps_four_bomb_when_extra_card_completes_straight(self):
        state, _big = self._make_state()
        deck = guandan._full_deck()
        state["players"]["bot"]["hand"] = self._pick_labels(
            deck,
            ["♠️4", "♠️5", "♥️5", "♣️5", "♦️5", "♠️5", "♣️6", "♦️7", "♥️8", "♣️Q"],
        )

        candidates = guandan._guandan_ai.call(
            guandan,
            "_find_bomb_candidates",
            state["players"]["bot"]["hand"],
            state["level_rank"],
        )
        rank_five_sizes = sorted(
            len(candidate["cards"])
            for candidate in candidates
            if candidate.get("type") == "bomb" and candidate.get("rank_value") == guandan._point_order_value(5, state["level_rank"])
        )
        self.assertEqual(rank_five_sizes, [4, 5])

    def test_lead_empty_bomb_penalty_prefers_intact_triple_and_keeps_control_pair(self):
        state = self._make_empty_lead_bomb_state()
        hand = state["players"]["bot3"]["hand"]
        labels_to_ids = {}
        for card in hand:
            labels_to_ids.setdefault(guandan._card_label(card), []).append(card["id"])

        bomb_ids = [
            labels_to_ids["♠️8"].pop(),
            labels_to_ids["♠️8"].pop(),
            labels_to_ids["♦️8"].pop(),
            labels_to_ids["♥️8"].pop(),
        ]
        triple_ids = [
            labels_to_ids["♥️9"].pop(),
            labels_to_ids["♦️9"].pop(),
            labels_to_ids["♣️9"].pop(),
        ]

        bomb_components = guandan._bot_score_components(state, "bot3", bomb_ids, depth=2)
        triple_components = guandan._bot_score_components(state, "bot3", triple_ids, depth=2)

        # Keep the ordinary lead alternative without requiring AA as cargo.
        self.assertLess(bomb_components["total"], triple_components["total"])
        self.assertIn("lead_empty_bomb", bomb_components)
        self.assertLess(bomb_components["lead_empty_bomb"], -5.0)

    def test_heuristic_lead_avoids_empty_bomb_when_full_house_exists(self):
        state = self._make_empty_lead_bomb_state()

        action = guandan.GuandanGame.bot_move(state, "bot3")

        self.assertEqual(action.get("type"), "play")
        hand = state["players"]["bot3"]["hand"]
        hand_map = {card["id"]: card for card in hand}
        chosen_cards = [hand_map[cid] for cid in action.get("card_ids", [])]
        combo = guandan._evaluate_combo(chosen_cards, state["level_rank"], state.get("config", {}))
        self.assertIsNotNone(combo)
        self.assertNotIn(combo.get("type"), guandan._guandan_ai.BOMB_TYPES)

    def test_save_49e604_leads_pair_instead_of_empty_six_bomb(self):
        state = self._make_short_enemy_bomb_lead_state()
        hand = state["players"]["bot4"]["hand"]
        six_bomb = [card["id"] for card in hand if card.get("rank") == 6]
        pair_seven = [card["id"] for card in hand if card.get("rank") == 7]

        bomb_components = guandan._bot_score_components(state, "bot4", six_bomb, depth=2)
        pair_components = guandan._bot_score_components(state, "bot4", pair_seven, depth=2)

        self.assertIn("lead_empty_bomb", bomb_components)
        self.assertLess(bomb_components["lead_empty_bomb"], -10.0)
        self.assertGreater(pair_components.get("lead_short_enemy_lock", 0.0), 0.0)
        self.assertGreater(pair_components["total"], bomb_components["total"])

        action = guandan.GuandanGame.bot_move(state, "bot4")
        self.assertEqual(action.get("type"), "play")
        hand_map = guandan._map_hand_by_id(hand)
        chosen_cards = [hand_map[cid] for cid in action.get("card_ids", [])]
        chosen_combo = guandan._evaluate_combo(
            chosen_cards,
            state["level_rank"],
            state.get("config", {}),
        )
        self.assertEqual(chosen_combo.get("type"), "pair")
        self.assertCountEqual(
            [guandan._card_label(card) for card in chosen_cards],
            ["♥️7", "♣️7"],
        )

    def test_save_62f633_sheds_low_single_before_intact_triples(self):
        state = self._make_fragmented_endgame_lead_state()
        hand = state["players"]["bot4"]["hand"]
        low_three = [
            card["id"] for card in hand if guandan._card_label(card) == "♠️3"
        ]
        triple_ten = [card["id"] for card in hand if card.get("rank") == 10]

        single_components = guandan._bot_score_components(state, "bot4", low_three, depth=2)
        triple_components = guandan._bot_score_components(state, "bot4", triple_ten, depth=2)

        self.assertGreater(single_components.get("shed_low_single", 0.0), 0.0)
        self.assertGreater(single_components["total"], triple_components["total"])

        action = guandan.GuandanGame.bot_move(state, "bot4")
        self.assertEqual(action.get("type"), "play")
        hand_map = guandan._map_hand_by_id(hand)
        chosen_cards = [hand_map[cid] for cid in action.get("card_ids", [])]
        self.assertEqual(
            [guandan._card_label(card) for card in chosen_cards],
            ["♠️3"],
        )

    def test_save_62f633_midgame_sheds_orphan_before_intact_full_houses(self):
        state = self._make_midgame_orphan_cleanup_state()
        # This tactical regression assumes the recorded control distribution.
        # Make that information explicit instead of reading server-only hands.
        state["known_card_owners"] = {
            card["id"]: pid for pid, player in state["players"].items()
            if pid != "bot3" for card in player["hand"]
        }
        hand = state["players"]["bot3"]["hand"]
        single_eight = [
            card["id"] for card in hand if guandan._card_label(card) == "♠️8"
        ]
        low_full_house = self._pick_card_ids(
            hand,
            ["♠️4", "♣️4", "♣️4", "♠️6", "♦️6"],
        )

        single_components = guandan._bot_score_components(
            state,
            "bot3",
            single_eight,
            depth=2,
        )
        full_house_components = guandan._bot_score_components(
            state,
            "bot3",
            low_full_house,
            depth=2,
        )

        self.assertGreater(single_components.get("shed_low_single", 0.0), 0.0)
        self.assertGreater(single_components["total"], full_house_components["total"])

        action = guandan.GuandanGame.bot_move(state, "bot3")
        self.assertEqual(action.get("type"), "play")
        hand_map = guandan._map_hand_by_id(hand)
        chosen_cards = [hand_map[cid] for cid in action.get("card_ids", [])]
        self.assertEqual(
            [guandan._card_label(card) for card in chosen_cards],
            ["♠️8"],
        )

    def test_low_single_cleanup_does_not_break_an_existing_straight(self):
        deck = guandan._full_deck()
        hand = self._pick_labels(
            deck,
            ["🃏B", "♠️A", "♣️A", "♠️3", "♠️4", "♠️5", "♠️6", "♠️7"],
        )
        low_three = [
            card["id"] for card in hand if guandan._card_label(card) == "♠️3"
        ]

        self.assertEqual(
            guandan._lead_low_single_escape_bonus(hand, low_three, level_rank=2),
            0.0,
        )

    def test_save_79fe86_sheds_single_before_creating_a_four_single_tail(self):
        state = self._make_full_house_tail_cleanup_state()
        hand = state["players"]["bot3"]["hand"]
        single_nine = self._pick_card_ids(hand, ["♥️9"])
        full_house = self._pick_card_ids(
            hand,
            ["♥️8", "♥️8", "♣️8", "♠️J", "♣️J"],
        )

        single_components = guandan._bot_score_components(
            state,
            "bot3",
            single_nine,
            depth=2,
        )
        full_house_components = guandan._bot_score_components(
            state,
            "bot3",
            full_house,
            depth=2,
        )

        self.assertGreater(single_components.get("shed_low_single", 0.0), 0.0)
        self.assertGreater(single_components["total"], full_house_components["total"])

        action = guandan.GuandanGame.bot_move(state, "bot3")
        self.assertEqual(action.get("type"), "play")
        hand_map = guandan._map_hand_by_id(hand)
        chosen_cards = [hand_map[cid] for cid in action.get("card_ids", [])]
        self.assertEqual(
            [guandan._card_label(card) for card in chosen_cards],
            ["♥️9"],
        )

    def test_response_material_cost_penalizes_full_house_that_breaks_four_of_a_kind(self):
        # This protects against treating a "no wild/joker" full house as cheap when it only
        # exists by splitting a live four-of-a-kind bomb.
        state = self._make_deep_structured_response_state(
            ["♣️3", "♦️3", "♥️3", "♦️4", "♥️4"],
            [
                "🃏B", "🃏S", "♥️2", "♥️2", "♣️2",
                "♣️K", "♥️K", "♦️Q", "♣️Q", "♥️J", "♠️J",
                "♥️10", "♦️10",
                "♦️9", "♦️9", "♣️9", "♥️9",
                "♦️8", "♦️8",
                "♠️7",
                "♦️6", "♣️6",
                "♠️5", "♣️5",
                "♦️4", "♦️3", "♥️3",
            ],
        )
        hand = state["players"]["bot2"]["hand"]
        hand_map = {card["id"]: card for card in hand}
        break_bomb_cards = []
        for label in ["♦️9", "♦️9", "♣️9", "♠️5", "♣️5"]:
            for cid, card in hand_map.items():
                if guandan._card_label(card) == label and cid not in break_bomb_cards:
                    break_bomb_cards.append(cid)
                    break
        play_cards = [hand_map[cid] for cid in break_bomb_cards]
        combo = guandan._evaluate_combo(play_cards, state["level_rank"], state.get("config", {}))

        bomb_break = guandan._guandan_ai.call(
            guandan,
            "_bomb_structure_break_penalty",
            hand,
            break_bomb_cards,
            state["level_rank"],
            combo,
        )
        material_cost = guandan._guandan_ai.call(
            guandan,
            "_response_material_cost",
            state,
            "bot2",
            break_bomb_cards,
            combo,
        )

        self.assertEqual(combo.get("type"), "full_house")
        self.assertGreater(bomb_break, 8.0)
        self.assertGreater(material_cost, 7.5)

    def test_heuristic_passes_when_full_house_reply_only_exists_by_breaking_bomb(self):
        # With all players still deep, the bot should preserve the four-of-a-kind bomb instead
        # of answering a small full house by splitting 9999 into 999+55.
        state = self._make_deep_structured_response_state(
            ["♣️3", "♦️3", "♥️3", "♦️4", "♥️4"],
            [
                "🃏B", "🃏S", "♥️2", "♥️2", "♣️2",
                "♣️K", "♥️K", "♦️Q", "♣️Q", "♥️J", "♠️J",
                "♥️10", "♦️10",
                "♦️9", "♦️9", "♣️9", "♥️9",
                "♦️8", "♦️8",
                "♠️7",
                "♦️6", "♣️6",
                "♠️5", "♣️5",
                "♦️4", "♦️3", "♥️3",
            ],
        )

        action = guandan.GuandanGame.bot_move(state, "bot2")

        self.assertEqual(action, {"type": "pass"})

    def test_heuristic_passes_when_three_pairs_reply_only_exists_by_breaking_bomb(self):
        # The same preservation rule should apply to three-pairs: do not split 7777 into a
        # normal 77 pair just to answer a low structured trick while everyone still has many cards.
        state = self._make_deep_structured_response_state(
            ["♣️3", "♦️3", "♣️4", "♦️4", "♣️5", "♦️5"],
            [
                "🃏B", "🃏S", "♥️2", "♣️2",
                "♣️A", "♦️A", "♠️A",
                "♥️K", "♦️J",
                "♥️Q", "♣️Q",
                "♥️J", "♠️10", "♦️9", "♥️9",
                "♦️8", "♣️8",
                "♦️7", "♦️7", "♣️7", "♥️7",
                "♠️6", "♣️6",
                "♠️5", "♣️4", "♠️3", "♥️A",
            ],
        )

        action = guandan.GuandanGame.bot_move(state, "bot2")

        self.assertEqual(action, {"type": "pass"})

    def test_lead_prefers_low_control_probe_single_when_bombs_cover_retake(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "bot3", "name": "Bot 3", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot4"
        state["current_trick"] = None
        state["trick_plays"] = {}

        deck = guandan._full_deck()
        bot4_hand = self._pick_labels(
            deck,
            [
                "♠️2", "♠️2", "♦️2", "♥️2",
                "♥️10",
                "♣️7", "♠️7", "♠️7", "♥️7",
                "♥️5", "♦️5", "♣️5", "♠️5", "♥️5",
                "♦️3", "♣️3", "♣️3",
                "♥️K", "♠️K", "♣️K",
            ],
        )
        state["players"]["bot4"]["hand"] = bot4_hand
        state["players"]["calvin"]["hand"] = deck[:21]
        state["players"]["bot2"]["hand"] = deck[21:43]
        state["players"]["bot3"]["hand"] = deck[43:65]

        options = guandan._list_hint_options(state, "bot4")
        ranked = guandan._rank_lead_options(state, "bot4", options)
        hand_map = guandan._map_hand_by_id(bot4_hand)
        ranked_labels = [
            tuple(sorted(guandan._card_label(hand_map[cid]) for cid in cards))
            for cards in ranked
        ]

        self.assertEqual(ranked_labels[0], ("♥️10",))
        chosen = guandan._bot_select_play(state, "bot4", depth=2)
        chosen_labels = tuple(sorted(guandan._card_label(hand_map[cid]) for cid in chosen))
        self.assertEqual(chosen_labels, ("♥️10",))

    def _make_pass_state(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["config"]["bot_endgame_threshold"] = 0
        state["config"]["bot_mcts_depth"] = 0
        state["config"]["bot_mcts_sims"] = 10

        deck = guandan._full_deck()
        big = next(card for card in deck if card.get("joker") == "big")
        bomb_cards = [card for card in deck if card.get("rank") == 9 and not card.get("joker")][:4]
        combo = guandan._evaluate_combo(bomb_cards, state["level_rank"], state.get("config", {}))
        state["current_trick"] = {
            "player_id": "opp",
            "cards": [card["id"] for card in bomb_cards],
            "combo": combo,
        }
        state["players"]["bot"]["hand"] = [big]

        used = {big["id"], *(card["id"] for card in bomb_cards)}
        remaining = [card for card in deck if card["id"] not in used]
        idx = 0
        for pid in ("opp", "mate", "opp2"):
            state["players"][pid]["hand"] = remaining[idx : idx + 5]
            idx += 5
        return state

    def _combo_type(self, state, cards):
        hand_map = guandan._map_hand_by_id(state["players"]["bot"]["hand"])
        combo_cards = [hand_map[cid] for cid in cards if cid in hand_map]
        combo = guandan._evaluate_combo(combo_cards, state["level_rank"], state.get("config", {}))
        return combo["type"] if combo else None

    def _make_full_house_candidate_state(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "bot3", "name": "Bot 3", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot4"

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        trick_cards = [pick_label(label) for label in ["♦️3", "♦️3", "♥️3", "♠️4", "♥️4"]]
        state["players"]["bot4"]["hand"] = [
            pick_label(label)
            for label in [
                "♦️2",
                "♦️2",
                "♣️2",
                "♦️A",
                "♣️A",
                "♠️A",
                "♣️K",
                "♦️Q",
                "♠️J",
                "♣️10",
                "♥️10",
                "♥️10",
                "♦️9",
                "♦️9",
                "♠️9",
                "♣️8",
                "♠️8",
                "♦️7",
                "♠️6",
                "♠️5",
                "♦️5",
                "♥️5",
                "♥️4",
                "♦️4",
                "♠️3",
                "♣️3",
                "♣️3",
            ]
        ]

        combo = guandan._evaluate_combo(trick_cards, state["level_rank"], state.get("config", {}))
        state["current_trick"] = {
            "player_id": "bot3",
            "cards": [card["id"] for card in trick_cards],
            "combo": combo,
        }
        state["trick_plays"] = {"bot3": trick_cards}

        for pid, count in (("calvin", 27), ("bot2", 27), ("bot3", 16)):
            state["players"][pid]["hand"] = deck[:count]
            del deck[:count]
        return state

    def test_filter_overbomb_options_prefers_non_bomb(self):
        state, _ = self._make_state()
        options = guandan._list_hint_options(state, "bot")
        types = [self._combo_type(state, cards) for cards in options]
        self.assertIn("bomb", types)
        self.assertIn("single", types)

        filtered = guandan._filter_overbomb_options(state, "bot", options)
        filtered_types = [self._combo_type(state, cards) for cards in filtered]
        self.assertIn("single", filtered_types)
        self.assertIn("bomb", filtered_types)
        self.assertLess(filtered_types.index("single"), filtered_types.index("bomb"))

    def test_filter_overbomb_options_keeps_bomb_when_all_responses_break_structure(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        state["players"]["bot"]["hand"] = [
            pick_label(label)
            for label in ["♠️7", "♥️7", "♣️7", "♦️7", "♠️8", "♥️8", "♣️8", "♠️A"]
        ]
        for pid in ("opp", "mate", "opp2"):
            state["players"][pid]["hand"] = deck[:8]
            del deck[:8]

        trick_cards = [pick_label("♠️6"), pick_label("♥️6")]
        state["current_trick"] = {
            "player_id": "opp",
            "cards": [card["id"] for card in trick_cards],
            "combo": guandan._evaluate_combo(trick_cards, state["level_rank"], state.get("config", {})),
        }

        options = guandan._list_hint_options(state, "bot")
        filtered = guandan._filter_overbomb_options(state, "bot", options)
        filtered_types = [self._combo_type(state, cards) for cards in filtered]
        self.assertIn("pair", filtered_types)
        self.assertIn("bomb", filtered_types)

    def test_filter_overbomb_options_keeps_bomb_for_three_pairs_that_break_triples(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot3"

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        state["players"]["bot3"]["hand"] = [
            pick_label(label)
            for label in [
                "♦️2",
                "♣️2",
                "♦️A",
                "♠️A",
                "♠️A",
                "♣️A",
                "♦️K",
                "♦️Q",
                "♣️Q",
                "♠️Q",
                "♠️J",
                "♣️J",
                "♦️J",
                "♥️J",
                "♠️9",
                "♠️9",
                "♦️9",
                "♦️8",
                "♣️8",
                "♥️8",
                "♠️7",
                "♠️7",
            ]
        ]
        trick_cards = [pick_label(label) for label in ["♥️3", "♠️3", "♦️4", "♣️4", "♥️5", "♠️5"]]
        state["current_trick"] = {
            "player_id": "calvin",
            "cards": [card["id"] for card in trick_cards],
            "combo": guandan._evaluate_combo(trick_cards, state["level_rank"], state.get("config", {})),
        }
        for pid, count in (("calvin", 18), ("zhu", 9), ("bot4", 19)):
            state["players"][pid]["hand"] = deck[:count]
            del deck[:count]

        options = guandan._list_hint_options(state, "bot3")
        filtered = guandan._filter_overbomb_options(state, "bot3", options)
        hand_map = guandan._map_hand_by_id(state["players"]["bot3"]["hand"])
        filtered_labels = {
            tuple(sorted(guandan._card_label(hand_map[cid]) for cid in cards))
            for cards in filtered
        }

        self.assertIn(tuple(sorted(["♠️7", "♠️7", "♦️8", "♣️8", "♠️9", "♠️9"])), filtered_labels)
        self.assertIn(tuple(sorted(["♦️J", "♣️J", "♥️J", "♠️J"])), filtered_labels)

    def test_filter_overbomb_options_keeps_straight_flush_structural_upgrade(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot2"
        state["config"]["bot_mode"] = "heuristic"

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        bot_hand = [
            pick_label(label)
            for label in [
                "🃏B",
                "🃏S",
                "♥️2",
                "♣️2",
                "♦️2",
                "♦️A",
                "♥️A",
                "♥️A",
                "♦️A",
                "♣️10",
                "♣️9",
                "♣️8",
                "♣️7",
                "♦️7",
                "♠️6",
                "♣️6",
                "♠️5",
                "♣️5",
            ]
        ]
        state["players"]["bot2"]["hand"] = bot_hand
        for pid, count in (("calvin", 16), ("zhu", 12), ("bot3", 16)):
            state["players"][pid]["hand"] = deck[:count]
            del deck[:count]

        trick_cards = [pick_label(label) for label in ["♦️4", "♥️5", "♥️6", "♥️7", "♥️8"]]
        state["current_trick"] = {
            "player_id": "zhu",
            "cards": [card["id"] for card in trick_cards],
            "combo": guandan._evaluate_combo(trick_cards, state["level_rank"], state.get("config", {})),
        }

        options = guandan._list_hint_options(state, "bot2")
        filtered = guandan._filter_overbomb_options(state, "bot2", options)
        hand_map = guandan._map_hand_by_id(bot_hand)
        filtered_labels = {
            tuple(sorted(guandan._card_label(hand_map[cid]) for cid in cards))
            for cards in filtered
        }

        self.assertIn(
            tuple(sorted(["♠️6", "♣️7", "♣️8", "♣️9", "♣️10"])),
            filtered_labels,
        )
        self.assertIn(
            tuple(sorted(["♣️6", "♣️7", "♣️8", "♣️9", "♣️10"])),
            filtered_labels,
        )

    def test_bot_prefers_straight_flush_structural_upgrade_over_plain_straight(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot2"
        state["config"]["bot_mode"] = "heuristic"
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        bot_hand = [
            pick_label(label)
            for label in [
                "🃏B",
                "🃏S",
                "♥️2",
                "♣️2",
                "♦️2",
                "♦️A",
                "♥️A",
                "♥️A",
                "♦️A",
                "♣️10",
                "♣️9",
                "♣️8",
                "♣️7",
                "♦️7",
                "♠️6",
                "♣️6",
                "♠️5",
                "♣️5",
            ]
        ]
        state["players"]["bot2"]["hand"] = bot_hand
        for pid, count in (("calvin", 22), ("zhu", 12), ("bot3", 16)):
            state["players"][pid]["hand"] = deck[:count]
            del deck[:count]

        trick_cards = [pick_label(label) for label in ["♦️4", "♥️5", "♥️6", "♥️7", "♥️8"]]
        state["current_trick"] = {
            "player_id": "zhu",
            "cards": [card["id"] for card in trick_cards],
            "combo": guandan._evaluate_combo(trick_cards, state["level_rank"], state.get("config", {})),
        }

        # Isolate the structural upgrade when this flush can retain control.
        # The public risk model also covers higher flushes now, so an unseen
        # larger flush is no longer implicitly treated as impossible.
        with mock.patch.object(guandan._guandan_ai, "_opponent_overbomb_reply_probability", return_value=0.0):
            action = guandan.GuandanGame.bot_move(state, "bot2")
        self.assertEqual(action.get("type"), "play")
        hand_map = guandan._map_hand_by_id(bot_hand)
        chosen_cards = [hand_map[cid] for cid in action.get("card_ids", []) if cid in hand_map]
        chosen_combo = guandan._evaluate_combo(chosen_cards, state["level_rank"], state.get("config", {}))
        self.assertEqual(chosen_combo.get("type"), "straight_flush")
        self.assertEqual(
            sorted(guandan._card_label(card) for card in chosen_cards),
            sorted(["♣️6", "♣️7", "♣️8", "♣️9", "♣️10"]),
        )

    def test_filter_overbomb_options_keeps_low_triple_promotion_bomb_with_wild(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "B"
        state["level_rank"] = 2
        state["current_turn"] = "bot3"

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        state["players"]["bot3"]["hand"] = [
            pick_label(label)
            for label in [
                "♣️2",
                "♥️2",
                "♥️J",
                "♥️9",
                "♣️9",
                "♣️8",
                "♠️8",
                "♥️6",
                "♣️6",
                "♠️6",
                "♥️5",
                "♣️5",
                "♠️5",
                "♦️4",
                "♣️4",
                "♥️4",
                "♠️4",
                "♣️3",
                "♥️3",
                "♠️K",
            ]
        ]
        trick_cards = [pick_label("♠️K"), pick_label("♣️K")]
        state["current_trick"] = {
            "player_id": "calvin",
            "cards": [card["id"] for card in trick_cards],
            "combo": guandan._evaluate_combo(trick_cards, state["level_rank"], state.get("config", {})),
        }
        for pid, count in (("calvin", 14), ("zhu", 20), ("bot4", 19)):
            state["players"][pid]["hand"] = deck[:count]
            del deck[:count]

        options = guandan._list_hint_options(state, "bot3")
        filtered = guandan._filter_overbomb_options(state, "bot3", options)
        hand_map = guandan._map_hand_by_id(state["players"]["bot3"]["hand"])
        filtered_labels = {
            tuple(sorted(guandan._card_label(hand_map[cid]) for cid in cards))
            for cards in filtered
        }

        self.assertIn(tuple(sorted(["♣️2", "♥️2"])), filtered_labels)
        self.assertIn(tuple(sorted(["♥️2", "♥️5", "♣️5", "♠️5"])), filtered_labels)

    def test_filter_overbomb_options_keeps_natural_bombs_against_short_enemy_straight(self):
        players = [
            {"player_id": "calvin", "name": "帅逼", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "bot3", "name": "Bot 3", "seat": 2, "is_bot": True},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot4"
        state["config"]["bot_mode"] = "heuristic"

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        bot4_hand = [
            pick_label(label)
            for label in [
                "♠️2",
                "♠️2",
                "♦️2",
                "♥️2",
                "♥️10",
                "♣️7",
                "♠️7",
                "♠️7",
                "♥️7",
                "♥️5",
                "♦️5",
                "♣️5",
                "♠️5",
                "♥️5",
                "♦️3",
                "♣️3",
                "♣️3",
            ]
        ]
        trick_cards = [pick_label(label) for label in ["♠️Q", "♦️K", "♥️A", "♥️2", "♣️J"]]
        state["players"]["bot4"]["hand"] = bot4_hand
        for pid, count in (("calvin", 4), ("bot2", 16), ("bot3", 6)):
            state["players"][pid]["hand"] = deck[:count]
            del deck[:count]
        state["current_trick"] = {
            "player_id": "calvin",
            "cards": [card["id"] for card in trick_cards],
            "combo": guandan._evaluate_combo(trick_cards, state["level_rank"], state.get("config", {})),
        }
        state["trick_plays"] = {
            "calvin": trick_cards,
            "bot2": "pass",
            "bot3": "pass",
        }

        options = guandan._list_hint_options(state, "bot4")
        filtered = guandan._filter_overbomb_options(state, "bot4", options)
        hand_map = guandan._map_hand_by_id(bot4_hand)
        filtered_labels = {
            tuple(sorted(guandan._card_label(hand_map[cid]) for cid in cards))
            for cards in filtered
        }

        self.assertIn(tuple(sorted(["♥️5", "♦️5", "♣️5", "♠️5"])), filtered_labels)
        self.assertIn(tuple(sorted(["♣️7", "♠️7", "♠️7", "♥️7"])), filtered_labels)

    def test_bot_contests_three_card_enemy_straight_when_natural_bomb_exists(self):
        players = [
            {"player_id": "calvin", "name": "帅逼", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "bot3", "name": "Bot 3", "seat": 2, "is_bot": True},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot4"
        state["config"]["bot_mode"] = "heuristic"
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        bot4_hand = [
            pick_label(label)
            for label in [
                "♠️2",
                "♠️2",
                "♦️2",
                "♥️2",
                "♥️10",
                "♣️7",
                "♠️7",
                "♠️7",
                "♥️7",
                "♥️5",
                "♦️5",
                "♣️5",
                "♠️5",
                "♥️5",
                "♦️3",
                "♣️3",
                "♣️3",
            ]
        ]
        trick_cards = [pick_label(label) for label in ["♠️Q", "♦️K", "♥️A", "♥️2", "♣️J"]]
        state["players"]["bot4"]["hand"] = bot4_hand
        # Three cards cannot be a retained finishing bomb. Four-card opponents
        # require the explicit continuation analysis in the retained-bomb tests.
        for pid, count in (("calvin", 3), ("bot2", 16), ("bot3", 6)):
            state["players"][pid]["hand"] = deck[:count]
            del deck[:count]
        state["current_trick"] = {
            "player_id": "calvin",
            "cards": [card["id"] for card in trick_cards],
            "combo": guandan._evaluate_combo(trick_cards, state["level_rank"], state.get("config", {})),
        }
        state["trick_plays"] = {
            "calvin": trick_cards,
            "bot2": "pass",
            "bot3": "pass",
        }

        pass_score = guandan._bot_score_play(state, "bot4", None, depth=4)
        hand_map = guandan._map_hand_by_id(bot4_hand)
        natural_bomb_ids = [
            card["id"]
            for card in bot4_hand
            if guandan._card_label(card) in ("♥️5", "♦️5", "♣️5", "♠️5")
        ]
        natural_bomb_score = guandan._bot_score_play(state, "bot4", natural_bomb_ids, depth=4)
        self.assertGreater(natural_bomb_score, pass_score)

        action = guandan.GuandanGame.bot_move(state, "bot4")
        self.assertEqual(action.get("type"), "play")
        chosen_cards = [hand_map[cid] for cid in action.get("card_ids", []) if cid in hand_map]
        chosen_combo = guandan._evaluate_combo(chosen_cards, state["level_rank"], state.get("config", {}))
        self.assertIn(chosen_combo.get("type"), ("bomb", "straight_flush", "heavenly"))

    def test_natural_level_card_remains_available_as_single_with_heart_level_wild(self):
        deck = guandan._full_deck()
        club_two = next(card for card in deck if guandan._card_label(card) == "♣️2")
        heart_two = next(card for card in deck if guandan._card_label(card) == "♥️2")

        single_combo = guandan._evaluate_combo([club_two], 2, {})
        pair_combo = guandan._evaluate_combo([club_two, heart_two], 2, {})
        single_options = guandan._list_single_options([club_two, heart_two], 2, 0)

        self.assertEqual(single_combo.get("type"), "single")
        self.assertEqual(single_combo.get("rank_value"), guandan._single_order_value(club_two, 2))
        self.assertEqual(pair_combo.get("type"), "pair")
        self.assertIn([club_two["id"]], single_options)

    def test_full_house_options_enumerate_multiple_pair_choices(self):
        state = self._make_full_house_candidate_state()
        hand = state["players"]["bot4"]["hand"]
        hand_map = guandan._map_hand_by_id(hand)
        options = guandan._list_full_house_options(hand, state["level_rank"], 0)
        label_sets = {
            tuple(sorted(guandan._card_label(hand_map[cid]) for cid in cards))
            for cards in options
        }

        self.assertIn(tuple(sorted(["♦️9", "♦️9", "♠️9", "♥️4", "♦️4"])), label_sets)
        self.assertIn(tuple(sorted(["♦️9", "♦️9", "♠️9", "♠️3", "♣️3"])), label_sets)

    def test_candidate_actions_include_better_full_house_response(self):
        state = self._make_full_house_candidate_state()
        actions = guandan._candidate_actions(state, "bot4", 12)
        hand = state["players"]["bot4"]["hand"]
        hand_map = guandan._map_hand_by_id(hand)
        play_label_sets = {
            tuple(sorted(guandan._card_label(hand_map[cid]) for cid in action.get("card_ids", [])))
            for action in actions
            if action.get("type") == "play"
        }

        self.assertIn(tuple(sorted(["♦️9", "♦️9", "♠️9", "♥️4", "♦️4"])), play_label_sets)

    def test_filter_overbomb_actions_keeps_bomb_as_deferred_candidate(self):
        state, _ = self._make_state()
        actions = guandan._candidate_actions(state, "bot", 20)
        filtered = guandan._filter_overbomb_actions(state, "bot", actions)
        play_actions = [action for action in filtered if action.get("type") == "play"]
        self.assertTrue(play_actions)
        combo_types = [self._combo_type(state, action.get("card_ids", [])) for action in play_actions]
        self.assertIn("single", combo_types)
        self.assertIn("bomb", combo_types)
        self.assertLess(combo_types.index("single"), combo_types.index("bomb"))
        root_subset = guandan._guandan_ai.call(
            guandan, "_mcts_root_candidate_subset", state, "bot", filtered, 2
        )
        root_types = [
            self._combo_type(state, action.get("card_ids", []))
            for action in root_subset
            if action.get("type") == "play"
        ]
        self.assertEqual(root_types, ["single", "bomb"])

    def test_determinize_state_prefers_assignments_consistent_with_pass_limits(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["config"]["bot_determinize_samples"] = 4
        state["config"]["bot_determinize_temperature"] = 0.0
        # This synthetic deal has no public owner from the random opening deal.
        state["visible_card_id"] = None
        state["known_card_owners"] = {}

        deck = guandan._full_deck()
        bot_card = next(card for card in deck if guandan._card_label(card) == "♣️5")
        low_single = next(card for card in deck if guandan._card_label(card) == "♣️3")
        high_single = next(card for card in deck if guandan._card_label(card) == "♠️A")
        filler_a = next(card for card in deck if guandan._card_label(card) == "♦️7")
        filler_b = next(card for card in deck if guandan._card_label(card) == "♥️9")

        state["players"]["bot"]["hand"] = [bot_card]
        state["players"]["opp"]["hand"] = [filler_a]
        state["players"]["mate"]["hand"] = []
        state["players"]["opp2"]["hand"] = [filler_b]
        state["seen_cards"] = [
            card["id"]
            for card in guandan._full_deck()
            if card["id"] not in {low_single["id"], high_single["id"], bot_card["id"]}
        ]
        state["pass_limits"] = {
            "opp": {"single": guandan._single_order_value(low_single, state["level_rank"])},
        }

        det = guandan._determinize_state(state, "bot", random.Random(0))
        opp_labels = [guandan._card_label(card) for card in det["players"]["opp"]["hand"]]
        opp2_labels = [guandan._card_label(card) for card in det["players"]["opp2"]["hand"]]

        self.assertEqual(opp_labels, ["♣️3"])
        self.assertEqual(opp2_labels, ["♠️A"])

    def test_determinize_temperature_keeps_plausible_alternative_worlds(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["config"]["bot_determinize_samples"] = 12
        state["config"]["bot_determinize_temperature"] = 10.0

        deck = guandan._full_deck()
        bot_card = next(card for card in deck if guandan._card_label(card) == "♣️5")
        low_single = next(card for card in deck if guandan._card_label(card) == "♣️3")
        high_single = next(card for card in deck if guandan._card_label(card) == "♠️A")
        state["players"]["bot"]["hand"] = [bot_card]
        state["players"]["opp"]["hand"] = [low_single]
        state["players"]["mate"]["hand"] = []
        state["players"]["opp2"]["hand"] = [high_single]
        state["seen_cards"] = [
            card["id"]
            for card in deck
            if card["id"] not in {low_single["id"], high_single["id"], bot_card["id"]}
        ]
        state["pass_limits"] = {
            "opp": {"single": guandan._single_order_value(low_single, state["level_rank"])},
        }

        rng = random.Random(7)
        observed = set()
        for _ in range(60):
            det = guandan._determinize_state(state, "bot", rng)
            observed.add(det["players"]["opp"]["hand"][0]["id"])

        self.assertEqual(observed, {low_single["id"], high_single["id"]})

    def test_short_budget_determinize_caps_proposals_and_skips_sequence_search(self):
        state, _big = self._make_state()
        state["config"]["bot_determinize_samples"] = 5
        state["config"]["bot_determinize_short_budget_samples"] = 2

        with mock.patch(
            "game.guandan_ai._pass_limit_penalty_for_hand",
            return_value=0.0,
        ) as pass_penalty:
            with mock.patch(
                "game.guandan_ai._public_action_sequence_consistency_bonus",
                side_effect=AssertionError("short determinization must stay lightweight"),
            ) as sequence_bonus:
                det = guandan._determinize_state(
                    state,
                    "bot",
                    random.Random(0),
                    deadline=time.perf_counter() + 0.2,
                )

        self.assertIsNotNone(det)
        self.assertEqual(pass_penalty.call_count, 6)
        sequence_bonus.assert_not_called()

    def test_public_action_sequence_reconstructs_the_current_historical_play(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        deck = guandan._full_deck()
        candidate_hand = self._pick_labels(deck, ["♠️K", "♥️K"])
        state["round_memories"] = [
            {
                "round_number": 1,
                "tricks": [
                    {
                        "index": 1,
                        "actions": [
                            {
                                "player_id": "opp",
                                "type": "play",
                                "combo_type": "single",
                                "cards": [
                                    {
                                        "label": "♠️3",
                                        "rank": 3,
                                        "suit": "spades",
                                        "joker": None,
                                    }
                                ],
                                "hand_count_after": 2,
                            }
                        ],
                    }
                ],
            }
        ]

        bonus = guandan._guandan_ai.call(
            guandan,
            "_public_action_sequence_consistency_bonus",
            state,
            "opp",
            candidate_hand,
        )

        self.assertGreater(bonus, 0.0)

    def test_determinize_state_locks_publicly_known_card_owner(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        self.assertEqual(
            state["known_card_owners"].get(state["visible_card_id"]),
            state["current_turn"],
        )
        state["phase"] = "playing"
        state["current_turn"] = "bot"

        deck = guandan._full_deck()
        bot_card, locked_card, filler_a, filler_b = deck[:4]
        state["players"]["bot"]["hand"] = [bot_card]
        state["players"]["opp"]["hand"] = [filler_a]
        state["players"]["mate"]["hand"] = [filler_b]
        state["players"]["opp2"]["hand"] = [locked_card]
        state["seen_cards"] = [
            card["id"]
            for card in deck
            if card["id"] not in {bot_card["id"], locked_card["id"], filler_a["id"], filler_b["id"]}
        ]
        state["known_card_owners"] = {locked_card["id"]: "opp2"}

        for seed in range(8):
            det = guandan._determinize_state(state, "bot", random.Random(seed))
            self.assertIn(locked_card["id"], {card["id"] for card in det["players"]["opp2"]["hand"]})

        guandan._record_seen_cards(state, [locked_card["id"]])
        self.assertNotIn(locked_card["id"], state["known_card_owners"])

    def test_tribute_and_return_cards_update_public_owner_locks(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        deck = guandan._full_deck()
        tribute_card = next(card for card in deck if card.get("joker") == "big")
        deck.remove(tribute_card)
        return_card = next(card for card in deck if card.get("rank") == 3 and card.get("suit") == "clubs")
        deck.remove(return_card)
        state["players"]["opp"]["hand"] = [tribute_card]
        state["players"]["bot"]["hand"] = [return_card]
        state["players"]["mate"]["hand"] = [deck.pop()]
        state["players"]["opp2"]["hand"] = [deck.pop()]
        state["visible_card_id"] = None
        state["known_card_owners"] = {}
        state["tribute"] = {
            "type": "single",
            "stage": "tribute",
            "payers": ["opp"],
            "receivers": ["bot"],
            "tribute_cards": {},
            "return_cards": {},
            "assignments": {},
        }
        state["phase"] = "tribute"
        self._assert_consistent_card_zones(state)

        _events, err = guandan.GuandanGame.apply_action(
            state, "opp", {"type": "tribute_select", "card_id": tribute_card["id"]}
        )
        self.assertIsNone(err)
        self.assertEqual(state["known_card_owners"].get(tribute_card["id"]), "bot")

        _events, err = guandan.GuandanGame.apply_action(
            state, "bot", {"type": "return_select", "card_id": return_card["id"]}
        )
        self.assertIsNone(err)
        self.assertEqual(state["known_card_owners"].get(return_card["id"]), "opp")
        self._assert_consistent_card_zones(state)

    def test_public_revealed_rank_caps_reduce_same_rank_reply_probability(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["level_rank"] = 2

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        bot_hand = [pick_label(label) for label in ["♠️8", "♥️8", "♣️8", "♠️10", "♥️10", "♣️A"]]
        state["players"]["bot"]["hand"] = bot_hand
        state["players"]["opp"]["hand"] = deck[:6]
        state["players"]["mate"]["hand"] = deck[6:14]
        state["players"]["opp2"]["hand"] = deck[14:22]
        state["round_memories"] = [
            {
                "round_number": 1,
                "tricks": [
                    {
                        "actions": [
                            {
                                "player_id": "opp",
                                "type": "play",
                                "combo_type": "full_house",
                                "cards": [
                                    {"label": "♠️K", "rank": 13, "suit": "spades", "joker": None, "is_wild": False},
                                    {"label": "♥️K", "rank": 13, "suit": "hearts", "joker": None, "is_wild": False},
                                    {"label": "♣️K", "rank": 13, "suit": "clubs", "joker": None, "is_wild": False},
                                    {"label": "♠️4", "rank": 4, "suit": "spades", "joker": None, "is_wild": False},
                                    {"label": "♥️4", "rank": 4, "suit": "hearts", "joker": None, "is_wild": False},
                                ],
                                "hand_count_after": 6,
                            }
                        ]
                    }
                ],
            }
        ]

        combo = guandan._evaluate_combo(bot_hand[:5], state["level_rank"], state.get("config", {}))
        unknown_total, rank_counts, wild_count, joker_counts = guandan._guandan_ai.call(
            guandan, "_lead_unknown_pool_profile", state, "bot"
        )
        with_caps = guandan._guandan_ai.call(
            guandan, "_opponent_same_type_reply_probability", state, "opp", combo, unknown_total, rank_counts, wild_count
        )
        with_bomb_caps = guandan._guandan_ai.call(
            guandan, "_opponent_bomb_reply_probability", state, "opp", combo, unknown_total, rank_counts, joker_counts
        )

        state_no_history = guandan.GuandanGame.init_game({}, players)
        state_no_history["phase"] = "playing"
        state_no_history["level_rank"] = 2
        state_no_history["players"]["bot"]["hand"] = bot_hand
        state_no_history["players"]["opp"]["hand"] = state["players"]["opp"]["hand"]
        state_no_history["players"]["mate"]["hand"] = state["players"]["mate"]["hand"]
        state_no_history["players"]["opp2"]["hand"] = state["players"]["opp2"]["hand"]
        baseline_unknown_total, baseline_rank_counts, baseline_wild_count, baseline_joker_counts = guandan._guandan_ai.call(
            guandan, "_lead_unknown_pool_profile", state_no_history, "bot"
        )
        baseline_same = guandan._guandan_ai.call(
            guandan,
            "_opponent_same_type_reply_probability",
            state_no_history,
            "opp",
            combo,
            baseline_unknown_total,
            baseline_rank_counts,
            baseline_wild_count,
        )
        baseline_bomb = guandan._guandan_ai.call(
            guandan,
            "_opponent_bomb_reply_probability",
            state_no_history,
            "opp",
            combo,
            baseline_unknown_total,
            baseline_rank_counts,
            baseline_joker_counts,
        )

        self.assertLess(with_caps, baseline_same)
        self.assertLess(with_bomb_caps, baseline_bomb)

    def test_six_card_structured_prior_boosts_full_house_reply_probability(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot4"
        # The fixture replaces the deal below; its random opening-card owner
        # is no longer an observation about these hands.
        state["visible_card_id"] = None
        state["known_card_owners"] = {}
        state["config"]["bot_short_hand_structured_samples"] = 400
        state["config"]["bot_short_hand_structured_max_attempts"] = 6000

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        played = []
        for label in [
            "♠️3", "♦️3", "♦️7", "♥️7", "♥️J", "♦️J", "♥️Q", "♥️Q", "♣️K", "♠️K", "♣️3", "♠️3", "♥️3", "♥️2",
            "♣️5", "♠️5", "♦️2", "♦️2",
            "♦️3", "♦️4", "♥️5", "♦️6", "♥️7",
            "♠️6", "♦️7", "♦️8", "♦️9", "♣️10", "♠️7", "♥️8", "♥️9", "♥️10", "♥️J", "♥️2", "♦️Q", "♠️Q", "♠️Q",
            "♥️3", "♠️5", "♥️8", "♣️9", "🃏B",
            "♣️6", "♥️9", "♠️10", "♥️K", "♠️2", "🃏S",
        ]:
            played.append(pick_label(label))

        state["seen_cards"] = [card["id"] for card in played]
        state["players"]["bot4"]["hand"] = [
            pick_label(label)
            for label in [
                "♥️A", "♣️A", "♣️A", "♦️K", "♠️K", "♣️Q", "♣️J", "♠️J",
                "♥️10", "♦️10", "♦️8", "♠️8", "♣️8", "♣️6", "♣️4", "♥️4", "♣️4",
            ]
        ]
        state["players"]["calvin"]["hand"] = deck[:6]
        state["players"]["bot3"]["hand"] = deck[6:23]
        state["players"]["zhu"]["hand"] = deck[23:43]
        state["round_memories"] = [
            {
                "round_number": 1,
                "tricks": [
                    {
                        "actions": [
                            {
                                "player_id": "calvin",
                                "type": "play",
                                "combo_type": "pair",
                                "cards": [
                                    {"label": "♥️J", "rank": 11, "suit": "hearts", "joker": None, "is_wild": False},
                                    {"label": "♦️J", "rank": 11, "suit": "diamonds", "joker": None, "is_wild": False},
                                ],
                                "hand_count_after": 25,
                            }
                        ],
                    },
                    {
                        "actions": [
                            {
                                "player_id": "calvin",
                                "type": "play",
                                "combo_type": "pair",
                                "cards": [
                                    {"label": "♦️2", "rank": 2, "suit": "diamonds", "joker": None, "is_wild": False},
                                    {"label": "♦️2", "rank": 2, "suit": "diamonds", "joker": None, "is_wild": False},
                                ],
                                "hand_count_after": 23,
                            }
                        ],
                    },
                ],
            }
        ]

        need = {"♦️8", "♠️8", "♣️8", "♥️10", "♦️10"}
        combo_cards = [card for card in state["players"]["bot4"]["hand"] if guandan._card_label(card) in need]
        combo = guandan._evaluate_combo(combo_cards, state["level_rank"], state.get("config", {}))

        unknown_cards = guandan._guandan_ai.call(guandan, "_lead_unknown_pool_cards", state, "bot4")
        unknown_total, rank_counts, wild_count, joker_counts = guandan._guandan_ai.call(
            guandan, "_lead_unknown_pool_profile", state, "bot4"
        )

        baseline_same = guandan._guandan_ai.call(
            guandan,
            "_opponent_same_type_reply_probability",
            state,
            "calvin",
            combo,
            unknown_total,
            rank_counts,
            wild_count,
        )
        baseline_bomb = guandan._guandan_ai.call(
            guandan,
            "_opponent_bomb_reply_probability",
            state,
            "calvin",
            combo,
            unknown_total,
            rank_counts,
            joker_counts,
        )
        structured_same = guandan._guandan_ai.call(
            guandan,
            "_opponent_same_type_reply_probability",
            state,
            "calvin",
            combo,
            unknown_total,
            rank_counts,
            wild_count,
            unknown_cards,
        )
        structured_bomb = guandan._guandan_ai.call(
            guandan,
            "_opponent_bomb_reply_probability",
            state,
            "calvin",
            combo,
            unknown_total,
            rank_counts,
            joker_counts,
            unknown_cards,
        )

        baseline_any = 1.0 - (1.0 - baseline_same) * (1.0 - baseline_bomb)
        structured_any = 1.0 - (1.0 - structured_same) * (1.0 - structured_bomb)

        self.assertGreater(structured_any, baseline_any)
        self.assertGreater(structured_any, 0.02)

    def test_single_pass_signal_further_boosts_six_card_structured_reply_probability(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot4"
        state["config"]["bot_short_hand_structured_samples"] = 400
        state["config"]["bot_short_hand_structured_max_attempts"] = 6000

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        played = []
        for label in [
            "♠️3", "♦️3", "♦️7", "♥️7", "♥️J", "♦️J", "♥️Q", "♥️Q", "♣️K", "♠️K", "♣️3", "♠️3", "♥️3", "♥️2",
            "♣️5", "♠️5", "♦️2", "♦️2",
            "♦️3", "♦️4", "♥️5", "♦️6", "♥️7",
            "♠️6", "♦️7", "♦️8", "♦️9", "♣️10", "♠️7", "♥️8", "♥️9", "♥️10", "♥️J", "♥️2", "♦️Q", "♠️Q", "♠️Q",
            "♥️3", "♠️5", "♥️8", "♣️9", "🃏B",
            "♣️6", "♥️9", "♠️10", "♥️K", "♠️2", "🃏S",
        ]:
            played.append(pick_label(label))

        state["seen_cards"] = [card["id"] for card in played]
        state["players"]["bot4"]["hand"] = [
            pick_label(label)
            for label in [
                "♥️A", "♣️A", "♣️A", "♦️K", "♠️K", "♣️Q", "♣️J", "♠️J",
                "♥️10", "♦️10", "♦️8", "♠️8", "♣️8", "♣️6", "♣️4", "♥️4", "♣️4",
            ]
        ]
        state["players"]["calvin"]["hand"] = deck[:6]
        state["players"]["bot3"]["hand"] = deck[6:23]
        state["players"]["zhu"]["hand"] = deck[23:43]
        state["round_memories"] = [
            {
                "round_number": 1,
                "tricks": [
                    {
                        "actions": [
                            {
                                "player_id": "calvin",
                                "type": "play",
                                "combo_type": "pair",
                                "cards": [
                                    {"label": "♥️J", "rank": 11, "suit": "hearts", "joker": None, "is_wild": False},
                                    {"label": "♦️J", "rank": 11, "suit": "diamonds", "joker": None, "is_wild": False},
                                ],
                                "hand_count_after": 25,
                            }
                        ],
                    },
                    {
                        "actions": [
                            {
                                "player_id": "calvin",
                                "type": "play",
                                "combo_type": "pair",
                                "cards": [
                                    {"label": "♦️2", "rank": 2, "suit": "diamonds", "joker": None, "is_wild": False},
                                    {"label": "♦️2", "rank": 2, "suit": "diamonds", "joker": None, "is_wild": False},
                                ],
                                "hand_count_after": 23,
                            }
                        ],
                    },
                    {
                        "actions": [
                            {
                                "player_id": "calvin",
                                "type": "play",
                                "combo_type": "single",
                                "cards": [{"label": "♥️3", "rank": 3, "suit": "hearts", "joker": None, "is_wild": False}],
                                "hand_count_after": 8,
                            },
                            {
                                "player_id": "calvin",
                                "type": "play",
                                "combo_type": "single",
                                "cards": [{"label": "🃏B", "rank": None, "suit": None, "joker": "big", "is_wild": False}],
                                "hand_count_after": 7,
                            },
                        ],
                    },
                    {
                        "actions": [
                            {
                                "player_id": "calvin",
                                "type": "play",
                                "combo_type": "single",
                                "cards": [{"label": "♣️6", "rank": 6, "suit": "clubs", "joker": None, "is_wild": False}],
                                "hand_count_after": 6,
                            },
                            {"player_id": "calvin", "type": "pass"},
                        ],
                    },
                ],
            }
        ]

        need = {"♦️8", "♠️8", "♣️8", "♥️10", "♦️10"}
        combo_cards = [card for card in state["players"]["bot4"]["hand"] if guandan._card_label(card) in need]
        combo = guandan._evaluate_combo(combo_cards, state["level_rank"], state.get("config", {}))

        unknown_cards = guandan._guandan_ai.call(guandan, "_lead_unknown_pool_cards", state, "bot4")
        unknown_total, rank_counts, wild_count, joker_counts = guandan._guandan_ai.call(
            guandan, "_lead_unknown_pool_profile", state, "bot4"
        )

        without_pass = copy.deepcopy(state)
        without_pass["pass_limits"] = {}
        structured_same_without = guandan._guandan_ai.call(
            guandan,
            "_opponent_same_type_reply_probability",
            without_pass,
            "calvin",
            combo,
            unknown_total,
            rank_counts,
            wild_count,
            unknown_cards,
        )
        structured_bomb_without = guandan._guandan_ai.call(
            guandan,
            "_opponent_bomb_reply_probability",
            without_pass,
            "calvin",
            combo,
            unknown_total,
            rank_counts,
            joker_counts,
            unknown_cards,
        )

        state["pass_limits"] = {"calvin": {"single": 90}}
        structured_same_with = guandan._guandan_ai.call(
            guandan,
            "_opponent_same_type_reply_probability",
            state,
            "calvin",
            combo,
            unknown_total,
            rank_counts,
            wild_count,
            unknown_cards,
        )
        structured_bomb_with = guandan._guandan_ai.call(
            guandan,
            "_opponent_bomb_reply_probability",
            state,
            "calvin",
            combo,
            unknown_total,
            rank_counts,
            joker_counts,
            unknown_cards,
        )

        any_without = 1.0 - (1.0 - structured_same_without) * (1.0 - structured_bomb_without)
        any_with = 1.0 - (1.0 - structured_same_with) * (1.0 - structured_bomb_with)

        self.assertGreater(any_with, any_without)

    def test_short_opponent_risk_softly_reduces_full_house_lead_score(self):
        # This scenario still keeps a strong natural re-entry (AAAKK), so the
        # bot may legally keep 888TT as a top lead. The check here is only that
        # short-hand risk nudges the full-house score downward instead of
        # forcing an automatic breakup.
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot4"
        state["config"]["bot_mode"] = "heuristic"
        state["config"]["bot_short_hand_structured_samples"] = 120
        state["config"]["bot_short_hand_structured_max_attempts"] = 1800
        state["pass_limits"] = {"calvin": {"single": 90}}

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        played = []
        for label in [
            "♠️3", "♦️3", "♦️7", "♥️7", "♥️J", "♦️J", "♥️Q", "♥️Q", "♣️K", "♠️K", "♣️3", "♠️3", "♥️3", "♥️2",
            "♣️5", "♠️5", "♦️2", "♦️2",
            "♦️3", "♦️4", "♥️5", "♦️6", "♥️7",
            "♠️6", "♦️7", "♦️8", "♦️9", "♣️10", "♠️7", "♥️8", "♥️9", "♥️10", "♥️J", "♥️2", "♦️Q", "♠️Q", "♠️Q",
            "♥️3", "♠️5", "♥️8", "♣️9", "🃏B",
            "♣️6", "♥️9", "♠️10", "♥️K", "♠️2", "🃏S",
        ]:
            played.append(pick_label(label))

        state["seen_cards"] = [card["id"] for card in played]
        state["players"]["bot4"]["hand"] = [
            pick_label(label)
            for label in [
                "♥️A", "♣️A", "♣️A", "♦️K", "♠️K", "♣️Q", "♣️J", "♠️J",
                "♥️10", "♦️10", "♦️8", "♠️8", "♣️8", "♣️6", "♣️4", "♥️4", "♣️4",
            ]
        ]
        state["players"]["calvin"]["hand"] = deck[:6]
        state["players"]["bot3"]["hand"] = deck[6:23]
        state["players"]["zhu"]["hand"] = deck[23:43]
        state["round_memories"] = [
            {
                "round_number": 1,
                "tricks": [
                    {
                        "actions": [
                            {
                                "player_id": "calvin",
                                "type": "play",
                                "combo_type": "pair",
                                "cards": [
                                    {"label": "♥️J", "rank": 11, "suit": "hearts", "joker": None, "is_wild": False},
                                    {"label": "♦️J", "rank": 11, "suit": "diamonds", "joker": None, "is_wild": False},
                                ],
                                "hand_count_after": 25,
                            }
                        ],
                    },
                    {
                        "actions": [
                            {
                                "player_id": "calvin",
                                "type": "play",
                                "combo_type": "pair",
                                "cards": [
                                    {"label": "♦️2", "rank": 2, "suit": "diamonds", "joker": None, "is_wild": False},
                                    {"label": "♦️2", "rank": 2, "suit": "diamonds", "joker": None, "is_wild": False},
                                ],
                                "hand_count_after": 23,
                            }
                        ],
                    },
                    {
                        "actions": [
                            {
                                "player_id": "calvin",
                                "type": "play",
                                "combo_type": "single",
                                "cards": [{"label": "♥️3", "rank": 3, "suit": "hearts", "joker": None, "is_wild": False}],
                                "hand_count_after": 8,
                            },
                            {
                                "player_id": "calvin",
                                "type": "play",
                                "combo_type": "single",
                                "cards": [{"label": "🃏B", "rank": None, "suit": None, "joker": "big", "is_wild": False}],
                                "hand_count_after": 7,
                            },
                        ],
                    },
                    {
                        "actions": [
                            {
                                "player_id": "calvin",
                                "type": "play",
                                "combo_type": "single",
                                "cards": [{"label": "♣️6", "rank": 6, "suit": "clubs", "joker": None, "is_wild": False}],
                                "hand_count_after": 6,
                            },
                            {"player_id": "calvin", "type": "pass"},
                        ],
                    },
                ],
            }
        ]

        state.update(visible_card_id=None, known_card_owners={}, game_start_time=0.0)
        self._assert_consistent_card_zones(state)
        hand = state["players"]["bot4"]["hand"]
        hand_map = guandan._map_hand_by_id(hand)
        target_labels = {"♦️8", "♠️8", "♣️8", "♥️10", "♦️10"}
        target_ids = [
            card["id"]
            for card in hand
            if guandan._card_label(card) in target_labels
        ]
        risky_score = guandan._lead_option_score(state, "bot4", target_ids)

        neutral_state = copy.deepcopy(state)
        neutral_state["pass_limits"] = {}
        neutral_state["round_memories"] = []
        transferred = neutral_state["players"]["bot3"]["hand"][:6]
        neutral_state["players"]["bot3"]["hand"] = neutral_state["players"]["bot3"]["hand"][6:]
        neutral_state["players"]["calvin"]["hand"].extend(transferred)
        self._assert_consistent_card_zones(neutral_state)
        neutral_score = guandan._lead_option_score(neutral_state, "bot4", target_ids)

        risky_ranked = guandan._rank_lead_options(state, "bot4", guandan._list_hint_options(state, "bot4"))
        self.assertIn(tuple(sorted(target_ids)), {tuple(sorted(cards)) for cards in risky_ranked})
        self.assertLess(risky_score, neutral_score)
        self.assertGreater(risky_score, neutral_score - 3.5)

    def test_short_opponent_risk_avoids_888tt_without_aaa_reentry(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot4"
        state["config"]["bot_mode"] = "heuristic"
        state["config"]["bot_short_hand_structured_samples"] = 120
        state["config"]["bot_short_hand_structured_max_attempts"] = 1800
        state["pass_limits"] = {"calvin": {"single": 90}}

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        played = []
        for label in [
            "♠️3", "♦️3", "♦️7", "♥️7", "♥️J", "♦️J", "♥️Q", "♥️Q", "♣️K", "♠️K", "♣️3", "♠️3", "♥️3", "♥️2",
            "♣️5", "♠️5", "♦️2", "♦️2",
            "♦️3", "♦️4", "♥️5", "♦️6", "♥️7",
            "♠️6", "♦️7", "♦️8", "♦️9", "♣️10", "♠️7", "♥️8", "♥️9", "♥️10", "♥️J", "♥️2", "♦️Q", "♠️Q", "♠️Q",
            "♥️3", "♠️5", "♥️8", "♣️9", "🃏B",
            "♣️6", "♥️9", "♠️10", "♥️K", "♠️2", "🃏S",
        ]:
            played.append(pick_label(label))

        state["seen_cards"] = [card["id"] for card in played]
        state["players"]["bot4"]["hand"] = [
            pick_label(label)
            for label in [
                "♠️2", "♠️4", "♠️4",
                "♦️K", "♠️K", "♣️Q", "♣️J", "♠️J",
                "♥️10", "♦️10", "♦️8", "♠️8", "♣️8", "♣️6", "♣️4", "♥️4", "♣️4",
            ]
        ]
        state["players"]["calvin"]["hand"] = deck[:6]
        state["players"]["bot3"]["hand"] = deck[6:23]
        state["players"]["zhu"]["hand"] = deck[23:43]
        state["round_memories"] = [
            {
                "round_number": 1,
                "tricks": [
                    {
                        "actions": [
                            {
                                "player_id": "calvin",
                                "type": "play",
                                "combo_type": "pair",
                                "cards": [
                                    {"label": "♥️J", "rank": 11, "suit": "hearts", "joker": None, "is_wild": False},
                                    {"label": "♦️J", "rank": 11, "suit": "diamonds", "joker": None, "is_wild": False},
                                ],
                                "hand_count_after": 25,
                            }
                        ],
                    },
                    {
                        "actions": [
                            {
                                "player_id": "calvin",
                                "type": "play",
                                "combo_type": "pair",
                                "cards": [
                                    {"label": "♦️2", "rank": 2, "suit": "diamonds", "joker": None, "is_wild": False},
                                    {"label": "♦️2", "rank": 2, "suit": "diamonds", "joker": None, "is_wild": False},
                                ],
                                "hand_count_after": 23,
                            }
                        ],
                    },
                    {
                        "actions": [
                            {
                                "player_id": "calvin",
                                "type": "play",
                                "combo_type": "single",
                                "cards": [{"label": "♥️3", "rank": 3, "suit": "hearts", "joker": None, "is_wild": False}],
                                "hand_count_after": 8,
                            },
                            {
                                "player_id": "calvin",
                                "type": "play",
                                "combo_type": "single",
                                "cards": [{"label": "🃏B", "rank": None, "suit": None, "joker": "big", "is_wild": False}],
                                "hand_count_after": 7,
                            },
                        ],
                    },
                    {
                        "actions": [
                            {
                                "player_id": "calvin",
                                "type": "play",
                                "combo_type": "single",
                                "cards": [{"label": "♣️6", "rank": 6, "suit": "clubs", "joker": None, "is_wild": False}],
                                "hand_count_after": 6,
                            },
                            {"player_id": "calvin", "type": "pass"},
                        ],
                    },
                ],
            }
        ]

        chosen = guandan._bot_select_play(state, "bot4", depth=1)
        hand = state["players"]["bot4"]["hand"]
        hand_map = guandan._map_hand_by_id(hand)
        chosen_labels = {guandan._card_label(hand_map[cid]) for cid in chosen}

        self.assertNotEqual(chosen_labels, {"♦️8", "♠️8", "♣️8", "♥️10", "♦️10"})

    def test_rollout_policy_uses_lightweight_action(self):
        state, big = self._make_state()
        with mock.patch(
            "game.guandan_ai._heuristic_best_action",
            side_effect=AssertionError("rollout should use the lightweight policy"),
        ):
            action = guandan._rollout_policy_action(state, "bot")
        self.assertEqual(action, {"type": "play", "card_ids": [big["id"]]})

    def test_rollout_policy_compares_pass_with_best_play(self):
        state, big = self._make_state()
        option = [big["id"]]

        def quick_score(_state, _player_id, cards):
            return 8.0 if cards is None else 3.0

        with mock.patch("game.guandan_ai._can_play_all", return_value=False):
            with mock.patch("game.guandan_ai._list_hint_options", return_value=[option]):
                with mock.patch(
                    "game.guandan_ai._filter_overbomb_options",
                    side_effect=lambda _state, _player_id, options: options,
                ):
                    with mock.patch(
                        "game.guandan_ai._shortlist_scoring_options",
                        side_effect=lambda _state, _player_id, options, _limit: options,
                    ):
                        with mock.patch(
                            "game.guandan_ai._quick_candidate_score",
                            side_effect=quick_score,
                        ):
                            action = guandan._rollout_policy_action(state, "bot")

        self.assertEqual(action, {"type": "pass"})

    def test_large_hand_decomposition_uses_structural_fast_estimate(self):
        hand = []
        copies_by_rank = {}
        for card in guandan._full_deck():
            rank_key = (card.get("rank"), card.get("joker"))
            if copies_by_rank.get(rank_key, 0) >= 2:
                continue
            copies_by_rank[rank_key] = copies_by_rank.get(rank_key, 0) + 1
            hand.append(card)
            if len(hand) == 23:
                break

        expected = {"score": 17.0, "turns": 7.0, "plan_types": ("pair",)}
        with mock.patch(
            "game.guandan_ai._fast_hand_decomposition_summary",
            return_value=expected,
        ) as fast_summary:
            summary = guandan._hand_decomposition_summary(hand, level_rank=2)

        self.assertEqual(summary, expected)
        fast_summary.assert_called_once_with(hand, 2)

    def test_auto_bot_passes_total_deadline_to_heuristic(self):
        state, big = self._make_state()
        state["config"]["bot_mode"] = "auto"
        state["config"]["bot_endgame_threshold"] = 0
        captured = {}

        def fake_heuristic(_state, _bot_id, _depth, deadline=None):
            captured["deadline"] = deadline
            captured["soft_deadline"] = _state.get("_ai_eval_cache", {}).get(
                "heuristic_soft_deadline"
            )
            return {"type": "play", "card_ids": [big["id"]]}

        started_at = time.perf_counter()
        with mock.patch.object(guandan, "_heuristic_best_action", side_effect=fake_heuristic):
            with mock.patch.object(guandan, "_should_use_mcts", return_value=False):
                action = guandan.GuandanGame.bot_move(state, "bot")

        self.assertEqual(action, {"type": "play", "card_ids": [big["id"]]})
        self.assertIsInstance(captured.get("deadline"), float)
        self.assertIsInstance(captured.get("soft_deadline"), float)
        self.assertAlmostEqual(captured["soft_deadline"] - started_at, 6.0, delta=0.1)
        self.assertAlmostEqual(captured["deadline"] - started_at, 6.0, delta=0.1)

    def test_auto_endgame_reserves_time_and_gives_it_to_minimax(self):
        state, big = self._make_state()
        state["config"].update(
            {
                "bot_mode": "auto",
                "bot_think_time_ms": 1000,
                "bot_think_overrun_ratio": 0.0,
                "bot_endgame_threshold": 99,
                "bot_endgame_search_reserve_ratio": 0.5,
            }
        )
        captured = {}

        def fake_heuristic(current, _bot_id, _depth, deadline=None):
            captured["heuristic_deadline"] = deadline
            captured["heuristic_soft_deadline"] = current["_ai_eval_cache"][
                "heuristic_soft_deadline"
            ]
            return {"type": "play", "card_ids": [big["id"]]}

        def fake_minimax(_state, _bot_id, _depth, _width, deadline=None, **_kwargs):
            captured["minimax_deadline"] = deadline
            return {"type": "play", "card_ids": [big["id"]]}

        started_at = time.perf_counter()
        with mock.patch.object(guandan, "_heuristic_best_action", side_effect=fake_heuristic):
            with mock.patch.object(
                guandan,
                "_determinize_state",
                side_effect=lambda current, *_args, **_kwargs: current,
            ):
                with mock.patch.object(guandan, "_minimax_pick_action", side_effect=fake_minimax):
                    action = guandan.GuandanGame.bot_move(state, "bot")

        self.assertEqual(action, {"type": "play", "card_ids": [big["id"]]})
        self.assertAlmostEqual(
            captured["heuristic_soft_deadline"] - started_at,
            0.5,
            delta=0.1,
        )
        self.assertGreater(captured["minimax_deadline"] - started_at, 0.85)
        self.assertLessEqual(
            captured["minimax_deadline"],
            captured["heuristic_deadline"],
        )

    def test_lead_option_score_is_reused_within_one_decision(self):
        state, _big = self._make_state()
        state["current_trick"] = None
        state["_ai_eval_cache"] = {}
        cards = [state["players"]["bot"]["hand"][0]["id"]]

        with mock.patch(
            "game.guandan_ai._compute_lead_option_score",
            wraps=guandan._guandan_ai._compute_lead_option_score,
        ) as compute:
            first = guandan._lead_option_score(state, "bot", cards)
            second = guandan._lead_option_score(state, "bot", cards)

        self.assertEqual(first, second)
        self.assertEqual(compute.call_count, 1)

    def test_combo_evaluation_cache_reuses_equivalent_deck_cards(self):
        deck = guandan._full_deck()
        copies = [
            card
            for card in deck
            if card.get("rank") == 7 and card.get("suit") == "spades"
        ]
        self.assertEqual(len(copies), 2)
        guandan._evaluate_combo_cached.cache_clear()

        with mock.patch.object(
            guandan,
            "_compute_evaluate_combo",
            wraps=guandan._compute_evaluate_combo,
        ) as compute:
            first = guandan._evaluate_combo([copies[0]], 2, {})
            first["label"] = "mutated"
            second = guandan._evaluate_combo([copies[1]], 2, {})

        self.assertEqual(second["type"], "single")
        self.assertNotEqual(second["label"], "mutated")
        self.assertEqual(compute.call_count, 1)

    def test_hint_options_cache_is_position_keyed_and_defensive(self):
        state, _big = self._make_state()
        state["_ai_eval_cache"] = {}

        with mock.patch.object(
            guandan,
            "_list_single_options",
            wraps=guandan._list_single_options,
        ) as list_singles:
            first = guandan._list_hint_options(state, "bot")
            first.append([999999])
            second = guandan._list_hint_options(state, "bot")
            state["players"]["bot"]["hand"] = state["players"]["bot"]["hand"][:-1]
            guandan._list_hint_options(state, "bot")

        self.assertNotIn([999999], second)
        self.assertEqual(list_singles.call_count, 2)

    def test_lead_hierarchy_keeps_candidates_beyond_prescore_limit(self):
        state, _big = self._make_state()
        state["current_trick"] = None
        state["_ai_eval_cache"] = {}
        state["config"]["bot_lead_prescore_min_hand"] = 1
        state["config"]["bot_lead_prescore_min_options"] = 4
        state["config"]["bot_lead_prescore_limit"] = 4
        hand = [card for card in guandan._full_deck() if not card.get("joker")][:24]
        state["players"]["bot"]["hand"] = hand
        options = [[card["id"]] for card in hand]
        true_best = options[-1]
        cheap_order = {cards[0]: float(len(options) - index) for index, cards in enumerate(options)}

        def detailed_score(_state, _player_id, cards):
            return 1000.0 if cards == true_best else float(cards[0])

        with mock.patch(
            "game.guandan_ai._lead_structure_group_key",
            side_effect=lambda _state, _player_id, cards, _combo: tuple(cards),
        ):
            with mock.patch(
                "game.guandan_ai._lead_cheap_option_score",
                side_effect=lambda _state, _player_id, cards, _combo=None: cheap_order[cards[0]],
            ):
                with mock.patch(
                    "game.guandan_ai._lead_option_score",
                    side_effect=detailed_score,
                ) as detailed:
                    with mock.patch(
                        "game.guandan_ai._should_prune_weak_lead_single",
                        return_value=False,
                    ):
                        ranked = guandan._rank_lead_options(state, "bot", options)

        self.assertEqual(ranked[0], true_best)
        self.assertEqual({tuple(cards) for cards in ranked}, {tuple(cards) for cards in options})
        self.assertEqual(detailed.call_count, len(options))

    def test_mcts_budget_spends_more_on_ambiguous_and_critical_positions(self):
        state, _big = self._make_state()
        state["players"]["opp"]["hand"] = guandan._full_deck()[:10]
        state["current_trick"]["combo"] = {"type": "pair", "size": 2, "rank_value": 40}
        candidates = [
            {"type": "play", "card_ids": [state["players"]["bot"]["hand"][0]["id"]]},
            {"type": "pass"},
        ]
        keys = [guandan._mcts_action_key(action) for action in candidates]

        ambiguous = guandan._mcts_budget(
            state,
            96,
            8,
            3,
            4,
            2,
            candidates=candidates,
            heuristic_values={keys[0]: 10.0, keys[1]: 9.5},
        )
        confident = guandan._mcts_budget(
            state,
            96,
            8,
            3,
            4,
            2,
            candidates=candidates,
            heuristic_values={keys[0]: 30.0, keys[1]: 0.0},
        )
        state["current_trick"]["combo"] = {"type": "bomb", "size": 4, "tier": 1, "rank_value": 50}
        critical = guandan._mcts_budget(
            state,
            96,
            8,
            3,
            4,
            2,
            candidates=candidates,
            heuristic_values={keys[0]: 30.0, keys[1]: 0.0},
        )

        self.assertGreater(ambiguous[0], confident[0])
        self.assertGreater(critical[0], confident[0])
        self.assertGreaterEqual(ambiguous[2], confident[2])
        self.assertGreaterEqual(critical[2], confident[2])

    def test_bot_score_components_are_reused_within_one_position(self):
        state, big = self._make_state()
        state["_ai_eval_cache"] = {}

        with mock.patch(
            "game.guandan_ai._compute_bot_score_components",
            wraps=guandan._guandan_ai._compute_bot_score_components,
        ) as compute:
            first = guandan._bot_score_components(state, "bot", [big["id"]], depth=3)
            second = guandan._bot_score_components(state, "bot", [big["id"]], depth=3)

        self.assertEqual(first, second)
        self.assertIsNot(first, second)
        self.assertEqual(compute.call_count, 1)

    def test_candidate_features_match_structural_helpers_and_are_cached(self):
        state, big = self._make_state()
        state["_ai_eval_cache"] = {}
        cards = [big["id"]]

        first = guandan._guandan_ai.call(guandan, "_candidate_features", state, "bot", cards)
        second = guandan._guandan_ai.call(guandan, "_candidate_features", state, "bot", cards)

        self.assertIs(first, second)
        self.assertEqual(
            first["shape_score"],
            guandan._shape_transition_score(first["hand"], cards, state["level_rank"]),
        )
        self.assertEqual(
            first["fragment_penalty"],
            guandan._group_fragment_penalty(first["hand"], cards, state["level_rank"], first["combo"]),
        )
        self.assertEqual(
            first["control_break"],
            guandan._control_group_break_penalty(first["hand"], cards, state["level_rank"]),
        )

    def test_lead_prescore_does_not_call_decomposition_or_reply_search(self):
        state, big = self._make_state()
        state["current_trick"] = None
        state["_ai_eval_cache"] = {}
        cards = [big["id"]]

        with mock.patch(
            "game.guandan_ai._hand_decomposition_summary",
            side_effect=AssertionError("greedy decomposition must not run in prescore"),
        ):
            with mock.patch(
                "game.guandan_ai._global_hand_decomposition_summary",
                side_effect=AssertionError("global decomposition must not run in prescore"),
            ):
                with mock.patch(
                    "game.guandan_ai._lead_retake_control_bonus",
                    side_effect=AssertionError("reply estimation must not run in prescore"),
                ):
                    score = guandan._guandan_ai.call(
                        guandan,
                        "_compute_lead_cheap_option_score",
                        state,
                        "bot",
                        cards,
                    )

        self.assertIsInstance(score, float)

    def test_detailed_lead_score_extends_the_exact_cheap_core(self):
        state, big = self._make_state()
        state["current_trick"] = None
        cards = [big["id"]]

        with mock.patch("game.guandan_ai._compute_lead_cheap_option_score", return_value=10.0):
            first = guandan._guandan_ai.call(
                guandan,
                "_compute_lead_option_score",
                state,
                "bot",
                cards,
            )
        with mock.patch("game.guandan_ai._compute_lead_cheap_option_score", return_value=17.25):
            second = guandan._guandan_ai.call(
                guandan,
                "_compute_lead_option_score",
                state,
                "bot",
                cards,
            )

        self.assertAlmostEqual(second - first, 7.25)

    def test_quick_and_detailed_response_consume_same_tactical_components(self):
        state, _low, high = self._make_single_response_state()
        cards = [high["id"]]

        with mock.patch(
            "game.guandan_ai._shared_response_tactical_components",
            return_value={},
        ):
            quick_without_shared = guandan._guandan_ai.call(
                guandan,
                "_quick_candidate_score",
                state,
                "bot",
                cards,
            )
        with mock.patch(
            "game.guandan_ai._shared_response_tactical_components",
            return_value={"shared_probe": 13.5},
        ):
            quick_with_shared = guandan._guandan_ai.call(
                guandan,
                "_quick_candidate_score",
                state,
                "bot",
                cards,
            )
            detailed = guandan._guandan_ai.call(
                guandan,
                "_compute_bot_score_components",
                state,
                "bot",
                cards,
                3,
            )

        self.assertAlmostEqual(quick_with_shared - quick_without_shared, 13.5)
        self.assertEqual(detailed["shared_probe"], 13.5)

    def test_quick_and_detailed_pass_consume_same_tactical_components(self):
        state, _low, _high = self._make_single_response_state()

        with mock.patch(
            "game.guandan_ai._shared_pass_tactical_components",
            return_value={"shared_probe": 6.0},
        ):
            quick = guandan._guandan_ai.call(
                guandan,
                "_quick_candidate_score",
                state,
                "bot",
                None,
            )
            detailed = guandan._guandan_ai.call(
                guandan,
                "_compute_bot_score_components",
                state,
                "bot",
                None,
                3,
            )

        self.assertEqual(quick, 6.0)
        self.assertEqual(detailed["shared_probe"], 6.0)

    def test_deadline_lead_ranking_skips_detailed_prescore(self):
        state, _big = self._make_state()
        state["current_trick"] = None
        state["_ai_eval_cache"] = {}
        options = [[card["id"]] for card in state["players"]["bot"]["hand"]]

        with mock.patch(
            "game.guandan_ai._lead_option_score",
            side_effect=AssertionError("deadline ranking must stay lightweight"),
        ) as detailed:
            ranked = guandan._rank_lead_options(state, "bot", options, deadline=10**12)

        self.assertEqual({tuple(cards) for cards in ranked}, {tuple(cards) for cards in options})
        detailed.assert_not_called()

    def test_deadline_lead_ranking_uses_position_score_not_static_type_order(self):
        state, _big = self._make_state()
        state["current_trick"] = None
        state["_ai_eval_cache"] = {}
        deck = guandan._full_deck()
        state["players"]["bot"]["hand"] = self._pick_labels(
            deck,
            ["♠️3", "♥️3", "♣️4", "♦️5", "♠️6", "♥️7"],
        )
        options = guandan._list_hint_options(state, "bot")

        def cheap_score(_state, _player_id, _cards, combo=None):
            return 100.0 if (combo or {}).get("type") == "straight" else 1.0

        with mock.patch("game.guandan_ai._lead_cheap_option_score", side_effect=cheap_score):
            ranked = guandan._rank_lead_options(state, "bot", options, deadline=10**12)

        hand_map = guandan._map_hand_by_id(state["players"]["bot"]["hand"])
        first_combo = guandan._evaluate_combo(
            [hand_map[card_id] for card_id in ranked[0]],
            state["level_rank"],
            state.get("config", {}),
        )
        self.assertEqual(first_combo.get("type"), "straight")

    def test_top_k_straight_materializations_keep_distinct_remainders(self):
        deck = guandan._full_deck()
        hand = self._pick_labels(
            deck,
            [
                "♠️3", "♥️3",
                "♠️4", "♥️4",
                "♠️5", "♥️5",
                "♠️6", "♥️6",
                "♠️7", "♥️7",
            ],
        )

        options = guandan._list_straight_options(hand, 2, 0, materialization_limit=3)
        signatures = {
            guandan._materialization_residual_signature(hand, cards, 2)
            for cards in options
        }

        self.assertEqual(len(options), 3)
        self.assertEqual(len(signatures), 3)
        for cards in options:
            hand_map = guandan._map_hand_by_id(hand)
            combo = guandan._evaluate_combo([hand_map[cid] for cid in cards], 2, {})
            self.assertEqual(combo.get("type"), "straight")

    def test_global_decomposition_can_improve_greedy_finalist_plan(self):
        hand = guandan._full_deck()[:18]

        baseline = guandan._guandan_ai.call(
            guandan,
            "_hand_decomposition_summary",
            hand,
            2,
        )
        global_plan = guandan._guandan_ai.call(
            guandan,
            "_global_hand_decomposition_summary",
            hand,
            2,
        )

        self.assertLess(global_plan["turns"], baseline["turns"])

    def test_heuristic_deadline_returns_quick_incumbent_without_detailed_batch(self):
        state, _big = self._make_state()
        state["config"]["bot_heuristic_min_deep_candidates"] = 3
        options = [[11], [22], [33], [44]]

        def score_components(_state, _bot_id, cards, _depth):
            score = 100.0 if cards is None else float(cards[0])
            return {"total": score}

        with mock.patch("game.guandan_ai._can_play_all", return_value=False):
            with mock.patch("game.guandan_ai._list_hint_options", return_value=options):
                with mock.patch("game.guandan_ai._rank_response_options", side_effect=lambda _s, _p, items: items):
                    with mock.patch("game.guandan_ai._filter_overbomb_options", side_effect=lambda _s, _p, items: items):
                        with (
                            mock.patch("game.guandan_ai._bot_score_components", side_effect=score_components) as score,
                            mock.patch("game.guandan_ai._quick_candidate_score",
                                       side_effect=lambda _state, _actor, cards: 0.0 if cards is None else float(cards[0])),
                        ):
                            chosen = guandan._bot_select_play(state, "bot", depth=3, deadline=0.0)

        self.assertIn(chosen, options)
        score.assert_not_called()
        meta = state["_ai_eval_cache"]["heuristic_anytime"]
        self.assertEqual(meta["evaluated"], 0)
        self.assertEqual(meta["total"], 5)
        self.assertTrue(meta["interrupted"])
        self.assertTrue(meta["deadline_limited"])
        self.assertEqual(meta["stop_reason"], "hard_deadline")

    def test_heuristic_future_deadline_refines_quick_incumbent(self):
        state, _big = self._make_state()
        state["config"]["bot_heuristic_min_deep_candidates"] = 3
        state["config"]["bot_heuristic_deep_candidate_limit"] = 4
        state["config"]["bot_heuristic_bounded_hand_threshold"] = 1
        options = [[11], [22], [33], [44]]

        def quick_score(_state, _bot_id, cards):
            if cards is None:
                return -10.0
            return {11: 10.0, 22: 9.0, 33: 8.0, 44: 7.0}[cards[0]]

        def detailed_score(_state, _bot_id, cards, _depth):
            if cards is None:
                return {"total": -5.0}
            return {"total": 100.0 if cards == [22] else float(cards[0])}

        with mock.patch("game.guandan_ai._can_play_all", return_value=False):
            with mock.patch("game.guandan_ai._list_hint_options", return_value=options):
                with mock.patch("game.guandan_ai._rank_response_options", side_effect=lambda _s, _p, items: items):
                    with mock.patch("game.guandan_ai._filter_overbomb_options", side_effect=lambda _s, _p, items: items):
                        with mock.patch("game.guandan_ai._quick_candidate_score", side_effect=quick_score):
                            with mock.patch("game.guandan_ai._bot_score_components", side_effect=detailed_score) as score:
                                chosen = guandan._bot_select_play(
                                    state,
                                    "bot",
                                    depth=3,
                                    deadline=10**12,
                                )

        self.assertEqual(chosen, [22])
        self.assertEqual(score.call_count, 5)
        meta = state["_ai_eval_cache"]["heuristic_anytime"]
        self.assertEqual(meta["evaluated"], 5)
        self.assertEqual(meta["target"], 5)
        self.assertEqual(meta["minimum"], 3)
        self.assertEqual(meta["total"], 5)
        self.assertFalse(meta["interrupted"])
        self.assertFalse(meta["deadline_limited"])
        self.assertEqual(meta["stop_reason"], "candidates_exhausted")

    def test_bounded_response_scoring_does_not_require_many_candidates(self):
        state, _big = self._make_state()
        state["config"]["bot_heuristic_bounded_hand_threshold"] = 1
        state["current_trick"]["combo"]["type"] = "full_house"
        options = [[11], [22]]
        ranking_modes = []
        finalist_modes = []

        def rank_options(current, _player_id, items):
            ranking_modes.append(
                bool(current.get("_ai_eval_cache", {}).get("bounded_response_ranking"))
            )
            return items

        def detailed_score(_state, _bot_id, cards, _depth):
            finalist_modes.append(guandan._guandan_ai._bounded_finalist_scoring())
            return {"total": -5.0 if cards is None else float(cards[0])}

        with mock.patch("game.guandan_ai._can_play_all", return_value=False), mock.patch(
            "game.guandan_ai.time.perf_counter", return_value=100.0
        ):
            with mock.patch("game.guandan_ai._list_hint_options", return_value=options):
                with mock.patch(
                    "game.guandan_ai._rank_response_options",
                    side_effect=rank_options,
                ):
                    with mock.patch(
                        "game.guandan_ai._filter_overbomb_options",
                        side_effect=lambda _s, _p, items: items,
                    ):
                        with mock.patch(
                            "game.guandan_ai._quick_candidate_score",
                            side_effect=lambda _s, _p, cards: (
                                -5.0 if cards is None else float(cards[0])
                            ),
                        ):
                            with mock.patch(
                                "game.guandan_ai._bot_score_components",
                                side_effect=detailed_score,
                            ):
                                guandan._bot_select_play(
                                    state,
                                    "bot",
                                    depth=3,
                                    deadline=100.3,
                                )

        self.assertEqual(ranking_modes, [True])
        self.assertEqual(finalist_modes, [True, True, True])
        meta = state["_ai_eval_cache"]["heuristic_anytime"]
        self.assertEqual(meta["evaluated"], 3)
        self.assertEqual(meta["target"], 3)
        self.assertEqual(meta["total"], 3)

    def test_heuristic_soft_deadline_finishes_minimum_comparison_within_hard_limit(self):
        state, _big = self._make_state()
        state["config"]["bot_heuristic_min_deep_candidates"] = 3
        state["config"]["bot_heuristic_deep_candidate_limit"] = 4
        state["config"]["bot_heuristic_bounded_hand_threshold"] = 1
        state["_ai_eval_cache"] = {"heuristic_soft_deadline": 100.0}
        options = [[11], [22], [33], [44]]
        clock = [99.0]

        def detailed_score(_state, _bot_id, cards, _depth):
            clock[0] += 0.6
            return {"total": -5.0 if cards is None else float(cards[0])}

        with mock.patch("game.guandan_ai.time.perf_counter", side_effect=lambda: clock[0]):
            with mock.patch("game.guandan_ai._can_play_all", return_value=False):
                with mock.patch("game.guandan_ai._list_hint_options", return_value=options):
                    with mock.patch("game.guandan_ai._rank_response_options", side_effect=lambda _s, _p, items: items):
                        with mock.patch("game.guandan_ai._filter_overbomb_options", side_effect=lambda _s, _p, items: items):
                            with mock.patch("game.guandan_ai._bot_score_components", side_effect=detailed_score):
                                chosen = guandan._bot_select_play(
                                    state,
                                    "bot",
                                    depth=3,
                                    deadline=101.0,
                                )

        self.assertIsNotNone(chosen)
        meta = state["_ai_eval_cache"]["heuristic_anytime"]
        self.assertEqual(meta["evaluated"], 3)
        self.assertEqual(meta["minimum"], 3)
        self.assertEqual(meta["stop_reason"], "soft_deadline")
        self.assertTrue(meta["deadline_limited"])
        self.assertTrue(meta["soft_deadline_reached"])
        self.assertFalse(meta["hard_deadline_reached"])

    def test_heuristic_discards_partial_finalist_but_keeps_completed_prefix(self):
        state, _big = self._make_state()
        state["config"]["bot_heuristic_min_deep_candidates"] = 3
        options = [[11], [22]]

        def quick_score(_state, _bot_id, cards):
            return -10.0 if cards is None else float(100 - cards[0])

        def detailed_score(_state, _bot_id, cards, _depth):
            if cards == [11]:
                return {"total": 12.0}
            return {"anytime_partial": 1.0, "total": 999.0}

        with mock.patch("game.guandan_ai._can_play_all", return_value=False):
            with mock.patch("game.guandan_ai._list_hint_options", return_value=options):
                with mock.patch("game.guandan_ai._rank_response_options", side_effect=lambda _s, _p, items: items):
                    with mock.patch("game.guandan_ai._filter_overbomb_options", side_effect=lambda _s, _p, items: items):
                        with mock.patch("game.guandan_ai._quick_candidate_score", side_effect=quick_score):
                            with mock.patch("game.guandan_ai._bot_score_components", side_effect=detailed_score):
                                chosen = guandan._bot_select_play(
                                    state,
                                    "bot",
                                    depth=3,
                                    deadline=10**12,
                                )

        self.assertEqual(chosen, [11])
        meta = state["_ai_eval_cache"]["heuristic_anytime"]
        self.assertEqual(meta["evaluated"], 1)
        self.assertEqual(meta["total"], 3)
        self.assertTrue(meta["interrupted"])
        self.assertTrue(meta["deadline_limited"])
        self.assertEqual(meta["stop_reason"], "partial_candidate")

    def test_bot_overcalls_enemy_after_teammate_single_and_compares_candidates(self):
        state = self._make_teammate_overcalled_single_state()

        action = guandan.GuandanGame.bot_move(state, "bot")

        self.assertEqual(action.get("type"), "play")
        hand_map = guandan._map_hand_by_id(state["players"]["bot"]["hand"])
        self.assertIn(
            [guandan._card_label(hand_map[card_id]) for card_id in action["card_ids"]],
            [["♣️K"], ["♦️A"]],
        )
        explain = state["bot_explain"]["bot"]
        self.assertGreaterEqual(
            explain["method_details"].get("heuristic_candidates_evaluated", 0),
            3,
        )
        self.assertGreaterEqual(len(explain.get("top") or []), 3)
        pass_entry = next(
            item for item in explain["top"] if item.get("cards") == ["Pass"]
        )
        self.assertLess(
            pass_entry["score"],
            max(item["score"] for item in explain["top"] if item is not pass_entry),
        )

    def test_finished_teammate_disables_future_handoff_pass_bonus(self):
        state = self._make_teammate_overcalled_single_state()
        state["players"]["calvin"]["hand"] = []
        state["players"]["calvin"]["finished"] = True
        state["players"]["calvin"]["finish_rank"] = 1
        state["finish_order"] = ["calvin"]

        with mock.patch(
            "game.guandan_ai._filter_overbomb_options",
            side_effect=AssertionError(
                "a finished teammate must short-circuit future-handoff scoring"
            ),
        ):
            bonus = guandan._guandan_ai.call(
                guandan,
                "_strategic_enemy_pass_bonus",
                state,
                "bot",
            )

        self.assertEqual(bonus, 0.0)

    def test_finished_teammate_uses_bounded_multi_candidate_scoring(self):
        state = self._make_teammate_overcalled_single_state()
        state["players"]["calvin"]["hand"] = []
        state["players"]["calvin"]["finished"] = True
        state["players"]["calvin"]["finish_rank"] = 1
        state["finish_order"] = ["calvin"]
        state["current_trick"]["combo"] = {
            "type": "pair",
            "size": 2,
            "rank_value": 20,
        }
        state["config"]["bot_heuristic_bounded_hand_threshold"] = 99
        state["config"]["bot_heuristic_single_bounded_hand_threshold"] = 99
        options = [[card_id] for card_id in range(100, 112)]

        def detailed_score(_state, _bot_id, cards, _depth):
            return {"total": -5.0 if cards is None else float(cards[0])}

        with mock.patch("game.guandan_ai._can_play_all", return_value=False), mock.patch(
            "game.guandan_ai.time.perf_counter", return_value=100.0
        ):
            with mock.patch("game.guandan_ai._list_hint_options", return_value=options):
                with mock.patch(
                    "game.guandan_ai._rank_response_options",
                    side_effect=lambda _s, _p, items: items,
                ):
                    with mock.patch(
                        "game.guandan_ai._filter_overbomb_options",
                        side_effect=lambda _s, _p, items: items,
                    ):
                        with mock.patch(
                            "game.guandan_ai._shortlist_scoring_options",
                            side_effect=lambda _s, _p, items, limit: items[:limit],
                        ):
                            with mock.patch(
                                "game.guandan_ai._quick_candidate_score",
                                side_effect=lambda _s, _p, cards: (
                                    -5.0 if cards is None else float(cards[0])
                                ),
                            ):
                                with mock.patch(
                                    "game.guandan_ai._bot_score_components",
                                    side_effect=detailed_score,
                                ) as score:
                                    guandan._bot_select_play(
                                        state,
                                        "bot",
                                        depth=3,
                                        deadline=100.3,
                                    )

        self.assertEqual(score.call_count, 3)
        meta = state["_ai_eval_cache"]["heuristic_anytime"]
        self.assertEqual(meta["evaluated"], 3)
        self.assertEqual(meta["target"], 3)
        self.assertEqual(meta["total"], 11)

    def test_high_single_big_joker_takeover_finishes_before_hard_deadline(self):
        state = self._make_high_single_big_joker_state()

        action = guandan.GuandanGame.bot_move(state, "bot")

        self.assertEqual(action.get("type"), "play")
        played = next(
            card
            for card in state["players"]["bot"]["hand"]
            if card["id"] == action["card_ids"][0]
        )
        self.assertEqual(played.get("joker"), "big")
        explain = state["bot_explain"]["bot"]
        self.assertGreaterEqual(explain["method_details"].get("heuristic_candidates_evaluated"), 3)
        self.assertEqual(explain["method_details"].get("heuristic_candidates_target"),
                         explain["method_details"].get("heuristic_candidates_total"))
        self.assertEqual(explain["method_details"].get("heuristic_candidates_total"),
                         len(guandan._list_hint_options(state, "bot")) + 1)
        self.assertEqual(explain["method"], "heuristic")
        self.assertEqual(explain["method_details"]["mcts_gate"]["reason"],
                         "large_hands_many_actions")
        self.assertFalse(explain["timing"].get("hard_deadline_reached"))
        self.assertTrue(explain["top"])

    def test_big_joker_retakes_level_single_after_enemy_overcalls_teammate(self):
        state = self._make_big_joker_after_teammate_overcall_state()
        big_joker = next(
            card
            for card in state["players"]["bot"]["hand"]
            if card.get("joker") == "big"
        )

        takeover_bonus = guandan._guandan_ai.call(
            guandan,
            "_big_joker_single_takeover_bonus",
            state,
            "bot",
            [big_joker["id"]],
        )
        action = guandan.GuandanGame.bot_move(state, "bot")

        self.assertGreater(takeover_bonus, 0.0)
        self.assertEqual(action, {"type": "play", "card_ids": [big_joker["id"]]})
        explain = state["bot_explain"]["bot"]
        self.assertEqual(explain["method"], "heuristic")
        self.assertEqual(explain["method_details"]["heuristic_search_gate"]["reason"],
                         "clear_heuristic_margin")

    def test_enemy_double_down_threat_uses_available_bomb(self):
        players = [
            {"player_id": "leader", "name": "Leader", "seat": 0, "is_bot": False},
            {"player_id": "bot", "name": "Bot 3", "seat": 1, "is_bot": True},
            {"player_id": "winner", "name": "Winner", "seat": 2, "is_bot": False},
            {"player_id": "mate", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["config"]["bot_mode"] = "heuristic"
        deck = guandan._full_deck()
        state["players"]["bot"]["hand"] = self._pick_labels(
            deck,
            [
                "♥️A", "♦️A", "♣️K", "♦️Q", "♣️J", "♦️J",
                "♠️J", "♠️10", "♥️10", "♥️10", "♠️10", "♣️6",
            ],
        )
        lead = self._pick_labels(
            deck,
            ["♠️Q", "♠️Q", "♥️Q", "♣️10", "♦️10"],
        )
        state["players"]["leader"]["hand"] = deck[:10]
        del deck[:10]
        state["players"]["winner"]["hand"] = []
        state["players"]["winner"]["finished"] = True
        state["players"]["winner"]["finish_rank"] = 1
        state["players"]["mate"]["hand"] = deck[:13]
        state["finish_order"] = ["winner"]
        state["current_trick"] = {
            "player_id": "leader",
            "cards": [card["id"] for card in lead],
            "combo": guandan._evaluate_combo(
                lead,
                state["level_rank"],
                state["config"],
            ),
        }
        state["trick_plays"] = {"leader": lead}
        state["seen_cards"] = [card["id"] for card in lead]
        state["known_card_owners"] = {}
        state["round_memories"] = []
        self._assert_consistent_card_zones(state)

        action = guandan.GuandanGame.bot_move(state, "bot")

        self.assertEqual(action.get("type"), "play")
        hand_map = {card["id"]: card for card in state["players"]["bot"]["hand"]}
        combo = guandan._evaluate_combo(
            [hand_map[card_id] for card_id in action["card_ids"]],
            state["level_rank"],
            state["config"],
        )
        self.assertEqual(combo.get("type"), "bomb")
        self.assertGreater(
            state["bot_explain"]["bot"]["chosen"]["components"].get(
                "deny_enemy_double_down",
                0.0,
            ),
            0.0,
        )

    def test_search_clone_isolated_from_root_state(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_trick"] = None
        actor = state["current_turn"]
        action = {"type": "play", "card_ids": guandan._list_hint_options(state, actor)[0]}
        original_hand_count = len(state["players"][actor]["hand"])
        original_trick_count = len(state["round_memories"][-1].get("tricks") or [])

        cloned = guandan._clone_search_state(state)
        _events, err = guandan.GuandanGame.apply_action(cloned, actor, action)

        self.assertIsNone(err)
        self.assertEqual(len(state["players"][actor]["hand"]), original_hand_count)
        self.assertIsNone(state["current_trick"])
        self.assertEqual(len(state["round_memories"][-1].get("tricks") or []), original_trick_count)
        self.assertEqual(
            len(cloned["players"][actor]["hand"]),
            original_hand_count - len(action["card_ids"]),
        )
        self.assertIs(cloned["config"], state["config"])
        self.assertIs(cloned["player_meta"], state["player_meta"])
        self.assertIsNot(cloned["players"], state["players"])
        self.assertIsNot(cloned["round_memories"][-1], state["round_memories"][-1])

    def test_heuristic_best_action_falls_back_from_illegal_response(self):
        state, low, high = self._make_single_response_state()
        with mock.patch.object(guandan, "_bot_select_play", return_value=[low["id"]]):
            action = guandan._heuristic_best_action(state, "bot", depth=3)
        self.assertEqual(action, {"type": "play", "card_ids": [high["id"]]})

    def test_bot_move_nn_mode_falls_back_from_illegal_action(self):
        state, low, high = self._make_single_response_state()
        state["config"]["bot_mode"] = "nn"
        invalid_nn_action = {"type": "play", "card_ids": [low["id"]]}
        with mock.patch.object(guandan, "_nn_pick_action", return_value=(invalid_nn_action, None, {"candidates": 1})):
            action = guandan.GuandanGame.bot_move(state, "bot")
        self.assertEqual(action, {"type": "play", "card_ids": [high["id"]]})

    def test_bot_select_play_avoids_bomb(self):
        state, big = self._make_state()
        chosen = guandan._bot_select_play(state, "bot", depth=3)
        self.assertEqual(chosen, [big["id"]])

    def test_lead_candidates_defer_early_bomb_when_strong_shapes_exist(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["current_trick"] = None
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        state["players"]["bot"]["hand"] = [
            pick_label(label)
            for label in [
                "♠️2",
                "♦️2",
                "♠️K",
                "♦️J",
                "♦️10",
                "♠️9",
                "♠️9",
                "♣️9",
                "♥️6",
                "♦️6",
                "♠️5",
                "♣️5",
                "♦️5",
                "♦️5",
                "♠️4",
                "♣️4",
                "♠️3",
                "♥️3",
            ]
        ]
        idx = 0
        for pid in ("opp", "mate", "opp2"):
            state["players"][pid]["hand"] = deck[idx : idx + 18]
            idx += 18

        actions = guandan._candidate_actions(state, "bot", 6)
        play_actions = [action for action in actions if action.get("type") == "play"]
        play_types = [self._combo_type(state, action.get("card_ids", [])) for action in play_actions]
        self.assertIn("bomb", play_types)
        self.assertNotEqual(play_types[0], "bomb")

        real_random = random.Random
        with mock.patch.object(guandan.random, "Random", side_effect=lambda *args, **kwargs: real_random(0)):
            action = guandan.GuandanGame.bot_move(state, "bot")
        self.assertEqual(action.get("type"), "play")
        self.assertNotEqual(self._combo_type(state, action.get("card_ids", [])), "bomb")

    def test_auto_low_single_response_prefers_clean_singleton_over_split_pair(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "bot3", "name": "Bot 3", "seat": 2, "is_bot": True},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot3"
        state["dealer_team"] = "A"
        state["round_number"] = 1
        state["level_rank"] = 2

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        state["players"]["bot3"]["hand"] = [
            pick_label(label)
            for label in [
                "🃏B",
                "🃏B",
                "🃏S",
                "♠️2",
                "♥️2",
                "♣️A",
                "♠️K",
                "♠️K",
                "♥️Q",
                "♣️Q",
                "♣️J",
                "♥️10",
                "♣️10",
                "♠️10",
                "♦️6",
                "♣️6",
                "♥️4",
                "♠️4",
                "♥️4",
                "♦️4",
            ]
        ]
        lead = pick_label("♣️4")
        combo = guandan._evaluate_combo([lead], state["level_rank"], state.get("config", {}))
        state["current_trick"] = {"player_id": "bot2", "cards": [lead["id"]], "combo": combo}
        state["trick_plays"] = {"bot2": [lead]}

        for pid, count in (("calvin", 16), ("bot2", 18), ("bot4", 25)):
            state["players"][pid]["hand"] = deck[:count]
            del deck[:count]

        real_random = random.Random
        with mock.patch.object(guandan.random, "Random", side_effect=lambda *args, **kwargs: real_random(0)):
            action = guandan.GuandanGame.bot_move(state, "bot3")

        self.assertEqual(action.get("type"), "play")
        hand_map = guandan._map_hand_by_id(state["players"]["bot3"]["hand"])
        chosen_cards = [hand_map[cid] for cid in action.get("card_ids", []) if cid in hand_map]
        chosen_labels = [guandan._card_label(card) for card in chosen_cards]
        chosen_combo = guandan._evaluate_combo(chosen_cards, state["level_rank"], state.get("config", {}))
        self.assertEqual(chosen_combo.get("type"), "single")
        self.assertIn(chosen_labels[0], {"♠️2", "♣️A", "♣️J"})
        self.assertEqual(
            guandan._group_fragment_penalty(
                state["players"]["bot3"]["hand"], action.get("card_ids", []), state["level_rank"], chosen_combo
            ),
            0.0,
        )
        explain = state.get("bot_explain", {}).get("bot3", {})
        # Broad searches over large hands now retain the heuristic decision.
        self.assertEqual(explain["method"], "heuristic")
        self.assertEqual(explain["method_details"]["mcts_gate"]["reason"],
                         "large_hands_many_actions")
        self.assertEqual(explain.get("chosen", {}).get("cards"), chosen_labels)

    def test_bot_move_skips_mcts_on_lead_position(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["current_trick"] = None
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        state["players"]["bot"]["hand"] = [
            pick_label(label)
            for label in ["♠️A", "♥️A", "♣️K", "♦️K", "♠️Q", "♥️Q", "♣️J", "♦️10", "♠️9", "♥️8"]
        ]
        for pid, count in (("opp", 18), ("mate", 18), ("opp2", 18)):
            state["players"][pid]["hand"] = deck[:count]
            del deck[:count]

        with mock.patch.object(guandan, "_mcts_pick_action", side_effect=AssertionError("mcts should not run on lead")):
            action = guandan.GuandanGame.bot_move(state, "bot")

        self.assertEqual(action.get("type"), "play")
        explain = state.get("bot_explain", {}).get("bot", {})
        self.assertEqual(explain.get("method"), "heuristic")

    def test_lead_with_dense_combo_hand_does_not_dump_low_single(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["current_trick"] = None
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        state["players"]["bot"]["hand"] = [
            pick_label(label)
            for label in [
                "♣️K",
                "♠️K",
                "♥️K",
                "♦️10",
                "♥️10",
                "♥️9",
                "♠️9",
                "♥️8",
                "♣️8",
                "♦️8",
                "♦️4",
                "♠️3",
                "♥️3",
                "♣️3",
            ]
        ]
        idx = 0
        for pid in ("opp", "mate", "opp2"):
            state["players"][pid]["hand"] = deck[idx : idx + 14]
            idx += 14
        # The unassigned cards are publicly out of play; discard opening
        # metadata from the unrelated random deal used only to build the state.
        state.update(
            seen_cards=[card["id"] for card in deck[idx:]],
            known_card_owners={}, visible_card_id=None, round_memories=[],
            pass_limits={}, trick_plays={}, pass_count=0,
        )
        self._assert_consistent_card_zones(state)

        action = guandan.GuandanGame.bot_move(state, "bot")
        self.assertEqual(action.get("type"), "play")

        hand_map = guandan._map_hand_by_id(state["players"]["bot"]["hand"])
        chosen_cards = [hand_map[cid] for cid in action.get("card_ids", []) if cid in hand_map]
        chosen_labels = [guandan._card_label(card) for card in chosen_cards]
        chosen_combo = guandan._evaluate_combo(chosen_cards, state["level_rank"], state.get("config", {}))

        self.assertIsNotNone(chosen_combo)
        self.assertNotEqual(chosen_combo.get("type"), "single")
        self.assertNotEqual(chosen_labels, ["♦️4"])

    def test_complete_opening_keeps_natural_house_ahead_of_wild_three_pairs(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "bot3", "name": "Bot 3", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "B"
        state["level_rank"] = 2
        state["current_turn"] = "bot4"
        state["current_trick"] = None

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        state["players"]["bot4"]["hand"] = [
            pick_label(label)
            for label in [
                "🃏S",
                "♥️2",
                "♥️A",
                "♠️K",
                "♥️K",
                "♣️K",
                "♠️Q",
                "♦️J",
                "♥️10",
                "♥️10",
                "♠️10",
                "♠️10",
                "♦️10",
                "♠️9",
                "♥️9",
                "♦️9",
                "♠️8",
                "♠️7",
                "♦️7",
                "♣️6",
                "♦️6",
                "♠️6",
                "♠️5",
                "♣️4",
                "♥️4",
                "♠️3",
                "♣️3",
            ]
        ]
        for pid in ("calvin", "bot2", "bot3"):
            state["players"][pid]["hand"] = deck[:27]
            del deck[:27]

        # Compare the complete candidate set, independent of machine speed.
        # The old two-second prefix chose 66633; complete reference scoring
        # prefers the clean 5 while still ranking 66633 above wild 334455.
        real_random = random.Random
        with (
            mock.patch.object(guandan.random, "Random", side_effect=lambda *args, **kwargs: real_random(0)),
            mock.patch.object(guandan.time, "perf_counter", return_value=0.0),
        ):
            action = guandan.GuandanGame.bot_move(state, "bot4")

        self.assertEqual(action.get("type"), "play")
        hand_map = guandan._map_hand_by_id(state["players"]["bot4"]["hand"])
        chosen_cards = [hand_map[cid] for cid in action.get("card_ids", []) if cid in hand_map]
        chosen_labels = [guandan._card_label(card) for card in chosen_cards]
        chosen_combo = guandan._evaluate_combo(chosen_cards, state["level_rank"], state.get("config", {}))

        self.assertEqual(chosen_combo.get("type"), "single")
        self.assertFalse(chosen_combo.get("uses_wild"))
        self.assertEqual(chosen_labels, ["♠️5"])
        details = state["bot_explain"]["bot4"]["method_details"]
        self.assertEqual(details["heuristic_stop_reason"], "candidates_exhausted")
        self.assertEqual(details["heuristic_candidates_evaluated"], details["heuristic_candidates_total"])

        def ids_for(labels):
            ids = []
            used = set()
            for label in labels:
                for card in state["players"]["bot4"]["hand"]:
                    if card["id"] in used:
                        continue
                    if guandan._card_label(card) == label:
                        ids.append(card["id"])
                        used.add(card["id"])
                        break
            return ids

        three_components = guandan._bot_score_components(
            state,
            "bot4",
            ids_for(["♣️6", "♦️6", "♠️6"]),
            depth=2,
        )
        self.assertNotIn("lead_low_pair_carry", three_components)

        natural_full_house = ids_for(["♣️6", "♦️6", "♠️6", "♠️3", "♣️3"])
        wild_three_pairs = ids_for(["♠️3", "♣️3", "♣️4", "♥️4", "♠️5", "♥️2"])
        self.assertGreater(
            guandan._lead_option_score(state, "bot4", natural_full_house),
            guandan._lead_option_score(state, "bot4", wild_three_pairs),
        )

    def test_opening_three_pairs_preserves_control_pair_when_full_house_exists(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "B"
        state["level_rank"] = 2
        state["current_turn"] = "bot4"
        state["current_trick"] = None
        state["config"]["bot_mode"] = "heuristic"

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        bot4_hand = [
            pick_label(label)
            for label in [
                "🃏B",
                "♣️2",
                "♦️2",
                "♦️A",
                "♠️K",
                "♠️K",
                "♣️K",
                "♣️Q",
                "♦️Q",
                "♠️J",
                "♠️J",
                "♥️J",
                "♣️10",
                "♦️10",
                "♦️9",
                "♣️9",
                "♥️9",
                "♦️7",
                "♣️6",
                "♠️6",
                "♣️5",
                "♦️5",
                "♥️5",
                "♦️4",
                "♥️4",
                "♦️3",
                "♣️3",
            ]
        ]
        state["players"]["bot4"]["hand"] = bot4_hand
        for pid in ("calvin", "bot2", "zhu"):
            state["players"][pid]["hand"] = deck[:27]
            del deck[:27]

        def ids_for(labels):
            ids = []
            used = set()
            for label in labels:
                for card in bot4_hand:
                    if card["id"] in used:
                        continue
                    if guandan._card_label(card) == label:
                        ids.append(card["id"])
                        used.add(card["id"])
                        break
            return ids

        three_pairs = ids_for(["♣️2", "♦️2", "♦️3", "♣️3", "♦️4", "♥️4"])
        full_house = ids_for(["♦️9", "♣️9", "♥️9", "♣️10", "♦️10"])

        three_pairs_components = guandan._bot_score_components(state, "bot4", three_pairs, depth=2)
        self.assertLess(three_pairs_components.get("preserve_lighter_shape", 0.0), 0.0)
        self.assertLessEqual(three_pairs_components.get("lead_hold", 0.0), -9.0)
        self.assertGreater(
            guandan._bot_score_play(state, "bot4", full_house, depth=2),
            guandan._bot_score_play(state, "bot4", three_pairs, depth=2),
        )

    def test_opening_full_house_penalizes_consuming_premium_groups_over_three(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "B"
        state["level_rank"] = 2
        state["current_turn"] = "bot4"
        state["current_trick"] = None
        state["config"]["bot_mode"] = "heuristic"

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        bot4_hand = [
            pick_label(label)
            for label in [
                "🃏B",
                "♣️2",
                "♦️2",
                "♦️A",
                "♠️K",
                "♠️K",
                "♣️K",
                "♣️Q",
                "♦️Q",
                "♠️J",
                "♠️J",
                "♥️J",
                "♣️10",
                "♦️10",
                "♦️9",
                "♣️9",
                "♥️9",
                "♦️7",
                "♣️6",
                "♠️6",
                "♣️5",
                "♦️5",
                "♥️5",
                "♦️4",
                "♥️4",
                "♦️3",
                "♣️3",
            ]
        ]
        state["players"]["bot4"]["hand"] = bot4_hand
        for pid in ("calvin", "bot2", "zhu"):
            state["players"][pid]["hand"] = deck[:27]
            del deck[:27]

        def ids_for(labels):
            ids = []
            used = set()
            for label in labels:
                for card in bot4_hand:
                    if card["id"] in used:
                        continue
                    if guandan._card_label(card) == label:
                        ids.append(card["id"])
                        used.add(card["id"])
                        break
            return ids

        premium_full_house = ids_for(["♠️K", "♠️K", "♣️K", "♣️Q", "♦️Q"])
        premium_three = ids_for(["♠️K", "♠️K", "♣️K"])

        full_house_components = guandan._bot_score_components(state, "bot4", premium_full_house, depth=2)
        self.assertLess(full_house_components.get("preserve_lighter_shape", 0.0), 0.0)
        self.assertGreater(
            guandan._bot_score_play(state, "bot4", premium_three, depth=2),
            guandan._bot_score_play(state, "bot4", premium_full_house, depth=2),
        )

    def test_followup_lead_avoids_wild_full_house_and_keeps_opening_clean(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["current_trick"] = None
        state["level_rank"] = 2

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        hand = [
            pick_label(label)
            for label in [
                "🃏S",
                "♥️2",
                "♥️A",
                "♠️K",
                "♥️K",
                "♣️K",
                "♠️Q",
                "♦️J",
                "♥️10",
                "♥️10",
                "♠️10",
                "♠️10",
                "♦️10",
                "♠️9",
                "♥️9",
                "♦️9",
                "♠️8",
                "♠️7",
                "♦️7",
                "♣️6",
                "♦️6",
                "♠️6",
                "♠️5",
                "♣️4",
                "♥️4",
                "♠️3",
                "♣️3",
            ]
        ]
        remove_labels = ["♣️6", "♦️6", "♠️6", "♠️3", "♣️3"]
        remove_ids = []
        used = set()
        for label in remove_labels:
            for card in hand:
                if card["id"] in used:
                    continue
                if guandan._card_label(card) == label:
                    remove_ids.append(card["id"])
                    used.add(card["id"])
                    break
        remaining = guandan._remove_cards(hand, remove_ids)
        state["players"]["bot"]["hand"] = remaining

        chosen = guandan._choose_lead_play(remaining, state["level_rank"], state.get("config", {}), state, "bot")
        hand_map = guandan._map_hand_by_id(remaining)
        chosen_cards = [hand_map[cid] for cid in chosen if cid in hand_map]
        chosen_labels = [guandan._card_label(card) for card in chosen_cards]
        chosen_combo = guandan._evaluate_combo(chosen_cards, state["level_rank"], state.get("config", {}))

        self.assertIn(chosen_combo.get("type"), ("single", "pair", "full_house"))
        self.assertFalse(chosen_combo.get("uses_wild"))
        self.assertNotIn("♥️2", chosen_labels)

    def test_lead_teammate_support_bonus_prefers_low_clean_single_over_high_control(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["current_trick"] = None
        state["level_rank"] = 2

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        bot_hand = [
            pick_label(label)
            for label in ["♠️4", "♠️A", "♥️A", "♠️K", "♥️Q", "♣️Q", "♦️9", "♣️9"]
        ]
        mate_hand = [
            pick_label(label)
            for label in ["♠️6", "♥️6", "♣️6", "♠️7", "♥️7", "♣️7"]
        ]
        opp_hand = [pick_label(label) for label in ["♠️3", "♥️5", "♣️8", "♦️10", "♣️J", "♦️K", "♠️9", "♥️J"]]
        opp2_hand = [pick_label(label) for label in ["♥️3", "♣️5", "♦️8", "♣️10", "♥️J", "♣️K", "♦️9", "♠️J"]]
        state["players"]["bot"]["hand"] = bot_hand
        state["players"]["mate"]["hand"] = mate_hand
        state["players"]["opp"]["hand"] = opp_hand
        state["players"]["opp2"]["hand"] = opp2_hand
        # This tactical comparison assumes the shown teammate steel plate and
        # opponent shapes. Such concrete hidden hands belong to a sampled
        # search world; root scoring must infer them from public information.
        state["_ai_sampled_world"] = True

        low_single = [next(card["id"] for card in bot_hand if guandan._card_label(card) == "♠️4")]
        high_single = [next(card["id"] for card in bot_hand if guandan._card_label(card) == "♠️A")]
        low_combo = guandan._evaluate_combo([next(card for card in bot_hand if guandan._card_label(card) == "♠️4")], 2, {})
        high_combo = guandan._evaluate_combo([next(card for card in bot_hand if guandan._card_label(card) == "♠️A")], 2, {})

        self.assertGreater(
            guandan._lead_teammate_support_bonus(state, "bot", low_single, low_combo),
            guandan._lead_teammate_support_bonus(state, "bot", high_single, high_combo),
        )

    def test_teammate_history_support_prefers_pair_lane_after_public_pair_three_plays(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["current_trick"] = None
        state["level_rank"] = 2

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        bot_hand = [pick_label(label) for label in ["♠️4", "♠️5", "♥️5", "♣️K", "♦️Q", "♣️9", "♦️8"]]
        state["players"]["bot"]["hand"] = bot_hand
        state["players"]["mate"]["hand"] = [pick_label(label) for label in ["♠️7", "♥️7", "♣️7", "♠️8", "♥️8"]]
        state["players"]["opp"]["hand"] = [pick_label(label) for label in ["♣️3", "♦️4", "♠️6", "♥️9", "♣️J", "♦️K", "♣️A", "♠️10"]]
        state["players"]["opp2"]["hand"] = [pick_label(label) for label in ["♥️3", "♣️4", "♦️6", "♣️8", "♥️10", "♠️J", "♥️Q", "♦️A"]]
        state["round_memories"] = [
            {
                "round_number": 1,
                "tricks": [
                    {
                        "actions": [
                            {
                                "player_id": "mate",
                                "type": "play",
                                "combo_type": "pair",
                                "cards": [
                                    {"label": "♠️9", "rank": 9, "suit": "spades", "joker": None, "is_wild": False},
                                    {"label": "♥️9", "rank": 9, "suit": "hearts", "joker": None, "is_wild": False},
                                ],
                                "hand_count_after": 8,
                            },
                            {
                                "player_id": "mate",
                                "type": "play",
                                "combo_type": "three",
                                "cards": [
                                    {"label": "♠️7", "rank": 7, "suit": "spades", "joker": None, "is_wild": False},
                                    {"label": "♥️7", "rank": 7, "suit": "hearts", "joker": None, "is_wild": False},
                                    {"label": "♣️7", "rank": 7, "suit": "clubs", "joker": None, "is_wild": False},
                                ],
                                "hand_count_after": 5,
                            },
                        ]
                    }
                ],
            }
        ]

        low_single = [next(card["id"] for card in bot_hand if guandan._card_label(card) == "♠️4")]
        low_pair = [card["id"] for card in bot_hand if guandan._card_label(card) in ("♠️5", "♥️5")]
        low_single_combo = guandan._evaluate_combo([next(card for card in bot_hand if guandan._card_label(card) == "♠️4")], 2, {})
        low_pair_combo = guandan._evaluate_combo([card for card in bot_hand if guandan._card_label(card) in ("♠️5", "♥️5")], 2, {})

        with mock.patch.object(guandan_ai, "_public_finish_turn_panels",
                               return_value=[{"mate": 1.0, "opp": 4.0, "opp2": 4.0}]):
            self.assertGreater(
                guandan._lead_teammate_support_bonus(state, "bot", low_pair, low_pair_combo),
                guandan._lead_teammate_support_bonus(state, "bot", low_single, low_single_combo),
            )
        with mock.patch.object(guandan_ai, "_public_finish_turn_panels",
                               return_value=[{"mate": 5.0, "opp": 1.0, "opp2": 1.0}]):
            self.assertEqual(guandan._lead_teammate_support_bonus(state, "bot", low_pair, low_pair_combo), 0.0)

    def test_teammate_history_support_prefers_single_lane_after_public_single_plays(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["current_trick"] = None
        state["level_rank"] = 2

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        bot_hand = [pick_label(label) for label in ["♠️4", "♠️5", "♥️5", "♣️K", "♦️Q", "♣️9", "♦️8"]]
        state["players"]["bot"]["hand"] = bot_hand
        state["players"]["mate"]["hand"] = [pick_label(label) for label in ["♠️A", "♥️A", "♣️A", "♠️K", "♥️K"]]
        state["players"]["opp"]["hand"] = [pick_label(label) for label in ["♣️3", "♦️4", "♠️6", "♥️9", "♣️10", "♦️J", "♣️Q", "♠️10"]]
        state["players"]["opp2"]["hand"] = [pick_label(label) for label in ["♥️3", "♣️6", "♦️7", "♣️8", "♥️10", "♠️J", "♥️Q", "♦️J"]]
        # Replacing the deal also invalidates its random visible-card owner.
        state["visible_card_id"] = None
        state["known_card_owners"] = {}
        state["round_memories"] = [
            {
                "round_number": 1,
                "tricks": [
                    {
                        "actions": [
                            {
                                "player_id": "mate",
                                "type": "play",
                                "combo_type": "single",
                                "cards": [
                                    {"label": "♠️4", "rank": 4, "suit": "spades", "joker": None, "is_wild": False}
                                ],
                                "hand_count_after": 8,
                            },
                            {
                                "player_id": "mate",
                                "type": "play",
                                "combo_type": "single",
                                "cards": [
                                    {"label": "♠️A", "rank": 14, "suit": "spades", "joker": None, "is_wild": False}
                                ],
                                "hand_count_after": 6,
                            },
                        ]
                    }
                ],
            }
        ]

        low_single = [next(card["id"] for card in bot_hand if guandan._card_label(card) == "♠️4")]
        low_pair = [card["id"] for card in bot_hand if guandan._card_label(card) in ("♠️5", "♥️5")]
        low_single_combo = guandan._evaluate_combo([next(card for card in bot_hand if guandan._card_label(card) == "♠️4")], 2, {})
        low_pair_combo = guandan._evaluate_combo([card for card in bot_hand if guandan._card_label(card) in ("♠️5", "♥️5")], 2, {})

        self.assertGreater(
            guandan._lead_teammate_support_bonus(state, "bot", low_single, low_single_combo),
            guandan._lead_teammate_support_bonus(state, "bot", low_pair, low_pair_combo),
        )

    def test_opening_prefers_low_natural_pair_over_wild_full_house_when_all_hands_are_deep(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "bot3", "name": "Bot 3", "seat": 2, "is_bot": True},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot3"
        state["current_trick"] = None
        state["config"]["bot_mode"] = "heuristic"

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        hand = [
            pick_label(label)
            for label in [
                "♠️2", "♠️2", "♣️2", "♥️2", "♣️A", "♥️K", "♠️K", "♥️Q", "♠️Q", "♣️10", "♦️10",
                "♥️9", "♥️9", "♥️8", "♣️7", "♠️6", "♣️6", "♦️5", "♥️5", "♠️4", "♣️4", "♣️4", "♠️4",
                "♠️3", "♦️3", "♣️3", "♦️3",
            ]
        ]
        state["players"]["bot3"]["hand"] = hand
        for pid in ("calvin", "bot2", "bot4"):
            state["players"][pid]["hand"] = deck[:27]
            del deck[:27]

        real_random = random.Random
        with mock.patch.object(guandan.random, "Random", side_effect=lambda *args, **kwargs: real_random(0)):
            action = guandan.GuandanGame.bot_move(state, "bot3")

        self.assertEqual(action.get("type"), "play")
        hand_map = guandan._map_hand_by_id(state["players"]["bot3"]["hand"])
        chosen_cards = [hand_map[cid] for cid in action.get("card_ids", []) if cid in hand_map]
        chosen_labels = [guandan._card_label(card) for card in chosen_cards]
        chosen_combo = guandan._evaluate_combo(chosen_cards, state["level_rank"], state.get("config", {}))
        self.assertIn(
            (chosen_combo.get("type"), chosen_labels),
            (
                ("pair", ["♦️5", "♥️5"]),
                ("single", ["♣️7"]),
            ),
        )

    def test_opening_avoids_big_full_house_when_large_hand_is_already_structured(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "bot3", "name": "Bot 3", "seat": 2, "is_bot": True},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot3"
        state["current_trick"] = None
        state["config"]["bot_mode"] = "heuristic"

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        state["players"]["bot3"]["hand"] = [
            pick_label(label)
            for label in [
                "♦️2", "♣️2", "♠️2", "♥️2", "♠️A", "♦️A", "♦️A", "♣️K", "♦️K", "♠️K", "♦️K",
                "♠️Q", "♦️Q", "♣️J", "♦️J", "♣️10", "♠️9", "♣️7", "♦️6", "♠️6", "♥️6", "♦️6",
                "♦️5", "♣️4", "♥️4", "♣️3", "♦️3",
            ]
        ]
        for pid in ("calvin", "bot2", "bot4"):
            state["players"][pid]["hand"] = deck[:27]
            del deck[:27]

        real_random = random.Random
        with mock.patch.object(guandan.random, "Random", side_effect=lambda *args, **kwargs: real_random(0)):
            action = guandan.GuandanGame.bot_move(state, "bot3")

        self.assertEqual(action.get("type"), "play")
        hand_map = guandan._map_hand_by_id(state["players"]["bot3"]["hand"])
        chosen_cards = [hand_map[cid] for cid in action.get("card_ids", []) if cid in hand_map]
        chosen_labels = [guandan._card_label(card) for card in chosen_cards]
        chosen_combo = guandan._evaluate_combo(chosen_cards, state["level_rank"], state.get("config", {}))
        self.assertIn(chosen_combo.get("type"), ("pair", "single"))
        self.assertIn(chosen_labels, (["♣️3", "♦️3"], ["♦️5"]))

    def test_opening_avoids_low_full_house_when_it_lacks_real_retake(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "bot3", "name": "Bot 3", "seat": 2, "is_bot": True},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "B"
        state["level_rank"] = 2
        state["current_turn"] = "bot2"
        state["current_trick"] = None
        state["config"]["bot_mode"] = "heuristic"

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        state["players"]["bot2"]["hand"] = [
            pick_label(label)
            for label in [
                "🃏B", "🃏S", "♥️2", "♥️2", "♦️A", "♥️K", "♣️K",
                "♥️Q", "♣️Q", "♠️Q", "♦️Q",
                "♠️J", "♠️J",
                "♠️10", "♠️10",
                "♣️9",
                "♦️8", "♦️8",
                "♣️7", "♣️7",
                "♦️6", "♦️5",
                "♠️4", "♥️4", "♣️4",
                "♦️3", "♥️3",
            ]
        ]
        for pid in ("calvin", "bot3", "bot4"):
            state["players"][pid]["hand"] = deck[:27]
            del deck[:27]

        action = guandan.GuandanGame.bot_move(state, "bot2")

        self.assertEqual(action.get("type"), "play")
        hand_map = guandan._map_hand_by_id(state["players"]["bot2"]["hand"])
        chosen_cards = [hand_map[cid] for cid in action.get("card_ids", []) if cid in hand_map]
        chosen_labels = [guandan._card_label(card) for card in chosen_cards]
        chosen_combo = guandan._evaluate_combo(chosen_cards, state["level_rank"], state.get("config", {}))

        self.assertIsNotNone(chosen_combo)
        self.assertNotEqual(chosen_combo.get("type"), "full_house")
        self.assertNotEqual(chosen_labels, ["♠️4", "♥️4", "♣️4", "♦️3", "♥️3"])

    def test_opening_prefers_small_pair_over_big_full_house_in_control_heavy_hand(self):
        players = [
            {"player_id": "c", "name": "c", "seat": 0, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "B"
        state["level_rank"] = 2
        state["current_turn"] = "bot3"
        state["current_trick"] = None
        state["config"]["bot_mode"] = "heuristic"

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        state["players"]["bot3"]["hand"] = [
            pick_label(label)
            for label in [
                "🃏B", "🃏S", "♣️2", "♣️2", "♠️2", "♣️A", "♦️A", "♣️K", "♠️K", "♠️K",
                "♣️Q", "♦️Q", "♣️Q", "♦️Q", "♠️J", "♠️J", "♣️8", "♥️8", "♦️8", "♦️8",
                "♣️7", "♠️7", "♣️6", "♥️5", "♣️4", "♠️4", "♦️3",
            ]
        ]
        for pid in ("c", "zhu", "bot4"):
            state["players"][pid]["hand"] = deck[:27]
            del deck[:27]

        real_random = random.Random
        # This checks strategy, not which finalist fits a wall-clock prefix.
        # Deadline scheduling has its own controlled-clock regression tests.
        with (
            mock.patch.object(guandan.random, "Random", side_effect=lambda *args, **kwargs: real_random(0)),
            mock.patch.object(guandan.time, "perf_counter", return_value=0.0),
        ):
            action = guandan.GuandanGame.bot_move(state, "bot3")

        self.assertEqual(action.get("type"), "play")
        hand_map = guandan._map_hand_by_id(state["players"]["bot3"]["hand"])
        chosen_cards = [hand_map[cid] for cid in action.get("card_ids", []) if cid in hand_map]
        chosen_labels = [guandan._card_label(card) for card in chosen_cards]
        chosen_combo = guandan._evaluate_combo(chosen_cards, state["level_rank"], state.get("config", {}))

        self.assertIn(
            (chosen_combo.get("type"), chosen_labels),
            (
                ("pair", ["♣️4", "♠️4"]),
                ("pair", ["♣️7", "♠️7"]),
                ("single", ["♦️3"]),
            ),
        )
        self.assertNotEqual(chosen_labels, ["♣️K", "♠️K", "♠️K", "♣️A", "♦️A"])

    def test_opening_small_pair_choice_is_stable_under_hidden_hand_shuffle(self):
        players = [
            {"player_id": "c", "name": "c", "seat": 0, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "B"
        state["level_rank"] = 2
        state["current_turn"] = "bot3"
        state["current_trick"] = None
        state["config"]["bot_mode"] = "heuristic"

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        bot_hand = [
            pick_label(label)
            for label in [
                "🃏B", "🃏S", "♣️2", "♣️2", "♠️2", "♣️A", "♦️A", "♣️K", "♠️K", "♠️K",
                "♣️Q", "♦️Q", "♣️Q", "♦️Q", "♠️J", "♠️J", "♣️8", "♥️8", "♦️8", "♦️8",
                "♣️7", "♠️7", "♣️6", "♥️5", "♣️4", "♠️4", "♦️3",
            ]
        ]
        state["players"]["bot3"]["hand"] = bot_hand

        shuffled = list(deck)
        random.Random(0).shuffle(shuffled)
        state["players"]["c"]["hand"] = shuffled[:27]
        state["players"]["zhu"]["hand"] = shuffled[27:54]
        state["players"]["bot4"]["hand"] = shuffled[54:81]

        real_random = random.Random
        with mock.patch.object(guandan.random, "Random", side_effect=lambda *args, **kwargs: real_random(0)):
            action = guandan.GuandanGame.bot_move(state, "bot3")

        self.assertEqual(action.get("type"), "play")
        hand_map = guandan._map_hand_by_id(bot_hand)
        chosen_cards = [hand_map[cid] for cid in action.get("card_ids", []) if cid in hand_map]
        chosen_labels = [guandan._card_label(card) for card in chosen_cards]
        chosen_combo = guandan._evaluate_combo(chosen_cards, state["level_rank"], state.get("config", {}))

        self.assertIn(
            (chosen_combo.get("type"), chosen_labels),
            (
                ("pair", ["♣️4", "♠️4"]),
                ("pair", ["♣️7", "♠️7"]),
                ("single", ["♦️3"]),
            ),
        )

    def test_bot_move_rejects_bad_mcts_override_when_heuristic_structure_is_better(self):
        state, big = self._make_state()
        state["config"]["bot_endgame_threshold"] = 0
        bomb_cards = [card for card in state["players"]["bot"]["hand"] if card.get("rank") == 9][:4]
        bad_action = {"type": "play", "card_ids": [card["id"] for card in bomb_cards]}
        bad_scores = [
            (
                bad_action,
                99.0,
                4,
                {"avg": 99.0, "adjusted": 99.0, "std": 0.0, "win_rate": 1.0, "min": 99.0, "max": 99.0},
            )
        ]

        with mock.patch.object(guandan, "_mcts_pick_action", return_value=(bad_action, bad_scores)):
            action = guandan.GuandanGame.bot_move(state, "bot")

        self.assertEqual(action.get("type"), "play")
        self.assertEqual(action.get("card_ids"), [big["id"]])
        explain = state.get("bot_explain", {}).get("bot", {})
        self.assertEqual(explain.get("method"), "heuristic")
        self.assertEqual(explain.get("chosen", {}).get("cards"), [guandan._card_label(big)])

    def test_bot_move_ignores_zero_sample_mcts_override(self):
        state, big = self._make_state()
        state["config"]["bot_endgame_threshold"] = 0
        fake_scores = [
            (
                {"type": "pass"},
                99.0,
                0,
                {
                    "avg": 99.0,
                    "adjusted": 99.0,
                    "std": 0.0,
                    "win_rate": 0.0,
                    "min": 99.0,
                    "max": 99.0,
                    "heuristic": 99.0,
                    "heuristic_norm": 0.0,
                    "depth": 0,
                    "tree_ply": 0,
                    "reply_width": 1,
                },
            )
        ]

        with mock.patch.object(guandan, "_mcts_pick_action", return_value=({"type": "pass"}, fake_scores)):
            action = guandan.GuandanGame.bot_move(state, "bot")

        self.assertEqual(action.get("type"), "play")
        self.assertEqual(action.get("card_ids"), [big["id"]])
        explain = state.get("bot_explain", {}).get("bot", {})
        self.assertEqual(explain.get("method"), "heuristic")

    def test_bot_move_records_explain_history_and_public_view_exposes_it(self):
        state, big = self._make_state()
        state["config"]["bot_mode"] = "heuristic"

        action = guandan.GuandanGame.bot_move(state, "bot")

        self.assertEqual(action, {"type": "play", "card_ids": [big["id"]]})
        history = state.get("bot_explain_history", {}).get("bot", [])
        self.assertEqual(len(history), 1)
        self.assertEqual(history[0].get("round_number"), state.get("round_number"))
        self.assertEqual(history[0].get("action_type"), "play")
        self.assertEqual(history[0].get("card_ids"), [big["id"]])
        self.assertEqual(history[0].get("explain", {}).get("chosen", {}).get("cards"), ["🃏B"])
        timing = history[0].get("explain", {}).get("timing", {})
        self.assertEqual(timing.get("budget_ms"), 6000.0)
        self.assertEqual(timing.get("hard_budget_ms"), 6000.0)
        self.assertIsInstance(timing.get("total_ms"), float)
        self.assertGreaterEqual(timing.get("total_ms"), 0.0)
        self.assertIn("heuristic", timing.get("stages_ms", {}))
        self.assertIn("finalize", timing.get("stages_ms", {}))
        self.assertFalse(timing.get("fallback_used"))

        view = guandan.GuandanGame.get_public_view(state, "bot")
        public_history = view.get("bot_explain_history", {}).get("bot", [])
        self.assertEqual(len(public_history), 1)
        self.assertEqual(public_history[0].get("action_type"), "play")
        self.assertEqual(public_history[0].get("explain", {}).get("chosen", {}).get("cards"), ["🃏B"])
        self.assertEqual(
            public_history[0].get("explain", {}).get("timing", {}).get("total_ms"),
            timing.get("total_ms"),
        )

    def test_bot_explain_marks_deadline_fallback_from_detailed_heuristic(self):
        state, big = self._make_state()
        state["config"]["bot_mode"] = "heuristic"
        heuristic_action = {"type": "play", "card_ids": [big["id"]]}

        def deadline_limited_heuristic(current, _bot_id, _depth, deadline=None):
            self.assertIsNotNone(deadline)
            current.setdefault("_ai_eval_cache", {})["heuristic_anytime"] = {
                "evaluated": 0,
                "target": 5,
                "minimum": 3,
                "total": 5,
                "interrupted": True,
                "stop_reason": "hard_deadline",
                "deadline_limited": True,
                "soft_deadline_reached": True,
                "hard_deadline_reached": True,
                "candidate_ms": [],
            }
            return heuristic_action

        with mock.patch.object(guandan, "_heuristic_best_action", side_effect=deadline_limited_heuristic):
            action = guandan.GuandanGame.bot_move(state, "bot")

        self.assertEqual(action, heuristic_action)
        explain = state.get("bot_explain", {}).get("bot", {})
        timing = explain.get("timing", {})
        self.assertTrue(timing.get("deadline_limited"))
        self.assertTrue(timing.get("fallback_used"))
        self.assertEqual(len(timing.get("fallback_events", [])), 1)
        event = timing["fallback_events"][0]
        self.assertEqual(event.get("stage"), "heuristic")
        self.assertEqual(event.get("to"), "quick heuristic incumbent")
        self.assertEqual(
            explain.get("method_details", {}).get("heuristic_stop_reason"),
            "hard_deadline",
        )

    def test_mcts_explain_includes_mcts_score(self):
        state, big = self._make_state()
        action = {"type": "play", "card_ids": [big["id"]]}
        method_scores = [
            (
                action,
                1.25,
                5,
                {"avg": 1.25, "adjusted": 1.1, "std": 0.5, "win_rate": 0.6, "min": 0.2, "max": 2.0},
            )
        ]
        explain = guandan._build_bot_explain(
            state,
            "bot",
            [big["id"]],
            "mcts",
            depth=3,
            method_scores=method_scores,
            method_meta={"sims_per_action": 5, "depth": 3, "candidates": 1},
        )
        self.assertEqual(explain.get("score_model"), "mcts")
        self.assertIn("mcts_avg", explain.get("chosen", {}).get("components", {}))
        self.assertAlmostEqual(explain["chosen"]["components"]["mcts_avg"], 1.25)
        self.assertIn("mcts_adjusted", explain.get("chosen", {}).get("components", {}))
        self.assertAlmostEqual(explain["chosen"]["components"]["mcts_adjusted"], 1.1)
        self.assertIn("mcts_win_rate", explain.get("chosen", {}).get("components", {}))
        self.assertIn("hand", explain)
        self.assertNotIn("🃏B", explain.get("hand", []))
        self.assertIn("hand_before", explain)
        self.assertIn("🃏B", explain.get("hand_before", []))
        self.assertEqual(explain.get("decision", {}).get("current_turn"), "bot")
        self.assertEqual(explain.get("decision", {}).get("phase"), "playing")
        self.assertEqual(explain.get("decision", {}).get("level_rank"), state["level_rank"])

    def test_nn_explain_includes_nn_scores(self):
        state, big = self._make_state()
        action = {"type": "play", "card_ids": [big["id"]]}
        method_scores = [
            (
                action,
                2.5,
                0,
                {"logit": 2.5, "policy_prob": 0.8, "state_value": 0.35},
            )
        ]

        explain = guandan._build_bot_explain(
            state,
            "bot",
            [big["id"]],
            "nn",
            depth=3,
            method_scores=method_scores,
            method_meta={"candidates": 1, "checkpoint": "guandan_nn.pt"},
        )

        self.assertEqual(explain.get("score_model"), "nn")
        self.assertAlmostEqual(explain["chosen"]["components"]["nn_logit"], 2.5)
        self.assertAlmostEqual(explain["chosen"]["components"]["nn_policy_prob"], 0.8)
        self.assertAlmostEqual(explain["chosen"]["components"]["nn_state_value"], 0.35)

    def test_bot_move_uses_nn_mode_when_configured(self):
        state, big = self._make_state()
        state["config"]["bot_mode"] = "nn"
        nn_action = {"type": "play", "card_ids": [big["id"]]}
        nn_scores = [
            (
                nn_action,
                1.75,
                0,
                {"logit": 1.75, "policy_prob": 0.9, "state_value": 0.2},
            )
        ]

        with mock.patch.object(guandan, "_nn_pick_action", return_value=(nn_action, nn_scores, {"candidates": 1})):
            with mock.patch.object(guandan, "_mcts_pick_action", side_effect=AssertionError("mcts should not run in nn mode")):
                with mock.patch.object(guandan, "_minimax_pick_action", side_effect=AssertionError("minimax should not run in nn mode")):
                    action = guandan.GuandanGame.bot_move(state, "bot")

        self.assertEqual(action, nn_action)
        explain = state.get("bot_explain", {}).get("bot", {})
        self.assertEqual(explain.get("method"), "nn")
        self.assertEqual(explain.get("score_model"), "nn")
        self.assertEqual(explain.get("chosen", {}).get("cards"), [guandan._card_label(big)])

    def test_bot_move_nn_mode_falls_back_to_heuristic(self):
        state, big = self._make_state()
        state["config"]["bot_mode"] = "nn"
        heuristic_action = {"type": "play", "card_ids": [big["id"]]}

        with mock.patch.object(guandan, "_nn_pick_action", return_value=(None, None, {"error": "missing checkpoint"})):
            with mock.patch.object(guandan, "_heuristic_best_action", return_value=heuristic_action):
                with mock.patch.object(guandan, "_mcts_pick_action", side_effect=AssertionError("mcts should not run in nn fallback")):
                    with mock.patch.object(guandan, "_minimax_pick_action", side_effect=AssertionError("minimax should not run in nn fallback")):
                        action = guandan.GuandanGame.bot_move(state, "bot")

        self.assertEqual(action, heuristic_action)
        explain = state.get("bot_explain", {}).get("bot", {})
        self.assertEqual(explain.get("method"), "heuristic")

    def test_bot_move_heuristic_mode_skips_search(self):
        state, big = self._make_state()
        state["config"]["bot_mode"] = "heuristic"
        heuristic_action = {"type": "play", "card_ids": [big["id"]]}
        state["config"]["bot_endgame_threshold"] = 99

        with mock.patch.object(guandan, "_heuristic_best_action", return_value=heuristic_action):
            with mock.patch.object(guandan, "_mcts_pick_action", side_effect=AssertionError("mcts should not run in heuristic mode")):
                with mock.patch.object(guandan, "_minimax_pick_action", side_effect=AssertionError("minimax should not run in heuristic mode")):
                    action = guandan.GuandanGame.bot_move(state, "bot")

        self.assertEqual(action, heuristic_action)
        explain = state.get("bot_explain", {}).get("bot", {})
        self.assertEqual(explain.get("method"), "heuristic")

    def test_mcts_pick_action_uses_risk_adjusted_score(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"

        action_a = {"type": "play", "card_ids": [11]}
        action_b = {"type": "play", "card_ids": [22]}
        values = {
            (11,): [10.0, 10.0, 10.0, -10.0],
            (22,): [4.0, 4.0, 4.0, 4.0],
        }
        counters = {(11,): 0, (22,): 0}

        # Isolate risk adjustment at one depth; iterative layers deliberately
        # keep separate sample populations.
        budget_patch = mock.patch.object(guandan, "_mcts_budget", return_value=(8, 0, 0, 2))
        budget_patch.start()
        self.addCleanup(budget_patch.stop)

        def fake_apply_action(target_state, _player_id, action):
            target_state["branch"] = tuple(action.get("card_ids", []))
            return [], None

        def fake_tree_value(target_state, _bot_id, _ply, _width, _rollout_depth, alpha=-1e9, beta=1e9):
            del alpha, beta
            branch = target_state["branch"]
            idx = counters[branch]
            counters[branch] += 1
            return values[branch][idx]

        with mock.patch.object(guandan, "_candidate_actions", return_value=[action_a, action_b]):
            with mock.patch.object(guandan, "_filter_overbomb_actions", side_effect=lambda _s, _p, acts: acts):
                with mock.patch.object(guandan, "_mcts_root_heuristic_value", return_value=0.0):
                    with mock.patch.object(guandan, "_determinize_state", side_effect=lambda s, _p, _r, *_args: {}):
                        with mock.patch.object(guandan.GuandanGame, "apply_action", side_effect=fake_apply_action):
                            with mock.patch.object(guandan, "_mcts_reply_tree_value", side_effect=fake_tree_value):
                                picked, scored = guandan._mcts_pick_action(
                                    state,
                                    "bot",
                                    sims=8,
                                    depth=4,
                                    width=2,
                                    tree_ply=2,
                                    reply_width=2,
                                    risk_lambda=0.35,
                                )

        self.assertEqual(picked, action_b)
        stats = {tuple(item[0]["card_ids"]): item[3] for item in scored}
        self.assertGreater(stats[(11,)]["avg"], stats[(22,)]["avg"])
        self.assertLess(stats[(11,)]["adjusted"], stats[(22,)]["adjusted"])

    def test_mcts_single_candidate_short_circuits_rollout(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        only_action = {"type": "play", "card_ids": [11]}

        with mock.patch.object(guandan, "_candidate_actions", return_value=[only_action]):
            with mock.patch.object(guandan, "_filter_overbomb_actions", side_effect=lambda _s, _p, acts: acts):
                with mock.patch.object(guandan, "_mcts_root_heuristic_value", return_value=3.5):
                    with mock.patch.object(guandan, "_mcts_reply_tree_value") as reply_tree:
                        picked, scored = guandan._mcts_pick_action(
                            state,
                            "bot",
                            sims=80,
                            depth=8,
                            width=4,
                            tree_ply=2,
                            reply_width=2,
                            risk_lambda=0.28,
                        )

        self.assertEqual(picked, only_action)
        self.assertEqual(scored[0][2], 0)
        self.assertEqual(scored[0][3]["depth"], 0)
        reply_tree.assert_not_called()

    def test_mcts_past_deadline_returns_heuristic_without_rollout(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"

        action_a = {"type": "play", "card_ids": [11]}
        action_b = {"type": "play", "card_ids": [22]}

        def heuristic_value(_state, _bot, action, _depth):
            return 5.0 if action == action_a else 1.0

        with mock.patch.object(guandan, "_candidate_actions", return_value=[action_a, action_b]):
            with mock.patch.object(guandan, "_filter_overbomb_actions", side_effect=lambda _s, _p, acts: acts):
                with mock.patch.object(guandan, "_mcts_root_heuristic_value", side_effect=heuristic_value):
                    with mock.patch.object(guandan, "_mcts_reply_tree_value") as reply_tree:
                        picked, scored = guandan._mcts_pick_action(
                            state,
                            "bot",
                            sims=40,
                            depth=6,
                            width=2,
                            tree_ply=2,
                            reply_width=2,
                            risk_lambda=0.28,
                            deadline=0.0,
                        )

        self.assertEqual(picked, action_a)
        self.assertEqual(scored[0][0], action_a)
        reply_tree.assert_not_called()
        status = state.get("_ai_eval_cache", {}).get("mcts_anytime", {})
        self.assertTrue(status.get("deadline_limited"))
        self.assertTrue(status.get("fallback_to_reference"))
        self.assertEqual(status.get("stop_reason"), "deadline")

    def test_short_mcts_finishes_shared_root_panel_then_runs_one_step(self):
        state, big = self._make_state()
        # This regression fixes the whole search at 18 visits: nine root
        # checks and nine one-step rollouts, without checkpoint extension.
        state["config"]["bot_search_use_remaining_budget"] = False
        bomb = [
            card["id"]
            for card in state["players"]["bot"]["hand"]
            if card.get("rank") == 9
        ]
        actions = [
            {"type": "play", "card_ids": [big["id"]]},
            {"type": "play", "card_ids": bomb},
            {"type": "pass"},
        ]
        guandan._guandan_ai.call(
            guandan,
            "_store_heuristic_scored_candidates",
            state,
            "bot",
            state["config"]["bot_search_depth"],
            [
                ([big["id"]], 12.0, {}),
                (bomb, 8.0, {}),
                (None, 3.0, {}),
            ],
        )

        def fake_apply_action(target_state, _player_id, action):
            target_state["branch"] = guandan._mcts_action_key(action)
            return [], None

        tree_calls = []

        def fake_tree_value(
            target_state,
            _bot_id,
            ply,
            width,
            rollout_depth,
            alpha=-1e9,
            beta=1e9,
        ):
            del target_state, _bot_id, alpha, beta
            tree_calls.append((ply, width, rollout_depth))
            return 1.0

        with mock.patch.object(
            guandan,
            "_candidate_actions",
            return_value=actions,
        ) as candidate_actions:
            with mock.patch.object(
                guandan,
                "_filter_overbomb_actions",
                side_effect=lambda _state, _player_id, items: items,
            ):
                with mock.patch.object(guandan, "_mcts_budget", return_value=(18, 8, 3, 4)):
                    with mock.patch.object(guandan, "_mcts_obvious_response_scores", return_value=None):
                        with mock.patch("game.guandan_ai._mcts_high_single_joker_scores", return_value=None):
                            with mock.patch.object(guandan, "_mcts_high_single_bomb_scores", return_value=None):
                                with mock.patch.object(guandan, "_determinize_state", return_value={}):
                                    with mock.patch.object(
                                        guandan.GuandanGame,
                                        "apply_action",
                                        side_effect=fake_apply_action,
                                    ):
                                        with mock.patch.object(
                                            guandan,
                                            "_mcts_reply_tree_value",
                                            side_effect=fake_tree_value,
                                        ):
                                            _picked, scored = guandan._mcts_pick_action(
                                                state,
                                                "bot",
                                                sims=80,
                                                depth=8,
                                                width=4,
                                                tree_ply=3,
                                                reply_width=4,
                                                risk_lambda=0.28,
                                                deadline=time.perf_counter() + 0.2,
                                            )

        self.assertEqual([item[0] for item in scored], actions)
        self.assertTrue(all(item[2] == 3 for item in scored))
        self.assertEqual(tree_calls[:9], [(0, 1, 0)] * 9)
        self.assertEqual(tree_calls[9:], [(0, 1, 1)] * 9)
        status = state["_ai_eval_cache"]["mcts_anytime"]
        self.assertEqual(status["candidates"], 3)
        self.assertEqual(status["attempted"], 18)
        self.assertEqual(status["completed_rounds"], 3)
        self.assertEqual(status["completed_depth"], 1)
        candidate_actions.assert_called_once_with(state, "bot", 8)

    def test_mcts_candidate_reservoir_can_recover_nonfinalist(self):
        state, big = self._make_state()
        bomb = [
            card["id"]
            for card in state["players"]["bot"]["hand"]
            if card.get("rank") == 9
        ]
        cached_action = {"type": "play", "card_ids": [big["id"]]}
        recovered_action = {"type": "play", "card_ids": bomb}
        pass_action = {"type": "pass"}
        guandan._guandan_ai.call(
            guandan,
            "_store_heuristic_scored_candidates",
            state,
            "bot",
            state["config"]["bot_search_depth"],
            [([big["id"]], 12.0, {}), (None, 3.0, {})],
        )

        with mock.patch.object(
            guandan,
            "_candidate_actions",
            return_value=[cached_action, recovered_action, pass_action],
        ):
            with mock.patch.object(
                guandan,
                "_filter_overbomb_actions",
                side_effect=lambda _state, _player_id, items: items,
            ):
                with mock.patch(
                    "game.guandan_ai._quick_candidate_score",
                    return_value=7.0,
                ):
                    with mock.patch.object(guandan, "_mcts_budget", return_value=(12, 1, 0, 1)):
                        with mock.patch.object(guandan, "_mcts_obvious_response_scores", return_value=None):
                            with mock.patch(
                                "game.guandan_ai._mcts_natural_structure_takeover_scores",
                                return_value=None,
                            ):
                                with mock.patch(
                                    "game.guandan_ai._mcts_high_single_joker_scores",
                                    return_value=None,
                                ):
                                    with mock.patch.object(
                                        guandan,
                                        "_mcts_high_single_bomb_scores",
                                        return_value=None,
                                    ):
                                        _picked, scored = guandan._mcts_pick_action(
                                            state,
                                            "bot",
                                            sims=12,
                                            depth=1,
                                            width=4,
                                            tree_ply=0,
                                            reply_width=1,
                                            risk_lambda=0.28,
                                            deadline=0.0,
                                        )

        scored_keys = {guandan._mcts_action_key(action) for action, *_rest in scored}
        self.assertIn(guandan._mcts_action_key(recovered_action), scored_keys)
        self.assertEqual(state["_ai_eval_cache"]["mcts_anytime"]["candidates"], 3)

    def test_mcts_obvious_low_single_response_skips_rollout(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        lead = pick_label("♠️3")
        state["current_trick"] = {
            "player_id": "opp",
            "cards": [lead["id"]],
            "combo": guandan._evaluate_combo([lead], state["level_rank"], state.get("config", {})),
        }
        state["players"]["bot"]["hand"] = [pick_label(label) for label in ["♠️4", "♣️7", "♦️9", "♠️J"]]
        idx = 0
        for pid in ("opp", "mate", "opp2"):
            state["players"][pid]["hand"] = deck[idx : idx + 4]
            idx += 4

        with mock.patch.object(guandan, "_mcts_reply_tree_value") as reply_tree:
            action = guandan.GuandanGame.bot_move(state, "bot")

        self.assertEqual(action.get("type"), "play")
        hand_map = guandan._map_hand_by_id(state["players"]["bot"]["hand"])
        labels = [guandan._card_label(hand_map[cid]) for cid in action.get("card_ids", [])]
        self.assertEqual(labels, ["♠️4"])
        reply_tree.assert_not_called()

    def test_mcts_root_early_stop_reduces_simulations_when_gap_is_large(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["config"]["bot_mcts_early_stop_min_rounds"] = 2
        state["config"]["bot_mcts_early_stop_gap"] = 4.0
        state["config"]["bot_mcts_early_stop_stable_rounds"] = 2

        action_a = {"type": "play", "card_ids": [11]}
        action_b = {"type": "play", "card_ids": [22]}

        def fake_apply_action(target_state, _player_id, action):
            target_state["branch"] = tuple(action.get("card_ids", []))
            return [], None

        def fake_tree_value(target_state, _bot_id, _ply, _width, _rollout_depth, alpha=-1e9, beta=1e9):
            del alpha, beta, _bot_id, _ply, _width, _rollout_depth
            return 10.0 if target_state["branch"] == (11,) else 0.0

        with mock.patch.object(guandan, "_candidate_actions", return_value=[action_a, action_b]):
            with mock.patch.object(guandan, "_filter_overbomb_actions", side_effect=lambda _s, _p, acts: acts):
                with mock.patch.object(guandan, "_mcts_root_heuristic_value", return_value=0.0):
                    with mock.patch.object(guandan, "_mcts_obvious_response_scores", return_value=None):
                        with mock.patch.object(guandan, "_mcts_budget", return_value=(40, 4, 1, 2)):
                            with mock.patch.object(guandan, "_determinize_state", side_effect=lambda s, _p, _r, *_args: {}):
                                with mock.patch.object(guandan.GuandanGame, "apply_action", side_effect=fake_apply_action):
                                    with mock.patch.object(guandan, "_mcts_reply_tree_value", side_effect=fake_tree_value) as reply_tree:
                                        picked, scored = guandan._mcts_pick_action(
                                            state,
                                            "bot",
                                            sims=40,
                                            depth=4,
                                            width=2,
                                            tree_ply=2,
                                            reply_width=2,
                                            risk_lambda=0.28,
                                        )

        self.assertEqual(picked, action_a)
        self.assertLess(reply_tree.call_count, 40)
        self.assertLess(scored[0][2], 20)

    def test_mcts_reuses_root_particles_and_halves_weak_candidates(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["config"]["bot_mcts_early_stop_gap"] = 999.0
        state["config"]["bot_mcts_successive_halving_min_rounds"] = 2

        actions = [
            {"type": "play", "card_ids": [card_id]}
            for card_id in (11, 22, 33, 44)
        ]
        particle_counter = [0]
        branches_by_particle = {}
        deepcopy_patcher = mock.patch(
            "game.guandan_ai.copy.deepcopy",
            side_effect=AssertionError("MCTS should use the compact search clone"),
        )
        deepcopy_mock = deepcopy_patcher.start()
        self.addCleanup(deepcopy_patcher.stop)

        def fake_determinize(_state, _player_id, _rng, *_args):
            particle_counter[0] += 1
            return {"particle": particle_counter[0]}

        def fake_apply_action(target_state, _player_id, action):
            branch = tuple(action.get("card_ids", []))
            target_state["branch"] = branch
            branches_by_particle.setdefault(target_state["particle"], set()).add(branch)
            return [], None

        def fake_tree_value(target_state, _bot_id, _ply, _width, _rollout_depth, alpha=-1e9, beta=1e9):
            del _bot_id, _ply, _width, _rollout_depth, alpha, beta
            common_world_noise = 100.0 if target_state["particle"] % 2 else -100.0
            return common_world_noise + {11: 9.0, 22: 6.0, 33: 2.0, 44: 0.0}[target_state["branch"][0]]

        with mock.patch.object(guandan, "_candidate_actions", return_value=actions):
            with mock.patch.object(guandan, "_filter_overbomb_actions", side_effect=lambda _s, _p, acts: acts):
                with mock.patch.object(guandan, "_mcts_root_heuristic_value", return_value=0.0):
                    with mock.patch.object(guandan, "_mcts_obvious_response_scores", return_value=None):
                        with mock.patch.object(guandan, "_mcts_high_single_bomb_scores", return_value=None):
                            with mock.patch.object(guandan, "_mcts_budget", return_value=(24, 0, 0, 2)):
                                with mock.patch.object(guandan, "_determinize_state", side_effect=fake_determinize):
                                    with mock.patch.object(guandan.GuandanGame, "apply_action", side_effect=fake_apply_action):
                                        with mock.patch.object(guandan, "_mcts_reply_tree_value", side_effect=fake_tree_value) as reply_tree:
                                            picked, scored = guandan._mcts_pick_action(
                                                state,
                                                "bot",
                                                sims=24,
                                                depth=4,
                                                width=4,
                                                tree_ply=1,
                                                reply_width=2,
                                                risk_lambda=0.28,
                                            )

        self.assertEqual(picked, actions[0])
        self.assertEqual(branches_by_particle[1], {(11,), (22,), (33,), (44,)})
        self.assertEqual(branches_by_particle[2], {(11,), (22,), (33,), (44,)})
        self.assertLess(particle_counter[0], reply_tree.call_count)
        counts = {tuple(action["card_ids"]): count for action, _score, count, _stats in scored}
        self.assertGreater(counts[(11,)], counts[(33,)])
        self.assertGreater(counts[(22,)], counts[(44,)])
        stats = {tuple(action["card_ids"]): item_stats for action, _score, _count, item_stats in scored}
        self.assertEqual(stats[(11,)]["paired_delta"], 0.0)
        self.assertEqual(stats[(22,)]["paired_delta"], -3.0)
        self.assertEqual(stats[(33,)]["paired_delta"], -7.0)
        self.assertEqual(stats[(44,)]["paired_delta"], -9.0)
        self.assertAlmostEqual(stats[(22,)]["paired_std"], 0.0)
        self.assertGreater(stats[(22,)]["std"], 50.0)
        deepcopy_mock.assert_not_called()

    def test_mcts_gate_uses_heuristic_score_gap(self):
        state, _big = self._make_state()
        state["current_trick"]["combo"] = {"type": "full_house", "rank_value": 55, "size": 5}
        actions = [
            {"type": "play", "card_ids": [11, 12, 13, 14, 15]},
            {"type": "play", "card_ids": [21, 22, 23, 24, 25]},
            {"type": "play", "card_ids": [31, 32, 33, 34, 35]},
            {"type": "pass"},
        ]

        state.setdefault("_ai_eval_cache", {})["heuristic_anytime"] = {
            "cache_key": guandan_ai.call(guandan, "_heuristic_score_cache_key", state, "bot",
                                         state["config"]["bot_search_depth"]),
            "evaluated": 2, "total": 2, "stop_reason": "candidates_exhausted",
        }
        with mock.patch("game.guandan_ai._candidate_actions", return_value=actions):
            with mock.patch("game.guandan_ai._filter_overbomb_actions", side_effect=lambda _s, _p, acts: acts):
                with mock.patch("game.guandan_ai._action_combo", return_value={"type": "pair"}):
                    with mock.patch(
                        "game.guandan_ai._get_cached_heuristic_scored_candidates",
                        return_value=[(actions[0]["card_ids"], 30.0, {}), (None, 5.0, {})],
                    ):
                        self.assertFalse(guandan._should_use_mcts(state, "bot", width=4))
                    with mock.patch(
                        "game.guandan_ai._get_cached_heuristic_scored_candidates",
                        return_value=[(actions[0]["card_ids"], 10.0, {}), (None, 9.5, {})],
                    ):
                        self.assertTrue(guandan._should_use_mcts(state, "bot", width=4))

    def test_mcts_pass_does_not_fallback(self):
        state = self._make_pass_state()
        action = guandan.GuandanGame.bot_move(state, "bot")
        self.assertEqual(action.get("type"), "pass")
        explain = state.get("bot_explain", {}).get("bot", {})
        self.assertEqual(explain.get("method"), "heuristic")
        self.assertEqual(explain.get("chosen", {}).get("cards"), ["Pass"])

    def test_evaluate_state_prefers_stronger_hand(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["current_trick"] = None

        deck = guandan._full_deck()
        weak = [
            next(card for card in deck if card.get("rank") == 3 and card.get("suit") == "spades"),
            next(card for card in deck if card.get("rank") == 5 and card.get("suit") == "hearts"),
            next(card for card in deck if card.get("rank") == 7 and card.get("suit") == "clubs"),
            next(card for card in deck if card.get("rank") == 9 and card.get("suit") == "diamonds"),
            next(card for card in deck if card.get("rank") == 11 and card.get("suit") == "spades"),
        ]
        strong = [card for card in deck if card.get("rank") == 6 and not card.get("joker")][:3]
        strong += [card for card in deck if card.get("rank") == 8 and not card.get("joker")][:2]

        state["players"]["bot"]["hand"] = weak
        weak_score = guandan._evaluate_state_for_bot(state, "bot")
        state["players"]["bot"]["hand"] = strong
        strong_score = guandan._evaluate_state_for_bot(state, "bot")
        self.assertGreater(strong_score, weak_score)

    def test_estimated_turns_to_finish_prefers_connected_groups(self):
        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        structured = [pick_label(label) for label in ["♠️3", "♥️3", "♠️4", "♥️4", "♠️5", "♥️5"]]
        weak = [pick_label(label) for label in ["♣️6", "♦️8", "♠️10", "♥️J", "♣️K", "♦️A"]]

        structured_turns = guandan._estimated_turns_to_finish(structured, 2)
        weak_turns = guandan._estimated_turns_to_finish(weak, 2)
        self.assertLess(structured_turns, weak_turns)

    def test_team_finish_score_uses_effective_turns_not_only_card_count(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["current_trick"] = None
        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        bot_hand = [pick_label(label) for label in ["♠️3", "♥️3", "♣️3", "♠️4", "♥️4", "♣️4"]]
        opp_hand = [pick_label(label) for label in ["♦️5", "♠️7", "♥️9", "♣️J", "♦️K"]]
        mate_hand = [pick_label(label) for label in ["♣️6", "♦️8", "♠️10", "♥️Q", "♣️A", "♦️6", "♠️8", "♥️10", "♣️Q", "♦️A"]]
        opp2_hand = [pick_label(label) for label in ["♠️5", "♥️7", "♣️9", "♦️J", "♠️K", "♥️6", "♣️8", "♦️10", "♠️Q"]]

        state["players"]["bot"]["hand"] = bot_hand
        state["players"]["opp"]["hand"] = opp_hand
        state["players"]["mate"]["hand"] = mate_hand
        state["players"]["opp2"]["hand"] = opp2_hand

        bot_turns = guandan._estimated_turns_to_finish(bot_hand, state["level_rank"])
        opp_turns = guandan._estimated_turns_to_finish(opp_hand, state["level_rank"])
        self.assertLess(bot_turns, opp_turns)

        score = guandan._team_finish_score(state, "bot", len(bot_hand), bot_hand=bot_hand)
        self.assertGreater(score, 0.0)

    def test_structure_penalty_breaks_pair(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        deck = guandan._full_deck()
        pair_hand = [
            next(card for card in deck if card.get("rank") == 5 and card.get("suit") == "spades"),
            next(card for card in deck if card.get("rank") == 5 and card.get("suit") == "hearts"),
            next(card for card in deck if card.get("rank") == 9 and card.get("suit") == "clubs"),
            next(card for card in deck if card.get("rank") == 11 and card.get("suit") == "diamonds"),
            next(card for card in deck if card.get("rank") == 13 and card.get("suit") == "spades"),
        ]
        no_pair_hand = [
            next(card for card in deck if card.get("rank") == 5 and card.get("suit") == "spades"),
            next(card for card in deck if card.get("rank") == 7 and card.get("suit") == "hearts"),
            next(card for card in deck if card.get("rank") == 9 and card.get("suit") == "clubs"),
            next(card for card in deck if card.get("rank") == 11 and card.get("suit") == "diamonds"),
            next(card for card in deck if card.get("rank") == 13 and card.get("suit") == "spades"),
        ]
        state["players"]["bot"]["hand"] = pair_hand
        pair_score = guandan._evaluate_state_for_bot(state, "bot")
        state["players"]["bot"]["hand"] = no_pair_hand
        no_pair_score = guandan._evaluate_state_for_bot(state, "bot")
        self.assertGreater(pair_score, no_pair_score)

    def test_mcts_small_joker_scenario_prefers_play_over_pass(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["config"]["bot_endgame_threshold"] = 0
        state["config"]["bot_mcts_depth"] = 0
        state["config"]["bot_mcts_sims"] = 20

        labels = [
            "🃏S",
            "♥️A",
            "♠️Q",
            "♥️Q",
            "♦️J",
            "♣️J",
            "♣️10",
            "♣️10",
            "♦️10",
            "♦️9",
            "♠️8",
            "♠️8",
            "♣️7",
            "♦️6",
            "♠️6",
            "♥️5",
            "♦️5",
            "♥️4",
            "♥️4",
            "♠️3",
            "♥️3",
            "♣️3",
            "♦️3",
        ]
        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        hand = [pick_label(label) for label in labels]
        state["players"]["bot"]["hand"] = hand
        small = pick_label("🃏S")

        idx = 0
        for pid in ("opp", "mate", "opp2"):
            state["players"][pid]["hand"] = deck[idx : idx + 23]
            idx += 23

        combo = guandan._evaluate_combo([small], state["level_rank"], state.get("config", {}))
        state["current_trick"] = {
            "player_id": "opp",
            "cards": [small["id"]],
            "combo": combo,
        }

        real_random = random.Random
        with mock.patch.object(guandan.random, "Random", side_effect=lambda *args, **kwargs: real_random(0)):
            action = guandan.GuandanGame.bot_move(state, "bot")
        self.assertEqual(action.get("type"), "play")
        explain = state.get("bot_explain", {}).get("bot", {})
        self.assertEqual(explain.get("method"), "heuristic")
        self.assertTrue(explain["method_details"]["heuristic_search_gate"]["confident"])
        top_cards = [entry.get("cards") for entry in explain.get("top", [])]
        self.assertEqual(explain.get("chosen", {}).get("cards"), ["♠️3", "♥️3", "♣️3", "♦️3"])
        self.assertIn(["Pass"], top_cards)

    def test_mcts_does_not_lead_small_ace_subset_from_six_aces_when_other_shapes_exist(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["current_trick"] = None
        deck = guandan._full_deck()

        labels = [
            "♠️A",
            "♥️A",
            "♣️A",
            "♦️A",
            "♠️A",
            "♥️A",
            "♠️K",
            "♥️K",
            "♠️Q",
            "♥️Q",
            "♠️J",
            "♥️J",
            "♠️10",
            "♥️10",
        ]

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        state["players"]["bot"]["hand"] = [pick_label(label) for label in labels]
        idx = 0
        for pid in ("opp", "mate", "opp2"):
            state["players"][pid]["hand"] = deck[idx : idx + 10]
            idx += 10

        action = guandan.GuandanGame.bot_move(state, "bot")
        self.assertEqual(action.get("type"), "play")
        explain = state.get("bot_explain", {}).get("bot", {})
        chosen_cards = explain.get("chosen", {}).get("cards", [])

        def is_small_ace_subset(cards):
            return 0 < len(cards) < 4 and all(isinstance(card, str) and card.endswith("A") for card in cards)

        self.assertFalse(is_small_ace_subset(chosen_cards))

    def test_near_endgame_mcts_does_not_crash_when_rollout_eliminates_all_opponents(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["finish_order"] = ["zhu"]
        state["players"]["zhu"]["finished"] = True
        state["players"]["zhu"]["finish_rank"] = 1
        state["current_turn"] = "bot2"
        state["pass_count"] = 0
        state["trick_plays"] = {}

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        state["players"]["calvin"]["hand"] = [pick_label(label) for label in ["♣️2", "♦️9", "♥️9", "♠️9"]]
        state["players"]["bot2"]["hand"] = [
            pick_label(label)
            for label in ["♥️K", "♥️J", "♠️10", "♦️10", "♠️10", "♥️9", "♠️8", "♦️8", "♣️7", "♥️7", "♠️4", "♣️4"]
        ]
        state["players"]["bot4"]["hand"] = [
            pick_label(label)
            for label in ["🃏S", "♣️10", "♦️7", "♦️7", "♠️7", "♥️6", "♠️5", "♠️4", "♦️3"]
        ]
        trick_cards = [pick_label(label) for label in ["♦️A", "♣️A", "♥️A"]]
        state["current_trick"] = {
            "player_id": "calvin",
            "cards": [card["id"] for card in trick_cards],
            "combo": guandan._evaluate_combo(trick_cards, state["level_rank"], state.get("config", {})),
        }
        state["trick_plays"]["calvin"] = trick_cards

        action = guandan.GuandanGame.bot_move(state, "bot2")
        self.assertEqual(action.get("type"), "pass")
        _, error = guandan.GuandanGame.apply_action(state, "bot2", action)
        self.assertIsNone(error)
        self.assertEqual(state["current_turn"], "bot4")

        next_action = guandan.GuandanGame.bot_move(state, "bot4")
        self.assertIsNotNone(next_action)
        self.assertEqual(next_action.get("type"), "pass")

    def test_minimal_bomb_ranked_first_when_only_bombs_available(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        deck = guandan._full_deck()

        threes = [card for card in deck if card.get("rank") == 3 and not card.get("joker")][:4]
        kings = [card for card in deck if card.get("rank") == 13 and not card.get("joker")][:4]
        state["players"]["bot"]["hand"] = threes + kings

        used = {c["id"] for c in state["players"]["bot"]["hand"]}
        remaining = [c for c in deck if c["id"] not in used]
        idx = 0
        for pid in ("opp", "mate", "opp2"):
            state["players"][pid]["hand"] = remaining[idx : idx + 23]
            idx += 23

        big = next(card for card in remaining if card.get("joker") == "big")
        combo = guandan._evaluate_combo([big], state["level_rank"], state.get("config", {}))
        state["current_trick"] = {
            "player_id": "opp",
            "cards": [big["id"]],
            "combo": combo,
        }

        options = guandan._list_hint_options(state, "bot")
        filtered = guandan._filter_overbomb_options(state, "bot", options)
        self.assertEqual(filtered[0], [card["id"] for card in threes])
        self.assertIn([card["id"] for card in kings], filtered)

    def test_heart_level_single_not_higher(self):
        deck = guandan._full_deck()
        heart_two = next(card for card in deck if card.get("rank") == 2 and card.get("suit") == "hearts")
        spade_two = next(card for card in deck if card.get("rank") == 2 and card.get("suit") == "spades")
        level_rank = 2
        config = guandan._merge_config(None)

        current = guandan._evaluate_combo([spade_two], level_rank, config)
        challenger = guandan._evaluate_combo([heart_two], level_rank, config)

        self.assertFalse(guandan._compare_combos(current, challenger, level_rank, config))
        self.assertFalse(guandan._compare_combos(challenger, current, level_rank, config))

    def test_opponent_lead_prefers_cheap_takeover_over_pass(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        deck = guandan._full_deck()

        four = next(card for card in deck if card.get("rank") == 4 and card.get("suit") == "spades")
        five = next(card for card in deck if card.get("rank") == 5 and card.get("suit") == "spades")
        six = next(card for card in deck if card.get("rank") == 6 and card.get("suit") == "spades")
        nine = next(card for card in deck if card.get("rank") == 9 and card.get("suit") == "clubs")
        jack = next(card for card in deck if card.get("rank") == 11 and card.get("suit") == "diamonds")
        king = next(card for card in deck if card.get("rank") == 13 and card.get("suit") == "hearts")

        state["players"]["bot"]["hand"] = [five, six, nine, jack, king]
        used = {card["id"] for card in state["players"]["bot"]["hand"]} | {four["id"]}
        remaining = [card for card in deck if card["id"] not in used]
        idx = 0
        for pid in ("opp", "mate", "opp2"):
            state["players"][pid]["hand"] = remaining[idx : idx + 5]
            idx += 5

        combo = guandan._evaluate_combo([four], state["level_rank"], state.get("config", {}))
        state["current_trick"] = {"player_id": "opp", "cards": [four["id"]], "combo": combo}

        pass_score = guandan._bot_score_play(state, "bot", None, depth=3)
        play_score = guandan._bot_score_play(state, "bot", [five["id"]], depth=3)

        self.assertGreater(play_score, pass_score)

    def test_long_enemy_lead_prefers_strategic_pass_when_every_reply_breaks_pairs(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp 2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["config"]["bot_mode"] = "heuristic"
        deck = guandan._full_deck()
        lead = self._pick_labels(deck, ["♦️7"])[0]
        state["players"]["bot"]["hand"] = self._pick_labels(
            deck,
            ["♠️8", "♥️8", "♠️10", "♥️10", "♠️Q", "♥️Q", "♠️3", "♥️3"],
        )
        state["players"]["opp2"]["hand"] = deck[:10]
        del deck[:10]
        state["players"]["opp"]["hand"] = deck[:10]
        del deck[:10]
        state["players"]["mate"]["hand"] = deck[:10]
        state["current_trick"] = {
            "player_id": "opp2",
            "cards": [lead["id"]],
            "combo": guandan._evaluate_combo(
                [lead], state["level_rank"], state.get("config", {})
            ),
        }
        state["trick_plays"] = {"opp2": [lead]}

        pass_components = guandan._bot_score_components(state, "bot", None, depth=4)
        self.assertGreater(pass_components.get("strategic_enemy_pass", 0.0), 0.0)
        action = guandan.GuandanGame.bot_move(state, "bot")
        self.assertEqual(action.get("type"), "pass")

    def test_long_enemy_lead_still_takes_clean_low_cost_single(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp 2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["config"]["bot_mode"] = "heuristic"
        deck = guandan._full_deck()
        lead = self._pick_labels(deck, ["♦️7"])[0]
        clean_eight = self._pick_labels(deck, ["♠️8"])[0]
        state["players"]["bot"]["hand"] = [clean_eight] + self._pick_labels(
            deck,
            ["♠️10", "♥️10", "♠️Q", "♥️Q", "♠️3", "♥️3"],
        )
        state["players"]["opp2"]["hand"] = deck[:10]
        del deck[:10]
        state["players"]["opp"]["hand"] = deck[:10]
        del deck[:10]
        state["players"]["mate"]["hand"] = deck[:10]
        state["current_trick"] = {
            "player_id": "opp2",
            "cards": [lead["id"]],
            "combo": guandan._evaluate_combo(
                [lead], state["level_rank"], state.get("config", {})
            ),
        }
        state["trick_plays"] = {"opp2": [lead]}

        pass_components = guandan._bot_score_components(state, "bot", None, depth=4)
        self.assertNotIn("strategic_enemy_pass", pass_components)
        action = guandan.GuandanGame.bot_move(state, "bot")
        self.assertEqual(action, {"type": "play", "card_ids": [clean_eight["id"]]})

    def test_long_enemy_straight_uses_natural_five_card_takeover_without_breaking_bomb(self):
        state = self._make_deep_structured_response_state(
            ["♠️2", "♣️3", "♥️4", "♣️5", "♠️6"],
            [
                "♣️2",
                "♥️A", "♣️A", "♥️A",
                "♠️K",
                "♠️Q", "♦️Q", "♥️Q",
                "♦️J", "♣️J",
                "♠️10", "♠️10",
                "♥️9", "♠️9", "♠️9",
                "♦️7", "♠️7", "♠️7", "♣️7",
                "♦️6", "♥️6", "♣️6", "♠️6",
                "♥️5", "♦️4", "♣️3", "♥️3",
            ],
            leader_left=22,
            teammate_left=27,
            opp2_left=27,
        )
        state["config"]["bot_mode"] = "auto"

        hand = state["players"]["bot2"]["hand"]
        pass_components = guandan._bot_score_components(state, "bot2", None, depth=4)
        action = guandan.GuandanGame.bot_move(state, "bot2")
        chosen = [
            card
            for card in hand
            if card["id"] in action.get("card_ids", [])
        ]
        combo = guandan._evaluate_combo(
            chosen,
            state["level_rank"],
            state.get("config", {}),
        )

        self.assertNotIn("strategic_enemy_pass", pass_components)
        self.assertEqual(action.get("type"), "play")
        self.assertEqual(combo.get("type"), "straight")
        self.assertEqual(sorted(card.get("rank") for card in chosen), [9, 10, 11, 12, 13])
        chosen_components = guandan._bot_score_components(
            state,
            "bot2",
            action.get("card_ids", []),
            depth=4,
        )
        self.assertGreater(chosen_components.get("natural_structure_takeover", 0.0), 0.0)
        self.assertGreater(
            chosen_components.get("natural_structure_duplicate_relief", 0.0),
            0.0,
        )
        self.assertEqual(
            state["bot_explain"]["bot2"]["method_details"]["mcts_gate"]["reason"],
            "large_hands_many_actions",
        )

    def test_heuristic_low_single_response_prefers_clean_singleton_over_split_pair(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["level_rank"] = 2
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()
        four = next(card for card in deck if card.get("rank") == 4 and card.get("suit") == "spades")
        five_a = next(card for card in deck if card.get("rank") == 5 and card.get("suit") == "spades")
        five_b = next(card for card in deck if card.get("rank") == 5 and card.get("suit") == "hearts")
        six = next(card for card in deck if card.get("rank") == 6 and card.get("suit") == "spades")
        nine = next(card for card in deck if card.get("rank") == 9 and card.get("suit") == "clubs")
        jack = next(card for card in deck if card.get("rank") == 11 and card.get("suit") == "diamonds")
        king = next(card for card in deck if card.get("rank") == 13 and card.get("suit") == "hearts")

        state["players"]["bot"]["hand"] = [five_a, five_b, six, nine, jack, king]
        used = {card["id"] for card in state["players"]["bot"]["hand"]} | {four["id"]}
        remaining = [card for card in deck if card["id"] not in used]
        idx = 0
        for pid in ("opp", "mate", "opp2"):
            state["players"][pid]["hand"] = remaining[idx : idx + 6]
            idx += 6

        combo = guandan._evaluate_combo([four], state["level_rank"], state.get("config", {}))
        state["current_trick"] = {"player_id": "opp", "cards": [four["id"]], "combo": combo}

        split_score = guandan._bot_score_components(state, "bot", [five_a["id"]], depth=3)
        clean_score = guandan._bot_score_components(state, "bot", [six["id"]], depth=3)
        self.assertLess(split_score.get("plan_alignment", 0.0), 0.0)
        self.assertGreater(clean_score.get("total", -999.0), split_score.get("total", -999.0))

        action = guandan.GuandanGame.bot_move(state, "bot")
        self.assertEqual(action.get("type"), "play")
        self.assertEqual(action.get("card_ids"), [six["id"]])
        self.assertEqual(guandan._bot_select_play(state, "bot", depth=3), [six["id"]])

    def test_single_response_to_low_lead_prefers_medium_control_over_level_lock(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot3"
        state["config"]["bot_mode"] = "heuristic"

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        lead = pick_label("♠️3")
        bot_hand = [
            pick_label(label)
            for label in [
                "🃏S", "♥️2", "♣️2", "♠️A", "♣️A", "♠️K", "♥️K", "♣️Q", "♥️Q",
                "♠️J", "♠️10", "♥️9", "♠️9", "♠️8", "♣️7", "♥️7", "♣️7", "♣️6",
                "♠️6", "♠️6", "♠️5", "♦️5", "♣️4", "♥️4", "♠️4", "♦️3", "♦️3",
            ]
        ]
        state["players"]["bot3"]["hand"] = bot_hand
        state["players"]["calvin"]["hand"] = deck[:26]
        del deck[:26]
        state["players"]["zhu"]["hand"] = deck[:27]
        del deck[:27]
        state["players"]["bot4"]["hand"] = deck[:27]
        del deck[:27]
        state["current_trick"] = {
            "player_id": "calvin",
            "cards": [lead["id"]],
            "combo": guandan._evaluate_combo([lead], state["level_rank"], state.get("config", {})),
        }
        state.update(known_card_owners={}, visible_card_id=None, round_memories=[],
                     seen_cards=[lead["id"]])
        self._assert_consistent_card_zones(state)

        real_random = random.Random
        with mock.patch.object(guandan.random, "Random", side_effect=lambda *args, **kwargs: real_random(0)):
            action = guandan.GuandanGame.bot_move(state, "bot3")

        self.assertEqual(action.get("type"), "play")
        hand_map = guandan._map_hand_by_id(bot_hand)
        chosen_cards = [hand_map[cid] for cid in action.get("card_ids", []) if cid in hand_map]
        chosen_labels = [guandan._card_label(card) for card in chosen_cards]
        self.assertIn(chosen_labels, (["♠️8"], ["♠️10"], ["♠️J"]))
        self.assertEqual(sum(card.get("rank") == chosen_cards[0]["rank"] for card in bot_hand), 1)
        self.assertFalse(any(guandan._is_wild(card, 2) or guandan._is_joker(card) for card in chosen_cards))

        explain = state.get("bot_explain", {}).get("bot3", {})
        top_cards = [entry.get("cards") for entry in explain.get("top", [])]
        self.assertIn(["♠️8"], top_cards)
        self.assertNotIn(["♣️2"], top_cards[:1])

    def test_pair_response_blocks_next_two_card_opponent_before_teammate(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot4"
        state["level_rank"] = 2
        state["config"]["bot_mode"] = "heuristic"
        state["finish_order"] = []

        deck = guandan._full_deck()
        lead = self._pick_labels(deck, ["♦️6", "♦️6"])
        bot_hand = self._pick_labels(
            deck,
            [
                "♦️K", "♠️K", "♣️K",
                "♦️10", "♠️10", "♥️10", "♦️10",
                "♦️8", "♣️7", "♥️6", "♣️6", "♠️6",
                "♥️4", "♠️4", "♠️4",
            ],
        )
        state["players"]["bot4"]["hand"] = bot_hand
        state["players"]["calvin"]["hand"] = self._pick_labels(
            deck,
            ["♥️J", "♦️J"],
        )
        state["players"]["bot3"]["hand"] = deck[:11]
        del deck[:11]
        state["players"]["zhu"]["hand"] = deck[:8]
        del deck[:8]
        state["current_trick"] = {
            "player_id": "zhu",
            "cards": [card["id"] for card in lead],
            "combo": guandan._evaluate_combo(
                lead,
                state["level_rank"],
                state.get("config", {}),
            ),
        }
        state["trick_plays"] = {"zhu": lead}
        state.update(visible_card_id=None, known_card_owners={}, seen_cards=[card["id"] for card in deck + lead])
        self._assert_consistent_card_zones(state)

        hand_by_label = {guandan._card_label(card): card for card in bot_hand}
        pair_k = [hand_by_label[label]["id"] for label in ("♦️K", "♠️K")]
        pass_score = guandan._bot_score_components(state, "bot4", None, depth=4)
        pair_score = guandan._bot_score_components(state, "bot4", pair_k, depth=4)

        self.assertLess(pass_score.get("pass_next_enemy_closeout", 0.0), -30.0)
        self.assertNotIn("strategic_enemy_pass", pass_score)
        self.assertGreater(pair_score.get("block_next_closeout", 0.0), 20.0)
        self.assertGreater(pair_score["total"], pass_score["total"])

        stale_scores = [
            (None, 20.0, {}),
            (pair_k, -10.0, {}),
        ]
        with mock.patch(
            "game.guandan_ai._get_cached_heuristic_scored_candidates",
            return_value=stale_scores,
        ):
            accepts_block = guandan._guandan_ai.call(
                guandan,
                "_should_accept_mcts_override",
                state,
                "bot4",
                {"type": "pass"},
                {"type": "play", "card_ids": pair_k},
                4,
            )
        self.assertTrue(accepts_block)
        rejects_pass = guandan._guandan_ai.call(
            guandan,
            "_should_accept_mcts_override",
            state,
            "bot4",
            {"type": "play", "card_ids": pair_k},
            {"type": "pass"},
            4,
        )
        self.assertFalse(rejects_pass)

        action = guandan.GuandanGame.bot_move(state, "bot4")
        self.assertEqual(action.get("type"), "play")
        chosen = [
            card
            for card in bot_hand
            if card["id"] in action.get("card_ids", [])
        ]
        chosen_combo = guandan._evaluate_combo(
            chosen,
            state["level_rank"],
            state.get("config", {}),
        )
        self.assertEqual(chosen_combo.get("type"), "pair")
        self.assertEqual(chosen_combo.get("rank"), 13)

    def test_double_down_single_defers_to_immediate_teammate(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot3"
        state["level_rank"] = 2
        state["config"]["bot_mode"] = "heuristic"
        state["finish_order"] = ["zhu"]
        state["round_memories"] = []

        deck = guandan._full_deck()
        lead = self._pick_labels(deck, ["♣️A"])
        bot_hand = self._pick_labels(
            deck,
            ["♥️2", "♦️8", "♥️8", "♦️8", "♠️4", "♠️4", "♣️3", "♦️3"],
        )
        state["players"]["bot3"]["hand"] = bot_hand
        state["players"]["calvin"]["hand"] = self._pick_labels(
            deck,
            ["♠️5", "♥️5", "♦️5", "♣️5"],
        )
        state["players"]["bot4"]["hand"] = self._pick_labels(
            deck,
            [
                "🃏S", "♣️2", "♦️2",
                "♦️A", "♦️A", "♣️A", "♠️A",
                "♠️K", "♦️K", "♣️8", "♥️6", "♣️6", "♣️3", "♠️3",
            ],
        )
        state["players"]["zhu"]["hand"] = []
        state["players"]["zhu"]["finished"] = True
        state["players"]["zhu"]["finish_rank"] = 1
        current_combo = guandan._evaluate_combo(
            lead,
            state["level_rank"],
            state.get("config", {}),
        )
        state["current_trick"] = {
            "player_id": "calvin",
            "cards": [card["id"] for card in lead],
            "combo": current_combo,
        }
        state["trick_plays"] = {"calvin": lead}
        state["seen_cards"] = [card["id"] for card in lead] + [
            card["id"] for card in deck
        ]
        self._assert_consistent_card_zones(state)

        raw_pressure = guandan._guandan_ai.call(
            guandan,
            "_enemy_double_down_closeout_pressure",
            state,
            "bot3",
        )
        backstop = guandan._guandan_ai.call(
            guandan,
            "_immediate_teammate_backstop_confidence",
            state,
            "bot3",
            current_combo,
        )
        heart_two = [
            next(card["id"] for card in bot_hand if guandan._card_label(card) == "♥️2")
        ]
        pass_score = guandan._bot_score_components(state, "bot3", None, depth=4)
        heart_score = guandan._bot_score_components(state, "bot3", heart_two, depth=4)

        self.assertGreater(backstop, 0.7)
        self.assertLess(
            abs(pass_score.get("pass_enemy_double_down_threat", 0.0)),
            raw_pressure * 0.3,
        )
        self.assertLess(
            heart_score.get("deny_enemy_double_down", 0.0),
            raw_pressure * 0.3,
        )
        self.assertGreater(pass_score["total"], heart_score["total"])
        self.assertEqual(guandan.GuandanGame.bot_move(state, "bot3"), {"type": "pass"})

    def test_grouped_hand_keeps_control_and_prefers_its_cheapest_route(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot3"
        state["level_rank"] = 2
        state["config"]["bot_mode"] = "heuristic"
        state["config"]["bot_endgame_threshold"] = 0
        state["current_trick"] = None
        state["trick_plays"] = {}

        deck = guandan._full_deck()
        bot_hand = self._pick_labels(
            deck,
            [
                "🃏B", "♥️2", "♠️10",
                "♦️9", "♠️9", "♥️9", "♦️9",
                "♦️8", "♥️8", "♦️8",
                "♣️6", "♠️6", "♥️5", "♠️4", "♠️4", "♣️3", "♦️3",
            ],
        )
        state["players"]["bot3"]["hand"] = bot_hand
        for player_id, count in (("calvin", 27), ("zhu", 22), ("bot4", 27)):
            state["players"][player_id]["hand"] = deck[:count]
            del deck[:count]
        state["seen_cards"] = [card["id"] for card in deck]
        # Replace public metadata from the unrelated random opening deal.
        state.update(known_card_owners={}, visible_card_id=None, round_memories=[])
        self._assert_consistent_card_zones(state)

        hand_by_label = {guandan._card_label(card): card for card in bot_hand}
        single_ten = [hand_by_label["♠️10"]["id"]]
        pair_three = [hand_by_label[label]["id"] for label in ("♣️3", "♦️3")]
        single_score = guandan._bot_score_components(
            state,
            "bot3",
            single_ten,
            depth=4,
        )
        pair_score = guandan._bot_score_components(
            state,
            "bot3",
            pair_three,
            depth=4,
        )

        self.assertLess(single_score.get("lead_control_probe", 0.0), 2.0)
        # This field now includes the 0.18 ranking contribution that was
        # previously hidden inside lead_plan; keep the same effective bound.
        self.assertLess(single_score.get("lead_retake_stock", 0.0), 1.18)
        self.assertGreater(single_score["turn_efficiency"], pair_score["turn_efficiency"])

        action = guandan.GuandanGame.bot_move(state, "bot3")
        self.assertEqual(action.get("type"), "play")
        # The original bug overvalued repeated single probes; retain its
        # component bounds above. Accounting for public straight-flush replies
        # changes the best cover: single ten can keep 334455 and use five
        # groups, while pair three's cover needs eight. Do not require that
        # future allocation to keep the wild in a second bomb. A fixed
        # 24-world rollout found no clear loss to pair three, which is only a
        # diagnostic and does not establish a stronger exact-action assertion.
        explanation = state["bot_explain"]["bot3"]
        chosen = [card for card in bot_hand if card["id"] in action["card_ids"]]
        combo = guandan._evaluate_combo(chosen, state["level_rank"], state["config"])
        self.assertNotIn(combo["type"], guandan.BOMB_TYPES)
        self.assertTrue(all(not guandan._is_joker(card)
                            and card.get("rank") != state["level_rank"]
                            and card.get("rank", 99) <= 10 for card in chosen))
        self.assertFalse(guandan_ai.call(
            guandan, "_breaks_bomb_shape", bot_hand, action["card_ids"], 2,
        ))
        remaining = [card for card in bot_hand if card["id"] not in action["card_ids"]]
        self.assertIn("🃏B", [guandan._card_label(card) for card in remaining])
        self.assertIn("♥️2", [guandan._card_label(card) for card in remaining])
        self.assertEqual(sum(card.get("rank") == 9 for card in remaining), 4)
        route = explanation["method_details"]["hand_route"]
        self.assertTrue(explanation["method_details"]["hand_route_status"]["complete"])
        self.assertTrue(route["exact"])
        groups = [sorted(group) for group in route["groups"]]
        self.assertIn(["🃏B"], groups)
        self.assertIn(sorted(["♦️9", "♠️9", "♥️9", "♦️9"]), groups)
        probe = copy.deepcopy(state)
        probe["_ai_eval_cache"] = {}
        guandan_ai.call(guandan, "_prepare_hand_route_scores", probe, "bot3",
                        guandan._list_hint_options(probe, "bot3"), None)
        panel = probe["_ai_eval_cache"]["hand_routes"]
        chosen_route = panel[guandan._cards_key(action["card_ids"])]
        pair_route = panel[guandan._cards_key(pair_three)]
        self.assertLessEqual(chosen_route["cost"], pair_route["cost"] + 0.001)
        self.assertLessEqual(chosen_route["turns"], pair_route["turns"])

    def test_single_response_raises_gate_for_immediate_one_card_opponent(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 1, "is_bot": False},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot4"
        state["config"]["bot_mode"] = "heuristic"

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        bot_hand = [
            pick_label(label)
            for label in ["♥️A", "♣️A", "♠️A", "♣️Q", "♣️J", "♠️J", "♣️6", "♣️4", "♥️4", "♠️4"]
        ]
        state["players"]["bot4"]["hand"] = bot_hand
        state["players"]["calvin"]["hand"] = [pick_label("♦️K")]
        state["players"]["bot3"]["hand"] = deck[:9]
        del deck[:9]
        state["players"]["zhu"]["hand"] = deck[:11]
        del deck[:11]

        lead = pick_label("♦️4")
        state["current_trick"] = {
            "player_id": "zhu",
            "cards": [lead["id"]],
            "combo": guandan._evaluate_combo([lead], state["level_rank"], state.get("config", {})),
        }
        state["trick_plays"] = {"zhu": [lead]}
        state.update(visible_card_id=None, known_card_owners={}, seen_cards=[card["id"] for card in deck + [lead]])
        self._assert_consistent_card_zones(state)

        hand_map = {guandan._card_label(card): card for card in bot_hand}
        low_response = [hand_map["♣️6"]["id"]]
        high_response = [hand_map["♣️Q"]["id"]]
        low_score = guandan._bot_score_components(state, "bot4", low_response, depth=3)
        high_score = guandan._bot_score_components(state, "bot4", high_response, depth=3)

        self.assertGreater(
            high_score.get("block_next_closeout", 0.0),
            low_score.get("block_next_closeout", 0.0),
        )
        self.assertGreater(high_score.get("total", -999.0), low_score.get("total", -999.0))

        action = guandan.GuandanGame.bot_move(state, "bot4")
        self.assertEqual(action.get("type"), "play")
        self.assertEqual(action.get("card_ids"), high_response)

    def test_low_single_prefers_lone_level_single_lock_over_pass(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["level_rank"] = 2
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        four = pick_label("♠️4")
        two = pick_label("♠️2")
        state["players"]["bot"]["hand"] = [
            two,
            pick_label("♠️7"),
            pick_label("♥️7"),
            pick_label("♠️9"),
            pick_label("♥️9"),
            pick_label("♣️J"),
            pick_label("♦️J"),
        ]
        idx = 0
        for pid in ("opp", "mate", "opp2"):
            state["players"][pid]["hand"] = deck[idx : idx + 7]
            idx += 7

        state["current_trick"] = {
            "player_id": "opp",
            "cards": [four["id"]],
            "combo": guandan._evaluate_combo([four], state["level_rank"], state.get("config", {})),
        }

        pass_score = guandan._bot_score_components(state, "bot", None, depth=4)
        play_score = guandan._bot_score_components(state, "bot", [two["id"]], depth=4)
        self.assertIn("single_lock", play_score)
        self.assertGreater(play_score["single_lock"], 0.0)
        self.assertGreater(play_score["total"], pass_score["total"])

        real_random = random.Random
        with mock.patch.object(guandan.random, "Random", side_effect=lambda *args, **kwargs: real_random(0)):
            action = guandan.GuandanGame.bot_move(state, "bot")

        self.assertEqual(action.get("type"), "play")
        self.assertEqual(action.get("card_ids"), [two["id"]])

    def test_teammate_lead_can_still_prefer_pass(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        # Replacing the deal must also replace its randomly exposed card.
        state.update(known_card_owners={}, round_memories=[], visible_card_id=None)
        deck = guandan._full_deck()

        four = next(card for card in deck if card.get("rank") == 4 and card.get("suit") == "spades")
        five = next(card for card in deck if card.get("rank") == 5 and card.get("suit") == "spades")
        nine = next(card for card in deck if card.get("rank") == 9 and card.get("suit") == "clubs")
        jack = next(card for card in deck if card.get("rank") == 11 and card.get("suit") == "diamonds")
        king = next(card for card in deck if card.get("rank") == 13 and card.get("suit") == "hearts")

        state["players"]["bot"]["hand"] = [five, nine, jack, king]
        used = {card["id"] for card in state["players"]["bot"]["hand"]} | {four["id"]}
        remaining = [card for card in deck if card["id"] not in used]
        idx = 0
        for pid in ("opp", "mate", "opp2"):
            state["players"][pid]["hand"] = remaining[idx : idx + 5]
            idx += 5

        combo = guandan._evaluate_combo([four], state["level_rank"], state.get("config", {}))
        state["current_trick"] = {"player_id": "mate", "cards": [four["id"]], "combo": combo}

        pass_score = guandan._bot_score_play(state, "bot", None, depth=3)
        play_score = guandan._bot_score_play(state, "bot", [five["id"]], depth=3)

        self.assertGreater(pass_score, play_score)

    def test_low_teammate_single_allows_clean_one_step_relay(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp 2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["config"]["bot_mode"] = "heuristic"
        deck = guandan._full_deck()
        teammate_seven = self._pick_labels(deck, ["♦️7"])[0]
        clean_eight = self._pick_labels(deck, ["♠️8"])[0]
        state["players"]["bot"]["hand"] = [clean_eight] + self._pick_labels(
            deck,
            ["♠️10", "♥️10", "♠️Q", "♥️Q", "♠️3", "♥️3"],
        )
        state["players"]["opp"]["hand"] = deck[:8]
        del deck[:8]
        state["players"]["mate"]["hand"] = deck[:8]
        del deck[:8]
        state["players"]["opp2"]["hand"] = deck[:8]
        state["current_trick"] = {
            "player_id": "mate",
            "cards": [teammate_seven["id"]],
            "combo": guandan._evaluate_combo(
                [teammate_seven], state["level_rank"], state.get("config", {})
            ),
        }
        state["trick_plays"] = {"mate": [teammate_seven], "opp2": "pass"}
        state["pass_count"] = 1

        action = guandan.GuandanGame.bot_move(state, "bot")
        self.assertEqual(action, {"type": "play", "card_ids": [clean_eight["id"]]})

    def test_low_teammate_single_does_not_justify_large_jump(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp 2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["config"]["bot_mode"] = "heuristic"
        deck = guandan._full_deck()
        teammate_seven = self._pick_labels(deck, ["♦️7"])[0]
        state["players"]["bot"]["hand"] = self._pick_labels(
            deck,
            ["♠️J", "♠️Q", "♥️Q", "♠️3", "♥️3"],
        )
        state["players"]["opp"]["hand"] = deck[:8]
        del deck[:8]
        state["players"]["mate"]["hand"] = deck[:8]
        del deck[:8]
        state["players"]["opp2"]["hand"] = deck[:8]
        state["current_trick"] = {
            "player_id": "mate",
            "cards": [teammate_seven["id"]],
            "combo": guandan._evaluate_combo(
                [teammate_seven], state["level_rank"], state.get("config", {})
            ),
        }
        state["trick_plays"] = {"mate": [teammate_seven], "opp2": "pass"}
        state["pass_count"] = 1

        action = guandan.GuandanGame.bot_move(state, "bot")
        self.assertEqual(action.get("type"), "pass")

    def test_high_teammate_single_does_not_allow_even_one_step_relay(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp 2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["config"]["bot_mode"] = "heuristic"
        deck = guandan._full_deck()
        teammate_ten = self._pick_labels(deck, ["♦️10"])[0]
        clean_jack = self._pick_labels(deck, ["♠️J"])[0]
        state["players"]["bot"]["hand"] = [clean_jack] + self._pick_labels(
            deck,
            ["♠️Q", "♥️Q", "♠️3", "♥️3"],
        )
        state["players"]["opp"]["hand"] = deck[:8]
        del deck[:8]
        state["players"]["mate"]["hand"] = deck[:8]
        del deck[:8]
        state["players"]["opp2"]["hand"] = deck[:8]
        state["current_trick"] = {
            "player_id": "mate",
            "cards": [teammate_ten["id"]],
            "combo": guandan._evaluate_combo(
                [teammate_ten], state["level_rank"], state.get("config", {})
            ),
        }
        state["trick_plays"] = {"mate": [teammate_ten], "opp2": "pass"}
        state["pass_count"] = 1

        action = guandan.GuandanGame.bot_move(state, "bot")
        self.assertEqual(action.get("type"), "pass")

    def test_strong_teammate_pair_not_overtricked_by_split_ace_bomb(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["level_rank"] = 2
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        hand = [
            pick_label(label)
            for label in ["♦️A", "♥️A", "♠️A", "♣️A", "♥️K", "♦️K", "♠️K", "♥️Q", "♠️Q", "♦️J", "♠️J", "♠️10", "♠️8", "♥️6", "♥️6"]
        ]
        teammate_pair = [pick_label("♠️K"), pick_label("♣️K")]
        state["players"]["bot"]["hand"] = hand
        idx = 0
        for pid in ("opp", "mate", "opp2"):
            state["players"][pid]["hand"] = deck[idx : idx + 15]
            idx += 15

        state["current_trick"] = {
            "player_id": "mate",
            "cards": [card["id"] for card in teammate_pair],
            "combo": guandan._evaluate_combo(teammate_pair, state["level_rank"], state.get("config", {})),
        }

        aa_ids = [card["id"] for card in hand if guandan._card_label(card) in ("♦️A", "♥️A")]
        pass_score = guandan._bot_score_components(state, "bot", None, depth=4)
        play_score = guandan._bot_score_components(state, "bot", aa_ids, depth=4)
        self.assertIn("avoid_overtrick", play_score)
        self.assertGreater(pass_score["total"], play_score["total"])

        rollout_action = guandan._rollout_policy_action(state, "bot")
        self.assertEqual(rollout_action, {"type": "pass"})

        real_random = random.Random
        with mock.patch.object(guandan.random, "Random", side_effect=lambda *args, **kwargs: real_random(0)):
            action = guandan.GuandanGame.bot_move(state, "bot")

        self.assertEqual(action.get("type"), "pass")

    def test_teammate_high_single_protect_bonus_is_bounded(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot4"
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        hand = [
            pick_label(label)
            for label in [
                "🃏B",
                "♦️2",
                "♠️2",
                "♣️2",
                "♥️A",
                "♠️A",
                "♠️A",
                "♣️A",
                "♣️A",
                "♣️Q",
                "♦️Q",
                "♠️J",
                "♦️J",
                "♥️J",
                "♣️10",
                "♠️9",
                "♣️9",
                "♠️8",
                "♣️8",
                "♣️7",
                "♥️5",
                "♠️5",
                "♠️5",
                "♦️4",
                "♥️4",
                "♦️3",
                "♥️3",
            ]
        ]
        prior_card = pick_label("♦️Q")
        lead_card = pick_label("♥️K")
        state["players"]["bot4"]["hand"] = hand
        for pid, count in (("calvin", 20), ("bot2", 26), ("zhu", 27)):
            state["players"][pid]["hand"] = deck[:count]
            del deck[:count]

        state["current_trick"] = {
            "player_id": "bot2",
            "cards": [lead_card["id"]],
            "combo": guandan._evaluate_combo([lead_card], state["level_rank"], state.get("config", {})),
        }
        state["pass_count"] = 1
        state["trick_plays"] = {"calvin": [prior_card], "bot2": [lead_card], "zhu": "pass"}
        state["seen_cards"] = [prior_card["id"], lead_card["id"]]
        state["visible_card_id"] = None
        state["known_card_owners"] = {}
        self._assert_consistent_card_zones(state)

        pass_score = guandan._bot_score_components(state, "bot4", None, depth=2)
        big_joker = next(card["id"] for card in hand if guandan._card_label(card) == "🃏B")
        joker_score = guandan._bot_score_components(state, "bot4", [big_joker], depth=2)

        self.assertLess(pass_score.get("protect_teammate", 0.0), 12.0)
        self.assertLess(joker_score.get("avoid_overtrick", 0.0), 20.0)
        self.assertGreater(pass_score["total"], joker_score["total"])

        action = guandan.GuandanGame.bot_move(state, "bot4")
        self.assertEqual(action.get("type"), "pass")

    def test_uncertain_straight_overtrick_defaults_to_pass_when_teammate_leads(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "bot3", "name": "Bot 3", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot4"
        state["config"]["bot_mode"] = "heuristic"
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        calvin_straight = [pick_label(label) for label in ["♣️2", "♦️3", "♦️4", "♠️5", "♣️6"]]
        teammate_straight = [pick_label(label) for label in ["♦️6", "♣️7", "♣️8", "♠️9", "♣️10"]]
        bot4_hand = [
            pick_label(label)
            for label in [
                "🃏S",
                "♣️2", "♠️2", "♥️2",
                "♠️A", "♦️K", "♣️Q", "♦️J", "♠️J", "♦️J", "♦️10",
                "♥️7", "♥️6", "♦️6", "♠️6", "♠️5", "♥️5", "♦️5",
                "♣️4", "♣️3", "♥️3", "♠️3", "♦️3", "♥️3",
            ]
        ]
        state["players"]["bot4"]["hand"] = bot4_hand
        state["players"]["calvin"]["hand"] = deck[:14]
        del deck[:14]
        state["players"]["bot2"]["hand"] = deck[:18]
        del deck[:18]
        state["players"]["bot3"]["hand"] = deck[:20]

        state["current_trick"] = {
            "player_id": "bot2",
            "cards": [card["id"] for card in teammate_straight],
            "combo": guandan._evaluate_combo(teammate_straight, state["level_rank"], state.get("config", {})),
        }
        state["trick_plays"] = {
            "calvin": calvin_straight,
            "bot2": teammate_straight,
            "bot3": "pass",
        }

        overtrick_ids = [
            next(card["id"] for card in bot4_hand if guandan._card_label(card) == label)
            for label in ("♦️10", "♦️J", "♣️Q", "♦️K", "♠️A")
        ]
        pass_components = guandan._bot_score_components(state, "bot4", None, depth=4)
        play_components = guandan._bot_score_components(state, "bot4", overtrick_ids, depth=4)

        self.assertIn("protect_teammate", pass_components)
        self.assertIn("avoid_overtrick", play_components)
        self.assertGreater(pass_components["total"], play_components["total"])

        action = guandan.GuandanGame.bot_move(state, "bot4")
        self.assertEqual(action.get("type"), "pass")

    def test_small_teammate_straight_passes_when_next_enemy_can_likely_overstraight(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "bot3", "name": "Bot 3", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot4"
        state["config"]["bot_mode"] = "heuristic"
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        teammate_straight = [pick_label(label) for label in ["♠️4", "♥️5", "♠️6", "♥️7", "♠️8"]]
        bot4_hand = [
            pick_label(label)
            for label in [
                "♣️5", "♦️6", "♣️7", "♦️8", "♣️9",
                "♠️A", "♥️A", "♣️K", "♦️K", "♣️Q", "♦️Q", "♣️J", "♦️J",
                "♣️4", "♦️4", "♣️3", "♦️3",
            ]
        ]
        bot3_hand = [
            pick_label(label)
            for label in [
                "♠️9", "♥️10", "♠️J", "♥️Q", "♠️K",
                "♠️3", "♥️3", "♠️10", "♥️10", "♠️2", "♥️2",
            ]
        ]

        state["players"]["bot4"]["hand"] = bot4_hand
        state["players"]["bot3"]["hand"] = bot3_hand
        state["players"]["calvin"]["hand"] = deck[:17]
        del deck[:17]
        state["players"]["bot2"]["hand"] = deck[:17]

        state["current_trick"] = {
            "player_id": "bot2",
            "cards": [card["id"] for card in teammate_straight],
            "combo": guandan._evaluate_combo(teammate_straight, state["level_rank"], state.get("config", {})),
        }
        state["trick_plays"] = {"bot2": teammate_straight}

        overtrick_ids = [
            next(card["id"] for card in bot4_hand if guandan._card_label(card) == label)
            for label in ("♣️5", "♦️6", "♣️7", "♦️8", "♣️9")
        ]
        pass_components = guandan._bot_score_components(state, "bot4", None, depth=4)
        play_components = guandan._bot_score_components(state, "bot4", overtrick_ids, depth=4)

        self.assertIn("avoid_overtrick", play_components)
        self.assertGreater(pass_components["total"], play_components["total"])

        action = guandan.GuandanGame.bot_move(state, "bot4")
        self.assertEqual(action.get("type"), "pass")

    def test_can_take_teammate_straight_when_higher_straights_are_publicly_exhausted(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "bot3", "name": "Bot 3", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot4"
        state["config"]["bot_mode"] = "heuristic"
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        teammate_straight = [pick_label(label) for label in ["♦️6", "♣️7", "♣️8", "♠️9", "♣️10"]]
        bot4_hand = [
            pick_label(label)
            for label in [
                "♦️10", "♦️J", "♣️Q", "♦️K", "♠️A",
                "♠️A", "♥️A", "♣️A",
                "♠️K", "♥️K", "♠️Q", "♥️Q",
                "♠️5", "♥️5", "♣️5", "♠️3", "♥️3",
            ]
        ]
        bot3_hand = [pick_label(label) for label in ["♣️4", "♦️4"]]
        calvin_hand = [pick_label(label) for label in ["♠️6", "♥️6", "♥️7", "♦️7"]]

        state["players"]["bot4"]["hand"] = bot4_hand
        state["players"]["bot3"]["hand"] = bot3_hand
        state["players"]["calvin"]["hand"] = calvin_hand
        state["players"]["bot2"]["hand"] = deck[:17]

        state["current_trick"] = {
            "player_id": "bot2",
            "cards": [card["id"] for card in teammate_straight],
            "combo": guandan._evaluate_combo(teammate_straight, state["level_rank"], state.get("config", {})),
        }
        state["trick_plays"] = {"bot2": teammate_straight}
        state["seen_cards"] = [card["id"] for card in teammate_straight + calvin_hand]
        state["round_memories"] = [
            {
                "round_number": 1,
                "tricks": [
                    {
                        "actions": [
                            {"player_id": "calvin", "type": "play", "combo_type": "full_house", "cards": [], "hand_count_after": 9},
                            {"player_id": "bot3", "type": "play", "combo_type": "three", "cards": [], "hand_count_after": 5},
                            {"player_id": "calvin", "type": "play", "combo_type": "three", "cards": [], "hand_count_after": 6},
                        ]
                    }
                ],
            }
        ]

        overtrick_ids = [
            next(card["id"] for card in bot4_hand if guandan._card_label(card) == label)
            for label in ("♦️10", "♦️J", "♣️Q", "♦️K", "♠️A")
        ]
        pass_components = guandan._bot_score_components(state, "bot4", None, depth=4)
        play_components = guandan._bot_score_components(state, "bot4", overtrick_ids, depth=4)

        self.assertIn("avoid_overtrick", play_components)
        self.assertGreater(play_components["total"], pass_components["total"])

        action = guandan.GuandanGame.bot_move(state, "bot4")
        self.assertEqual(action.get("type"), "play")
        chosen_labels = sorted(
            guandan._card_label(guandan._map_hand_by_id(bot4_hand)[cid])
            for cid in action.get("card_ids", [])
        )
        self.assertEqual(chosen_labels, sorted(["♦️10", "♦️J", "♣️Q", "♦️K", "♠️A"]))

    def test_mcts_does_not_bomb_teammate_early_when_only_bomb_can_beat(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        bomb_labels = ["♠️5", "♥️5", "♣️5", "♦️5"]
        filler_labels = ["♣️3", "♦️3", "♠️4", "♣️6", "♠️6", "♥️8", "♣️8", "♠️9", "♣️9", "♣️J", "♥️K", "♣️2", "♥️2", "♦️2"]
        state["players"]["bot"]["hand"] = [pick_label(label) for label in bomb_labels + filler_labels]

        small_joker = pick_label("🃏S")
        idx = 0
        for pid in ("opp", "mate", "opp2"):
            state["players"][pid]["hand"] = deck[idx : idx + 14]
            idx += 14

        state["current_trick"] = {
            "player_id": "mate",
            "cards": [small_joker["id"]],
            "combo": guandan._evaluate_combo([small_joker], state["level_rank"], state.get("config", {})),
        }

        pass_score = guandan._bot_score_play(state, "bot", None, depth=4)
        bomb_ids = [card["id"] for card in state["players"]["bot"]["hand"] if guandan._card_label(card) in set(bomb_labels)]
        bomb_score = guandan._bot_score_play(state, "bot", bomb_ids, depth=4)
        self.assertGreater(pass_score, bomb_score)

        real_random = random.Random
        with mock.patch.object(guandan.random, "Random", side_effect=lambda *args, **kwargs: real_random(0)):
            action = guandan.GuandanGame.bot_move(state, "bot")

        self.assertEqual(action.get("type"), "pass")

    def test_does_not_bomb_enemy_overcall_when_teammate_can_retake_same_lane(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot2"
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        bot_hand = [
            pick_label(label)
            for label in [
                "♣️J", "♥️J", "♦️J", "♠️J",
                "🃏B", "🃏S", "♠️2", "♣️2",
                "♦️A", "♥️A", "♣️10", "♣️9",
                "♣️8", "♣️7", "♦️7", "♠️6", "♣️6", "♠️5", "♣️5",
            ]
        ]
        bot3_hand = [
            pick_label(label)
            for label in [
                "♠️4", "♥️4", "♣️4",
                "♠️K", "♥️K", "♣️K",
                "♠️A", "♥️Q", "♣️Q", "♠️9", "♥️9", "♠️8", "♥️8", "♠️7", "♥️7",
            ]
        ]
        calvin_hand = [
            pick_label(label)
            for label in [
                "♥️6", "♣️6", "♦️6",
                "♠️10", "♥️10", "♣️10",
                "♠️5", "♥️5", "♣️5", "♦️5",
                "♠️3", "♥️3", "♣️3", "♦️3", "♦️9",
            ]
        ]
        zhu_hand = deck[:15]

        teammate_three = [card for card in bot3_hand if guandan._card_label(card) in ("♠️4", "♥️4", "♣️4")]
        enemy_three = [card for card in calvin_hand if guandan._card_label(card) in ("♥️6", "♣️6", "♦️6")]
        teammate_three_ids = {card["id"] for card in teammate_three}
        enemy_three_ids = {card["id"] for card in enemy_three}
        state["players"]["bot2"]["hand"] = bot_hand
        state["players"]["bot3"]["hand"] = [
            card for card in bot3_hand if card["id"] not in teammate_three_ids
        ]
        state["players"]["calvin"]["hand"] = [
            card for card in calvin_hand if card["id"] not in enemy_three_ids
        ]
        state["players"]["zhu"]["hand"] = zhu_hand

        current_combo = guandan._evaluate_combo(enemy_three, state["level_rank"], state.get("config", {}))
        state["current_trick"] = {
            "player_id": "calvin",
            "cards": [card["id"] for card in enemy_three],
            "combo": current_combo,
        }
        state["trick_plays"] = {
            "bot3": teammate_three,
            "calvin": enemy_three,
        }
        state["seen_cards"] = [card["id"] for card in teammate_three + enemy_three]
        state["visible_card_id"] = None
        # Certainty about a partner's next reply requires public ownership.
        state["known_card_owners"] = {
            card["id"]: "bot3" for card in state["players"]["bot3"]["hand"]
        }
        self._assert_consistent_card_zones(state)

        bomb_ids = [card["id"] for card in bot_hand if guandan._card_label(card) in ("♣️J", "♥️J", "♦️J", "♠️J")]
        pass_components = guandan._bot_score_components(state, "bot2", None, depth=4)
        bomb_components = guandan._bot_score_components(state, "bot2", bomb_ids, depth=4)

        self.assertLess(bomb_components.get("respect_teammate_lane", 0.0), 0.0)
        self.assertGreater(pass_components["total"], bomb_components["total"])

        action = guandan.GuandanGame.bot_move(state, "bot2")
        self.assertEqual(action.get("type"), "pass")

    def test_passes_high_full_house_when_teammate_can_retake_lane(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot2"
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        bot_hand = [
            pick_label(label)
            for label in [
                "♠️2", "♣️2", "♦️2",
                "♠️3", "♥️3",
                "♣️A", "♦️A", "♣️K", "♦️K",
                "♣️Q", "♦️Q", "♣️J", "♦️J",
                "♣️9", "♦️9", "♣️8", "♦️8",
            ]
        ]
        bot3_remaining = [
            pick_label(label)
            for label in [
                "♠️K", "♥️K", "♣️K", "♠️A", "♥️A",
                "♠️Q", "♥️Q", "♠️J",
            ]
        ]
        calvin_remaining = [
            pick_label(label)
            for label in [
                "♠️10", "♥️10", "♣️10", "♦️10",
                "♠️8", "♥️8", "♠️4", "♥️4",
            ]
        ]
        teammate_full_house = [
            pick_label(label)
            for label in ("♠️3", "♦️3", "♣️3", "♠️7", "♥️7")
        ]
        enemy_full_house = [
            pick_label(label)
            for label in ("♠️5", "♥️5", "♣️5", "♠️6", "♥️6")
        ]
        zhu_hand = deck[:13]

        state["players"]["bot2"]["hand"] = bot_hand
        state["players"]["bot3"]["hand"] = bot3_remaining
        state["players"]["calvin"]["hand"] = calvin_remaining
        state["players"]["zhu"]["hand"] = zhu_hand

        current_combo = guandan._evaluate_combo(enemy_full_house, state["level_rank"], state.get("config", {}))
        state["current_trick"] = {
            "player_id": "calvin",
            "cards": [card["id"] for card in enemy_full_house],
            "combo": current_combo,
        }
        state["trick_plays"] = {
            "bot3": teammate_full_house,
            "calvin": enemy_full_house,
        }
        state["seen_cards"] = [card["id"] for card in teammate_full_house + enemy_full_house]
        state["visible_card_id"] = None
        # Certainty about a partner's next reply requires public ownership.
        state["known_card_owners"] = {
            card["id"]: "bot3" for card in state["players"]["bot3"]["hand"]
        }
        self._assert_consistent_card_zones(state)

        high_full_house_ids = [
            next(card["id"] for card in bot_hand if guandan._card_label(card) == label)
            for label in ("♠️2", "♣️2", "♦️2", "♠️3", "♥️3")
        ]
        pass_components = guandan._bot_score_components(state, "bot2", None, depth=4)
        play_components = guandan._bot_score_components(state, "bot2", high_full_house_ids, depth=4)

        self.assertLess(play_components.get("defer_teammate_lane", 0.0), 0.0)
        self.assertGreater(pass_components["total"], play_components["total"])

        action = guandan.GuandanGame.bot_move(state, "bot2")
        self.assertEqual(action.get("type"), "pass")

    def test_lead_candidates_prioritize_combo_over_single(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["current_trick"] = None
        deck = guandan._full_deck()

        hand = [
            next(card for card in deck if card.get("rank") == 5 and card.get("suit") == "spades"),
            next(card for card in deck if card.get("rank") == 5 and card.get("suit") == "hearts"),
            next(card for card in deck if card.get("rank") == 5 and card.get("suit") == "clubs"),
            next(card for card in deck if card.get("rank") == 7 and card.get("suit") == "spades"),
            next(card for card in deck if card.get("rank") == 7 and card.get("suit") == "hearts"),
            next(card for card in deck if card.get("rank") == 13 and card.get("suit") == "spades"),
        ]
        state["players"]["bot"]["hand"] = hand
        used = {card["id"] for card in hand}
        remaining = [card for card in deck if card["id"] not in used]
        idx = 0
        for pid in ("opp", "mate", "opp2"):
            state["players"][pid]["hand"] = remaining[idx : idx + 6]
            idx += 6

        actions = guandan._candidate_actions(state, "bot", 3)
        self.assertTrue(actions)
        first = actions[0]
        self.assertEqual(first.get("type"), "play")
        combo = guandan._evaluate_combo(
            [card for card in hand if card["id"] in first.get("card_ids", [])],
            state["level_rank"],
            state.get("config", {}),
        )
        self.assertEqual(combo["type"], "full_house")

    def test_rollout_lead_prefers_combo_over_first_single_hint(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["current_trick"] = None
        deck = guandan._full_deck()

        hand = [
            next(card for card in deck if card.get("rank") == 6 and card.get("suit") == "spades"),
            next(card for card in deck if card.get("rank") == 6 and card.get("suit") == "hearts"),
            next(card for card in deck if card.get("rank") == 6 and card.get("suit") == "clubs"),
            next(card for card in deck if card.get("rank") == 8 and card.get("suit") == "spades"),
            next(card for card in deck if card.get("rank") == 8 and card.get("suit") == "hearts"),
            next(card for card in deck if card.get("rank") == 12 and card.get("suit") == "spades"),
        ]
        state["players"]["bot"]["hand"] = hand
        used = {card["id"] for card in hand}
        remaining = [card for card in deck if card["id"] not in used]
        idx = 0
        for pid in ("opp", "mate", "opp2"):
            state["players"][pid]["hand"] = remaining[idx : idx + 6]
            idx += 6

        action = guandan._rollout_policy_action(state, "bot")
        self.assertEqual(action.get("type"), "play")
        combo = guandan._evaluate_combo(
            [card for card in hand if card["id"] in action.get("card_ids", [])],
            state["level_rank"],
            state.get("config", {}),
        )
        self.assertEqual(combo["type"], "full_house")

    def test_lead_candidates_defer_weak_low_single_that_breaks_pair(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["current_trick"] = None
        deck = guandan._full_deck()

        labels = [
            "♣️K",
            "♠️K",
            "♥️K",
            "♦️10",
            "♥️10",
            "♥️9",
            "♠️9",
            "♥️8",
            "♣️8",
            "♦️8",
            "♦️4",
            "♥️4",
            "♠️3",
            "♥️3",
            "♣️3",
        ]

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        hand = [pick_label(label) for label in labels]
        state["players"]["bot"]["hand"] = hand
        idx = 0
        for pid in ("opp", "mate", "opp2"):
            state["players"][pid]["hand"] = deck[idx : idx + 9]
            idx += 9

        hand_map = guandan._map_hand_by_id(hand)
        ranked_options = guandan._rank_lead_options(
            state,
            "bot",
            guandan._list_hint_options(state, "bot"),
        )
        ranked_labels = [
            [guandan._card_label(hand_map[cid]) for cid in cards]
            for cards in ranked_options
        ]
        actions = guandan._candidate_actions(state, "bot", 10)
        play_labels = []
        for action in actions:
            if action.get("type") != "play":
                continue
            play_labels.append([guandan._card_label(hand_map[cid]) for cid in action.get("card_ids", [])])

        self.assertIn(["♦️4", "♥️4"], play_labels)
        low_single_positions = [idx for idx, labels in enumerate(ranked_labels) if labels in (["♥️4"], ["♦️4"])]
        self.assertTrue(low_single_positions)
        self.assertLess(ranked_labels.index(["♦️4", "♥️4"]), min(low_single_positions))

    def test_shape_transition_penalizes_breaking_pair_for_single(self):
        deck = guandan._full_deck()
        level_rank = 2
        hand = [
            next(card for card in deck if card.get("rank") == 5 and card.get("suit") == "spades"),
            next(card for card in deck if card.get("rank") == 5 and card.get("suit") == "hearts"),
            next(card for card in deck if card.get("rank") == 7 and card.get("suit") == "clubs"),
            next(card for card in deck if card.get("rank") == 9 and card.get("suit") == "diamonds"),
        ]
        break_pair = guandan._shape_transition_score(hand, [hand[0]["id"]], level_rank)
        consume_single = guandan._shape_transition_score(hand, [hand[2]["id"]], level_rank)
        self.assertGreater(consume_single, break_pair)

    def test_opponent_lead_more_willing_to_takeover_now(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        deck = guandan._full_deck()

        four = next(card for card in deck if card.get("rank") == 4 and card.get("suit") == "spades")
        five = next(card for card in deck if card.get("rank") == 5 and card.get("suit") == "spades")
        five_pair = next(card for card in deck if card.get("rank") == 5 and card.get("suit") == "hearts")
        ace = next(card for card in deck if card.get("rank") == 14 and card.get("suit") == "clubs")
        king = next(card for card in deck if card.get("rank") == 13 and card.get("suit") == "diamonds")
        state["players"]["bot"]["hand"] = [five, five_pair, ace, king]
        used = {card["id"] for card in state["players"]["bot"]["hand"]} | {four["id"]}
        remaining = [card for card in deck if card["id"] not in used]
        idx = 0
        for pid in ("opp", "mate", "opp2"):
            state["players"][pid]["hand"] = remaining[idx : idx + 4]
            idx += 4

        combo = guandan._evaluate_combo([four], state["level_rank"], state.get("config", {}))
        state["current_trick"] = {"player_id": "opp", "cards": [four["id"]], "combo": combo}

        pass_components = guandan._bot_score_components(state, "bot", None, depth=4)
        play_components = guandan._bot_score_components(state, "bot", [ace["id"]], depth=4)
        self.assertIn("pass_opportunity_cost", pass_components)
        self.assertIn("seize_tempo", play_components)
        self.assertGreater(play_components["total"], pass_components["total"])

    def test_mcts_pair_response_prefers_natural_pair_over_pass_and_small_jokers(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        state["players"]["bot"]["hand"] = [
            pick_label(label)
            for label in ["🃏S", "🃏S", "♠️Q", "♥️Q", "♠️6", "♥️6", "♣️5", "♦️5", "♣️4", "♦️4"]
        ]
        idx = 0
        for pid in ("opp", "mate", "opp2"):
            state["players"][pid]["hand"] = deck[idx : idx + 10]
            idx += 10

        pair_eight = [pick_label("♠️8"), pick_label("♥️8")]
        state["current_trick"] = {
            "player_id": "opp",
            "cards": [card["id"] for card in pair_eight],
            "combo": guandan._evaluate_combo(pair_eight, state["level_rank"], state.get("config", {})),
        }

        real_random = random.Random
        with mock.patch.object(guandan.random, "Random", side_effect=lambda *args, **kwargs: real_random(0)):
            action = guandan.GuandanGame.bot_move(state, "bot")

        self.assertEqual(action.get("type"), "play")
        chosen = state.get("bot_explain", {}).get("bot", {}).get("chosen", {}).get("cards", [])
        self.assertEqual(chosen, ["♠️Q", "♥️Q"])

    def test_mcts_preserves_bomb_against_small_joker_when_pass_is_better(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        state["players"]["bot"]["hand"] = [
            pick_label(label)
            for label in ["♠️9", "♥️9", "♣️9", "♦️9", "♠️A", "♥️A", "♠️K", "♥️K", "♠️Q", "♥️Q"]
        ]
        idx = 0
        for pid in ("opp", "mate", "opp2"):
            state["players"][pid]["hand"] = deck[idx : idx + 10]
            idx += 10

        small_joker = pick_label("🃏S")
        state["current_trick"] = {
            "player_id": "opp",
            "cards": [small_joker["id"]],
            "combo": guandan._evaluate_combo([small_joker], state["level_rank"], state.get("config", {})),
        }

        real_random = random.Random
        with mock.patch.object(guandan.random, "Random", side_effect=lambda *args, **kwargs: real_random(0)):
            action = guandan.GuandanGame.bot_move(state, "bot")

        self.assertEqual(action.get("type"), "pass")
        chosen = state.get("bot_explain", {}).get("bot", {}).get("chosen", {}).get("cards", [])
        self.assertEqual(chosen, ["Pass"])

    def test_mcts_bombs_small_joker_when_seen_cards_remove_all_larger_overbombs(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        bomb_labels = ["♠️9", "♥️9", "♣️9", "♦️9"]
        tail_labels = ["♠️A", "♥️A", "♠️K", "♥️K", "♠️Q", "♥️Q"]
        state["players"]["bot"]["hand"] = [pick_label(label) for label in bomb_labels + tail_labels]
        state["seen_cards"] = [
            pick_label(label)["id"]
            for label in [
                "🃏B",
                "♠️10",
                "♥️10",
                "♣️10",
                "♦️10",
                "♠️J",
                "♥️J",
                "♣️J",
                "♦️J",
                "♣️Q",
                "♦️Q",
                "♣️K",
                "♦️K",
                "♦️A",
                "♠️2",
                "♥️2",
                "♣️2",
                "♦️2",
            ]
        ]
        for pid in ("opp", "mate", "opp2"):
            state["players"][pid]["hand"] = deck[:8]
            del deck[:8]

        small_joker = pick_label("🃏S")
        state["current_trick"] = {
            "player_id": "opp",
            "cards": [small_joker["id"]],
            "combo": guandan._evaluate_combo([small_joker], state["level_rank"], state.get("config", {})),
        }
        state["round_memories"] = [
            {
                "round_number": 1,
                "tricks": [
                    {
                        "actions": [
                            {
                                "player_id": "opp",
                                "type": "play",
                                "combo_type": "single",
                                "cards": [{"label": "♦️A", "rank": 14, "suit": "diamonds", "joker": None, "is_wild": False}],
                                "hand_count_after": 9,
                            },
                            {
                                "player_id": "opp2",
                                "type": "play",
                                "combo_type": "pair",
                                "cards": [
                                    {"label": "♣️K", "rank": 13, "suit": "clubs", "joker": None, "is_wild": False},
                                    {"label": "♦️K", "rank": 13, "suit": "diamonds", "joker": None, "is_wild": False},
                                ],
                                "hand_count_after": 8,
                            },
                        ]
                    }
                ],
            }
        ]

        bomb_ids = [card["id"] for card in state["players"]["bot"]["hand"] if guandan._card_label(card) in set(bomb_labels)]
        pass_score = guandan._bot_score_play(state, "bot", None, depth=4)
        bomb_score = guandan._bot_score_play(state, "bot", bomb_ids, depth=4)
        self.assertGreater(bomb_score, pass_score)

        real_random = random.Random
        with mock.patch.object(guandan.random, "Random", side_effect=lambda *args, **kwargs: real_random(0)):
            action = guandan.GuandanGame.bot_move(state, "bot")

        self.assertEqual(action.get("type"), "play")
        chosen = state.get("bot_explain", {}).get("bot", {}).get("chosen", {}).get("cards", [])
        self.assertEqual(chosen, bomb_labels)

    def test_mcts_preserves_bomb_against_small_joker_when_tail_is_low_three_pairs_and_history_is_structured(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        bomb_labels = ["♠️9", "♥️9", "♣️9", "♦️9"]
        tail_labels = ["♠️3", "♥️3", "♠️4", "♥️4", "♠️5", "♥️5", "♣️6"]
        state["players"]["bot"]["hand"] = [pick_label(label) for label in bomb_labels + tail_labels]
        state["seen_cards"] = [pick_label("♦️A")["id"]]
        for pid in ("opp", "mate", "opp2"):
            state["players"][pid]["hand"] = deck[:8]
            del deck[:8]

        small_joker = pick_label("🃏S")
        state["current_trick"] = {
            "player_id": "opp",
            "cards": [small_joker["id"]],
            "combo": guandan._evaluate_combo([small_joker], state["level_rank"], state.get("config", {})),
        }
        state["round_memories"] = [
            {
                "round_number": 1,
                "tricks": [
                    {
                        "actions": [
                            {
                                "player_id": "opp2",
                                "type": "play",
                                "combo_type": "pair",
                                "cards": [
                                    {"label": "♠️6", "rank": 6, "suit": "spades", "joker": None, "is_wild": False},
                                    {"label": "♥️6", "rank": 6, "suit": "hearts", "joker": None, "is_wild": False},
                                ],
                                "hand_count_after": 8,
                            },
                            {
                                "player_id": "opp2",
                                "type": "play",
                                "combo_type": "three",
                                "cards": [
                                    {"label": "♠️7", "rank": 7, "suit": "spades", "joker": None, "is_wild": False},
                                    {"label": "♥️7", "rank": 7, "suit": "hearts", "joker": None, "is_wild": False},
                                    {"label": "♣️7", "rank": 7, "suit": "clubs", "joker": None, "is_wild": False},
                                ],
                                "hand_count_after": 5,
                            },
                        ]
                    }
                ],
            }
        ]

        bomb_ids = [card["id"] for card in state["players"]["bot"]["hand"] if guandan._card_label(card) in set(bomb_labels)]
        pass_score = guandan._bot_score_play(state, "bot", None, depth=4)
        bomb_score = guandan._bot_score_play(state, "bot", bomb_ids, depth=4)
        self.assertGreater(pass_score, bomb_score)

        real_random = random.Random
        with mock.patch.object(guandan.random, "Random", side_effect=lambda *args, **kwargs: real_random(0)):
            action = guandan.GuandanGame.bot_move(state, "bot")

        self.assertEqual(action.get("type"), "pass")
        chosen = state.get("bot_explain", {}).get("bot", {}).get("chosen", {}).get("cards", [])
        self.assertEqual(chosen, ["Pass"])

    def test_passes_on_level_single_when_teammate_might_hold_unseen_joker(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp2", "name": "Opp2", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp", "name": "Opp", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["level_rank"] = 2
        state["dealer_team"] = "A"
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        lead_card = pick_label("♣️2")
        state["current_trick"] = {
            "player_id": "opp",
            "cards": [lead_card["id"]],
            "combo": guandan._evaluate_combo([lead_card], state["level_rank"], state.get("config", {})),
        }
        bomb_labels = ["♠️5", "♥️5", "♣️5", "♦️5"]
        filler_labels = ["♠️A", "♣️K", "♠️10", "♣️8", "♣️7", "♠️6", "♣️4", "♥️3"]
        state["players"]["bot"]["hand"] = [pick_label(label) for label in bomb_labels + filler_labels]
        state["players"]["mate"]["hand"] = [
            pick_label(label)
            for label in ["♠️Q", "♣️J", "♥️9", "♣️9", "♦️8", "♠️7", "♥️6", "♣️6", "♦️4", "♠️3", "♦️3", "♥️4"]
        ]
        state["players"]["opp"]["hand"] += [
            pick_label(label)
            for label in ["♠️K", "♥️Q", "♣️10", "♦️10", "♥️8", "♠️8", "♦️7", "♥️7", "♠️4", "♣️4", "♦️4"]
        ]
        state["players"]["opp2"]["hand"] = [pick_label("🃏B"), pick_label("🃏S")] + deck[:10]

        bomb_ids = [card["id"] for card in state["players"]["bot"]["hand"] if guandan._card_label(card) in set(bomb_labels)]
        teammate_prob = guandan._teammate_future_control_probability(state, "bot")
        pass_score = guandan._bot_score_play(state, "bot", None, depth=4)
        bomb_score = guandan._bot_score_play(state, "bot", bomb_ids, depth=4)

        self.assertGreater(teammate_prob, 0.2)
        self.assertGreater(pass_score, bomb_score)

        real_random = random.Random
        with mock.patch.object(guandan.random, "Random", side_effect=lambda *args, **kwargs: real_random(0)):
            action = guandan.GuandanGame.bot_move(state, "bot")

        self.assertEqual(action.get("type"), "pass")

    def test_response_does_not_pass_when_opponent_sits_between_bot_and_teammate(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "B"
        state["level_rank"] = 2
        state["current_turn"] = "bot3"

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        state["players"]["bot3"]["hand"] = [
            pick_label(label)
            for label in [
                "🃏S",
                "♥️A",
                "♠️A",
                "♣️K",
                "♦️K",
                "♦️Q",
                "♣️Q",
                "♦️J",
                "♥️J",
                "♠️J",
                "♥️J",
                "♦️J",
                "♥️10",
                "♥️10",
                "♠️10",
                "♥️4",
                "♣️4",
                "♣️4",
                "♣️3",
                "♠️3",
                "♣️3",
            ]
        ]
        state["players"]["calvin"]["hand"] = deck[:19]
        del deck[:19]
        state["players"]["zhu"]["hand"] = deck[:21]
        del deck[:21]
        state["players"]["bot4"]["hand"] = deck[:10]
        del deck[:10]

        lead = pick_label("♦️6")
        state["current_trick"] = {
            "player_id": "calvin",
            "cards": [lead["id"]],
            "combo": guandan._evaluate_combo([lead], state["level_rank"], state.get("config", {})),
        }
        state["trick_plays"] = {"calvin": [lead]}

        # The hands above replace the random opening deal. Its face-up card
        # owner and memories are no longer valid public evidence for this test.
        held_ids = {card["id"] for player in state["players"].values() for card in player["hand"]}
        state.update(
            known_card_owners={}, visible_card_id=None, round_memories=[],
            seen_cards=[card["id"] for card in guandan._full_deck() if card["id"] not in held_ids],
        )

        pass_components = guandan._bot_score_components(state, "bot3", None, depth=3)
        self.assertIn("pass_lane_concession", pass_components)

        real_random = random.Random
        with mock.patch.object(guandan.random, "Random", side_effect=lambda *args, **kwargs: real_random(0)):
            action = guandan.GuandanGame.bot_move(state, "bot3")

        self.assertEqual(action.get("type"), "play")
        hand_map = guandan._map_hand_by_id(state["players"]["bot3"]["hand"])
        chosen_cards = [hand_map[cid] for cid in action.get("card_ids", []) if cid in hand_map]
        chosen_combo = guandan._evaluate_combo(chosen_cards, state["level_rank"], state.get("config", {}))
        self.assertEqual(chosen_combo.get("type"), "single")

    def test_single_response_does_not_spend_wild_or_joker_when_natural_control_pass_is_available(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot2"

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        state["players"]["bot2"]["hand"] = [
            pick_label(label)
            for label in [
                "🃏S",
                "♦️2",
                "♥️2",
                "♣️2",
                "♣️A",
                "♠️A",
                "♠️A",
                "♦️A",
                "♦️A",
                "♣️K",
                "♦️K",
                "♠️K",
                "♥️K",
                "♣️Q",
                "♠️J",
                "♣️J",
                "♦️9",
                "♠️8",
                "♥️8",
                "♣️8",
                "♦️7",
                "♣️4",
                "♦️4",
                "♦️3",
                "♣️3",
                "♥️3",
            ]
        ]
        state["players"]["calvin"]["hand"] = deck[:25]
        del deck[:25]
        state["players"]["zhu"]["hand"] = deck[:26]
        del deck[:26]
        state["players"]["bot3"]["hand"] = deck[:26]
        del deck[:26]

        lead = pick_label("♦️Q")
        state["current_trick"] = {
            "player_id": "calvin",
            "cards": [lead["id"]],
            "combo": guandan._evaluate_combo([lead], state["level_rank"], state.get("config", {})),
        }

        # Preserve this exact-world conservation case as public information.
        state["known_card_owners"] = {
            card["id"]: pid for pid, player in state["players"].items()
            if pid != "bot2" for card in player["hand"]
        }
        real_random = random.Random
        with mock.patch.object(guandan.random, "Random", side_effect=lambda *args, **kwargs: real_random(0)):
            action = guandan.GuandanGame.bot_move(state, "bot2")

        explain = state.get("bot_explain", {}).get("bot2", {})
        chosen = explain.get("chosen", {}).get("cards", [])
        self.assertNotIn(chosen, (["♥️2"], ["🃏S"]))
        if action.get("type") == "play":
            hand_map = guandan._map_hand_by_id(state["players"]["bot2"]["hand"])
            chosen_cards = [hand_map[cid] for cid in action.get("card_ids", []) if cid in hand_map]
            self.assertFalse(any(card.get("joker") == "small" for card in chosen_cards))
            self.assertFalse(any(guandan._is_wild(card, state["level_rank"]) for card in chosen_cards))

    def test_single_response_spends_small_joker_to_retake_initiative_when_natural_alts_break_control(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "wan", "name": "万", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "B"
        state["level_rank"] = 2
        state["current_turn"] = "bot4"
        state["config"]["bot_mode"] = "heuristic"

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        state["players"]["bot4"]["hand"] = [
            pick_label(label)
            for label in [
                "🃏S", "♠️2", "♣️2", "♥️A", "♣️A", "♣️A", "♠️A", "♣️Q", "♦️Q",
                "♠️J", "♥️J", "♦️J", "♣️J", "♠️10", "♥️10", "♥️9", "♣️9", "♥️9",
                "♠️5", "♣️5", "♦️4",
            ]
        ]
        for pid, count in (("calvin", 18), ("bot2", 25), ("wan", 25)):
            state["players"][pid]["hand"] = deck[:count]
            del deck[:count]

        lead = pick_label("♦️Q")
        state["current_trick"] = {
            "player_id": "wan",
            "cards": [lead["id"]],
            "combo": guandan._evaluate_combo([lead], state["level_rank"], state.get("config", {})),
        }

        small_joker = next(card for card in state["players"]["bot4"]["hand"] if card.get("joker") == "small")
        pass_score = guandan._bot_score_play(state, "bot4", None, depth=3)
        joker_score = guandan._bot_score_play(state, "bot4", [small_joker["id"]], depth=3)
        self.assertGreater(joker_score, pass_score)

        real_random = random.Random
        with mock.patch.object(guandan.random, "Random", side_effect=lambda *args, **kwargs: real_random(0)):
            action = guandan.GuandanGame.bot_move(state, "bot4")

        self.assertEqual(action.get("type"), "play")
        hand_map = guandan._map_hand_by_id(state["players"]["bot4"]["hand"])
        chosen_cards = [hand_map[cid] for cid in action.get("card_ids", []) if cid in hand_map]
        chosen_labels = [guandan._card_label(card) for card in chosen_cards]
        self.assertEqual(chosen_labels, ["🃏S"])

    def test_mcts_prefers_natural_three_pairs_over_wild_structure_break(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        state["players"]["bot"]["hand"] = [
            pick_label(label)
            for label in ["♠️8", "♥️8", "♣️8", "♠️9", "♠️10", "♦️10", "♠️J", "♥️J", "♠️Q", "♥️Q", "♥️2"]
        ]
        idx = 0
        for pid in ("opp", "mate", "opp2"):
            state["players"][pid]["hand"] = deck[idx : idx + 10]
            idx += 10

        trick_cards = [
            pick_label("♠️7"),
            pick_label("♥️7"),
            pick_label("♠️8"),
            pick_label("♥️8"),
            pick_label("♣️9"),
            pick_label("♦️9"),
        ]
        state["current_trick"] = {
            "player_id": "opp",
            "cards": [card["id"] for card in trick_cards],
            "combo": guandan._evaluate_combo(trick_cards, state["level_rank"], state.get("config", {})),
        }

        real_random = random.Random
        with mock.patch.object(guandan.random, "Random", side_effect=lambda *args, **kwargs: real_random(0)):
            action = guandan.GuandanGame.bot_move(state, "bot")

        self.assertEqual(action.get("type"), "play")
        chosen = state.get("bot_explain", {}).get("bot", {}).get("chosen", {}).get("cards", [])
        self.assertEqual(chosen, ["♠️10", "♦️10", "♠️J", "♥️J", "♠️Q", "♥️Q"])

    def test_opponent_short_three_pairs_prefers_natural_takeover_over_pass(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot4"
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        hand = [
            pick_label(label)
            for label in [
                "🃏S",
                "♦️A",
                "♠️K",
                "♣️K",
                "♣️Q",
                "♠️Q",
                "♦️J",
                "♥️J",
                "♠️J",
                "♥️10",
                "♣️10",
                "♣️10",
                "♣️8",
                "♠️7",
                "♦️7",
                "♥️7",
                "♠️7",
                "♠️6",
                "♦️5",
                "♠️5",
                "♥️5",
                "♠️4",
            ]
        ]
        trick_cards = [pick_label(label) for label in ["♣️9", "♥️9", "♦️10", "♠️10", "♣️J", "♥️J"]]
        state["players"]["bot4"]["hand"] = hand
        for pid, count in (("calvin", 22), ("bot3", 20), ("zhu", 14)):
            state["players"][pid]["hand"] = deck[:count]
            del deck[:count]
        state["current_trick"] = {
            "player_id": "zhu",
            "cards": [card["id"] for card in trick_cards],
            "combo": guandan._evaluate_combo(trick_cards, state["level_rank"], state.get("config", {})),
        }
        state["trick_plays"] = {"zhu": trick_cards}

        action = guandan.GuandanGame.bot_move(state, "bot4")
        self.assertEqual(action.get("type"), "play")
        chosen = state.get("bot_explain", {}).get("bot4", {}).get("chosen", {}).get("cards", [])
        chosen_cards = [card for card in hand if guandan._card_label(card) in chosen]
        chosen_combo = guandan._evaluate_combo(chosen_cards, state["level_rank"], state.get("config", {}))
        chosen_ranks = sorted(card.get("rank") for card in chosen_cards)
        self.assertEqual(chosen_combo.get("type"), "three_pairs")
        self.assertEqual(chosen_ranks, [11, 11, 12, 12, 13, 13])

    def test_opponent_short_pair_of_level_prefers_minimal_bomb_over_pass(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot4"
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        hand = [
            pick_label(label)
            for label in [
                "♦️A",
                "♠️K",
                "♣️K",
                "♣️Q",
                "♠️Q",
                "♦️J",
                "♥️J",
                "♠️J",
                "♥️10",
                "♣️10",
                "♣️10",
                "♣️8",
                "♠️7",
                "♦️7",
                "♥️7",
                "♠️7",
                "♠️6",
                "♦️5",
                "♠️5",
                "♥️5",
                "♠️4",
            ]
        ]
        trick_cards = [pick_label(label) for label in ["♠️2", "♣️2"]]
        state["players"]["bot4"]["hand"] = hand
        for pid, count in (("calvin", 22), ("bot3", 20), ("zhu", 10)):
            state["players"][pid]["hand"] = deck[:count]
            del deck[:count]
        state["current_trick"] = {
            "player_id": "zhu",
            "cards": [card["id"] for card in trick_cards],
            "combo": guandan._evaluate_combo(trick_cards, state["level_rank"], state.get("config", {})),
        }
        state["trick_plays"] = {"zhu": trick_cards}

        self.assertIsNone(guandan._best_response_play_score(state, "bot4", 2, non_bomb_only=True))
        bomb_ids = guandan._filter_overbomb_options(state, "bot4", guandan._list_hint_options(state, "bot4"))[0]
        self.assertGreater(
            guandan._bot_score_play(state, "bot4", bomb_ids, depth=2),
            guandan._bot_score_play(state, "bot4", None, depth=2),
        )

        action = guandan.GuandanGame.bot_move(state, "bot4")
        self.assertEqual(action.get("type"), "play")
        chosen = state.get("bot_explain", {}).get("bot4", {}).get("chosen", {}).get("cards", [])
        self.assertEqual(chosen, ["♠️7", "♦️7", "♥️7", "♠️7"])

    def test_opponent_short_full_house_prefers_minimal_bomb_over_pass(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot3"
        state["config"]["bot_mode"] = "heuristic"

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        bot3_hand = [
            pick_label(label)
            for label in ["♦️Q", "♦️Q", "♠️Q", "♣️J", "♠️7", "♣️7", "♦️7", "♠️7"]
        ]
        trick_cards = [pick_label(label) for label in ["♠️K", "♣️K", "♦️K", "♣️J", "♥️J"]]
        bot4_hand = [
            pick_label(label)
            for label in ["🃏B", "♣️A", "♣️A", "♦️K", "♥️K", "♣️Q", "♦️J", "♥️J", "♥️10", "♠️10", "♣️10", "♥️4", "♠️9"]
        ]
        calvin_tail = [pick_label(label) for label in ["♣️2", "♠️A", "♥️Q", "♣️9", "♦️8", "♠️6"]]
        zhu_hand = deck[:13]

        state["players"]["bot3"]["hand"] = bot3_hand
        state["players"]["bot4"]["hand"] = bot4_hand
        state["players"]["calvin"]["hand"] = calvin_tail
        state["players"]["zhu"]["hand"] = zhu_hand
        state["current_trick"] = {
            "player_id": "calvin",
            "cards": [card["id"] for card in trick_cards],
            "combo": guandan._evaluate_combo(trick_cards, state["level_rank"], state.get("config", {})),
        }
        state["trick_plays"] = {"calvin": trick_cards}

        bomb_ids = [card["id"] for card in bot3_hand if guandan._card_label(card) == "♠️7" or guandan._card_label(card) == "♣️7" or guandan._card_label(card) == "♦️7"]
        pass_components = guandan._bot_score_components(state, "bot3", None, depth=4)
        bomb_components = guandan._bot_score_components(state, "bot3", bomb_ids, depth=4)

        self.assertIn("pass_short_enemy_defer_risk", pass_components)
        self.assertIn("bomb_short_enemy_block", bomb_components)
        self.assertGreater(bomb_components["total"], pass_components["total"])

        action = guandan.GuandanGame.bot_move(state, "bot3")
        self.assertEqual(action.get("type"), "play")
        hand_map = guandan._map_hand_by_id(bot3_hand)
        chosen_labels = sorted(guandan._card_label(hand_map[cid]) for cid in action.get("card_ids", []))
        self.assertEqual(chosen_labels, sorted(["♠️7", "♣️7", "♦️7", "♠️7"]))

    def test_short_structured_history_requires_tail_bomb_analysis(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot3"
        state["config"]["bot_mode"] = "heuristic"
        state["known_card_owners"] = {}
        state["visible_card_id"] = None

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        bot3_hand = [
            pick_label(label)
            for label in [
                "🃏S", "♥️2", "♠️A", "♣️A", "♠️K", "♥️K", "♣️Q", "♠️J", "♠️10", "♥️9",
                "♠️9", "♠️8", "♣️7", "♥️7", "♣️7", "♣️6", "♠️6", "♠️6", "♠️5", "♦️5",
                "♣️4", "♥️4", "♠️4", "♦️3", "♦️3",
            ]
        ]
        trick_cards = [
            pick_label(label)
            for label in ["♦️A", "♣️A", "♥️A", "♣️9", "♥️9"]
        ]
        state["players"]["bot3"]["hand"] = bot3_hand
        state["players"]["calvin"]["hand"] = deck[:4]
        del deck[:4]
        state["players"]["zhu"]["hand"] = deck[:25]
        del deck[:25]
        state["players"]["bot4"]["hand"] = deck[:20]
        del deck[:20]
        state["current_trick"] = {
            "player_id": "calvin",
            "cards": [card["id"] for card in trick_cards],
            "combo": guandan._evaluate_combo(trick_cards, state["level_rank"], state.get("config", {})),
        }
        state["trick_plays"] = {"calvin": trick_cards}
        state["round_memories"] = [
            {
                "round_number": 1,
                "tricks": [
                    {
                        "actions": [
                            {
                                "player_id": "calvin",
                                "type": "play",
                                "combo_type": "full_house",
                                "cards": [
                                    {"label": "♦️10", "rank": 10, "suit": "diamonds", "joker": None, "is_wild": False},
                                    {"label": "♥️10", "rank": 10, "suit": "hearts", "joker": None, "is_wild": False},
                                    {"label": "♠️10", "rank": 10, "suit": "spades", "joker": None, "is_wild": False},
                                    {"label": "♣️4", "rank": 4, "suit": "clubs", "joker": None, "is_wild": False},
                                    {"label": "♠️4", "rank": 4, "suit": "spades", "joker": None, "is_wild": False},
                                ],
                                "hand_count_after": 20,
                            }
                        ]
                    },
                    {
                        "actions": [
                            {
                                "player_id": "calvin",
                                "type": "play",
                                "combo_type": "steel_plate",
                                "cards": [
                                    {"label": "♥️Q", "rank": 12, "suit": "hearts", "joker": None, "is_wild": False},
                                    {"label": "♣️Q", "rank": 12, "suit": "clubs", "joker": None, "is_wild": False},
                                    {"label": "♦️Q", "rank": 12, "suit": "diamonds", "joker": None, "is_wild": False},
                                    {"label": "♣️J", "rank": 11, "suit": "clubs", "joker": None, "is_wild": False},
                                    {"label": "♥️J", "rank": 11, "suit": "hearts", "joker": None, "is_wild": False},
                                    {"label": "♦️J", "rank": 11, "suit": "diamonds", "joker": None, "is_wild": False},
                                ],
                                "hand_count_after": 10,
                            }
                        ]
                    },
                    {
                        "actions": [
                            {
                                "player_id": "calvin",
                                "type": "play",
                                "combo_type": "single",
                                "cards": [{"label": "🃏B", "rank": None, "suit": None, "joker": "big", "is_wild": False}],
                                "hand_count_after": 9,
                            }
                        ]
                    },
                ],
            }
        ]

        bomb_ids = [card["id"] for card in bot3_hand if guandan._card_label(card) in ("♣️4", "♥️4", "♠️4", "♥️2")]
        no_history_state = copy.deepcopy(state)
        no_history_state["round_memories"] = []

        self.assertGreater(
            guandan._guandan_ai.call(guandan, "_four_card_bomb_finish_profile", state, "bot3", "calvin")["bomb_probability"],
            guandan._guandan_ai.call(guandan, "_four_card_bomb_finish_profile", no_history_state, "bot3", "calvin")["bomb_probability"],
        )

        pass_components = guandan._bot_score_components(state, "bot3", None, depth=4)
        bomb_components = guandan._bot_score_components(state, "bot3", bomb_ids, depth=4)

        self.assertNotIn("pass_short_enemy_defer_risk", pass_components)
        self.assertLess(bomb_components["retained_bomb_finish_risk"], 0.0)
        self.assertGreater(pass_components["total"], bomb_components["total"])

        real_random = random.Random
        with mock.patch.object(guandan.random, "Random", side_effect=lambda *args, **kwargs: real_random(0)):
            action = guandan.GuandanGame.bot_move(state, "bot3")

        self.assertEqual(action.get("type"), "pass")

    def test_opponent_short_bomb_prefers_minimal_overbomb_to_block_lead(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "wan", "name": "万", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "B"
        state["level_rank"] = 2
        state["current_turn"] = "bot4"
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        def pick_rank_suit(rank, suit):
            for idx, card in enumerate(deck):
                if card.get("rank") == rank and card.get("suit") == suit and not card.get("joker"):
                    return deck.pop(idx)
            raise AssertionError((rank, suit))

        trick_cards = [
            pick_rank_suit(5, "hearts"),
            pick_rank_suit(5, "hearts"),
            pick_rank_suit(5, "clubs"),
            pick_rank_suit(5, "diamonds"),
        ]
        bot4_hand = [
            pick_label(label)
            for label in ["🃏S", "♥️A", "♣️A", "♣️A", "♠️A", "♠️J", "♥️J", "♦️J", "♣️J", "♠️10", "♥️10", "♦️4"]
        ]
        state["players"]["bot4"]["hand"] = bot4_hand
        for pid, count in (("calvin", 8), ("bot2", 22), ("wan", 11)):
            state["players"][pid]["hand"] = deck[:count]
            del deck[:count]
        state["current_trick"] = {
            "player_id": "calvin",
            "cards": [card["id"] for card in trick_cards],
            "combo": guandan._evaluate_combo(trick_cards, state["level_rank"], state.get("config", {})),
        }
        state["trick_plays"] = {"calvin": trick_cards}

        bomb_ids = [card["id"] for card in bot4_hand if guandan._card_label(card) in ("♠️J", "♥️J", "♦️J", "♣️J")]
        pass_score = guandan._bot_score_play(state, "bot4", None, depth=0)
        bomb_score = guandan._bot_score_play(state, "bot4", bomb_ids, depth=0)
        self.assertGreater(bomb_score, pass_score)

        real_random = random.Random
        with mock.patch.object(guandan.random, "Random", side_effect=lambda *args, **kwargs: real_random(0)):
            action = guandan.GuandanGame.bot_move(state, "bot4")

        self.assertEqual(action.get("type"), "play")
        hand_map = guandan._map_hand_by_id(bot4_hand)
        chosen_labels = sorted(guandan._card_label(hand_map[cid]) for cid in action.get("card_ids", []))
        self.assertEqual(chosen_labels, sorted(["♠️J", "♥️J", "♦️J", "♣️J"]))

    def test_bomb_response_keeps_seven_kind_closeout_from_save_2ba8a4(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "bot3", "name": "Bot 3", "seat": 2, "is_bot": True},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "B"
        state["level_rank"] = 2
        state["current_turn"] = "bot3"
        state["config"]["bot_mode"] = "heuristic"
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()
        bot3_hand = self._pick_labels(
            deck,
            [
                "♠️2", "♣️2", "♥️2",
                "♣️9", "♠️9", "♥️9", "♦️9", "♣️9", "♠️9", "♥️9",
                "♠️6", "♥️6",
            ],
        )
        trick_cards = self._pick_labels(deck, ["♦️J", "♣️J", "♠️J", "♥️J"])
        state["players"]["bot3"]["hand"] = bot3_hand
        for player_id, count in (("bot2", 3), ("calvin", 9), ("bot4", 15)):
            state["players"][player_id]["hand"] = deck[:count]
            del deck[:count]
        state["current_trick"] = {
            "player_id": "bot2",
            "cards": [card["id"] for card in trick_cards],
            "combo": guandan._evaluate_combo(
                trick_cards,
                state["level_rank"],
                state.get("config", {}),
            ),
        }
        state["trick_plays"] = {"bot2": trick_cards}
        state["seen_cards"] = [card["id"] for card in deck[:20]]
        state["known_card_owners"] = {}
        state["round_memories"] = []
        self._assert_consistent_card_zones(state)

        actions = guandan._candidate_actions(state, "bot3", 8)
        hand_map = guandan._map_hand_by_id(bot3_hand)
        bomb_sizes = {
            len(action.get("card_ids", []))
            for action in actions
            if action.get("type") == "play"
            and guandan._evaluate_combo(
                [hand_map[cid] for cid in action.get("card_ids", [])],
                state["level_rank"],
                state.get("config", {}),
            ).get("type") == "bomb"
        }
        self.assertEqual(bomb_sizes, {5, 7, 8})

        chosen = guandan._bot_select_play(state, "bot3", depth=4)
        self.assertIsNotNone(chosen)
        chosen_combo = guandan._evaluate_combo(
            [hand_map[cid] for cid in chosen],
            state["level_rank"],
            state.get("config", {}),
        )
        self.assertEqual(chosen_combo.get("type"), "bomb")
        self.assertEqual(chosen_combo.get("size"), 7)

    def test_full_house_response_preserves_wild_bomb_upgrade(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot3"
        state["config"]["bot_mode"] = "heuristic"

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        bot3_hand = [
            pick_label(label)
            for label in [
                "♥️2",
                "♥️2",
                "♠️A",
                "♥️7",
                "♠️7",
                "♠️3",
                "♣️3",
                "♦️3",
                "♥️10",
                "♠️10",
                "♣️10",
                "♦️Q",
                "♥️Q",
            ]
        ]
        trick_cards = [pick_label(label) for label in ["♣️K", "♦️K", "♠️K", "♥️4", "♦️4"]]
        calvin_tail = [pick_label(label) for label in ["♣️A", "♠️Q", "♣️J", "♠️9", "♦️8"]]
        zhu_hand = deck[:13]
        bot4_hand = deck[13:26]

        state["players"]["bot3"]["hand"] = bot3_hand
        state["players"]["calvin"]["hand"] = calvin_tail
        state["players"]["zhu"]["hand"] = zhu_hand
        state["players"]["bot4"]["hand"] = bot4_hand
        state["current_trick"] = {
            "player_id": "calvin",
            "cards": [card["id"] for card in trick_cards],
            "combo": guandan._evaluate_combo(trick_cards, state["level_rank"], state.get("config", {})),
        }
        state["trick_plays"] = {"calvin": trick_cards}

        hand_map = guandan._map_hand_by_id(bot3_hand)
        def ids_for(labels):
            selected = []
            used_local = set()
            for label in labels:
                for card in bot3_hand:
                    if card["id"] in used_local:
                        continue
                    if guandan._card_label(card) == label:
                        selected.append(card["id"])
                        used_local.add(card["id"])
                        break
                else:
                    raise AssertionError(f"missing hand label {label}")
            return selected

        wild_full_house_ids = ids_for(["♠️A", "♥️2", "♥️2", "♥️7", "♠️7"])
        bomb_ids = ids_for(["♠️3", "♣️3", "♦️3", "♥️2"])

        wild_full_house_combo = guandan._evaluate_combo(
            [hand_map[cid] for cid in wild_full_house_ids],
            state["level_rank"],
            state.get("config", {}),
        )
        bomb_combo = guandan._evaluate_combo(
            [hand_map[cid] for cid in bomb_ids],
            state["level_rank"],
            state.get("config", {}),
        )
        self.assertEqual(wild_full_house_combo.get("type"), "full_house")
        self.assertEqual(bomb_combo.get("type"), "bomb")
        self.assertTrue(wild_full_house_combo.get("uses_wild"))

        pass_components = guandan._bot_score_components(state, "bot3", None, depth=4)
        full_house_components = guandan._bot_score_components(state, "bot3", wild_full_house_ids, depth=4)
        bomb_components = guandan._bot_score_components(state, "bot3", bomb_ids, depth=4)

        self.assertLess(full_house_components.get("special_response_overuse", 0.0), -8.0)
        self.assertGreater(bomb_components["total"], full_house_components["total"])
        self.assertGreater(pass_components["total"], full_house_components["total"])

        action = guandan.GuandanGame.bot_move(state, "bot3")
        if action.get("type") == "play":
            chosen_labels = sorted(guandan._card_label(hand_map[cid]) for cid in action.get("card_ids", []))
            self.assertNotEqual(chosen_labels, sorted(["♠️A", "♥️2", "♥️2", "♥️7", "♠️7"]))
        else:
            self.assertEqual(action.get("type"), "pass")

    def test_low_clean_single_response_prefers_takeover_over_pass(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 2
        state["dealer_team"] = "A"
        state["level_rank"] = 5
        state["current_turn"] = "bot4"
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        hand = [
            pick_label(label)
            for label in [
                "♣️5",
                "♣️K",
                "♥️K",
                "♠️Q",
                "♥️Q",
                "♦️Q",
                "♥️J",
                "♠️J",
                "♦️J",
                "♥️J",
                "♦️6",
                "♠️4",
                "♥️4",
                "♥️4",
                "♥️3",
                "♣️2",
            ]
        ]
        trick_cards = [pick_label("♠️4")]
        state["players"]["bot4"]["hand"] = hand
        for pid, count in (("calvin", 17), ("bot3", 22), ("zhu", 17)):
            state["players"][pid]["hand"] = deck[:count]
            del deck[:count]
        state["current_trick"] = {
            "player_id": "zhu",
            "cards": [card["id"] for card in trick_cards],
            "combo": guandan._evaluate_combo(trick_cards, state["level_rank"], state.get("config", {})),
        }
        state["trick_plays"] = {"zhu": trick_cards}

        six_id = next(card["id"] for card in hand if guandan._card_label(card) == "♦️6")
        six_comps = guandan._bot_score_components(state, "bot4", [six_id], 2)
        self.assertGreater(six_comps.get("cheap_clean_single_takeover", 0.0), 0.0)
        self.assertGreater(
            guandan._bot_score_play(state, "bot4", [six_id], depth=2),
            guandan._bot_score_play(state, "bot4", None, depth=2),
        )

        action = guandan.GuandanGame.bot_move(state, "bot4")
        self.assertEqual(action.get("type"), "play")
        chosen = state.get("bot_explain", {}).get("bot4", {}).get("chosen", {}).get("cards", [])
        self.assertEqual(chosen, ["♦️6"])

    def test_small_hand_leads_low_single_before_pairs(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["current_trick"] = None

        deck = guandan._full_deck()
        labels = ["♠️A", "♥️A", "♠️J", "♥️J", "♠️4"]
        hand = []
        for label in labels:
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    hand.append(deck.pop(idx))
                    break
        state["players"]["bot"]["hand"] = hand
        idx = 0
        for pid in ("opp", "mate", "opp2"):
            state["players"][pid]["hand"] = deck[idx : idx + 5]
            idx += 5

        chosen = guandan._choose_lead_play(hand, state["level_rank"], state.get("config", {}), state, "bot")
        hand_map = guandan._map_hand_by_id(hand)
        labels = [guandan._card_label(hand_map[cid]) for cid in chosen]
        self.assertEqual(labels, ["♠️4"])

    def test_midgame_single_lead_prefers_low_orphan_over_overlap_run_bonus(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "bot3", "name": "Bot 3", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "B"
        state["level_rank"] = 2
        state["current_turn"] = "bot2"
        state["current_trick"] = None
        state["config"]["bot_mode"] = "heuristic"

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        hand = [
            pick_label(label)
            for label in [
                "♣️2",
                "♠️K",
                "♥️K",
                "♠️Q",
                "♥️Q",
                "♣️Q",
                "♠️J",
                "♥️J",
                "♣️J",
                "♦️J",
                "♦️7",
                "♥️6",
                "♦️6",
                "♠️6",
                "♥️5",
                "♠️5",
                "♣️4",
                "♥️4",
                "♣️3",
            ]
        ]
        state["players"]["bot2"]["hand"] = hand
        for pid, count in (("calvin", 19), ("bot3", 27), ("bot4", 27)):
            state["players"][pid]["hand"] = deck[:count]
            del deck[:count]

        hand_map = guandan._map_hand_by_id(hand)
        club_three = [next(card["id"] for card in hand if guandan._card_label(card) == "♣️3")]
        diamond_seven = [next(card["id"] for card in hand if guandan._card_label(card) == "♦️7")]
        self.assertGreater(
            guandan._bot_score_play(state, "bot2", club_three, depth=2),
            guandan._bot_score_play(state, "bot2", diamond_seven, depth=2),
        )

    def test_opening_prefers_low_trip_when_it_preserves_high_trip_promotion_bomb(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "bot3", "name": "Bot 3", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot4"
        state["current_trick"] = None
        state["config"]["bot_mode"] = "heuristic"

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        hand = [
            pick_label(label)
            for label in [
                "♠️2",
                "♠️2",
                "♦️2",
                "♥️2",
                "♥️K",
                "♠️K",
                "♣️K",
                "♥️10",
                "♣️7",
                "♠️7",
                "♠️7",
                "♥️7",
                "♥️5",
                "♦️5",
                "♣️5",
                "♠️5",
                "♥️5",
                "♦️3",
                "♣️3",
                "♣️3",
            ]
        ]
        state["players"]["bot4"]["hand"] = hand
        for pid, count in (("calvin", 25), ("bot2", 22), ("bot3", 22)):
            state["players"][pid]["hand"] = deck[:count]
            del deck[:count]

        hand_map = guandan._map_hand_by_id(hand)
        high_trip_ids = [card["id"] for card in hand if guandan._card_label(card) in ("♥️K", "♠️K", "♣️K")]
        low_trip_ids = [card["id"] for card in hand if guandan._card_label(card) in ("♦️3", "♣️3", "♣️3")]

        high_trip_components = guandan._bot_score_components(state, "bot4", high_trip_ids, depth=2)
        low_trip_components = guandan._bot_score_components(state, "bot4", low_trip_ids, depth=2)

        self.assertLess(high_trip_components.get("preserve_high_same_type", 0.0), -9.0)
        self.assertGreater(
            low_trip_components.get("preserve_high_same_type", 0.0),
            high_trip_components.get("preserve_high_same_type", 0.0),
        )
        self.assertGreater(
            guandan._bot_score_play(state, "bot4", low_trip_ids, depth=2),
            guandan._bot_score_play(state, "bot4", high_trip_ids, depth=2),
        )

        action = guandan.GuandanGame.bot_move(state, "bot4")
        self.assertEqual(action.get("type"), "play")
        chosen_labels = [guandan._card_label(hand_map[cid]) for cid in action.get("card_ids", [])]
        self.assertNotEqual(chosen_labels, ["♥️K", "♠️K", "♣️K"])
        self.assertNotEqual(chosen_labels, ["♦️3", "♣️3", "♣️3"])
        self.assertEqual(chosen_labels, ["♥️10"])

    def test_midgame_single_lead_prefers_shedding_orphan_when_retake_stock_is_strong(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "bot3", "name": "Bot 3", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot2"
        state["current_trick"] = None
        state["config"]["bot_mode"] = "heuristic"
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        hand = [
            pick_label(label)
            for label in [
                "🃏S",
                "♠️2",
                "♠️Q",
                "♥️Q",
                "♣️Q",
                "♦️Q",
                "♠️J",
                "♥️J",
                "♣️J",
                "♦️J",
                "♥️8",
            ]
        ]
        state["players"]["bot2"]["hand"] = hand
        for pid, count in (("calvin", 10), ("bot3", 12), ("bot4", 10)):
            state["players"][pid]["hand"] = deck[:count]
            del deck[:count]

        hand_map = guandan._map_hand_by_id(hand)
        orphan_eight = [next(card["id"] for card in hand if guandan._card_label(card) == "♥️8")]
        control_two = [next(card["id"] for card in hand if guandan._card_label(card) == "♠️2")]

        self.assertGreater(
            guandan._bot_score_play(state, "bot2", orphan_eight, depth=2),
            guandan._bot_score_play(state, "bot2", control_two, depth=2),
        )

        action = guandan.GuandanGame.bot_move(state, "bot2")
        self.assertEqual(action.get("type"), "play")
        chosen_labels = [guandan._card_label(hand_map[cid]) for cid in action.get("card_ids", [])]
        self.assertEqual(chosen_labels, ["♥️8"])

    def test_low_single_initiative_penalty_softens_when_retake_stock_exists(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        rich_state = guandan.GuandanGame.init_game({}, players)
        poor_state = guandan.GuandanGame.init_game({}, players)
        for state in (rich_state, poor_state):
            state["phase"] = "playing"
            state["current_turn"] = "bot"
            state["current_trick"] = None
            state["level_rank"] = 2

        rich_deck = guandan._full_deck()
        poor_deck = guandan._full_deck()

        def pick_from(deck, label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        rich_hand = [
            pick_from(rich_deck, label)
            for label in [
                "🃏S",
                "♠️2",
                "♠️Q",
                "♥️Q",
                "♣️Q",
                "♦️Q",
                "♠️J",
                "♥️J",
                "♣️J",
                "♦️J",
                "♥️8",
            ]
        ]
        poor_hand = [
            pick_from(poor_deck, label)
            for label in [
                "♠️A",
                "♥️K",
                "♣️K",
                "♦️10",
                "♥️10",
                "♠️9",
                "♥️9",
                "♣️7",
                "♦️6",
                "♠️5",
                "♥️8",
            ]
        ]
        rich_state["players"]["bot"]["hand"] = rich_hand
        poor_state["players"]["bot"]["hand"] = poor_hand

        rich_cards = [next(card["id"] for card in rich_hand if guandan._card_label(card) == "♥️8")]
        poor_cards = [next(card["id"] for card in poor_hand if guandan._card_label(card) == "♥️8")]
        rich_combo = guandan._evaluate_combo([next(card for card in rich_hand if guandan._card_label(card) == "♥️8")], 2, {})
        poor_combo = guandan._evaluate_combo([next(card for card in poor_hand if guandan._card_label(card) == "♥️8")], 2, {})

        rich_penalty = guandan._guandan_ai.call(
            guandan, "_lead_single_initiative_penalty", rich_state, "bot", rich_cards, rich_combo
        )
        poor_penalty = guandan._guandan_ai.call(
            guandan, "_lead_single_initiative_penalty", poor_state, "bot", poor_cards, poor_combo
        )
        rich_bonus = guandan._guandan_ai.call(
            guandan, "_lead_retake_control_bonus", rich_state, "bot", rich_cards, rich_combo
        )
        poor_bonus = guandan._guandan_ai.call(
            guandan, "_lead_retake_control_bonus", poor_state, "bot", poor_cards, poor_combo
        )

        self.assertGreater(rich_bonus, poor_bonus)
        self.assertLess(rich_penalty, poor_penalty)

    def test_short_escape_window_penalizes_matching_lead_size(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["current_trick"] = None
        state["level_rank"] = 2

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        bot_hand = [pick_label(label) for label in ["♠️9", "♥️9", "♣️7", "♦️4", "♠️3", "♣️2", "♦️2"]]
        opp_hand = [pick_label(label) for label in ["♠️10", "♥️10"]]
        state["players"]["bot"]["hand"] = bot_hand
        state["players"]["opp"]["hand"] = opp_hand
        state["players"]["mate"]["hand"] = deck[:8]
        del deck[:8]
        state["players"]["opp2"]["hand"] = deck[:8]

        pair_nine_ids = [card["id"] for card in bot_hand if guandan._card_label(card) in ("♠️9", "♥️9")]
        pair_nine_combo = guandan._evaluate_combo([card for card in bot_hand if guandan._card_label(card) in ("♠️9", "♥️9")], 2, {})
        single_three_ids = [next(card["id"] for card in bot_hand if guandan._card_label(card) == "♠️3")]
        single_three_combo = guandan._evaluate_combo([next(card for card in bot_hand if guandan._card_label(card) == "♠️3")], 2, {})

        pair_penalty = guandan._guandan_ai.call(
            guandan, "_lead_short_escape_window_penalty", state, "bot", pair_nine_ids, pair_nine_combo
        )
        single_penalty = guandan._guandan_ai.call(
            guandan, "_lead_short_escape_window_penalty", state, "bot", single_three_ids, single_three_combo
        )

        self.assertGreater(pair_penalty, 0.0)
        self.assertEqual(single_penalty, 0.0)

    def test_same_type_reentry_bonus_rewards_lower_pair_when_higher_pair_remains(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["current_trick"] = None
        state["level_rank"] = 2

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        hand = [
            pick_label(label)
            for label in [
                "🃏S",
                "♠️2",
                "♥️2",
                "♠️Q",
                "♥️Q",
                "♠️8",
                "♥️8",
                "♣️7",
                "♦️6",
                "♣️5",
            ]
        ]
        state["players"]["bot"]["hand"] = hand
        state["players"]["opp"]["hand"] = deck[:10]
        del deck[:10]
        state["players"]["mate"]["hand"] = deck[:10]
        del deck[:10]
        state["players"]["opp2"]["hand"] = deck[:10]

        pair_eight_ids = [card["id"] for card in hand if guandan._card_label(card) in ("♠️8", "♥️8")]
        pair_queen_ids = [card["id"] for card in hand if guandan._card_label(card) in ("♠️Q", "♥️Q")]
        pair_eight_combo = guandan._evaluate_combo([card for card in hand if guandan._card_label(card) in ("♠️8", "♥️8")], 2, {})
        pair_queen_combo = guandan._evaluate_combo([card for card in hand if guandan._card_label(card) in ("♠️Q", "♥️Q")], 2, {})

        low_bonus = guandan._guandan_ai.call(
            guandan, "_lead_same_type_reentry_bonus", state, "bot", pair_eight_ids, pair_eight_combo
        )
        high_bonus = guandan._guandan_ai.call(
            guandan, "_lead_same_type_reentry_bonus", state, "bot", pair_queen_ids, pair_queen_combo
        )

        self.assertGreater(low_bonus, 0.0)
        self.assertLessEqual(high_bonus, low_bonus)

    def test_midgame_lead_preserves_lower_same_type_options_over_high_pair_two_and_high_single(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "bot3", "name": "Bot 3", "seat": 2, "is_bot": True},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot4"
        state["current_trick"] = None
        state["config"]["bot_mode"] = "heuristic"
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        bot4_hand = [
            pick_label(label)
            for label in [
                "🃏S",
                "♣️2",
                "♦️2",
                "♥️Q",
                "♥️9",
                "♣️8",
                "♠️8",
                "♣️7",
                "♥️7",
                "♦️6",
                "♥️6",
                "♥️5",
                "♥️5",
                "♠️5",
                "♣️4",
            ]
        ]
        state["players"]["bot4"]["hand"] = bot4_hand
        state["players"]["calvin"]["hand"] = [
            pick_label(label)
            for label in [
                "♠️A",
                "♥️A",
                "♣️A",
                "♦️A",
                "♠️K",
                "♥️K",
                "♣️K",
                "♦️K",
                "♠️Q",
                "♦️Q",
                "♠️J",
                "♦️J",
                "♠️10",
                "♦️10",
            ]
        ]
        state["players"]["bot2"]["hand"] = [
            pick_label(label)
            for label in [
                "♠️9",
                "♦️9",
                "♥️8",
                "♦️8",
                "♠️7",
                "♦️7",
                "♠️6",
                "♣️6",
                "♠️4",
                "♥️4",
                "♦️4",
                "♠️3",
                "♥️3",
                "♦️3",
                "♣️3",
                "🃏B",
            ]
        ]
        state["players"]["bot3"]["hand"] = [
            pick_label(label)
            for label in [
                "♣️J",
                "♥️J",
                "♣️10",
                "♥️10",
                "♣️9",
                "♥️2",
                "♠️2",
                "♣️2",
                "♦️2",
                "♣️5",
                "♦️5",
                "♣️4",
                "♥️6",
                "♥️7",
                "♣️8",
                "♠️8",
                "♥️9",
                "♣️Q",
                "🃏S",
                "🃏B",
                "♠️5",
                "♠️6",
                "♠️7",
                "♠️10",
                "♣️A",
            ]
        ]

        hand_map = guandan._map_hand_by_id(bot4_hand)

        pair_two_ids = [card["id"] for card in bot4_hand if guandan._card_label(card) in ("♣️2", "♦️2")]
        pair_eight_ids = [card["id"] for card in bot4_hand if guandan._card_label(card) in ("♣️8", "♠️8")]
        club_four_id = [next(card["id"] for card in bot4_hand if guandan._card_label(card) == "♣️4")]
        heart_queen_id = [next(card["id"] for card in bot4_hand if guandan._card_label(card) == "♥️Q")]

        pair_two_components = guandan._bot_score_components(state, "bot4", pair_two_ids, depth=2)
        queen_components = guandan._bot_score_components(state, "bot4", heart_queen_id, depth=2)

        self.assertLess(pair_two_components.get("preserve_high_same_type", 0.0), 0.0)
        self.assertLess(queen_components.get("preserve_high_same_type", 0.0), 0.0)
        self.assertGreater(
            guandan._bot_score_play(state, "bot4", club_four_id, depth=2),
            guandan._bot_score_play(state, "bot4", heart_queen_id, depth=2),
        )

        action = guandan.GuandanGame.bot_move(state, "bot4")
        self.assertEqual(action.get("type"), "play")
        chosen_labels = [guandan._card_label(hand_map[cid]) for cid in action.get("card_ids", [])]
        self.assertEqual(chosen_labels, ["♣️4"])

    def test_minimax_lead_avoids_feeding_low_single_to_immediate_short_opponent(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        # This synthetic fixture replaces every dealt hand below, so the real
        # round's public visible-card ownership no longer applies.
        state["known_card_owners"] = {}
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot4"
        state["current_trick"] = None
        state["finish_order"] = ["zhu"]
        state["players"]["zhu"]["finished"] = True
        state["players"]["zhu"]["finish_rank"] = 1
        state["config"]["bot_endgame_threshold"] = 999
        state["config"]["bot_minimax_depth"] = 5
        state["config"]["bot_minimax_width"] = 8

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        state["players"]["bot4"]["hand"] = [
            pick_label(label)
            for label in ["♣️2", "♦️2", "♠️2", "♣️2", "♣️Q", "♥️J", "♦️10", "♦️7", "♠️5", "♥️4"]
        ]
        state["players"]["calvin"]["hand"] = [pick_label("♠️A")]
        state["players"]["bot2"]["hand"] = [
            pick_label(label) for label in ["♠️K", "♥️K", "♣️J", "♦️6", "♣️5"]
        ]
        state["players"]["zhu"]["hand"] = []

        actions = guandan._candidate_actions(state, "bot4", 12)
        hand_map = guandan._map_hand_by_id(state["players"]["bot4"]["hand"])
        play_labels = [
            [guandan._card_label(hand_map[cid]) for cid in action.get("card_ids", [])]
            for action in actions
            if action.get("type") == "play"
        ]
        self.assertIn(["♣️Q"], play_labels)
        self.assertTrue(any(labels in play_labels for labels in (["♥️4"], ["♠️5"], ["♦️7"])))

        real_random = random.Random
        with mock.patch.object(guandan.random, "Random", side_effect=lambda *args, **kwargs: real_random(0)):
            action = guandan.GuandanGame.bot_move(state, "bot4")

        self.assertEqual(action.get("type"), "play")
        chosen_cards = [hand_map[cid] for cid in action.get("card_ids", []) if cid in hand_map]
        chosen_labels = [guandan._card_label(card) for card in chosen_cards]
        self.assertNotIn(chosen_labels, [["♥️J"], ["♦️10"], ["♦️7"], ["♠️5"], ["♥️4"]])

    def test_save_c276d4_minimax_timeout_finishes_or_preserves_teammate_bomb(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "B"
        state["level_rank"] = 2
        state["current_turn"] = "bot3"
        state["finish_order"] = ["zhu"]
        state["players"]["zhu"]["hand"] = []
        state["players"]["zhu"]["finished"] = True
        state["players"]["zhu"]["finish_rank"] = 1
        state["visible_card_id"] = None
        state["known_card_owners"] = {}

        deck = guandan._full_deck()
        bot3_hand = self._pick_labels(deck, ["♥️2", "♦️7", "♣️7", "♦️7", "♣️7"])
        bot4_bomb = self._pick_labels(deck, ["♦️5", "♣️5", "♦️5", "♥️5"])
        state["players"]["bot3"]["hand"] = bot3_hand
        state["players"]["bot4"]["hand"] = self._pick_labels(
            deck,
            ["♣️J", "♥️J", "♦️J", "♣️J", "♦️10", "♣️4"],
        )
        state["players"]["calvin"]["hand"] = self._pick_labels(
            deck,
            ["♥️Q", "♣️Q", "♣️Q", "♠️Q", "♦️Q", "♥️Q", "♦️2", "♦️6", "♠️6", "♥️9", "♦️9"],
        )
        state["current_trick"] = {
            "player_id": "bot4",
            "cards": [card["id"] for card in bot4_bomb],
            "combo": guandan._evaluate_combo(bot4_bomb, state["level_rank"], state.get("config", {})),
        }
        state["pass_count"] = 1
        state["trick_plays"] = {"bot4": bot4_bomb, "calvin": "pass"}
        state["seen_cards"] = [card["id"] for card in bot4_bomb]
        self._assert_consistent_card_zones(state)

        actions = guandan._candidate_actions(state, "bot3", 8)
        self.assertEqual({action["type"] for action in actions}, {"play", "pass"})

        # Even with no search budget, the whole five-card bomb finishes now.
        action = guandan._minimax_pick_action(state, "bot3", depth=5, width=8, deadline=0.0)
        self.assertEqual(set(action["card_ids"]), {card["id"] for card in bot3_hand})
        finished = copy.deepcopy(state)
        self.assertIsNone(guandan.GuandanGame.apply_action(finished, "bot3", action)[1])
        self.assertEqual(finished["players"]["bot3"]["finish_rank"], 2)

        # If bombing leaves a loose card, retain the existing safe timeout pass.
        state["players"]["bot3"]["hand"].extend(self._pick_labels(deck, ["♠️3"]))
        action = guandan._minimax_pick_action(state, "bot3", depth=5, width=8, deadline=0.0)
        self.assertEqual(action, {"type": "pass"})

    def test_endgame_minimax_defers_bomb_behind_safe_teammate_three(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "z", "name": "z", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["dealer_team"] = "B"
        state["level_rank"] = 2
        state["current_turn"] = "bot4"
        state["config"].update(
            {
                "bot_endgame_threshold": 999,
                "bot_minimax_depth": 5,
                "bot_minimax_width": 8,
                "bot_minimax_particles": 3,
                "bot_think_time_ms": 5000,
            }
        )

        deck = guandan._full_deck()
        state["players"]["bot4"]["hand"] = self._pick_labels(
            deck,
            ["♠️K", "♥️K", "♣️K", "♠️K", "♥️6"],
        )
        state["players"]["bot2"]["hand"] = self._pick_labels(
            deck,
            ["♥️J", "♣️J", "♣️10", "♣️8", "♦️7", "♦️7"],
        )
        state["players"]["calvin"]["hand"] = self._pick_labels(deck, ["♠️A"])
        state["players"]["z"]["hand"] = []
        state["players"]["z"]["finished"] = True
        state["players"]["z"]["finish_rank"] = 1
        state["finish_order"] = ["z"]

        teammate_three = self._pick_labels(deck, ["♥️9", "♣️9", "♦️9"])
        prior_three = self._pick_labels(deck, ["♠️8", "♦️8", "♣️8"])
        state["current_trick"] = {
            "player_id": "bot2",
            "cards": [card["id"] for card in teammate_three],
            "combo": guandan._evaluate_combo(
                teammate_three,
                state["level_rank"],
                state.get("config", {}),
            ),
        }
        state["trick_plays"] = {
            "calvin": prior_three,
            "bot2": teammate_three,
        }
        state["pass_count"] = 0
        state["seen_cards"] = [
            card["id"] for card in prior_three + teammate_three
        ] + [card["id"] for card in deck]
        state["visible_card_id"] = None
        # Make the unsafe single lane a public fact rather than relying on a
        # particular lucky determinization of the opponent's final card.
        state["known_card_owners"] = {state["players"]["calvin"]["hand"][0]["id"]: "calvin"}
        state["round_memories"] = []
        self._assert_consistent_card_zones(state)

        real_random = random.Random
        with mock.patch.object(
            guandan.random,
            "Random",
            side_effect=lambda *args, **kwargs: real_random(0),
        ):
            action = guandan.GuandanGame.bot_move(state, "bot4")

        self.assertEqual(action, {"type": "pass"})
        explain = state["bot_explain"]["bot4"]
        self.assertEqual(explain.get("method"), "exact_endgame")
        self.assertEqual(explain["method_details"]["exact_endgame"]["status"], "complete")
        self.assertEqual(explain["score_model"], "proven_terminal")
        self.assertEqual(
            explain["method_details"]["heuristic_search_gate"]["reason"],
            "clear_heuristic_margin",
        )

        _, error = guandan.GuandanGame.apply_action(state, "bot4", action)
        self.assertIsNone(error)
        self.assertEqual(state.get("current_turn"), "calvin")
        _, error = guandan.GuandanGame.apply_action(state, "calvin", {"type": "pass"})
        self.assertIsNone(error)
        self.assertEqual(state.get("current_turn"), "bot2")
        self.assertIsNone(state.get("current_trick"))

        risky_single = next(
            card
            for card in state["players"]["bot2"]["hand"]
            if guandan._card_label(card) == "♣️10"
        )
        _, error = guandan.GuandanGame.apply_action(
            state,
            "bot2",
            {"type": "play", "card_ids": [risky_single["id"]]},
        )
        self.assertIsNone(error)
        with mock.patch.object(
            guandan.random,
            "Random",
            side_effect=lambda *args, **kwargs: real_random(0),
        ):
            cover_action = guandan.GuandanGame.bot_move(state, "bot4")

        self.assertEqual(cover_action.get("type"), "play")
        bot4_hand = guandan._map_hand_by_id(state["players"]["bot4"]["hand"])
        cover_cards = [bot4_hand[card_id] for card_id in cover_action.get("card_ids", [])]
        cover_combo = guandan._evaluate_combo(
            cover_cards,
            state["level_rank"],
            state.get("config", {}),
        )
        self.assertIn(cover_combo.get("type"), guandan.BOMB_TYPES)

    def test_minimax_keeps_grouped_lead_against_one_card_opponent(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "bot3", "name": "Bot 3", "seat": 2, "is_bot": True},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "B"
        state["level_rank"] = 2
        state["current_turn"] = "bot4"
        state["current_trick"] = None
        state["finish_order"] = ["bot3"]
        state["players"]["bot3"]["hand"] = []
        state["players"]["bot3"]["finished"] = True
        state["players"]["bot3"]["finish_rank"] = 1

        deck = guandan._full_deck()
        bot4_hand = self._pick_labels(
            deck,
            ["♣️K", "♣️K", "♣️7", "♦️7", "♦️6", "♣️6", "♦️J"],
        )
        state["players"]["bot4"]["hand"] = bot4_hand
        state["players"]["calvin"]["hand"] = self._pick_labels(deck, ["♣️J"])
        state["players"]["bot2"]["hand"] = self._pick_labels(deck, ["♥️6", "♦️6", "♣️6"])
        state["known_card_owners"] = {}
        state["round_memories"] = []
        self._assert_consistent_card_zones(state)

        actions = guandan._candidate_actions(state, "bot4", 8)
        hand_map = guandan._map_hand_by_id(bot4_hand)
        pair_six = next(
            action
            for action in actions
            if action.get("type") == "play"
            and sorted(guandan._card_label(hand_map[cid])[-1] for cid in action["card_ids"]) == ["6", "6"]
        )

        with mock.patch("game.guandan_ai._minimax_value", return_value=0.0):
            chosen = guandan._minimax_pick_action(state, "bot4", depth=5, width=8, deadline=None)
        chosen_cards = [hand_map[cid] for cid in chosen.get("card_ids", [])]
        chosen_combo = guandan._evaluate_combo(chosen_cards, state["level_rank"], state.get("config", {}))
        self.assertEqual(chosen_combo.get("type"), "pair")

        timed_out = guandan._minimax_pick_action(
            state,
            "bot4",
            depth=5,
            width=8,
            deadline=0.0,
            incumbent_action=pair_six,
        )
        self.assertEqual(timed_out, pair_six)

    def test_bot_move_accepts_minimax_pass_as_a_search_result(self):
        state, _low, _high = self._make_single_response_state()
        state["config"]["bot_mode"] = "auto"
        state["config"]["bot_endgame_threshold"] = 999

        def supported_pass(current, _bot_id, _depth, _width, **kwargs):
            reference = kwargs["incumbent_action"]
            proposal = {"type": "pass"}
            current.setdefault("_ai_eval_cache", {})["minimax_anytime"] = {
                "completed_depth": 3,
                "root_values": [
                    {"action": candidate, "world_values": [value] * 3,
                     "value": value, "mean": value, "std": 0.0,
                     "paired_std": 0.0, "lead_penalty": 0.0}
                    for candidate, value in ((reference, -100.0), (proposal, 100.0))
                ],
            }
            return proposal

        with mock.patch.object(
            guandan,
            "_determinize_state",
            side_effect=lambda current, *_args, **_kwargs: current,
        ):
            with mock.patch.object(guandan, "_minimax_pick_action", side_effect=supported_pass):
                action = guandan.GuandanGame.bot_move(state, "bot")

        self.assertEqual(action, {"type": "pass"})
        self.assertEqual(state["bot_explain"]["bot"]["method"], "minimax")

    def test_minimax_aggregates_every_root_over_the_same_hidden_card_worlds(self):
        state, low, high = self._make_single_response_state()
        state["config"]["bot_minimax_particles"] = 3
        state["config"]["bot_minimax_risk_lambda"] = 0.0
        state["particle"] = 0
        action_a = {"type": "play", "card_ids": [low["id"]]}
        action_b = {"type": "play", "card_ids": [high["id"]]}
        particle_counter = [0]
        branches_by_particle = {}

        def fake_determinize(current, _bot_id, _rng, *_args):
            particle_counter[0] += 1
            particle = guandan._clone_search_state(current)
            particle["particle"] = particle_counter[0]
            return particle

        def fake_apply_action(target_state, _bot_id, action):
            branch = tuple(action.get("card_ids", []))
            target_state["branch"] = branch
            branches_by_particle.setdefault(target_state["particle"], set()).add(branch)
            return [], None

        def fake_minimax_value(target_state, *_args, **_kwargs):
            branch = target_state["branch"]
            if target_state["particle"] == 0:
                return 10.0 if branch == tuple(action_a["card_ids"]) else 0.0
            return 0.0 if branch == tuple(action_a["card_ids"]) else 8.0

        with mock.patch.object(guandan.GuandanGame, "get_legal_actions", return_value=["play"]):
            with mock.patch.object(guandan, "_candidate_actions", return_value=[action_a, action_b]):
                with mock.patch.object(
                    guandan,
                    "_filter_overbomb_actions",
                    side_effect=lambda _state, _player_id, actions: actions,
                ):
                    with mock.patch("game.guandan_ai._quick_candidate_score", return_value=0.0):
                        with mock.patch.object(
                            guandan,
                            "_determinize_state",
                            side_effect=fake_determinize,
                        ) as determinize:
                            with mock.patch.object(
                                guandan.GuandanGame,
                                "apply_action",
                                side_effect=fake_apply_action,
                            ):
                                with mock.patch(
                                    "game.guandan_ai._minimax_value",
                                    side_effect=fake_minimax_value,
                                ):
                                    chosen = guandan._minimax_pick_action(
                                        state,
                                        "bot",
                                        depth=1,
                                        width=2,
                                        public_state=state,
                                    )

        self.assertEqual(chosen, action_b)
        self.assertEqual(determinize.call_count, 2)
        self.assertEqual(
            branches_by_particle,
            {
                0: {tuple(action_a["card_ids"]), tuple(action_b["card_ids"])},
                1: {tuple(action_a["card_ids"]), tuple(action_b["card_ids"])},
                2: {tuple(action_a["card_ids"]), tuple(action_b["card_ids"])},
            },
        )
        status = state["_ai_eval_cache"]["minimax_anytime"]
        self.assertEqual(status["particles"], 3)
        self.assertEqual(status["aggregation"], "paired_mean_minus_std")

    def test_endgame_response_blocks_one_card_opponent_with_big_joker(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["current_turn"] = "bot"
        state["level_rank"] = 2
        state["config"]["bot_mode"] = "heuristic"
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        big = next(deck.pop(idx) for idx, card in enumerate(deck) if card.get("joker") == "big")
        lead_ace = pick_label("♠️A")
        state["players"]["bot"]["hand"] = [
            big,
            pick_label("♠️K"),
            pick_label("♥️K"),
            pick_label("♣️K"),
            pick_label("♠️7"),
            pick_label("♥️7"),
            pick_label("♣️5"),
        ]
        state["players"]["opp"]["hand"] = [pick_label("♣️3")]
        state["players"]["mate"]["hand"] = [pick_label("♣️Q"), pick_label("♦️Q"), pick_label("♠️6")]
        state["players"]["opp2"]["hand"] = [pick_label("♣️4"), pick_label("♦️4"), pick_label("♠️4")]
        state["current_trick"] = {
            "player_id": "opp",
            "cards": [lead_ace["id"]],
            "combo": guandan._evaluate_combo([lead_ace], state["level_rank"], state.get("config", {})),
        }

        action = guandan.GuandanGame.bot_move(state, "bot")
        self.assertEqual(action, {"type": "play", "card_ids": [big["id"]]})

    def test_endgame_lead_avoids_exposed_single_after_forcing_control(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["current_turn"] = "bot"
        state["level_rank"] = 2
        state["config"]["bot_mode"] = "auto"
        state["config"]["bot_endgame_threshold"] = 999
        state["config"]["bot_minimax_depth"] = 5
        state["config"]["bot_minimax_width"] = 10

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        big = next(deck.pop(idx) for idx, card in enumerate(deck) if card.get("joker") == "big")
        state["players"]["bot"]["hand"] = [
            big,
            pick_label("♠️K"),
            pick_label("♥️K"),
            pick_label("♣️K"),
            pick_label("♠️7"),
            pick_label("♥️7"),
            pick_label("♣️5"),
        ]
        state["players"]["opp"]["hand"] = [pick_label("♠️A")]
        state["players"]["mate"]["hand"] = [pick_label("♣️Q"), pick_label("♦️Q"), pick_label("♠️6")]
        state["players"]["opp2"]["hand"] = [pick_label("♣️4"), pick_label("♦️4"), pick_label("♠️4")]
        state["current_trick"] = None

        hand_map = guandan._map_hand_by_id(state["players"]["bot"]["hand"])
        action = guandan.GuandanGame.bot_move(state, "bot")
        self.assertEqual(action.get("type"), "play")
        chosen_labels = [guandan._card_label(hand_map[cid]) for cid in action.get("card_ids", [])]
        self.assertNotEqual(chosen_labels, ["♣️5"])

    def test_save_c296e5_endgame_uses_wild_with_jack_for_safer_closeout(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot4"
        state["current_trick"] = None
        state["pass_count"] = 0
        state["trick_plays"] = {}
        state["finish_order"] = []
        state["config"]["bot_mode"] = "auto"
        state["config"]["bot_endgame_threshold"] = 24
        state["config"]["bot_minimax_depth"] = 5
        state["config"]["bot_minimax_width"] = 8
        state["visible_card_id"] = None
        state["known_card_owners"] = {}
        state["pass_limits"] = {
            "calvin": {"full_house": 60, "single": 59, "pair": 90},
            "bot2": {"single": 100, "full_house": 60, "pair": 90},
            "zhu": {"single": 100, "full_house": 51, "pair": 90},
            "bot4": {"single": 100, "full_house": 59},
        }
        state["round_memories"] = []

        deck = guandan._full_deck()
        bot4_hand = self._pick_labels(deck, ["♥️2", "♣️J", "♠️3"])
        state["players"]["bot4"]["hand"] = bot4_hand
        state["players"]["calvin"]["hand"] = self._pick_labels(
            deck,
            ["♠️K", "♥️K"],
        )
        state["players"]["bot2"]["hand"] = self._pick_labels(
            deck,
            [
                "♣️4",
                "♦️Q",
                "♣️5",
                "♥️5",
                "♦️3",
                "♠️4",
                "♣️3",
                "♣️3",
                "♦️4",
                "♠️K",
            ],
        )
        state["players"]["zhu"]["hand"] = self._pick_labels(deck, ["♦️7"])
        state["seen_cards"] = [card["id"] for card in deck]
        self._assert_consistent_card_zones(state)

        hand_map = guandan._map_hand_by_id(bot4_hand)
        with mock.patch.object(
            guandan,
            "_determinize_state",
            side_effect=AssertionError("public closeout should run before determinization"),
        ):
            action = guandan.GuandanGame.bot_move(state, "bot4")

        self.assertEqual(action.get("type"), "play")
        chosen_cards = [hand_map[cid] for cid in action.get("card_ids", [])]
        chosen_combo = guandan._evaluate_combo(
            chosen_cards,
            state["level_rank"],
            state.get("config", {}),
        )
        self.assertEqual(chosen_combo.get("type"), "pair")
        self.assertEqual(
            chosen_combo.get("rank_value"),
            guandan._point_order_value(11, state["level_rank"]),
        )
        self.assertCountEqual(
            [guandan._card_label(card) for card in chosen_cards],
            ["♥️2", "♣️J"],
        )
        self.assertEqual(
            state["bot_explain"]["bot4"]["method_details"].get("minimax_stop_reason"),
            "public_closeout",
        )
        details = state["bot_explain"]["bot4"]["method_details"]
        self.assertGreater(
            details["minimax_closeout_hold_probability"],
            details["minimax_closeout_runner_probability"],
        )

    def test_save_e812cc_endgame_leads_small_joker_before_pair(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot3"
        state["current_trick"] = None
        state["pass_count"] = 0
        state["trick_plays"] = {}
        state["finish_order"] = ["zhu"]
        state["players"]["zhu"]["hand"] = []
        state["players"]["zhu"]["finished"] = True
        state["players"]["zhu"]["finish_rank"] = 1
        state["config"]["bot_mode"] = "auto"
        state["config"]["bot_endgame_threshold"] = 24
        state["config"]["bot_minimax_depth"] = 5
        state["config"]["bot_minimax_width"] = 8
        state["config"]["bot_minimax_time_ms"] = 180
        state["visible_card_id"] = None
        state["known_card_owners"] = {}

        deck = guandan._full_deck()
        bot3_hand = self._pick_labels(deck, ["🃏S", "♣️3", "♣️3"])
        calvin_hand = self._pick_labels(deck, ["♦️Q", "♦️Q"])
        bot4_hand = self._pick_labels(deck, ["🃏B", "♦️K", "♣️Q", "♠️6"])
        state["players"]["bot3"]["hand"] = bot3_hand
        state["players"]["calvin"]["hand"] = calvin_hand
        state["players"]["bot4"]["hand"] = bot4_hand
        state["seen_cards"] = [card["id"] for card in deck]

        # An older, uninformative pass against a big joker currently masks the
        # decisive latest pass against the level card in the scalar pass limit.
        state["pass_limits"] = {
            "calvin": {"single": 100, "pair": 60},
            "bot3": {"single": 100, "pair": 55},
            "bot4": {"single": 70, "pair": 60},
        }
        state["round_memories"] = [
            {
                "round_number": 1,
                "tricks": [
                    {
                        "index": 11,
                        "leader_id": "calvin",
                        "winner_id": "bot3",
                        "status": "completed",
                        "actions": [
                            {
                                "player_id": "calvin",
                                "type": "play",
                                "combo_type": "single",
                                "cards": [
                                    {"label": "♦️A", "rank": 14, "suit": "diamonds", "joker": None}
                                ],
                                "hand_count_after": 2,
                            },
                            {
                                "player_id": "bot3",
                                "type": "play",
                                "combo_type": "single",
                                "cards": [
                                    {"label": "♦️2", "rank": 2, "suit": "diamonds", "joker": None}
                                ],
                                "hand_count_after": 3,
                            },
                            {"player_id": "bot4", "type": "pass"},
                            {"player_id": "calvin", "type": "pass"},
                        ],
                    }
                ],
            }
        ]

        hand_map = guandan._map_hand_by_id(bot3_hand)
        real_random = random.Random
        with mock.patch.object(guandan.random, "Random", side_effect=lambda *args, **kwargs: real_random(0)):
            action = guandan.GuandanGame.bot_move(state, "bot3")

        self.assertEqual(action.get("type"), "play")
        chosen_labels = [guandan._card_label(hand_map[cid]) for cid in action.get("card_ids", [])]
        self.assertEqual(chosen_labels, ["🃏S"])

    def test_minimax_stops_at_round_end_instead_of_searching_next_round(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot4"
        state["current_trick"] = None
        state["pass_count"] = 0
        state["trick_plays"] = {}
        state["finish_order"] = ["calvin"]
        state["players"]["calvin"]["hand"] = []
        state["players"]["calvin"]["finished"] = True
        state["players"]["calvin"]["finish_rank"] = 1
        state["config"]["bot_mode"] = "auto"
        state["config"]["bot_endgame_threshold"] = 999
        state["config"]["bot_minimax_depth"] = 5
        state["config"]["bot_minimax_width"] = 8

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        state["players"]["zhu"]["hand"] = [pick_label("♣️K")]
        state["players"]["bot3"]["hand"] = [
            pick_label("♣️J"),
            pick_label("♠️7"),
            pick_label("♣️7"),
            pick_label("♦️7"),
            pick_label("♠️7"),
            pick_label("♠️Q"),
        ]
        state["players"]["bot4"]["hand"] = [
            pick_label("♣️A"),
            pick_label("♣️A"),
            pick_label("♣️Q"),
            pick_label("♥️10"),
            pick_label("♠️10"),
            pick_label("♣️10"),
            pick_label("♥️4"),
        ]
        for pid in ("zhu", "bot3", "bot4"):
            state["players"][pid]["finished"] = False
            state["players"][pid]["finish_rank"] = None

        hand_map = guandan._map_hand_by_id(state["players"]["bot4"]["hand"])
        chosen = guandan._minimax_pick_action(state, "bot4", depth=5, width=8, deadline=None)
        self.assertIsNotNone(chosen)
        self.assertEqual(chosen.get("type"), "play")
        chosen_labels = [guandan._card_label(hand_map[cid]) for cid in chosen.get("card_ids", [])]
        self.assertNotEqual(chosen_labels, ["♥️4"])

    def test_round_end_waits_for_all_players_to_ready(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "round_end"
        state["round_number"] = 3
        state["finish_order"] = ["calvin", "bot3", "zhu", "bot4"]
        state["dealer_team"] = "A"
        for pid in state["turn_order"]:
            state["players"][pid]["round_ready"] = False

        action = guandan.GuandanGame.bot_move(state, "bot3")
        self.assertEqual(action, {"type": "next_round", "delay_ms": 500})

        _, error = guandan.GuandanGame.apply_action(state, "bot3", {"type": "next_round"})
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "round_end")
        self.assertEqual(state["round_number"], 3)
        self.assertTrue(state["players"]["bot3"]["round_ready"])
        self.assertEqual(guandan.GuandanGame.get_legal_actions(state, "bot3"), [])
        self.assertEqual(guandan.GuandanGame.get_legal_actions(state, "calvin"), ["next_round"])

        _, error = guandan.GuandanGame.apply_action(state, "calvin", {"type": "next_round"})
        self.assertIsNone(error)
        _, error = guandan.GuandanGame.apply_action(state, "zhu", {"type": "next_round"})
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "round_end")
        self.assertEqual(state["round_number"], 3)

        _, error = guandan.GuandanGame.apply_action(state, "bot4", {"type": "next_round"})
        self.assertIsNone(error)
        self.assertEqual(state["round_number"], 4)
        self.assertIn(state["phase"], ("playing", "tribute"))
        self.assertTrue(all(not state["players"][pid]["round_ready"] for pid in state["turn_order"]))

    def test_lead_prefers_lower_steel_plate_when_two_steel_plates_exist(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "B"
        state["level_rank"] = 2
        state["current_turn"] = "bot3"
        state["current_trick"] = None

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        state["players"]["bot3"]["hand"] = [
            pick_label(label)
            for label in [
                "🃏S",
                "♦️J",
                "♥️J",
                "♠️J",
                "♥️J",
                "♦️J",
                "♥️10",
                "♥️10",
                "♠️10",
                "♥️4",
                "♣️4",
                "♣️4",
                "♣️3",
                "♠️3",
                "♣️3",
            ]
        ]
        state["players"]["calvin"]["hand"] = deck[:7]
        del deck[:7]
        state["players"]["zhu"]["hand"] = deck[:20]
        del deck[:20]
        state["players"]["bot4"]["hand"] = deck[:10]
        del deck[:10]

        real_random = random.Random
        with mock.patch.object(guandan.random, "Random", side_effect=lambda *args, **kwargs: real_random(0)):
            action = guandan.GuandanGame.bot_move(state, "bot3")

        self.assertEqual(action.get("type"), "play")
        hand_map = guandan._map_hand_by_id(state["players"]["bot3"]["hand"])
        chosen_cards = [hand_map[cid] for cid in action.get("card_ids", []) if cid in hand_map]
        chosen_labels = [guandan._card_label(card) for card in chosen_cards]
        chosen_combo = guandan._evaluate_combo(chosen_cards, state["level_rank"], state.get("config", {}))
        self.assertEqual(chosen_combo.get("type"), "steel_plate")
        self.assertEqual(chosen_labels, ["♣️3", "♠️3", "♣️3", "♥️4", "♣️4", "♣️4"])

    def test_opening_preserves_control_and_values_steel_plate_over_small_three(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot2"
        state["current_trick"] = None
        state["config"]["bot_mode"] = "heuristic"

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        hand = [
            pick_label(label)
            for label in [
                "🃏S",
                "♥️A",
                "♠️K",
                "♦️K",
                "♣️Q",
                "♦️J",
                "♠️J",
                "♥️10",
                "♠️10",
                "♦️7",
                "♠️7",
                "♦️7",
                "♣️7",
                "♦️6",
                "♣️6",
                "♦️6",
                "♥️5",
                "♣️5",
                "♦️5",
                "♥️4",
                "♠️4",
                "♦️4",
            ]
        ]
        state["players"]["bot2"]["hand"] = hand
        for pid, count in (("calvin", 25), ("zhu", 26), ("bot4", 27)):
            state["players"][pid]["hand"] = deck[:count]
            del deck[:count]

        real_random = random.Random
        with mock.patch.object(guandan.random, "Random", side_effect=lambda *args, **kwargs: real_random(0)):
            action = guandan.GuandanGame.bot_move(state, "bot2")

        self.assertEqual(action.get("type"), "play")
        hand_map = guandan._map_hand_by_id(hand)
        chosen_cards = [hand_map[cid] for cid in action.get("card_ids", []) if cid in hand_map]
        chosen_labels = [guandan._card_label(card) for card in chosen_cards]
        chosen_combo = guandan._evaluate_combo(chosen_cards, state["level_rank"], state.get("config", {}))
        self.assertIn(chosen_combo.get("type"), ("pair", "steel_plate"))
        self.assertFalse(any(guandan._is_joker(card) or card.get("rank") == 7 for card in chosen_cards))
        if chosen_combo["type"] == "pair":
            self.assertEqual([card["rank"] for card in chosen_cards], [10, 10])
        else:
            self.assertIn(
                chosen_labels,
                [["♥️4", "♠️4", "♦️4", "♥️5", "♣️5", "♦️5"],
                 ["♥️5", "♣️5", "♦️5", "♦️6", "♣️6", "♦️6"]],
            )
        steel = [card["id"] for card in hand if card.get("rank") in (4, 5)]
        triple = [card["id"] for card in hand if card.get("rank") == 5]
        self.assertGreater(guandan._bot_score_components(state, "bot2", steel, 4)["total"],
                           guandan._bot_score_components(state, "bot2", triple, 4)["total"])

    def test_lead_avoids_high_wild_straight_and_keeps_low_structure(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 2
        state["dealer_team"] = "A"
        state["level_rank"] = 5
        state["current_turn"] = "bot3"
        state["current_trick"] = None

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        state["players"]["bot3"]["hand"] = [
            pick_label(label)
            for label in [
                "🃏S",
                "♥️5",
                "♣️5",
                "♦️5",
                "♣️5",
                "♣️A",
                "♠️K",
                "♦️Q",
                "♣️Q",
                "♣️Q",
                "♦️Q",
                "♥️Q",
                "♥️J",
                "♦️10",
                "♦️8",
                "♦️7",
                "♣️7",
                "♠️7",
                "♥️7",
                "♦️6",
                "♠️6",
                "♠️4",
                "♠️4",
                "♠️3",
                "♥️3",
                "♣️2",
                "♣️2",
            ]
        ]
        state["players"]["calvin"]["hand"] = deck[:27]
        del deck[:27]
        state["players"]["bot2"]["hand"] = deck[:27]
        del deck[:27]
        state["players"]["zhu"]["hand"] = deck[:27]
        del deck[:27]

        real_random = random.Random
        with mock.patch.object(guandan.random, "Random", side_effect=lambda *args, **kwargs: real_random(0)):
            action = guandan.GuandanGame.bot_move(state, "bot3")

        self.assertEqual(action.get("type"), "play")
        hand_map = guandan._map_hand_by_id(state["players"]["bot3"]["hand"])
        chosen_cards = [hand_map[cid] for cid in action.get("card_ids", []) if cid in hand_map]
        chosen_labels = [guandan._card_label(card) for card in chosen_cards]
        chosen_combo = guandan._evaluate_combo(chosen_cards, state["level_rank"], state.get("config", {}))
        self.assertIn(chosen_combo.get("type"), ("pair", "three_pairs"))
        self.assertIn(
            chosen_labels,
            [
                ["♦️6", "♠️6"],
                ["♣️2", "♣️2", "♠️3", "♥️3", "♠️4", "♠️4"],
            ],
        )

    def test_full_house_response_avoids_spending_wild_when_natural_response_exists(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 2
        state["dealer_team"] = "A"
        state["level_rank"] = 5
        state["current_turn"] = "bot2"

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        def pick_rank_suit(rank, suit):
            for idx, card in enumerate(deck):
                if card.get("rank") == rank and card.get("suit") == suit:
                    return deck.pop(idx)
            raise AssertionError((rank, suit))

        trick_cards = [
            pick_rank_suit(8, "spades"),
            pick_rank_suit(8, "clubs"),
            pick_rank_suit(8, "diamonds"),
            pick_rank_suit(2, "diamonds"),
            pick_rank_suit(2, "diamonds"),
        ]
        state["players"]["bot2"]["hand"] = [
            pick_label(label)
            for label in [
                "♥️5",
                "♦️5",
                "♦️A",
                "♦️A",
                "♥️A",
                "♠️A",
                "♠️K",
                "♥️K",
                "♠️Q",
                "♦️J",
                "♥️J",
                "♠️10",
                "♠️9",
                "♣️9",
                "♣️8",
                "♠️7",
                "♦️7",
                "♣️7",
                "♥️6",
                "♣️4",
                "♦️3",
                "♠️3",
                "♦️3",
                "♠️2",
                "♥️2",
                "♥️2",
                "♠️2",
            ]
        ]
        state["players"]["calvin"]["hand"] = deck[:18]
        del deck[:18]
        state["players"]["zhu"]["hand"] = deck[:27]
        del deck[:27]
        state["players"]["bot3"]["hand"] = deck[:16]
        del deck[:16]
        state["current_trick"] = {
            "player_id": "calvin",
            "cards": [card["id"] for card in trick_cards],
            "combo": guandan._evaluate_combo(trick_cards, state["level_rank"], state.get("config", {})),
        }

        real_random = random.Random
        with mock.patch.object(guandan.random, "Random", side_effect=lambda *args, **kwargs: real_random(0)):
            action = guandan.GuandanGame.bot_move(state, "bot2")

        chosen = state.get("bot_explain", {}).get("bot2", {}).get("chosen", {}).get("cards", [])
        self.assertNotIn("♥️5", chosen)
        if action.get("type") == "play":
            hand_map = guandan._map_hand_by_id(state["players"]["bot2"]["hand"])
            chosen_cards = [hand_map[cid] for cid in action.get("card_ids", []) if cid in hand_map]
            combo = guandan._evaluate_combo(chosen_cards, state["level_rank"], state.get("config", {}))
            self.assertEqual(combo.get("type"), "full_house")
            self.assertFalse(combo.get("uses_wild"))
        else:
            self.assertEqual(action.get("type"), "pass")

    def test_three_response_does_not_pass_when_lane_to_teammate_is_opened_for_opponent(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 2
        state["dealer_team"] = "A"
        state["level_rank"] = 5
        state["current_turn"] = "bot3"

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        def pick_rank_suit(rank, suit):
            for idx, card in enumerate(deck):
                if card.get("rank") == rank and card.get("suit") == suit:
                    return deck.pop(idx)
            raise AssertionError((rank, suit))

        trick_cards = [
            pick_rank_suit(3, "clubs"),
            pick_rank_suit(3, "clubs"),
            pick_rank_suit(3, "hearts"),
        ]
        state["players"]["bot3"]["hand"] = [
            pick_label(label)
            for label in [
                "🃏S",
                "♥️5",
                "♣️5",
                "♦️5",
                "♣️5",
                "♣️Q",
                "♣️Q",
                "♦️Q",
                "♦️7",
                "♦️8",
                "♣️7",
                "♠️7",
                "♥️7",
                "♦️6",
                "♠️6",
            ]
        ]
        state["players"]["calvin"]["hand"] = deck[:13]
        del deck[:13]
        state["players"]["bot2"]["hand"] = deck[:15]
        del deck[:15]
        state["players"]["zhu"]["hand"] = deck[:22]
        del deck[:22]
        state["current_trick"] = {
            "player_id": "zhu",
            "cards": [card["id"] for card in trick_cards],
            "combo": guandan._evaluate_combo(trick_cards, state["level_rank"], state.get("config", {})),
        }

        real_random = random.Random
        with mock.patch.object(guandan.random, "Random", side_effect=lambda *args, **kwargs: real_random(0)):
            action = guandan.GuandanGame.bot_move(state, "bot3")

        self.assertEqual(action.get("type"), "play")
        hand_map = guandan._map_hand_by_id(state["players"]["bot3"]["hand"])
        chosen_cards = [hand_map[cid] for cid in action.get("card_ids", []) if cid in hand_map]
        chosen_combo = guandan._evaluate_combo(chosen_cards, state["level_rank"], state.get("config", {}))
        self.assertEqual(chosen_combo.get("type"), "three")
        chosen_labels = [guandan._card_label(card) for card in chosen_cards]
        self.assertEqual(chosen_labels, ["♣️Q", "♣️Q", "♦️Q"])

    def test_midgame_lead_preserves_high_control_and_straight_material(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot2"
        state["config"]["bot_endgame_threshold"] = 0
        state["current_trick"] = None

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        hand = [
            pick_label(label)
            for label in [
                "🃏B",
                "🃏S",
                "♦️2",
                "♣️2",
                "♥️A",
                "♦️A",
                "♠️J",
                "♠️9",
                "♣️8",
                "♣️7",
                "♣️6",
                "♥️6",
                "♦️6",
                "♦️5",
                "♦️5",
                "♣️5",
                "♦️4",
                "♠️3",
            ]
        ]
        state["players"]["bot2"]["hand"] = hand
        state["players"]["calvin"]["hand"] = []
        state["players"]["calvin"]["finished"] = True
        state["players"]["calvin"]["finish_rank"] = 1
        state["finish_order"] = ["calvin"]
        for pid, count in (("zhu", 15), ("bot4", 17)):
            state["players"][pid]["hand"] = deck[:count]
            del deck[:count]

        action = guandan.GuandanGame.bot_move(state, "bot2")
        self.assertEqual(action.get("type"), "play")
        hand_map = guandan._map_hand_by_id(hand)
        chosen_cards = [hand_map[cid] for cid in action.get("card_ids", [])]
        chosen_combo = guandan._evaluate_combo(chosen_cards, state["level_rank"], state.get("config", {}))
        if chosen_combo.get("type") == "single":
            self.assertEqual([card["rank"] for card in chosen_cards], [3])
            remaining = guandan._remove_cards(hand, action["card_ids"])
            straight = [next(card for card in remaining if card.get("rank") == rank)
                        for rank in (5, 6, 7, 8, 9)]
            self.assertEqual(guandan._evaluate_combo(straight, 2, {})["type"], "straight")
        else:
            self.assertEqual(chosen_combo.get("type"), "straight")
            self.assertEqual(sorted(card.get("rank") for card in chosen_cards), [5, 6, 7, 8, 9])

    def test_midgame_response_splits_non_wild_level_pair_when_it_preserves_straight_bridge(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot3"
        state["config"]["bot_mode"] = "heuristic"
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        bot_hand = [
            pick_label(label)
            for label in [
                "🃏B",
                "🃏S",
                "🃏S",
                "♠️2",
                "♦️2",
                "♣️2",
                "♦️K",
                "♥️Q",
                "♥️10",
                "♦️10",
                "♣️10",
                "♦️9",
                "♠️9",
                "♣️8",
                "♠️8",
                "♦️8",
                "♥️6",
                "♠️5",
                "♥️4",
                "♥️3",
            ]
        ]
        lead_pair = [pick_label("♦️A"), pick_label("♥️A")]
        used_ids = {card["id"] for card in bot_hand}
        used_ids.update(card["id"] for card in lead_pair)
        remaining = [card for card in deck if card["id"] not in used_ids]
        state["players"]["bot3"]["hand"] = bot_hand
        state["players"]["calvin"]["hand"] = remaining[:8]
        state["players"]["zhu"]["hand"] = remaining[8:34]
        state["players"]["bot4"]["hand"] = remaining[34:54]
        state["current_trick"] = {
            "player_id": "calvin",
            "cards": [card["id"] for card in lead_pair],
            "combo": guandan._evaluate_combo(lead_pair, state["level_rank"], state.get("config", {})),
        }

        hand_map = guandan._map_hand_by_id(bot_hand)
        pair_two_ids = [
            card["id"]
            for card in bot_hand
            if guandan._card_label(card) in ("♠️2", "♦️2")
        ]
        pass_score = guandan._bot_score_play(state, "bot3", None, depth=4)
        pair_score = guandan._bot_score_play(state, "bot3", pair_two_ids, depth=4)
        pair_components = guandan._bot_score_components(state, "bot3", pair_two_ids, depth=4)

        self.assertGreater(pair_components.get("level_response_flex", 0.0), 0.0)
        self.assertGreater(pair_score, pass_score)

        action = guandan.GuandanGame.bot_move(state, "bot3")
        self.assertEqual(action.get("type"), "play")
        chosen_cards = [hand_map[cid] for cid in action.get("card_ids", [])]
        self.assertEqual(len(chosen_cards), 2)
        self.assertTrue(all(card.get("rank") == 2 for card in chosen_cards))
        self.assertTrue(all(not guandan._is_wild(card, state["level_rank"]) for card in chosen_cards))

    def test_history_backed_stall_hand_prefers_low_bomb_over_passing_pair_twos(self):
        players = [
            {"player_id": "shuai", "name": "帅比", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "B"
        state["level_rank"] = 2
        state["current_turn"] = "bot3"
        state["config"]["bot_mode"] = "heuristic"
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        bot3_hand = [
            pick_label(label)
            for label in [
                "♦️Q",
                "♣️9",
                "♥️9",
                "♠️9",
                "♦️7",
                "♥️7",
                "♥️6",
                "♠️6",
                "♣️6",
                "♠️5",
                "♥️5",
                "♥️4",
                "♦️4",
                "♠️4",
                "♣️4",
                "♠️3",
                "♣️J",
            ]
        ]
        zhu_pair = [pick_label("♣️2"), pick_label("♠️2")]

        used_ids = {card["id"] for card in bot3_hand}
        used_ids.update(card["id"] for card in zhu_pair)
        remaining = [card for card in deck if card["id"] not in used_ids]

        state["players"]["bot3"]["hand"] = bot3_hand
        state["players"]["shuai"]["hand"] = remaining[:17]
        state["players"]["bot2"]["hand"] = remaining[17:34]
        state["players"]["zhu"]["hand"] = remaining[34:48]
        state["current_trick"] = {
            "player_id": "zhu",
            "cards": [card["id"] for card in zhu_pair],
            "combo": guandan._evaluate_combo(zhu_pair, state["level_rank"], state.get("config", {})),
        }
        state["trick_plays"] = {
            "shuai": "pass",
            "bot2": "pass",
            "zhu": zhu_pair,
        }
        state["round_memories"] = [
            {
                "round_number": 1,
                "tricks": [
                    {
                        "actions": [
                            {"player_id": "bot2", "type": "play", "combo_type": "straight", "cards": [], "hand_count_after": 22},
                            {"player_id": "zhu", "type": "play", "combo_type": "straight", "cards": [], "hand_count_after": 22},
                            {"player_id": "bot3", "type": "pass"},
                            {"player_id": "shuai", "type": "pass"},
                            {"player_id": "bot2", "type": "play", "combo_type": "straight", "cards": [], "hand_count_after": 17},
                            {"player_id": "zhu", "type": "play", "combo_type": "bomb", "cards": [], "hand_count_after": 18},
                            {"player_id": "bot3", "type": "pass"},
                            {"player_id": "shuai", "type": "pass"},
                            {"player_id": "bot2", "type": "pass"},
                        ]
                    },
                    {
                        "actions": [
                            {
                                "player_id": "zhu",
                                "type": "play",
                                "combo_type": "single",
                                "cards": [{"label": "♣️6", "rank": 6, "suit": "clubs", "joker": None, "is_wild": False}],
                                "hand_count_after": 17,
                            },
                            {
                                "player_id": "bot3",
                                "type": "play",
                                "combo_type": "single",
                                "cards": [{"label": "♣️8", "rank": 8, "suit": "clubs", "joker": None, "is_wild": False}],
                                "hand_count_after": 26,
                            },
                            {
                                "player_id": "shuai",
                                "type": "play",
                                "combo_type": "single",
                                "cards": [{"label": "♠️A", "rank": 14, "suit": "spades", "joker": None, "is_wild": False}],
                                "hand_count_after": 26,
                            },
                            {"player_id": "bot2", "type": "pass"},
                            {"player_id": "zhu", "type": "pass"},
                            {
                                "player_id": "bot3",
                                "type": "play",
                                "combo_type": "single",
                                "cards": [{"label": "♦️2", "rank": 2, "suit": "diamonds", "joker": None, "is_wild": False}],
                                "hand_count_after": 25,
                            },
                            {"player_id": "shuai", "type": "pass"},
                            {"player_id": "bot2", "type": "pass"},
                            {
                                "player_id": "zhu",
                                "type": "play",
                                "combo_type": "single",
                                "cards": [{"label": "🃏S", "rank": None, "suit": None, "joker": "small", "is_wild": False}],
                                "hand_count_after": 16,
                            },
                            {
                                "player_id": "bot3",
                                "type": "play",
                                "combo_type": "single",
                                "cards": [{"label": "🃏B", "rank": None, "suit": None, "joker": "big", "is_wild": False}],
                                "hand_count_after": 24,
                            },
                            {"player_id": "shuai", "type": "play", "combo_type": "bomb", "cards": [], "hand_count_after": 22},
                            {"player_id": "bot2", "type": "pass"},
                            {"player_id": "zhu", "type": "pass"},
                            {"player_id": "bot3", "type": "pass"},
                        ]
                    },
                    {
                        "actions": [
                            {"player_id": "shuai", "type": "play", "combo_type": "full_house", "cards": [], "hand_count_after": 17},
                            {"player_id": "bot2", "type": "pass"},
                            {"player_id": "zhu", "type": "pass"},
                            {"player_id": "bot3", "type": "play", "combo_type": "full_house", "cards": [], "hand_count_after": 19},
                            {"player_id": "shuai", "type": "pass"},
                            {"player_id": "bot2", "type": "pass"},
                            {"player_id": "zhu", "type": "pass"},
                        ]
                    },
                    {
                        "actions": [
                            {"player_id": "bot3", "type": "play", "combo_type": "pair", "cards": [], "hand_count_after": 17},
                            {"player_id": "shuai", "type": "pass"},
                            {"player_id": "bot2", "type": "pass"},
                            {
                                "player_id": "zhu",
                                "type": "play",
                                "combo_type": "pair",
                                "cards": [
                                    {"label": "♣️2", "rank": 2, "suit": "clubs", "joker": None, "is_wild": False},
                                    {"label": "♠️2", "rank": 2, "suit": "spades", "joker": None, "is_wild": False},
                                ],
                                "hand_count_after": 14,
                            },
                        ]
                    },
                ],
            }
        ]

        hand_map = guandan._map_hand_by_id(bot3_hand)
        bomb_ids = [
            card["id"]
            for card in bot3_hand
            if guandan._card_label(card) in ("♥️4", "♦️4", "♠️4", "♣️4")
        ]
        pass_components = guandan._bot_score_components(state, "bot3", None, depth=4)
        bomb_components = guandan._bot_score_components(state, "bot3", bomb_ids, depth=4)
        pass_score = guandan._bot_score_play(state, "bot3", None, depth=4)
        bomb_score = guandan._bot_score_play(state, "bot3", bomb_ids, depth=4)

        self.assertLess(pass_components.get("pass_stall_shape_risk", 0.0), 0.0)
        self.assertGreater(bomb_components.get("bomb_shape_upgrade", 0.0), 0.0)
        self.assertGreater(bomb_score, pass_score)

        action = guandan.GuandanGame.bot_move(state, "bot3")
        self.assertEqual(action.get("type"), "play")
        chosen_labels = sorted(guandan._card_label(hand_map[cid]) for cid in action.get("card_ids", []))
        self.assertEqual(chosen_labels, ["♠️4", "♣️4", "♥️4", "♦️4"])

    def test_short_hand_single_pressure_prefers_clean_natural_cover_over_bomb(self):
        players = [
            {"player_id": "shuai", "name": "帅比", "seat": 0, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "B"
        state["level_rank"] = 2
        state["current_turn"] = "bot3"
        state["config"]["bot_mode"] = "heuristic"

        deck = guandan._full_deck()
        available = list(deck)

        def take(label: str):
            for idx, card in enumerate(available):
                if guandan._card_label(card) == label:
                    return available.pop(idx)
            raise AssertionError(f"missing card {label}")

        bot3_hand = [
            take("♣️9"),
            take("♥️9"),
            take("♠️9"),
            take("♦️9"),
            take("♦️7"),
            take("♥️7"),
            take("♥️6"),
            take("♠️6"),
            take("♦️6"),
            take("♠️5"),
            take("♥️5"),
        ]
        shuai_hand = [take("♠️Q"), take("♣️Q"), take("♠️4"), take("♣️4"), take("♥️8")]
        zhu_hand = [take("♣️A")]
        bot2_hand = [take("♣️K")]
        lead_card = take("♣️6")

        state["players"]["bot3"]["hand"] = bot3_hand
        state["players"]["shuai"]["hand"] = shuai_hand
        state["players"]["zhu"]["hand"] = zhu_hand
        state["players"]["bot2"]["hand"] = bot2_hand
        state["players"]["zhu"]["finished"] = True
        state["players"]["zhu"]["finish_rank"] = 1
        state["players"]["bot2"]["finished"] = True
        state["players"]["bot2"]["finish_rank"] = 2
        state["finish_order"] = ["zhu", "bot2"]

        state["current_trick"] = {
            "player_id": "shuai",
            "cards": [lead_card["id"]],
            "combo": guandan._evaluate_combo([lead_card], state["level_rank"], state.get("config", {})),
        }
        state["trick_plays"] = {"shuai": [lead_card]}

        bomb_ids = [
            card["id"]
            for card in bot3_hand
            if guandan._card_label(card) in ("♣️9", "♥️9", "♠️9", "♦️9")
        ]
        single_seven_ids = [[card["id"]] for card in bot3_hand if guandan._card_label(card) in ("♦️7", "♥️7")]

        bomb_components = guandan._bot_score_components(state, "bot3", bomb_ids, depth=2)
        bomb_score = guandan._bot_score_play(state, "bot3", bomb_ids, depth=2)
        single_scores = [guandan._bot_score_play(state, "bot3", option, depth=2) for option in single_seven_ids]

        self.assertLess(bomb_components.get("bomb_natural_cover_penalty", 0.0), 0.0)
        self.assertTrue(single_scores)
        self.assertGreater(max(single_scores), bomb_score)

    def test_midgame_straight_response_prefers_89TJQ_from_reconstructed_history(self):
        players = [
            {"player_id": "calvin", "name": "calvin", "seat": 0, "is_bot": False},
            {"player_id": "bot3", "name": "Bot 3", "seat": 1, "is_bot": True},
            {"player_id": "zhu", "name": "zhu", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["round_number"] = 1
        state["dealer_team"] = "A"
        state["level_rank"] = 2
        state["current_turn"] = "bot3"
        state["config"]["bot_mode"] = "heuristic"
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()

        def pick_label(label):
            for idx, card in enumerate(deck):
                if guandan._card_label(card) == label:
                    return deck.pop(idx)
            raise AssertionError(f"missing card {label}")

        bot3_hand = [
            pick_label(label)
            for label in [
                "🃏S",
                "♥️2",
                "♠️A",
                "♣️A",
                "♠️K",
                "♥️K",
                "♣️Q",
                "♠️J",
                "♠️10",
                "♥️9",
                "♠️9",
                "♠️8",
                "♣️7",
                "♥️7",
                "♣️7",
                "♣️6",
                "♠️6",
                "♠️6",
                "♠️5",
                "♦️5",
            ]
        ]
        trick_cards = [pick_label(label) for label in ["♣️3", "♦️4", "♣️5", "♠️A", "♣️2"]]

        state["players"]["bot3"]["hand"] = bot3_hand
        state["players"]["calvin"]["hand"] = []
        state["players"]["calvin"]["finished"] = True
        state["finish_order"] = ["calvin"]
        state["players"]["zhu"]["hand"] = deck[:20]
        del deck[:20]
        state["players"]["bot4"]["hand"] = deck[:20]
        del deck[:20]
        state["current_trick"] = {
            "player_id": "zhu",
            "cards": [card["id"] for card in trick_cards],
            "combo": guandan._evaluate_combo(trick_cards, state["level_rank"], state.get("config", {})),
        }
        state["trick_plays"] = {"zhu": trick_cards}
        state["round_memories"] = [
            {
                "round_number": 1,
                "tricks": [
                    {
                        "actions": [
                            {
                                "player_id": "calvin",
                                "type": "play",
                                "combo_type": "single",
                                "cards": [{"label": "♠️3", "rank": 3, "suit": "spades", "joker": None, "is_wild": False}],
                                "hand_count_after": 26,
                            },
                            {
                                "player_id": "bot3",
                                "type": "play",
                                "combo_type": "single",
                                "cards": [{"label": "♣️2", "rank": 2, "suit": "clubs", "joker": None, "is_wild": False}],
                                "hand_count_after": 26,
                            },
                            {
                                "player_id": "zhu",
                                "type": "play",
                                "combo_type": "single",
                                "cards": [{"label": "🃏B", "rank": None, "suit": None, "joker": "big", "is_wild": False}],
                                "hand_count_after": 26,
                            },
                            {"player_id": "bot4", "type": "pass"},
                            {"player_id": "calvin", "type": "pass"},
                            {"player_id": "bot3", "type": "pass"},
                        ]
                    },
                    {
                        "actions": [
                            {
                                "player_id": "zhu",
                                "type": "play",
                                "combo_type": "single",
                                "cards": [{"label": "♥️5", "rank": 5, "suit": "hearts", "joker": None, "is_wild": False}],
                                "hand_count_after": 25,
                            },
                            {
                                "player_id": "bot4",
                                "type": "play",
                                "combo_type": "single",
                                "cards": [{"label": "♣️8", "rank": 8, "suit": "clubs", "joker": None, "is_wild": False}],
                                "hand_count_after": 26,
                            },
                            {
                                "player_id": "calvin",
                                "type": "play",
                                "combo_type": "single",
                                "cards": [{"label": "♣️K", "rank": 13, "suit": "clubs", "joker": None, "is_wild": False}],
                                "hand_count_after": 25,
                            },
                            {"player_id": "bot3", "type": "pass"},
                            {"player_id": "zhu", "type": "pass"},
                            {"player_id": "bot4", "type": "pass"},
                        ]
                    },
                    {
                        "actions": [
                            {"player_id": "calvin", "type": "play", "combo_type": "full_house", "cards": [], "hand_count_after": 20},
                            {"player_id": "bot3", "type": "pass"},
                            {"player_id": "zhu", "type": "pass"},
                            {"player_id": "bot4", "type": "play", "combo_type": "bomb", "cards": [], "hand_count_after": 22},
                            {"player_id": "calvin", "type": "pass"},
                            {"player_id": "bot3", "type": "pass"},
                            {"player_id": "zhu", "type": "pass"},
                        ]
                    },
                    {
                        "actions": [
                            {"player_id": "bot4", "type": "play", "combo_type": "pair", "cards": [], "hand_count_after": 20},
                            {"player_id": "calvin", "type": "play", "combo_type": "pair", "cards": [], "hand_count_after": 18},
                            {"player_id": "bot3", "type": "pass"},
                            {"player_id": "zhu", "type": "pass"},
                            {"player_id": "bot4", "type": "pass"},
                        ]
                    },
                    {
                        "actions": [
                            {
                                "player_id": "calvin",
                                "type": "play",
                                "combo_type": "single",
                                "cards": [{"label": "♥️8", "rank": 8, "suit": "hearts", "joker": None, "is_wild": False}],
                                "hand_count_after": 17,
                            },
                            {
                                "player_id": "bot3",
                                "type": "play",
                                "combo_type": "single",
                                "cards": [{"label": "♥️Q", "rank": 12, "suit": "hearts", "joker": None, "is_wild": False}],
                                "hand_count_after": 25,
                            },
                            {"player_id": "zhu", "type": "pass"},
                            {"player_id": "bot4", "type": "pass"},
                            {
                                "player_id": "calvin",
                                "type": "play",
                                "combo_type": "single",
                                "cards": [{"label": "🃏S", "rank": None, "suit": None, "joker": "small", "is_wild": False}],
                                "hand_count_after": 16,
                            },
                            {"player_id": "bot3", "type": "pass"},
                            {"player_id": "zhu", "type": "pass"},
                            {"player_id": "bot4", "type": "pass"},
                        ]
                    },
                    {
                        "actions": [
                            {"player_id": "calvin", "type": "play", "combo_type": "steel_plate", "cards": [], "hand_count_after": 10},
                            {"player_id": "bot3", "type": "pass"},
                            {"player_id": "zhu", "type": "pass"},
                            {"player_id": "bot4", "type": "pass"},
                        ]
                    },
                    {
                        "actions": [
                            {
                                "player_id": "calvin",
                                "type": "play",
                                "combo_type": "single",
                                "cards": [{"label": "🃏B", "rank": None, "suit": None, "joker": "big", "is_wild": False}],
                                "hand_count_after": 9,
                            },
                            {"player_id": "bot3", "type": "pass"},
                            {"player_id": "zhu", "type": "pass"},
                            {"player_id": "bot4", "type": "pass"},
                        ]
                    },
                    {
                        "actions": [
                            {"player_id": "calvin", "type": "play", "combo_type": "full_house", "cards": [], "hand_count_after": 4},
                            {"player_id": "bot3", "type": "pass"},
                            {"player_id": "zhu", "type": "pass"},
                            {"player_id": "bot4", "type": "pass"},
                        ]
                    },
                    {
                        "actions": [
                            {"player_id": "calvin", "type": "play", "combo_type": "bomb", "cards": [], "hand_count_after": 0},
                            {"player_id": "bot3", "type": "pass"},
                            {"player_id": "zhu", "type": "pass"},
                        ]
                    },
                ],
            }
        ]

        real_random = random.Random
        with mock.patch.object(guandan.random, "Random", side_effect=lambda *args, **kwargs: real_random(0)):
            action = guandan.GuandanGame.bot_move(state, "bot3")

        self.assertEqual(action.get("type"), "play")
        hand_map = guandan._map_hand_by_id(bot3_hand)
        chosen_labels = [guandan._card_label(hand_map[cid]) for cid in action.get("card_ids", [])]
        self.assertEqual(chosen_labels, ["♠️8", "♥️9", "♠️10", "♠️J", "♣️Q"])

    def test_relays_clean_single_after_enemy_overcalls_teammate(self):
        players = [
            {"player_id": "mate", "name": "Mate", "seat": 0, "is_bot": False},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "bot", "name": "Bot", "seat": 2, "is_bot": True},
            {"player_id": "opp2", "name": "Opp 2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["config"]["bot_mode"] = "heuristic"

        deck = guandan._full_deck()
        teammate_lead = self._pick_labels(deck, ["♥️3"])[0]
        enemy_overcall = self._pick_labels(deck, ["♦️4"])[0]
        state["players"]["bot"]["hand"] = self._pick_labels(
            deck,
            ["♦️7", "♣️7", "♥️9", "♠️9"],
        )
        state["players"]["mate"]["hand"] = self._pick_labels(
            deck,
            ["♠️6", "♣️10", "♦️J", "♣️Q"],
        )
        state["players"]["opp"]["hand"] = deck[:8]
        state["players"]["opp2"]["hand"] = deck[8:16]
        state["current_trick"] = {
            "player_id": "opp",
            "cards": [enemy_overcall["id"]],
            "combo": guandan._evaluate_combo(
                [enemy_overcall],
                state["level_rank"],
                state.get("config", {}),
            ),
        }
        state["trick_plays"] = {
            "mate": [teammate_lead],
            "opp": [enemy_overcall],
        }
        played = deck[16:] + [teammate_lead, enemy_overcall]
        state.update(visible_card_id=None, known_card_owners={}, seen_cards=[card["id"] for card in played])
        guandan._start_round_memory(state)
        self._assert_consistent_card_zones(state)

        action = guandan.GuandanGame.bot_move(state, "bot")

        self.assertEqual(action.get("type"), "play")
        hand_map = guandan._map_hand_by_id(state["players"]["bot"]["hand"])
        chosen = [hand_map[cid] for cid in action.get("card_ids", [])]
        self.assertEqual(len(chosen), 1)
        self.assertIn(guandan._card_label(chosen[0]), ("♦️7", "♣️7", "♥️9", "♠️9"))

    def test_relays_clean_single_over_teammate_when_holding_short_tail(self):
        players = [
            {"player_id": "bot", "name": "Bot", "seat": 0, "is_bot": True},
            {"player_id": "opp", "name": "Opp", "seat": 1, "is_bot": False},
            {"player_id": "mate", "name": "Mate", "seat": 2, "is_bot": False},
            {"player_id": "opp2", "name": "Opp 2", "seat": 3, "is_bot": False},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot"
        state["config"]["bot_mode"] = "heuristic"

        deck = guandan._full_deck()
        teammate_lead = self._pick_labels(deck, ["♦️8"])[0]
        state["players"]["bot"]["hand"] = self._pick_labels(deck, ["♣️9", "♣️10"])
        state["players"]["mate"]["hand"] = self._pick_labels(
            deck,
            ["♥️6", "♥️7", "♠️7", "♣️K", "🃏S"],
        )
        state["players"]["opp"]["hand"] = deck[:8]
        state["players"]["opp2"]["hand"] = deck[8:16]
        state["current_trick"] = {
            "player_id": "mate",
            "cards": [teammate_lead["id"]],
            "combo": guandan._evaluate_combo(
                [teammate_lead],
                state["level_rank"],
                state.get("config", {}),
            ),
        }
        state["trick_plays"] = {"mate": [teammate_lead]}

        action = guandan.GuandanGame.bot_move(state, "bot")

        self.assertEqual(action.get("type"), "play")
        hand_map = guandan._map_hand_by_id(state["players"]["bot"]["hand"])
        chosen_labels = [guandan._card_label(hand_map[cid]) for cid in action.get("card_ids", [])]
        self.assertEqual(chosen_labels, ["♣️9"])

    def test_save_f620e9_last_defender_uses_small_joker_over_level_two(self):
        players = [
            {"player_id": "ccc", "name": "ccc", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "z", "name": "z", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot2"
        state["level_rank"] = 2
        state["config"]["bot_mode"] = "auto"
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()
        lead = self._pick_labels(deck, ["♠️2"])[0]
        prior_play = self._pick_labels(deck, ["♣️10"])[0]
        bot_hand = self._pick_labels(
            deck,
            [
                "🃏S", "♣️2", "♦️2", "♦️2", "♥️A", "♣️A", "♥️A", "♣️K",
                "♦️K", "♥️K", "♠️J", "♥️10", "♥️9", "♣️8", "♥️7", "♣️7",
                "♥️7", "♥️5", "♣️5", "♣️4", "♥️4", "♥️4", "♦️3",
            ],
        )
        state["players"]["bot2"]["hand"] = bot_hand
        for player_id, count in (("ccc", 23), ("z", 22), ("bot4", 23)):
            state["players"][player_id]["hand"] = deck[:count]
            del deck[:count]

        state["current_trick"] = {
            "player_id": "z",
            "cards": [lead["id"]],
            "combo": guandan._evaluate_combo(
                [lead],
                state["level_rank"],
                state.get("config", {}),
            ),
        }
        state["trick_plays"] = {
            "ccc": "pass",
            "bot2": [prior_play],
            "z": [lead],
            "bot4": "pass",
        }
        state["pass_count"] = 2
        state["seen_cards"] = [lead["id"], prior_play["id"]]
        state["known_card_owners"] = {}
        state["round_memories"] = []
        self._assert_consistent_card_zones(state)

        small_joker = next(card for card in bot_hand if card.get("joker") == "small")
        takeover_bonus = guandan._guandan_ai.call(
            guandan,
            "_last_defender_level_single_joker_takeover_bonus",
            state,
            "bot2",
            [small_joker["id"]],
        )
        pass_components = guandan._bot_score_components(state, "bot2", None, depth=4)

        self.assertGreater(takeover_bonus, 0.0)
        self.assertIn("pass_last_defender_joker", pass_components)

        action = guandan.GuandanGame.bot_move(state, "bot2")

        self.assertEqual(action, {"type": "play", "card_ids": [small_joker["id"]]})
        explain = state["bot_explain"]["bot2"]
        self.assertEqual(explain["method_details"]["heuristic_search_gate"]["reason"],
                         "clear_heuristic_margin")
        self.assertFalse(explain["timing"].get("hard_deadline_reached"))

    def test_save_f620e9_bombs_third_straight_before_enemy_reaches_six_cards(self):
        players = [
            {"player_id": "ccc", "name": "ccc", "seat": 0, "is_bot": False},
            {"player_id": "bot2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "z", "name": "z", "seat": 2, "is_bot": False},
            {"player_id": "bot4", "name": "Bot 4", "seat": 3, "is_bot": True},
        ]
        state = guandan.GuandanGame.init_game({}, players)
        state["phase"] = "playing"
        state["current_turn"] = "bot4"
        state["level_rank"] = 2
        state["config"]["bot_mode"] = "auto"
        state["config"]["bot_endgame_threshold"] = 0

        deck = guandan._full_deck()
        trick_cards = self._pick_labels(
            deck,
            ["♥️9", "♠️10", "♥️J", "♦️Q", "♠️K"],
        )
        bot_hand = self._pick_labels(
            deck,
            [
                "🃏B", "♥️2", "♠️2", "♣️2", "♠️A", "♥️K", "♣️K", "♣️Q",
                "♣️J", "♦️J", "♣️9", "♦️8", "♥️8", "♠️8", "♦️8", "♦️7",
                "♣️6", "♥️6", "♦️6", "♠️6", "♦️6", "♦️4", "♠️4",
            ],
        )
        state["players"]["bot4"]["hand"] = bot_hand
        for player_id, count in (("bot2", 18), ("ccc", 23), ("z", 7)):
            state["players"][player_id]["hand"] = deck[:count]
            del deck[:count]

        current_combo = guandan._evaluate_combo(
            trick_cards,
            state["level_rank"],
            state.get("config", {}),
        )
        state["current_trick"] = {
            "player_id": "z",
            "cards": [card["id"] for card in trick_cards],
            "combo": current_combo,
        }
        state["trick_plays"] = {"z": trick_cards}
        state["pass_count"] = 0
        state["seen_cards"] = [card["id"] for card in trick_cards]
        state["known_card_owners"] = {}

        def straight_memory(hand_count_after):
            return {
                "player_id": "z",
                "type": "play",
                "combo_type": "straight",
                "combo_size": 5,
                "cards": [{} for _ in range(5)],
                "hand_count_after": hand_count_after,
            }

        state["round_memories"] = [
            {
                "round_number": 1,
                "tricks": [
                    {"actions": [straight_memory(17)]},
                    {"actions": [straight_memory(12)]},
                    {"actions": [straight_memory(7)]},
                ],
            }
        ]
        self._assert_consistent_card_zones(state)

        runout_pressure = guandan._guandan_ai.call(
            guandan,
            "_structured_enemy_runout_pressure",
            state,
            "z",
            current_combo,
        )
        self.assertGreaterEqual(runout_pressure, 9.0)
        self.assertTrue(
            guandan._guandan_ai.call(
                guandan,
                "_must_contest_structured_enemy_runout",
                state,
                "bot4",
            )
        )

        two_straights = copy.deepcopy(state)
        transferred = two_straights["players"]["ccc"]["hand"][:5]
        del two_straights["players"]["ccc"]["hand"][:5]
        two_straights["players"]["z"]["hand"].extend(transferred)
        two_straights["round_memories"][0]["tricks"] = two_straights["round_memories"][0]["tricks"][:2]
        two_straights["_ai_eval_cache"] = {}
        self.assertTrue(
            guandan._guandan_ai.call(
                guandan,
                "_must_contest_structured_enemy_runout",
                two_straights,
                "bot4",
            )
        )
        early_action = guandan.GuandanGame.bot_move(two_straights, "bot4")
        early_hand_map = guandan._map_hand_by_id(bot_hand)
        early_cards = [early_hand_map[cid] for cid in early_action.get("card_ids", [])]
        early_combo = guandan._evaluate_combo(
            early_cards,
            two_straights["level_rank"],
            two_straights.get("config", {}),
        )
        self.assertIn(early_combo.get("type"), guandan.BOMB_TYPES)
        self.assertGreater(
            guandan._guandan_ai.call(
                guandan,
                "_remaining_bomb_cover_tier",
                two_straights,
                "bot4",
                early_action.get("card_ids", []),
            ),
            0,
        )

        no_history = copy.deepcopy(state)
        no_history["round_memories"] = []
        no_history["_ai_eval_cache"] = {}
        self.assertEqual(
            guandan._guandan_ai.call(
                guandan,
                "_structured_enemy_runout_pressure",
                no_history,
                "z",
                current_combo,
            ),
            0.0,
        )

        action = guandan.GuandanGame.bot_move(state, "bot4")

        self.assertEqual(action.get("type"), "play")
        hand_map = guandan._map_hand_by_id(bot_hand)
        chosen_cards = [hand_map[cid] for cid in action.get("card_ids", [])]
        chosen_combo = guandan._evaluate_combo(
            chosen_cards,
            state["level_rank"],
            state.get("config", {}),
        )
        self.assertIn(chosen_combo.get("type"), guandan.BOMB_TYPES)
        self.assertFalse(any(guandan._is_wild(card, state["level_rank"]) for card in chosen_cards))
        explain = state["bot_explain"]["bot4"]
        self.assertEqual(explain["method"], "heuristic")
        self.assertEqual(explain["method_details"]["mcts_gate"]["reason"],
                         "large_hands_many_actions")
        self.assertFalse(explain["timing"].get("hard_deadline_reached"))
