"""Pure scheduling rules for the scheduled class-offerings scrape."""
from dataclasses import dataclass
from datetime import date, datetime, timedelta


@dataclass(frozen=True)
class Term:
    name: str
    start: date
    end: date


@dataclass(frozen=True)
class State:
    last_success: datetime | None
    last_reminder: datetime | None


@dataclass(frozen=True)
class Decision:
    action: str  # "none" | "run" | "prompt"
    mode: str  # "registration" | "weekly"
    remind: bool = False


WEEKLY_DAYS = 7
WINDOW_PADDING = timedelta(days=7)
REMINDER_EVERY_DAYS = 14


def _days_since(now, then):
    return (now.date() - then.date()).days


def in_registration_window(today, terms):
    return any(t.start - WINDOW_PADDING <= today <= t.end + WINDOW_PADDING for t in terms)



def _needs_reminder(now, terms, state):
    has_current_or_upcoming = any(now.date() <= t.end + WINDOW_PADDING for t in terms)
    if has_current_or_upcoming:
        return False
    return state.last_reminder is None or _days_since(now, state.last_reminder) >= REMINDER_EVERY_DAYS


def decide(now, trigger, terms, state, vpn_up):
    """Decide what one scheduled invocation should do.

    trigger is "prompt" (the 9am run, allowed to ask you to connect) or
    "silent" (the 4-hourly run, which only scrapes if the VPN is already up).
    """
    remind = _needs_reminder(now, terms, state)
    action, mode = _decide_action(now, trigger, terms, state, vpn_up)
    return Decision(action=action, mode=mode, remind=remind)


def _decide_action(now, trigger, terms, state, vpn_up):
    mode = "registration" if in_registration_window(now.date(), terms) else "weekly"
    every_days = 1 if mode == "registration" else WEEKLY_DAYS
    due = state.last_success is None or _days_since(now, state.last_success) >= every_days
    # During registration, silent runs add extra freshness whenever the VPN is up.
    if mode == "registration" and trigger == "silent" and vpn_up:
        return "run", mode
    if not due:
        return "none", mode
    if vpn_up:
        return "run", mode
    return ("prompt" if trigger == "prompt" else "none"), mode
