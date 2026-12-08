import assert from 'node:assert/strict';
import { test } from 'node:test';
import { App } from 'aws-cdk-lib/core';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { buildConfig } from '../infra/environments/env-builder';
import { ServiceStack } from '../infra/service-stack';

function synth(stage = 'dev', owner?: string) {
  const config = buildConfig(stage, owner);
  const app = new App();
  const stack = new ServiceStack(app, `${config.serviceName}-${owner ?? stage}`, {
    config,
    env: {
      account: '123456789012',
      region: config.awsRegion,
    },
  });
  return Template.fromStack(stack);
}

test('has the lambdas: health, the uploads, the verification and the listener of EnrolmentChanged', () => {
  const template = synth();
  const names: string[] = [
    'iet-identity-verification-ms-get-health-v1-dev',
    'iet-identity-verification-ms-post-verificationUpload-v1-dev',
    'iet-identity-verification-ms-post-verification-v1-dev',
    'iet-identity-verification-ms-on-enrolmentChanged-v1-dev',
  ];
  /** The list names every lambda of the stack: a new lambda must be added to it */
  template.resourceCountIs('AWS::Lambda::Function', names.length);
  for (const name of names) {
    template.hasResourceProperties('AWS::Lambda::Function', { FunctionName: name });
  }
});

test('serves GET /public/v1/health with no authorizer', () => {
  const template = synth();
  template.hasResourceProperties('AWS::ApiGateway::RestApi', {
    Name: 'iet-identity-verification-ms-api-gateway-dev',
  });
  template.hasResourceProperties('AWS::ApiGateway::Resource', { PathPart: 'health' });
  template.hasResourceProperties('AWS::ApiGateway::Method', {
    HttpMethod: 'GET',
    AuthorizationType: 'NONE',
  });
});

test('runs the lambdas in the VPC on dev and outside a VPC on the personal stage', () => {
  const inVpc = Object.values(synth().findResources('AWS::Lambda::Function'));
  assert.ok(inVpc[0].Properties.VpcConfig);
  const personal = Object.values(synth('personal', 'eMah').findResources('AWS::Lambda::Function'));
  assert.equal(personal[0].Properties.VpcConfig, undefined);
});

test('serves the two POST routes of the identity verification behind the consumer authorizer', () => {
  const template = synth();
  template.hasResourceProperties('AWS::ApiGateway::Resource', { PathPart: 'identity-verification-uploads' });
  template.hasResourceProperties('AWS::ApiGateway::Resource', { PathPart: 'identity-verifications' });
  template.hasResourceProperties('AWS::ApiGateway::Method', {
    HttpMethod: 'POST',
    AuthorizationType: 'COGNITO_USER_POOLS',
  });
});

test('keeps the verifications and the owners of the enrolments in one table', () => {
  const template = synth();
  template.resourceCountIs('AWS::DynamoDB::Table', 1);
  template.hasResourceProperties('AWS::DynamoDB::Table', {
    TableName: 'iet-identity-verification-ms-identity-verifications-dev',
    KeySchema: [
      {
        AttributeName: 'pk',
        KeyType: 'HASH',
      },
      {
        AttributeName: 'sk',
        KeyType: 'RANGE',
      },
    ],
  });
});

test('sends every new verification to the bus as IdentityVerificationChanged, without the text of the document', () => {
  const template = synth();
  template.resourceCountIs('AWS::Pipes::Pipe', 1);
  template.hasResourceProperties('AWS::Pipes::Pipe', {
    Name: 'iet-identity-verification-ms-verification-changed-dev',
    /** Only the verifications: the table also has the owners of the enrolments */
    SourceParameters: {
      FilterCriteria: {
        Filters: [
          {
            Pattern: '{"eventName":["INSERT","MODIFY"],"dynamodb":{"Keys":{"sk":{"S":[{"prefix":"VERIFICATION#"}]}}}}',
          },
        ],
      },
    },
    TargetParameters: {
      EventBridgeEventBusParameters: {
        DetailType: 'IdentityVerificationChanged',
        Source: 'iet-identity-verification-ms',
      },
      InputTemplate: Match.stringLikeRegexp(
        '"resourceType":"identityVerification","resourceId":"<\\$.dynamodb.NewImage.id.S>".*"payload":\\{"id":"<\\$.dynamodb.NewImage.id.S>".*' +
          '"userProfileId":"<\\$.dynamodb.NewImage.userProfileId.S>","status":"<\\$.dynamodb.NewImage.status.S>","reasonCode":"<\\$.dynamodb.NewImage.reasonCode.S>".*' +
          '"faceMatchStatus":"<\\$.dynamodb.NewImage.faceMatchStatus.S>",' +
          '"faceMatchSimilarity":<\\$.dynamodb.NewImage.faceMatchSimilarity.N>,' +
          '"portrait":\\{"s3Bucket":"<\\$.dynamodb.NewImage.portrait.M.s3Bucket.S>",.*"updatedAt":"<[^>]+>"\\}\\}$'
      ),
    },
  });
  const [pipe] = Object.values(template.findResources('AWS::Pipes::Pipe'));
  assert.doesNotMatch(pipe.Properties.TargetParameters.InputTemplate, /documentFields|documentOverallStatus/);
});

test('reads EnrolmentChanged of the enrolment service only, with a dead-letter queue', () => {
  const template = synth();
  template.hasResourceProperties('AWS::Events::Rule', {
    Name: 'iet-identity-verification-ms-enrolment-changed-dev',
    EventPattern: {
      source: ['iet-enrolment-ms'],
      'detail-type': ['EnrolmentChanged'],
    },
  });
  template.hasResourceProperties('AWS::Lambda::Function', {
    FunctionName: 'iet-identity-verification-ms-on-enrolmentChanged-v1-dev',
    DeadLetterConfig: Match.anyValue(),
  });
});

test('keeps the images in a private encrypted bucket: uploads for a day, selfies for 90 days', () => {
  synth().hasResourceProperties('AWS::S3::Bucket', {
    BucketName: 'iet-identity-verification-ms-verification-images-dev',
    BucketEncryption: Match.anyValue(),
    PublicAccessBlockConfiguration: {
      BlockPublicAcls: true,
      BlockPublicPolicy: true,
      IgnorePublicAcls: true,
      RestrictPublicBuckets: true,
    },
    LifecycleConfiguration: {
      Rules: [
        {
          Prefix: 'uploads/',
          ExpirationInDays: 1,
          Status: 'Enabled',
        },
        {
          Prefix: 'portraits/',
          ExpirationInDays: 90,
          Status: 'Enabled',
        },
      ],
    },
  });
});

test('gives the verification lambda the Regula address and only its own SSM parameter', () => {
  const template = synth();
  template.hasResourceProperties('AWS::Lambda::Function', {
    FunctionName: 'iet-identity-verification-ms-post-verification-v1-dev',
    Environment: {
      Variables: Match.objectLike({
        REGULA_URL: Match.stringLikeRegexp('^https://'),
        REGULA_USER_AGENT_PARAMETER: '/iet/dev/identity-verification-ms/regula/user-agent',
      }),
    },
  });
  const policies: string = JSON.stringify(template.findResources('AWS::IAM::Policy'));
  assert.match(policies, /"ssm:GetParameter"/);
  assert.match(policies, /parameter\/iet\/dev\/identity-verification-ms\/regula\/user-agent/);
});
