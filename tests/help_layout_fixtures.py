import json

from game import get_game


def public_views():
    views = {}
    game_ids = (
        "orloj", "red_doors", "gaia_project", "texas_holdem", "dice_throne",
        "terra_nova", "tucano", "the_crew", "rebel_princess", "castles_of_burgundy",
    )
    for game_id in game_ids:
        definition = get_game(game_id)
        players = [
            {"player_id": f"help-{index}", "name": f"Help Tester {index + 1}", "seat": index}
            for index in range(definition.min_players)
        ]
        config = {} if game_id == "texas_holdem" else {"seed": 125}
        state = definition.module.init_game(config, players)
        views[game_id] = definition.module.get_public_view(state, players[0]["player_id"])
    return views


if __name__ == "__main__":
    print(json.dumps(public_views(), ensure_ascii=False))
