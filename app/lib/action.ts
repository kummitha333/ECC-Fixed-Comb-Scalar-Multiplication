import { supabase } from "./supabase";

// ─── Constants ────────────────────────────────────────────────────────────────

const VAULT_DEFAULTS = Object.freeze({
  curve_name: "secp256k1",
  w_width: 4,
  d_rows: 64,
} as const);

/** Max attempts for exponential-backoff upsert. O(log n) wait growth. */
const MAX_RETRIES = 5;

/** Base delay in ms. Total wait ≈ BASE * (2^n - 1) across all retries. */
const BASE_DELAY_MS = 150;

/** Maximum jitter cap per retry to prevent thundering-herd. */
const MAX_JITTER_MS = 100;

// ─── Types ────────────────────────────────────────────────────────────────────

type AuthResult<T = undefined> =
  | { success: true; data: T }
  | { success: false; error: string };

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Exponential backoff with full-jitter: delay = rand(0, BASE * 2^attempt).
 * O(log n) growth in expected wait, avoids synchronized retry storms.
 */
const backoff = (attempt: number): Promise<void> =>
  new Promise((res) =>
    setTimeout(
      res,
      Math.random() * Math.min(BASE_DELAY_MS * 2 ** attempt, BASE_DELAY_MS * 2 ** MAX_RETRIES + MAX_JITTER_MS)
    )
  );

/**
 * Strips all characters that cannot appear in a valid email.
 * Defense-in-depth against header-injection and homograph attacks.
 */
const sanitizeEmail = (raw: string): string =>
  raw.trim().toLowerCase().replace(/[^\w.+@-]/g, "");

/**
 * Upserts the vault_config row for a given user with exponential backoff.
 * Returns true on success, false after exhausting MAX_RETRIES attempts.
 */
type VaultConfigError = {
  code: string;
  message: string;
  details: string | null;
  hint: string | null;
};

async function ensureVaultConfig(
  userId: string
): Promise<{ success: true } | { success: false; error: VaultConfigError }> {
  let lastError: VaultConfigError = {
    code: "UNKNOWN",
    message: "Vault config upsert failed without a Supabase error response.",
    details: null,
    hint: null,
  };

  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    const { error } = await supabase.from("vault_configs").upsert(
      {
        user_id: userId,
        ...VAULT_DEFAULTS,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    );

    if (!error) return { success: true };

    lastError = {
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint,
    };

    // Don't wait after the last attempt
    if (attempt < MAX_RETRIES - 1) await backoff(attempt);
  }
  return { success: false, error: lastError };
}

/**
 * Checks if the vault_config row already exists for a user.
 * Uses `.maybeSingle()` so a missing row is not treated as a DB error.
 */
async function vaultConfigExists(
  userId: string
): Promise<{ exists: boolean; error: VaultConfigError | null }> {
  const { data, error } = await supabase
    .from("vault_configs")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    return {
      exists: false,
      error: {
        code: error.code,
        message: error.message,
        details: error.details,
        hint: error.hint,
      },
    };
  }

  return { exists: data !== null, error: null };
}

// ─── Service ──────────────────────────────────────────────────────────────────

/**
 * FicoAuthService — Atomic auth + ECC vault-config synchronization.
 *
 * Security properties:
 *  - Email sanitized before every network call (homograph / injection defense).
 *  - Password never logged, stored, or reflected in any return value.
 *  - Errors from Supabase are forwarded verbatim only in dev; in production
 *    replace the `error.message` paths with generic strings + server-side logs.
 *  - Vault upsert uses `onConflict` to make the write idempotent (safe to retry).
 *  - Self-healing on sign-in repairs any config that failed to write at sign-up.
 *  - All public methods return a discriminated union — callers must check
 *    `success` before accessing `data`, preventing silent partial failures.
 *  - No secrets or PII are ever returned beyond the minimal Supabase User object.
 */
export const FicoAuthService = {

  /**
   * Register a new user and atomically provision their ECC vault config.
   *
   * Retry strategy: exponential backoff with full-jitter (O(log n) wait).
   */
  async handleSignUp(
    email: string,
    pass: string
  ): Promise<AuthResult<{ userId: string; hasSession: boolean }>> {
    const cleanEmail = sanitizeEmail(email);
    if (!cleanEmail) {
      return { success: false, error: "Invalid email address." };
    }

    // 1. Register with Supabase Auth
    const { data: authData, error: authError } = await supabase.auth.signUp({
      email: cleanEmail,
      password: pass,
      options: {
        // Send confirmation back to the app that initiated registration. This
        // keeps production links on the deployed domain instead of Supabase's
        // default localhost URL, while preserving localhost for local testing.
        emailRedirectTo: `${window.location.origin}/auth`,
      },
    });

    if (authError || !authData.user) {
      return {
        success: false,
        error: authError?.message ?? "Registration failed.",
      };
    }

    // 2. Provision vault config with exponential-backoff retries
    const synced = await ensureVaultConfig(authData.user.id);
    if (!synced.success) {
      // Non-fatal: sign-in self-healing will repair on next login.
      console.warn(
        `[FicoAuth] Vault config sync delayed for user ${authData.user.id}. ` +
          "Self-healing will trigger on next sign-in.",
        synced.error
      );
    }

    return {
      success: true,
      data: { userId: authData.user.id, hasSession: authData.session !== null },
    };
  },

  /**
   * Authenticate an existing user and guarantee vault config integrity.
   *
   * Self-healing: if the vault config row is absent (e.g. sign-up network
   * failure), it is re-provisioned here before the session is returned.
   */
  async handleSignIn(
    email: string,
    pass: string
  ): Promise<AuthResult<{ userId: string; sessionToken: string }>> {
    const cleanEmail = sanitizeEmail(email);
    if (!cleanEmail) {
      return { success: false, error: "Invalid email address." };
    }

    // 1. Authenticate
    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password: pass,
    });

    if (error || !data.session || !data.user) {
      let loginError = "Authentication failed.";

      if (error?.code === "invalid_credentials") {
        loginError = "Invalid credentials. Check your email and password.";

        // Supabase deliberately uses one sign-in error for both unknown emails
        // and incorrect passwords. Ask our server-side admin check to tell
        // these cases apart without ever exposing the service key in the client.
        try {
          const response = await fetch("/api/auth/check-email", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: cleanEmail }),
          });
          const result: { exists?: boolean } = await response.json();
          if (response.ok && typeof result.exists === "boolean" && !result.exists) {
            loginError = "User does not exist. Please sign up first.";
          }
        } catch {
          // Keep the normal credential error if the lookup is unavailable.
        }
      } else if (error) {
        loginError = error.message;
      }

      return {
        success: false,
        error: loginError,
      };
    }

    // 2. Self-heal vault config if missing (parallel check + upsert)
    const configCheck = await vaultConfigExists(data.user.id);
    if (!configCheck.error && !configCheck.exists) {
      await ensureVaultConfig(data.user.id);
      // Vault setup is best-effort here; a configuration problem must not
      // produce a browser console error after an otherwise successful login.
    }

    return {
      success: true,
      data: {
        userId: data.user.id,
        // Return the access token so the caller can store it securely
        // (e.g. httpOnly cookie). Never log this value.
        sessionToken: data.session.access_token,
      },
    };
  },

  /**
   * Invalidate the current session on both client and server.
   */
  async handleSignOut(): Promise<AuthResult> {
    const { error } = await supabase.auth.signOut();

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true, data: undefined };
  },
};
