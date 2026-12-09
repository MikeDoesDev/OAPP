#!/usr/bin/env bash
# Tests scripts/release-from-changelog.sh --dry-run in a throwaway git repository: a version with a commit line, one on
# HEAD, one already tagged (skipped), the notes stopping at the next heading, and a commit that isn't on the branch.
# Then a real run against a local remote and a stand-in `gh`: each tag is pushed before its release is created from it,
# and a tag without a release gets only its release.
set -euo pipefail

script="$(cd "$(dirname "$0")" && pwd)/release-from-changelog.sh"
repo=$(mktemp -d)
remote=$(mktemp -d)
trap 'rm -rf "$repo" "$remote"' EXIT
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

# A real run: a local bare remote, and a stand-in gh that logs its calls and knows the release v0.4.0 only.
sed -i "s/$(printf 'a%.0s' {1..40})/$first/" CHANGELOG.md
git init -q --bare "$remote"
git remote add origin "$remote"
mkdir "$repo/bin"
cat > "$repo/bin/gh" <<'GH'
#!/usr/bin/env bash
echo "gh $*" >> "$GH_LOG"
if [ "$1 $2" = "release view" ]; then [ "$3" = v0.4.0 ]; exit; fi
GH
chmod +x "$repo/bin/gh"
export GH_LOG="$repo/gh.log"
PATH="$repo/bin:$PATH" GITHUB_SHA= "$script" CHANGELOG.md > /dev/null

remote_tag() { git --git-dir="$remote" rev-parse -q --verify "refs/tags/$1^{commit}" || true; }
[ "$(remote_tag v0.5.1)" = "$first" ] || { echo "v0.5.1 was not pushed at $first."; exit 1; }
[ "$(remote_tag v0.10.0)" = "$head" ] || { echo "v0.10.0 was not pushed at $head."; exit 1; }
[ -z "$(remote_tag v0.4.0)" ] || { echo "v0.4.0 was pushed, but it was already tagged."; exit 1; }
expected_gh="gh release view v0.4.0
gh release create v0.5.1 --verify-tag --title v0.5.1 (8 December 2026) --notes-file NOTES --latest=false
gh release create v0.10.0 --verify-tag --title v0.10.0 (9 December 2026) --notes-file NOTES --latest=true"
actual_gh=$(sed -E 's#--notes-file [^ ]+#--notes-file NOTES#' "$GH_LOG")
if [ "$actual_gh" != "$expected_gh" ]; then
  echo "gh calls differ:"; diff <(echo "$expected_gh") <(echo "$actual_gh") || true
  exit 1
fi

# A tag pushed earlier whose release failed gets only its release; the tag stays where it is.
git tag v0.11.0 "$first"
sed -i "s/^## Unreleased$/## v0.11.0 (10 December 2026)/" CHANGELOG.md
: > "$GH_LOG"
PATH="$repo/bin:$PATH" GITHUB_SHA= "$script" CHANGELOG.md > /dev/null
grep -q "^gh release create v0.11.0 --verify-tag " "$GH_LOG" || { echo "v0.11.0's release was not created."; exit 1; }
[ "$(git rev-parse v0.11.0)" = "$first" ] || { echo "v0.11.0 moved."; exit 1; }

echo "release-from-changelog.sh: all checks passed."
