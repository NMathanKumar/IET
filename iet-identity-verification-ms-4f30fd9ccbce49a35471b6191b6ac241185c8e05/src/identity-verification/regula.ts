import { getEnv } from '../helper/environment';
import { BadGateway } from '../helper/http-error';
import { warn } from '../helper/logger';
import { getParameterValue } from '../helper/ssm';
import type { DocumentCheck } from './decision';

/**
 * The only code that knows Regula. One call of the Document Reader reads the document and, through its Face API,
 * compares the photo on it with the selfie: the same call as the prototype (envoy-identity-verification-ms) makes.
 * https://docs.regulaforensics.com/develop/doc-reader-sdk/web-service/development/usage/process/
 */

/** Less than the 29 seconds of API Gateway, so the client gets our 502 and not a timeout of the gateway */
const TIMEOUT_MS = 25_000;

/** The similarity (0..100) from which Regula accepts a face match. It is sent with every call */
export const FACE_MATCH_THRESHOLD = 75;

/** `result_type` of the containers of a response that are read here */
const STATUS_CONTAINER = 33;
const PORTRAIT_COMPARISON_CONTAINER = 34;
const TEXT_CONTAINER = 36;

/** `ElementType` of the check that compares the selfie with the photo on the document */
const SELFIE_VS_DOCUMENT_PHOTO = 29;

/** CheckResult of Regula: how one check ended */
const CheckResult = {
  FAILED: 0,
  PASSED: 1,
  NOT_DONE: 2,
} as const;

/** `fieldType` of the text fields that the decision reads */
const TextField = {
  DATE_OF_BIRTH: 5,
  SURNAME: 8,
  GIVEN_NAMES: 9,
  SURNAME_AND_GIVEN_NAMES: 25,
} as const;

const NAME_FIELDS = new Set<number>([TextField.SURNAME, TextField.GIVEN_NAMES, TextField.SURNAME_AND_GIVEN_NAMES]);

/** The part of a response of POST /api/process that is read here */
export interface ProcessResponse {
  ContainerList?: {
    List?: {
      result_type: number;
      Status?: {
        overallStatus?: number;
        /** How the comparison of the selfie with the photo on the document ended */
        portrait?: number;
        detailsOptical?: {
          expiry?: number;
          mrz?: number;
          security?: number;
          text?: number;
        };
      };
      AuthenticityCheckList?: {
        List?: {
          List?: {
            ElementType: number;
            /** How alike the two faces are, 0..100 */
            PercentValue?: number;
          }[];
        }[];
      };
      Text?: {
        fieldList?: {
          fieldType: number;
          fieldName: string;
          value: string;
        }[];
      };
    }[];
  };
}

/**
 * Sends the document and the selfie (base64) to Regula and says what it found. 502 when Regula does not answer
 * or answers with an error. The images and the answer never go to the log, and Regula is asked not to keep the
 * request (logRequest=false)
 */
export async function checkDocument(documentImage: string, selfieImage: string): Promise<DocumentCheck> {
  const userAgent: string = await getParameterValue('REGULA_USER_AGENT_PARAMETER');
  const request = {
    processParam: {
      scenario: 'FullAuth',
      useFaceApi: true,
      faceApi: { threshold: FACE_MATCH_THRESHOLD },
      authParams: { checkLiveness: false },
    },
    List: [{ ImageData: { image: documentImage } }],
    extPortrait: selfieImage,
  };
  try {
    const response = await fetch(`${getEnv('REGULA_URL')}/api/process?logRequest=false`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': userAgent,
      },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const answer = (await response.json()) as ProcessResponse;
    return toDocumentCheck(answer);
  } catch (error) {
    warn(`[checkDocument] Regula did not answer: ${error}`);
    throw BadGateway('Identity verification failed upstream');
  }
}

/**
 * The answer of Regula in our own words.
 * The SIT instance does not know the type of a document and does not do the security checks (`docType` is failed
 * and `security` is not done in every recorded answer), so `overallStatus` always says "failed": it is saved and
 * not used. Genuine here means: no check that was done on the document failed
 */
export function toDocumentCheck(answer: ProcessResponse): DocumentCheck {
  const containers = answer.ContainerList?.List ?? [];
  const containerOf = (type: number) => containers.find((container) => container.result_type === type);
  const status = containerOf(STATUS_CONTAINER)?.Status;
  const textFieldList = containerOf(TEXT_CONTAINER)?.Text?.fieldList ?? [];
  const portraitChecks = containerOf(PORTRAIT_COMPARISON_CONTAINER)?.AuthenticityCheckList?.List ?? [];
  const selfieCheck = portraitChecks
    .flatMap((group) => group.List ?? [])
    .find((check) => check.ElementType === SELFIE_VS_DOCUMENT_PHOTO);
  const { expiry, mrz, security, text } = status?.detailsOptical ?? {};
  const names: string[] = textFieldList.filter((field) => NAME_FIELDS.has(field.fieldType)).map((field) => field.value);
  const dateOfBirth: string | undefined = textFieldList.find(
    (field) => field.fieldType === TextField.DATE_OF_BIRTH
  )?.value;
  return {
    isReadable: status !== undefined && expiry !== CheckResult.NOT_DONE,
    isExpired: expiry === CheckResult.FAILED,
    isGenuine: ![mrz, security, text].includes(CheckResult.FAILED),
    faceMatches: status?.portrait === CheckResult.NOT_DONE ? undefined : status?.portrait === CheckResult.PASSED,
    faceMatchSimilarity: selfieCheck?.PercentValue ?? 0,
    names,
    dateOfBirth,
    overallStatus: status?.overallStatus ?? CheckResult.NOT_DONE,
    textFields: Object.fromEntries(textFieldList.map((field) => [field.fieldName, field.value])),
  };
}
