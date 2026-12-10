import { Fragment, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import gsap from "gsap";
import SEO from "../components/SEO";
import { marquee_vector_2 } from "../assets/images/Nav";
import { earnWithEvolve as COPY } from "../content";
import { renderWithBreaks } from "../utils/renderWithBreaks";
import {
  vector_portfolio,
  vector_portfolio_mobile,
  mentorship_vector,
  mentorship_vector_mobile
} from "../assets/images/Mentorship";
import {
  rays_webinars,
  rays_webinars_mobile,
  whats_included_bg,
  whats_included_bg_mobile
} from "../assets/images/Webinars";
import {
  left_hand_earn_page,
  right_hand_earn_page
} from "../assets/images/Earn_With_Evolve";

// Anchor the "See how it works" link scrolls to (the four-steps section).
const HOW_IT_WORKS_ID = "how-it-works";

const scrollToHowItWorks = () => {
  document
    .getElementById(HOW_IT_WORKS_ID)
    ?.scrollIntoView({ behavior: "smooth", block: "start" });
};

/* ─────────────────────────────────────────────
   CtaButton — black CTA, same treatment as the
   portfolio review "Get Started" button.
───────────────────────────────────────────── */
const CtaButton = ({
  label,
  cta,
  onClick,
  mobile = false,
  fullWidth = false,
  thinBorder = false
}) => (
  <button
    data-cta={`web_earn_with_evolve_${cta}`}
    onClick={onClick}
    className={`font-extrabold cursor-pointer ${
      thinBorder ? "border" : "border-2"
    } border-evolve-yellow flex items-center justify-center gap-3 rounded-2xl transition-opacity duration-150 hover:opacity-90 ${
      fullWidth ? "w-full" : ""
    }`}
    style={{
      backgroundColor: "#000",
      color: "var(--color-evolve-yellow, #FFD007)",
      boxShadow: "4px 4px 0 0 #BF9C05",
      padding: mobile ? "12px 32px" : "14px 42px",
      fontSize: mobile ? "16px" : "clamp(16px, 1.2vw, 20px)"
    }}
  >
    <span>{label}</span>
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M5 12H19"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M12 5L19 12L12 19"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  </button>
);

// joining happens inside the platform now: /app/earn sends signed-out
// visitors through sign-in (and the welcome screen) first, then opens the
// two-step join form there. The old /earn-with-evolve/apply form is gone.
const APPLY_PATH = "/app/earn";

const IWantInButton = ({ trackLabel, mobile = false }) => {
  const navigate = useNavigate();
  return (
    <CtaButton
      label={COPY.hero.cta}
      cta={`i_want_in_${trackLabel}`}
      onClick={() => navigate(APPLY_PATH)}
      mobile={mobile}
    />
  );
};

// Creator program PDF handbook
const HANDBOOK_URL =
  "https://drive.google.com/file/d/1sg_K9ASVaSntbK7EmgRlG1TYKCcYONBV/view?usp=sharing";

const ExploreRewardsButton = ({ trackLabel, mobile = false }) => {
  return (
    <CtaButton
      label={COPY.rewards.cta}
      cta={`explore_rewards_${trackLabel}`}
      onClick={() => window.open(HANDBOOK_URL, "_blank", "noopener,noreferrer")}
      mobile={mobile}
      fullWidth={mobile}
    />
  );
};

const ApplyButton = ({ trackLabel, mobile = false }) => {
  const navigate = useNavigate();
  return (
    <CtaButton
      label={COPY.closing.cta}
      cta={`apply_${trackLabel}`}
      onClick={() => navigate(APPLY_PATH)}
      mobile={mobile}
      thinBorder
    />
  );
};

/* ─────────────────────────────────────────────
   FaqList — accordion, same pattern as the
   mentorship page FAQ (one item open at a time)
───────────────────────────────────────────── */
const FaqList = ({ openFaq, setOpenFaq, mobile = false }) => (
  <div className="w-full">
    {COPY.faq.items.map((item, i) => {
      const isOpen = openFaq === i;
      const panelId = `earn-faq-${mobile ? "m" : "d"}-${i}`;
      return (
        <div key={item.q}>
          <button
            type="button"
            aria-expanded={isOpen}
            aria-controls={panelId}
            data-cta={`web_earn_with_evolve_faq_${i}`}
            onClick={() => setOpenFaq(isOpen ? null : i)}
            className="w-full flex items-start justify-between text-left cursor-pointer"
            style={{
              paddingTop: mobile ? "22px" : "clamp(24px, 4.4vh, 48px)",
              paddingBottom: isOpen
                ? mobile
                  ? "14px"
                  : "clamp(14px, 1.6vh, 22px)"
                : mobile
                  ? "22px"
                  : "clamp(24px, 4.4vh, 48px)"
            }}
          >
            <span
              className="font-semibold text-black"
              style={{
                fontSize: mobile
                  ? "clamp(17px, 4.6vw, 21px)"
                  : "clamp(22px, 1.75vw, 34px)",
                letterSpacing: "-0.01em",
                lineHeight: 1.3
              }}
            >
              {item.q}
            </span>
            <svg
              className="flex-none ml-4 mt-[0.15em]"
              width={mobile ? 26 : 32}
              height={mobile ? 26 : 32}
              viewBox="0 0 32 32"
              fill="none"
              aria-hidden="true"
              style={{
                transform: isOpen ? "rotate(180deg)" : "rotate(0deg)",
                transition: "transform 0.25s ease",
                marginRight: mobile ? 0 : "clamp(16px, 2vw, 40px)"
              }}
            >
              <path
                d="M8 12L16 20L24 12"
                stroke="black"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
          {isOpen && (
            <p
              id={panelId}
              className="font-normal text-black"
              style={{
                fontSize: mobile
                  ? "clamp(15px, 4vw, 18px)"
                  : "clamp(18px, 1.45vw, 28px)",
                lineHeight: 1.5,
                maxWidth: mobile ? "none" : "48ch",
                paddingBottom: mobile ? "24px" : "clamp(24px, 4.4vh, 48px)"
              }}
            >
              {item.a}
            </p>
          )}
          {i !== COPY.faq.items.length - 1 && (
            <div className="h-px w-full bg-black" />
          )}
        </div>
      );
    })}
  </div>
);

/* ─────────────────────────────────────────────
   WhoCanJoinCard — light-yellow outlined card
───────────────────────────────────────────── */
const WhoCanJoinCard = ({ title, children, className = "" }) => (
  <div
    className={`rounded-[20px] border border-[#8A7300] ${className}`}
    style={{ backgroundColor: "#FFE372" }}
  >
    <h3
      className="font-extrabold text-black"
      style={{
        fontSize: "clamp(18px, 1.6vw, 30px)",
        lineHeight: 1.2,
        letterSpacing: "-0.01em"
      }}
    >
      {title}
    </h3>
    <div
      className="font-medium text-black mt-4 md:mt-[clamp(14px,1vw,20px)]"
      style={{ fontSize: "clamp(17px, 1.15vw, 22px)", lineHeight: 1.6 }}
    >
      {children}
    </div>
  </div>
);

const SeeHowItWorksLink = ({ trackLabel, mobile = false }) => (
  <button
    type="button"
    data-cta={`web_earn_with_evolve_see_how_it_works_${trackLabel}`}
    onClick={scrollToHowItWorks}
    className="font-bold text-black underline underline-offset-4 cursor-pointer hover:opacity-80"
    style={{ fontSize: mobile ? "16px" : "clamp(15px, 1.1vw, 18px)" }}
  >
    {COPY.hero.secondaryCta}
  </button>
);

/* ─────────────────────────────────────────────
   Marquee — same scrolling strip as the portfolio
   review page (purple band, yellow borders + star)
───────────────────────────────────────────── */
const Marquee = ({ isMobile, label }) => {
  const trackRef = useRef(null);
  const groupRef = useRef(null);

  useEffect(() => {
    const group = groupRef.current;
    const track = trackRef.current;
    if (!group || !track) return;

    const clone = group.cloneNode(true);
    track.appendChild(clone);
    let cleanupAnim = null;
    let cancelled = false;

    const start = () => {
      if (cancelled) return;
      const groupWidth = group.getBoundingClientRect().width;
      if (!groupWidth) return;
      gsap.set(track, { x: 0 });
      const anim = gsap.to(track, {
        x: -groupWidth,
        duration: 20,
        ease: "none",
        repeat: -1,
        modifiers: {
          x: gsap.utils.unitize((x) => {
            const v = parseFloat(x);
            return (v % -groupWidth) + 0 || 0;
          })
        }
      });
      cleanupAnim = () => anim.kill();
    };

    const imgs = track.querySelectorAll("img");
    const allLoaded = Array.from(imgs).every((im) => im.complete);
    if (allLoaded || imgs.length === 0) {
      start();
    } else {
      let loadedCount = 0;
      imgs.forEach((im) => {
        const done = () => {
          loadedCount += 1;
          if (loadedCount >= imgs.length) start();
        };
        im.addEventListener("load", done, { once: true });
        im.addEventListener("error", done, { once: true });
      });
    }

    return () => {
      cancelled = true;
      cleanupAnim?.();
      track.removeChild(clone);
    };
  }, []);

  return (
    <div
      className={`relative w-full border-t-2 border-b-2 border-evolve-yellow bg-evolve-lavender-indigo overflow-hidden ${
        isMobile ? "h-24" : "h-[7rem]"
      }`}
    >
      <div
        ref={trackRef}
        className="absolute top-1/2 -translate-y-1/2 left-0 flex whitespace-nowrap"
        style={{ willChange: "transform" }}
      >
        <div
          ref={groupRef}
          className={`flex items-center flex-none ${
            isMobile ? "gap-8 pr-8" : "gap-14 pr-14"
          }`}
        >
          {[0, 1, 2, 3].map((i) => (
            <Fragment key={i}>
              <img
                src={marquee_vector_2}
                alt=""
                className={`w-auto flex-none ${isMobile ? "h-10" : "h-[4rem]"}`}
              />
              <span
                className={`flex-none 
                   
                  text-evolve-yellow ${isMobile ? "text-4xl" : "text-5xl"}`}
              >
                {/* The paralucent "•" glyph is oversized — render the
                    separators smaller so the words lead. */}
                {label.split("•").map((part, j) => (
                  <Fragment key={j}>
                    {j > 0 && (
                      <span className="align-middle text-[1em] mx-[0.3em]">
                        •
                      </span>
                    )}
                    {part.trim()}
                  </Fragment>
                ))}
              </span>
            </Fragment>
          ))}
        </div>
      </div>
    </div>
  );
};

/* ─────────────────────────────────────────────
   EarnWithEvolve
───────────────────────────────────────────── */
const EarnWithEvolve = () => {
  const [openFaq, setOpenFaq] = useState(0);

  return (
    <div>
      <SEO
        title={COPY.seo.title}
        description={COPY.seo.description}
        path="/earn-with-evolve"
      />

      {/* ================= SECTION 1 — HERO (Desktop) ================= */}
      <section className="hidden md:flex relative min-h-[110vh] bg-evolve-yellow overflow-visible flex-col items-center">
        <img
          src={rays_webinars}
          alt=""
          className="absolute inset-0 w-full h-full object-cover pointer-events-none"
          style={{ zIndex: 0 }}
        />

        <div
          className="relative flex flex-col items-center text-center"
          style={{
            zIndex: 30,
            paddingTop: "clamp(64px, 16vh, 120px)",
            paddingLeft: "clamp(32px, 6vw, 120px)",
            paddingRight: "clamp(32px, 6vw, 120px)"
          }}
        >
          <p
            className="font-bold text-black"
            style={{
              fontSize: "clamp(16px, 1.2vw, 20px)",
              letterSpacing: "0.02em",
              marginBottom: "clamp(12px, 1.6vh, 20px)"
            }}
          >
            {COPY.hero.eyebrow}
          </p>

          <h1
            className="font-extrabold text-evolve-pink"
            style={{
              fontSize: "clamp(52px, 5vw, 84px)",
              lineHeight: "0.95",
              letterSpacing: "-0.03em"
            }}
          >
            {renderWithBreaks(COPY.hero.heading)}
          </h1>

          <p
            className="font-medium text-black mt-6"
            style={{
              fontSize: "clamp(16px, 1.6vw, 26px)",
              lineHeight: "1.4",
              letterSpacing: "-0.2px"
            }}
          >
            {renderWithBreaks(COPY.hero.body)}
          </p>

          <div className="mt-8 flex flex-col items-center gap-5">
            <IWantInButton trackLabel="hero_desktop" />
            <SeeHowItWorksLink trackLabel="hero_desktop" />
          </div>
        </div>

        <img
          src={vector_portfolio}
          alt=""
          className="absolute bottom-[-15%] left-[0] w-full pointer-events-none"
          style={{ zIndex: 5 }}
        />

        {/* Hands — the SVGs carry empty space above/below the drawing,
            so the bottom offset is pulled down to compensate. */}
        <img
          src={left_hand_earn_page}
          alt=""
          className="absolute left-0 pointer-events-none"
          style={{ zIndex: 20, width: "29vw", bottom: "calc(24% - 8vw)" }}
        />
        <img
          src={right_hand_earn_page}
          alt=""
          className="absolute right-0 pointer-events-none"
          style={{ zIndex: 20, width: "29vw", bottom: "calc(24% - 8vw)" }}
        />
      </section>

      {/* ================= SECTION 1 — HERO (Mobile) ================= */}
      <section className="flex md:hidden relative bg-evolve-yellow overflow-hidden min-h-screen flex-col">
        <img
          src={rays_webinars_mobile}
          alt=""
          className="absolute inset-0 w-full h-full object-cover pointer-events-none"
          style={{ zIndex: 0 }}
        />

        <div
          className="relative flex flex-col items-center text-center px-5"
          style={{
            zIndex: 30,
            paddingTop: "clamp(64px, 14vh, 100px)"
          }}
        >
          <p
            className="font-bold text-black"
            style={{
              fontSize: "15px",
              letterSpacing: "0.02em",
              marginBottom: "10px"
            }}
          >
            {COPY.hero.eyebrow}
          </p>

          <h1
            className="font-extrabold text-evolve-pink"
            style={{
              fontSize: "clamp(40px, 12.5vw, 60px)",
              lineHeight: "0.95",
              letterSpacing: "-0.03em"
            }}
          >
            {renderWithBreaks(COPY.hero.headingMobile)}
          </h1>

          <p
            className="font-medium text-black mt-4"
            style={{
              fontSize: "clamp(15px, 4.2vw, 20px)",
              lineHeight: "1.45",
              letterSpacing: "-0.2px"
            }}
          >
            {renderWithBreaks(COPY.hero.bodyMobile)}
          </p>

          <div className="mt-6 flex flex-col items-center gap-4">
            <IWantInButton trackLabel="hero_mobile" mobile />
            <SeeHowItWorksLink trackLabel="hero_mobile" mobile />
          </div>
        </div>

        <img
          src={vector_portfolio_mobile}
          alt=""
          className="absolute bottom-0 left-0 w-full pointer-events-none"
          style={{ zIndex: 5 }}
        />

        {/* Hands meet in the middle at the bottom of the hero */}
        <img
          src={left_hand_earn_page}
          alt=""
          className="absolute left-0 pointer-events-none"
          style={{ zIndex: 20, width: "50vw", bottom: "4vw" }}
        />
        <img
          src={right_hand_earn_page}
          alt=""
          className="absolute right-0 pointer-events-none"
          style={{ zIndex: 20, width: "50vw", bottom: "4vw" }}
        />
      </section>

      {/* ================= SECTION 2 — REAL STORIES ================= */}
      <section
        className="relative w-full md:min-h-[80vh] bg-evolve-yellow flex flex-col items-center justify-center text-center"
        style={{
          zIndex: 1,
          paddingTop: "clamp(72px, 18vh, 200px)",
          paddingBottom: "clamp(72px, 16vh, 180px)",
          paddingLeft: "clamp(24px, 6vw, 120px)",
          paddingRight: "clamp(24px, 6vw, 120px)"
        }}
      >
        <h2
          className="font-extrabold text-black"
          style={{
            fontSize: "clamp(28px, 2.8vw, 48px)",
            lineHeight: 1.2,
            letterSpacing: "-0.02em"
          }}
        >
          <span className="hidden md:inline">
            {renderWithBreaks(COPY.intro.heading)}
          </span>
          <span className="md:hidden">
            {renderWithBreaks(COPY.intro.headingMobile)}
          </span>
        </h2>

        <p
          className="font-normal text-black mt-6 md:mt-8"
          style={{
            fontSize: "clamp(20px, 1.8vw, 30px)",
            lineHeight: 1.5,
            maxWidth: "62ch"
          }}
        >
          <span className="hidden md:inline">
            {renderWithBreaks(COPY.intro.body)}
            <br />
          </span>
          <span className="md:hidden">
            {COPY.intro.body.replace(/\n/g, " ")}{" "}
          </span>
          <strong className="font-extrabold">{COPY.intro.bodyBold}</strong>
        </p>
      </section>

      {/* ================= SECTION 3 — MARQUEE ================= */}
      <div className="hidden md:block">
        <Marquee isMobile={false} label={COPY.marquee} />
      </div>
      <div className="block md:hidden">
        <Marquee isMobile label={COPY.marquee} />
      </div>

      {/* ================= SECTION 4 — HOW IT WORKS ================= */}
      <section
        id={HOW_IT_WORKS_ID}
        className="flex flex-col md:flex-row w-full md:min-h-screen scroll-mt-16"
      >
        {/* Left / top — yellow heading panel */}
        <div
          className="bg-evolve-yellow md:w-[41%] flex-none"
          style={{
            paddingTop: "clamp(72px, 11vh, 120px)",
            paddingBottom: "clamp(64px, 10vh, 120px)",
            paddingLeft: "clamp(28px, 5.8vw, 112px)",
            paddingRight: "clamp(28px, 4vw, 80px)"
          }}
        >
          <p
            className="font-normal text-black/80"
            style={{
              fontSize: "clamp(19px, 1.9vw, 38px)",
              letterSpacing: "-0.02em"
            }}
          >
            {COPY.howItWorks.eyebrow}
          </p>
          <h2
            className="font-extrabold text-black mt-6 md:mt-12"
            style={{
              fontSize: "clamp(38px, 4.4vw, 88px)",
              lineHeight: 1,
              letterSpacing: "-0.03em"
            }}
          >
            {renderWithBreaks(COPY.howItWorks.heading)}
          </h2>
        </div>

        {/* Right / bottom — purple steps panel */}
        <div
          className="bg-evolve-lavender-indigo flex-1 flex pt-[72px] md:pt-[34vh] pb-[64px] md:pb-[12vh]"
          style={{
            paddingLeft: "clamp(28px, 7vw, 136px)",
            paddingRight: "clamp(28px, 4vw, 80px)"
          }}
        >
          <ol className="w-full flex flex-col gap-7 md:gap-[clamp(40px,6vh,72px)]">
            {COPY.howItWorks.steps.map((step) => (
              <li
                key={step.title}
                className="flex flex-col md:flex-row md:items-start md:gap-[clamp(14px,1.1vw,24px)]"
              >
                <div className="md:w-[clamp(240px,21.5vw,420px)] flex-none border-b-2 border-evolve-yellow pb-2 md:pb-3">
                  <h3
                    className="font-extrabold text-white"
                    style={{
                      fontSize: "clamp(21px, 2vw, 40px)",
                      lineHeight: 1.1,
                      letterSpacing: "-0.02em"
                    }}
                  >
                    {step.title}
                  </h3>
                </div>
                <p
                  className="font-semibold text-white mt-3 md:mt-[0.4em]"
                  style={{
                    fontSize: "clamp(17px, 1.2vw, 24px)",
                    lineHeight: 1.3
                  }}
                >
                  {renderWithBreaks(step.body)}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ================= SECTION 5 — REWARDS (Desktop) =================
          Background is the portfolio review pricing art; the star-eye is
          baked into the top of the SVG, so it stays anchored to the top. */}
      <section
        className="hidden md:flex relative justify-center overflow-hidden"
        style={{
          backgroundColor: "#DF0586",
          backgroundImage: `url(${whats_included_bg})`,
          backgroundSize: "cover",
          backgroundPosition: "top center",
          paddingTop: "clamp(160px, 11vw, 220px)",
          paddingBottom: "clamp(64px, 4.2vw, 90px)",
          paddingLeft: "32px",
          paddingRight: "32px"
        }}
      >
        <div
          className="bg-evolve-yellow rounded-[16px] overflow-hidden text-center"
          style={{ width: "clamp(560px, 40vw, 820px)" }}
        >
          <div
            style={{
              paddingTop: "clamp(48px, 4.2vw, 84px)",
              paddingBottom: "clamp(36px, 3.6vw, 72px)",
              paddingLeft: "32px",
              paddingRight: "32px"
            }}
          >
            <h2
              className="font-extrabold text-black"
              style={{
                fontSize: "clamp(26px, 1.85vw, 38px)",
                lineHeight: 1.15,
                letterSpacing: "-0.02em"
              }}
            >
              {COPY.rewards.heading}
            </h2>
            <p
              className="font-semibold text-evolve-pink"
              style={{
                fontSize: "clamp(20px, 1.45vw, 30px)",
                marginTop: "clamp(32px, 3.4vw, 64px)"
              }}
            >
              {COPY.rewards.subheading}
            </p>
            <p
              className="font-extrabold text-black"
              style={{
                fontSize: "clamp(56px, 4.4vw, 92px)",
                lineHeight: 1.1,
                letterSpacing: "-0.02em",
                marginTop: "clamp(8px, 1vw, 20px)"
              }}
            >
              {COPY.rewards.amount}
            </p>
          </div>
          <div
            className="flex justify-center"
            style={{
              borderTop: "3px solid #BF9C05",
              paddingTop: "clamp(32px, 2.5vw, 48px)",
              paddingBottom: "clamp(40px, 2.6vw, 52px)"
            }}
          >
            <ExploreRewardsButton trackLabel="desktop" />
          </div>
        </div>
      </section>

      {/* ================= SECTION 5 — REWARDS (Mobile) ================= */}
      <section
        className="flex md:hidden relative overflow-hidden"
        style={{
          backgroundColor: "#DF0586",
          backgroundImage: `url(${whats_included_bg_mobile})`,
          backgroundSize: "100% auto",
          backgroundRepeat: "no-repeat",
          backgroundPosition: "top center",
          paddingTop: "46vw",
          paddingBottom: "11vw",
          paddingLeft: "20px",
          paddingRight: "20px"
        }}
      >
        <div className="bg-evolve-yellow rounded-[16px] overflow-hidden w-full">
          <div className="px-8 pt-10 pb-8">
            <h2
              className="font-extrabold text-black"
              style={{
                fontSize: "clamp(24px, 6.6vw, 30px)",
                lineHeight: 1.15,
                letterSpacing: "-0.02em"
              }}
            >
              {COPY.rewards.heading}
            </h2>
            <p
              className="font-semibold text-evolve-pink mt-10"
              style={{ fontSize: "clamp(18px, 4.8vw, 22px)", lineHeight: 1.25 }}
            >
              {renderWithBreaks(COPY.rewards.subheadingMobile)}
            </p>
            <p
              className="font-extrabold text-black mt-6"
              style={{
                fontSize: "clamp(44px, 12.5vw, 58px)",
                lineHeight: 1.1,
                letterSpacing: "-0.02em"
              }}
            >
              {COPY.rewards.amount}
            </p>
          </div>
          <div
            className="px-8 pt-5 pb-10"
            style={{ borderTop: "3px solid #BF9C05" }}
          >
            <ExploreRewardsButton trackLabel="mobile" mobile />
          </div>
        </div>
      </section>

      {/* ================= SECTION 6 — WHO CAN JOIN ================= */}
      <section
        className="bg-evolve-yellow w-full"
        style={{
          paddingTop: "clamp(72px, 11vh, 130px)",
          paddingBottom: "clamp(72px, 10vh, 120px)",
          paddingLeft: "clamp(28px, 6.9vw, 132px)",
          paddingRight: "clamp(28px, 6.9vw, 132px)"
        }}
      >
        <h2
          className="font-extrabold text-black md:text-evolve-pink"
          style={{
            fontSize: "clamp(36px, 2.9vw, 58px)",
            lineHeight: 1.1,
            letterSpacing: "-0.03em"
          }}
        >
          {COPY.whoCanJoin.heading}
        </h2>
        <p
          className="font-normal text-black/80 mt-4 md:mt-6"
          style={{
            fontSize: "clamp(19px, 1.6vw, 32px)",
            lineHeight: 1.35,
            letterSpacing: "-0.03em"
          }}
        >
          {COPY.whoCanJoin.body}
        </p>

        <div className="grid grid-cols-1 md:grid-cols-[1.4fr_1fr] gap-5 md:gap-[clamp(18px,1.4vw,28px)] mt-12 md:mt-[clamp(56px,5.6vw,108px)]">
          <WhoCanJoinCard
            title={COPY.whoCanJoin.eligible.title}
            className="px-8 py-14 md:px-[clamp(40px,4.8vw,92px)] md:py-[clamp(48px,3.9vw,76px)]"
          >
            <ul className="list-disc pl-7 md:pl-[1.6em] space-y-1 md:space-y-[clamp(14px,1.6vw,32px)] marker:text-[0.7em]">
              {COPY.whoCanJoin.eligible.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </WhoCanJoinCard>

          <div className="flex flex-col gap-5 md:gap-[clamp(18px,1.4vw,28px)]">
            <WhoCanJoinCard
              title={COPY.whoCanJoin.helps.title}
              className="flex-1 flex flex-col md:justify-center px-8 py-14 md:px-[clamp(32px,3.3vw,64px)] md:py-[clamp(40px,3.6vw,72px)]"
            >
              <p>{COPY.whoCanJoin.helps.body}</p>
            </WhoCanJoinCard>
            <WhoCanJoinCard
              title={COPY.whoCanJoin.doesnt.title}
              className="flex-1 flex flex-col md:justify-center px-8 py-14 md:px-[clamp(32px,3.3vw,64px)] md:py-[clamp(40px,3.6vw,72px)]"
            >
              <p>{COPY.whoCanJoin.doesnt.body}</p>
            </WhoCanJoinCard>
          </div>
        </div>
      </section>

      {/* ================= SECTION 7 — FAQ (Desktop) ================= */}
      <section className="hidden md:flex bg-evolve-yellow">
        <div
          className="flex-none"
          style={{
            width: "40%",
            paddingTop: "clamp(96px, 16vh, 180px)",
            paddingLeft: "clamp(40px, 6.4vw, 124px)",
            paddingRight: "clamp(24px, 2vw, 40px)"
          }}
        >
          <h2
            className="font-extrabold text-black"
            style={{
              fontSize: "clamp(56px, 4.6vw, 92px)",
              lineHeight: 0.98,
              letterSpacing: "-0.03em"
            }}
          >
            {renderWithBreaks(COPY.faq.heading)}
          </h2>
        </div>
        <div
          className="flex-1"
          style={{
            paddingTop: "clamp(64px, 10vh, 140px)",
            paddingBottom: "clamp(72px, 12vh, 160px)",
            paddingRight: "clamp(40px, 7vw, 136px)"
          }}
        >
          <FaqList openFaq={openFaq} setOpenFaq={setOpenFaq} />
        </div>
      </section>

      {/* ================= SECTION 7 — FAQ (Mobile) ================= */}
      <section
        className="block md:hidden bg-evolve-yellow"
        style={{ padding: "72px 28px 64px" }}
      >
        <h2
          className="font-extrabold text-black"
          style={{
            fontSize: "clamp(36px, 10vw, 48px)",
            lineHeight: 1.02,
            letterSpacing: "-0.03em",
            marginBottom: "24px"
          }}
        >
          {renderWithBreaks(COPY.faq.headingMobile)}
        </h2>
        <FaqList openFaq={openFaq} setOpenFaq={setOpenFaq} mobile />
      </section>

      {/* ================= SECTION 8 — CLOSING CTA (Desktop) ================= */}
      <section className="hidden md:flex relative min-h-screen bg-evolve-lavender-indigo overflow-hidden flex-col items-center">
        <div
          className="relative z-10 flex flex-col items-center text-center"
          style={{
            paddingTop: "clamp(120px, 22vh, 240px)",
            paddingLeft: "clamp(32px, 6vw, 120px)",
            paddingRight: "clamp(32px, 6vw, 120px)",
            paddingBottom: "clamp(260px, 34vh, 380px)"
          }}
        >
          <h2
            className="font-extrabold text-evolve-yellow"
            style={{
              fontSize: "clamp(56px, 5.2vw, 104px)",
              lineHeight: 1,
              letterSpacing: "-0.04em"
            }}
          >
            {renderWithBreaks(COPY.closing.heading)}
          </h2>
          <p
            className="font-medium text-white"
            style={{
              fontSize: "clamp(18px, 1.65vw, 32px)",
              lineHeight: 1.25,
              marginTop: "clamp(28px, 3.4vw, 64px)"
            }}
          >
            {renderWithBreaks(COPY.closing.body)}
          </p>
          <div style={{ marginTop: "clamp(48px, 4.6vw, 88px)" }}>
            <ApplyButton trackLabel="closing_desktop" />
          </div>
        </div>

        <img
          src={mentorship_vector}
          alt=""
          className="absolute bottom-0 left-0 w-full z-0 block pointer-events-none"
        />
      </section>

      {/* ================= SECTION 8 — CLOSING CTA (Mobile) ================= */}
      <section className="block md:hidden relative bg-evolve-lavender-indigo overflow-hidden">
        <div
          className="relative z-30 flex flex-col items-center text-center px-5"
          style={{ paddingTop: "96px", paddingBottom: "68vw" }}
        >
          <h2
            className="font-extrabold text-evolve-yellow"
            style={{
              fontSize: "clamp(40px, 12.5vw, 60px)",
              lineHeight: 0.98,
              letterSpacing: "-0.04em"
            }}
          >
            {renderWithBreaks(COPY.closing.headingMobile)}
          </h2>
          <p
            className="font-medium text-white mt-10"
            style={{ fontSize: "clamp(17px, 4.6vw, 21px)", lineHeight: 1.35 }}
          >
            {renderWithBreaks(COPY.closing.bodyMobile)}
          </p>
          <div className="mt-12">
            <ApplyButton trackLabel="closing_mobile" mobile />
          </div>
        </div>

        <img
          src={mentorship_vector_mobile}
          alt=""
          className="absolute bottom-0 left-0 w-full z-0 block pointer-events-none"
        />
      </section>
    </div>
  );
};

export default EarnWithEvolve;
