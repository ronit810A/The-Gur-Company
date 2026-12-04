
import { useEffect, useState } from "react";
import { BrowserRouter, Navigate, Routes, Route, useLocation, useNavigate } from "react-router-dom";

import "slick-carousel/slick/slick.css";
import "slick-carousel/slick/slick-theme.css";

import Header from "./Component/header";
import Footer from "./Component/footer";

import Home from "./Pages/home";
import Powder from "./Pages/powder";
import Products from "./Pages/products";
import ProductDetail from "./Pages/product-detail";
import GiftSets from "./Pages/gift-sets";
import FAQs from "./Pages/faqs";
import PrivacyPolicy from "./Pages/privacy-policy";
import Terms from "./Pages/terms";
import JaggeryBlock from "./Pages/jaggery-block";
import JaggerySyrup from "./Pages/jaggery-syrup";
import OurStory from "./Pages/our-story";
import Blogs from "./Pages/blogs";
import BlogStory from "./Pages/blog-story";
import Recipes from "./Pages/recipes";
import Reviews from "./Pages/reviews";
import Contact from "./Pages/contact";
import Wishlist from "./Pages/wishlist";
import Cart from "./Pages/cart";
import Checkout from "./Pages/checkout";
import Profile from "./Pages/profile";
import ProfileOrders from "./Pages/profile-orders";
import Signup from "./Pages/signup";
import Login from "./Pages/login";
import AdminDashboard from "./Pages/AdminDashboard";
import AdminLogin from "./Pages/AdminLogin";
import { readAuthResponse } from "./Component/AuthPageData/authApi";
import { setCurrentWishlistAccount } from "./Component/WishlistPageData/wishlistData";

import "./app.css";

const pageBodyClasses = {
  "/": "home-page",
  "/powder": "powder-page",
  "/products": "products-page",
  "/gift-sets": "gift-sets-page",
  "/faqs": "faqs-page",
  "/privacy-policy": "privacy-policy-page",
  "/terms": "terms-page",
  "/block": "jaggery-block-page",
  "/syrup": "jaggery-syrup-page",
  "/story": "our-story-page",
  "/blogs": "blogs-page",
  "/recipes": "recipes-page",
  "/reviews": "reviews-page",
  "/contact": "contact-page",
  "/wishlist": "wishlist-page",
  "/cart": "cart-page",
  "/checkout": "checkout-page",
  "/profile": "profile-page",
  "/signup": "login-signup-page",
  "/login": "login-signup-page",
  "/admin": "admin-page",
};

function SiteHeader({ user }) {
  const { pathname } = useLocation();
  return pathname.startsWith("/admin") ? null : <Header user={user} />;
}

function SiteFooter() {
  const { pathname } = useLocation();
  return pathname.startsWith("/admin") ? null : <Footer />;
}

function ProtectedAdminDashboard() {
  const [session, setSession] = useState({ loading: true, authenticated: false, email: "", error: "" });
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    fetch("/api/admin/session")
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Admin session could not be checked.");
        if (active) {
          setSession({
            loading: false,
            authenticated: result.authenticated,
            email: result.email || "",
            error: "",
          });
        }
      })
      .catch((error) => {
        if (active) setSession({ loading: false, authenticated: false, email: "", error: error.message });
      });

    return () => {
      active = false;
    };
  }, []);

  if (session.loading) {
    return <main className="admin-auth-loading" role="status">Checking super-admin session…</main>;
  }

  if (session.error) {
    return <main className="admin-auth-loading" role="alert">{session.error}</main>;
  }

  if (!session.authenticated) {
    return <Navigate to="/admin/login" replace state={{ from: location }} />;
  }

  return (
    <AdminDashboard
      userEmail={session.email}
      onLogout={() => navigate("/admin/login", { replace: true })}
    />
  );
}

function PageBodyClass() {
  const { pathname } = useLocation();

  useEffect(() => {
    const routePath = pathname === "/" ? "/" : pathname.replace(/\/+$/, "");
    const bodyClass = routePath.startsWith("/admin")
      ? "admin-page"
      : routePath.startsWith("/products/")
      ? "product-detail-page"
      : routePath.startsWith("/blogs/")
      ? "blog-story-page"
      : pageBodyClasses[routePath] || "not-found-page";
    document.body.classList.add(bodyClass);

    return () => document.body.classList.remove(bodyClass);
  }, [pathname]);

  return null;
}

function App() {
  const [authState, setAuthState] = useState({ loading: true, user: null, error: "" });

  useEffect(() => {
    setCurrentWishlistAccount(authState.user?.id);
  }, [authState.user?.id]);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/session")
      .then(async (response) => {
        const result = await readAuthResponse(response);
        if (!response.ok) throw new Error(result.error || "Your account session could not be checked.");
        if (active) {
          setAuthState({ loading: false, user: result.user, error: "" });
        }
      })
      .catch((error) => {
        if (active) setAuthState({ loading: false, user: null, error: error.message });
      });

    return () => {
      active = false;
    };
  }, []);

  const handleAuthenticated = (user) => {
    setAuthState({ loading: false, user, error: "" });
  };

  const handleLogout = async () => {
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      const result = await readAuthResponse(response);
      if (!response.ok) throw new Error(result.error || "Could not log out.");
      setAuthState({ loading: false, user: null, error: "" });
    } catch (error) {
      setAuthState((current) => ({ ...current, error: error.message }));
    }
  };

  const accountLoading = <main className="auth-page" role="status">Checking your account…</main>;

  return (
    <BrowserRouter>
      <PageBodyClass />
      <SiteHeader user={authState.user} />
      {authState.error && <p className="app-auth-error" role="alert">{authState.error}</p>}

      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/powder" element={<Powder />} />
        <Route path="/products" element={<Products user={authState.user} />} />
        <Route path="/products/:id" element={<ProductDetail user={authState.user} />} />
        <Route path="/gift-sets" element={<GiftSets />} />
        <Route path="/faqs" element={<FAQs />} />
        <Route path="/privacy-policy" element={<PrivacyPolicy />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="/block" element={<JaggeryBlock />} />
        <Route path="/syrup" element={<JaggerySyrup />} />
        <Route path="/story" element={<OurStory />} />
        <Route path="/blogs" element={<Blogs />} />
        <Route path="/blogs/:slug" element={<BlogStory />} />
        <Route path="/recipes" element={<Recipes />} />
        <Route path="/reviews" element={<Reviews />} />
        <Route path="/contact" element={<Contact />} />
        <Route
          path="/wishlist"
          element={
            authState.loading
              ? accountLoading
              : authState.user
              ? <Wishlist user={authState.user} />
              : <Navigate to="/login" replace state={{ from: "/wishlist" }} />
          }
        />
        <Route
          path="/cart"
          element={
            authState.loading
              ? accountLoading
              : authState.user
              ? <Cart />
              : <Navigate to="/login" replace state={{ from: "/cart" }} />
          }
        />
        <Route
          path="/checkout"
          element={
            authState.loading
              ? accountLoading
              : authState.user
              ? <Checkout />
              : <Navigate to="/login" replace state={{ from: "/checkout" }} />
          }
        />
        <Route
          path="/checkout/success"
          element={
            authState.loading
              ? accountLoading
              : authState.user
              ? <Checkout />
              : <Navigate to="/login" replace state={{ from: "/checkout/success" }} />
          }
        />
        <Route
          path="/profile"
          element={
            authState.loading
              ? accountLoading
              : authState.user
              ? <Profile onLogout={handleLogout} />
              : <Navigate to="/signup" replace />
          }
        />
        <Route
          path="/profile/orders"
          element={
            authState.loading
              ? accountLoading
              : authState.user
              ? <ProfileOrders />
              : <Navigate to="/login" replace state={{ from: "/profile/orders" }} />
          }
        />
        <Route
          path="/signup"
          element={
            authState.loading
              ? accountLoading
              : authState.user
              ? <Navigate to="/profile" replace />
              : <Signup onAuthenticated={handleAuthenticated} />
          }
        />
        <Route
          path="/login"
          element={
            authState.loading
              ? accountLoading
              : authState.user
              ? <Navigate to="/profile" replace />
              : <Login onAuthenticated={handleAuthenticated} />
          }
        />
        <Route path="/admin/login" element={<AdminLogin />} />
        <Route path="/admin" element={<ProtectedAdminDashboard />} />
      </Routes>

      <SiteFooter />
    </BrowserRouter>
  );
}

export default App;
