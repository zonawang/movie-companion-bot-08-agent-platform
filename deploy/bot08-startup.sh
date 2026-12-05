#!/bin/bash
# Existing persistent VM only. Install as startup metadata after a verified cutover.
set -euo pipefail
test -f /opt/movie-agent-platform/production-active.json
test -f /opt/movie-agent-platform/current/src/server.mjs
test -s /etc/movie-agent-platform/environment
systemctl disable --now movie-bot.service movie-bot-backup.timer
systemctl enable --now movie-agent-platform.service caddy movie-agent-platform-backup.timer
printf 'Bot 08 persistent gateway services started.\n'
