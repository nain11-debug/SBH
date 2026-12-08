FROM node:22-bookworm-slim AS build

WORKDIR /app

COPY package.json package-lock.json ./
COPY ["API Gateway/package.json", "API Gateway/package.json"]
COPY ["Services/Auth Service/package.json", "Services/Auth Service/package.json"]
COPY ["Services/Availability Service/package.json", "Services/Availability Service/package.json"]
COPY ["Services/Booking Service/package.json", "Services/Booking Service/package.json"]
COPY ["Services/Partner Service/package.json", "Services/Partner Service/package.json"]
COPY ["Shared/Auth/package.json", "Shared/Auth/package.json"]
COPY ["Shared/Database/package.json", "Shared/Database/package.json"]

RUN npm ci

COPY . .
RUN npm run build

FROM node:22-bookworm-slim AS runtime

ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
COPY ["API Gateway/package.json", "API Gateway/package.json"]
COPY ["Services/Auth Service/package.json", "Services/Auth Service/package.json"]
COPY ["Services/Availability Service/package.json", "Services/Availability Service/package.json"]
COPY ["Services/Booking Service/package.json", "Services/Booking Service/package.json"]
COPY ["Services/Partner Service/package.json", "Services/Partner Service/package.json"]
COPY ["Shared/Auth/package.json", "Shared/Auth/package.json"]
COPY ["Shared/Database/package.json", "Shared/Database/package.json"]

RUN npm ci --omit=dev

COPY --from=build ["/app/API Gateway/dist", "/app/API Gateway/dist"]
COPY --from=build ["/app/Services/Auth Service/dist", "/app/Services/Auth Service/dist"]
COPY --from=build ["/app/Services/Auth Service/dist-scripts", "/app/Services/Auth Service/dist-scripts"]
COPY --from=build ["/app/Services/Availability Service/dist", "/app/Services/Availability Service/dist"]
COPY --from=build ["/app/Services/Booking Service/dist", "/app/Services/Booking Service/dist"]
COPY --from=build ["/app/Services/Partner Service/dist", "/app/Services/Partner Service/dist"]
COPY --from=build ["/app/Shared/Auth/dist", "/app/Shared/Auth/dist"]
COPY --from=build ["/app/Shared/Database/dist", "/app/Shared/Database/dist"]

USER node
ENTRYPOINT ["node"]
