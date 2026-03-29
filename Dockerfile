# Stage 1: Build frontend
FROM node:20 AS frontend
WORKDIR /app
COPY package*.json ./
RUN apt-get update && apt-get install -y build-essential
RUN npm install
COPY . ./
RUN npm run build

# Stage 2: Build backend
FROM node:20 AS backend
WORKDIR /app/backend
COPY backend/package*.json ./
RUN npm install
COPY backend/. .
RUN npm run build

# Stage 3: Final image
FROM node:20-alpine

RUN apk --no-cache add nginx
WORKDIR /app

# Copy frontend
COPY --from=frontend /app/dist ./public

# Copy backend
COPY --from=backend /app/backend/dist ./dist
COPY --from=backend /app/backend/node_modules ./node_modules
COPY --from=backend /app/backend/package.json .

# Nginx config
RUN echo "events { worker_connections 1024; } \
http { \
    include mime.types; \
    default_type application/octet-stream; \
    sendfile on; \
    keepalive_timeout 65; \
    server { \
        listen 8080; \
        location / { \
            root /app/public; \
            try_files \$uri /index.html; \
        } \
        location /api { \
            proxy_pass http://127.0.0.1:5000; \
        } \
    } \
}" > /etc/nginx/nginx.conf

EXPOSE 8080

CMD ["/bin/sh", "-c", "npm run serve & nginx -g 'daemon off;'"]
