import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import { API_BASE } from "../config/api.js";

const formatHours = (value) => new Intl.NumberFormat("pl-PL", { maximumFractionDigits: 2 }).format(value);
const authHeaders = () => {
  const token = localStorage.getItem("access_token");
  return token ? { Authorization: `Bearer ${token}` } : {};
};
const requestError = (err, fallback) => {
  const detail = err.response?.data?.detail;
  return typeof detail === "string" && detail ? detail : fallback;
};
const ringRadius = 80;
const circumference = 2 * Math.PI * ringRadius;

export default function WorkHoursOrders() {
  const [workstations, setWorkstations] = useState([]);
  const [selected, setSelected] = useState([]);
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [workstationsError, setWorkstationsError] = useState("");
  const invalidRange = Boolean(dateFrom && dateTo && dateFrom > dateTo);

  useEffect(() => {
    const controller = new AbortController();
    axios.get(`${API_BASE}/work-hours/workstations`, { headers: authHeaders(), signal: controller.signal })
      .then((response) => setWorkstations(response.data))
      .catch((err) => { if (!axios.isCancel(err)) setWorkstationsError(requestError(err, "Nie udało się pobrać stanowisk.")); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!selected.length || invalidRange) {
      queueMicrotask(() => { setLoading(false); setError(""); });
      return undefined;
    }
    const controller = new AbortController();
    const params = new URLSearchParams();
    selected.forEach((name) => params.append("workstation", name));
    if (dateFrom) params.set("date_from", dateFrom);
    if (dateTo) params.set("date_to", dateTo);
    queueMicrotask(() => { if (!controller.signal.aborted) { setLoading(true); setError(""); } });
    axios.get(`${API_BASE}/work-hours/orders-by-workstation?${params}`, {
      headers: authHeaders(), signal: controller.signal,
    })
      .then((response) => setData(response.data))
      .catch((err) => { if (!axios.isCancel(err)) { setError(requestError(err, "Nie udało się pobrać godzin według zleceń.")); setData(null); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [selected, dateFrom, dateTo, invalidRange]);

  const visibleWorkstations = useMemo(() => workstations.filter((name) =>
    name.toLocaleLowerCase("pl").includes(search.toLocaleLowerCase("pl"))
  ), [workstations, search]);
  const rows = selected.length && !invalidRange ? data?.orders ?? [] : [];
  const total = rows.reduce((sum, row) => sum + row.hours, 0);

  const toggle = (name) => {
    setData(null);
    setSelected((previous) => previous.includes(name) ? previous.filter((item) => item !== name) : [...previous, name]);
  };

  return <div className="space-y-6 p-6 text-white md:p-10">
    <div>
      <h1 className="text-4xl font-bold text-cyan-400">Godziny według zleceń</h1>
      <p className="mt-2 text-slate-300">Godziny maszyn z wybranych stanowisk, zsumowane według zlecenia (task).</p>
    </div>
    <div className="grid gap-5 rounded-2xl border border-white/10 bg-white/5 p-5 md:grid-cols-3">
      <div className="md:row-span-2">
        <label htmlFor="workstation-search" className="mb-2 block">Stanowiska ({selected.length} wybranych)</label>
        <input id="workstation-search" value={search} onChange={(event) => setSearch(event.target.value)}
          placeholder="Szukaj stanowiska" className="mb-2 w-full rounded bg-slate-800 p-2" />
        <div className="mb-2 flex gap-3 text-sm">
          <button type="button" className="text-cyan-300 hover:underline" onClick={() => {
            setData(null);
            setSelected((previous) => [...new Set([...previous, ...visibleWorkstations])]);
          }}>Zaznacz widoczne</button>
          <button type="button" className="text-slate-300 hover:underline" onClick={() => { setSelected([]); setData(null); }}>Wyczyść</button>
        </div>
        <div className="max-h-52 space-y-1 overflow-y-auto rounded border border-slate-600 bg-slate-900 p-2">
          {visibleWorkstations.map((name) => <label key={name} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 hover:bg-slate-800">
            <input type="checkbox" checked={selected.includes(name)} onChange={() => toggle(name)} className="accent-cyan-400" />
            <span>{name}</span>
          </label>)}
          {!visibleWorkstations.length && <p className="p-2 text-sm text-slate-400">Brak stanowisk.</p>}
        </div>
        {workstationsError && <p role="alert" className="mt-2 text-sm text-red-300">{workstationsError}</p>}
      </div>
      <label className="flex flex-col gap-2">Data od
        <input type="date" value={dateFrom} onChange={(event) => { setData(null); setDateFrom(event.target.value); }} className="rounded bg-slate-800 p-2" />
      </label>
      <label className="flex flex-col gap-2">Data do
        <input type="date" value={dateTo} onChange={(event) => { setData(null); setDateTo(event.target.value); }} className="rounded bg-slate-800 p-2" />
      </label>
    </div>
    {invalidRange && <p role="alert" className="text-red-300">Data od musi być nie późniejsza niż data do.</p>}
    {error && <p role="alert" className="text-red-300">{error}</p>}
    {!selected.length && <p className="text-slate-300">Wybierz co najmniej jedno stanowisko.</p>}
    {loading && <p className="text-slate-300">Ładowanie godzin…</p>}
    {!loading && selected.length > 0 && !invalidRange && data && <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
      <p className="mb-4">Suma: <strong className="text-cyan-300">{formatHours(data.total_hours)} h</strong></p>
      {!rows.length ? <p className="text-slate-300">Brak godzin w wybranym okresie i na wybranych stanowiskach.</p> : <div className="grid min-w-0 gap-8 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)] lg:items-start">
        <svg viewBox="0 0 240 240" className="mx-auto w-full max-w-[320px]" role="img" aria-label="Wykres pierścieniowy godzin według zleceń">
          <circle cx="120" cy="120" r={ringRadius} fill="none" stroke="#334155" strokeWidth="32" />
          {rows.map((row, index) => {
            const length = row.hours / total * circumference;
            const precedingHours = rows.slice(0, index).reduce((sum, item) => sum + item.hours, 0);
            return <circle key={row.task} cx="120" cy="120" r={ringRadius} fill="none"
              stroke={`hsl(${Math.round(index * 137.508) % 360} 75% 55%)`} strokeWidth="32"
              strokeDasharray={`${length} ${circumference - length}`} strokeDashoffset={-precedingHours / total * circumference}
              transform="rotate(-90 120 120)"><title>{row.task}: {formatHours(row.hours)} h</title></circle>;
          })}
          <text x="120" y="116" textAnchor="middle" fill="#e2e8f0" fontSize="25" fontWeight="700">{formatHours(total)}</text>
          <text x="120" y="140" textAnchor="middle" fill="#94a3b8" fontSize="14">godzin</text>
        </svg>
        <div className="min-w-0 max-h-[420px] overflow-y-auto">
          <table className="w-full table-fixed text-sm">
            <colgroup><col style={{ width: "58%" }} /><col style={{ width: "23%" }} /><col style={{ width: "19%" }} /></colgroup>
            <thead><tr className="border-b border-white/20 text-left"><th className="py-2 pr-3">Zlecenie (task)</th><th className="py-2 text-right">Godziny</th><th className="py-2 text-right">Udział</th></tr></thead>
            <tbody>{rows.map((row, index) => <tr key={row.task} className="border-b border-white/10">
              <td className="py-2 pr-3 align-top" style={{ overflowWrap: "anywhere" }}><span className="mr-2 inline-block h-3 w-3 rounded-sm" style={{ backgroundColor: `hsl(${Math.round(index * 137.508) % 360} 75% 55%)` }} />{row.task}</td>
              <td className="py-2 text-right">{formatHours(row.hours)} h</td>
              <td className="py-2 text-right">{formatHours(row.hours / total * 100)}%</td>
            </tr>)}</tbody>
          </table>
        </div>
      </div>}
    </div>}
  </div>;
}
