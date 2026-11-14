# Health Check Test
# The health check is the one unauthenticated route, so it is also the test that
# tells us the difference between "the server is down" and "the server rejected us".
GET http://localhost:8080

# We should get back an HTTP 1.1 200 response
HTTP/1.1 200
# The route sets this deliberately, so a client always asks fresh rather than
# being told a dead server is alive by a cache.
Cache-Control: no-cache

[Asserts]
jsonpath "$.status" == "ok"
jsonpath "$.description" == "fragments service running"
jsonpath "$.author" isString
jsonpath "$.githubUrl" matches /^https:\/\/github.com\/.+/
jsonpath "$.version" matches /^\d+\.\d+\.\d+$/
# Generated per request, which is what makes this a liveness check rather than
# something a cache could have answered.
jsonpath "$.timestamp" isString
