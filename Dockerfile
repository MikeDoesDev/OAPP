# One image with the screens and the server, for Heroku's container stack (see docs/deploy-heroku.md).
# Local development doesn't use this file; it keeps using scripts\restart.ps1.

# 1. Build the screens (frontend/dist).
FROM node:24-alpine AS screens
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# 2. Package the server; Maven copies ../frontend/dist into the jar's static files.
FROM maven:3.9-eclipse-temurin-21 AS server
WORKDIR /app/backend
COPY backend/pom.xml ./
RUN mvn -q -B dependency:go-offline -DexcludeReactor=true || true
COPY backend/src ./src
COPY --from=screens /app/frontend/dist /app/frontend/dist
RUN mvn -q -B -DskipTests package

# 3. Run it: Java only, as a non-root user.
FROM eclipse-temurin:21-jre-alpine
RUN addgroup -S app && adduser -S app -G app
WORKDIR /app
COPY --from=server /app/backend/target/org-points-0.1.0-SNAPSHOT.jar app.jar
USER app

# This image always runs behind the host's HTTPS proxy:
# listen on every interface (the host picks PORT), trust its forwarded headers, and send cookies over HTTPS only.
ENV SERVER_ADDRESS=0.0.0.0 \
    FORWARD_HEADERS_STRATEGY=framework \
    COOKIE_SECURE=true
# Sized for a Heroku Basic dyno (512 MB): about 300 MB of heap, a small single-threaded collector,
# capped class and code caches, and a clean exit (Heroku restarts the dyno) instead of limping on after running out.
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=60 -XX:+UseSerialGC -XX:MaxMetaspaceSize=160m -XX:ReservedCodeCacheSize=48m -Xss512k -XX:+ExitOnOutOfMemoryError"

CMD ["java", "-jar", "/app/app.jar"]
