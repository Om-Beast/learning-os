// modules/users/user.types.ts

import { Document, Types } from "mongoose";

/* ============================================================================
 * ENUMS
 * ========================================================================== */

/** Access-control role. String enum so new roles can be added without a migration. */
export enum Role {
  STUDENT = "STUDENT",
  ADMIN = "ADMIN",
}

/** Identity provider that owns/created this account. */
export enum AuthProvider {
  LOCAL = "LOCAL",
  GOOGLE = "GOOGLE",
  GITHUB = "GITHUB",
}

/** UI theme preference. */
export enum Theme {
  LIGHT = "LIGHT",
  DARK = "DARK",
  SYSTEM = "SYSTEM",
}

export enum Language {
  EN = "en",
  HI = "hi",
}

/** Subscription plan tiers. */
export enum SubscriptionPlan {
  FREE = "FREE",
  PRO = "PRO",
  TEAM = "TEAM",
}

/** Lifecycle status of a subscription, mirroring payment-provider webhook states. */
export enum SubscriptionStatus {
  NONE = "NONE",
  TRIALING = "TRIALING",
  ACTIVE = "ACTIVE",
  PAST_DUE = "PAST_DUE",
  CANCELED = "CANCELED",
  EXPIRED = "EXPIRED",
}

/* ============================================================================
 * EMBEDDED VALUE OBJECTS
 * ========================================================================== */

/**
 * A single gamification badge earned by the user.
 * Embedded rather than referenced: badges are small, immutable once
 * awarded, and always read alongside the profile (profile page,
 * leaderboard card) — embedding avoids a join on a very hot read path.
 */
export interface IBadge {
  /** Stable machine-readable id linking to the badge catalog/definition. */
  code: string;
  /** Timestamp the badge was unlocked, for "recently earned" UI/timelines. */
  awardedAt: Date;
}
export interface IAvatar {
  url: string;
  publicId?: string;
}
/* ============================================================================
 * GROUPED DOMAIN INTERFACES
 * ========================================================================== */

/** Who the user is — the minimal public identity of a person on the platform. */
export interface IIdentity {
  fullName: string;
  email: string;
  avatar?: IAvatar;
}

/**
 * Everything needed to authenticate a user and support the full auth
 * lifecycle (local + OAuth, email verification, password reset, and
 * global session invalidation) without future schema changes.
 */
export interface IAuthentication {
  /** bcrypt hash. Absent for pure-OAuth accounts. Hashing happens in the service layer, never here. */
  password?: string;

  /** Which provider created/owns this identity. */
  authProvider: AuthProvider;

  /** Provider-issued subject id, for OAuth account linking (Google/GitHub). */
  providerId?: string;

  emailVerified: boolean;
  emailVerificationToken?: string;
  emailVerificationExpires?: Date;

  passwordResetToken?: string;
  passwordResetExpires?: Date;

  /** Last time the password was changed; used to invalidate JWTs issued before this moment. */
  passwordChangedAt?: Date;

  /** Incremented to invalidate all previously issued refresh tokens (logout-all-devices). */
  refreshTokenVersion: number;

  /** Most recent successful login, for security auditing and "last active" analytics. */
  lastLoginAt?: Date;
}

/** Account-level state: role, onboarding, and activation status. */
export interface IAccount {
  role: Role;
  onboardingCompleted: boolean;
  /** Percentage (0-100) of profile fields completed, drives onboarding nudges. */
  profileCompletionPercentage: number;
  /** Soft-suspension flag, distinct from soft-delete (deletedAt in metadata). */
  isActive: boolean;
}

/** User-configurable preferences consumed across the product. */
export interface IPreferences {
  theme: Theme;
  language: Language;
  timezone: string;
  reminderTime: string;
  notificationsEnabled: boolean;
  emailNotifications: boolean;
  weeklyReport: boolean;
}

/** Aggregated learning performance metrics, updated by the study-session domain. */
export interface ILearning {
  disciplineScore: number;
  focusScore: number;
  streak: number;
  longestStreak: number;
  totalStudyMinutes: number;
  totalStudyDays: number;
  dailyGoalMinutes: number;
  weeklyGoalMinutes: number;
}

/** Gamification / XP / rewards system state. */
export interface IGamification {
  xp: number;
  level: number;
  coins: number;
  badges: IBadge[];
  achievementCount: number;
}

/** AI mentor / AI chat usage and quota tracking. */
export interface IAi {
  aiCredits: number;
  aiRequestsToday: number;
  lastAiUsage?: Date;
}

/** Billing / subscription state. */
export interface ISubscription {
  plan: SubscriptionPlan;
  planStatus: SubscriptionStatus;
  subscriptionEndsAt?: Date;
}

/** Soft-delete and audit-relevant bookkeeping. */
export interface IMetadata {
  deletedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

/* ============================================================================
 * COMPOSED DOMAIN MODEL
 * ========================================================================== */

/**
 * Full shape of User data, composed via interface composition from the
 * grouped domain interfaces above. Future modules should prefer importing
 * the specific grouped interface they need (e.g. `ILearning`) rather than
 * the full `IUser`, to keep coupling minimal.
 */
export interface IUser
  extends IIdentity,
    IAuthentication,
    IAccount,
    IPreferences,
    ILearning,
    IGamification,
    IAi,
    ISubscription,
    IMetadata {}

/**
 * Mongoose Document type for User — combines the plain data shape with
 * Mongoose's Document plumbing (_id, isModified, save, etc).
 */
export interface IUserDocument extends IUser, Document {
  _id: Types.ObjectId;
}