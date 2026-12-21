import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { supabase } from "../supabaseClient";
import SEO from "../components/SEO";
import { evolve_yellow_logo } from "../assets/images/Nav";
import { ProfileCard } from "../components/platform/NetworkView";
import { roleLines } from "../components/platform/ui";
import "../components/platform/platform.css";
import "../components/platform/desktop.css";

/**
 * /p/:username: a designer's published profile, the same card they see on
 * their Network tab. Shown to hiring teams and to anyone they send the link
 * to. Only people in the talent pool who chose "Publish profile" have one
 * (public.published_profile(), talent_pool_self_join_public_profile.sql).
 * The AI profile will join this page later.
 */
export default function PublishedProfile() {
  const { username } = useParams();
  const [person, setPerson] = useState(undefined); // undefined = loading, null = not found
  const wide = useWide();

  useEffect(() => {
    let alive = true;
    supabase.rpc("published_profile", { p_username: username }).then(({ data, error }) => {
      if (error) console.warn("published_profile:", error.message);
      if (alive) setPerson(Array.isArray(data) && data.length ? data[0] : null);
    });
    return () => {
      alive = false;
    };
  }, [username]);

  const name = person?.name || "evolve designer";
  return (
    <div className={`evx evx-public${wide ? " evd" : ""}`}>
      <SEO
        title={person ? `${name} · evolve` : "Designer profile · evolve"}
        description={person?.headline || "A designer in evolve’s talent pool."}
        path={`/p/${username}`}
        {...(person?.avatar_url ? { image: person.avatar_url } : {})}
      />
      <header className="evx-public-top">
        <Link to="/" aria-label="evolve home">
          <img src={evolve_yellow_logo} alt="evolve" />
        </Link>
        <span>Talent pool</span>
      </header>

      <main className="evx-public-main">
        {person === undefined ? (
          <div className="evx-spin" />
        ) : person === null ? (
          <div className="evx-net-empty">
            <h3>This profile isn’t public</h3>
            <p>The link may be wrong, or the designer has unpublished their profile.</p>
          </div>
        ) : (
          <ProfileCard
            person={person}
            role={roleLines(person).join(" · ") || "Designer"}
            headline={person.headline}
            skills={person.skills}
            links={{ portfolio: person.portfolio, resume: person.resume }}
            footer={
              <p className="evx-public-note">
                In evolve’s talent pool.{" "}
                <Link to="/signin" data-cta="public_profile_join">
                  Build your own design space
                </Link>
              </p>
            }
          />
        )}
      </main>
    </div>
  );
}

function useWide() {
  const q = "(min-width: 768px)";
  const [wide, setWide] = useState(() => typeof window !== "undefined" && window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setWide(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return wide;
}
