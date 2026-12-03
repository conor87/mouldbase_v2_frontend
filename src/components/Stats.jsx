import { useEffect, useState } from "react";
import { Link, Navigate, NavLink, useParams } from "react-router-dom";
import { ArrowLeftRight, BarChart3, ChevronLeft, ChevronRight, Clock3, Wrench } from "lucide-react";
import Dashboard from "./Dashboard.jsx";
import WorkHours from "./WorkHours.jsx";
import WorkHoursOrders from "./WorkHoursOrders.jsx";
import "./Stats.css";

const pages = [
  { slug: "tpm", label: "TPM", icon: Wrench, description: "Zgłoszenia i otwarte zadania" },
  { slug: "changeovers", label: "Przezbrojenia", icon: ArrowLeftRight, description: "Wykonane i planowane" },
  { slug: "work-hours", label: "Work Hours", icon: Clock3, description: "Pracochłonność w godzinach" },
];

function StatsMenu() {
  const [active, setActive] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => setActive((index) => (index + 1) % pages.length), 5000);
    return () => window.clearInterval(timer);
  }, []);

  const rotate = (direction) => setActive((index) => (index + direction + pages.length) % pages.length);

  return (
    <main className="stats-menu">
      <div className="stats-menu__intro">
        <div className="stats-menu__eyebrow"><BarChart3 size={18} aria-hidden="true" /> Formy wtryskowe</div>
        <h1>statystyki</h1>
        <p>Wybierz obszar statystyk</p>
      </div>

      <div className="stats-menu__carousel" aria-label="Obszary statystyk">
        {pages.map((item, index) => {
          const position = (index - active + pages.length) % pages.length;
          const side = position === 0 ? "center" : position === 1 ? "right" : "left";
          const Icon = item.icon;
          return (
            <Link key={item.slug} to={`/stats/${item.slug}`}
              className={`stats-menu__card stats-menu__card--${side}`}
              aria-label={`Otwórz ${item.label}`}>
              <span className="stats-menu__icon"><Icon size={42} strokeWidth={1.7} aria-hidden="true" /></span>
              <span className="stats-menu__label">{item.label}</span>
              <span className="stats-menu__description">{item.description}</span>
            </Link>
          );
        })}
      </div>

      <div className="stats-menu__controls">
        <button type="button" onClick={() => rotate(-1)} aria-label="Poprzednia pozycja"><ChevronLeft aria-hidden="true" /></button>
        <span>Auto · {active + 1} / {pages.length}</span>
        <button type="button" onClick={() => rotate(1)} aria-label="Następna pozycja"><ChevronRight aria-hidden="true" /></button>
      </div>
    </main>
  );
}

export default function Stats() {
  const { page, subpage } = useParams();
  if (!page) return <StatsMenu />;
  if (!pages.some((item) => item.slug === page) || (subpage && (page !== "work-hours" || subpage !== "stanowiska"))) {
    return <Navigate to="/stats" replace />;
  }

  return (
    <div>
      <nav aria-label="Podstrony statystyk" className="flex flex-wrap items-center gap-2 px-6 pt-6 md:px-10">
        <Link to="/stats" className="stats-home-link" aria-label="Otwórz menu statystyki">
          <span className="stats-home-link__icon"><BarChart3 size={23} aria-hidden="true" /></span>
          <span>statystyki</span>
        </Link>
        {pages.map((item) => (
          <NavLink key={item.slug} to={`/stats/${item.slug}`}
            className={({ isActive }) => `rounded-lg border px-4 py-2 font-medium transition ${isActive
              ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
              : "border-slate-600 text-slate-300 hover:bg-slate-800"}`}>
            {item.label}
          </NavLink>
        ))}
      </nav>
      {page === "work-hours" && <nav aria-label="Widoki Work Hours" className="flex flex-wrap gap-2 px-6 pt-5 md:px-10">
        <NavLink end to="/stats/work-hours" className={({ isActive }) => `rounded-lg border px-4 py-2 ${isActive ? "border-cyan-400 bg-cyan-500/20 text-cyan-200" : "border-slate-600 text-slate-300 hover:bg-slate-800"}`}>Podsumowanie</NavLink>
        <NavLink to="/stats/work-hours/stanowiska" className={({ isActive }) => `rounded-lg border px-4 py-2 ${isActive ? "border-cyan-400 bg-cyan-500/20 text-cyan-200" : "border-slate-600 text-slate-300 hover:bg-slate-800"}`}>Zlecenia wg stanowisk</NavLink>
      </nav>}
      {page === "work-hours"
        ? (subpage === "stanowiska" ? <WorkHoursOrders /> : <WorkHours />)
        : <Dashboard key={page} section={page} />}
    </div>
  );
}
