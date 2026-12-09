#!/usr/bin/env bash
# Publishes a GitHub release for each version heading in CHANGELOG.md that has no tag yet. Run by
# .github/workflows/release.yml on main; tested by scripts/test-release-from-changelog.sh.
#
#   scripts/release-from-changelog.sh [--dry-run] [CHANGELOG.md]
#
# A version heading is `## vX.Y.Z (date)`. If the very next line is `<!-- commit: <40-hex sha> -->`, the tag goes on
# that commit, which must be an ancestor of HEAD; otherwise it goes on $GITHUB_SHA (HEAD when unset). The release notes
# are the lines up to the next `## ` heading. Each new version takes two steps, so a refusal shows which one failed: push
# the tag with git, then create the release from that existing tag (`gh release create --verify-tag`). A version that is
# tagged and released is skipped; one tagged but not released (the second step failed) gets only its release. No tag is
# ever moved or deleted, so running it again is harmless. --dry-run prints what it would create and creates nothing.
set -euo pipefail

dry_run=false
if [ "${1:-}" = "--dry-run" ]; then dry_run=true; shift; fi
changelog="${1:-CHANGELOG.md}"
default_target="${GITHUB_SHA:-$(git rev-parse HEAD)}"
notes_dir=$(mktemp -d)
trap 'rm -rf "$notes_dir"' EXIT

# One line per version, "version<TAB>date<TAB>commit line or empty", and each version's notes in $notes_dir/<version>.
parse() {
  awk -v dir="$notes_dir" '
    function finish() { if (version != "") { printf "%s\t%s\t%s\n", version, date, commit; close(dir "/" version) } }
    /^## / {
      finish(); version = ""
      if (match($0, /^## v[0-9]+\.[0-9]+\.[0-9]+ \(.+\)$/)) {
        version = substr($0, 5, index($0, " (") - 5)
        date = substr($0, index($0, " (") + 2); date = substr(date, 1, length(date) - 1)
        commit = ""; first = 1; blank = 0; started = 0
        printf "" > (dir "/" version)
      }
      next
    }
    version == "" { next }
    first { first = 0; if ($0 ~ /^<!-- commit:/) { commit = $0; next } }
    /^[[:space:]]*$/ { if (started) blank++; next }
    { while (blank > 0) { print "" > (dir "/" version); blank-- }; print > (dir "/" version); started = 1 }
    END { finish() }
  ' "$changelog"
}

versions=$(parse)
if [ -z "$versions" ]; then echo "No version headings in $changelog."; exit 0; fi
latest=$(cut -f1 <<< "$versions" | sort -V | tail -n1)

# Oldest first, so the releases are created in order.
while IFS=$'\t' read -r version date commit_line; do
  tag="v$version"
  [ "$version" = "$latest" ] && is_latest=true || is_latest=false
  title="$tag ($date)"
  notes="$notes_dir/$version"

  if git rev-parse -q --verify "refs/tags/$tag" > /dev/null; then
    if $dry_run || gh release view "$tag" > /dev/null 2>&1; then
      echo "$tag: already tagged, skipped."
    else
      gh release create "$tag" --verify-tag --title "$title" --notes-file "$notes" --latest="$is_latest"
      echo "$tag: already tagged, release created."
    fi
    continue
  fi

  target="$default_target"
  if [ -n "$commit_line" ]; then
    if [[ ! "$commit_line" =~ ^\<!--\ commit:\ ([0-9a-f]{40})\ --\>$ ]]; then
      echo "::error::$tag: the line under its heading must be '<!-- commit: <40-hex sha> -->', not '$commit_line'." >&2
      exit 1
    fi
    target="${BASH_REMATCH[1]}"
    if ! git merge-base --is-ancestor "$target" HEAD 2> /dev/null; then
      echo "::error::$tag: commit $target is not on main (not an ancestor of HEAD)." >&2
      exit 1
    fi
  fi

  if $dry_run; then
    echo "$tag: would create at $target, title \"$title\", latest=$is_latest, notes:"
    sed 's/^/    /' "$notes"
  else
    git tag "$tag" "$target"
    git push origin "refs/tags/$tag"
    gh release create "$tag" --verify-tag --title "$title" --notes-file "$notes" --latest="$is_latest"
    echo "$tag: created at $target."
  fi
done < <(sort -t$'\t' -k1,1V <<< "$versions")
