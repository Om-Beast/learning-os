// modules/users/user.model.ts

import { Schema, model, Model } from "mongoose";
import {
  IUserDocument,
  IBadge,
  Role,
  AuthProvider,
  Theme,
  Language,
  SubscriptionPlan,
  SubscriptionStatus,
} from "./user.types";

/** Structural email validation. Deliverability is verified via the OTP flow, not here. */
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** 24-hour "HH:mm" time format, used for daily reminder scheduling. */
const TIME_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * Embedded sub-schema for gamification badges.
 * `_id: false` — a badge is a value object identified by its `code`,
 * not an independently addressable entity requiring its own ObjectId.
 */
const badgeSchema = new Schema<IBadge>(
  {
    code: {
      // Purpose: stable identifier linking to the badge catalog/definition.
      // Validation: required, trimmed.
      // Default: none — must be explicit at award time.
      // Reason: lets the badge catalog evolve independently of user documents.
      type: String,
      required: [true, "Badge code is required"],
      trim: true,
    },
    awardedAt: {
      // Purpose: records when the achievement was unlocked.
      // Validation: required Date.
      // Default: current time at award.
      // Reason: powers "recently earned" UI and achievement timelines.
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  { _id: false }
);

const userSchema = new Schema<IUserDocument>(
  {
    /* ====================================================================
     * IDENTITY
     * ==================================================================== */
    fullName: {
      // Purpose: display name shown across dashboard, certificates, leaderboards.
      // Validation: required, 2-100 chars, trimmed.
      // Default: none.
      // Reason: core identity field required by nearly every UI surface.
      type: String,
      required: [true, "Full name is required"],
      trim: true,
      minlength: [2, "Full name must be at least 2 characters"],
      maxlength: [100, "Full name must not exceed 100 characters"],
    },

    email: {
      // Purpose: primary login identifier and communication channel.
      // Validation: required, unique, lowercase, regex-validated, trimmed.
      // Default: none.
      // Reason: authentication, OTP, and password reset all key off this;
      // also the hottest lookup path in the entire system (login).
      type: String,
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      trim: true,
      match: [EMAIL_REGEX, "Please provide a valid email address"],
    },

    avatar: {
      // Purpose: profile picture URL shown across the app.
      // Validation: trimmed string.
      // Default: empty string, so downstream code avoids null-checks.
      // Reason: optional visual identity.
      type: String,
      default: "",
      trim: true,
    },

    /* ====================================================================
     * AUTHENTICATION
     * ==================================================================== */
    password: {
      // Purpose: bcrypt hash of the user's password. Hashing occurs in the
      // service layer — this model never hashes or verifies passwords.
      // Validation: min length matches bcrypt hash length; absent for
      // OAuth-only accounts.
      // Default: none.
      // Reason: select:false prevents this field from ever being returned
      // by default queries, closing the most common accidental-leak vector.
      type: String,
      minlength: [60, "Password must be a valid bcrypt hash"],
      select: false,
    },

    authProvider: {
      // Purpose: identifies how this account authenticates.
      // Validation: enum-constrained, required.
      // Default: LOCAL.
      // Reason: required to support Google/GitHub login without a
      // separate identities table.
      type: String,
      enum: {
        values: Object.values(AuthProvider),
        message: "Invalid authentication provider",
      },
      required: true,
      default: AuthProvider.LOCAL,
    },

    providerId: {
      // Purpose: stores the OAuth provider's unique subject id for account linking.
      // Validation: trimmed string; combined with authProvider in a sparse
      // unique compound index (see indexes below).
      // Default: none.
      // Reason: needed to match incoming OAuth callbacks to an existing user.
      type: String,
      trim: true,
      select: false,
    },

    emailVerified: {
      // Purpose: gates full product access until email ownership is confirmed.
      // Validation: boolean.
      // Default: false (secure default — unverified until proven).
      // Reason: core trust signal consumed by auth middleware.
      type: Boolean,
      required: true,
      default: false,
    },

    emailVerificationToken: {
      // Purpose: hashed token/OTP sent to verify email ownership.
      // Validation: string; hashing/generation handled at service layer.
      // Default: none.
      // Reason: supports the planned Email Verification flow.
      type: String,
      select: false,
    },

    emailVerificationExpires: {
      // Purpose: expiry timestamp for the verification token above.
      // Validation: Date.
      // Default: none.
      // Reason: enforces time-bound verification link validity.
      type: Date,
      select: false,
    },

    passwordResetToken: {
      // Purpose: hashed token issued for the "forgot password" flow.
      // Validation: string; hashing/generation handled at service layer.
      // Default: none.
      // Reason: supports the planned Password Reset module.
      type: String,
      select: false,
    },

    passwordResetExpires: {
      // Purpose: expiry timestamp for the password reset token.
      // Validation: Date.
      // Default: none.
      // Reason: enforces time-bound reset-link validity; also TTL-ready
      // if a future cleanup job wants to purge stale reset attempts.
      type: Date,
      select: false,
    },

    passwordChangedAt: {
      // Purpose: timestamp of the last password change.
      // Validation: Date.
      // Default: none.
      // Reason: lets the auth layer invalidate JWTs issued before a
      // password change, even if the JWT itself hasn't expired yet.
      type: Date,
      select: false,
    },

    refreshTokenVersion: {
      // Purpose: monotonically incremented counter used to invalidate all
      // outstanding refresh tokens at once.
      // Validation: required, non-negative integer.
      // Default: 0.
      // Reason: enables "logout of all devices" and forced
      // re-authentication after a security event (e.g. password change).
      type: Number,
      required: true,
      default: 0,
      min: [0, "refreshTokenVersion cannot be negative"],
      select: false,
    },

    lastLoginAt: {
      // Purpose: tracks the most recent successful login.
      // Validation: Date.
      // Default: none.
      // Reason: security auditing, suspicious-login detection, and
      // "last active" engagement analytics.
      type: Date,
    },

    /* ====================================================================
     * ACCOUNT
     * ==================================================================== */
    role: {
      // Purpose: access-control role consumed by RBAC authorization middleware.
      // Validation: enum-constrained, required.
      // Default: STUDENT.
      // Reason: distinguishes regular users from Admin Panel operators.
      type: String,
      enum: {
        values: Object.values(Role),
        message: "Role must be either STUDENT or ADMIN",
      },
      required: true,
      default: Role.STUDENT,
    },

    onboardingCompleted: {
      // Purpose: tracks whether the user finished the initial setup flow.
      // Validation: boolean.
      // Default: false.
      // Reason: drives onboarding-redirect logic on the client.
      type: Boolean,
      required: true,
      default: false,
    },

    profileCompletionPercentage: {
      // Purpose: cached percentage (0-100) of profile fields completed.
      // Validation: bounded integer 0-100.
      // Default: 0.
      // Reason: powers onboarding nudges/progress bars without
      // recomputing completeness from scratch on every profile read.
      type: Number,
      required: true,
      default: 0,
      min: [0, "profileCompletionPercentage cannot be negative"],
      max: [100, "profileCompletionPercentage cannot exceed 100"],
    },

    isActive: {
      // Purpose: soft-suspension flag (distinct from soft-delete via deletedAt).
      // Validation: boolean.
      // Default: true.
      // Reason: allows disabling access (e.g. policy violation) without
      // deleting data, and is checked on every authenticated request.
      type: Boolean,
      required: true,
      default: true,
    },

    /* ====================================================================
     * PREFERENCES
     * ==================================================================== */
    theme: {
      // Purpose: UI theme preference.
      // Validation: enum-constrained, required.
      // Default: SYSTEM.
      // Reason: client reads this to render the correct theme on load.
      type: String,
      enum: { values: Object.values(Theme), message: "Invalid theme value" },
      required: true,
      default: Theme.SYSTEM,
    },

   language: {
  type: String,
  enum: Object.values(Language),
  required: true,
  default: Language.EN,
  trim: true,
},

    timezone: {
      // Purpose: IANA timezone identifier for scheduling reminders,
      // reports, and day-boundary calculations (e.g. streak resets).
      // Validation: required, trimmed.
      // Default: "UTC".
      // Reason: needed for correct cross-timezone scheduling at scale.
      type: String,
      required: true,
      default: "UTC",
      trim: true,
    },

    reminderTime: {
      // Purpose: preferred daily study-reminder time.
      // Validation: HH:mm 24-hour regex.
      // Default: "09:00".
      // Reason: consumed by the future Notifications scheduler.
      type: String,
      required: true,
      default: "09:00",
      match: [TIME_REGEX, "Reminder time must be in HH:mm 24-hour format"],
    },

    notificationsEnabled: {
      // Purpose: master toggle for all push/in-app notifications.
      // Validation: boolean.
      // Default: true.
      // Reason: single kill-switch respected by the Notifications module.
      type: Boolean,
      required: true,
      default: true,
    },

    emailNotifications: {
      // Purpose: toggle specifically for email notifications.
      // Validation: boolean.
      // Default: true.
      // Reason: lets users opt out of email while keeping in-app alerts.
      type: Boolean,
      required: true,
      default: true,
    },

    weeklyReport: {
      // Purpose: opt-in/out of the weekly progress-summary email.
      // Validation: boolean.
      // Default: true.
      // Reason: drives a planned scheduled-report job.
      type: Boolean,
      required: true,
      default: true,
    },

    /* ====================================================================
     * LEARNING
     * ==================================================================== */
    disciplineScore: {
      // Purpose: quantifies consistency of study habits (0-100).
      // Validation: bounded 0-100.
      // Default: 0.
      // Reason: feeds analytics dashboards and AI Mentor recommendations.
      type: Number,
      required: true,
      default: 0,
      min: [0, "Discipline score cannot be negative"],
      max: [100, "Discipline score cannot exceed 100"],
    },

    focusScore: {
      // Purpose: quantifies quality of focus during study sessions (0-100).
      // Validation: bounded 0-100.
      // Default: 0.
      // Reason: input to the Pomodoro and Analytics modules.
      type: Number,
      required: true,
      default: 0,
      min: [0, "Focus score cannot be negative"],
      max: [100, "Focus score cannot exceed 100"],
    },

    streak: {
      // Purpose: current consecutive-day study streak.
      // Validation: non-negative integer.
      // Default: 0.
      // Reason: core engagement metric shown on the dashboard and used
      // for streak-based leaderboard ranking.
      type: Number,
      required: true,
      default: 0,
      min: [0, "Streak cannot be negative"],
    },

    longestStreak: {
      // Purpose: highest streak value ever achieved.
      // Validation: non-negative integer.
      // Default: 0.
      // Reason: used for Achievements and all-time leaderboards.
      type: Number,
      required: true,
      default: 0,
      min: [0, "Longest streak cannot be negative"],
    },

    totalStudyMinutes: {
      // Purpose: lifetime cumulative study time.
      // Validation: non-negative.
      // Default: 0.
      // Reason: primary metric for Analytics and Leaderboards.
      type: Number,
      required: true,
      default: 0,
      min: [0, "Total study minutes cannot be negative"],
    },

    totalStudyDays: {
      // Purpose: lifetime cumulative distinct days studied.
      // Validation: non-negative.
      // Default: 0.
      // Reason: paired with streak for consistency analytics.
      type: Number,
      required: true,
      default: 0,
      min: [0, "Total study days cannot be negative"],
    },

    dailyGoalMinutes: {
      // Purpose: user-set daily study-time target.
      // Validation: non-negative.
      // Default: 30.
      // Reason: consumed by the Daily Goals module and progress-ring UI.
      type: Number,
      required: true,
      default: 30,
      min: [0, "Daily goal cannot be negative"],
    },

    weeklyGoalMinutes: {
      // Purpose: user-set weekly study-time target.
      // Validation: non-negative.
      // Default: 210 (30 min/day baseline).
      // Reason: consumed by the Weekly Goals module and weekly-report job.
      type: Number,
      required: true,
      default: 210,
      min: [0, "Weekly goal cannot be negative"],
    },

    /* ====================================================================
     * GAMIFICATION
     * ==================================================================== */
    xp: {
      // Purpose: experience points accumulated across all platform activity.
      // Validation: non-negative.
      // Default: 0.
      // Reason: drives the XP/leveling system.
      type: Number,
      required: true,
      default: 0,
      min: [0, "XP cannot be negative"],
    },

    level: {
      // Purpose: current gamification level derived from XP.
      // Validation: integer, minimum 1.
      // Default: 1.
      // Reason: displayed on profile/leaderboards; cached to avoid
      // recomputing from XP on every read.
      type: Number,
      required: true,
      default: 1,
      min: [1, "Level cannot be less than 1"],
    },

    coins: {
      // Purpose: in-app soft-currency balance.
      // Validation: non-negative.
      // Default: 0.
      // Reason: spendable currency for planned rewards/shop features.
      type: Number,
      required: true,
      default: 0,
      min: [0, "Coins cannot be negative"],
    },

    badges: {
      // Purpose: list of gamification badges earned by the user.
      // Validation: array of embedded badge sub-documents.
      // Default: empty array.
      // Reason: embedded for fast profile-page reads without a join.
      type: [badgeSchema],
      default: [],
    },

    achievementCount: {
      // Purpose: cached count of unlocked achievements.
      // Validation: non-negative integer.
      // Default: 0.
      // Reason: avoids counting a separate achievements collection on
      // every profile read.
      type: Number,
      required: true,
      default: 0,
      min: [0, "Achievement count cannot be negative"],
    },

    /* ====================================================================
     * AI
     * ==================================================================== */
    aiCredits: {
      // Purpose: remaining AI Mentor / AI Chat usage credits.
      // Validation: non-negative.
      // Default: 20 (free-tier starter allotment).
      // Reason: enforces usage limits/monetization for AI features.
      type: Number,
      required: true,
      default: 20,
      min: [0, "AI credits cannot be negative"],
    },

    aiRequestsToday: {
      // Purpose: rolling daily counter of AI requests, reset by a
      // scheduled job at day boundary (per-user timezone or UTC, per policy).
      // Validation: non-negative integer.
      // Default: 0.
      // Reason: enforces per-day rate limits independent of total credit balance.
      type: Number,
      required: true,
      default: 0,
      min: [0, "AI requests today cannot be negative"],
    },

    lastAiUsage: {
      // Purpose: timestamp of the most recent AI interaction.
      // Validation: Date.
      // Default: none.
      // Reason: drives daily-counter resets and AI usage analytics.
      type: Date,
    },

    /* ====================================================================
     * SUBSCRIPTION
     * ==================================================================== */
    plan: {
      // Purpose: current subscription tier.
      // Validation: enum-constrained, required.
      // Default: FREE.
      // Reason: gates access to premium features across the platform.
      type: String,
      enum: {
        values: Object.values(SubscriptionPlan),
        message: "Invalid subscription plan",
      },
      required: true,
      default: SubscriptionPlan.FREE,
    },

    planStatus: {
      // Purpose: lifecycle status of the subscription, mirroring
      // payment-provider webhook states.
      // Validation: enum-constrained, required.
      // Default: NONE.
      // Reason: distinguishes trialing/past-due/canceled states for
      // billing and access-gating logic.
      type: String,
      enum: {
        values: Object.values(SubscriptionStatus),
        message: "Invalid subscription status",
      },
      required: true,
      default: SubscriptionStatus.NONE,
    },

    subscriptionEndsAt: {
      // Purpose: expiry/renewal date of the current billing period.
      // Validation: Date; TTL-ready for a future expiry-sweep job.
      // Default: none.
      // Reason: used to gate premium access and trigger renewal/expiry jobs.
      type: Date,
    },

    /* ====================================================================
     * METADATA
     * ==================================================================== */
    deletedAt: {
      // Purpose: soft-delete timestamp; absence means the account is live.
      // Validation: Date.
      // Default: none.
      // Reason: preserves data for audit logs/analytics while excluding
      // the record from all active-user queries.
      type: Date,
      select: false,
    },
  },
  {
    // createdAt / updatedAt (Metadata) managed automatically by Mongoose.
    timestamps: true,

    collection: "users",

    versionKey: false,

    toJSON: {
      virtuals: true,
      transform: (_doc, ret: Record<string, unknown>) => {
        // Defense in depth: strip sensitive/internal fields even if a
        // query somehow bypassed `select: false` (e.g. explicit .select("+password")
        // used internally and the doc was serialized without re-filtering).
        delete ret.password;
        delete ret.providerId;
        delete ret.emailVerificationToken;
        delete ret.emailVerificationExpires;
        delete ret.passwordResetToken;
        delete ret.passwordResetExpires;
        delete ret.passwordChangedAt;
        delete ret.refreshTokenVersion;
        delete ret.deletedAt;
        return ret;
      },
    },

    toObject: {
      virtuals: true,
    },
  }
);

/* ============================================================================
 * INDEXES
 * ========================================================================== */

/** Login / email lookup: the single hottest query path in the system. */
userSchema.index({ email: 1 }, { unique: true });

/**
 * OAuth account linking lookup. Sparse because LOCAL accounts have no
 * providerId, and multiple such documents must not collide on `null`
 * under a non-sparse unique index.
 */
userSchema.index(
  { authProvider: 1, providerId: 1 },
  { unique: true, sparse: true }
);

/** RBAC / Admin Panel: filter users by role, sorted by recency. */
userSchema.index({ role: 1, createdAt: -1 });

/** Admin Panel: filter by account status (active/suspended) alongside role. */
userSchema.index({ isActive: 1, role: 1 });

/** Leaderboards: rank active users by current streak. */
userSchema.index({ streak: -1, isActive: 1 });

/** Leaderboards: rank active users by level/XP. */
userSchema.index({ level: -1, xp: -1 });

/** Dashboard/Analytics: aggregate study time, scoped to active users. */
userSchema.index({ totalStudyMinutes: -1, isActive: 1 });

/** Billing jobs: find subscriptions expiring/renewing soon, filtered by status. */
userSchema.index({ planStatus: 1, subscriptionEndsAt: 1 });

/** Scheduled job: reset per-user aiRequestsToday counters efficiently. */
userSchema.index({ lastAiUsage: 1 });

/**
 * Excludes soft-deleted users efficiently across the majority of
 * application queries, which filter on both flags together.
 */
userSchema.index({ deletedAt: 1, isActive: 1 });

export const UserModel: Model<IUserDocument> = model<IUserDocument>(
  "User",
  userSchema
);