#!/bin/sh

# Rebuild the load balancer and start the ECS service.
#
# The load balancer is the only piece of this deployment that costs money while idle, so it
# is deleted between working sessions rather than left running. Everything else survives:
# the cluster, the service, the task definition, ECR, S3, DynamoDB and Cognito.
#
# A new load balancer gets a new DNS name, and that name is baked into three places, so
# this script updates all of them rather than leaving them to be found one failure at a
# time. Run it from the fragments directory:
#
#   ./scripts/ecs-up.sh
#
# Takes about four minutes, most of it waiting for the task to pass its health check.

set -e

REGION=us-east-2
VPC=vpc-0d22e6a28ba55f772
SUBNET_A=subnet-0de6b8188ea68e4b5
SUBNET_B=subnet-08aeaf528fa4efd00
ALB_SG=sg-05a5cf703a443cb33
ECS_SG=sg-064f7bf51d7246389

# Git Bash rewrites anything that looks like a unix path, which turns the health check path
# "/" into a Windows directory. Without this the target group is created with a nonsense
# path and every health check fails.
export MSYS_NO_PATHCONV=1

echo "Creating target group..."
TG=$(aws elbv2 create-target-group --region $REGION --name fragments-tg \
  --protocol HTTP --port 8080 --vpc-id $VPC --target-type ip \
  --health-check-protocol HTTP --health-check-path "/" \
  --health-check-interval-seconds 30 --healthy-threshold-count 2 \
  --query "TargetGroups[0].TargetGroupArn" --output text)

echo "Creating load balancer..."
ALB=$(aws elbv2 create-load-balancer --region $REGION --name fragments-lb \
  --type application --scheme internet-facing \
  --subnets $SUBNET_A $SUBNET_B --security-groups $ALB_SG \
  --query "LoadBalancers[0].LoadBalancerArn" --output text)

aws elbv2 create-listener --region $REGION --load-balancer-arn "$ALB" \
  --protocol HTTP --port 80 \
  --default-actions Type=forward,TargetGroupArn="$TG" >/dev/null

DNS=$(aws elbv2 describe-load-balancers --region $REGION --names fragments-lb \
  --query "LoadBalancers[0].DNSName" --output text)
echo "Load balancer is http://$DNS"

# API_URL is what the server uses to build the Location header, so a stale value would hand
# clients URLs pointing at a load balancer that no longer exists.
echo "Updating API_URL in the task definition and CD workflow..."
sed -i "s|http://fragments-lb-[0-9]*\.us-east-2\.elb\.amazonaws\.com|http://$DNS|g" \
  fragments-definition.json .github/workflows/cd.yml

echo "Registering task definition..."
aws ecs register-task-definition --region $REGION \
  --cli-input-json file://fragments-definition.json \
  --query "taskDefinition.revision" --output text

echo "Pointing the service at the new target group and starting one task..."
aws ecs update-service --region $REGION --cluster fragments-cluster --service fragments-service \
  --task-definition fragments-task --desired-count 1 \
  --load-balancers "targetGroupArn=$TG,containerName=fragments,containerPort=8080" \
  --health-check-grace-period-seconds 60 \
  --force-new-deployment >/dev/null

echo "Waiting for the service to become stable, this takes a few minutes..."
aws ecs wait services-stable --region $REGION --cluster fragments-cluster --services fragments-service

echo "Health check:"
curl -s "http://$DNS"
echo ""
echo ""
echo "Now rebuild the web app against the new address, from the fragments-ui directory:"
echo ""
echo "  docker rm -f fragments-ui"
echo "  docker build --build-arg API_URL=http://$DNS \\"
echo "    --build-arg AWS_COGNITO_POOL_ID=us-east-2_UvHnzcimi \\"
echo "    --build-arg AWS_COGNITO_CLIENT_ID=1gokmgcr6md8mm134m0mv588ni \\"
echo "    --build-arg OAUTH_SIGN_IN_REDIRECT_URL=http://localhost:1234 \\"
echo "    -t fragments-ui:ecs ."
echo "  docker run -d --rm --name fragments-ui -p 1234:80 fragments-ui:ecs"
