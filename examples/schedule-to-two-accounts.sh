#!/usr/bin/env bash
# Schedule one post to two accounts, safe to run again if it times out.
#   ./schedule-to-two-accounts.sh "Morning on the lake" 12,15 2026-12-10T09:00:00+02:00
# Find the account ids with: skedlark accounts
# To retry the same post, run it again with the key it printed: IDEMPOTENCY_KEY=<key> ./schedule-to-two-accounts.sh ...
set -euo pipefail

text=${1:?Usage: $0 "text" 12,15 2026-12-10T09:00:00+02:00}
accounts=${2:?Say which accounts, like 12,15}
at=${3:?Say when, like 2026-12-10T09:00:00+02:00}
key=${IDEMPOTENCY_KEY:-$(uuidgen | tr A-Z a-z)}

echo "Idempotency key: $key" >&2
skedlark post "$text" --to "$accounts" --at "$at" --idempotency-key "$key"
