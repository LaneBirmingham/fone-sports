# The page and the relay in one small container. compose.yaml says how it runs.
FROM node:24-slim AS page
WORKDIR /src
COPY package.json package-lock.json ./
RUN PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm ci --no-audit --no-fund
COPY tsconfig.json vite.config.js index.html ./
COPY src src
ARG VITE_CAST_APP_ID=
ARG VITE_CAST_VIA=
RUN VITE_CAST_APP_ID="$VITE_CAST_APP_ID" VITE_CAST_VIA="$VITE_CAST_VIA" npm run build

FROM golang:1.26-alpine AS relay
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY server server
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /relay ./server

FROM scratch
COPY --from=relay /relay /relay
COPY --from=page /src/dist /web
ENV HOST=0.0.0.0 PORT=8944 WEB_ROOT=/web DATA_DIR=/data
USER 10001:10001
EXPOSE 8944
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --start-interval=1s CMD ["/relay", "health"]
ENTRYPOINT ["/relay"]
