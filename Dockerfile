FROM node:20-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/inventory-domain/package.json packages/inventory-domain/package.json
COPY apps/web/package.json apps/web/package.json
COPY apps/mobile/package.json apps/mobile/package.json
RUN npm ci --workspace @ferrecontrol/web --include-workspace-root

COPY packages/inventory-domain packages/inventory-domain
COPY apps/web apps/web
RUN npm run build

FROM nginx:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist/inventory/browser /usr/share/nginx/html
EXPOSE 80
