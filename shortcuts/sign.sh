#!/bin/bash
# Signs the Snap & Track Shortcuts (iPhone only imports signed files) and puts them in public/,
# where the app's "Get the Shortcut" buttons serve them. Run on a Mac from the repo root:
#   bash shortcuts/sign.sh
# Then commit public/*.shortcut and push.
set -e
cd "$(dirname "$0")/.."
for name in snap-track-health log-a-meal snap-a-meal; do
  shortcuts sign --mode anyone --input "shortcuts/unsigned/$name.shortcut" --output "public/$name.shortcut"
  echo "Signed public/$name.shortcut"
done
