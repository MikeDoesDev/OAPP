#!/usr/bin/env bash
# Tests scripts/release-from-changelog.sh --dry-run in a throwaway git repository: a version with a commit line, one on
# HEAD, one already tagged (skipped), the notes stopping at the next heading, and a commit that isn't on the branch.
set -euo pipefail

script="$(cd "$(dirname "$0")" && pwd)/release-from-changelog.sh"
repo=$(mktemp -d)
trap 'rm -rf "$repo"' EXIT
cd "$repo"
git init -q -b main
git -c user.name=t -c user.email=t@example.com commit -q --allow-empty -m first
first=$(git rev-parse HEAD)
git tag v0.4.0
git -c user.name=t -c user.email=t@example.com commit -q --allow-empty -m second
head=$(git rev-parse HEAD)

cat > CHANGELOG.md <<CHANGELOG
# Changelog

Intro text.

## Unreleased

- Not released yet (T9, #9)

## v0.10.0 (9 December 2026)

- Newest line (T2, #2)

## v0.5.1 (8 December 2026)
<!-- commit: $first -->

Everything through Wave 5.1.

- Older line (T1, #1)
  continued

## v0.4.0 (1 December 2026)

- Already tagged (T0, #0)

## 7 December 2026

- Dated line, not a version
CHANGELOG

expected="v0.4.0: already tagged, skipped.
v0.5.1: would create at $first, title \"v0.5.1 (8 December 2026)\", latest=false, notes:
    Everything through Wave 5.1.
    
    - Older line (T1, #1)
      continued
v0.10.0: would create at $head, title \"v0.10.0 (9 December 2026)\", latest=true, notes:
    - Newest line (T2, #2)"

actual=$(GITHUB_SHA= "$script" --dry-run CHANGELOG.md)
if [ "$actual" != "$expected" ]; then
  echo "Dry run output differs:"; diff <(echo "$expected") <(echo "$actual") || true
  exit 1
fi

# A commit line naming a commit that isn't on the branch fails with a clear message.
sed -i "s/$first/$(printf 'a%.0s' {1..40})/" CHANGELOG.md
if error=$("$script" --dry-run CHANGELOG.md 2>&1); then
  echo "Expected a failure for a commit that isn't on the branch."; exit 1
fi
grep -q "is not on main" <<< "$error" || { echo "Unexpected error: $error"; exit 1; }

echo "release-from-changelog.sh: all checks passed."
