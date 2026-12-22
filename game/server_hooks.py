"""Per-game server integration hooks.

``app.py`` owns generic room, session, save/load, and bot scheduling. Anything
that depends on a specific game's rules, private information, timers, or
HTTP/socket extensions is declared on that game's class as ``SERVER_HOOKS`` and
discovered through :func:`get_server_hooks`.

Declaring hooks on a game class keeps ``app.py`` free of game-id branches::

    from game.server_hooks import GameServerHooks

    class ExampleGame:
        game_id = "example"
        SERVER_HOOKS = GameServerHooks(
            hide_config_seed=True,
            bot_action_visibility="type",
            active_game_guard="unfinished",
        )

Every field has a neutral default, so a game only declares what differs.
"""

from __future__ import annotations

from dataclasses import dataclass, field, fields
from typing import (
    Any,
    Awaitable,
    Callable,
    Dict,
    Hashable,
    Iterable,
    List,
    Mapping,
    Optional,
    Protocol,
    Sequence,
    Tuple,
    TYPE_CHECKING,
    Union,
)

DEFAULT_ACTIVE_GAME_MESSAGE = "This game is still active. Reconnect to the existing room."

ACTIVE_GAME_GUARDS = ("none", "live", "unfinished")
BOT_ACTION_VISIBILITIES = ("raw", "type")

if TYPE_CHECKING:  # pragma: no cover - type hints only, never imported at runtime
    from game.agent_runtime import AgentRequest, AgentRole

State = Dict[str, Any]
Event = Dict[str, Any]
EventList = List[Event]

# "raw" / "type", a set of action types to reduce to their type, or a callable
# that maps an action to its public form.
BotActionVisibility = Union[str, Iterable[str], Callable[[Dict[str, Any]], Dict[str, Any]]]


class ServerContext(Protocol):
    """Runtime services a game hook may use. Implemented by ``app.py``."""

    rooms: Dict[str, Any]
    sessions: Dict[str, Dict[str, Any]]

    def get_room(self, room_id: str) -> Optional[Any]: ...

    def find_player(self, room: Any, player_id: str) -> Optional[Any]: ...

    def room_host_player_id(self, room: Any) -> Optional[str]: ...

    def get_game_definition(self, game_type: str) -> Optional[Any]: ...

    def validate_schema(self, payload: Dict, schema: Dict, label: str) -> Optional[str]: ...

    def save_room(self, room: Any) -> None: ...

    async def emit_room_state(self, room: Any) -> None: ...

    async def emit_game_state(self, room: Any, events: Optional[EventList] = None) -> None: ...

    async def emit_room_list_update(self) -> None: ...

    async def run_bots(self, room: Any) -> None: ...

    async def send_error(self, sid: str, message: str) -> None: ...


@dataclass(frozen=True)
class GameTimer:
    """A server-side deadline owned by a game.

    ``deadline(state)`` returns ``(at_ms, token)`` while a deadline is pending,
    or ``None`` when nothing is pending. ``token`` is any hashable value that
    distinguishes two deadlines with the same timestamp.

    ``resolve(state, now_ms)`` applies the deadline. It returns the events to
    broadcast when something happened, or ``None`` when nothing happened (the
    room is then left untouched and the deadline is not re-armed).
    """

    name: str
    deadline: Callable[[State], Optional[Tuple[int, Hashable]]]
    resolve: Callable[[State, int], Optional[Sequence[Event]]]
    # Proceed (re-broadcast) even when ``resolve`` returns an empty event list.
    emit_when_no_events: bool = False
    # Pure notifications: no state-version bump, no status sync, and no save.
    bump_state_version: bool = True
    # Resolve timers fire immediately when overdue. Notification-only timers
    # must not re-fire while their deadline stays in the past.
    schedule_when_past: bool = True


@dataclass(frozen=True)
class GameServerHooks:
    """Room-server behaviour a game opts into. See module docstring."""

    # --- room state and privacy -------------------------------------------
    hide_config_seed: bool = False
    uses_host_player: bool = False
    filter_events: Optional[Callable[[Sequence[Event], str], Sequence[Event]]] = None
    hide_bot_activity: bool = False
    bot_action_visibility: BotActionVisibility = "raw"
    bot_status_extra: Optional[Callable[[State], Dict[str, Any]]] = None
    augment_action_events: Optional[
        Callable[[Optional[EventList], Dict[str, Any], State, str, Optional[str]], EventList]
    ] = None

    # --- persistence and reconnect ----------------------------------------
    # "none": saves are always exportable/loadable.
    # "live": block while a live unfinished room of this game exists.
    # "unfinished": also block while the latest on-disk save is unfinished.
    active_game_guard: str = "none"
    blocks_save_download: bool = False
    blocks_room_load: bool = False
    save_download_message: Optional[str] = None
    room_load_message: Optional[str] = None
    deserialize_on_load: bool = False
    restore_for_reconnect: bool = False
    restored_player_ids: Optional[Callable[[State], Iterable[str]]] = None
    # Deception deliberately forgets the creator on a cold restore.
    restore_host_player: bool = True
    load_room_status: Optional[Callable[[State, str], Optional[str]]] = None
    run_bots_on_reconnect: bool = False

    # --- start and reopen --------------------------------------------------
    play_again_on_start: bool = False
    start_guard: Optional[Callable[[Any, str, Dict, ServerContext], Optional[str]]] = None
    # Effective minimum players. `room_min_players(room, context)` feeds the
    # lobby gate and `start_min_players(room, config, context)` validates a
    # start attempt against its merged config. Either may return `None` to
    # keep `GameDefinition.min_players`.
    room_min_players: Optional[Callable[[Any, ServerContext], Optional[int]]] = None
    start_min_players: Optional[Callable[[Any, Dict, ServerContext], Optional[int]]] = None
    prepare_start_config: Optional[Callable[[Dict, Dict], Dict]] = None
    finalize_start_config: Optional[Callable[[Dict, Dict], Dict]] = None
    sync_room_config_after_start: Optional[Callable[[Dict, Dict], Optional[Dict]]] = None
    preserve_state_version_on_start: bool = False
    requires_confirmed_end_to_reopen: bool = False
    prepare_reopen_config: Optional[Callable[[Dict], Dict]] = None
    handle_reopen: Optional[Callable[[ServerContext, str, Any], Awaitable[Any]]] = None

    # --- bot runner --------------------------------------------------------
    bot_silent: bool = False
    bot_delay_ms: int = 0
    bot_keep_waiting: Optional[Callable[[State, Sequence[Any]], bool]] = None
    bot_action_still_valid: Optional[Callable[[State, Dict], bool]] = None
    bot_broadcast_raw_action: bool = False
    notify_confirmed_end: bool = False

    # --- agent roles -------------------------------------------------------
    # A game opts into agents by declaring roles and how a turn is built and
    # applied. agent_request receives (state, players) and may declare a third
    # parameter named sponsor_id to learn which player supplied the room's
    # agent credentials. It must build its prompt from what that seat is
    # allowed to see, never from hidden state the sponsor cannot see.
    agent_roles: Tuple[AgentRole, ...] = ()
    agent_rules: str = ""
    agent_request: Optional[Callable[..., Optional[AgentRequest]]] = None
    agent_apply: Optional[Callable[[State, AgentRequest, Any], Optional[Sequence[Event]]]] = None
    # Keep a finished model result even when the room's state version moved
    # while the model was thinking (for example a human acting at the same
    # time). A game opts in only if its agent_apply re-checks request.key and
    # ignores stale results itself.
    agent_keeps_result_on_state_change: bool = False

    # --- extensions --------------------------------------------------------
    timers: Tuple[GameTimer, ...] = ()
    register_routes: Optional[Callable[[Any], None]] = None
    socket_events: Mapping[str, Callable[[ServerContext, str, Any], Awaitable[Any]]] = field(
        default_factory=dict
    )

    def __post_init__(self) -> None:
        if self.active_game_guard not in ACTIVE_GAME_GUARDS:
            raise ValueError(
                f"active_game_guard must be one of {ACTIVE_GAME_GUARDS}, "
                f"got {self.active_game_guard!r}"
            )
        visibility = self.bot_action_visibility
        if isinstance(visibility, str):
            if visibility not in BOT_ACTION_VISIBILITIES:
                raise ValueError(
                    f"bot_action_visibility must be one of {BOT_ACTION_VISIBILITIES}, "
                    f"a collection of action types, or a callable; got {visibility!r}"
                )
        elif not callable(visibility):
            if isinstance(visibility, (bytes, bytearray)) or not isinstance(visibility, Iterable):
                raise TypeError(
                    "bot_action_visibility must be one of "
                    f"{BOT_ACTION_VISIBILITIES}, a collection of action types, or a callable"
                )
            try:
                action_types = frozenset(visibility)
            except TypeError as error:
                raise TypeError("bot_action_visibility action types must be hashable") from error
            if not all(isinstance(item, str) for item in action_types):
                raise TypeError("bot_action_visibility action types must be strings")
            object.__setattr__(self, "bot_action_visibility", action_types)
        if self.bot_delay_ms < 0:
            raise ValueError("bot_delay_ms must not be negative")
        if not isinstance(self.timers, tuple):
            object.__setattr__(self, "timers", tuple(self.timers))
        for timer in self.timers:
            if not isinstance(timer, GameTimer):
                raise TypeError(f"timers must contain GameTimer instances, got {timer!r}")
        if not isinstance(self.agent_roles, tuple):
            object.__setattr__(self, "agent_roles", tuple(self.agent_roles))
        if self.agent_roles:
            # Imported lazily: this module must stay importable on its own for
            # isolated policy runtimes that capture only a fixed set of files.
            from game.agent_runtime import AgentRole

            role_names = []
            for role in self.agent_roles:
                if not isinstance(role, AgentRole):
                    raise TypeError(
                        f"agent_roles must contain AgentRole instances, got {role!r}"
                    )
                role_names.append(role.name)
            if len(role_names) != len(set(role_names)):
                raise ValueError("agent_roles must have unique role names")
        for name, value in (("agent_request", self.agent_request), ("agent_apply", self.agent_apply),
                           ("room_min_players", self.room_min_players),
                           ("start_min_players", self.start_min_players)):
            if value is not None and not callable(value):
                raise TypeError(f"{name} must be callable")


DEFAULT_HOOKS = GameServerHooks()

_HOOK_FIELD_NAMES = frozenset(item.name for item in fields(GameServerHooks))


def build_server_hooks(declaration: Any) -> GameServerHooks:
    """Normalise a ``SERVER_HOOKS`` declaration into a :class:`GameServerHooks`."""
    if declaration is None:
        return DEFAULT_HOOKS
    if isinstance(declaration, GameServerHooks):
        return declaration
    if isinstance(declaration, Mapping):
        unknown = sorted(set(declaration) - _HOOK_FIELD_NAMES)
        if unknown:
            raise TypeError(f"unknown server hook field(s): {', '.join(unknown)}")
        return GameServerHooks(**declaration)
    raise TypeError(
        "SERVER_HOOKS must be a GameServerHooks instance or a mapping of hook fields, "
        f"got {type(declaration).__name__}"
    )


def get_server_hooks(game_def: Any) -> GameServerHooks:
    """Return the hooks declared by ``game_def.module`` (or the neutral defaults)."""
    if game_def is None:
        return DEFAULT_HOOKS
    return build_server_hooks(getattr(game_def.module, "SERVER_HOOKS", None))


def pending_timeout_deadline(
    state: State, *, pending_type: Optional[str] = None
) -> Optional[Tuple[int, Hashable]]:
    """Deadline for games that park a ``pending_timeout`` dict in their state."""
    pending = state.get("pending_timeout")
    if not isinstance(pending, dict):
        return None
    if pending_type is not None and pending.get("type") != pending_type:
        return None
    try:
        at_ms = int(pending.get("at_ms", 0))
    except (TypeError, ValueError):
        return None
    if at_ms <= 0:
        return None
    return at_ms, None


def public_bot_action(visibility: BotActionVisibility, action: Dict[str, Any]) -> Dict[str, Any]:
    """Reduce a bot action to what other players may learn from it."""
    if callable(visibility):
        return visibility(action)
    if visibility == "type":
        return {"type": action.get("type")}
    if visibility in ("raw", None):
        return action
    if action.get("type") in visibility:
        return {"type": action.get("type")}
    return action
