# Unknown Route Test
# Anything that falls past every mounted router hits the 404 middleware rather
# than the error handler, so the body is a structured error and not a stack trace.
GET http://localhost:8080/no-such-route

HTTP/1.1 404
[Asserts]
jsonpath "$.status" == "error"
jsonpath "$.error.code" == 404
jsonpath "$.error.message" isString
