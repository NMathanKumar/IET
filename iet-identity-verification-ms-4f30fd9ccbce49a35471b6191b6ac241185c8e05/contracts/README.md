# Contracts of iet-identity-verification-ms

- [`asyncAPI.yaml`](asyncAPI.yaml): the events on the integration bus `iet-integration-bus-{env}`.
- The API is in [`openapi/openapi.yaml`](../openapi/openapi.yaml). It is made from the code, so it is not here.

Both follow the prototype, `envoy-identity-verification-ms`. This file has the rules that the formats do not
say. The envelope of an event (`source`, `detail-type`, `detail.metadata`, `detail.payload`) follows
`contracts/events/README.md` of iet-enrolment-ms.

## Events

| `detail-type`                 | This service  | Notes                                                |
| ----------------------------- | ------------- | ---------------------------------------------------- |
| `IdentityVerificationChanged` | **publishes** | Pipe from the verifications DynamoDB stream          |
| `EnrolmentChanged`            | **consumes**  | From iet-enrolment-ms, to know who owns an enrolment |

### `IdentityVerificationChanged` (published)

Sent once for every verification that `POST /test-takers/v1/me/identity-verifications` created. Its `id` is the
`uploadId` of the checked upload.

- This service does not change the enrolment. The enrolment service reads the event and saves the result in the
  enrolment; that change sends the next `EnrolmentChanged`.
- A verification is one attempt and is never changed. An enrolment has at most 3. The current one is the one
  with the newest `createdAt`.
- `status` is the result of the attempt:
  - `VERIFIED`: the document is not expired and genuine, its photo is the face on the selfie, and the
    name and the date of birth are those of the profile. No attempt follows.
  - `FAILED`: one of the checks failed, `reasonCode` says which. A new attempt is possible.
  - `PENDING_REVIEW`: a person decides, and no attempt follows. It is the third failed attempt (with the reason
    of the failure), a name or a date of birth that differs from the profile, or faces that Regula did not
    compare.
- A document that could not be read (no document on the image, no name or no date of birth) is not an attempt:
  the API answers 422, nothing is saved and no event is sent. The test taker uploads new images. A failed image
  quality check of Regula alone is not a reason: a glare fails it on a document that is read.
- "Genuine" means that no check that Regula did on the document failed. The overall status of Regula is not
  used: the SIT instance does not know the type of a document and does not do the security checks, so it always
  says "failed".
- The name matches when every word of the profile name is on the document, without the case and the
  diacritics. The document can have more words: a middle name.
- `faceMatchStatus` is only the faces: `MATCHED` when Regula says the portrait and the photo on the document are
  the same person. The threshold 75 is sent to Regula with the call. `faceMatchSimilarity` is how alike the two
  faces are, 0..100, and 0 when Regula did not compare them.
- A Regula error gives 502 to the caller, no event, and takes no attempt.
- The event has no personal data: no names, no fields of the document, no copy of the enrolment. It has the
  ids: `enrolmentId` and `userProfileId` of the test taker. The region is `metadata.region`.
- `portrait` is where the selfie is in S3, not a link. A consumer that needs the image must get `s3:GetObject`
  on the bucket from this stack. The object is deleted after 90 days.
- The bus can deliver an event more than once. `metadata.eventId` is the same for a repeated event.

### `EnrolmentChanged` (consumed)

- The rule matches `source` `iet-enrolment-ms` and the `detail-type`, with any status.
- Only a paid enrolment is saved (`payload.payment.status` is `COMPLETED`), so the identity can be verified only
  after the payment. The API answers 404 for an enrolment that is not paid.
- Saved: `payload.id` and `id`, `sub`, `givenName`, `familyName` and `dateOfBirth` of `payload.userProfile`. The API
  uses them to check that an enrolment belongs to the caller and to compare the document with the profile.
- An enrolment that was created before this service was deployed is unknown until its next change: the API
  answers 404 for it.
- An event that does not match the format goes to the dead-letter queue
  `iet-identity-verification-ms-enrolment-changed-dlq-{env}`.

## Differences from the prototype

| Prototype                                                                               | Here                                                                                                                 | Why                                                                                |
| --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| The event and the response have a copy of the enrolment                                 | Only `enrolmentId`                                                                                                   | The consumer is the enrolment service. Personal data stays out of the events       |
| `faceMatchSimilarity` is a number 0..1, `null` when there is none                       | 0..100, and 0 when the faces were not compared                                                                       | The scale of Regula and of `threshold`. A pipe cannot write `null`                 |
| One verification per enrolment, changed by the next call                                | Every call creates a new verification                                                                                | A POST always creates                                                              |
| Ingests `EnrolmentChanged` with `CONFIRMED` and `COMPLETED` only                        | Every status, but only a paid enrolment                                                                              | The verification happens after the payment, while the enrolment is `IN_PROGRESS`   |
| `document` and `portrait` are Base64 in the body of the POST                            | The browser sends them to S3 with presigned forms; the POST takes an `uploadId`                                      | A lambda takes at most 6 MB, and the images do not go through the API              |
| `source` `envoy-identity-verification-ms`, the envoy bus                                | `iet-identity-verification-ms`, the IET bus                                                                          |                                                                                    |
| The selfie is at `portraits/<sub>/<time>.jpg`                                           | `portraits/<enrolmentId>/<uploadId>.jpg`                                                                             | The key has the ids of the enrolment and of the verification, not of the user      |
| A document without a photo and faces that were not compared give 422                    | 422 only for a document that could not be read. The rest is 201 with `FAILED` or `PENDING_REVIEW` and a `reasonCode` | A check that did not pass is a result and takes an attempt; a bad image is not one |
| Every failure after the ownership check answers 502                                     | 502 only when Regula fails, 500 for the rest                                                                         | 502 says that the service we call failed                                           |
| The threshold is `FACE_MATCH_THRESHOLD` of the lambda and is not sent to Regula         | Always 75, sent as `processParam.faceApi.threshold`                                                                  |                                                                                    |
| `EnrolmentChanged` comes through a queue; an older event does not overwrite a newer one | The rule calls the lambda; every event of a paid enrolment writes the test taker again                               |                                                                                    |
| The result is the face match                                                            | `status` and `reasonCode`: the document, the face, the name and the date of birth; 3 attempts                        | PRD 1.2                                                                            |
