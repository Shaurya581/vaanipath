FROM node:24-bookworm-slim AS web
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/index.html frontend/tsconfig.json frontend/vite.config.ts ./
COPY frontend/src ./src
RUN npm run build

FROM node:24-bookworm-slim AS build
WORKDIR /app/backend
COPY backend/package*.json ./
RUN npm ci --include=optional
COPY backend/tsconfig*.json ./
COPY backend/src ./src
RUN npm run build && npm prune --omit=dev --include=optional
# Test the native decoders on the target architecture before shipping the image.
RUN node --input-type=module -e "import { readFileSync } from 'node:fs'; import {validateAudio,validateImage} from './dist/middleware/upload.js'; await validateImage({buffer:readFileSync('src/__tests__/fixtures/page.png'),mimetype:'image/png'}); await validateAudio({buffer:readFileSync('src/__tests__/fixtures/tone.webm'),mimetype:'audio/webm'})"

FROM node:24-bookworm-slim
WORKDIR /app/backend
ENV NODE_ENV=production ENABLE_DEMO_MODE=false PORT=8080
COPY --from=build /app/backend/node_modules ./node_modules
COPY --from=build /app/backend/dist ./dist
COPY backend/package.json ./
COPY backend/voice/recordings ./voice/recordings
COPY firebase/seed /app/firebase/seed
COPY --from=web /app/frontend/dist /app/frontend/dist
USER node
EXPOSE 8080
CMD ["node", "dist/index.js"]
