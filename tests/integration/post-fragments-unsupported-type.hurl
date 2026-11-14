# An unsupported Content-Type must be refused with a 415 rather than stored.
# The raw body parser only produces a Buffer for types the service supports, so
# an unsupported type arrives as an empty object and the route detects it.
POST http://localhost:8080/v1/fragments
Content-Type: application/msword
[BasicAuth]
test-user1@fragments-testing.com:test-password1
`This is not a type we support`

HTTP/1.1 415
[Asserts]
jsonpath "$.status" == "error"
jsonpath "$.error.code" == 415
jsonpath "$.error.message" isString
# Nothing was created, so there is no resource to point at.
header "Location" not exists
