FROM node:22-alpine AS build

WORKDIR /app
ENV CI=true

COPY package.json package-lock.json* ./
RUN npm ci

COPY . .
RUN npm run build

FROM nginx:1.27-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist/tandem/browser /usr/share/nginx/html

EXPOSE 80
