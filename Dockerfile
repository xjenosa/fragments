# Dockerfile for the fragments microservice.
#
# Two stages. The first installs production dependencies against the full Node image. The
# second copies only the resulting node_modules and the source into a minimal runtime, so
# npm, the build toolchain and the package cache never ship. That is the difference between
# a 1.64 GB image and a 239 MB one.
#
# The Cognito configuration is deliberately not baked in: it differs per environment and one
# of the two values is an account identifier, so it arrives at run time through --env-file
# or -e instead.

# ---------------------------------------------------------------- stage 1: dependencies
# Alpine here, matching the runtime stage below, and that match is now required rather than
# tidy. `sharp` ships prebuilt native binaries chosen by platform and C library, so a
# node_modules installed against glibc and copied into a musl image fails to load at
# startup. Installing on the same base the server runs on is what keeps them compatible.
FROM node:24.12.0-alpine AS dependencies

WORKDIR /app

# Copy the manifests on their own, before the source. Docker caches this layer and the
# install below, so editing a source file does not reinstall every dependency.
COPY package.json package-lock.json ./

# `npm ci` rather than `npm install`: it installs exactly what the lockfile pins and fails
# if the lockfile and package.json disagree, instead of quietly resolving something new
# inside the image. Dev dependencies are test and lint tooling, none of which runs here.
RUN npm ci --omit=dev

# -------------------------------------------------------------------- stage 2: runtime
# Alpine rather than Debian slim: 239 MB against 336 MB, measured. Alpine links against
# musl rather than glibc, which breaks native addons compiled against glibc in stage 1.
# Every production dependency here is pure JavaScript, so there is nothing to break. Check
# that again before adding a dependency that ships a binding.
FROM node:24.12.0-alpine AS runtime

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

# NODE_ENV is deliberately NOT set to production. src/auth/index.js refuses to select the
# Basic Auth strategy when NODE_ENV is production, so setting it here would make every
# `--env-file env.jest` run die with "no authorization configuration found", including the
# integration tests. A deployment that wants it can set it at run time, alongside Cognito.

WORKDIR /app

# Only the installed tree crosses over from stage 1. npm and its cache stay behind.
COPY --from=dependencies /app/node_modules ./node_modules

COPY package.json ./

# Copy src to /app/src/
COPY ./src ./src

# Copy the Basic Auth user list. The service reads this file at startup whenever
# HTPASSWD_FILE is set, so a container started with --env-file env.jest exits immediately
# without it. .dockerignore excludes tests/ and makes an exception for this one path.
COPY ./tests/.htpasswd ./tests/.htpasswd

# Drop out of root. The base image already provides an unprivileged `node` user, and a
# process compromised at run time should not also own the filesystem it runs on. Given as
# the uid rather than the name, because a name only resolves against the image's own
# /etc/passwd and not against a host checking who owns a mounted file. Hadolint DL3066.
USER 1000

# We run our service on port 8080
EXPOSE 8080

# Let Docker distinguish a container that is merely up from one that is actually serving.
# node is already here and has a global fetch, so this costs no extra layer, which
# installing curl or wget into the image would. JSON form, so no shell is involved, which
# is Hadolint DL3025. That means PORT has to be read in JavaScript rather than expanded by
# a shell, so that overriding it at run time does not leave the check probing 8080.
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD ["node", "-e", "fetch('http://localhost:' + (process.env.PORT || 8080)).then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

# Run node directly rather than through `npm start`. npm would sit between Docker and the
# server as a parent process, and the SIGTERM that `docker stop` sends would reach npm
# rather than the server, defeating the graceful shutdown in src/server.js and leaving
# Docker to kill the container after its timeout.
CMD ["node", "src/index.js"]
