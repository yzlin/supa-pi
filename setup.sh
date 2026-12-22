#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PI_AGENT_DIR="$HOME/.pi/agent"
PI_PACKAGES=(
  "npm:@yzlin/pieditor@2.0.0"
  "npm:pi-rewind"
  "npm:pi-web-access"
  "npm:@plannotator/pi-extension"
  "npm:glimpseui"
  "npm:pi-anycopy"
  "npm:pi-token-burden"
  "https://github.com/yzlin/pi-claude-code"
)

print_package_json_lines() {
  local index
  local last_index=$((${#PI_PACKAGES[@]} - 1))

  for index in "${!PI_PACKAGES[@]}"; do
    local suffix=","
    if [ "$index" -eq "$last_index" ]; then
      suffix=""
    fi

    printf '    "%s"%s\n' "${PI_PACKAGES[$index]}" "$suffix"
  done
}

link_dir_contents() {
  local source_dir="$1"
  local target_dir="$2"
  local label="$3"

  mkdir -p "$target_dir"

  if [ "$(cd "$source_dir" && pwd)" = "$(cd "$target_dir" && pwd)" ]; then
    echo "$label already live at $target_dir"
    return
  fi

  local source_abs
  source_abs="$(cd "$source_dir" && pwd)"

  local target_path
  for target_path in "$target_dir"/*; do
    if [ ! -L "$target_path" ] || [ -e "$target_path" ]; then
      continue
    fi

    local link_target
    link_target="$(readlink "$target_path")"
    if [ "$(dirname "$link_target")" = "$source_abs" ]; then
      rm -- "$target_path"
      echo "  Removed stale $label/$(basename "$target_path") link"
    fi
  done

  local linked_any=false
  local source_path
  for source_path in "$source_dir"/*; do
    if [ ! -e "$source_path" ]; then
      continue
    fi

    local name
    name="$(basename "$source_path")"
    local target_path="$target_dir/$name"

    if [ -L "$target_path" ] && [ "$(readlink "$target_path")" = "$source_path" ]; then
      echo "  $label/$name already linked"
      continue
    fi

    if [ -e "$target_path" ] || [ -L "$target_path" ]; then
      echo "  Skipping $label/$name — $target_path already exists"
      continue
    fi

    ln -s "$source_path" "$target_path"
    echo "  Linked $label/$name"
    linked_any=true
  done

  if [ "$linked_any" = false ]; then
    echo "  No $label entries needed linking"
  fi
}

link_file() {
  local source_path="$1"
  local target_path="$2"
  local label="$3"

  if [ ! -e "$source_path" ]; then
    echo "Skipping $label — $source_path does not exist"
    return
  fi

  local source_abs
  source_abs="$(cd "$(dirname "$source_path")" && pwd)/$(basename "$source_path")"

  mkdir -p "$(dirname "$target_path")"

  local target_abs
  target_abs="$(cd "$(dirname "$target_path")" && pwd)/$(basename "$target_path")"

  if [ "$source_abs" = "$target_abs" ]; then
    echo "$label already live at $target_path"
    return
  fi

  if [ -L "$target_path" ] && [ "$(readlink "$target_path")" = "$source_abs" ]; then
    echo "$label already linked"
    return
  fi

  if [ -e "$target_path" ] || [ -L "$target_path" ]; then
    echo "Skipping $label — $target_path already exists"
    return
  fi

  ln -s "$source_abs" "$target_path"
  echo "Linked $label"
}

# Vendored skills: the live path must be this link. Anything else there (such as an
# old managed install of the same skill) stops setup so it is removed by hand.
link_vendored_skill() {
  local name="$1"
  local source_path="$SCRIPT_DIR/skills/$name"
  local target_path="$PI_AGENT_DIR/skills/$name"

  mkdir -p "$PI_AGENT_DIR/skills"
  if [ "$source_path" = "$target_path" ]; then
    echo "skills/$name already live at $target_path"
    return
  fi
  if [ -L "$target_path" ] && [ "$(readlink "$target_path")" = "$source_path" ]; then
    echo "skills/$name already linked"
    return
  fi
  if [ -e "$target_path" ] || [ -L "$target_path" ]; then
    echo "Error: $target_path exists and is not a link to $source_path." >&2
    echo "Remove it (for a managed install: pi-skill remove $name --yes), then rerun setup.sh." >&2
    exit 1
  fi
  ln -s "$source_path" "$target_path"
  echo "Linked skills/$name"
}

link_dir_section() {
  local label="$1"
  local source_dir="$2"
  local target_dir="$3"

  echo "Linking $label..."
  link_dir_contents "$source_dir" "$target_dir" "$label"
  echo ""
}

mkdir -p "$PI_AGENT_DIR"

if [ "$SCRIPT_DIR" = "$PI_AGENT_DIR" ]; then
  echo "Setting up supa-pi at $PI_AGENT_DIR"
else
  echo "Setting up supa-pi from $SCRIPT_DIR"
  echo "Live pi config: $PI_AGENT_DIR"
fi

echo ""

# Create settings.json if it doesn't exist
if [ ! -f "$PI_AGENT_DIR/settings.json" ]; then
  echo "Creating settings.json..."
  {
    cat <<EOF
{
  "defaultProvider": "claude-code",
  "defaultModel": "claude-opus-5-6",
  "defaultThinkingLevel": "high",
  "packages": [
EOF
    print_package_json_lines
    cat <<'EOF'
  ],
  "skills": [
    "!/Users/yzlin/.agents/skills/**"
  ],
  "enableSkillCommands": true,
  "hideThinkingBlock": false,
  "tuiMode": "fullscreen",
  "theme": "amp-gruvbox-dark-hard",
  "transport": "auto",
  "npmCommand": [
    "bun"
  ]
}
EOF
  } >"$PI_AGENT_DIR/settings.json"
else
  echo "settings.json already exists — skipping creation"
  echo "Make sure your packages list includes:"

  for package in "${PI_PACKAGES[@]}"; do
    echo "  \"$package\""
  done

  echo ""
fi

# Create subagent.json if it doesn't exist
if [ ! -f "$PI_AGENT_DIR/subagent.json" ]; then
  echo "Creating subagent.json..."
  cat >"$PI_AGENT_DIR/subagent.json" <<'EOF'
{
  "providerExtensions": {
    "claude-code": ["git/github.com/yzlin/pi-claude-code"]
  }
}
EOF
else
  echo "subagent.json already exists — skipping creation"
  echo "Make sure your providerExtensions includes:"
  echo '  "claude-code": ["git/github.com/yzlin/pi-claude-code"]'
  echo ""
fi

# Install packages
echo "Installing packages..."
for package in "${PI_PACKAGES[@]}"; do
  pi install "$package"
done

# Local-path packages are not copied and Pi does not install their dependencies.
echo "Installing locked supa-pi runtime dependencies..."
(cd "$SCRIPT_DIR" && bun install --frozen-lockfile --production)

# Deploy this repo's package manifest before reconciling retired prompt links.
pi install "$SCRIPT_DIR"

echo ""

link_file "$SCRIPT_DIR/AGENTS.global.md" "$PI_AGENT_DIR/AGENTS.md" "AGENTS.md"
echo ""

link_file "$SCRIPT_DIR/keybindings.json" "$PI_AGENT_DIR/keybindings.json" "keybindings.json"
echo ""

link_file "$SCRIPT_DIR/scripts/pi-skill.ts" "$HOME/.local/bin/pi-skill" "pi-skill CLI"
link_file "$SCRIPT_DIR/scripts/completions/_pi-skill" "$HOME/.config/zsh/functions/_pi-skill" "pi-skill zsh completion"
echo ""

# Clickable subagent attach links need a macOS handler; only useful inside Rex.
if [ "$(uname)" = "Darwin" ] && command -v rex >/dev/null 2>&1; then
  "$SCRIPT_DIR/scripts/install-subagent-link.sh"
else
  echo "Rex not found — skipping pi-subagent:// link handler"
fi
echo ""

link_dir_section "agents" "$SCRIPT_DIR/agents" "$PI_AGENT_DIR/agents"
link_dir_section "prompts" "$SCRIPT_DIR/prompts" "$PI_AGENT_DIR/prompts"
link_dir_section "rules" "$SCRIPT_DIR/rules" "$PI_AGENT_DIR/rules"

link_vendored_skill "statechart"
echo ""

echo "✅ Setup complete!"
echo ""
echo "Restart pi to pick up all changes."
