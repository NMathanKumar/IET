/**
 * Shared Types
 * Common types used across Enrolment Service endpoints
 *
 * Generated from Enrolment Service OpenAPI specification
 *
 * NOTE: Fee type is exported from testtaker.types.ts to avoid duplicate exports
 */

/**
 * Enrolment Status Enumeration
 * IN_PROGRESS → CONFIRMED (paid, verified and received by SpeakNow) → COMPLETED
 * A new enrolment is IN_PROGRESS, and a payment does not change that.
 */
export enum EnrolmentStatus {
  IN_PROGRESS = 'IN_PROGRESS',
  CONFIRMED = 'CONFIRMED',
  COMPLETED = 'COMPLETED',
}

/**
 * Payment Status Enumeration
 * PENDING (checkout started) → COMPLETED or EXPIRED.
 * FAILED: last try to pay was refused (checkout stays open); COMPLETED or EXPIRED follows.
 */
export enum PaymentStatus {
  PENDING = 'PENDING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
  EXPIRED = 'EXPIRED',
}

/**
 * User Profile Status Enumeration
 * Matches UserProfileStatus in OpenAPI specification.
 */
export enum UserProfileStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
}

/**
 * Product Status Enumeration
 * Lifecycle state of a product.
 */
export enum ProductStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
}

/**
 * Test Window
 * The time in which the test taker can take the test. Starts when payment is completed (MSP-2774),
 * and is preserved when the enrolment is confirmed.
 */
export interface TestWindow {
  opensOn: string; // ISO 8601 date-time, When the payment was completed, the window opens
  closesOn: string; // ISO 8601 date-time, 21 days later, the last moment to take the test
}

/**
 * SpeakNow Acknowledgement
 * Present on CONFIRMED enrolments after EnrolmentAcknowledged is received.
 */
export interface Acknowledgement {
  externalSystemId?: string;
  testUrl: string;
  createdOn: string;
  modifiedOn: string;
}

