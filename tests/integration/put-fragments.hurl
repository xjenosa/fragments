# PUT /v1/fragments/:id, success and every error case in section 4.6.

POST http://localhost:8080/v1/fragments
Content-Type: text/plain
[BasicAuth]
test-user1@fragments-testing.com:test-password1
`original data`

HTTP/1.1 201
[Captures]
url: header "Location"
created: jsonpath "$.fragment.created"

# Replacing the data returns the updated metadata.
PUT {{url}}
Content-Type: text/plain
[BasicAuth]
test-user1@fragments-testing.com:test-password1
`this is updated data`

HTTP/1.1 200
[Asserts]
jsonpath "$.status" == "ok"
# Recomputed from the new bytes rather than carried over.
jsonpath "$.fragment.size" == 20
# The fragment is the same one, so its creation time cannot have moved.
jsonpath "$.fragment.created" == "{{created}}"

# The data a GET returns is the replacement, not the original.
GET {{url}}
[BasicAuth]
test-user1@fragments-testing.com:test-password1

HTTP/1.1 200
[Asserts]
body == "this is updated data"

# A fragment's type cannot change after it is created, so this is a 400 and not a 200.
PUT {{url}}
Content-Type: text/markdown
[BasicAuth]
test-user1@fragments-testing.com:test-password1
`# a heading`

HTTP/1.1 400
[Asserts]
jsonpath "$.status" == "error"
jsonpath "$.error.code" == 400

# The refused update changed nothing.
GET {{url}}
[BasicAuth]
test-user1@fragments-testing.com:test-password1

HTTP/1.1 200
[Asserts]
body == "this is updated data"

# The same media type with a charset is still the same type, so this is allowed.
PUT {{url}}
Content-Type: text/plain; charset=utf-8
[BasicAuth]
test-user1@fragments-testing.com:test-password1
`charset is fine`

HTTP/1.1 200

# A type the service cannot store at all is a 415 rather than a 400.
PUT {{url}}
Content-Type: application/octet-stream
[BasicAuth]
test-user1@fragments-testing.com:test-password1
`bytes`

HTTP/1.1 415
[Asserts]
jsonpath "$.error.code" == 415

# An id that does not exist is a 404.
PUT http://localhost:8080/v1/fragments/does-not-exist
Content-Type: text/plain
[BasicAuth]
test-user1@fragments-testing.com:test-password1
`data`

HTTP/1.1 404
[Asserts]
jsonpath "$.error.code" == 404

# Another user's fragment is also a 404, never a 403, so the response cannot be used to
# confirm that an id exists.
PUT {{url}}
Content-Type: text/plain
[BasicAuth]
test-user2@fragments-testing.com:test-password2
`hijacked`

HTTP/1.1 404

# And the refusal was real: the owner still sees their own data.
GET {{url}}
[BasicAuth]
test-user1@fragments-testing.com:test-password1

HTTP/1.1 200
[Asserts]
body == "charset is fine"

# Unauthenticated updates never reach the route.
PUT {{url}}
Content-Type: text/plain
`anonymous`

HTTP/1.1 401
