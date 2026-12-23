"""Game-agnostic agent runtime.

A game declares its agent roles and when it needs them through
``SERVER_HOOKS`` (see ``game/server_hooks.py``). ``app.py`` owns the room
lifecycle and calls into this module for everything else:

* per-player credentials, kept in memory only and never written to disk,
* the OpenAI-compatible chat-completions call,
* compact per-role session files under ``.data/<room_id>/agent_sessions``,
* the per-room scratch workspace under ``tmp/agent_rooms/<room_id>``.

Nothing here imports ``app``; games must build ``AgentRequest.context`` from
their own public view so hidden information never leaves the server.
"""

from __future__ import annotations

import base64
import io
import json
import os
import re
import shutil
import socket
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import OrderedDict
from dataclasses import dataclass, field
from typing import Any, Callable, Dict, List, Optional, Tuple

from jsonschema import Draft7Validator, ValidationError

ROOM_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
ROLE_NAME_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")

AGENT_OUTPUT_KINDS = ("text", "structured")
AGENT_EFFORT_LEVELS = ("", "minimal", "low", "medium", "high")
AGENT_SESSION_DIRNAME = "agent_sessions"
AGENT_SESSION_VERSION = 1
AGENT_WORKSPACE_ROOT = os.path.join("tmp", "agent_rooms")

_MAX_URL_LENGTH = 512
_MAX_KEY_LENGTH = 512
_MAX_MODEL_LENGTH = 128
_MAX_TEXT_OUTPUT = 4000
_MAX_RESPONSE_BYTES = 1_048_576
_MAX_TRANSCRIPT = 20
_MAX_DECISIONS = 200
_MAX_PREVIEW = 240
# Image input is optional: most games are text-only. A request may attach a
# few small images, and the encoder keeps each one far below this cap.
_MAX_IMAGES = 16
_MAX_IMAGE_URL = 1_500_000
_MAX_IMAGE_LABEL = 120
_IMAGE_CACHE_MAX = 256
_IMAGE_LEGEND = (
    "Images follow, in order. Each image is preceded by a line naming it; "
    "refer to the images by those names."
)
_LOCAL_HOSTS = frozenset({"localhost", "127.0.0.1", "::1"})

AgentFallback = Callable[[Dict[str, Any], "AgentRequest"], Any]


class AgentError(Exception):
    """A model call failed. ``retryable`` drives the bounded retry loop."""

    def __init__(self, kind: str, message: str, *, retryable: bool = False,
                 status: Optional[int] = None):
        super().__init__(message)
        self.kind = kind
        self.message = message
        self.retryable = retryable
        self.status = status

    def to_public(self) -> Dict[str, Any]:
        return {"kind": self.kind, "message": self.message, "retryable": self.retryable}


@dataclass(frozen=True)
class AgentRole:
    """One agent session a game may need.

    ``fallback`` turns an optional role back into a rule-based judgement or a
    plain bot move when the agent is removed on restore. It returns a
    substitute output in the same shape ``agent_apply`` expects.
    """

    name: str
    responsibility: str
    output: str = "text"
    schema: Optional[Dict[str, Any]] = None
    required: bool = True
    fallback: Optional[AgentFallback] = None
    max_retries: int = 2
    # Recorded decisions kept for replay. Games whose replies carry their own
    # running history lower this so session files stay small.
    max_decisions: int = _MAX_DECISIONS

    def __post_init__(self) -> None:
        if not isinstance(self.name, str) or not ROLE_NAME_RE.match(self.name):
            raise ValueError(f"agent role name must match {ROLE_NAME_RE.pattern}: {self.name!r}")
        if not isinstance(self.responsibility, str) or not self.responsibility.strip():
            raise ValueError(f"agent role {self.name!r} needs a responsibility")
        if self.output not in AGENT_OUTPUT_KINDS:
            raise ValueError(f"agent role {self.name!r} output must be one of {AGENT_OUTPUT_KINDS}")
        if self.output == "structured" and not isinstance(self.schema, dict):
            raise ValueError(f"structured agent role {self.name!r} needs a JSON schema")
        if self.fallback is not None and not callable(self.fallback):
            raise TypeError(f"agent role {self.name!r} fallback must be callable")
        if isinstance(self.max_retries, bool) or not isinstance(self.max_retries, int) or self.max_retries < 0:
            raise ValueError(f"agent role {self.name!r} max_retries must be a non-negative integer")
        if (isinstance(self.max_decisions, bool) or not isinstance(self.max_decisions, int)
                or not 1 <= self.max_decisions <= _MAX_DECISIONS):
            raise ValueError(
                f"agent role {self.name!r} max_decisions must be between 1 and {_MAX_DECISIONS}"
            )

    @property
    def removable(self) -> bool:
        return not self.required and self.fallback is not None


@dataclass(frozen=True)
class AgentImage:
    """One image shown to the model, in the order the request lists it.

    ``data_url`` is an inline ``data:image/...`` URL built on the server, so no
    image is ever fetched from the network on behalf of the model endpoint.
    """

    label: str
    data_url: str

    def __post_init__(self) -> None:
        label = str(self.label or "").strip()
        if len(label) > _MAX_IMAGE_LABEL:
            label = label[:_MAX_IMAGE_LABEL]
        url = str(self.data_url or "").strip()
        if not (url.startswith("data:image/") or url.startswith("https://")):
            raise ValueError("agent image must be a data:image/ or https:// URL")
        if len(url) > _MAX_IMAGE_URL:
            raise ValueError("agent image is too large")
        object.__setattr__(self, "label", label)
        object.__setattr__(self, "data_url", url)


@dataclass(frozen=True)
class AgentRequest:
    """One turn of work for an agent role.

    ``key`` identifies the decision inside a room (for example
    ``"judge:round-3"``). A recorded decision for the same key is replayed
    instead of asking the model again, which keeps retries and restores
    idempotent. ``context`` must come from the role's public view. ``images``
    is optional and only set by games whose state is visual. ``blocked`` is
    ``{"kind", "message"}`` when the game cannot build a usable request (for
    example hidden state the sponsor may not see, or a picture that will not
    render); the runner parks the room with that error and never calls the
    model.
    """

    role: str
    key: str
    round: Any = None
    prompt: str = ""
    context: Dict[str, Any] = field(default_factory=dict)
    images: Tuple[AgentImage, ...] = ()
    blocked: Optional[Dict[str, str]] = None

    def __post_init__(self) -> None:
        if not isinstance(self.role, str) or not ROLE_NAME_RE.match(self.role):
            raise ValueError(f"agent request role must match {ROLE_NAME_RE.pattern}: {self.role!r}")
        if not isinstance(self.key, str) or not self.key.strip():
            raise ValueError("agent request needs a non-empty key")
        images = tuple(self.images or ())
        if len(images) > _MAX_IMAGES:
            raise ValueError(f"agent request accepts at most {_MAX_IMAGES} images")
        for image in images:
            if not isinstance(image, AgentImage):
                raise TypeError("agent request images must be AgentImage instances")
        object.__setattr__(self, "images", images)
        blocked = self.blocked
        if blocked is not None:
            if (not isinstance(blocked, dict)
                    or not isinstance(blocked.get("kind"), str) or not blocked["kind"]
                    or not isinstance(blocked.get("message"), str) or not blocked["message"].strip()):
                raise ValueError("agent request blocked must be {kind, message} strings")
            object.__setattr__(self, "blocked",
                               {"kind": blocked["kind"], "message": blocked["message"]})


@dataclass(frozen=True)
class AgentConfig:
    """A player's credentials and model choice for one room (memory only)."""

    url: str
    api_key: str
    model: str
    effort: str = ""
    allowed_models: Tuple[str, ...] = ()

    @classmethod
    def from_payload(cls, payload: Any) -> "AgentConfig":
        if not isinstance(payload, dict):
            raise AgentError("bad_request", "Agent config must be an object.")
        url = str(payload.get("url") or "").strip()
        api_key = str(payload.get("api_key") or "").strip()
        model = str(payload.get("model") or "").strip()
        if not url or not api_key or not model:
            raise AgentError("bad_request", "Agent config needs a URL, an API key and a model.")
        if len(url) > _MAX_URL_LENGTH or len(api_key) > _MAX_KEY_LENGTH or len(model) > _MAX_MODEL_LENGTH:
            raise AgentError("bad_request", "Agent config field is too long.")
        parsed = urllib.parse.urlparse(url)
        scheme = (parsed.scheme or "").lower()
        host = (parsed.hostname or "").lower()
        if scheme not in ("http", "https") or not host:
            raise AgentError("bad_request", "Agent URL must be an http(s) address.")
        if scheme == "http" and host not in _LOCAL_HOSTS:
            raise AgentError("bad_request", "Agent URL must use https (http is allowed only for localhost).")
        effort = str(payload.get("effort") or "").strip().lower()
        if effort not in AGENT_EFFORT_LEVELS:
            raise AgentError("bad_request", "Unsupported reasoning effort.")
        allowed = _normalize_allowed_models(payload.get("allowed_models"))
        if allowed and model not in allowed:
            raise AgentError("not_allowed", "The selected model is not in the allowed models list.")
        return cls(url=url.rstrip("/"), api_key=api_key, model=model, effort=effort,
                   allowed_models=allowed)


def _normalize_allowed_models(raw: Any) -> Tuple[str, ...]:
    if isinstance(raw, str):
        items = [part.strip() for part in raw.split(",")]
    elif isinstance(raw, (list, tuple)):
        items = [str(item).strip() for item in raw]
    else:
        items = []
    return tuple(item[:_MAX_MODEL_LENGTH] for item in items if item)


def redact(text: str, secret: str) -> str:
    """Keep a credential out of anything that may be shown or logged."""
    if not secret:
        return text
    return text.replace(secret, "***")


def _classify_http_error(exc: urllib.error.HTTPError, secret: str) -> AgentError:
    status = exc.code
    detail = ""
    try:
        raw = exc.read(2048).decode("utf-8", "replace")
        parsed = json.loads(raw)
        error = parsed.get("error") if isinstance(parsed, dict) else None
        detail = error.get("message") if isinstance(error, dict) and error.get("message") else raw
    except Exception:
        detail = ""
    detail = redact(str(detail).strip(), secret)[:300]
    if status in (401, 403):
        kind, retryable = "auth", False
    elif status == 429:
        kind, retryable = "rate_limit", True
    elif status in (408, 500, 502, 503, 504):
        kind, retryable = "server", True
    else:
        kind, retryable = "bad_request", False
    message = f"Model request failed ({status})" + (f": {detail}" if detail else "")
    return AgentError(kind, message, retryable=retryable, status=status)


def call_chat_completion(config: AgentConfig, messages: List[Dict[str, str]], *,
                         timeout: float = 60.0) -> str:
    """POST to an OpenAI-compatible ``/chat/completions`` endpoint."""
    url = config.url + "/chat/completions"
    body: Dict[str, Any] = {"model": config.model, "messages": messages, "temperature": 0.2}
    if config.effort:
        body["reasoning_effort"] = config.effort
    request = urllib.request.Request(
        url,
        data=json.dumps(body, ensure_ascii=False).encode("utf-8"),
        method="POST",
        headers={
            "Content-Type": "application/json",
            "Accept": "application/json",
            "Authorization": f"Bearer {config.api_key}",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            raw = response.read(_MAX_RESPONSE_BYTES + 1)
    except urllib.error.HTTPError as exc:
        raise _classify_http_error(exc, config.api_key) from None
    except urllib.error.URLError as exc:
        reason = exc.reason
        if isinstance(reason, (TimeoutError, socket.timeout)) or "timed out" in str(reason).lower():
            raise AgentError("timeout", "Model request timed out.", retryable=True) from None
        raise AgentError("network", "Could not reach the model endpoint.", retryable=True) from None
    except (TimeoutError, socket.timeout):
        raise AgentError("timeout", "Model request timed out.", retryable=True) from None
    except OSError:
        raise AgentError("network", "Could not reach the model endpoint.", retryable=True) from None
    if len(raw) > _MAX_RESPONSE_BYTES:
        raise AgentError("server", "Model response is too large.", retryable=True)
    try:
        payload = json.loads(raw.decode("utf-8", "replace"))
        choices = payload["choices"]
        content = choices[0]["message"]["content"]
    except (KeyError, IndexError, TypeError, ValueError):
        raise AgentError("invalid_output", "Model response is not an OpenAI-compatible reply.",
                         retryable=True) from None
    if isinstance(content, list):
        content = "".join(
            part.get("text", "") for part in content if isinstance(part, dict)
        )
    if not isinstance(content, str):
        raise AgentError("invalid_output", "Model reply has no text content.", retryable=True)
    return content


def build_messages(role: AgentRole, rules: str, request: AgentRequest, *,
                   restore_note: str = "", feedback: str = "") -> List[Dict[str, Any]]:
    system_parts: List[str] = []
    if rules:
        system_parts.append(f"Game rules:\n{rules}")
    system_parts.append(f"Your role: {role.responsibility}")
    if role.output == "structured":
        system_parts.append(
            "Reply with one JSON object that matches this JSON schema, and nothing else:\n"
            + json.dumps(role.schema or {}, ensure_ascii=False)
        )
    else:
        system_parts.append("Reply with plain text for the players.")
    user_parts: List[str] = [f"Round: {json.dumps(request.round, ensure_ascii=False)}"]
    if request.prompt:
        user_parts.append(request.prompt)
    if request.context:
        user_parts.append("State:\n" + json.dumps(request.context, ensure_ascii=False, sort_keys=True))
    if restore_note:
        user_parts.append(restore_note)
    if feedback:
        user_parts.append(feedback)
    user_text = "\n\n".join(user_parts)
    user_content: Any = user_text
    if request.images:
        # OpenAI-compatible vision content parts. Each image is preceded by a
        # short text part naming it, because image parts carry no name of their
        # own and the model has to answer with a reference the game can parse.
        parts: List[Dict[str, Any]] = [
            {"type": "text", "text": user_text},
            {"type": "text", "text": _IMAGE_LEGEND},
        ]
        for index, image in enumerate(request.images, start=1):
            if image.label:
                parts.append({"type": "text", "text": f"[image {index}] {image.label}"})
            parts.append({"type": "image_url", "image_url": {"url": image.data_url}})
        user_content = parts
    return [
        {"role": "system", "content": "\n\n".join(system_parts)},
        {"role": "user", "content": user_content},
    ]


def _extract_json(text: str) -> Optional[Any]:
    try:
        return json.loads(text)
    except ValueError:
        pass
    start = text.find("{")
    end = text.rfind("}")
    if start < 0 or end <= start:
        return None
    try:
        return json.loads(text[start:end + 1])
    except ValueError:
        return None


_IMAGE_CACHE: "OrderedDict[Tuple[str, int, int, int, int], str]" = OrderedDict()


def encode_image_file(path: Any, *, max_edge: int = 512, quality: int = 72) -> Optional[str]:
    """Read an image file, shrink it, and return a JPEG data URL.

    Returns ``None`` when the file is missing, empty, unreadable, or not an
    image, so a game can fall back to a text-only prompt instead of failing
    the whole turn. Results are cached per file revision, because the same
    hand or pool is sent on several turns of a round.
    """
    try:
        from PIL import Image, ImageOps
    except Exception:
        return None
    try:
        file_path = os.fspath(path)
        stat = os.stat(file_path)
    except (TypeError, ValueError, OSError):
        return None
    if not stat.st_size:
        return None
    edge = max(16, int(max_edge))
    jpeg_quality = max(20, min(95, int(quality)))
    cache_key = (os.path.abspath(file_path), stat.st_size, stat.st_mtime_ns, edge, jpeg_quality)
    cached = _IMAGE_CACHE.get(cache_key)
    if cached:
        _IMAGE_CACHE.move_to_end(cache_key)
        return cached
    try:
        with Image.open(file_path) as source:
            image = ImageOps.exif_transpose(source)
            if image.mode in ("RGBA", "LA") or (image.mode == "P" and "transparency" in image.info):
                image = image.convert("RGBA")
                canvas = Image.new("RGBA", image.size, (255, 255, 255, 255))
                canvas.alpha_composite(image)
                image = canvas.convert("RGB")
            else:
                image = image.convert("RGB")
            image.thumbnail((edge, edge), Image.LANCZOS)
            buffer = io.BytesIO()
            image.save(buffer, format="JPEG", quality=jpeg_quality, optimize=True)
    except Exception:
        return None
    data_url = "data:image/jpeg;base64," + base64.b64encode(buffer.getvalue()).decode("ascii")
    if len(data_url) > _MAX_IMAGE_URL:
        return None
    _IMAGE_CACHE[cache_key] = data_url
    while len(_IMAGE_CACHE) > _IMAGE_CACHE_MAX:
        _IMAGE_CACHE.popitem(last=False)
    return data_url


def parse_output(role: AgentRole, reply: str) -> Any:
    """Validate a model reply against the role's declared output shape."""
    text = (reply or "").strip()
    if role.output == "text":
        if not text:
            raise AgentError("invalid_output", "Model returned an empty reply.", retryable=True)
        return text[:_MAX_TEXT_OUTPUT]
    payload = _extract_json(text)
    if payload is None:
        raise AgentError("invalid_output", "Model reply is not valid JSON.", retryable=True)
    if role.schema:
        try:
            Draft7Validator(role.schema).validate(payload)
        except ValidationError as exc:
            raise AgentError(
                "invalid_output",
                f"Model reply does not match the schema: {str(exc.message)[:200]}",
                retryable=True,
            ) from None
    return payload


def run_agent(config: AgentConfig, role: AgentRole, rules: str, request: AgentRequest, *,
              restore_note: str = "", timeout: float = 60.0) -> Any:
    """Run one agent turn with a bounded retry loop.

    Auth and request errors fail immediately; rate limits, timeouts, transport
    errors and invalid replies are retried up to ``role.max_retries`` times.
    """
    if config.allowed_models and config.model not in config.allowed_models:
        raise AgentError("not_allowed", "The selected model is not in the allowed models list.")
    messages = build_messages(role, rules, request, restore_note=restore_note)
    attempts = role.max_retries + 1
    feedback = ""
    for attempt in range(attempts):
        try:
            reply = call_chat_completion(
                config, messages + ([{"role": "user", "content": feedback}] if feedback else []),
                timeout=timeout,
            )
            return parse_output(role, reply)
        except AgentError as exc:
            if not exc.retryable or attempt == attempts - 1:
                raise
            if exc.kind == "rate_limit":
                time.sleep(min(2 ** (attempt + 1), 8))
            feedback = (
                f"Your previous reply was rejected: {exc.message} "
                "Reply again and follow the required format exactly."
            )
    raise AgentError("server", "Model request failed.", retryable=False)


def build_restore_note(room_id: str, source_room_id: Optional[str], session: "AgentSession") -> str:
    """Tell a re-attached agent where it resumes from."""
    parts = [
        "This room was restored from a saved session. You are resuming the same role.",
        f"The current room id is {room_id}"
        + (f" (the saved room id was {source_room_id})." if source_room_id else "."),
    ]
    if session.transcript:
        last = session.transcript[-1]
        parts.append(f"Last recorded decision: {last.get('key')} (round {json.dumps(last.get('round'), ensure_ascii=False)}).")
    return " ".join(parts)


def _preview(output: Any) -> str:
    try:
        text = output if isinstance(output, str) else json.dumps(output, ensure_ascii=False, sort_keys=True)
    except (TypeError, ValueError):
        text = str(output)
    return text[:_MAX_PREVIEW]


@dataclass
class AgentSession:
    """Compact, credential-free record of one role's decisions in one room."""

    role: str
    decisions: Dict[str, Any] = field(default_factory=dict)
    transcript: List[Dict[str, Any]] = field(default_factory=list)
    updated_at: int = 0
    max_decisions: int = _MAX_DECISIONS

    def record(self, key: str, round_id: Any, output: Any) -> None:
        self.decisions.pop(key, None)
        self.decisions[key] = output
        limit = max(1, min(int(self.max_decisions or _MAX_DECISIONS), _MAX_DECISIONS))
        while len(self.decisions) > limit:
            self.decisions.pop(next(iter(self.decisions)))
        self.transcript.append({
            "key": key,
            "round": round_id,
            "at": int(time.time()),
            "preview": _preview(output),
        })
        del self.transcript[:-_MAX_TRANSCRIPT]
        self.updated_at = int(time.time())

    def forget(self, key: str) -> None:
        """Drop a decision the game refused, so Retry asks the model again."""
        self.decisions.pop(key, None)

    def to_payload(self) -> Dict[str, Any]:
        return {
            "version": AGENT_SESSION_VERSION,
            "role": self.role,
            "decisions": dict(self.decisions),
            "transcript": list(self.transcript),
            "updated_at": self.updated_at,
        }

    @classmethod
    def from_payload(cls, payload: Any) -> Optional["AgentSession"]:
        if not isinstance(payload, dict) or payload.get("version") != AGENT_SESSION_VERSION:
            return None
        role = payload.get("role")
        decisions = payload.get("decisions")
        transcript = payload.get("transcript")
        if not isinstance(role, str) or not ROLE_NAME_RE.match(role):
            return None
        if not isinstance(decisions, dict) or not isinstance(transcript, list):
            return None
        return cls(
            role=role,
            decisions={str(key): value for key, value in decisions.items()},
            transcript=[item for item in transcript if isinstance(item, dict)][-_MAX_TRANSCRIPT:],
            updated_at=int(payload.get("updated_at") or 0),
        )


def _is_safe_room_id(room_id: Any) -> bool:
    return isinstance(room_id, str) and bool(ROOM_ID_RE.match(room_id))


def session_dir(data_dir: str, room_id: str) -> str:
    return os.path.join(data_dir, room_id, AGENT_SESSION_DIRNAME)


def save_session_files(data_dir: str, room_id: str, sessions: Dict[str, AgentSession]) -> None:
    """Write one small JSON file per role. Never contains credentials."""
    if not _is_safe_room_id(room_id):
        return
    target = session_dir(data_dir, room_id)
    try:
        os.makedirs(target, exist_ok=True)
        for name, session in sessions.items():
            if not ROLE_NAME_RE.match(name):
                continue
            path = os.path.join(target, f"{name}.json")
            tmp_path = f"{path}.tmp"
            with open(tmp_path, "w", encoding="utf-8") as handle:
                json.dump(session.to_payload(), handle, ensure_ascii=True)
            os.replace(tmp_path, path)
    except (OSError, TypeError, ValueError) as exc:
        print(f"agent session save failed for room {room_id}: {exc}")


def load_session_files(data_dir: str, room_id: str) -> Dict[str, AgentSession]:
    if not _is_safe_room_id(room_id):
        return {}
    target = session_dir(data_dir, room_id)
    sessions: Dict[str, AgentSession] = {}
    if not os.path.isdir(target):
        return sessions
    try:
        entries = sorted(os.scandir(target), key=lambda entry: entry.name)
    except OSError:
        return sessions
    for entry in entries:
        if not entry.is_file() or not entry.name.endswith(".json"):
            continue
        name = entry.name[:-5]
        if not ROLE_NAME_RE.match(name):
            continue
        try:
            with open(entry.path, "r", encoding="utf-8") as handle:
                payload = json.load(handle)
        except (OSError, json.JSONDecodeError):
            continue
        session = AgentSession.from_payload(payload)
        if session is not None:
            sessions[name] = session
    return sessions


def copy_session_dir(data_dir: str, source_room_id: str, target_room_id: str) -> bool:
    """Copy a saved room's agent sessions into the restored room's directory."""
    if not _is_safe_room_id(source_room_id) or not _is_safe_room_id(target_room_id):
        return False
    source = session_dir(data_dir, source_room_id)
    if not os.path.isdir(source):
        return False
    target = session_dir(data_dir, target_room_id)
    try:
        os.makedirs(target, exist_ok=True)
        copied = False
        for entry in os.scandir(source):
            if not entry.is_file() or not entry.name.endswith(".json"):
                continue
            if not ROLE_NAME_RE.match(entry.name[:-5]):
                continue
            shutil.copyfile(entry.path, os.path.join(target, entry.name))
            copied = True
        return copied
    except OSError:
        return False


def workspace_dir(room_id: str) -> str:
    return os.path.join(AGENT_WORKSPACE_ROOT, room_id)


def ensure_workspace(room_id: str) -> Optional[str]:
    if not _is_safe_room_id(room_id):
        return None
    path = workspace_dir(room_id)
    try:
        os.makedirs(path, exist_ok=True)
    except OSError:
        return None
    return path


def remove_workspace(room_id: str) -> None:
    """Delete only this room's scratch folder; never touches the rest of tmp/."""
    if not _is_safe_room_id(room_id):
        return
    shutil.rmtree(workspace_dir(room_id), ignore_errors=True)
