import { ArrowRight, FileText, Lightbulb, Smartphone } from "lucide-react";
import Link from "next/link";
import { Logo } from "@/components/ui/logo";

// Students and instructors both arrive here. The headline speaks to both; each button opens its
// portal, as before: signed in, you land there; signed out, the portal sends you to sign in and back.
export default function Home() {
  return (
    <div className="public-screen landing">
      <header className="landing-top">
        <div className="landing-top-inner">
          <Logo size={32} />
          <nav className="landing-top-links" aria-label="Sign in">
            <Link className="button ghost" href="/student">Student sign in</Link>
            <Link className="button secondary" href="/instructor">Instructor sign in</Link>
          </nav>
        </div>
      </header>

      <section className="landing-hero">
        <h1>Close the gap after every lecture.</h1>
        <p className="landing-lead">
          A short checkpoint after each lecture. Students see what to revisit. Instructors see where the class struggled.
        </p>
        <nav className="landing-ctas" aria-label="Choose your portal">
          <Link className="button primary large" href="/student">
            I&apos;m a student <ArrowRight size={17} aria-hidden />
          </Link>
          <Link className="button secondary large" href="/instructor">
            I&apos;m an instructor <ArrowRight size={17} aria-hidden />
          </Link>
        </nav>
      </section>

      <section className="landing-how" aria-labelledby="landing-how-title">
        <h2 id="landing-how-title">How a week works</h2>
        <ol className="landing-how-cols">
          <li>
            <span className="landing-how-icon" aria-hidden><FileText size={20} /></span>
            <h3>Draft from slides</h3>
            <p>Upload the lecture. AI drafts questions whose wrong options catch common misconceptions, and you choose what goes live.</p>
            <p className="landing-how-who">Instructors</p>
          </li>
          <li>
            <span className="landing-how-icon" aria-hidden><Smartphone size={20} /></span>
            <h3>Answer in the lecture</h3>
            <p>Students scan a QR code, answer one question at a time and say how sure they are.</p>
            <p className="landing-how-who">Students</p>
          </li>
          <li>
            <span className="landing-how-icon" aria-hidden><Lightbulb size={20} /></span>
            <h3>Read the insights</h3>
            <p>A class report shows where students struggled and why. Each student gets a review of what to revisit.</p>
            <p className="landing-how-who">Both</p>
          </li>
        </ol>
      </section>

      <footer className="landing-footer">EduCatalyst © 2026</footer>
    </div>
  );
}
