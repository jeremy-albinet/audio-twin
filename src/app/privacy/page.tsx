import { Prose } from "@/components/Prose";
import { APP_NAME } from "@/lib/constants";

export const metadata = { title: `Privacy · ${APP_NAME}` };

// Plain-language draft. Have it reviewed before launch (PLAN.md §6).
export default function PrivacyPage() {
  return (
    <Prose title="Privacy Policy" updated="2 December 2026">
      <p>
        {APP_NAME} helps people who got the same &ldquo;audio twin&rdquo; in their Wrapped find each other. This page
        explains what we collect, why, and who can see it.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li>
          <strong>Your account:</strong> the ID and email from Google sign-in, used only to keep your data yours.
        </li>
        <li>
          <strong>Your twin card:</strong> what Wrapped told you about your twin (location, age, star sign, listening
          time, join date, shared artists, genre and song, and the card&rsquo;s language), plus the text we read from
          your screenshots. The screenshots themselves stay on your device.
        </li>
        <li>
          <strong>About you:</strong> your age and star sign (worked out from your birthday, which we don&rsquo;t
          keep), your city, when you joined Spotify and when you usually listen.
        </li>
        <li>
          <strong>Your contacts:</strong> the social handles you add, and your optional note.
        </li>
      </ul>
      <p>
        <strong>Your screenshots never leave your device.</strong> We read them in your browser and only send the text.
      </p>

      <h2>Who can see what</h2>
      <ul>
        <li>Nobody can browse or search other users.</li>
        <li>
          <strong>Closest users (optional, 18+):</strong> if you tap &ldquo;Match closest user&rdquo;, you&rsquo;re
          listed for other users who turned it on and whose Wrapped card you come close to. They see only your age, star
          sign and roughly how far you are from the place on their card. Never your music, city, name or contacts.
          Turn it off any time to leave every list.
        </li>
        <li>
          Your contacts and note are shown only to <strong>the people you match with</strong>: your twin, after a mutual
          match where you either turned on automatic reveal or tapped &ldquo;Yes&rdquo;, and a closest user, only if you
          both picked each other.
        </li>
        <li>Your match never sees your birthday, exact city, email or account details.</li>
        <li>We don&rsquo;t sell data, show ads, or share data with Spotify or anyone else.</li>
      </ul>

      <h2>Your consent and choices</h2>
      <p>
        We process your data because you ask us to find your match (your consent, which you give when you submit).
        Automatic reveal and closest users are off unless you turn them on. You can delete everything at any time in Settings: your account,
        twin card, contacts and matches are removed immediately.
      </p>

      <h2>Where it&rsquo;s stored</h2>
      <p>
        Data is stored with our database provider (Supabase) and the app is hosted on Vercel. Data is kept until you
        delete it or the service shuts down.
      </p>

      <h2>Reports</h2>
      <p>If you report a match, we keep the report and the match details so we can review it.</p>

      <h2>Contact</h2>
      <p>Questions or requests about your data: contact us using the details on this site.</p>
    </Prose>
  );
}
