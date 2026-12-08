import { IntegrationEvent } from '@idp-education/iet-cdk/contracts';
import {
  AppFunction,
  Audience,
  type AudienceApi,
  Classification,
  HttpMethod,
  type LambdaNetwork,
} from '@idp-education/iet-cdk/constructs';
import { resourceName, ssmPath } from '@idp-education/iet-cdk/env';
import { AttributeType, BillingMode, StreamViewType, Table } from 'aws-cdk-lib/aws-dynamodb';
import { type IEventBus, Rule } from 'aws-cdk-lib/aws-events';
import { LambdaFunction } from 'aws-cdk-lib/aws-events-targets';
import { PolicyStatement } from 'aws-cdk-lib/aws-iam';
import { BlockPublicAccess, Bucket, BucketEncryption, HttpMethods } from 'aws-cdk-lib/aws-s3';
import { Queue, QueueEncryption } from 'aws-cdk-lib/aws-sqs';
import { Duration, RemovalPolicy, Stack, Tags } from 'aws-cdk-lib/core';
import { Construct } from 'constructs';
import { Attribute, type RowShape, TableChangePipe } from '../constructs/table-change-pipe';
import type { StageConfig } from '../environments/types';

/** `source` of EnrolmentChanged: only the enrolment service says who owns an enrolment */
const ENROLMENT_SERVICE = 'iet-enrolment-ms';
/** S3 deletes what the browser uploaded after this many days: the check takes it minutes after the upload */
const UPLOAD_RETENTION_DAYS = 1;
/** As in the prototype. Not decided by Legal yet */
const PORTRAIT_RETENTION_DAYS = 90;
const DLQ_RETENTION_DAYS = 14;
/** Two images of up to 10 MB each are read and sent to Regula as base64 */
const VERIFICATION_MEMORY_MB = 1024;

/**
 * The sort key of a verification in the table, see src/models/identity-verification/repository.ts. The table also
 * has the SNAPSHOT rows: they are not sent to the bus
 */
const VERIFICATION_ROWS = { sk: { S: [{ prefix: 'VERIFICATION#' }] } };

const { STRING, NUMBER } = Attribute;

/**
 * `payload` of IdentityVerificationChanged, see contracts/asyncAPI.yaml: the attributes of a verification that go
 * into the event. Not in the event: documentOverallStatus and documentFields, the text of the document
 */
const IDENTITY_VERIFICATION_PAYLOAD: RowShape = {
  id: STRING,
  enrolmentId: STRING,
  userProfileId: STRING,
  status: STRING,
  /** A verified row has no reasonCode: the event has it as an empty string */
  reasonCode: STRING,
  documentStatus: STRING,
  faceMatchStatus: STRING,
  faceMatchSimilarity: NUMBER,
  portrait: {
    s3Bucket: STRING,
    s3Key: STRING,
  },
  createdAt: STRING,
  updatedAt: STRING,
};

export interface IdentityVerificationsProps {
  config: StageConfig;
  api: AudienceApi;
  network: LambdaNetwork;
  /** The shared integration bus, imported from SSM */
  integrationBus: IEventBus;
}

/**
 * The identity verification of an enrolment (MSP-2919), see contracts/:
 * - POST /test-takers/v1/me/identity-verification-uploads gives the forms to upload the images to the bucket;
 * - POST /test-takers/v1/me/identity-verifications sends the images of an upload to Regula, keeps the selfie in
 *   the bucket and the result in the table;
 * - a pipe sends every new verification to the integration bus as IdentityVerificationChanged;
 * - a listener of EnrolmentChanged saves the owner of every enrolment, for the ownership check of the POST.
 * One table has both the verifications and the owners: its keys are in the repository.
 * The stack does not create the SSM parameter of Regula: it is put into SSM by hand
 */
export class IdentityVerifications extends Construct {
  constructor(scope: Construct, id: string, { config, api, network, integrationBus }: IdentityVerificationsProps) {
    super(scope, id);
    const { names } = config;
    const removalPolicy: RemovalPolicy = config.retainData ? RemovalPolicy.RETAIN : RemovalPolicy.DESTROY;

    const table = new Table(this, 'IdentityVerificationsTable', {
      tableName: resourceName(config, names.tables.identityVerifications),
      partitionKey: {
        name: 'pk',
        type: AttributeType.STRING,
      },
      sortKey: {
        name: 'sk',
        type: AttributeType.STRING,
      },
      billingMode: BillingMode.PAY_PER_REQUEST,
      /** NEW_IMAGE: the pipe sends every new verification from the stream as IdentityVerificationChanged */
      stream: StreamViewType.NEW_IMAGE,
      removalPolicy,
    });
    const verificationImagesBucket = new Bucket(this, 'VerificationImagesBucket', {
      /** A bucket name has no capital letters; the owner of a personal stack can have them */
      bucketName: resourceName(config, names.verificationImagesBucket).toLowerCase(),
      blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
      encryption: BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      /** The browser of the test taker sends the images straight to the bucket */
      cors: [
        {
          allowedMethods: [HttpMethods.POST],
          allowedOrigins: [...config.api.allowedOrigins],
          allowedHeaders: ['*'],
        },
      ],
      lifecycleRules: [
        {
          prefix: 'uploads/',
          expiration: Duration.days(UPLOAD_RETENTION_DAYS),
        },
        {
          prefix: 'portraits/',
          expiration: Duration.days(PORTRAIT_RETENTION_DAYS),
        },
      ],
      /** A bucket that still has images is not deleted with the stack */
      removalPolicy,
    });
    /** The text of identity documents, and photos of the documents and of faces */
    Tags.of(table).add('Classification', Classification.SENSITIVE);
    Tags.of(verificationImagesBucket).add('Classification', Classification.SENSITIVE);

    const createUpload = new AppFunction(this, 'CreateTestTakerMeIdentityVerificationUpload', {
      config,
      name: names.functions.createTestTakerMeIdentityVerificationUpload,
      entry: 'src/api/identity-verification-uploads/post.ts',
      handler: 'createTestTakerMeIdentityVerificationUpload',
      environment: {
        IDENTITY_VERIFICATIONS_TABLE: table.tableName,
        VERIFICATION_IMAGES_BUCKET: verificationImagesBucket.bucketName,
      },
      /** @aws-sdk/s3-presigned-post is bundled: it is not sure that the Lambda runtime has it */
      bundling: { externalModules: [] },
      ...network,
    });
    table.grantReadData(createUpload);
    /** The form is signed with the role of the lambda, so the role must be allowed to put the images */
    verificationImagesBucket.grantPut(createUpload, 'uploads/*');
    api.addRoute({
      method: HttpMethod.POST,
      audience: Audience.TEST_TAKERS,
      path: 'v1/me/identity-verification-uploads',
      handler: createUpload,
    });

    const regulaUserAgentParameter: string = ssmPath(config, names.parameters.regulaUserAgent);
    const createVerification = new AppFunction(this, 'CreateTestTakerMeIdentityVerification', {
      config,
      name: names.functions.createTestTakerMeIdentityVerification,
      entry: 'src/api/identity-verifications/post.ts',
      handler: 'createTestTakerMeIdentityVerification',
      memorySize: VERIFICATION_MEMORY_MB,
      environment: {
        IDENTITY_VERIFICATIONS_TABLE: table.tableName,
        VERIFICATION_IMAGES_BUCKET: verificationImagesBucket.bucketName,
        REGULA_URL: config.regulaUrl,
        REGULA_USER_AGENT_PARAMETER: regulaUserAgentParameter,
      },
      ...network,
    });
    table.grantReadWriteData(createVerification);
    /** Read with the right to list: without it S3 answers 403, not 404, for an image that is not uploaded */
    verificationImagesBucket.grantReadWrite(createVerification);
    verificationImagesBucket.grantDelete(createVerification);
    createVerification.addToRolePolicy(
      new PolicyStatement({
        actions: ['ssm:GetParameter'],
        resources: [
          Stack.of(this).formatArn({
            service: 'ssm',
            resource: 'parameter',
            /** The path starts with a slash, the ARN has one slash after "parameter" */
            resourceName: regulaUserAgentParameter.slice(1),
          }),
        ],
      })
    );
    api.addRoute({
      method: HttpMethod.POST,
      audience: Audience.TEST_TAKERS,
      path: 'v1/me/identity-verifications',
      handler: createVerification,
    });

    new TableChangePipe(this, 'IdentityVerificationChangedPipe', {
      config,
      name: names.identityVerificationChangedPipe,
      dlqName: names.identityVerificationChangedDlq,
      table,
      keys: VERIFICATION_ROWS,
      bus: integrationBus,
      detailType: IntegrationEvent.IDENTITY_VERIFICATION_CHANGED,
      source: config.serviceName,
      resourceType: 'identityVerification',
      payload: IDENTITY_VERIFICATION_PAYLOAD,
    });

    /** The events that the listener failed on three times: Lambda puts them there */
    const enrolmentChangedDlq = new Queue(this, 'EnrolmentChangedDlq', {
      queueName: resourceName(config, names.enrolmentChangedDlq),
      retentionPeriod: Duration.days(DLQ_RETENTION_DAYS),
      encryption: QueueEncryption.SQS_MANAGED,
      enforceSSL: true,
    });
    const onEnrolmentChanged = new AppFunction(this, 'OnEnrolmentChanged', {
      config,
      name: names.functions.onEnrolmentChanged,
      entry: 'src/events/enrolment-changed.ts',
      handler: 'onEnrolmentChanged',
      environment: { IDENTITY_VERIFICATIONS_TABLE: table.tableName },
      deadLetterQueue: enrolmentChangedDlq,
      ...network,
    });
    table.grantWriteData(onEnrolmentChanged);
    new Rule(this, 'EnrolmentChangedRule', {
      ruleName: resourceName(config, names.enrolmentChangedRule),
      eventBus: integrationBus,
      eventPattern: {
        source: [ENROLMENT_SERVICE],
        detailType: [IntegrationEvent.ENROLMENT_CHANGED],
      },
      targets: [new LambdaFunction(onEnrolmentChanged)],
    });
  }
}
