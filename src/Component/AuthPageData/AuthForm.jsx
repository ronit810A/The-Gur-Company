import { useState } from "react";
import { ArrowRight, Eye, EyeOff, LockKeyhole, UserRound } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { readAuthResponse } from "./authApi";

function AuthForm({ mode, onAuthenticated }) {
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const isSignup = mode === "signup";
  const navigate = useNavigate();
  const location = useLocation();

  const handleSubmit = async (event) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const email = String(formData.get("email")).trim();
    const password = String(formData.get("password"));
    setError("");
    setSubmitting(true);

    try {
      if (isSignup) {
        const confirmPassword = String(formData.get("confirmPassword"));

        if (password !== confirmPassword) {
          throw new Error("Your passwords do not match.");
        }
      }

      const response = await fetch(`/api/auth/${isSignup ? "signup" : "login"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(isSignup
          ? {
            name: String(formData.get("name")).trim(),
            email,
            password,
          }
          : { email, password }),
      });
      const result = await readAuthResponse(response);
      if (!response.ok) throw new Error(result.error || "Your account request could not be completed.");

      onAuthenticated(result.user);
      const returnPath = location.state?.from;
      const destination =
        !isSignup && ["/cart", "/wishlist"].includes(returnPath)
          ? returnPath
          : "/profile";
      navigate(destination, { replace: true });
    } catch (submitError) {
      setError(submitError.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="auth-page">
      <section className="auth-panel">
        <div className="auth-intro heading">
          <span className="auth-icon"><UserRound size={25} /></span>
          <h6 className="auth-eyebrow">THE GUR COMPANY</h6>
          <h1>{isSignup ? "Create your account." : "Welcome back."}</h1>
          <p>
            {isSignup
              ? "Save your details and keep your favourites close."
              : "Sign in to find your profile, wishlist and cart."}
          </p>
        </div>

        <form className="auth-form" onSubmit={handleSubmit}>
          {isSignup && (
            <>
              <label htmlFor="auth-name">Full name</label>
              <input
                id="auth-name"
                name="name"
                type="text"
                autoComplete="name"
                placeholder="Your name"
                maxLength={100}
                required
              />
            </>
          )}

          <label htmlFor="auth-email">Email address</label>
          <input
            id="auth-email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            maxLength={254}
            required
          />

          <label htmlFor="auth-password">Password</label>
          <div className="auth-password-field">
            <LockKeyhole size={17} aria-hidden="true" />
            <input
              id="auth-password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete={isSignup ? "new-password" : "current-password"}
              placeholder="At least 8 characters"
              minLength={8}
              maxLength={1024}
              required
            />
            <button
              type="button"
              className="auth-password-toggle"
              onClick={() => setShowPassword((visible) => !visible)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
            >
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>

          {isSignup && (
            <>
              <label htmlFor="auth-confirm-password">Confirm password</label>
              <div className="auth-password-field">
                <LockKeyhole size={17} aria-hidden="true" />
                <input
                  id="auth-confirm-password"
                  name="confirmPassword"
                  type={showConfirmPassword ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="Enter your password again"
                  minLength={8}
                  required
                />
                <button
                  type="button"
                  className="auth-password-toggle"
                  onClick={() => setShowConfirmPassword((visible) => !visible)}
                  aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                  aria-pressed={showConfirmPassword}
                >
                  {showConfirmPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </>
          )}

          <p className="auth-demo-note">
            Your account is stored securely. Passwords are never saved as plain text.
          </p>

          {error && <p className="auth-error" role="alert">{error}</p>}

          <button className="auth-submit" type="submit" disabled={submitting}>
            {submitting ? "Please wait…" : isSignup ? "Sign up" : "Log in"} <ArrowRight size={17} />
          </button>

          <p className="auth-switch">
            {isSignup ? "Already have a profile?" : "New to The Gur Company?"}{" "}
            <Link to={isSignup ? "/login" : "/signup"}>
              {isSignup ? "Log in" : "Sign up"}
            </Link>
          </p>
        </form>
      </section>
    </main>
  );
}

export default AuthForm;
