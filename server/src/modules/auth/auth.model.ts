// modules/auth/auth.model.ts

import { Schema, model, Model } from "mongoose";
import { IRefreshTokenDocument } from "./auth.types";

/**
 * Schema for a single issued refresh token / session record.
 *
 * One document per issued token (not per user) — this is what makes
 * multi-device session management possible: a user logged in on a
 * phone and a laptop gets two independent, individually revocable
 * records instead of one shared token slot.
 *
 * Security note: this collection NEVER stores a raw refresh token,
 * only a SHA-256 hash of it (see `tokenHash` below), mirroring how
 * passwords are never stored in plaintext.
 */
const refreshTokenSchema = new Schema<IRefreshTokenDocument>(
  {
    userId: {
      // Purpose: owning user of this session/token.
      // Validation: required, references the User collection.
      // Default: none.
      // Why: every refresh token must belong to exactly one user; needed
      // to look up "all active sessions for user X" and to cascade-revoke
      // on account deletion/security events.
      type: Schema.Types.ObjectId,
      ref: "User",
      required: [true, "userId is required"],
    },

    tokenHash: {
      // Purpose: SHA-256 hex digest of the raw opaque refresh token issued
      // to the client. The raw token itself is never persisted.
      // Validation: required, fixed-length hex string, unique.
      // Default: none.
      // Why: allows the refresh flow to look up a session by hash without
      // ever having a plaintext secret at rest — if this collection leaks,
      // the hashes are useless without the original random value.
      type: String,
      required: [true, "tokenHash is required"],
      unique: true,
      trim: true,
    },

    userAgent: {
      // Purpose: device/client fingerprint captured at issuance time
      // (typically a summarized User-Agent string).
      // Validation: optional, trimmed.
      // Default: none.
      // Why: purely informational, powers a future "manage active
      // sessions" UI (e.g. "Chrome on macOS — last used 2h ago").
      type: String,
      trim: true,
    },

    ipAddress: {
      // Purpose: best-effort originating IP address at issuance time.
      // Validation: optional, trimmed.
      // Default: none.
      // Why: security auditing and anomaly detection (e.g. flag a refresh
      // attempt from a new country).
      type: String,
      trim: true,
    },

    isRevoked: {
      // Purpose: marks this token as no longer usable for refreshing.
      // Validation: boolean.
      // Default: false.
      // Why: set to true on logout, on rotation (old token retired), or
      // on a security action (force logout all devices); checked on every
      // refresh attempt before honoring the token.
      type: Boolean,
      required: true,
      default: false,
    },

    replacedBy: {
      // Purpose: references the RefreshToken document that replaced this
      // one after a successful rotation.
      // Validation: optional ObjectId reference to self (RefreshToken).
      // Default: none.
      // Why: implements refresh-token rotation with an auditable chain,
      // and is the key signal used to detect *reuse* of an already-rotated
      // (and therefore compromised) token.
      type: Schema.Types.ObjectId,
      ref: "RefreshToken",
    },

    expiresAt: {
      // Purpose: absolute expiry timestamp of this refresh token.
      // Validation: required Date.
      // Default: none — always set explicitly at issuance based on the
      // configured refresh-token TTL.
      // Why: enforced at the application level on every refresh attempt,
      // AND backed by a MongoDB TTL index (below) so expired session
      // documents are automatically purged without a cleanup job.
      type: Date,
      required: [true, "expiresAt is required"],
    },
  },
  {
    // createdAt / updatedAt bookkeeping, managed automatically.
    timestamps: true,

    collection: "refresh_tokens",

    versionKey: false,
  }
);

/* ============================================================================
 * INDEXES
 * ========================================================================== */

/**
 * Primary lookup path for the refresh flow: given an incoming raw token,
 * we hash it and look it up by `tokenHash`. Unique because a hash
 * collision would represent two different tokens hashing identically,
 * which should never legitimately occur.
 */
refreshTokenSchema.index({ tokenHash: 1 }, { unique: true });

/**
 * Supports "list all active sessions for this user" and bulk-revocation
 * queries (e.g. logout-all-devices), sorted by most recently issued.
 */
refreshTokenSchema.index({ userId: 1, createdAt: -1 });

/**
 * Supports efficiently filtering a user's sessions down to the ones that
 * are still usable (not revoked), which is the hot path on every
 * refresh-token validation.
 */
refreshTokenSchema.index({ userId: 1, isRevoked: 1 });

/**
 * TTL index: MongoDB will automatically delete a document once
 * `expiresAt` is in the past, at server-controlled intervals (~60s).
 * This means expired sessions are garbage-collected for free, with no
 * application-level cron job required. `expireAfterSeconds: 0` means
 * "expire exactly at the stored `expiresAt` value" rather than N seconds
 * after it.
 */
refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const RefreshTokenModel: Model<IRefreshTokenDocument> =
  model<IRefreshTokenDocument>("RefreshToken", refreshTokenSchema);