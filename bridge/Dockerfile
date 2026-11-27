# @package     Callcentre Management
# @author      Alwyn C. Joubert
# @title       IT operations manager
# @copyright   Copyright (c) 2024
# @license     Proprietary License
FROM node:24-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY src ./src
RUN mkdir -p /app/data && chown -R node:node /app/data
USER node
EXPOSE 8787
CMD ["node", "src/server.mjs"]

# // Colossians 3:23 - Whatever you do, work at it with all your heart.
