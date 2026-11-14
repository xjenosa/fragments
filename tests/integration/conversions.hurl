# GET /v1/fragments/:id with an Accept header, covering every conversion family in
# section 4.5.2 and the 406 that an impossible request produces.

# ---------------------------------------------------------------- Markdown to HTML
POST http://localhost:8080/v1/fragments
Content-Type: text/markdown
[BasicAuth]
test-user1@fragments-testing.com:test-password1
```
# Heading

Some **bold** text.
```

HTTP/1.1 201
[Captures]
markdown_url: header "Location"
markdown_size: jsonpath "$.fragment.size"

GET {{markdown_url}}
Accept: text/html
[BasicAuth]
test-user1@fragments-testing.com:test-password1

HTTP/1.1 200
Content-Type: text/html; charset=utf-8
[Asserts]
body contains "<h1>Heading</h1>"
body contains "<strong>bold</strong>"
# Caches must key on Accept, or the HTML could later be served to a client asking for
# Markdown.
header "Vary" contains "Accept"

# Converting does not touch the stored fragment: same type, same size, same bytes.
GET {{markdown_url}}/metadata
[BasicAuth]
test-user1@fragments-testing.com:test-password1

HTTP/1.1 200
[Asserts]
jsonpath "$.fragment.type" == "text/markdown"
jsonpath "$.fragment.size" == {{markdown_size}}

GET {{markdown_url}}
Accept: text/markdown
[BasicAuth]
test-user1@fragments-testing.com:test-password1

HTTP/1.1 200
[Asserts]
body contains "# Heading"

# ---------------------------------------------------------------- CSV to JSON
POST http://localhost:8080/v1/fragments
Content-Type: text/csv
[BasicAuth]
test-user1@fragments-testing.com:test-password1
```
name,size
alpha,10
beta,20
```

HTTP/1.1 201
[Captures]
csv_url: header "Location"

GET {{csv_url}}
Accept: application/json
[BasicAuth]
test-user1@fragments-testing.com:test-password1

HTTP/1.1 200
[Asserts]
jsonpath "$[0].name" == "alpha"
# A string, not a number. CSV carries no type information, so inferring one would be
# inventing data the client never sent.
jsonpath "$[0].size" == "10"
jsonpath "$[1].name" == "beta"

# ---------------------------------------------------------------- JSON to YAML
POST http://localhost:8080/v1/fragments
Content-Type: application/json
[BasicAuth]
test-user1@fragments-testing.com:test-password1
`{"service":"fragments","count":3}`

HTTP/1.1 201
[Captures]
json_url: header "Location"

GET {{json_url}}
Accept: application/yaml
[BasicAuth]
test-user1@fragments-testing.com:test-password1

HTTP/1.1 200
Content-Type: application/yaml; charset=utf-8
[Asserts]
body contains "service: fragments"
body contains "count: 3"

# ---------------------------------------------------------------- YAML
POST http://localhost:8080/v1/fragments
Content-Type: application/yaml
[BasicAuth]
test-user1@fragments-testing.com:test-password1
```
service: fragments
count: 3
```

HTTP/1.1 201
[Captures]
yaml_url: header "Location"

# The table is one directional here: JSON converts to YAML, not the reverse.
GET {{yaml_url}}
Accept: application/json
[BasicAuth]
test-user1@fragments-testing.com:test-password1

HTTP/1.1 406
[Asserts]
jsonpath "$.error.code" == 406

# ---------------------------------------------------------------- image to image
POST http://localhost:8080/v1/fragments
Content-Type: image/png
[BasicAuth]
test-user1@fragments-testing.com:test-password1
base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEklEQVQImWP4z8CAFWEXHbQSACj/P8FTKqelAAAAAElFTkSuQmCC;

HTTP/1.1 201
[Asserts]
jsonpath "$.fragment.type" == "image/png"
jsonpath "$.fragment.size" == 96
[Captures]
image_url: header "Location"

# The stored PNG comes back unchanged, with no charset on a binary type.
GET {{image_url}}
Accept: image/png
[BasicAuth]
test-user1@fragments-testing.com:test-password1

HTTP/1.1 200
Content-Type: image/png
[Asserts]
bytes count == 96

GET {{image_url}}
Accept: image/jpeg
[BasicAuth]
test-user1@fragments-testing.com:test-password1

HTTP/1.1 200
Content-Type: image/jpeg
[Asserts]
# Re-encoded rather than relabelled: JPEG files begin with the SOI marker 0xFFD8.
bytes startsWith hex,ffd8;

GET {{image_url}}
Accept: image/webp
[BasicAuth]
test-user1@fragments-testing.com:test-password1

HTTP/1.1 200
Content-Type: image/webp
[Asserts]
# A WebP file is a RIFF container, so it begins with the ASCII bytes "RIFF".
bytes startsWith hex,52494646;

GET {{image_url}}
Accept: image/gif
[BasicAuth]
test-user1@fragments-testing.com:test-password1

HTTP/1.1 200
Content-Type: image/gif
[Asserts]
bytes startsWith hex,474946;

# An image is never text, so this is a 406 rather than a pile of bytes labelled text/plain.
GET {{image_url}}
Accept: text/plain
[BasicAuth]
test-user1@fragments-testing.com:test-password1

HTTP/1.1 406

# ---------------------------------------------------------------- negotiation rules
# No Accept header at all means the stored type, not an error.
GET {{markdown_url}}
[BasicAuth]
test-user1@fragments-testing.com:test-password1

HTTP/1.1 200
Content-Type: text/markdown
[Asserts]
body contains "**bold**"

# A wildcard is a tie, and ties favour the original because it is the only representation
# that is certainly lossless.
GET {{markdown_url}}
Accept: */*
[BasicAuth]
test-user1@fragments-testing.com:test-password1

HTTP/1.1 200
Content-Type: text/markdown

# Quality values are honoured, so the lower-weighted original loses to HTML here.
GET {{markdown_url}}
Accept: text/markdown;q=0.5, text/html;q=0.9
[BasicAuth]
test-user1@fragments-testing.com:test-password1

HTTP/1.1 200
Content-Type: text/html; charset=utf-8

# A type we cannot produce from this fragment is a 406, not a 415. A 415 is about a request
# body the server will not accept; an Accept header it cannot satisfy is a 406.
GET {{markdown_url}}
Accept: application/pdf
[BasicAuth]
test-user1@fragments-testing.com:test-password1

HTTP/1.1 406
[Asserts]
jsonpath "$.status" == "error"
jsonpath "$.error.code" == 406
