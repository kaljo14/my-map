FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html postcss.config.js tailwind.config.js ./
CMD ["npm", "run", "dev", "--", "--config", "local/vite.config.js"]
