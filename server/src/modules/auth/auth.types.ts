// modules/auth/auth.types.ts

import { Document, Types } from "mongoose";
import { Role } from "../users/user.types";

/* ============================================================================
 * JWT PAYLOAD CONTRACTS
 * ========================================================================== */

/**
 * Shape of the payload encoded inside a signed ACCESS token.
 * Kept intentionally minimal (no PII) since access tokens are short-lived
 * but still land in browser memory / mobile storage and may be logged
 * by intermediate infrastructure (API gateways, CDNs) during debugging.
 */
export interface IAccessTokenPayload {
  /** Subject — the User's MongoDB ObjectId, stringified. */
  sub: string;

  /** Role at the time of issuance, used for fast in-memory authorization
   *  checks without hitting the DB on every request. Re-validated against
   *  the DB on privilege-sensitive operations. */
  role: Role;

  /** Snapshot of the user's refreshTokenVersion at issuance time.
   *  Allows access tokens to be soft-invalidated (treated as stale)
   *  the moment a global logout / password change bumps the version,
   *  even though the JWT itself remains cryptographically valid until
   *  its natural expiry. */
  tokenVersion: number;

  /** Standard JWT registered claims, added by jsonwebtoken at sign time. */
  iat?: number;
  exp?: number;
}

/**
 * Shape of the payload encoded inside a signed REFRESH token JWT wrapper.
 * NOTE: The refresh token issued to the client is an opaque random string
 * (see IRefreshTokenRecord). This payload type exists only in case the
 * service layer needs to reason about a decoded refresh JWT variant in
 * the future (e.g. mobile deep-link refresh); the primary refresh flow
 * in this module uses the opaque-token + DB-lookup pattern instead.
 */
export interface IRefreshTokenPayload {
  sub: string;
  jti: string; // JWT ID — correlates to a RefreshTokenRecord _id.
  iat?: number;
  exp?: number;
}

/* ============================================================================
 * REFRESH TOKEN PERSISTENCE (server-side session record)
 * ========================================================================== */

/**
 * Persisted record representing a single issued refresh token / "session".
 *
 * Design rationale:
 * - We NEVER store the raw refresh token, only a SHA-256 hash of it,
 *   mirroring how passwords are never stored in plaintext. If the DB is
 *   ever leaked, stored hashes are useless to an attacker without the
 *   original random value.
 * - One document per issued token (not per user) enables true multi-device
 *   session management: a user logged in on phone + laptop gets two
 *   independent, individually revocable records.
 * - `replacedBy` implements refresh-token rotation: each time a refresh
 *   token is used, it is marked revoked and points at its successor,
 *   giving us an auditable chain and the ability to detect *reuse* of an
 *   already-rotated token (a strong signal of token theft).
 */
export interface IRefreshTokenRecord {
  /** Owning user's ObjectId. Indexed for fast "list my sessions" queries. */
  userId: Types.ObjectId;

  /** SHA-256 hex digest of the raw opaque refresh token. Never the raw value. */
  tokenHash: string;

  /** Device/client fingerprint supplied at login (e.g. User-Agent summary).
   *  Optional, purely informational for session-management UI. */
  userAgent?: string;

  /** Best-effort originating IP address, for security auditing/alerting. */
  ipAddress?: string;

  /** Whether this token has been revoked (via logout, rotation, or
   *  security action) and must no longer be accepted. */
  isRevoked: boolean;

  /** If this token was rotated, points to the _id of the token that
   *  replaced it. Used to detect refresh-token reuse attacks. */
  replacedBy?: Types.ObjectId;

  /** Absolute expiry of this refresh token. Enforced both here (app-level
   *  check) and via a MongoDB TTL index for automatic cleanup. */
  expiresAt: Date;

  createdAt: Date;
  updatedAt: Date;
}

export interface IRefreshTokenDocument extends IRefreshTokenRecord, Document {
  _id: Types.ObjectId;
}

/* ============================================================================
 * SERVICE-LAYER DTOs
 * ========================================================================== */

/**
 * Minimal, safe-to-serialize user shape returned to clients after
 * auth operations. Deliberately excludes password, tokens, and other
 * `select: false` fields even if they were somehow populated upstream.
 */
export interface IAuthenticatedUser {
  id: string;
  fullName: string;
  email: string;
  avatar?: string;
  role: Role;
  emailVerified: boolean;
  onboardingCompleted: boolean;
}

/** Input contract for the register flow, post-validation. */
export interface IRegisterInput {
  fullName: string;
  email: string;
  password: string;
}

/** Input contract for the login flow, post-validation. */
export interface ILoginInput {
  email: string;
  password: string;
}

/** Contextual metadata captured at login/refresh time for session records. */
export interface IRequestContext {
  userAgent?: string;
  ipAddress?: string;
}

/** The pair of tokens returned to the client on register/login/refresh. */
export interface ITokenPair {
  accessToken: string;
  refreshToken: string;
  /** Access token expiry, in seconds from now — lets clients schedule
   *  proactive silent refresh instead of waiting for a 401. */
  accessTokenExpiresIn: number;
}

/** Full response shape for register/login. */
export interface IAuthResult {
  user: IAuthenticatedUser;
  tokens: ITokenPair;
}

/* ============================================================================
 * EXPRESS AUGMENTATION
 * ========================================================================== */

/**
 * Authenticated request context attached by auth.middleware.ts after
 * successful access-token verification. Kept separate from Express's
 * global Request augmentation file (if one exists elsewhere) so this
 * module remains self-contained per the task scope.
 */
export interface IAuthRequestUser {
  id: string;
  role: Role;
  tokenVersion: number;
}

declare global {
  namespace Express {
    interface Request {
      /** Populated by `authenticate` middleware. Absent on public routes. */
      user?: IAuthRequestUser;
    }
  }
}

/* ============================================================================
 * ERROR CODES (machine-readable, for client-side branching)
 * ========================================================================== */

/**
 * Stable string codes returned in error responses so frontend/mobile
 * clients can branch on error type without parsing human-readable
 * messages (which may change wording or be localized later).
 */
export enum AuthErrorCode {
  EMAIL_ALREADY_IN_USE = "AUTH_EMAIL_ALREADY_IN_USE",
  INVALID_CREDENTIALS = "AUTH_INVALID_CREDENTIALS",
  ACCOUNT_INACTIVE = "AUTH_ACCOUNT_INACTIVE",
  ACCOUNT_DELETED = "AUTH_ACCOUNT_DELETED",
  UNAUTHENTICATED = "AUTH_UNAUTHENTICATED",
  INVALID_ACCESS_TOKEN = "AUTH_INVALID_ACCESS_TOKEN",
  ACCESS_TOKEN_EXPIRED = "AUTH_ACCESS_TOKEN_EXPIRED",
  INVALID_REFRESH_TOKEN = "AUTH_INVALID_REFRESH_TOKEN",
  REFRESH_TOKEN_EXPIRED = "AUTH_REFRESH_TOKEN_EXPIRED",
  REFRESH_TOKEN_REUSE_DETECTED = "AUTH_REFRESH_TOKEN_REUSE_DETECTED",
  FORBIDDEN_ROLE = "AUTH_FORBIDDEN_ROLE",
  USER_NOT_FOUND = "AUTH_USER_NOT_FOUND",
}