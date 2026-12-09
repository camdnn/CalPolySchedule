from datetime import date, datetime

from schedule_logic import State, Term, decide

SPRING_2027 = Term("Spring 2027", date(2026, 10, 19), date(2026, 11, 17))
NEVER = State(last_success=None, last_reminder=None)


def test_weekly_mode_prompts_when_never_scraped_and_vpn_down():
    d = decide(datetime(2026, 12, 13, 9, 0), "prompt", [SPRING_2027], NEVER, vpn_up=False)
    assert d.mode == "weekly"
    assert d.action == "prompt"


def test_weekly_mode_does_nothing_within_seven_days_of_last_success():
    state = State(last_success=datetime(2026, 12, 7, 9, 5), last_reminder=None)
    d = decide(datetime(2026, 12, 13, 9, 0), "prompt", [SPRING_2027], state, vpn_up=False)
    assert d.action == "none"


def test_weekly_mode_is_due_on_the_seventh_calendar_day_even_if_earlier_in_the_day():
    state = State(last_success=datetime(2026, 12, 6, 9, 5), last_reminder=None)
    d = decide(datetime(2026, 12, 13, 9, 0), "prompt", [SPRING_2027], state, vpn_up=False)
    assert d.action == "prompt"


def test_due_prompt_run_starts_immediately_when_vpn_already_up():
    d = decide(datetime(2026, 12, 13, 9, 0), "prompt", [SPRING_2027], NEVER, vpn_up=True)
    assert d.action == "run"


def test_silent_run_never_prompts_when_vpn_down():
    d = decide(datetime(2026, 12, 13, 13, 0), "silent", [SPRING_2027], NEVER, vpn_up=False)
    assert d.action == "none"


def test_weekly_silent_run_catches_up_when_due_and_vpn_up():
    d = decide(datetime(2026, 12, 13, 13, 0), "silent", [SPRING_2027], NEVER, vpn_up=True)
    assert d.action == "run"


def test_weekly_silent_run_does_not_rescrape_when_not_due():
    state = State(last_success=datetime(2026, 12, 12, 9, 5), last_reminder=None)
    d = decide(datetime(2026, 12, 13, 13, 0), "silent", [SPRING_2027], state, vpn_up=True)
    assert d.action == "none"


def test_registration_mode_starts_one_week_before_first_date():
    d = decide(datetime(2026, 10, 12, 9, 0), "prompt", [SPRING_2027], NEVER, vpn_up=False)
    assert d.mode == "registration"
    d = decide(datetime(2026, 10, 11, 9, 0), "prompt", [SPRING_2027], NEVER, vpn_up=False)
    assert d.mode == "weekly"


def test_registration_mode_ends_one_week_after_last_date():
    d = decide(datetime(2026, 11, 24, 9, 0), "prompt", [SPRING_2027], NEVER, vpn_up=False)
    assert d.mode == "registration"
    d = decide(datetime(2026, 11, 25, 9, 0), "prompt", [SPRING_2027], NEVER, vpn_up=False)
    assert d.mode == "weekly"


def test_registration_mode_prompts_daily_if_no_success_today():
    yesterday = State(last_success=datetime(2026, 11, 1, 21, 0), last_reminder=None)
    d = decide(datetime(2026, 11, 2, 9, 0), "prompt", [SPRING_2027], yesterday, vpn_up=False)
    assert d.action == "prompt"


def test_registration_mode_prompt_does_nothing_if_already_scraped_today():
    today = State(last_success=datetime(2026, 11, 2, 1, 0), last_reminder=None)
    d = decide(datetime(2026, 11, 2, 9, 0), "prompt", [SPRING_2027], today, vpn_up=False)
    assert d.action == "none"


def test_registration_silent_run_rescrapes_whenever_vpn_up():
    today = State(last_success=datetime(2026, 11, 2, 9, 5), last_reminder=None)
    d = decide(datetime(2026, 11, 2, 13, 0), "silent", [SPRING_2027], today, vpn_up=True)
    assert d.action == "run"


FALL_2027 = Term("Fall 2027", date(2027, 4, 5), date(2027, 4, 30))


def test_reminds_when_no_upcoming_term_and_never_reminded():
    d = decide(datetime(2026, 12, 13, 9, 0), "prompt", [SPRING_2027], NEVER, vpn_up=False)
    assert d.remind is True


def test_no_reminder_when_an_upcoming_term_is_listed():
    d = decide(datetime(2026, 12, 13, 9, 0), "prompt", [SPRING_2027, FALL_2027], NEVER, vpn_up=False)
    assert d.remind is False


def test_no_reminder_during_a_current_registration_window():
    d = decide(datetime(2026, 11, 2, 9, 0), "prompt", [SPRING_2027], NEVER, vpn_up=False)
    assert d.remind is False


def test_reminder_throttled_to_once_every_two_weeks():
    recent = State(last_success=None, last_reminder=datetime(2026, 12, 1, 9, 0))
    assert decide(datetime(2026, 12, 14, 9, 0), "prompt", [SPRING_2027], recent, vpn_up=False).remind is False
    assert decide(datetime(2026, 12, 15, 9, 0), "prompt", [SPRING_2027], recent, vpn_up=False).remind is True


def test_reminder_sent_even_when_nothing_else_is_due():
    state = State(last_success=datetime(2026, 12, 12, 9, 0), last_reminder=None)
    d = decide(datetime(2026, 12, 13, 9, 0), "prompt", [SPRING_2027], state, vpn_up=False)
    assert d.action == "none"
    assert d.remind is True
