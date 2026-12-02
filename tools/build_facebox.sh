#!/usr/bin/env bash
# Build the macOS Vision face/body detector used by src/subjects.py.
# The binary is intentionally not committed: Apple SDK terms and CPU
# architecture differ per machine.
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
SRC="$DIR/facebox.swift"
OUT="$DIR/facebox"

if [ "$(uname -s)" != "Darwin" ]; then
  echo "facebox: macOS only (Apple Vision framework)" >&2
  exit 1
fi
if ! command -v swiftc >/dev/null 2>&1; then
  echo "facebox: swiftc not found; install Xcode Command Line Tools" >&2
  exit 1
fi

CACHE="${TMPDIR:-/tmp}/photo-album-facebox-swift-cache"
mkdir -p "$CACHE"
swiftc -O -module-cache-path "$CACHE" "$SRC" -o "$OUT"
echo "built $OUT"
