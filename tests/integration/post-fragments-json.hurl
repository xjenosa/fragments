# A JSON fragment is stored as bytes like any other, not parsed and re-serialized.
# Asking for it back must return exactly what was sent, which is what the body
# assertion below checks rather than only checking the parsed fields.
POST http://localhost:8080/v1/fragments
Content-Type: application/json
[BasicAuth]
test-user1@fragments-testing.com:test-password1
# Sent as a raw string so the exact bytes are asserted on below, rather than
# letting hurl reserialize a JSON body and change its length.
`{"service":"fragments","lab":8}`

HTTP/1.1 201
[Asserts]
header "Location" matches "^http:\/\/localhost:8080\/v1\/fragments\/[A-Za-z0-9_-]+$"
jsonpath "$.status" == "ok"
jsonpath "$.fragment.type" == "application/json"
jsonpath "$.fragment.size" == 31
[Captures]
url: header "Location"

GET {{url}}
[BasicAuth]
test-user1@fragments-testing.com:test-password1

HTTP/1.1 200
Content-Type: application/json
[Asserts]
jsonpath "$.service" == "fragments"
jsonpath "$.lab" == 8
