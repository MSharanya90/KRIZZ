FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json* ./
COPY prisma ./prisma/

RUN npm ci && npx prisma generate

COPY src ./src/

ENV NODE_ENV=production
EXPOSE 4000

CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy && node src/index.js"]
