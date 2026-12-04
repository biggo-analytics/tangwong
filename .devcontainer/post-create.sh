#!/usr/bin/env bash
# Runs once when a GitHub Codespace or a local dev container is created (devcontainer.json → postCreateCommand).
# Leaves the repository ready for `pnpm dev`, like the steps in CONTRIBUTING.md → "ตั้งเครื่อง".
set -euo pipefail

# pnpm at the version pinned in package.json (packageManager). The image's /usr/local/bin belongs to root.
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0
sudo corepack enable
pnpm --version
pnpm install --frozen-lockfile
# The pixel art is in the private repo tangwong-art (needs read access there). A failure here is not fatal.
pnpm art || echo "pnpm art failed: run 'gh auth login' (team access to tangwong-art needed), then pnpm art"

# Local secrets for the Worker, with a fresh SESSION_SECRET. An existing file is never overwritten.
vars=apps/worker/.dev.vars
if [ ! -f "$vars" ]; then
  secret="$(node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))")"
  sed "s/^SESSION_SECRET=.*/SESSION_SECRET=$secret/" apps/worker/.dev.vars.example >"$vars"
  # In a Codespace the browser opens forwarded URLs such as https://<name>-5173.app.github.dev, and the Worker
  # only accepts writes from origins it knows (ALLOWED_ORIGINS).
  if [ -n "${CODESPACE_NAME:-}" ]; then
    domain="${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-app.github.dev}"
    sed -i "s|^ALLOWED_ORIGINS=.*|&,https://$CODESPACE_NAME-5173.$domain,https://$CODESPACE_NAME-8787.$domain|" "$vars"
  fi
  echo "Wrote $vars"
fi

cat <<'EOF'

Ready. Next:
  pnpm art       # only if the pnpm art step above failed
  pnpm dev       # http://localhost:5173 with hot reload (in a Codespace: the "Ports" tab opens it)
  pnpm test      # unit and integration tests
End-to-end tests need browsers: pnpm --filter @tangwong/web exec playwright install --with-deps chrome webkit
EOF
