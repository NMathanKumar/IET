import { type BaseStageConfig, resourceName } from '@idp-education/iet-cdk/env';
import { Duration } from 'aws-cdk-lib/core';
import type { Table } from 'aws-cdk-lib/aws-dynamodb';
import type { IEventBus } from 'aws-cdk-lib/aws-events';
import { Role, ServicePrincipal } from 'aws-cdk-lib/aws-iam';
import { CfnPipe } from 'aws-cdk-lib/aws-pipes';
import { Queue, QueueEncryption } from 'aws-cdk-lib/aws-sqs';
import { Construct } from 'constructs';

/**
 * A copy of infra/constructs/table-change-pipe.ts of iet-enrolment-ms: it moves to iet-cdk with that service.
 * Two differences, for a single table: `keys`, and resourceId is read from the row and not from its key
 */

/** The stream events of a created and of a changed row. A deleted row has no new image, so it sends no event */
const CREATED_OR_CHANGED = { eventName: ['INSERT', 'MODIFY'] };

/** How many times the pipe tries a record again before it goes to the dead-letter queue */
const RETRY_ATTEMPTS = 3;
const DLQ_RETENTION_DAYS = 14;

/**
 * How the template of a pipe reads an attribute of a row. A stream record has the row in the DynamoDB format,
 * where every value is under its type and a number is a string: { "basePrice": { "N": "89" } }
 */
export const Attribute = {
  STRING: 'string',
  /** Written without quotes, so the event has a JSON number. Only for an attribute that every row has */
  NUMBER: 'number',
  /**
   * A number that a row can be without. It is written in quotes, so the event has it as a string: a pipe puts
   * nothing in the place of an attribute that is not there, and a number of nothing would break the JSON
   */
  OPTIONAL_NUMBER: 'optional number',
} as const;
export type Attribute = (typeof Attribute)[keyof typeof Attribute];

/** The attributes of a row that go into the event. A nested object is a map of the row */
export interface RowShape {
  [attribute: string]: Attribute | RowShape;
}

/**
 * The JSON of a row for the input template of a pipe: every attribute is read from the new image of the stream
 * record and taken out of the DynamoDB format. A template has no conditions and no loops, so:
 * - an attribute that the row does not have is still in the event, as an empty string;
 * - a list cannot be read item by item, so a list is not in a shape
 */
export function newImageTemplate(shape: RowShape, path = '$.dynamodb.NewImage'): string {
  const fields: string[] = Object.entries(shape).map(([name, type]) => {
    const attribute = `${path}.${name}`;
    if (typeof type === 'object') {
      return `"${name}":${newImageTemplate(type, `${attribute}.M`)}`;
    }
    if (type === Attribute.STRING) {
      return `"${name}":"<${attribute}.S>"`;
    }
    return type === Attribute.NUMBER ? `"${name}":<${attribute}.N>` : `"${name}":"<${attribute}.N>"`;
  });
  return `{${fields.join(',')}}`;
}

export interface TableChangePipeProps {
  config: BaseStageConfig;
  /** Short name: 'verification-changed' → iet-identity-verification-ms-verification-changed-dev */
  name: string;
  /** Short name of the queue for the records that could not be sent */
  dlqName: string;
  /** The table whose changes are sent. It must have a stream with the new image, and its rows an `id` */
  table: Table;
  /**
   * The key of the rows that are sent, as a pattern of the stream record: { sk: { S: [{ prefix: 'ORDER#' }] } }.
   * For a table that has rows of several kinds. Not set → every row is sent
   */
  keys?: Record<string, unknown>;
  /** The bus the events go to (the shared integration bus, imported from SSM) */
  bus: IEventBus;
  /** `detail-type` of the events: PascalCase {Entity}{Action} */
  detailType: string;
  /** `source` of the events: the name of the service */
  source: string;
  /** `metadata.resourceType` of the events: what a row of the table is */
  resourceType: string;
  /** The attributes of a row that are the `payload` of the events */
  payload: RowShape;
}

/**
 * An EventBridge Pipe that sends every change of a table to a bus as an event: the table stream → the bus, with
 * no lambda in between. The input template of the pipe makes the `detail` of the event, { metadata, payload },
 * from the stream record: see newImageTemplate.
 * One record at a time, in the order of the changes of a row. A record that still fails after the retries goes to
 * the dead-letter queue (only its position in the stream, not the row), and the pipe moves on: one bad row does
 * not stop the events of the others
 */
export class TableChangePipe extends Construct {
  readonly deadLetterQueue: Queue;

  constructor(scope: Construct, id: string, props: TableChangePipeProps) {
    super(scope, id);
    const { config, name, dlqName, table, keys, bus, detailType, source, resourceType, payload } = props;
    const streamArn: string | undefined = table.tableStreamArn;
    if (!streamArn) {
      throw new Error(`The table of the pipe ${name} has no stream: set stream: StreamViewType.NEW_IMAGE on it`);
    }

    this.deadLetterQueue = new Queue(this, 'Dlq', {
      queueName: resourceName(config, dlqName),
      retentionPeriod: Duration.days(DLQ_RETENTION_DAYS),
      encryption: QueueEncryption.SQS_MANAGED,
      enforceSSL: true,
    });

    /** The pipe reads the stream and puts the events with this role, and nothing else */
    const role: Role = new Role(this, 'Role', { assumedBy: new ServicePrincipal('pipes.amazonaws.com') });
    table.grantStreamRead(role);
    bus.grantPutEventsTo(role);
    this.deadLetterQueue.grantSendMessages(role);

    /** eventDateTime is the time of the change in seconds, a number in the stream record: no quotes */
    const metadata: string[] = [
      '"eventId":"<$.eventID>"',
      `"eventType":"${detailType}"`,
      '"changeType":"<$.eventName>"',
      `"source":"${source}"`,
      '"region":"<$.awsRegion>"',
      `"resourceType":"${resourceType}"`,
      '"resourceId":"<$.dynamodb.NewImage.id.S>"',
      '"sequenceNumber":"<$.dynamodb.SequenceNumber>"',
      '"eventDateTime":<$.dynamodb.ApproximateCreationDateTime>',
    ];

    const filter = {
      ...CREATED_OR_CHANGED,
      ...(keys && { dynamodb: { Keys: keys } }),
    };

    const pipe: CfnPipe = new CfnPipe(this, 'Pipe', {
      name: resourceName(config, name),
      description: `Sends the changes of ${table.tableName} to the integration bus as ${detailType}`,
      roleArn: role.roleArn,
      source: streamArn,
      sourceParameters: {
        dynamoDbStreamParameters: {
          /** Only the changes made after the pipe was created: the rows of before are not sent */
          startingPosition: 'LATEST',
          batchSize: 1,
          maximumRetryAttempts: RETRY_ATTEMPTS,
          deadLetterConfig: { arn: this.deadLetterQueue.queueArn },
        },
        filterCriteria: { filters: [{ pattern: JSON.stringify(filter) }] },
      },
      target: bus.eventBusArn,
      targetParameters: {
        eventBridgeEventBusParameters: {
          detailType,
          source,
        },
        inputTemplate: `{"metadata":{${metadata.join(',')}},"payload":${newImageTemplate(payload)}}`,
      },
    });
    /** The pipe checks its permissions when it is created, so the policy of the role must be there first */
    pipe.node.addDependency(role);
  }
}
