#!/usr/bin/env bash
# Keeps files the agent writes readable for nginx, and — in the work directory
# only — writable for both the agent and the app user.
# nginx serves them as www-data, which is a member of the app group, so the
# read grant is a group ACL. Write in the work directory is a user ACL: the
# app user is not added to the agent group, and the outbox stays read-only.
# The agent runs with umask 077 and `cp` keeps the source mode, both of which
# collapse the ACL mask; this restores it for every new file or folder.
# -P: never follow symlinks (PHP rejects paths that resolve outside the root).
set -uo pipefail
OUTBOX="__FILES_ROOT__/outbox"
WORK="__WORK_ROOT__"
GROUP="__APP_USER__"
AGENT="__HERMES_USER__"

watch=("$OUTBOX")
setfacl -R -P -m "g:$GROUP:rX,m::rX" "$OUTBOX"
if [ -n "$WORK" ] && [ -d "$WORK" ]; then
  setfacl -R -P \
    -m "u:$AGENT:rwX,u:$GROUP:rwX,g:$GROUP:rX,m::rwX" \
    -m "d:u:$AGENT:rwX,d:u:$GROUP:rwX,d:g:$GROUP:rX,d:m::rwX" \
    "$WORK"
  watch+=("$WORK")
fi
inotifywait -m -r -q -e close_write,moved_to,create,attrib --format '%w%f' "${watch[@]}" |
  while IFS= read -r path; do
    [ -L "$path" ] && continue
    if [ -n "$WORK" ] && [[ "$path" == "$WORK" || "$path" == "$WORK"/* ]]; then
      setfacl -P -m "u:$AGENT:rwX,u:$GROUP:rwX,g:$GROUP:rX,m::rwX" -- "$path" 2>/dev/null
    else
      setfacl -P -m "g:$GROUP:rX,m::rX" -- "$path" 2>/dev/null
    fi
  done
