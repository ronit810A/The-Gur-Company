import { Link } from "react-router-dom";
import "../Css/privacy-policy.css";

function PrivacyPolicy() {
  return (
    <main className="privacy-policy-page">
      <section className="privacy-policy-hero">
        <div className="container">
          <p className="privacy-policy-eyebrow">YOUR PRIVACY MATTERS</p>
          <h1>Privacy Policy</h1>
          <p>
            This page explains the information the current Gur Company website
            stores and how it is used.
          </p>
        </div>
      </section>

      <section className="privacy-policy-content">
        <div className="container">
          <p className="privacy-policy-intro">
            This policy reflects the features currently implemented on this
            website. It may change if the site’s features or data practices change.
          </p>

          <section className="privacy-policy-section">
            <h2>Account information</h2>
            <p>
              When you create an account, your name, email address, and profile
              details are stored in the site’s MongoDB database. Passwords are
              stored as salted hashes and are not saved as plain text.
            </p>
            <p>
              Cart and wishlist items are stored in your browser’s local storage
              on the device you use to visit the site.
            </p>
          </section>

          <section className="privacy-policy-section">
            <h2>Contact form</h2>
            <p>
              When you submit the contact form, your name, email address, and
              message are sent to EmailJS to deliver the enquiry to our configured
              inbox. EmailJS processes this information to provide that service.
            </p>
          </section>

          <section className="privacy-policy-section">
            <h2>Cookies and site services</h2>
            <p>
              Admin and customer sign-in use HttpOnly, SameSite=Strict session
              cookies. Admin sessions expire after eight hours; customer
              sessions expire after 30 days. Cookies are marked Secure on HTTPS.
            </p>
            <p>
              Product pages request the active product catalogue from this site’s
              API, which reads product and account data from MongoDB. The site
              also loads font files from Google Fonts.
            </p>
          </section>

          <section className="privacy-policy-section">
            <h2>Your choices</h2>
            <p>
              You can remove cart and wishlist data by clearing this site’s local
              storage in your browser. To ask about account data, contact us at
              the email address below.
            </p>
            <p>
              For privacy questions, contact us at{" "}
              <a href="mailto:ronit810a@gmail.com">ronit810a@gmail.com</a>.
            </p>
          </section>

          <Link className="privacy-policy-back" to="/">
            Back to home
          </Link>
        </div>
      </section>
    </main>
  );
}

export default PrivacyPolicy;
