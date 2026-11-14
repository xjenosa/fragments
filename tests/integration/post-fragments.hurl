# Authenticated POST to /v1/fragments, then GET the fragment back.
# This is the end to end case: the test only passes if creating, storing and
# reading back all work together, which is what an integration test is for.
POST http://localhost:8080/v1/fragments
Content-Type: text/plain
[BasicAuth]
test-user1@fragments-testing.com:test-password1
`This is a fragment!`

HTTP/1.1 201
[Asserts]
header "Location" matches "^http:\/\/localhost:8080\/v1\/fragments\/[A-Za-z0-9_-]+$"
jsonpath "$.status" == "ok"
jsonpath "$.fragment.id" matches "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"
# The owner is a SHA-256 hash rather than the email that was sent, which is the
# privacy property the service is built around.
jsonpath "$.fragment.ownerId" matches "^[0-9a-fA-F]+$"
jsonpath "$.fragment.created" isString
jsonpath "$.fragment.updated" isString
jsonpath "$.fragment.type" == "text/plain"
# Measured from the stored bytes, not taken on trust from the client.
jsonpath "$.fragment.size" == 19
[Captures]
url: header "Location"

# Read it back from the URL the server handed us, rather than one we built.
GET {{url}}
[BasicAuth]
test-user1@fragments-testing.com:test-password1

HTTP/1.1 200
# No charset parameter, because none was sent on the POST and the route returns the
# stored type verbatim rather than inventing parameters the metadata does not record.
# post-fragments-charset.hurl covers the case where one was sent and must survive.
Content-Type: text/plain
Content-Length: 19
[Asserts]
body == "This is a fragment!"
