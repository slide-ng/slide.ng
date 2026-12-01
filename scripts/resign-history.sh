#!/bin/sh
# Signs every commit of the current branch again (see docs/SIGNING.md).
# This rewrites history: all commit hashes change. A branch called backup-unsigned keeps the old one.
# Lightweight tags move to the new commits. Other tags stay where they are and are listed.
set -eu

fail() {
  echo "resign-history: $1" >&2
  exit 1
}

git rev-parse --git-dir >/dev/null 2>&1 || fail "this is not a git repository."

format="$(git config --get gpg.format || true)"
key="$(git config --get user.signingkey || true)"
sign="$(git config --get commit.gpgsign || true)"

if [ -z "$key" ] || [ "$sign" != "true" ] || [ -z "$format" ]; then
  echo "resign-history: commit signing is not set up, so nothing was changed." >&2
  echo "  gpg.format       = ${format:-(not set)}   (ssh or openpgp)" >&2
  echo "  user.signingkey  = ${key:-(not set)}" >&2
  echo "  commit.gpgsign   = ${sign:-(not set)}   (must be true)" >&2
  echo "Set them as docs/SIGNING.md describes, then run this script again." >&2
  exit 1
fi

[ -z "$(git status --porcelain)" ] || fail "the working tree is not clean. Commit or stash your changes first."
git rev-parse --verify --quiet backup-unsigned >/dev/null &&
  fail "the branch backup-unsigned already exists. If an earlier run stopped, run git rebase --abort, then delete it (git branch -D backup-unsigned) and start again."

tags="$(mktemp)"
trap 'rm -f "$tags"' EXIT
git branch backup-unsigned
echo "Saved the current history as the branch backup-unsigned."

git rebase --root --rebase-merges --exec "git commit --amend --no-edit -S" ||
  fail "the rebase stopped, usually because signing failed. Fix that, then run git rebase --abort, git branch -D backup-unsigned and this script again."

# Finds the signed copy of a commit: the same tree, author time, author and subject.
same_commit() {
  want="$(git log -1 --format='%T%x09%at%x09%ae%x09%s' "$1")"
  git log --format='%H%x09%T%x09%at%x09%ae%x09%s' HEAD |
    WANT="$want" awk -F'\t' '{ hash = $1; sub(/^[^\t]*\t/, ""); if ($0 == ENVIRON["WANT"]) print hash }'
}

moved=""
git for-each-ref --format='%(refname:strip=2) %(objecttype)' refs/tags >"$tags"
while read -r name type; do
  old="$(git rev-parse "refs/tags/$name^{commit}" 2>/dev/null)" || continue
  git merge-base --is-ancestor "$old" backup-unsigned || continue
  new="$(same_commit "$old")"
  if [ "$type" != commit ] || [ "$(printf '%s\n' "$new" | grep -c .)" != 1 ]; then
    echo "Tag $name was not moved (annotated, or no single matching commit). It still names the unsigned commit."
  else
    git tag -f "$name" "$new" >/dev/null
    moved="$moved $name"
  fi
done <"$tags"
[ -z "$moved" ] || echo "Moved the tags:$moved. Push them with git push --force origin <tag>."

echo "Signature status of every commit (G = good, N = none, E = key cannot be checked):"
git log --format=%G? | sort | uniq -c
