"use client";

import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Shield,
  Lock,
  Mail,
  ArrowRight,
  Fingerprint,
  Eye,
  EyeOff,
} from "lucide-react";
import { FicoAuthService } from "@/app/lib/action";
import { FicoUltraLoader } from "@/app/components/ui/Loader";
import { useRouter } from "next/navigation";

export default function AuthPortal() {
  const [isLogin, setIsLogin] = useState(true);
  const [loading, setLoading] = useState(false);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [error, setError] = useState("");
  const [confirmationPending, setConfirmationPending] = useState(false);
  const [confirmationEmail, setConfirmationEmail] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const router = useRouter();

  const passwordRegex =
    /^(?=.*[A-Za-z])(?=.*\d)(?=.*[@$!%*#?&^()[\]{}\-_=+<>.,]).{8,}$/;

  const isStrongPassword = passwordRegex.test(password);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    // Email validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      setError("Invalid email format.");
      return;
    }

    // Strong password validation for SignUp
    if (!isLogin) {
      if (!isStrongPassword) {
        setError(
          "Password must be 8+ characters and include letters, numbers & special symbols."
        );
        return;
      }

      if (password !== confirmPassword) {
        setError("Passwords do not match.");
        return;
      }
    }

    setLoading(true);

    try {
      const res = isLogin
        ? await FicoAuthService.handleSignIn(email, password)
        : await FicoAuthService.handleSignUp(email, password);

      if (res.success) {
        if (!isLogin && "hasSession" in res.data && !res.data.hasSession) {
          setConfirmationEmail(email.trim());
          setConfirmationPending(true);
          setLoading(false);
          return;
        }
        setTimeout(() => {
          router.push("/dashboard");
          router.refresh();
        }, 1000);
      } else {
        setError(res.error || "Access Denied: Invalid Credentials");
        setLoading(false);
      }
    } catch (err) {
      setError("System Exception: Connection Interrupted");
      setLoading(false);
    }
  };

  const getPasswordStrength = () => {
    if (password.length === 0) return "";
    if (!isStrongPassword) return "Weak";
    if (password.length >= 12) return "Strong";
    return "Medium";
  };

  const strength = getPasswordStrength();

  return (
    <div className="min-h-screen bg-[#F8FAFF] flex flex-col items-center justify-center p-6 selection:bg-blue-600 selection:text-white">
      <AnimatePresence>
        {loading && <FicoUltraLoader key="loader" />}
      </AnimatePresence>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-[1100px] grid lg:grid-cols-2 bg-white rounded-[4rem] shadow-[0_40px_100px_-20px_rgba(37,99,235,0.15)] border border-slate-100 overflow-hidden min-h-[680px]"
      >
        {/* LEFT PANEL */}
        <div className="bg-slate-950 p-16 text-white relative hidden lg:flex flex-col justify-between overflow-hidden">
          <div className="absolute top-0 right-0 w-full h-full bg-blue-600/10 blur-[120px] rounded-full translate-x-1/2 -translate-y-1/2" />

          <div className="relative z-10">
            <div className="flex items-center gap-2 font-black text-3xl tracking-tighter mb-16">
              <div className="bg-blue-600 p-2 rounded-xl shadow-lg">
                <Shield size={24} />
              </div>
              FiCO
            </div>

            <h2 className="text-6xl font-black tracking-tighter leading-[0.9] mb-8">
              ECC <br />
              <span className="text-blue-600 font-serif italic">
                Vault.
              </span>
            </h2>
            <p className="text-slate-400 text-lg font-medium leading-relaxed max-w-sm">
              Secured via Fixed-Comb ECC. Sub-10ms key encapsulation for mission-critical documents.
            </p>
          </div>
        </div>

        {/* RIGHT PANEL */}
        <div className="p-12 md:p-24 flex flex-col justify-center">
          {confirmationPending ? (
            <div className="text-center">
              <div className="mx-auto mb-8 flex h-20 w-20 items-center justify-center rounded-3xl bg-blue-50 text-blue-600">
                <Mail size={36} />
              </div>
              <h1 className="mb-4 text-4xl font-black tracking-tighter text-slate-900">
                Check your email
              </h1>
              <p className="mb-3 font-medium leading-relaxed text-slate-500">
                We sent an approval link to
              </p>
              <p className="mb-8 break-all font-bold text-slate-900">{confirmationEmail}</p>
              <p className="mb-10 text-sm leading-relaxed text-slate-500">
                Open the email and approve your account. After approval, come back here and sign in.
              </p>
              <button
                type="button"
                onClick={() => {
                  setConfirmationPending(false);
                  setIsLogin(true);
                  setPassword("");
                  setConfirmPassword("");
                }}
                className="w-full rounded-3xl bg-blue-600 py-5 text-lg font-black text-white shadow-xl shadow-blue-500/20 transition-all hover:bg-blue-700"
              >
                Return to sign in
              </button>
            </div>
          ) : (
            <>
          <div className="mb-12">
            <h1 className="text-5xl font-black text-slate-900 tracking-tighter mb-3">
              {isLogin ? "Sign In" : "Sign Up"}
            </h1>
            <p className="text-slate-400 font-medium">
              {isLogin
                ? "Synchronize with existing node."
                : "Register new encryption scalar."}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* EMAIL */}
            <div className="space-y-2">
              <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-4">
                Email Address
              </label>
              <div className="relative">
                <Mail
                  className="absolute left-6 top-1/2 -translate-y-1/2 text-slate-400"
                  size={18}
                />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@engine.fico"
                  className="w-full bg-slate-50 border-2 border-slate-50 rounded-2xl py-4 pl-16 pr-8 font-bold text-slate-900 outline-none focus:bg-white focus:border-blue-600 transition-all shadow-inner"
                />
              </div>
            </div>

            {/* PASSWORD */}
            <div className="space-y-2">
              <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-4">
                Password
              </label>
              <div className="relative">
                <Lock
                  className="absolute left-6 top-1/2 -translate-y-1/2 text-slate-400"
                  size={18}
                />
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className={`w-full rounded-2xl py-4 pl-16 pr-16 font-bold outline-none transition-all shadow-inner ${
                    password.length === 0
                      ? "bg-slate-50 border-2 border-slate-50"
                      : isStrongPassword
                      ? "bg-white border-2 border-green-500"
                      : "bg-white border-2 border-red-500"
                  }`}
                />

                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-6 top-1/2 -translate-y-1/2 text-slate-400"
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>

              {!isLogin && (
                <>
                  <p className="text-xs text-slate-400 ml-4">
                    Must contain 8+ characters, 1 letter, 1 number & 1 special symbol.
                  </p>

                  {password.length > 0 && (
                    <p
                      className={`text-xs ml-4 font-bold ${
                        strength === "Strong"
                          ? "text-green-600"
                          : strength === "Medium"
                          ? "text-yellow-500"
                          : "text-red-500"
                      }`}
                    >
                      Strength: {strength}
                    </p>
                  )}
                </>
              )}
            </div>

            {/* CONFIRM PASSWORD (SignUp only) */}
            {!isLogin && (
              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-4">
                  Confirm Password
                </label>
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full bg-slate-50 border-2 border-slate-50 rounded-2xl py-4 px-6 font-bold text-slate-900 outline-none focus:bg-white focus:border-blue-600 transition-all shadow-inner"
                />
              </div>
            )}

            {/* ERROR */}
            {error && (
              <div className="text-red-500 text-[12px] font-bold px-4 py-3 bg-red-50 rounded-xl border border-red-100">
                {error}
              </div>
            )}

            {/* SUBMIT */}
            <button
              type="submit"
              className="w-full bg-blue-600 text-white py-5 rounded-3xl font-black text-lg shadow-xl shadow-blue-500/20 hover:bg-blue-700 transition-all flex items-center justify-center gap-3 active:scale-[0.98]"
            >
              {isLogin ? "Authorize Session" : "Create Account"}
              <ArrowRight size={20} />
            </button>
          </form>

          {/* TOGGLE */}
          <div className="mt-10 border-t border-slate-100 pt-8">
            <button
              onClick={() => {
                setIsLogin(!isLogin);
                setError("");
              }}
              className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] hover:text-blue-600 transition-colors flex items-center justify-center gap-2 mx-auto"
            >
              <Fingerprint size={16} />
              {isLogin
                ? "New to the engine? Sign Up"
                : "Existing node? Sign In"}
            </button>
          </div>
            </>
          )}
        </div>
      </motion.div>
    </div>
  );
}
