#!/usr/bin/env bash
# Register a macOS handler for pi-subagent:// links so clicking a subagent's
# attach line in Rex opens `pi --attach-subagent <run>` in a Rex float.
# Idempotent: rebuilds and re-registers the app each run.
set -euo pipefail

if [ "$(uname)" != "Darwin" ]; then
  echo "pi-subagent links need macOS; skipping." >&2
  exit 0
fi

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
HANDLER="$(cd "$SCRIPT_DIR/../extensions/subagent" && pwd)/rex-link.ts"
APP="$HOME/Applications/Pi Subagent Link.app"
need() {
  command -v "$1" || {
    echo "$1 not found on PATH" >&2
    exit 1
  }
}
BUN="$(need bun)"
PI="$(need pi)"
REX="$(need rex)"
NODE="$(need node)"
LSREGISTER=/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister

# A URL handler app starts with launchd's PATH, so pin the tools it needs.
# The float inherits this PATH, and pi's `#!/usr/bin/env node` needs node.
PATH_LINE="$(dirname "$REX"):$(dirname "$BUN"):$(dirname "$PI"):$(dirname "$NODE"):/usr/bin:/bin"

WORK="$(mktemp -d)"
SOURCE="$WORK/link.applescript"
cat > "$SOURCE" <<EOF
on open location linkURL
  try
    do shell script "PATH=" & quoted form of "$PATH_LINE" & " " & quoted form of "$BUN" & " " & quoted form of "$HANDLER" & " " & quoted form of "$PI" & " " & quoted form of linkURL
  on error message
    display notification message with title "Pi subagent link"
  end try
end open location
EOF

mkdir -p "$HOME/Applications"
if [ -e "$APP" ]; then
  trash "$APP"
fi
osacompile -o "$APP" "$SOURCE"
trash "$WORK"

PLIST="$APP/Contents/Info.plist"
/usr/libexec/PlistBuddy -c "Add :CFBundleIdentifier string dev.yzlin.pi-subagent-link" "$PLIST" 2>/dev/null ||
  /usr/libexec/PlistBuddy -c "Set :CFBundleIdentifier dev.yzlin.pi-subagent-link" "$PLIST"
/usr/libexec/PlistBuddy -c "Add :LSUIElement bool true" "$PLIST"
/usr/libexec/PlistBuddy -c "Add :CFBundleURLTypes array" "$PLIST"
/usr/libexec/PlistBuddy -c "Add :CFBundleURLTypes:0 dict" "$PLIST"
/usr/libexec/PlistBuddy -c "Add :CFBundleURLTypes:0:CFBundleURLName string Pi subagent attach link" "$PLIST"
/usr/libexec/PlistBuddy -c "Add :CFBundleURLTypes:0:CFBundleURLSchemes array" "$PLIST"
/usr/libexec/PlistBuddy -c "Add :CFBundleURLTypes:0:CFBundleURLSchemes:0 string pi-subagent" "$PLIST"

# The Info.plist edits invalidate osacompile's ad-hoc signature.
codesign --force --sign - "$APP"
"$LSREGISTER" -f "$APP"
echo "Registered pi-subagent:// links -> $APP"
