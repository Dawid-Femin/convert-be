# Production image of the API. Uses Alpine's ffmpeg/ffprobe (security
# updates come with the base image) instead of the npm-bundled binaries.
#   docker build -t convert-be .

FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
# --ignore-scripts skips ffmpeg-static's binary download; not used here
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build

FROM node:22-alpine AS runner
RUN apk add --no-cache ffmpeg
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3001 \
    FFMPEG_PATH=/usr/bin/ffmpeg \
    FFPROBE_PATH=/usr/bin/ffprobe
COPY package.json package-lock.json ./
# The npm-bundled ffmpeg/ffprobe packages are only loaded without
# FFMPEG_PATH/FFPROBE_PATH, so they are dropped here (~80 MB)
RUN npm ci --omit=dev --ignore-scripts \
    && rm -rf node_modules/ffmpeg-static node_modules/@ffprobe-installer \
    && npm cache clean --force
COPY --from=build /app/dist ./dist
# Uploads and conversion results are written to /app/tmp
RUN mkdir tmp && chown node:node tmp
USER node
EXPOSE 3001
CMD ["node", "dist/main"]
