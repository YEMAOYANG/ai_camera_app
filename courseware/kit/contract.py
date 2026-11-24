"""Mirrors lib/action/engine.ts and lib/interactive/logical-viewport.ts of OpenMAIC."""

SET_WIDGET_STATE = "SET_WIDGET_STATE"
WIDGET_DEMO_RESULT = "mira:widget-demo-result"
HIGHLIGHT_ELEMENT = "HIGHLIGHT_ELEMENT"
ANNOTATE_ELEMENT = "ANNOTATE_ELEMENT"
REVEAL_ELEMENT = "REVEAL_ELEMENT"

WIDGET_ACTION_TO_MESSAGE = {
    "widget_setState": SET_WIDGET_STATE,
    "widget_highlight": HIGHLIGHT_ELEMENT,
    "widget_annotation": ANNOTATE_ELEMENT,
    "widget_reveal": REVEAL_ELEMENT,
}

WIDGET_ACTION_TYPES = frozenset(WIDGET_ACTION_TO_MESSAGE)

INTERACTIVE_WIDTH = 1280
INTERACTIVE_HEIGHT = 720
SLIDE_WIDTH = 1000
SLIDE_HEIGHT = 562.5


def valid_demo_result_state(state):
    """A teacher can start the demonstration or release the prepared first action."""
    if not isinstance(state, dict) or state.get("restart"):
        return False
    if state.get("demo") is True:
        return ("pause" not in state or state["pause"] is False) and (
            "level" not in state or type(state["level"]) is int and state["level"] == 1
        )
    return "demo" not in state and "level" not in state and state.get("pause") is False


def valid_demo_recording_release(state):
    """An existing first-round hold, not an already running or new demonstration."""
    return valid_demo_result_state(state) and "demo" not in state


def has_demo_recording_hold(actions):
    """The last command modifying the first round prepared it in a held state."""
    for action in reversed(actions):
        state = action.get("state") if action.get("type") == "widget_setState" else None
        if not isinstance(state, dict) or not state.keys() & {"demo", "pause", "level", "restart"}:
            continue
        return (state.get("demo") is True and state.get("pause") is True and not state.get("restart")
                and ("level" not in state or type(state["level"]) is int and state["level"] == 1))
    return False


def widget_message(action):
    """Build the host message for one teacher widget action."""
    action_type = action.get("type")
    try:
        message_type = WIDGET_ACTION_TO_MESSAGE[action_type]
    except KeyError:
        raise ValueError(f"Unknown widget action type: {action_type!r}") from None

    message = {"type": message_type}
    if action_type == "widget_setState":
        message["state"] = action.get("state")
    elif action_type == "widget_highlight":
        message["target"] = action.get("target")
    elif action_type == "widget_annotation":
        message["target"] = action.get("target")
        message["content"] = action.get("content")
    else:
        message["target"] = action.get("target")
    return message
