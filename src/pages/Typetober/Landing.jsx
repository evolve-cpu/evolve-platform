import { useRef } from "react";
import InkWall from "./InkWall";
import evolve_black from "../../assets/images/Typetober/evolve_black.svg";
import fontfabric_black from "../../assets/images/Typetober/fontfabric_black.svg";
import rescript_logo from "../../assets/images/Typetober/rescript.png";
import { formatCountdown } from "./lib/constants";
import { ctaArea } from "../../utils/analytics";
import "./Typetober.css";

// The Typetober hero. Used by /typetober itself and, with `inPage`, at the top
// of the recap page /challenges/typetober, which scrolls like a normal page.
export default function Landing({ onAccept, phase, inPage = false }) {
  const afterSubmissions = phase === "voting" || phase === "closed";
  const heroRef = useRef(null);
  const countdown = formatCountdown();
  return (
    <div className="absolute inset-0">
      <InkWall heroRef={heroRef} scrollable={inPage} />
      <div
        className="relative z-10 h-full flex flex-col justify-end md:justify-center items-stretch md:items-center px-4 md:px-14 pb-8 md:pb-0"
        style={{ pointerEvents: "none" }}
      >
        {/* The yellow panel is the one area the ink never covers (InkWall measures heroRef). */}
        <div
          ref={heroRef}
          className="relative w-full md:w-[min(750px,calc(100%-64px))] bg-evolve-yellow text-black rounded-[28px] md:rounded-[32px] px-5 pt-6 pb-6 md:px-14 md:pt-10 md:pb-10 flex flex-col items-start md:items-center gap-4 md:gap-5 text-left md:text-center"
          style={{ pointerEvents: "auto" }}
        >
          <span
            className="bg-evolve-pink text-white font-extrabold text-[13px] px-3.5 py-2 rounded-full border-2 border-white"
            style={{ transform: "rotate(-4deg)" }}
          >
            {afterSubmissions ? "Submissions closed" : "Extended till Nov 1st"}
            {/* {currentDay === 0
              ? "Starts Oct 1 - Oct 30"
              : currentDay >= 26
                ? "26 letters live"
                : `Day ${currentDay} is open`} */}
          </span>
          <div className="flex flex-col md:items-center">
            {/* evolve × Fontfabric presents */}
            <div className="flex flex-col items-start md:items-center gap-1 md:gap-1.5 mb-2">
              <div className="flex items-center gap-3 md:gap-4">
                <img
                  src={evolve_black}
                  alt="evolve"
                  className="h-[22px] md:h-[34px] w-auto"
                />
                <span className="text-black font-semibold text-[20px] md:text-[28px] leading-none">
                  &times;
                </span>
                <img
                  src={fontfabric_black}
                  alt="Fontfabric"
                  className="h-[30px] md:h-[44px] w-auto"
                />
              </div>
              <span className="text-black font-semibold text-[15px] md:text-[20px] tracking-[.02em]">
                presents
              </span>
            </div>
            <h1
              className="font-extrabold text-evolve-pink leading-[0.9] text-[60px] md:text-[130px]
             [text-shadow:4px_4px_0_#7A034A]
             md:[text-shadow:6px_6px_0_#7A034A]"
              style={{
                letterSpacing: "-0.05em"
              }}
            >
              Typetober
            </h1>
          </div>
          {afterSubmissions ? (
            <p className="text-black font-semibold text-[18px] md:text-[26px] leading-snug">
              Submissions are in.
              <br />
              <b className="text-[#DF0586]">
                {phase === "voting"
                  ? "Vote for your community favourites."
                  : "Voting has closed. Explore the gallery."}
              </b>
            </p>
          ) : (
          <p className="text-black font-semibold text-[18px] md:text-[26px] leading-snug">
            1 month. 26 alphabets.
            <br />
            <span>Illustrate them your way.</span>
            <br />
            <b className="text-[#DF0586]">Take the challenge. Win prizes.</b>
          </p>
          )}
          {countdown && (
            <p className="text-black/55 text-[14px] font-bold">
              {countdown.days}d {countdown.hours}h until letters start unlocking
            </p>
          )}
          <button data-cta={`${ctaArea()}_typetober_hero_${phase === "voting" ? "vote_now" : phase === "closed" ? "see_gallery" : "accept_challenge"}`}
            onClick={onAccept}
            className="tt-cta w-full md:w-auto md:min-w-[360px] bg-black text-evolve-yellow font-extrabold text-[20px] py-4 px-8 rounded-2xl border-2 border-black"
          >
            {phase === "voting"
              ? "Vote now"
              : phase === "closed"
                ? "See the gallery"
                : "Accept challenge"}
          </button>
          <div className="flex items-center gap-2.5 self-start md:self-center text-black font-bold text-[13px] tracking-[.04em]">
            <span>Stationery partner</span>
            <img
              src={rescript_logo}
              alt="Rescript"
              className="h-[34px] md:h-[44px] w-auto bg-white rounded-[9px] px-2 py-1 shadow-[0_0_0_2px_#161616]"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
