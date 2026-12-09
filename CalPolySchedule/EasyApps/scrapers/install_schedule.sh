#!/bin/zsh
# Installs (or reinstalls) the two launchd jobs for the scheduled scrape:
#   ...scrape.prompt  daily at 9am, may ask you to connect the VPN
#   ...scrape.silent  every 4 hours, only scrapes if the VPN is already up
# Uninstall: ./install_schedule.sh --uninstall
set -euo pipefail

HERE="${0:A:h}"
PYTHON="${PYTHON:-/opt/anaconda3/bin/python3}"
AGENTS="$HOME/Library/LaunchAgents"
LOG="$HOME/Library/Logs/calpoly-scrape.log"
PREFIX="com.calpolyschedule.scrape"
DOMAIN="gui/$(id -u)"

for trigger in prompt silent; do
  launchctl bootout "$DOMAIN/$PREFIX.$trigger" 2>/dev/null || true
  rm -f "$AGENTS/$PREFIX.$trigger.plist"
done
if [[ "${1:-}" == "--uninstall" ]]; then
  echo "Removed scheduled scrape jobs."
  exit 0
fi

[[ -x "$PYTHON" ]] || { echo "Python not found at $PYTHON (set PYTHON=...)"; exit 1; }
mkdir -p "$AGENTS" "${LOG:h}"

when_prompt='  <key>StartCalendarInterval</key>
  <dict><key>Hour</key><integer>9</integer><key>Minute</key><integer>0</integer></dict>'
when_silent='  <key>StartInterval</key><integer>14400</integer>'

for trigger in prompt silent; do
  when_var="when_$trigger"
  plist="$AGENTS/$PREFIX.$trigger.plist"
  WHEN="${(P)when_var}" LABEL="$PREFIX.$trigger" PY="$PYTHON" SCRIPT="$HERE/scheduled_scrape.py" \
  TRIGGER="$trigger" LOGF="$LOG" \
  "$PYTHON" - "$HERE/launchd/scrape-job.plist.template" "$plist" <<'PY'
import os, sys
from xml.sax.saxutils import escape
s = open(sys.argv[1]).read()
s = "\n".join(l for l in s.splitlines() if "Filled in by" not in l) + "\n"
for key, env in [("__LABEL__", "LABEL"), ("__PYTHON__", "PY"), ("__SCRIPT__", "SCRIPT"),
                 ("__TRIGGER__", "TRIGGER"), ("__LOG__", "LOGF")]:
    s = s.replace(key, escape(os.environ[env]))
s = s.replace("__WHEN__", os.environ["WHEN"])
open(sys.argv[2], "w").write(s)
PY
  plutil -lint "$plist" >/dev/null
  launchctl bootstrap "$DOMAIN" "$plist"
  echo "Installed $PREFIX.$trigger"
done
echo "Log: $LOG"
