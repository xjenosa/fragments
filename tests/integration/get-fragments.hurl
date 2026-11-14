# GET /v1/fragments and GET /v1/fragments?expand=1
#
# Uses test-user2 throughout, so the assertions about what the list contains are not
# affected by fragments other test files create as test-user1.

# Unauthenticated requests are refused before the route runs.
GET http://localhost:8080/v1/fragments

HTTP/1.1 401

# Wrong credentials are refused the same way, with no hint that the user exists.
GET http://localhost:8080/v1/fragments
[BasicAuth]
test-user2@fragments-testing.com:wrong-password

HTTP/1.1 401

# Create two fragments of different types to list.
POST http://localhost:8080/v1/fragments
Content-Type: text/plain
[BasicAuth]
test-user2@fragments-testing.com:test-password2
`first fragment`

HTTP/1.1 201
[Captures]
id1: jsonpath "$.fragment.id"

POST http://localhost:8080/v1/fragments
Content-Type: application/json
[BasicAuth]
test-user2@fragments-testing.com:test-password2
`{"second":true}`

HTTP/1.1 201
[Captures]
id2: jsonpath "$.fragment.id"

# Without expand, the list is ids only.
GET http://localhost:8080/v1/fragments
[BasicAuth]
test-user2@fragments-testing.com:test-password2

HTTP/1.1 200
[Asserts]
jsonpath "$.status" == "ok"
jsonpath "$.fragments" contains "{{id1}}"
jsonpath "$.fragments" contains "{{id2}}"
# Strings, not objects, which is what the projection expression on the query produces.
jsonpath "$.fragments[0]" isString

# With expand, every fragment arrives as its full metadata record.
GET http://localhost:8080/v1/fragments?expand=1
[BasicAuth]
test-user2@fragments-testing.com:test-password2

HTTP/1.1 200
[Asserts]
jsonpath "$.status" == "ok"
jsonpath "$.fragments[0].id" isString
jsonpath "$.fragments[0].ownerId" matches "^[0-9a-fA-F]{64}$"
jsonpath "$.fragments[0].created" isString
jsonpath "$.fragments[0].updated" isString
jsonpath "$.fragments[0].type" isString
jsonpath "$.fragments[0].size" isInteger

# One user never sees another's fragments. This is the isolation the whole model rests on.
GET http://localhost:8080/v1/fragments
[BasicAuth]
test-user1@fragments-testing.com:test-password1

HTTP/1.1 200
[Asserts]
jsonpath "$.fragments" not contains "{{id1}}"
jsonpath "$.fragments" not contains "{{id2}}"
