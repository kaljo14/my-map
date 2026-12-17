# Build Stage
FROM node:20-alpine as build-stage

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .

ARG VITE_CLERK_PUBLISHABLE_KEY
ARG VITE_CADASTRE_ENABLED=0
RUN test -n "$VITE_CLERK_PUBLISHABLE_KEY" || (echo 'VITE_CLERK_PUBLISHABLE_KEY is required at build time' >&2; exit 1)
# Pass the key directly to Vite so it takes precedence over env files.
RUN VITE_CLERK_PUBLISHABLE_KEY="$VITE_CLERK_PUBLISHABLE_KEY" npm run build

# Production Stage
FROM nginx:stable-alpine as production-stage

COPY --from=build-stage /app/dist /usr/share/nginx/html
RUN chmod -R a+r /usr/share/nginx/html

# Copy the template to the templates directory
# Nginx will automatically run envsubst on files in this directory and output to /etc/nginx/conf.d/
# Copy the template to the templates directory
# Nginx will automatically run envsubst on files in this directory and output to /etc/nginx/conf.d/
COPY nginx.conf.template /etc/nginx/templates/default.conf.template

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
