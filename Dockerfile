# Dockerfile for the fragments microservice.
#
# Builds an image that runs the service on port 8080. The Cognito configuration is
# deliberately not baked in: it differs per environment and one of the two values is an
# account identifier, so it arrives at run time through --env-file or -e instead.

# Pin an exact node version rather than a floating tag like `lts`, so the image is built
# against the same runtime the project is developed on and a rebuild months from now
# produces the same thing.
FROM node:24.12.0

LABEL maintainer="Maximilian Ali"
LABEL description="Fragments node.js microservice"

# Default port for the service. Overridable at run time.
ENV PORT=8080

# Reduce npm spam when installing within Docker
# https://docs.npmjs.com/cli/v11/using-npm/config#loglevel
ENV NPM_CONFIG_LOGLEVEL=warn

# Disable colour when run inside Docker
# https://docs.npmjs.com/cli/v11/using-npm/config#color
ENV NPM_CONFIG_COLOR=false

# Use /app as our working directory
WORKDIR /app

# Copy the manifests on their own, before the source. Docker caches this layer and the
# install below, so editing a source file does not reinstall every dependency.
COPY package.json package-lock.json ./

# `npm ci` rather than `npm install`: it installs exactly what the lockfile pins and fails
# if the lockfile and package.json disagree, instead of quietly resolving something new
# inside the image. Dev dependencies are test and lint tooling, none of which runs here.
RUN npm ci --omit=dev

# Copy src to /app/src/
COPY ./src ./src

# Copy the Basic Auth user list. The service reads this file at startup whenever
# HTPASSWD_FILE is set, so a container started with --env-file env.jest exits immediately
# without it. .dockerignore excludes tests/ and makes an exception for this one path.
COPY ./tests/.htpasswd ./tests/.htpasswd

# We run our service on port 8080
EXPOSE 8080

# Run node directly rather than through `npm start`. npm would sit between Docker and the
# server as a parent process, and the SIGTERM that `docker stop` sends would reach npm
# rather than the server, defeating the graceful shutdown in src/server.js and leaving
# Docker to kill the container after its timeout.
CMD ["node", "src/index.js"]
