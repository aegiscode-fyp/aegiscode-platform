import type { Metadata } from "next";
import Link from "next/link";

import { ContactLink, LegalPage } from "@/components/layout/legal-page";

export const metadata: Metadata = {
  title: "Terms of Service",
  description: "The rules for using the AegisCode platform.",
};

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of Service"
      intro={
        <p>
          These terms apply to the AegisCode platform: this website, its dashboard and its API.
          AegisCode is a final-year university project, offered free of charge. By creating an
          account or using the platform, you agree to these terms and to our{" "}
          <Link href="/privacy" className="text-primary underline-offset-4 hover:underline">
            Privacy Policy
          </Link>
          .
        </p>
      }
    >
      <h2>1. Your account</h2>
      <ul>
        <li>Give accurate information and keep your password and API keys secret.</li>
        <li>You are responsible for what happens under your account and your project keys.</li>
        <li>One account per person. You must be at least 16 years old.</li>
        <li>
          Tell us at <ContactLink /> if you think someone else has used your account.
        </li>
      </ul>

      <h2>2. Only test what you are allowed to test</h2>
      <p>
        AegisCode&apos;s scanners can send real attack traffic to running applications (dynamic
        testing). <strong>Scan only applications that you own or that you have written permission to
        test.</strong> Scanning other people&apos;s systems without permission may be illegal, and
        you are fully responsible for the targets you choose.
      </p>

      <h2>3. Acceptable use</h2>
      <p>You agree not to:</p>
      <ul>
        <li>
          try to access data of organizations you do not belong to, or get around the roles and
          limits of the platform;
        </li>
        <li>overload, attack or probe the platform itself;</li>
        <li>use invitations or any other feature to send unwanted messages;</li>
        <li>publish project API keys or share your account;</li>
        <li>use the platform for anything unlawful.</li>
      </ul>
      <p>
        Found a security problem in AegisCode itself? Please report it privately to{" "}
        <ContactLink /> instead of testing it on the live service.
      </p>

      <h2>4. Your data</h2>
      <p>
        You keep all rights to the data you and your team put into AegisCode. You allow us to store
        and process it only to provide the service to you, as described in the{" "}
        <Link href="/privacy">Privacy Policy</Link>.
      </p>

      <h2>5. Organizations and roles</h2>
      <p>
        Organization admins decide who joins, which role each member gets, and who holds project
        keys. Admins are responsible for keeping that list up to date, for example removing people
        who leave the team.
      </p>

      <h2>6. Scan results are not a guarantee</h2>
      <p>
        Automated scanning finds many problems but not all of them, and it can report issues that
        are not real. AegisCode&apos;s results help you improve security; they do not prove that an
        application is secure and do not replace a professional security review.
      </p>

      <h2>7. Availability and changes</h2>
      <p>
        As a student project, AegisCode is provided without any promise of availability. We may
        change features, pause the service or end it. If we plan to shut it down, we will tell
        account holders in advance where we can, so you can export what you need.
      </p>

      <h2>8. Ending your use</h2>
      <p>
        You can stop using AegisCode at any time and ask us to delete your account at{" "}
        <ContactLink />. We may suspend or close accounts that break these terms, especially rule 2
        or 3.
      </p>

      <h2>9. No warranty and limited liability</h2>
      <p>
        AegisCode is provided &ldquo;as is&rdquo;, without warranties of any kind. To the fullest
        extent the law allows, the AegisCode team is not liable for any indirect or consequential
        loss, lost data or lost profits arising from use of the platform, or for security incidents
        in applications you scan.
      </p>

      <h2>10. Changes to these terms</h2>
      <p>
        When these terms change, we update the date at the top and, for important changes, notify
        you by email or in the dashboard. Continuing to use AegisCode after a change means you accept
        the new terms.
      </p>

      <h2>11. Contact</h2>
      <p>
        Questions about these terms: <ContactLink />.
      </p>
    </LegalPage>
  );
}
