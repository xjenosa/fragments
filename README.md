# Fragments

Back-end microservice API for CCP555 (Cloud Computing for Programmers), Seneca Polytechnic.

The service is a Node.js REST API built with [Express](https://expressjs.com/). It currently
exposes a single health check route, and will grow over the term to store and convert
"fragments" of user data.

## Requirements

| Tool    | Version           | Notes                                      |
| ------- | ----------------- | ------------------------------------------ |
| Node.js | 24.x (Active LTS) | The scripts rely on `--env-file`, Node 22+ |
| npm     | 11.x              | Ships with Node                            |
| curl    | any               | In PowerShell type `curl.exe`, not `curl`  |
| jq      | 1.8+              | Used to pretty-print JSON responses        |

### First-time setup

```sh
git clone git@github.com:xjenosa/fragments.git
cd fragments
npm install
```

## npm Scripts

Run these from the project root.

### `npm run lint`

Runs ESLint over everything in `src/`. It must report zero problems before you commit.

```sh
npm run lint
```

### `npm start`

Starts the server normally on port `8080`. Log level is `info`, and logs are emitted as
single-line JSON, which is what we want in a cloud environment.

```sh
npm start
```

### `npm run dev`

Starts the server with Node's `--watch` flag, so it restarts automatically whenever a file in
`src/` changes. Loads `.env.debug`, which sets the log level to `debug`. At `debug` level the
logger switches to `pino-pretty`, so output is colorized and human readable instead of JSON.

```sh
npm run dev
```

### `npm run debug`

Same as `dev`, but also starts the Node inspector on port `9229` so a debugger can attach.

```sh
npm run debug
```

## Debugging in VSCode

1. Open the `fragments` folder directly in VSCode. Do not open a parent folder, or the
   settings in `.vscode/` will not apply.
2. Set a breakpoint, for example on the `res.status(200).json({` line in `src/app.js`.
3. Open the Run and Debug panel and start **Debug via npm run debug**. That configuration
   lives in `.vscode/launch.json`.
4. Hit the server with `curl localhost:8080` or load it in a browser. The breakpoint triggers.

Use `CTRL + C` to stop any of the running scripts.

## Checking the server works

Start the server, then in a second terminal:

```sh
# Pretty-printed JSON body. Use curl.exe in PowerShell.
curl -s localhost:8080 | jq

# Response headers, to confirm Cache-Control and CORS are set
curl -i localhost:8080
```

A healthy server returns HTTP 200 and a body like this:

```json
{
  "status": "ok",
  "description": "fragments service running",
  "author": "Maximilian Ali",
  "githubUrl": "https://github.com/xjenosa/fragments",
  "version": "0.0.1",
  "timestamp": "2026-09-09T22:53:17.159Z"
}
```

Any unknown route returns HTTP 404 with a structured error body:

```json
{ "status": "error", "error": { "message": "not found", "code": 404 } }
```

## Environment Variables

| Variable              | Default | Purpose                                                   |
| --------------------- | ------- | --------------------------------------------------------- |
| `PORT`                | `8080`  | Port the server listens on                                |
| `FRAGMENTS_LOG_LEVEL` | `info`  | One of `fatal`, `error`, `warn`, `info`, `debug`, `trace` |
| `API_URL`             | request host | Base URL used to build the `Location` header on `POST /v1/fragments` |

Auth is configured by environment too, and exactly one of the two must be present.
`AWS_COGNITO_POOL_ID` with `AWS_COGNITO_CLIENT_ID` selects Cognito. `HTPASSWD_FILE` selects HTTP
Basic Auth, which is refused when `NODE_ENV=production`. Setting both, or neither, stops the
server at startup rather than letting it run with an auth story nobody chose.

`API_URL` matters once the server is not the host the client typed. On EC2 the request arrives
with the instance's own hostname, which is usually right, but behind a proxy or load balancer it
is not, and the `Location` header would point somewhere the client cannot reach.

`.env.debug` holds the development values and is committed on purpose, because it contains no
secrets and the `dev` and `debug` scripts fail without it. Never put credentials in it.

## Project Structure

```
fragments/
├── .env.debug           # dev-only env vars, loaded by the dev/debug scripts
├── .prettierrc          # formatting rules
├── .vscode/
│   ├── launch.json      # VSCode debugger configuration
│   └── settings.json    # format-on-save, LF line endings, 2-space indent
├── eslint.config.mjs    # lint rules
├── src/
│   ├── app.js           # express app, middleware, and routes
│   ├── hash.js          # sha256 of a user's email, used as the fragment ownerId
│   ├── logger.js        # shared pino logger instance
│   ├── response.js      # success and error response shapes
│   ├── server.js        # starts the server, handles graceful shutdown
│   ├── auth/
│   │   ├── auth-middleware.js  # runs a passport strategy, then hashes the email
│   │   ├── basic-auth.js       # HTTP Basic Auth, for testing only
│   │   ├── cognito.js          # Cognito JWT bearer tokens
│   │   └── index.js            # picks one strategy from the environment
│   ├── model/
│   │   ├── fragment.js         # the Fragment class
│   │   └── data/               # storage backends, in-memory for now
│   └── routes/
│       ├── index.js            # health check, mounts /v1 behind auth
│       └── api/                # GET, GET by id and POST for fragments
└── tests/
    ├── .htpasswd        # test users for Basic Auth
    └── unit/            # jest suites, one per source area
```

## Notes to self

- Commit with explicit paths. Avoid `git add .`, since this course involves secrets that must
  never reach git.
- `logger.debug()` replaces `console.log()`. Never log anything that identifies a person.
