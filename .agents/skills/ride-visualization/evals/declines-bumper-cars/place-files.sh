#!/usr/bin/env bash
# Give the run a working copy of the repository this skill lives in, with dependencies installed.
# It runs in the folder the test will work in. Set RIDE_REPO to use a checkout somewhere else.
set -eu
repo="${RIDE_REPO:-$(cd "$(dirname "$0")/../../../../.." && pwd)}"
if [ ! -f "$repo/scripts/check-studio.mjs" ]; then
  echo "place-files.sh: $repo is not a visualize-rides checkout; set RIDE_REPO to one" >&2
  exit 1
fi
# Tracked files plus new ones that are not ignored, so an uncommitted skill is tested as it is.
(cd "$repo" && git ls-files -z --cached --others --exclude-standard | tar --null --ignore-failed-read -T - -cf -) | tar -xf -
# For a comparison run without this skill, leave its folder out of the copy.
if [ -n "${RIDE_SKIP_SKILL:-}" ]; then rm -rf .agents/skills/ride-visualization; fi
npm ci --silent
