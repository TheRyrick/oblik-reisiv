#!/bin/sh
# Збирає сайт у папку build/ (для Netlify: npm run build, publish = build).
set -e
cd "$(dirname "$0")/.."
sh tools/build-env.sh
rm -rf build
mkdir build
cp -r index.html robots.txt .nojekyll css js img media build/
rm -f build/js/env.example.js build/css/tailwind.src.css
# СТО (React) — збирається окремо і кладеться в build/sto (адреса /sto/)
if [ -d sto-app/dist ]; then
  mkdir -p build/sto
  cp -r sto-app/dist/. build/sto/
else
  echo "УВАГА: sto-app/dist немає — спершу npm run sto:build" >&2
  exit 1
fi
echo "Сайт зібрано в папку build/"
