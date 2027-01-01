import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Search, X } from "lucide-react";
import { useAuth } from "../../../auth/context/AuthContext";
import HERO_STATS from "./heroStats";

export default function HeroSection({ searchTerm, setSearchTerm, onSearchSubmit }) {
  const heroRef = useRef(null);
  const { user } = useAuth();

  useEffect(() => {
    const el = heroRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        el.style.setProperty("--ghost-opacity", entry.intersectionRatio.toFixed(2));
      },
      { threshold: Array.from({ length: 21 }, (_, i) => i / 20) }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <section className="home-hero" id="top" ref={heroRef}>
      {/* Ambient glow blobs */}
      <div className="hero-glow hero-glow--blue" aria-hidden="true" />
      <div className="hero-glow hero-glow--purple" aria-hidden="true" />

      {/* Ghost logo */}
      <svg
        className="hero-ghost-logo"
        viewBox="0 0 100 100"
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <linearGradient id="ghost-grad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" style={{ stopColor: "#3b82f6" }} />
            <stop offset="100%" style={{ stopColor: "#8b5cf6" }} />
          </linearGradient>
        </defs>
        <path
          d="M30,20 L70,20 L85,35 L85,45 L70,50 L30,50 L70,50 L85,55 L85,75 L70,80 L30,80 L30,20"
          fill="none"
          stroke="url(#ghost-grad)"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="30" cy="20" r="6" fill="url(#ghost-grad)" />
        <circle cx="30" cy="50" r="6" fill="url(#ghost-grad)" />
        <circle cx="30" cy="80" r="6" fill="url(#ghost-grad)" />
      </svg>

      <div className="home-hero-content">
        {/* Badge */}
        <div className="hero-badge">
          <span className="hero-badge-dot" aria-hidden="true" />
          {user ? `Welcome back, ${user.name}` : "Boolforge: free digital logic practice for students"}
        </div>

        {/* Heading */}
        <h1>
          Build a logic circuit.{" "}
          <span className="hero-title-accent">Get hints that are tested, not guessed.</span>
        </h1>

        {/* Sub-description */}
        <p className="hero-subtitle">
          {user
            ? "Your workspace is ready. Fix a broken circuit, build your own, or carry on with your practice problems."
            : "Stuck on a circuit? Boolforge finds the mistake, tests the fix in a simulator, and helps you solve it one hint at a time."}
        </p>

        <div className="hero-actions">
          <Link to="/boolforge?try=half-adder" className="hero-cta">
            Try it now <ArrowRight size={18} aria-hidden="true" />
          </Link>
          <span className="hero-cta-note">Fix a broken circuit. No account needed.</span>
        </div>

        {/* Stats row */}
        <div className="hero-stats-marquee" aria-label="Platform statistics">
          <div className="hero-stats-track">
            {[...HERO_STATS, ...HERO_STATS].map((s, i) => (
              <div key={`${s.label}-${i}`} className="hero-stat-card">
                <span className="hero-stat-value">{s.value}</span>
                <span className="hero-stat-label">{s.label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Search */}
        <form className="search-container" onSubmit={onSearchSubmit} role="search">
          <div className="home-search-field">
            <Search size={16} className="search-field-icon" aria-hidden="true" />
            <input
              type="text"
              placeholder="Or search: K-Map, Boolean, Flip-Flop..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="home-search-input"
              aria-label="Search tools"
            />
            {searchTerm && (
              <button
                type="button"
                className="home-search-clear"
                onClick={() => setSearchTerm("")}
                aria-label="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </div>
          <button type="submit" className="home-search-button">
            Search
          </button>
        </form>
      </div>
    </section>
  );
}
