#!/bin/zsh
set -eu
cd "${0:A:h}"
for candidate in "/opt/homebrew/bin/node" "/usr/local/bin/node" "$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node" "$(command -v node || true)"; do
  if [[ -x "$candidate" ]]; then
    NODE="$candidate"
    break
  fi
done
if [[ -z "${NODE:-}" || ! -f node_modules/vite/bin/vite.js ]]; then
  print "请先按 README.md 安装 Node 和项目依赖。"
  read -k 1
  exit 1
fi
if [[ "${1:-}" == "--quest-usb" ]]; then
  shift
  exec "$NODE" scripts/quest-usb.mjs "$@"
fi
URL="http://127.0.0.1:5173/"
if /usr/bin/curl --noproxy '*' -fsS --max-time 1 "$URL" 2>/dev/null | /usr/bin/grep -q 'id="atelier"'; then
  /usr/bin/open "$URL"
  exit 0
fi
exec "$NODE" scripts/vite.mjs --open /
