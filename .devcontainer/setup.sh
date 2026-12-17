#!/usr/bin/env bash
# One-time setup of a GitHub Codespace: system tools, packages, video template, Chrome.
set -e
sudo apt-get update
sudo apt-get install -y --no-install-recommends \
  poppler-utils ffmpeg fonts-noto-core \
  libnss3 libdbus-1-3 libatk1.0-0 libgbm-dev libasound2 libxrandr2 libxkbcommon-dev \
  libxfixes3 libxcomposite1 libxdamage1 libatk-bridge2.0-0 libpango-1.0-0 libcairo2 libcups2
npm ci
npm run bundle
npx remotion browser ensure
