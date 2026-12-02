import { Prose } from "@/components/Prose";
import { APP_NAME } from "@/lib/constants";

export const metadata = { title: `Terms · ${APP_NAME}` };

// Plain-language draft. Have it reviewed before launch.
export default function TermsPage() {
  return (
    <Prose title="Terms" updated="2 December 2026">
      <p>
        {APP_NAME} is a free fan project. It is not affiliated with, endorsed by or connected to Spotify. Spotify and
        Wrapped are trademarks of Spotify AB.
      </p>
      <h2>Using {APP_NAME}</h2>
      <ul>
        <li>You must be at least 13 years old.</li>
        <li>Only upload your own Wrapped screenshots and enter details that are true.</li>
        <li>Only add contact handles that belong to you.</li>
        <li>Don&rsquo;t use the app to find, follow or contact someone who doesn&rsquo;t want to be found.</li>
        <li>Be kind when you message your match. If it&rsquo;s not them, or they don&rsquo;t reply, move on.</li>
      </ul>
      <h2>Matches</h2>
      <p>
        Matching is a best guess based on what Wrapped shows. A match might not be your real twin, and your real twin
        might never sign up. We can&rsquo;t guarantee results.
      </p>
      <p>
        Closest users, marked &ldquo;Not Twin&rdquo;, are people who come close to your Wrapped card but are not your
        twin. The feature is optional and only for people 18 and over.
      </p>
      <h2>Safety</h2>
      <p>
        You decide who you talk to. Meet people from the internet carefully. Report anything wrong from your match page,
        and we may remove accounts that break these terms.
      </p>
      <h2>Changes</h2>
      <p>We may update these terms. If we make big changes, we&rsquo;ll show a notice in the app.</p>
    </Prose>
  );
}
