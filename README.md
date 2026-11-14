# fragments

A REST API that stores, retrieves and converts small pieces of data called fragments: plain
text, Markdown, HTML, CSV, JSON, YAML and images. Every fragment belongs to the user who
created it, and nobody else can read it.

I built this for CCP555, Cloud Computing for Programmers, at Seneca Polytechnic. It ran on AWS
as a container on ECS Fargate behind an Application Load Balancer. Those AWS resources were
removed when the course ended, so there is no live address, but the whole service runs locally
with the commands below.

## What it does

- **Stores fragments per user.** The data goes to Amazon S3 and the metadata to DynamoDB, both
  keyed by owner and fragment id. Without AWS settings it falls back to an in-memory store.
- **Authenticates every request.** Amazon Cognito bearer tokens in production, HTTP Basic Auth
  for local development and tests. An email address is never stored, only its SHA-256 hash,
  which is the owner id.
- **Converts on the way out.** Ask for another type in the `Accept` header and the fragment is
  converted for that response. The stored bytes never change.

| Method   | Route                        | Purpose                                         |
| -------- | ---------------------------- | ----------------------------------------------- |
| `GET`    | `/`                          | Health check, no authentication                 |
| `POST`   | `/v1/fragments`              | Create a fragment from the raw body, up to 5 MB |
| `GET`    | `/v1/fragments`              | List fragment ids, or metadata with `?expand=1` |
| `GET`    | `/v1/fragments/:id`          | Return the data, converted if `Accept` asks     |
| `GET`    | `/v1/fragments/:id/metadata` | Return the metadata                             |
| `PUT`    | `/v1/fragments/:id`          | Replace the data. The type cannot change        |
| `DELETE` | `/v1/fragments/:id`          | Delete the data and the metadata                |

| Stored as                  | Can be returned as                                   |
| -------------------------- | ---------------------------------------------------- |
| `text/plain`               | `text/plain`                                         |
| `text/markdown`            | `text/markdown`, `text/html`, `text/plain`           |
| `text/html`                | `text/html`, `text/plain`                            |
| `text/csv`                 | `text/csv`, `text/plain`, `application/json`         |
| `application/json`         | `application/json`, `application/yaml`, `text/plain` |
| `application/yaml`         | `application/yaml`, `text/plain`                     |
| PNG, JPEG, WebP, AVIF, GIF | Any of those five image types                        |

## Built with

- **Server:** Node.js 24, Express 5, Helmet, CORS, structured JSON logs with Pino
- **Auth:** Passport, with `aws-jwt-verify` for Cognito and `http-auth` for Basic Auth
- **Storage:** AWS SDK v3 for S3 and DynamoDB
- **Conversion:** sharp for images, markdown-it, csv-parse, js-yaml
- **Tests:** Jest and Supertest for 291 unit tests at 99% coverage, and Hurl for integration
  tests against mock S3 (MiniStack) and DynamoDB Local
- **Containers:** a multi-stage Alpine Dockerfile that runs as a non-root user with a health
  check, and Docker Compose for the local stack
- **CI/CD:** GitHub Actions. Every push to `main` runs ESLint, Hadolint, the unit tests and the
  integration tests, then publishes the image to Docker Hub. A version tag pushes the image to
  Amazon ECR and deploys it to ECS
- **AWS:** ECS Fargate, Application Load Balancer, ECR, S3, DynamoDB, Cognito, CloudWatch Logs

## How to run it

Each option below serves the API on `localhost:8080` and signs in with a test user from
`tests/.htpasswd`. In PowerShell, type `curl.exe` instead of `curl`.

**Quickest, from the published image.** Needs only Docker. Storage is in memory.

```sh
docker run --rm -p 8080:8080 -e HTPASSWD_FILE=tests/.htpasswd xjenosa/fragments
```

**Full local stack, with mock S3 and DynamoDB.** Needs Docker and the AWS CLI. The script
creates the bucket and the table in the local mocks, never in a real AWS account. On Windows,
run it from Git Bash.

```sh
git clone https://github.com/xjenosa/fragments.git
cd fragments
docker compose up -d --build
./scripts/local-aws-setup.sh
```

**From source, without Docker.** Needs Node.js 24. The two env files are in the repo and select
Basic Auth and readable logs. Plain `npm start` stops with an error, because the server refuses
to run without an auth configuration.

```sh
npm install
node --env-file=env.jest --env-file=.env.debug src/index.js
```

Then try it:

```sh
curl localhost:8080

curl -i -u test-user1@fragments-testing.com:test-password1 -H "Content-Type: text/markdown" -d "# Hello" localhost:8080/v1/fragments

curl -u test-user1@fragments-testing.com:test-password1 -H "Accept: text/html" localhost:8080/v1/fragments/<id>
```

The first call is the health check. The second creates a Markdown fragment and answers `201`
with its id and a `Location` header. The third reads it back as HTML.

To run the tests:

```sh
npm install
npm test                  # unit tests
npm run test:integration  # needs the full local stack running
```

## Deployment files

`fragments-definition.json`, `scripts/ecs-up.sh` and `.github/workflows/cd.yml` name the AWS
resources of my course account, which no longer exist. They are kept to show how the deployment
worked.
