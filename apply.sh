#!/bin/bash
# Adds theme-match.css, the notes add-on (notes.js, notes.css, and stickies.js when it is there) and the sidebar's agent activity
# (activity.js, activity.css) to the installed T3 Code custom frontend, or removes them.
#   bash apply.sh            add it (safe to repeat; run again after a frontend update)
#   bash apply.sh --auto     add it, and add it again by itself after each frontend update
#   bash apply.sh --remove   take it out again, leaving the original file, and stop --auto
#   bash apply.sh --notes off   keep the colors but leave out the notes (--notes on brings them back)
#   bash apply.sh --activity off   leave the sidebar's sections as T3 Code has them (--activity on: sort them again)
# Turning notes off or removing everything never deletes the notes you wrote.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
DEST=${CLASSIC_FRONTEND_DIR:-$HOME/.local/share/classic-frontend}
MODE=${1:-}
LABEL=${THEME_MATCH_LABEL:-local.t3-theme-match}
PLIST=$HOME/Library/LaunchAgents/$LABEL.plist

case $MODE in
  --notes | --activity)
    case ${2:-} in
      on) rm -f "$HERE/${MODE#--}.off" ;;
      off) touch "$HERE/${MODE#--}.off" ;;
      *) echo "usage: apply.sh $MODE on|off" >&2; exit 2 ;;
    esac
    MODE= ;;
  --auto)
    # launchd runs this script when the updater replaces index.html, and at login.
    mkdir -p "$(dirname "$PLIST")"
    cat >"$PLIST" <<XML
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>$LABEL</string>
<key>ProgramArguments</key><array><string>/bin/bash</string><string>$HERE/apply.sh</string><string>--after-update</string></array>
<key>EnvironmentVariables</key><dict><key>CLASSIC_FRONTEND_DIR</key><string>$DEST</string></dict>
<key>WatchPaths</key><array><string>$DEST/index.html</string></array>
<key>RunAtLoad</key><true/>
<key>ProcessType</key><string>Background</string>
<key>StandardOutPath</key><string>$HERE/$LABEL.log</string>
<key>StandardErrorPath</key><string>$HERE/$LABEL.log</string>
</dict></plist>
XML
    plutil -lint -s "$PLIST"
    launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
    launchctl bootstrap "gui/$(id -u)" "$PLIST"
    echo "theme-match: will be added again after each update"
    MODE= ;;
  --after-update)
    sleep 5 # the updater replaces index.html before it finishes its own bookkeeping
    [ -f "$DEST/index.html" ] || exit 0
    MODE= ;;
  --remove)
    # First, or the job would add it straight back.
    launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
    rm -f "$PLIST" ;;
esac

/usr/bin/python3 -I - "$HERE" "$DEST" "$MODE" <<'PY'
import os, re, sys
here, dest, mode = sys.argv[1:4]
if mode not in ("", "--remove"): sys.exit("usage: apply.sh [--auto | --notes on|off | --activity on|off | --remove]")
START, END = "<!-- theme-match:start -->", "<!-- theme-match:end -->"
block = re.compile(re.escape(START) + r".*?" + re.escape(END), re.S)
def write(path, text):
    tmp = path + ".theme-match-tmp"
    with open(tmp, "w", encoding="utf-8", newline="") as f: f.write(text)
    os.chmod(tmp, os.stat(path).st_mode & 0o777)
    os.replace(tmp, path)
def read(path):
    with open(path, encoding="utf-8", newline="") as f: return f.read()
index = os.path.join(dest, "index.html")
old = read(index)
new = block.sub("", old)
if mode == "":
    if new.count("</head>") != 1: sys.exit("index.html has changed shape; nothing was changed")
    part = lambda name: read(os.path.join(here, name))
    add = f'<style id="theme-match">{part("theme-match.css")}</style>'
    if not os.path.exists(os.path.join(here, "notes.off")):
        css, js = part("notes.css"), part("notes.js")
        if os.path.exists(os.path.join(here, "stickies.js")): js += part("stickies.js") # optional
        if re.search(r"</(script|style)|<!--", css + js, re.I): sys.exit("notes can't be inlined; nothing was changed")
        add += f'<style id="t3-notes-style">{css}</style><script id="t3-notes">{js}</script>'
    if not os.path.exists(os.path.join(here, "activity.off")):
        css, js = part("activity.css"), part("activity.js")
        if re.search(r"</(script|style)|<!--", css + js, re.I): sys.exit("the activity sections can't be inlined; nothing was changed")
        add += f'<style id="t3-activity-style">{css}</style><script id="t3-activity">{js}</script>'
    new = new.replace("</head>", f"{START}{add}{END}</head>")
if new != old: write(index, new)
# The updater checks its rollback copy by hash, so keep that one original.
prev = os.path.join(dest, ".classic", "previous", "index.html")
if os.path.isfile(prev):
    text = read(prev)
    if START in text: write(prev, block.sub("", text))
print("theme-match:", "removed" if mode else "added", "" if new != old else "(no change needed)")
PY
