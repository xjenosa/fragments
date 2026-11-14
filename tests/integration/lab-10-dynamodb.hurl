# Lab 10: two fragments, their metadata, and what deleting one does to the other.
#
# The point of doing this in a single file is that each step depends on the one before it.
# Metadata now lives in DynamoDB and data in S3, so a fragment that lists correctly but
# cannot be read back would mean the two services have drifted apart, and only a test that
# does both in sequence can see that.

# 1. Create a JSON fragment.
POST http://localhost:8080/v1/fragments
Content-Type: application/json
[BasicAuth]
test-user1@fragments-testing.com:test-password1
# A raw string rather than a JSON body, so the exact bytes are what the size is asserted on.
`{ "service": "DynamoDB" }`

HTTP/1.1 201
[Captures]
fragment1_url: header "Location"
fragment1_id: jsonpath "$.fragment.id"

# 2. Its metadata on its own. The route is /metadata, per section 4.7 of the spec. The lab
# text calls it /info, which is the name an earlier revision of the spec used.
GET {{fragment1_url}}/metadata
[BasicAuth]
test-user1@fragments-testing.com:test-password1

HTTP/1.1 200
[Asserts]
jsonpath "$.status" == "ok"
jsonpath "$.fragment.id" == "{{fragment1_id}}"
# A SHA-256 hash, never the email that was sent.
jsonpath "$.fragment.ownerId" matches "^[0-9a-fA-F]{64}$"
jsonpath "$.fragment.created" isString
jsonpath "$.fragment.updated" isString
jsonpath "$.fragment.type" == "application/json"
jsonpath "$.fragment.size" == 25
# A number rather than a string, which is what unmarshalling with wrapNumbers off gives.
jsonpath "$.fragment.size" isInteger

# 3. Create a second fragment, this time Markdown, for the same user.
POST http://localhost:8080/v1/fragments
Content-Type: text/markdown
[BasicAuth]
test-user1@fragments-testing.com:test-password1
`DynamoDB is **great**.`

HTTP/1.1 201
[Captures]
fragment2_url: header "Location"
fragment2_id: jsonpath "$.fragment.id"

# 4. Its metadata.
GET {{fragment2_url}}/metadata
[BasicAuth]
test-user1@fragments-testing.com:test-password1

HTTP/1.1 200
[Asserts]
jsonpath "$.fragment.id" == "{{fragment2_id}}"
jsonpath "$.fragment.type" == "text/markdown"
jsonpath "$.fragment.size" == 22

# 5. Both ids come back from the list. This is the DynamoDB Query on the partition key,
# which is the one operation that cannot be served by a Get.
GET http://localhost:8080/v1/fragments
[BasicAuth]
test-user1@fragments-testing.com:test-password1

HTTP/1.1 200
[Asserts]
jsonpath "$.fragments" contains "{{fragment1_id}}"
jsonpath "$.fragments" contains "{{fragment2_id}}"

# 6. Delete the first one. 204 with no body, per section 4.8 of the spec. The lab text says
# 200, but the specification the assignments are graded against says 204.
DELETE {{fragment1_url}}
[BasicAuth]
test-user1@fragments-testing.com:test-password1

HTTP/1.1 204

# 7. It is gone. A 404 rather than a 500 only if the DynamoDB delete and the S3 delete both
# happened, since live metadata pointing at a missing object would fail differently.
GET {{fragment1_url}}
[BasicAuth]
test-user1@fragments-testing.com:test-password1

HTTP/1.1 404
[Asserts]
jsonpath "$.status" == "error"
jsonpath "$.error.code" == 404

# 8. The list reflects it, and the second fragment is untouched. Deleting by composite key
# has to remove exactly one item, and this is what proves it did not take the partition
# with it.
GET http://localhost:8080/v1/fragments
[BasicAuth]
test-user1@fragments-testing.com:test-password1

HTTP/1.1 200
[Asserts]
jsonpath "$.fragments" not contains "{{fragment1_id}}"
jsonpath "$.fragments" contains "{{fragment2_id}}"
