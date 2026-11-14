#!/bin/sh

# Creates the S3 bucket and DynamoDB table that the service expects, in the mock
# AWS services run by docker-compose.yml rather than in a real AWS account.
#
# Assumes the aws cli is installed and that MiniStack and DynamoDB local are
# already running. Run it after `docker compose up -d`.

echo "Setting AWS environment variables for MiniStack"

# The mocks check that credentials are present but never verify them, so these
# are deliberately meaningless. Real credentials must never appear in this file.
echo "AWS_ACCESS_KEY_ID=test"
export AWS_ACCESS_KEY_ID=test

echo "AWS_SECRET_ACCESS_KEY=test"
export AWS_SECRET_ACCESS_KEY=test

export AWS_DEFAULT_REGION=us-east-1
echo "AWS_DEFAULT_REGION=us-east-1"

# A container being up is not the same as the service inside it being ready, so
# poll the health endpoint rather than assuming. Creating the bucket too early
# fails in a way that is easy to misread as a configuration problem.
echo 'Waiting for MiniStack S3...'
until (curl --silent http://localhost:4566/_ministack/health | grep "\"s3\": \"\(running\|available\)\"" > /dev/null); do
    sleep 5
done
echo 'MiniStack S3 Ready'

# --endpoint-url is what sends these calls to the local mocks instead of to AWS.
# Without it the aws cli would happily create real, billable resources.
echo "Creating MiniStack S3 bucket: fragments"
aws --endpoint-url=http://localhost:4566 s3api create-bucket --bucket fragments

# The key schema matches how fragments are looked up: always by owner, then by id,
# so ownerId is the partition key and id is the sort key. That makes listing one
# user's fragments a single query rather than a scan.
echo "Creating DynamoDB-Local DynamoDB table: fragments"
aws --endpoint-url=http://localhost:8000 \
dynamodb create-table \
    --table-name fragments \
    --attribute-definitions \
        AttributeName=ownerId,AttributeType=S \
        AttributeName=id,AttributeType=S \
    --key-schema \
        AttributeName=ownerId,KeyType=HASH \
        AttributeName=id,KeyType=RANGE \
    --provisioned-throughput \
        ReadCapacityUnits=10,WriteCapacityUnits=5

# create-table returns as soon as the request is accepted, not when the table is
# usable, so wait for it before anything tries to write to it.
aws --endpoint-url=http://localhost:8000 dynamodb wait table-exists --table-name fragments
