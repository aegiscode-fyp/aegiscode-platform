import type { Metadata } from "next";
import Link from "next/link";

import { ContactLink, LegalPage } from "@/components/layout/legal-page";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "What the AegisCode platform collects, why, and your choices.",
};

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      intro={
        <p>
          AegisCode is a final-year university project that helps development teams find and track
          security vulnerabilities in their JavaScript applications. This policy explains what the
          AegisCode platform (this website, its dashboard and its API) collects, why, and the choices
          you have.
        </p>
      }
    >
      <h2>The short version</h2>
      <ul>
        <li>
          <strong>Your source code never reaches us.</strong> The scanners run on your own machine or
          CI runner. The platform only receives facts about each finding (what it is, how severe it
          is and where it is), and it rejects any submission that contains anything more.
        </li>
        <li>We collect only what is needed to run your account and your team&apos;s dashboard.</li>
        <li>We do not sell data, show ads, or use analytics or tracking cookies.</li>
      </ul>

      <h2>What we collect</h2>
      <h3>Your account</h3>
      <ul>
        <li>Your name and email address, and whether the email address has been verified.</li>
        <li>
          Your password, stored only as a one-way Argon2 hash. Nobody, including us, can read it.
        </li>
      </ul>
      <h3>Google sign-in (if you choose it)</h3>
      <p>
        Google shares your name, email address, profile picture and a stable Google account ID. We
        request only the <code>openid</code>, <code>email</code> and <code>profile</code> permissions.
        We never receive your Google password and have no access to your Gmail, Drive, contacts or
        any other Google data.
      </p>
      <h3>GitHub sign-in (if you choose it)</h3>
      <p>
        GitHub shares your name, username, profile picture, numeric GitHub account ID and your
        primary email address with whether GitHub has verified it. We request only the{" "}
        <code>read:user</code> and <code>user:email</code> permissions: no access to your
        repositories, code, organizations or anything else. The temporary GitHub token is used
        once, at sign-in, to read these details and is never stored.
      </p>
      <h3>Your team&apos;s workspace</h3>
      <ul>
        <li>Organizations and projects you create, their members and roles.</li>
        <li>Invitations: the invited email address, the role offered and who sent it.</li>
        <li>Project API keys, stored only as a hash. The key itself is shown to you once.</li>
      </ul>
      <h3>Scan results</h3>
      <p>
        For each finding: a one-way fingerprint, the vulnerability type, severity, CWE identifier,
        OWASP Top 10 categories, the ids of the scanner rules that found it, which scan engines
        reported it and an optional confidence score, with timestamps. Its location: the file path
        relative to the project folder and the line number (or, if the scanner&apos;s strict mode
        is on, a one-way hash of the path instead), and for tests of a running application the
        endpoint path and parameter name, without any values.
      </p>
      <p>
        For each scan: start and end time, where it came from (for example CLI or CI), whether it
        covered the whole project, the engines used, the scanner version and, optionally, the git
        commit id. Triage done in the dashboard (status changes, with an optional note) is recorded
        with who made it and when.
      </p>
      <p>
        Never included: source code, code snippets, string values, secrets, query strings, request or
        response data, or the scanner&apos;s messages. The platform refuses any submission that
        contains fields beyond those listed above.
      </p>
      <h3>Security records</h3>
      <ul>
        <li>
          For each signed-in browser: its IP address, browser name (user agent) and when it signed in
          and last refreshed its session.
        </li>
        <li>
          Counters that limit repeated attempts (for example sign-in tries). They store a hash of the
          IP address or email, never the value itself, and delete themselves within hours.
        </li>
      </ul>

      <h2>How we use it</h2>
      <ul>
        <li>
          To run the service: sign you in, show your organizations, projects and findings, and map
          findings to the OWASP Top 10.
        </li>
        <li>
          To protect accounts: detect stolen sessions, slow down password guessing and tell you when
          your password changes.
        </li>
        <li>
          To send service emails only: email verification, password reset, invitations from your
          team and password-change notices. No newsletters or marketing.
        </li>
      </ul>
      <p>
        Data received from Google is used only to sign you in and to show your name and picture in
        the dashboard. AegisCode&apos;s use and transfer of information received from Google APIs
        adheres to the{" "}
        <a href="https://developers.google.com/terms/api-services-user-data-policy" rel="noreferrer">
          Google API Services User Data Policy
        </a>
        , including the Limited Use requirements.
      </p>

      <h2>Cookies</h2>
      <p>
        We use only cookies that the service cannot work without: your session (HttpOnly, not readable
        by scripts), a security token against cross-site request forgery, a flag that tells pages
        whether you are signed in, a short-lived cookie during Google or GitHub sign-in, and a cookie that
        remembers whether the sidebar is open. Your light/dark theme choice is kept in your
        browser&apos;s local storage. There are no analytics or advertising cookies.
      </p>

      <h2>Who else handles data</h2>
      <ul>
        <li>
          <strong>Google</strong>, only if you sign in with Google.
        </li>
        <li>
          <strong>GitHub</strong>, only if you sign in with GitHub.
        </li>
        <li>
          <strong>An email delivery provider</strong>, which sends the service emails listed above.
        </li>
        <li>
          <strong>Our hosting provider</strong>, which runs the servers and database.
        </li>
      </ul>
      <p>
        We share data with nobody else, unless the law requires it. Inside an organization, members
        can see each other&apos;s name, email address, picture and verification status, and the
        organization&apos;s projects and findings. Admins also see pending invitations.
      </p>

      <h2>How long we keep it</h2>
      <ul>
        <li>Account and workspace data: as long as your account or the organization exists.</li>
        <li>Sessions: deleted automatically when they expire (at most 7 days after last use).</li>
        <li>
          Emailed links: they expire after 30 minutes (password reset), 24 hours (verification) or 7
          days (invitations) and are then deleted automatically.
        </li>
        <li>Attempt counters: deleted automatically within hours.</li>
      </ul>

      <h2>Security</h2>
      <p>
        All traffic is encrypted with HTTPS. Passwords, API keys and emailed links are stored only as
        hashes; session cookies cannot be read by scripts; every change is protected against
        cross-site request forgery; and each organization&apos;s data is only visible to its members.
        No system is perfectly secure, but if a breach affects your data, we will tell you.
      </p>

      <h2>Your choices and rights</h2>
      <ul>
        <li>
          You can change your name and password, and link or unlink GitHub and Google, under{" "}
          <Link href="/account">Account</Link>.
        </li>
        <li>
          You can ask us for a copy of your data, to correct it, or to delete your account and its
          data. Email <ContactLink /> from the address of your account; we act within 30 days.
        </li>
        <li>
          You can remove AegisCode&apos;s access to your Google account at any time in your{" "}
          <a href="https://myaccount.google.com/connections" rel="noreferrer">
            Google account settings
          </a>
          , and to your GitHub account under{" "}
          <a href="https://github.com/settings/applications" rel="noreferrer">
            GitHub → Settings → Applications
          </a>
          .
        </li>
      </ul>

      <h2>Children</h2>
      <p>AegisCode is meant for developers and is not intended for anyone under 16.</p>

      <h2>Changes to this policy</h2>
      <p>
        When this policy changes, we update the date at the top. If a change affects how your data is
        used, we will tell you by email or in the dashboard before it takes effect.
      </p>

      <h2>Contact</h2>
      <p>
        Questions or requests about your data: <ContactLink />. See also our{" "}
        <Link href="/terms">Terms of Service</Link>.
      </p>
    </LegalPage>
  );
}
