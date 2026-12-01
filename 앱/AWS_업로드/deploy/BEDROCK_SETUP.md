# Amazon Bedrock setup

The API uses Amazon Nova Lite through the Bedrock Converse API for three AI flows:

- Eight-photo vehicle exterior review
- Price suggestions based on available listing prices and vehicle details
- Pickup/return inspection photo comparison

The default deployment configuration is `AI_PROVIDER=bedrock`, `AWS_REGION=ap-northeast-2`, and `BEDROCK_MODEL_ID=apac.amazon.nova-lite-v1:0`. It uses the AWS SDK default credential chain; do not put AWS access keys in `.env` or the browser.

## Presentation example mode

To demonstrate all three AI screens without Bedrock credentials, model access, image uploads, or inference charges, set `AI_DEMO_MODE=true` in the server `.env` and rebuild:

```dotenv
AI_DEMO_MODE=true
```

```bash
cd /opt/geuncha
sudo docker compose up -d --build
```

The app labels the vehicle grade, pricing suggestion, and inspection comparison as presentation examples. Each vehicle analysis request picks a different example grade from the last saved result. Findings reference the corresponding uploaded photos when available. The vehicle photo step allows continuing without uploading photos. The comparison screen shows its analysis after both inspections have been submitted, and a separate preview is available from the vehicle grade screen. This mode does not call Bedrock. Use `AI_DEMO_MODE=false` and `DEMO_MODE=false` for live AI analysis. The app calculates the live grade from the distinct damaged areas and severities reported by Bedrock.

## AWS account setup

1. In the AWS account, confirm Amazon Bedrock model access and the `apac.amazon.nova-lite-v1:0` inference profile are available in `ap-northeast-2`.
2. Create an IAM policy from `bedrock-invoke-policy.example.json`, replace `ACCOUNT_ID`, and attach it to the EC2 instance role. The policy limits calls to the Nova Lite model and its APAC inference profile.
3. Attach that instance role to the EC2 instance. The Docker container uses the instance role through EC2 instance metadata; do not copy access keys into the container.
4. For a Docker bridge network, ensure the EC2 instance metadata options allow the container to reach IMDSv2 (HTTP PUT response hop limit 2).
5. Ensure `.env` contains these values, then rebuild the app:

```dotenv
AI_PROVIDER=bedrock
AWS_REGION=ap-northeast-2
BEDROCK_MODEL_ID=apac.amazon.nova-lite-v1:0
```

```bash
cd /opt/geuncha
sudo docker compose up -d --build
sudo docker compose logs --tail=100 app
```

The model profile is APAC geographic cross-Region inference. Requests can be processed in the APAC destination Regions listed for that profile by AWS. Enable the product's required privacy notice/consent before sending customer photos.

## Behavior and limits

- Photos are resized and re-encoded on the API server before inference. Only the eight vehicle photos or the sixteen pickup/return comparison photos are sent for those flows.
- Price suggestions are limited to a 20% adjustment from the selected baseline. Fewer than three comparison listings are treated as insufficient market evidence. The model is not given booking demand or reservation conversion data.
- AI exterior grades and damage candidates are visual estimates. They do not establish vehicle identity, mechanical condition, when damage occurred, liability, or repair cost. Existing vehicle verification and human inspection remain separate.
- Price suggestions are cached for one hour per vehicle version. Inspection comparisons are stored by booking so reopening the screen does not repeat inference.
- Bedrock inference is billed by the selected model's input/output usage. Review the current [Amazon Bedrock pricing](https://aws.amazon.com/bedrock/pricing/) and configure AWS Budgets before public use.
