#!/bin/sh
# Publishes the version in package.json to npm.
# A run started by hand skips it when npm already has that version, so it can be run again after the tag step failed.
set -eu

name="$(node -p "require('./package.json').name")"
version="$(node -p "require('./package.json').version")"

# The look-up is anonymous: setup-node's placeholder token would make npm answer 401 for a public package.
if [ "${GITHUB_EVENT_NAME:-}" = workflow_dispatch ] &&
  npm view --userconfig /dev/null --registry https://registry.npmjs.org "$name@$version" version >/dev/null 2>&1; then
  echo "$name@$version is already on npm, so it is not published again."
  echo "The tag goes on ${GITHUB_SHA:-this commit}: check that this is the commit that was published."
  exit 0
fi

exec npm publish --provenance --access public
