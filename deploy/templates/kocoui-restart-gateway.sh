#!/bin/bash
# Restart the Hermes gateway after the web UI drops a stamp file.
# Invoked by kocoui-restart-gateway.path (root). Safe to re-run.
#
# Remove the stamp before the slow restart. PathExists stays armed while the
# oneshot runs, and a stamp that is still there when this process exits queues
# another restart. The busy file is what the UI watches instead. It is removed
# on the way out, including failure. restart-gateway.done is written only after
# systemctl restart returns.
set -euo pipefail

RUN="__APP_ROOT__/var/run"
STAMP="$RUN/restart-gateway"
BUSY="$RUN/restart-gateway.busy"
DONE="$RUN/restart-gateway.done"

rm -f "$STAMP"
printf '%s\n' "$$" > "$BUSY"
cleanup() {
  rm -f "$BUSY"
}
trap cleanup EXIT
trap 'exit 143' TERM
trap 'exit 130' INT
chmod 644 "$BUSY"

systemctl restart hermes-gateway
tmp=$(mktemp "${DONE}.XXXXXX")
printf '%s\n' "$(date +%s)" > "$tmp"
chmod 644 "$tmp"
mv -f "$tmp" "$DONE"
