# A Content-Type carrying a charset parameter must be accepted, and the full
# type including the parameter must come back on a GET.
# The model keys its conversion table on the media type alone, but the stored
# type keeps the parameter, so this test pins the difference between the two.
POST http://localhost:8080/v1/fragments
Content-Type: text/plain; charset=utf-8
[BasicAuth]
test-user1@fragments-testing.com:test-password1
`This fragment declares a charset`

HTTP/1.1 201
[Asserts]
jsonpath "$.status" == "ok"
# The parameter survives rather than being normalized away.
jsonpath "$.fragment.type" == "text/plain; charset=utf-8"
jsonpath "$.fragment.size" == 32
[Captures]
url: header "Location"

GET {{url}}
[BasicAuth]
test-user1@fragments-testing.com:test-password1

HTTP/1.1 200
Content-Type: text/plain; charset=utf-8
[Asserts]
body == "This fragment declares a charset"
