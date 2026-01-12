FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
COPY tsconfig.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:20-alpine
WORKDIR /app

# Install production dependencies
COPY package*.json ./
RUN npm ci --only=production && npm cache clean --force

# Install drizzle-kit and TypeScript for database migrations (needed at runtime)
# drizzle-kit needs TypeScript to read drizzle.config.ts and schema files
RUN npm install --no-save drizzle-kit@^0.31.8 typescript@5.6.3

# Copy built artifacts
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/shared ./shared
COPY --from=builder /app/drizzle.config.ts ./drizzle.config.ts
COPY --from=builder /app/tsconfig.json ./tsconfig.json

# Copy entrypoint script and fix line endings (Windows CRLF -> Unix LF)
COPY docker-entrypoint.sh ./docker-entrypoint.sh
RUN sed -i 's/\r$//' docker-entrypoint.sh && chmod +x docker-entrypoint.sh

# Create uploads directory
RUN mkdir -p uploads

# Use PORT from environment, default to 5000
EXPOSE 5000

# Use entrypoint script to run migrations then start server
ENTRYPOINT ["./docker-entrypoint.sh"]