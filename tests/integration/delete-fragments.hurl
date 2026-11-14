# DELETE /v1/fragments/:id, success and every error case in section 4.8.

POST http://localhost:8080/v1/fragments
Content-Type: text/plain
[BasicAuth]
test-user1@fragments-testing.com:test-password1
`delete me`

HTTP/1.1 201
[Captures]
url: header "Location"
id: jsonpath "$.fragment.id"

# Another user cannot delete it, and gets a 404 rather than a 403 so the response cannot be
# used to confirm the id exists.
DELETE {{url}}
[BasicAuth]
test-user2@fragments-testing.com:test-password2

HTTP/1.1 404

# Unauthenticated requests never reach the route.
DELETE {{url}}

HTTP/1.1 401

# The refusals were real: the fragment is still there for its owner.
GET {{url}}
[BasicAuth]
test-user1@fragments-testing.com:test-password1

HTTP/1.1 200
[Asserts]
body == "delete me"

# The owner can delete it. 204 with no body, per section 4.8.
DELETE {{url}}
[BasicAuth]
test-user1@fragments-testing.com:test-password1

HTTP/1.1 204
[Asserts]
bytes count == 0

# Both halves are gone, not just the data: the metadata route answers 404 too.
GET {{url}}
[BasicAuth]
test-user1@fragments-testing.com:test-password1

HTTP/1.1 404

GET {{url}}/metadata
[BasicAuth]
test-user1@fragments-testing.com:test-password1

HTTP/1.1 404

# And it has left the listing.
GET http://localhost:8080/v1/fragments
[BasicAuth]
test-user1@fragments-testing.com:test-password1

HTTP/1.1 200
[Asserts]
jsonpath "$.fragments" not contains "{{id}}"

# Deleting it again is a 404, since there is nothing left to delete.
DELETE {{url}}
[BasicAuth]
test-user1@fragments-testing.com:test-password1

HTTP/1.1 404
[Asserts]
jsonpath "$.status" == "error"
jsonpath "$.error.code" == 404

# An id that never existed is the same 404.
DELETE http://localhost:8080/v1/fragments/does-not-exist
[BasicAuth]
test-user1@fragments-testing.com:test-password1

HTTP/1.1 404
