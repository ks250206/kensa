#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
shiki --version
for package in . examples/booking; do
  shiki fmt --check "$package"
  shiki check "$package"
  shiki lint "$package"
done
shiki test
shiki run examples/booking | diff -u examples/booking/expected.txt -
