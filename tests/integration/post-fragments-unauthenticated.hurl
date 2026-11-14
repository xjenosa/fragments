# No credentials at all must be refused with a 401 before the route ever runs.
# Passport answers this in middleware, which is why the body is Unauthorized
# rather than the service's own JSON error shape.
POST http://localhost:8080/v1/fragments
Content-Type: text/plain
`This should never be stored`

HTTP/1.1 401
[Asserts]
header "Location" not exists
