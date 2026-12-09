"""Scheduled class-offerings scrape, run by launchd (see install_schedule.sh).

    python3 scheduled_scrape.py --trigger prompt   # 9am: may ask you to connect the VPN
    python3 scheduled_scrape.py --trigger silent   # every 4h: only scrapes if the VPN is up
    python3 scheduled_scrape.py --dry-run ...      # print the decision, change nothing

The scheduling rules live in schedule_logic.decide(); this file does the side
effects: VPN check, notifications (macOS + Discord), the Scrapy run, state.
"""
import argparse
import fcntl
import json
import os
import subprocess
import sys
import time
import traceback
from datetime import date, datetime, timedelta
from pathlib import Path
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from dotenv import load_dotenv  # noqa: E402

from schedule_logic import State, Term, decide  # noqa: E402
from scrapers.site_check import VPN_HINT, site_reachable  # noqa: E402

DATES_FILE = HERE / "registration_dates.json"
STATE_FILE = HERE / ".scrape_state.json"
LOCK_FILE = HERE / ".scrape.lock"
LOG_FILE = Path.home() / "Library" / "Logs" / "calpoly-scrape.log"

VPN_WAIT_SECONDS = 30 * 60
VPN_POLL_SECONDS = 10
VPN_WAIT_TEXT = f"{VPN_WAIT_SECONDS // 60} minutes"
TITLE = "Class scrape"

load_dotenv(HERE / ".env")


# ── logging ────────────────────────────────────────────────────────────

def log(msg):
    LOG_FILE.parent.mkdir(parents=True, exist_ok=True)
    with LOG_FILE.open("a") as f:
        f.write(f"{datetime.now():%Y-%m-%d %H:%M:%S} [scheduler] {msg}\n")


# ── notifications ──────────────────────────────────────────────────────

def notify(headline, details="", mention=False):
    """Send to macOS and Discord. mention=True @mentions you on Discord (needs DISCORD_USER_ID).

    headline and details may use Discord markdown (**bold**, `code`); it is
    stripped for the macOS notification.
    """
    log(f"notify: {_plain(headline)} | {_plain(details)}")
    _notify_mac(_plain(headline), _plain(details))
    _notify_discord(f"**{headline}**" + (f"\n{details}" if details else ""), mention)


def _plain(text):
    return text.replace("**", "").replace("`", "")


def _notify_mac(headline, details):
    script = ["-e", "on run argv", "-e",
              "display notification (item 1 of argv) with title (item 2 of argv) subtitle (item 3 of argv)",
              "-e", "end run"]
    try:
        subprocess.run(["osascript", *script, details or headline, TITLE, headline if details else ""],
                       check=False, timeout=10)
    except Exception as exc:  # a failed notification must never stop the run
        log(f"mac notification failed: {exc}")


def _notify_discord(message, mention):
    url = os.environ.get("DISCORD_WEBHOOK_URL")
    if not url:
        return
    user_id = os.environ.get("DISCORD_USER_ID", "").strip()
    mention = mention and user_id
    payload = {
        "content": f"<@{user_id}> {message}" if mention else message,
        "allowed_mentions": {"users": [user_id]} if mention else {"parse": []},
    }
    req = Request(
        url,
        data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json", "User-Agent": "CalPolyScheduleScraper/1.0"},
        method="POST",
    )
    try:
        with urlopen(req, timeout=10):
            pass
    except Exception as exc:
        log(f"discord notification failed: {exc}")


# ── state + dates ──────────────────────────────────────────────────────

def load_terms():
    raw = json.loads(DATES_FILE.read_text())
    return [Term(t["term"], date.fromisoformat(t["start"]), date.fromisoformat(t["end"])) for t in raw]


def load_state():
    if not STATE_FILE.exists():
        return State(last_success=None, last_reminder=None)
    raw = json.loads(STATE_FILE.read_text())
    parse = lambda v: datetime.fromisoformat(v) if v else None  # noqa: E731
    return State(last_success=parse(raw.get("last_success")), last_reminder=parse(raw.get("last_reminder")))


def save_state(**changes):
    raw = json.loads(STATE_FILE.read_text()) if STATE_FILE.exists() else {}
    raw.update({k: v.isoformat(timespec="seconds") for k, v in changes.items()})
    tmp = STATE_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(raw, indent=2) + "\n")
    tmp.replace(STATE_FILE)  # atomic, so a crash never leaves a half-written state file


# ── VPN + scrape ───────────────────────────────────────────────────────

def wait_for_vpn():
    try:
        subprocess.run(["open", "-a", "GlobalProtect"], check=False, timeout=10)
    except Exception as exc:
        log(f"could not open GlobalProtect: {exc}")
    until = (datetime.now() + timedelta(seconds=VPN_WAIT_SECONDS)).strftime("%-I:%M %p")
    notify("🔌 Connect the VPN to run the class scrape",
           f"Open **GlobalProtect** and connect. Waiting **{VPN_WAIT_TEXT}** (until **{until}**).",
           mention=True)
    deadline = time.monotonic() + VPN_WAIT_SECONDS
    while time.monotonic() < deadline:
        time.sleep(VPN_POLL_SECONDS)
        if site_reachable():
            return True
    return False


def run_scrape():
    """Run the spider in a child process and read its stats back. Returns (ok, sections)."""
    stats_file = HERE / ".last_scrape_stats.json"
    stats_file.unlink(missing_ok=True)
    proc = subprocess.run(
        [sys.executable, str(HERE / "run_spider.py"), str(stats_file), str(LOG_FILE)],
        cwd=HERE,
        check=False,
    )
    if proc.returncode != 0 or not stats_file.exists():
        return False, 0
    stats = json.loads(stats_file.read_text())
    sections = stats.get("item_scraped_count", 0)
    ok = stats.get("finish_reason") == "finished" and stats.get("log_count/ERROR", 0) == 0 and sections > 0
    return ok, sections


# ── main ───────────────────────────────────────────────────────────────

def main():
    try:
        _main()
    except Exception:
        # Never fail silently under launchd: log the traceback and tell you.
        log("crashed:\n" + traceback.format_exc())
        notify("💥 Scheduled scrape crashed", f"Log: `{LOG_FILE}`", mention=True)
        raise


def _main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--trigger", choices=["prompt", "silent"], required=True)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    lock = LOCK_FILE.open("w")
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        log(f"{args.trigger}: another run is in progress, exiting")
        return

    now = datetime.now()
    decision = decide(now, args.trigger, load_terms(), load_state(), vpn_up=site_reachable())
    log(f"{args.trigger}: mode={decision.mode} action={decision.action} remind={decision.remind}")
    if args.dry_run:
        print(decision)
        return

    if decision.remind:
        notify("📅 Add next term's registration dates",
               "No upcoming registration window in `registration_dates.json`. "
               "Add the term's **first appointment date** and **last appointment date** from the Registrar.",
               mention=True)
        save_state(last_reminder=now)

    if decision.action == "none":
        return
    if decision.action == "prompt":
        if not wait_for_vpn():
            notify("⏭️ Scrape skipped",
                   f"VPN wasn't connected within **{VPN_WAIT_TEXT}**. Will try again next run. "
                   f"Mode: **{decision.mode}**")
            return

    log("starting scrape")
    ok, sections = run_scrape()
    if ok:
        save_state(last_success=datetime.now())
        notify(f"✅ Scrape done: {sections:,} sections saved",
               f"You can disconnect the VPN. Mode: **{decision.mode}**")
    else:
        hint = "" if site_reachable() else f"{VPN_HINT}\n"
        notify("❌ Scrape failed",
               f"**{sections:,}** sections saved. {hint}Log: `{LOG_FILE}`",
               mention=True)


if __name__ == "__main__":
    main()
