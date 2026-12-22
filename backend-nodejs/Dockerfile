# Stage 1: Dependency installation and preparation
FROM node:20-alpine AS builder

WORKDIR /app

# Copy package config files
COPY package*.json ./

# Install only production dependencies from lockfile
RUN npm ci --omit=dev

# Copy application code
COPY . .

# Stage 2: Lightweight runtime stage
FROM node:20-alpine

# Install curl and libc6-compat for container health checks and native binary compatibility
RUN apk add --no-cache curl libc6-compat

WORKDIR /app

# Copy dependencies and application code from builder stage with non-root ownership
COPY --from=builder --chown=node:node /app /app

# Ensure writable runtime/log directories are owned by non-root user
RUN mkdir -p /app/logs /app/uploads /app/.phase2-state /app/private-storage \
  && chown -R node:node /app/logs /app/uploads /app/.phase2-state /app/private-storage

# Run as non-root user
USER node

# Expose the API server port
EXPOSE 8000

# Start the application
CMD ["npm", "start"]
