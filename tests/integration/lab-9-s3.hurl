# Lab 9: the full lifecycle of a fragment whose data lives in S3.
#
# POST, GET, DELETE, GET again. Written as one file on purpose: each step depends on the
# one before it, and a fragment that can be created but not deleted is only visible when
# the same test does both.
POST http://localhost:8080/v1/fragments
Content-Type: text/plain
[BasicAuth]
test-user1@fragments-testing.com:test-password1
`Hello S3!`

HTTP/1.1 201
[Captures]
url: header "Location"

# Read it back. If this passes, the data made the round trip out to the object store and
# back, which no unit test can establish.
GET {{url}}
[BasicAuth]
test-user1@fragments-testing.com:test-password1

HTTP/1.1 200
Content-Type: text/plain
[Asserts]
body == "Hello S3!"

# 204 with no body, per section 4.8 of the spec. The lab text says 200, but the
# specification the assignments are graded against says 204, and that is what the route does.
DELETE {{url}}
[BasicAuth]
test-user1@fragments-testing.com:test-password1

HTTP/1.1 204

# Gone. The metadata delete and the S3 delete both have to have happened for this to be a
# 404 rather than a 500 from a missing object behind live metadata.
GET {{url}}
[BasicAuth]
test-user1@fragments-testing.com:test-password1

HTTP/1.1 404
[Asserts]
jsonpath "$.status" == "error"
jsonpath "$.error.code" == 404
