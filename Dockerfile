FROM node:22-bookworm-slim

# poppler (PDF tools), ffmpeg, and libraries needed by Chrome headless (Remotion)
RUN apt-get update && apt-get install -y --no-install-recommends \
      poppler-utils ffmpeg ca-certificates fonts-noto-core \
      libnss3 libdbus-1-3 libatk1.0-0 libgbm-dev libasound2 libxrandr2 libxkbcommon-dev \
      libxfixes3 libxcomposite1 libxdamage1 libatk-bridge2.0-0 libpango-1.0-0 libcairo2 libcups2 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
# prebuild the video template so the server never runs webpack (saves memory)
RUN npm run bundle
# download Remotion's headless Chrome at build time
RUN npx remotion browser ensure

ENV PORT=3000 DATA_DIR=/app/data/projects
EXPOSE 3000
CMD ["npm", "start"]
