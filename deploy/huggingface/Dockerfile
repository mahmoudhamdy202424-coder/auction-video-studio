# Dockerfile for a Hugging Face Space (Docker SDK, free CPU: 2 vCPU / 16 GB).
# The Space holds only this file and README.md; the app is cloned from GitHub.
# For a private GitHub repo, add a Space secret GITHUB_TOKEN (read access).
FROM node:22-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
      git poppler-utils ffmpeg ca-certificates fonts-noto-core \
      libnss3 libdbus-1-3 libatk1.0-0 libgbm-dev libasound2 libxrandr2 libxkbcommon-dev \
      libxfixes3 libxcomposite1 libxdamage1 libatk-bridge2.0-0 libpango-1.0-0 libcairo2 libcups2 \
    && rm -rf /var/lib/apt/lists/*

ARG REPO=mahmoudhamdy202424-coder/auction-video-studio
ARG BRANCH=main
RUN --mount=type=secret,id=GITHUB_TOKEN,mode=0444,required=false \
    T="$(cat /run/secrets/GITHUB_TOKEN 2>/dev/null || true)"; \
    git clone --depth 1 --branch "$BRANCH" \
      "https://${T:+x-access-token:$T@}github.com/$REPO.git" /app \
    && rm -rf /app/.git /app/examples

WORKDIR /app
RUN npm ci --omit=dev && npm run bundle && npx remotion browser ensure \
    && mkdir -p /app/data && chown -R 1000:1000 /app

# Spaces run the container as user 1000 on port 7860
USER 1000
ENV PORT=7860 DATA_DIR=/app/data/projects RENDER_CONCURRENCY=2 HOME=/app
EXPOSE 7860
CMD ["npm", "start"]
